//! The native Codex TUI and Perch join one private native app-server.
use super::*;
use crate::protocol::{NativeUiMessage, NativeUiTool, NativeUiToolState};
use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::{
    tungstenite::{protocol::WebSocketConfig, Message},
    WebSocketStream,
};

// Both children inherit the provider's actual environment. No model, auth or approval
// settings are replaced by this launcher; Instructions arrive only as the app-server arguments
// the caller passes. Arguments: executable, endpoint, pid file, N, then N app-server arguments,
// then the TUI's own arguments.
pub(super) const LAUNCHER: &str = r#"#!/bin/sh
umask 077
perch_codex_executable=$1
perch_codex_endpoint=$2
perch_codex_pid_file=$3
perch_codex_server_argc=$4
shift 4
# A subshell has its own copy of the arguments: rotate the server's N arguments to the end,
# drop the TUI's, and exec. The exec keeps the subshell's pid, which is what `$!` records.
(
  perch_codex_i=0
  perch_codex_tui_argc=$(($# - perch_codex_server_argc))
  while [ "$perch_codex_i" -lt "$perch_codex_server_argc" ]; do
    set -- "$@" "$1"; shift; perch_codex_i=$((perch_codex_i + 1))
  done
  shift "$perch_codex_tui_argc"
  exec "$perch_codex_executable" app-server "$@" --listen "$perch_codex_endpoint" >/dev/null 2>&1
) &
perch_codex_server=$!
shift "$perch_codex_server_argc"
printf '%s\n' "$perch_codex_server" > "$perch_codex_pid_file"
perch_codex_cleanup() {
  if [ -n "$perch_codex_tui" ]; then
    kill "$perch_codex_tui" 2>/dev/null
  fi
  kill "$perch_codex_server" 2>/dev/null
  wait "$perch_codex_server" 2>/dev/null
  rm -f -- "$perch_codex_pid_file"
}
trap perch_codex_cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
perch_codex_attempt=0
while [ ! -S "${perch_codex_endpoint#unix://}" ]; do
  if ! kill -0 "$perch_codex_server" 2>/dev/null || [ "$perch_codex_attempt" -ge 200 ]; then
    printf '%s\n' 'Codex native server could not start. Restart the CLI to retry.' >&2
    exit 1
  fi
  perch_codex_attempt=$((perch_codex_attempt + 1))
  sleep 0.05
done
# Waiting on an asynchronous child lets the shell handle tmux's SIGHUP
# immediately, including while a native turn is still running.
"$perch_codex_executable" --remote "$perch_codex_endpoint" "$@" <&0 &
perch_codex_tui=$!
wait "$perch_codex_tui"
"#;

/// `server_args` go to the shared `codex app-server` (Instructions); the rest of `command`
/// goes to the TUI that connects to it.
pub fn launch(
    key: &AgentKey,
    command: Vec<String>,
    server_args: &[String],
) -> anyhow::Result<Vec<String>> {
    ensure!(!command.is_empty(), "missing Codex executable");
    let paths = paths(key)?;
    Ok(wrap(
        command,
        server_args,
        &paths.extension,
        &format!("unix://{}", paths.socket.display()),
        &paths.extension.with_extension("pid"),
    ))
}

/// The launcher's argv: `server_args`, then every config override the TUI is given (`-c key=value`), go to the
/// app-server too. The app-server loads each thread's config, so an override only the TUI saw (it forwards a few
/// keys of its own, not `project_doc_max_bytes`: Codex 0.166 `tui/src/app_server_session.rs`) never reaches the
/// thread. The TUI keeps its own copy.
fn wrap(
    command: Vec<String>,
    server_args: &[String],
    launcher: &std::path::Path,
    endpoint: &str,
    pid_file: &std::path::Path,
) -> Vec<String> {
    let mut server: Vec<String> = server_args.to_vec();
    let mut args = command[1..].iter();
    while let Some(arg) = args.next() {
        let value = match arg.as_str() {
            "--" => break,
            "-c" | "--config" => args.next().cloned(),
            _ => arg
                .strip_prefix("--config=")
                .or_else(|| arg.strip_prefix("-c").filter(|rest| !rest.is_empty()))
                .map(|value| value.strip_prefix('=').unwrap_or(value).to_string()),
        };
        if let Some(value) = value {
            server.extend(["-c".to_string(), value]);
        }
    }
    let mut wrapped = vec![
        "/bin/sh".into(),
        launcher.to_string_lossy().into_owned(),
        command[0].clone(),
        endpoint.to_string(),
        pid_file.to_string_lossy().into_owned(),
        server.len().to_string(),
    ];
    wrapped.extend(server);
    wrapped.extend(command.into_iter().skip(1));
    wrapped
}

fn message(id: &str, role: &str) -> NativeUiMessage {
    NativeUiMessage {
        id: clip(id, 256),
        role: role.into(),
        ..Default::default()
    }
}
fn content(value: &Value) -> String {
    if let Some(text) = value.as_str() {
        return clip(text, 16 * 1024);
    }
    let mut text = String::new();
    for block in value.as_array().into_iter().flatten() {
        let part = match block["type"].as_str().unwrap_or_default() {
            "text" | "input_text" | "output_text" | "inputText" => {
                block["text"].as_str().unwrap_or_default()
            }
            "image" | "localImage" | "input_image" | "inputImage" => "[attachment in CLI]",
            _ => "",
        };
        text.push_str(&clip(part, (16 * 1024usize).saturating_sub(text.len())));
    }
    text
}
/// The rows a turn's end adds: a stopped turn's quiet status row, and its error.
/// `TurnStatus` is completed | interrupted | failed | inProgress (`codex app-server
/// generate-json-schema`, 0.166).
fn error_rows(turn: &Value) -> Vec<NativeUiMessage> {
    let id = turn["id"].as_str().unwrap_or_default();
    let mut rows = vec![];
    if turn["status"] == "interrupted" {
        rows.push(super::interrupted_row(format!("{id}:interrupted")));
    }
    if let Some(error) = turn["error"]["message"].as_str() {
        let mut row = message(&format!("{id}:error"), "assistant");
        row.error = Some(clip(error, 4096));
        rows.push(row);
    }
    rows
}

/// Every row of some turns, oldest turn first (Codex lists them newest first).
fn turn_rows(turns: &Value) -> Vec<NativeUiMessage> {
    let mut rows = vec![];
    for turn in turns.as_array().into_iter().flatten().rev() {
        for item in turn["items"].as_array().into_iter().flatten() {
            rows.extend(normalize(item));
        }
        rows.extend(error_rows(turn));
    }
    rows
}

fn normalize(item: &Value) -> Vec<NativeUiMessage> {
    let Some(id) = item["id"].as_str() else {
        return vec![];
    };
    let mut row = message(id, "assistant");
    let mut result = vec![];
    match item["type"].as_str().unwrap_or_default() {
        "userMessage" => {
            row.role = "user".into();
            row.text = content(&item["content"]);
        }
        "agentMessage" | "plan" => row.text = content(&item["text"]),
        "reasoning" => {
            row.thinking = clip(
                &item["summary"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join("\n"),
                8 * 1024,
            )
        }
        "commandExecution" | "fileChange" | "mcpToolCall" | "dynamicToolCall" => {
            let (name, input) = match item["type"].as_str().unwrap_or_default() {
                "commandExecution" => (
                    "shell",
                    item["command"].as_str().unwrap_or_default().to_string(),
                ),
                "fileChange" => ("file changes", item["changes"].to_string()),
                _ => (
                    item["tool"].as_str().unwrap_or("Tool"),
                    item["arguments"].to_string(),
                ),
            };
            let state = match item["status"].as_str() {
                Some("inProgress") => Some(NativeUiToolState::Running),
                Some("completed") => Some(NativeUiToolState::Completed),
                Some("failed" | "declined") => Some(NativeUiToolState::Failed),
                _ => None,
            };
            row.tools.push(NativeUiTool {
                name: clip(name, 128),
                input: clip(&input, 8 * 1024),
                id: Some(clip(id, 256)),
                state,
            });
            let output = if item["type"] == "commandExecution" {
                content(&item["aggregatedOutput"])
            } else if item["type"] == "dynamicToolCall" {
                content(&item["contentItems"])
            } else {
                content(&item["result"]["content"])
            };
            if !output.is_empty() {
                let mut tool = message(&format!("{id}:output"), "toolResult");
                tool.text = output;
                tool.tool_name = Some(clip(name, 128));
                tool.tool_call_id = Some(clip(id, 256));
                tool.is_error = state == Some(NativeUiToolState::Failed);
                result.push(tool);
            }
        }
        "functionCallOutput" => {
            row.role = "toolResult".into();
            row.tool_name = item["name"].as_str().map(|name| clip(name, 128));
            row.text = content(&item["output"]);
        }
        _ => return vec![], // Native instructions, hooks, signatures and media are not chat.
    }
    if !row.text.is_empty() || !row.thinking.is_empty() || !row.tools.is_empty() {
        result.insert(0, row);
    }
    result
}

/// An active thread paused on an approval or a `request_user_input` answer
/// (app-server `ThreadStatus::Active { activeFlags }`).
fn waiting_on_human(status: &Value) -> bool {
    status["type"] == "active"
        && status["activeFlags"].as_array().is_some_and(|flags| {
            flags
                .iter()
                .any(|flag| flag == "waitingOnApproval" || flag == "waitingOnUserInput")
        })
}

struct View {
    snapshot: NativeUiSnapshot,
    message_bytes: usize,
    turn: Option<String>,
    next_thread: Option<String>,
    dirty: bool,
}
impl View {
    fn turn_error(&mut self, turn: &Value) {
        for row in error_rows(turn) {
            self.put(row);
        }
    }
    fn put(&mut self, message: NativeUiMessage) {
        // ponytail: at most 128 entries; a linear lookup keeps this bounded
        // view small. Index by native item ID if the history ceiling grows.
        self.message_bytes += serde_json::to_vec(&message).map_or(0, |bytes| bytes.len());
        if let Some(old) = self
            .snapshot
            .messages
            .iter_mut()
            .find(|old| old.id == message.id)
        {
            self.message_bytes -= serde_json::to_vec(old).map_or(0, |bytes| bytes.len());
            *old = message;
        } else {
            self.snapshot.messages.push(message);
        }
        while self.snapshot.messages.len() > 128 || self.message_bytes > 192 * 1024 {
            let removed = self.snapshot.messages.remove(0);
            self.message_bytes -= serde_json::to_vec(&removed).map_or(0, |bytes| bytes.len());
            self.snapshot.truncated = true;
        }
        self.dirty = true;
    }
    fn event(&mut self, event: &Value) {
        let method = event["method"].as_str().unwrap_or_default();
        let params = &event["params"];
        if method == "thread/started" && primary(&params["thread"]) {
            if let Some(id) = params["thread"]["id"]
                .as_str()
                .filter(|id| *id != self.snapshot.provider_session_id)
            {
                self.next_thread = Some(id.into());
            }
        }
        if params["threadId"] != self.snapshot.provider_session_id {
            return;
        }
        match method {
            "turn/started" => {
                self.turn = params["turn"]["id"].as_str().map(str::to_string);
                self.snapshot.running = true;
                self.snapshot.blocked = false;
                self.dirty = true;
            }
            "turn/completed" => {
                self.turn_error(&params["turn"]);
                if self.turn.as_deref() == params["turn"]["id"].as_str() {
                    self.turn = None;
                    self.snapshot.running = false;
                    self.snapshot.blocked = false;
                    self.dirty = true;
                }
            }
            "thread/status/changed" => {
                self.snapshot.running = params["status"]["type"] == "active";
                self.snapshot.blocked = waiting_on_human(&params["status"]);
                self.dirty = true;
            }
            // `last` is the newest request (context, also after compaction); `total` is cumulative spend.
            "thread/tokenUsage/updated" => {
                let usage = &params["tokenUsage"];
                self.snapshot.context = usage["last"]["totalTokens"]
                    .as_u64()
                    .filter(|used| *used > 0)
                    .zip(
                        usage["modelContextWindow"]
                            .as_u64()
                            .filter(|window| *window > 0),
                    )
                    .map(
                        |(used_tokens, window_tokens)| crate::protocol::NativeUiContext {
                            used_tokens,
                            window_tokens,
                            estimated: false,
                        },
                    );
                self.dirty = true;
            }
            "thread/settings/updated" => {
                let settings = &params["threadSettings"];
                self.snapshot.model = settings["model"].as_str().map(|model| clip(model, 256));
                self.snapshot.effort = settings["effort"].as_str().map(|effort| clip(effort, 64));
                self.snapshot.permission_mode = super::session_options::codex_permission_mode(
                    &settings["approvalPolicy"],
                    &settings["sandboxPolicy"],
                    &settings["approvalsReviewer"],
                )
                .map(str::to_string);
                self.dirty = true;
            }
            "item/started" | "item/completed" => {
                for message in normalize(&params["item"]) {
                    self.put(message);
                }
            }
            "item/agentMessage/delta"
            | "item/reasoning/summaryTextDelta"
            | "item/commandExecution/outputDelta" => {
                let Some(id) = params["itemId"].as_str() else {
                    return;
                };
                let output = method == "item/commandExecution/outputDelta";
                let id = if output {
                    format!("{id}:output")
                } else {
                    id.into()
                };
                let mut row = self
                    .snapshot
                    .messages
                    .iter()
                    .find(|row| row.id == id)
                    .cloned()
                    .unwrap_or_else(|| {
                        message(&id, if output { "toolResult" } else { "assistant" })
                    });
                let (field, bound) = if method == "item/reasoning/summaryTextDelta" {
                    (&mut row.thinking, 8 * 1024usize)
                } else {
                    (&mut row.text, 16 * 1024usize)
                };
                field.push_str(&clip(
                    params["delta"].as_str().unwrap_or_default(),
                    bound.saturating_sub(field.len()),
                ));
                self.put(row);
            }
            _ => {}
        }
    }
}
fn primary(thread: &Value) -> bool {
    thread["ephemeral"] == false
        && thread["parentThreadId"].is_null()
        && thread["threadSource"] != "system"
        && thread["id"]
            .as_str()
            .is_some_and(|id| uuid::Uuid::parse_str(id).is_ok())
}

/// Codex answered a request with an error of its own (as opposed to the connection failing).
#[derive(Debug)]
struct Rejected(String);
impl std::fmt::Display for Rejected {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}
impl std::error::Error for Rejected {}

type Peer = WebSocketStream<UnixStream>;
async fn request(
    peer: &mut Peer,
    view: &mut View,
    id: u64,
    method: &str,
    params: Value,
) -> anyhow::Result<Value> {
    tokio::time::timeout(
        Duration::from_secs(2),
        peer.send(Message::Text(
            json!({"id": id, "method": method, "params": params}).to_string(),
        )),
    )
    .await??;
    tokio::time::timeout(Duration::from_secs(15), async {
        while let Some(frame) = peer.next().await {
            let frame = frame?;
            if frame.is_close() {
                break;
            }
            if !frame.is_text() {
                continue;
            }
            let value: Value = serde_json::from_str(frame.to_text()?)?;
            if value["id"] == id && value["method"].is_null() {
                if !value["error"].is_null() {
                    return Err(Rejected(clip(
                        value["error"]["message"]
                            .as_str()
                            .unwrap_or("Codex rejected this action"),
                        4096,
                    ))
                    .into());
                }
                return Ok(value["result"].clone());
            }
            view.event(&value);
        }
        bail!("Codex native connection closed; delivery is unconfirmed")
    })
    .await?
}

async fn connection(
    key: &AgentKey,
    continuation: &mut Option<String>,
    alive: &Arc<dyn Fn() -> bool + Send + Sync>,
    on_snapshot: &Arc<dyn Fn(NativeUiSnapshot) + Send + Sync>,
    snapshots: &watch::Sender<Option<NativeUiSnapshot>>,
    commands: &mut mpsc::Receiver<super::Command>,
    pager: &mut mpsc::Receiver<oneshot::Sender<OlderPageOutcome>>,
) -> anyhow::Result<()> {
    let paths = paths(key)?;
    let pid_path = paths.extension.with_extension("pid");
    let pid_metadata = std::fs::metadata(&pid_path)?;
    ensure!(
        pid_metadata.is_file() && pid_metadata.len() <= 32,
        "invalid native Codex PID file"
    );
    let pid: u32 = std::fs::read_to_string(pid_path)?.trim().parse()?;
    ensure!(pid > 0, "invalid native Codex PID");
    let stream = UnixStream::connect(&paths.socket).await?;
    // No compression negotiation: the native Unix listener rejects it.
    let (mut peer, _) = tokio::time::timeout(
        Duration::from_secs(5),
        tokio_tungstenite::client_async_with_config(
            "ws://localhost/",
            stream,
            Some(WebSocketConfig {
                max_message_size: Some(2 * 1024 * 1024),
                max_frame_size: Some(2 * 1024 * 1024),
                ..Default::default()
            }),
        ),
    )
    .await??;
    let mut view = View {
        snapshot: NativeUiSnapshot {
            version: 1,
            revision: snapshots
                .borrow()
                .as_ref()
                .map_or(0, |snapshot| snapshot.revision),
            pid,
            provider_session_id: String::new(),
            cwd: String::new(),
            model: None,
            running: false,
            blocked: false,
            request: None,
            context: None,
            messages: vec![],
            truncated: false,
            can_load_older: false,
            transcript: None,
            ..Default::default()
        },
        turn: None,
        message_bytes: 0,
        next_thread: None,
        dirty: false,
    };
    // The conversation as far back as it has been asked for (`history.rs`), and Codex's cursor to the
    // turns before the oldest one held. Seeded afresh each time a thread is joined.
    let mut record = super::history::History::default();
    let mut older_cursor: Option<String>;
    let mut id = 1;
    request(&mut peer, &mut view, id, "initialize", json!({"clientInfo":{"name":"perch_native_ui","title":"Perch","version":env!("CARGO_PKG_VERSION")},"capabilities":{"experimentalApi":true,"requestAttestation":false}})).await?;
    peer.send(Message::Text(json!({"method":"initialized"}).to_string()))
        .await?;
    loop {
        if !alive() {
            return Ok(());
        }
        id += 1;
        let loaded = request(&mut peer, &mut view, id, "thread/loaded/list", json!({})).await?;
        let ids = loaded["data"]
            .as_array()
            .context("invalid native thread list")?;
        let requested = view.next_thread.as_ref().or(continuation.as_ref()).cloned();
        let known = requested
            .as_ref()
            .filter(|requested| ids.iter().any(|id| id == *requested));
        ensure!(
            known.is_some() || ids.len() <= 64,
            "too many native threads to discover in this CLI"
        );
        let mut primary_threads = vec![];
        for native in ids
            .iter()
            .filter_map(Value::as_str)
            .filter(|native| known.is_none_or(|known| native == known))
        {
            id += 1;
            let metadata = request(
                &mut peer,
                &mut view,
                id,
                "thread/read",
                json!({"threadId":native}),
            )
            .await?;
            if primary(&metadata["thread"]) {
                primary_threads.push(metadata["thread"].clone());
            }
        }
        let requested = view.next_thread.as_ref().or(continuation.as_ref());
        let selected = primary_threads
            .iter()
            .find(|thread| requested.is_some_and(|id| thread["id"] == *id))
            .cloned()
            .or_else(|| {
                (view.next_thread.is_none() && primary_threads.len() == 1)
                    .then(|| primary_threads[0].clone())
            });
        ensure!(
            selected.is_some() || primary_threads.len() <= 1 || view.next_thread.is_some(),
            "Choose the CLI conversation before opening UI"
        );
        let Some(thread) = selected else {
            tokio::time::sleep(Duration::from_millis(250)).await;
            continue;
        };
        let native = thread["id"]
            .as_str()
            .context("missing native thread ID")?
            .to_string();
        view.next_thread = None;
        view.snapshot.provider_session_id = native.clone();
        view.snapshot.cwd = clip(thread["cwd"].as_str().unwrap_or_default(), 4096);
        view.snapshot.model = thread["model"].as_str().map(|model| clip(model, 256));
        view.snapshot.running = thread["status"]["type"] == "active";
        view.snapshot.blocked = waiting_on_human(&thread["status"]);
        view.snapshot.messages.clear();
        view.message_bytes = 0;
        view.turn = None;
        *continuation = Some(native.clone());
        let rollout = thread["path"].as_str().map(PathBuf::from);
        let waiting_for_history = !rollout.as_ref().is_some_and(|path| path.is_file());
        let history = if waiting_for_history {
            // Codex 0.154 accepts turn/start on a live empty thread, but
            // refuses subscriptions until its first real turn creates the
            // rollout. Never insert a synthetic prompt to bootstrap UI.
            json!({"data":[],"nextCursor":null})
        } else {
            // Only a thread verified loaded in this private CLI server may
            // be joined. Never create a parallel thread for the UI.
            id += 1;
            let joined = request(&mut peer, &mut view, id, "thread/resume",
                json!({"threadId":native,"excludeTurns":true,"initialTurnsPage":{"limit":8,"itemsView":"full","sortDirection":"desc"}})).await?;
            ensure!(
                joined["thread"]["id"] == native,
                "native Codex identity changed"
            );
            view.snapshot.model = joined["model"].as_str().map(|model| clip(model, 256));
            view.snapshot.effort = joined["reasoningEffort"]
                .as_str()
                .map(|effort| clip(effort, 64));
            view.snapshot.permission_mode = super::session_options::codex_permission_mode(
                &joined["approvalPolicy"],
                &joined["sandbox"],
                &joined["approvalsReviewer"],
            )
            .map(str::to_string);
            ensure!(
                joined["initialTurnsPage"].is_object(),
                "Codex did not return native history"
            );
            joined["initialTurnsPage"].clone()
        };
        let arriving = std::mem::take(&mut view.snapshot.messages);
        view.message_bytes = 0;
        view.snapshot.truncated = !history["nextCursor"].is_null();
        for turn in history["data"].as_array().into_iter().flatten().rev() {
            if turn["status"] == "inProgress" {
                view.turn = turn["id"].as_str().map(str::to_string);
            }
        }
        // The view keeps only the newest 128 messages; the whole page goes to the history first, so
        // what that limit cuts is still there to page back to, and older turns follow by cursor.
        let initial = turn_rows(&history["data"]);
        older_cursor = history["nextCursor"].as_str().map(str::to_string);
        record.seed(&native, initial.clone(), older_cursor.is_some());
        for row in initial {
            view.put(row);
        }
        for row in arriving {
            view.put(row);
        }
        view.dirty = true;
        let mut tick = tokio::time::interval(Duration::from_millis(100));
        let discovery_deadline = tokio::time::Instant::now() + Duration::from_millis(500);
        while alive() && view.next_thread.is_none() {
            tokio::select! {
                _ = tick.tick() => {
                    // Codex reports "waiting on approval"; its screen supplies the choices.
                    let request = if view.snapshot.blocked { super::dialog::read(key) } else { None };
                    if request != view.snapshot.request { view.snapshot.request = request; view.dirty = true; }
                    if waiting_for_history && (rollout.as_ref().is_some_and(|path| path.is_file()) || rollout.is_none() && tokio::time::Instant::now() >= discovery_deadline) { break; }
                    if view.dirty {
                        view.dirty = false;
                        view.snapshot.revision += 1;
                        let shown = record.apply(view.snapshot.clone());
                        snapshots.send_replace(Some(shown.clone()));
                        on_snapshot(shown);
                    }
                }
                reply = pager.recv(), if !view.snapshot.provider_session_id.is_empty() => {
                    let Some(reply) = reply else { return Ok(()); };
                    // Messages already held are shown first; only past them does Codex get asked.
                    let outcome = if record.held_older() == 0 && !record.at_start() {
                        id += 1;
                        let page = request(&mut peer, &mut view, id, "thread/turns/list",
                            json!({"threadId":native,"cursor":older_cursor,"limit":8,"itemsView":"full","sortDirection":"desc"})).await;
                        match page {
                            Ok(page) => {
                                older_cursor = page["nextCursor"].as_str().map(str::to_string);
                                record.page_in(turn_rows(&page["data"]), older_cursor.is_some());
                                None
                            }
                            // Codex refusing is an answer; anything else is a connection to rebuild.
                            Err(error) if error.is::<Rejected>() => Some(OlderPageOutcome::Failed),
                            Err(error) => { let _ = reply.send(OlderPageOutcome::Failed); return Err(error); }
                        }
                    } else { None };
                    let outcome = outcome.unwrap_or_else(|| {
                        let added = record.widen();
                        if added > 0 { OlderPageOutcome::Applied } else if record.at_start() { OlderPageOutcome::Exhausted } else { OlderPageOutcome::Unchanged }
                    });
                    if outcome != OlderPageOutcome::Failed {
                        let shown = record.apply(view.snapshot.clone());
                        snapshots.send_replace(Some(shown.clone()));
                        on_snapshot(shown);
                    }
                    let _ = reply.send(outcome);
                }
                command = commands.recv() => {
                    let Some(command) = command else { return Ok(()); };
                    let payload: Value = serde_json::from_str(&command.payload)?;
                    // A prompt asked to steer joins the running turn if there is one, and starts a new turn
                    // if the last one has just ended; Codex's turn is known here, so this is not a race.
                    let steer_prompt = payload["type"] == "prompt" && payload["steer"] == true && view.turn.is_some() && view.snapshot.running;
                    let action = if payload["type"] == "prompt" && !steer_prompt {
                        Some(("turn/start", json!({"threadId":native,"clientUserMessageId":command.id,"input":[{"type":"text","text":payload["text"],"text_elements":[]}]})))
                    } else if payload["type"] == "steer" || steer_prompt {
                        // Into the running turn, which must still be the one the bridge saw: Codex refuses
                        // a steer whose `expectedTurnId` is not the active turn (schema 0.166).
                        view.turn.as_ref().map(|turn| ("turn/steer", json!({"threadId":native,"expectedTurnId":turn,"clientUserMessageId":command.id,"input":[{"type":"text","text":payload["text"],"text_elements":[]}]})))
                    } else { view.turn.as_ref().map(|turn| ("turn/interrupt", json!({"threadId":native,"turnId":turn}))) };
                    if let Some((method, params)) = action {
                        id += 1;
                        let result = request(&mut peer, &mut view, id, method, params).await;
                        if method == "turn/start" {
                            if let Ok(result) = &result {
                                view.turn = result["turn"]["id"].as_str().map(str::to_string);
                                view.snapshot.running = result["turn"]["status"] == "inProgress";
                                view.dirty = true;
                            }
                        }
                        // Codex answering a steer with an error is an answer (no running turn, not steerable),
                        // not a broken connection: the refusal is reported and the connection kept.
                        let refused = method == "turn/steer" && result.as_ref().err().is_some_and(|error| error.is::<Rejected>());
                        // A steer is confirmed by the turn it joined, not by any answer.
                        let result = result.and_then(|answer| {
                            if method == "turn/steer" { ensure!(answer["turnId"].as_str() == view.turn.as_deref(), "Codex steered a different turn than the one running"); }
                            Ok(answer)
                        });
                        let failed = result.is_err() && !refused;
                        let _ = command.reply.send(result.map(|_| true).map_err(|error| error.to_string()));
                        if failed { bail!("native action failed; reconnect without replaying it"); }
                    } else { let _ = command.reply.send(Err(if payload["type"] == "steer" { "No active native turn is available to steer" } else { "No active native turn is available to cancel" }.into())); }
                }
                frame = peer.next() => {
                    let frame = frame.context("Codex native connection closed")??;
                    if frame.is_close() { bail!("Codex native connection closed"); }
                    if frame.is_text() { view.event(&serde_json::from_str::<Value>(frame.to_text()?)?); }
                }
            }
        }
    }
}

pub(super) async fn observe(
    key: &AgentKey,
    mut continuation: Option<String>,
    alive: Arc<dyn Fn() -> bool + Send + Sync>,
    on_snapshot: Arc<dyn Fn(NativeUiSnapshot) + Send + Sync>,
    snapshots: watch::Sender<Option<NativeUiSnapshot>>,
    mut commands: mpsc::Receiver<super::Command>,
    mut pager: mpsc::Receiver<oneshot::Sender<OlderPageOutcome>>,
) {
    let mut last_error = String::new();
    while alive() {
        if let Err(error) = connection(
            key,
            &mut continuation,
            &alive,
            &on_snapshot,
            &snapshots,
            &mut commands,
            &mut pager,
        )
        .await
        {
            snapshots.send_replace(None);
            let message = clip(&error.to_string(), 4096);
            if message != last_error {
                tracing::warn!(session_id = %key.session_id, error = %message, "native Codex UI connection unavailable");
                last_error = message;
            }
        }
        while let Ok(command) = commands.try_recv() {
            let _ = command.reply.send(Err(
                "Codex native connection closed; this action will not be replayed".into(),
            ));
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}

#[cfg(test)]
mod tests {
    /// The app-server gets exactly its N arguments (Instructions) and the TUI exactly its own,
    /// whatever characters they hold; the recorded server pid is the app-server's.
    #[test]
    fn the_launcher_gives_each_child_only_its_own_arguments() {
        use std::os::unix::{fs::PermissionsExt, net::UnixListener};
        use std::process::{Command, Stdio};
        let directory = std::env::temp_dir().join(format!("pc-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        let socket = directory.join("s");
        let _listener = UnixListener::bind(&socket).unwrap();
        let (executable, launcher) = (directory.join("codex"), directory.join("launch.sh"));
        std::fs::write(&launcher, super::LAUNCHER).unwrap();
        std::fs::write(
            &executable,
            "#!/bin/sh\nrole=tui; [ \"$1\" = app-server ] && role=server\nprintf '%s\\n' \"$$\" \"$@\" > \"$PERCH_TEST_OUT/$role\"\nsleep 5\n",
        )
        .unwrap();
        std::fs::set_permissions(&executable, std::fs::Permissions::from_mode(0o700)).unwrap();
        let (server_pid, out) = (directory.join("server.pid"), directory.join("out"));
        std::fs::create_dir(&out).unwrap();
        let instructions = "developer_instructions=\"line one\\nit's $(not run)\"";
        let mut parent = Command::new("/bin/sh")
            .args([
                launcher.to_str().unwrap(),
                executable.to_str().unwrap(),
                &format!("unix://{}", socket.display()),
                server_pid.to_str().unwrap(),
                "2",
                "-c",
                instructions,
                "--add-dir",
                "/a b",
                "resume",
            ])
            .env("PERCH_TEST_OUT", &out)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        // A child's file exists before its text does, so wait for text (and the pid file).
        let written =
            |path: &std::path::Path| std::fs::metadata(path).is_ok_and(|meta| meta.len() > 0);
        for _ in 0..1000 {
            if written(&out.join("server")) && written(&out.join("tui")) && written(&server_pid) {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        let read = |role: &str| std::fs::read_to_string(out.join(role)).unwrap_or_default();
        let (server, tui) = (read("server"), read("tui"));
        let recorded = std::fs::read_to_string(&server_pid).unwrap_or_default();
        let pids: Vec<i32> = [&server, &tui, &recorded]
            .iter()
            .filter_map(|text| text.lines().next()?.trim().parse().ok())
            .collect();
        unsafe {
            libc::kill(parent.id() as i32, libc::SIGHUP);
        }
        let _ = parent.wait();
        for pid in &pids {
            unsafe {
                libc::kill(*pid, libc::SIGKILL);
            }
        }
        let endpoint = format!("unix://{}", socket.display());
        std::fs::remove_dir_all(&directory).unwrap();
        assert_eq!(
            server.lines().skip(1).collect::<Vec<_>>(),
            [
                "app-server",
                "-c",
                instructions,
                "--listen",
                endpoint.as_str()
            ]
        );
        assert_eq!(
            tui.lines().skip(1).collect::<Vec<_>>(),
            ["--remote", endpoint.as_str(), "--add-dir", "/a b", "resume"]
        );
        assert_eq!(
            server.lines().next(),
            recorded.lines().next(),
            "the pid file names the app-server itself"
        );
    }

    use super::*;

    /// A config override given to the Codex TUI (a bot's `project_doc_max_bytes`) reaches the app-server, which
    /// loads the thread's config and so reads the home's instructions file with it; the TUI keeps it as well.
    #[test]
    fn a_config_override_given_to_the_tui_reaches_the_app_server() {
        use std::os::unix::{fs::PermissionsExt, net::UnixListener};
        use std::process::{Command, Stdio};
        let directory = std::env::temp_dir().join(format!("pc-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        let socket = directory.join("s");
        let _listener = UnixListener::bind(&socket).unwrap();
        let (executable, launcher) = (directory.join("codex"), directory.join("launch.sh"));
        std::fs::write(&launcher, LAUNCHER).unwrap();
        std::fs::write(
            &executable,
            // Written whole, then renamed: the test never reads a half-written list.
            "#!/bin/sh\nrole=tui; [ \"$1\" = app-server ] && role=server\nprintf '%s\\n' \"$@\" > \"$PERCH_TEST_OUT/.$role\" && mv \"$PERCH_TEST_OUT/.$role\" \"$PERCH_TEST_OUT/$role\"\nsleep 5\n",
        )
        .unwrap();
        std::fs::set_permissions(&executable, std::fs::Permissions::from_mode(0o700)).unwrap();
        let out = directory.join("out");
        std::fs::create_dir(&out).unwrap();
        let budget = format!(
            "project_doc_max_bytes={}",
            crate::memory::GENERATED_MAX_BYTES
        );
        let endpoint = format!("unix://{}", socket.display());
        let argv = wrap(
            vec![
                executable.to_string_lossy().into_owned(),
                "-c".into(),
                budget.clone(),
                "--config=model=\"m\"".into(),
                "resume".into(),
                "thread-1".into(),
            ],
            &["-c".into(), "developer_instructions=\"x\"".into()],
            &launcher,
            &endpoint,
            &directory.join("server.pid"),
        );
        let mut parent = Command::new(&argv[0])
            .args(&argv[1..])
            .env("PERCH_TEST_OUT", &out)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let written =
            |path: &std::path::Path| std::fs::metadata(path).is_ok_and(|meta| meta.len() > 0);
        for _ in 0..3000 {
            if written(&out.join("server")) && written(&out.join("tui")) {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        let read = |role: &str| std::fs::read_to_string(out.join(role)).unwrap_or_default();
        let (server, tui) = (read("server"), read("tui"));
        unsafe {
            libc::kill(parent.id() as i32, libc::SIGHUP);
        }
        let _ = parent.wait();
        std::fs::remove_dir_all(&directory).unwrap();
        assert_eq!(
            server.lines().collect::<Vec<_>>(),
            [
                "app-server",
                "-c",
                "developer_instructions=\"x\"",
                "-c",
                budget.as_str(),
                "-c",
                "model=\"m\"",
                "--listen",
                endpoint.as_str()
            ]
        );
        assert_eq!(
            tui.lines().collect::<Vec<_>>(),
            [
                "--remote",
                endpoint.as_str(),
                "-c",
                budget.as_str(),
                "--config=model=\"m\"",
                "resume",
                "thread-1"
            ]
        );
    }

    #[test]
    fn closing_the_terminal_stops_both_native_children() {
        use std::os::unix::{fs::PermissionsExt, net::UnixListener};
        use std::process::{Command, Stdio};
        let directory = std::env::temp_dir().join(format!("pc-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        let socket = directory.join("s");
        let _listener = UnixListener::bind(&socket).unwrap();
        let executable = directory.join("codex");
        let launcher = directory.join("launch.sh");
        let server_pid = directory.join("server.pid");
        let tui_pid = directory.join("tui.pid");
        std::fs::write(&launcher, LAUNCHER).unwrap();
        std::fs::write(&executable, "#!/bin/sh\nif [ \"$1\" != app-server ]; then printf '%s' \"$$\" > \"$PERCH_TEST_TUI_PID\"; fi\nexec sleep 60\n").unwrap();
        std::fs::set_permissions(&executable, std::fs::Permissions::from_mode(0o700)).unwrap();
        let mut parent = Command::new("/bin/sh")
            .args([
                launcher.to_str().unwrap(),
                executable.to_str().unwrap(),
                &format!("unix://{}", socket.display()),
                server_pid.to_str().unwrap(),
                "0",
            ])
            .env("PERCH_TEST_TUI_PID", &tui_pid)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        // Both children write their pid when they start. A file can exist before its
        // content does, so wait until both parse; a busy run can take seconds.
        let read_pid = |path: &std::path::Path| -> Option<i32> {
            std::fs::read_to_string(path).ok()?.trim().parse().ok()
        };
        for _ in 0..1000 {
            if read_pid(&server_pid).is_some() && read_pid(&tui_pid).is_some() {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        let children: Vec<i32> = [&server_pid, &tui_pid]
            .into_iter()
            .filter_map(|path| read_pid(path))
            .collect();
        unsafe {
            libc::kill(parent.id() as i32, libc::SIGHUP);
        }
        let mut exited = false;
        for _ in 0..100 {
            if parent.try_wait().unwrap().is_some() {
                exited = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        let stopped = children
            .iter()
            .all(|pid| unsafe { libc::kill(*pid, 0) != 0 });
        // Clean up even if a regression makes either child outlive its terminal.
        for pid in &children {
            unsafe {
                libc::kill(*pid, libc::SIGKILL);
            }
        }
        let _ = parent.kill();
        let _ = parent.wait();
        std::fs::remove_dir_all(directory).unwrap();
        assert_eq!(children.len(), 2);
        assert!(
            exited && stopped,
            "closing tmux must stop the native TUI and server"
        );
    }

    /// Codex lists turns newest first; the chat reads them oldest first, each turn's rows then its end.
    #[test]
    fn turns_become_rows_oldest_first_with_their_endings() {
        let turns = json!([
            {"id":"t2","status":"failed","error":{"message":"boom"},"items":[{"id":"u2","type":"userMessage","content":[{"type":"text","text":"again"}]}]},
            {"id":"t1","status":"interrupted","items":[{"id":"u1","type":"userMessage","content":[{"type":"text","text":"first"}]}]},
        ]);
        let rows: Vec<_> = turn_rows(&turns).into_iter().map(|row| row.id).collect();
        assert_eq!(rows, ["u1", "t1:interrupted", "u2", "t2:error"]);
        assert!(turn_rows(&json!(null)).is_empty());
    }

    #[test]
    fn native_projection_excludes_system_threads_and_private_payloads() {
        let mut thread = json!({"id":uuid::Uuid::new_v4().to_string(),"ephemeral":false,"parentThreadId":null,"threadSource":"user"});
        assert!(primary(&thread));
        thread["ephemeral"] = true.into();
        thread["threadSource"] = "system".into();
        assert!(!primary(&thread));
        assert!(normalize(
            &json!({"id":"hook","type":"hookPrompt","fragments":["private instructions"]})
        )
        .is_empty());
        let user = normalize(
            &json!({"id":"user","type":"userMessage","content":[{"type":"text","text":"é".repeat(20_000)},{"type":"image","url":"data:image/png;base64,private"}]}),
        );
        assert!(user[0].text.len() <= 16 * 1024);
        assert!(!serde_json::to_string(&user).unwrap().contains("private"));
        let tool = normalize(
            &json!({"id":"tool","type":"commandExecution","command":"read sentinel.txt","status":"completed","aggregatedOutput":"unique sentinel"}),
        );
        assert_eq!(tool[0].tools[0].name, "shell");
        assert_eq!(tool[1].role, "toolResult");
        assert_eq!(tool[1].text, "unique sentinel");
        let dynamic = normalize(
            &json!({"id":"dynamic","type":"dynamicToolCall","tool":"read","arguments":{},"contentItems":[{"type":"inputText","text":"native result"},{"type":"inputImage","imageUrl":"private media"}]}),
        );
        assert_eq!(dynamic[1].text, "native result[attachment in CLI]");
        assert!(!serde_json::to_string(&dynamic)
            .unwrap()
            .contains("private media"));
        let key = AgentKey::new("workspace", "session", "codex").unwrap();
        let mut view = View {
            snapshot: NativeUiSnapshot {
                version: 1,
                revision: 0,
                pid: 1,
                provider_session_id: "native".into(),
                cwd: "/workspace".into(),
                model: None,
                running: true,
                blocked: false,
                request: None,
                context: None,
                messages: vec![],
                truncated: false,
                can_load_older: false,
                transcript: None,
                ..Default::default()
            },
            message_bytes: 0,
            turn: Some("turn".into()),
            next_thread: None,
            dirty: false,
        };
        for index in 0..150 {
            let mut row = message(&index.to_string(), "assistant");
            row.text = "é".repeat(8192);
            view.put(row);
        }
        assert!(view.snapshot.truncated && view.message_bytes <= 192 * 1024);
        view.event(&json!({"method":"thread/status/changed","params":{"threadId":"native","status":{"type":"active","activeFlags":["waitingOnApproval"]}}}));
        assert!(view.snapshot.running && view.snapshot.blocked);
        view.event(&json!({"method":"thread/status/changed","params":{"threadId":"native","status":{"type":"active","activeFlags":[]}}}));
        assert!(view.snapshot.running && !view.snapshot.blocked);
        view.event(&json!({"method":"thread/status/changed","params":{"threadId":"native","status":{"type":"active","activeFlags":["waitingOnUserInput"]}}}));
        assert!(view.snapshot.blocked);
        view.event(&json!({"method":"thread/tokenUsage/updated","params":{"threadId":"native","tokenUsage":{"total":{"totalTokens":900000},"last":{"totalTokens":42000},"modelContextWindow":272000}}}));
        let context = view.snapshot.context.clone().unwrap();
        assert_eq!(
            (
                context.used_tokens,
                context.window_tokens,
                context.estimated
            ),
            (42_000, 272_000, false)
        );
        view.event(&json!({"method":"thread/tokenUsage/updated","params":{"threadId":"native","tokenUsage":{"last":{"totalTokens":0},"modelContextWindow":272000}}}));
        assert!(view.snapshot.context.is_none());
        // Read-back of the thread's own settings, not a guess from how Perch launched it.
        view.event(&json!({"method":"thread/settings/updated","params":{"threadId":"native","threadSettings":{"model":"gpt-5.6-luna","effort":"low","approvalPolicy":"on-request","sandboxPolicy":{"type":"readOnly"},"approvalsReviewer":"user"}}}));
        assert_eq!(view.snapshot.model.as_deref(), Some("gpt-5.6-luna"));
        assert_eq!(view.snapshot.effort.as_deref(), Some("low"));
        assert_eq!(view.snapshot.permission_mode.as_deref(), Some("read-only"));
        view.event(&json!({"method":"turn/completed","params":{"threadId":"native","turn":{"id":"stopped","status":"interrupted"}}}));
        let stopped = view.snapshot.messages.last().unwrap();
        assert_eq!(
            (
                stopped.id.as_str(),
                stopped.role.as_str(),
                stopped.text.as_str()
            ),
            ("stopped:interrupted", "system", "Conversation interrupted")
        );
        view.event(&json!({"method":"turn/completed","params":{"threadId":"native","turn":{"id":"turn","status":"failed","error":{"message":"native failure"}}}}));
        assert!(!view.snapshot.running && !view.snapshot.blocked);
        assert_eq!(
            view.snapshot.messages.last().unwrap().error.as_deref(),
            Some("native failure")
        );
        assert_eq!(
            view.message_bytes,
            view.snapshot
                .messages
                .iter()
                .map(|row| serde_json::to_vec(row).unwrap().len())
                .sum::<usize>()
        );
        let args = launch(
            &key,
            vec![
                "/native/codex".into(),
                "resume".into(),
                "literal '$() session".into(),
            ],
            &["-c".into(), "developer_instructions=\"a b\"".into()],
        )
        .unwrap();
        assert_eq!(
            &args[5..],
            &[
                "2",
                "-c",
                "developer_instructions=\"a b\"",
                "resume",
                "literal '$() session"
            ]
        );
    }
}
