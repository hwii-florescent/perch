//! Native CLI UI bridges: Pi/OMP extension sockets and Claude hooks/transcripts.
//! Each interactive provider owns its conversation and turn loop. Perch observes
//! native state and forwards explicit controls without a second provider process.
use crate::{
    agent_fleet::AgentKey,
    agent_runtime::terminal_key,
    protocol::{CommandEntry, NativeUiMessage, NativeUiSnapshot, OlderPageOutcome},
};
use anyhow::{bail, ensure, Context};
use serde::Deserialize;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::UnixStream,
    sync::{mpsc, oneshot, watch},
};

pub mod catalog;
pub mod claude;
pub mod codex;
pub mod command_envelope;
pub mod dialog;
pub mod edits;
pub mod file_links;
pub mod history;
pub mod opencode;
pub mod option_pickers;
pub mod session_options;
pub mod subagents;
pub mod tasks;
pub mod transcript;
pub mod turn_diffs;
pub mod typed;

/// The quiet status row a stopped turn leaves (Orca `NATIVE_CHAT_INTERRUPTED_STATUS_TEXT`): role
/// `system`, so it is neither a prompt nor an answer and is never recalled or copied as one.
pub(crate) const INTERRUPTED_STATUS_TEXT: &str = "Conversation interrupted";

pub(crate) fn interrupted_row(id: String) -> crate::protocol::NativeUiMessage {
    crate::protocol::NativeUiMessage {
        id,
        role: "system".into(),
        text: INTERRUPTED_STATUS_TEXT.into(),
        ..Default::default()
    }
}

fn clip(text: &str, limit: usize) -> String {
    let mut end = text.len().min(limit);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_string()
}

/// A tool's input as JSON text with each long string shortened (a file's whole contents, a patch),
/// so a size limit applied afterwards rarely cuts the object itself and its path stays readable.
pub(crate) fn bounded_json(value: &serde_json::Value) -> String {
    shortened(value, 300, &mut false).to_string()
}

/// Strings of an edit tool's input kept this long, so an edit card shows what was written.
const EDIT_STRING_LIMIT: usize = 12 * 1024;

/// Like `bounded_json` for a file-edit tool, whose strings are the change itself. A string that
/// still had to be cut sets `_perchClipped` on the input object, so a card made from it says it
/// is truncated instead of showing a diff of half the text as if it were whole.
pub(crate) fn bounded_edit_json(value: &serde_json::Value) -> String {
    let mut clipped = false;
    let mut shortened = shortened(value, EDIT_STRING_LIMIT, &mut clipped);
    if let (true, Some(fields)) = (clipped, shortened.as_object_mut()) {
        fields.insert(edits::CLIPPED_KEY.into(), serde_json::Value::Bool(true));
    }
    shortened.to_string()
}

fn shortened(value: &serde_json::Value, limit: usize, clipped: &mut bool) -> serde_json::Value {
    use serde_json::Value;
    match value {
        Value::String(text) if text.len() > limit => {
            *clipped = true;
            Value::String(format!("{}…", clip(text, limit)))
        }
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|item| shortened(item, limit, clipped))
                .collect(),
        ),
        Value::Object(fields) => Value::Object(
            fields
                .iter()
                .map(|(key, value)| (key.clone(), shortened(value, limit, clipped)))
                .collect(),
        ),
        other => other.clone(),
    }
}

/// What a page request came to, from the snapshot before it and the one after.
fn paging_outcome(before: &NativeUiSnapshot, after: &NativeUiSnapshot) -> OlderPageOutcome {
    if after.messages.len() > before.messages.len() {
        OlderPageOutcome::Applied
    } else if !after.truncated || !after.can_load_older {
        OlderPageOutcome::Exhausted
    } else {
        OlderPageOutcome::Unchanged
    }
}

const MAX_FRAME: usize = 256 * 1024;
const MAX_BRIDGES: usize = 128;

pub(crate) const PROVIDERS: &[&str] = &["claude", "codex", "pi", "omp", "opencode"];

pub fn supported(provider: &str) -> bool {
    cfg!(unix) && PROVIDERS.contains(&provider)
}

pub struct NativePaths {
    pub extension: PathBuf,
    pub socket: PathBuf,
}

/// Perch's private directory for native bridges: owned by this user, mode 0700, resolved past
/// the `/tmp` link.
fn private_root() -> anyhow::Result<PathBuf> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
        let uid = unsafe { libc::geteuid() };
        // Unit tests get a directory of their own, so their keys never pile up beside the app's.
        let root = PathBuf::from(if cfg!(test) {
            format!("/tmp/perch-native-test-{uid}")
        } else {
            format!("/tmp/perch-native-{uid}")
        });
        if let Err(error) = std::fs::DirBuilder::new().mode(0o700).create(&root) {
            if error.kind() != std::io::ErrorKind::AlreadyExists {
                return Err(error.into());
            }
        }
        let metadata = std::fs::symlink_metadata(&root)?;
        ensure!(
            metadata.is_dir()
                && !metadata.file_type().is_symlink()
                && metadata.uid() == uid
                && metadata.permissions().mode() & 0o077 == 0,
            "native UI directory must be owned by this user with mode 0700"
        );
        // Resolve the *parent* chain only — the check above already refused a
        // symlinked root, so this cannot follow one into somebody else's
        // directory. codex 0.154.0 refuses to bind an app-server socket whose
        // path contains a symlinked component, and on macOS `/tmp` is exactly
        // that (a link to `/private/tmp`), so the literal path would fail
        // every native codex launch. Both spellings name the same inode, so a
        // session started before this still reconnects.
        Ok(std::fs::canonicalize(&root)?)
    }
    #[cfg(not(unix))]
    {
        bail!("native CLI UI requires a Unix host")
    }
}

/// A run's notes folder: plain files the agents of the run read on demand (a message too long
/// for a prompt is one). Private to this user, never injected into a session. `run_id` is its
/// lead's session id.
pub fn notes_dir(run_id: &str) -> anyhow::Result<PathBuf> {
    use std::os::unix::fs::DirBuilderExt;
    ensure!(
        !run_id.is_empty()
            && run_id.len() <= 128
            && run_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_')),
        "a run id is letters, digits, - and _"
    );
    let dir = private_root()?.join("notes").join(run_id);
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&dir)?;
    Ok(dir)
}

/// Remove a run's notes folder once its lead is gone. A missing folder is not an error.
pub fn remove_notes_dir(run_id: &str) {
    let Ok(root) = private_root() else { return };
    // Only a plain run id names a folder here: nothing with a separator or a dot can climb out.
    if run_id.is_empty()
        || !run_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    {
        return;
    }
    let _ = std::fs::remove_dir_all(root.join("notes").join(run_id));
}

/// Delete every private file of these keys: each one's bridge file, socket, hook events,
/// instructions and shell wrapper is named `<key name>.*`. Only for runtimes confirmed gone.
pub fn remove_files(keys: &[AgentKey]) {
    for path in private_files(keys) {
        // A symlink is removed, never followed.
        let _ = if path.symlink_metadata().is_ok_and(|meta| meta.is_dir()) {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path)
        };
    }
}

/// Mark every private file of these keys, and the run's notes folders named by `runs`, as just
/// used. The OS deletes temp files nobody touched for days (macOS `tmp_cleaner`), but a runtime
/// that is still alive relies on them for as long as it lives: its Claude `--settings` file, its
/// bridge socket and hook events, its Instructions, its shell wrapper and launch marker. Only for
/// runtimes confirmed alive; contents are never changed.
pub fn keep_files(keys: &[AgentKey], runs: &[String]) {
    // The notes root is ours; one that is not a plain folder (a link) is left alone.
    let notes = private_root()
        .map(|root| root.join("notes"))
        .ok()
        .filter(|notes| std::fs::symlink_metadata(notes).is_ok_and(|meta| meta.is_dir()));
    let notes = notes.iter().flat_map(|notes| {
        runs.iter()
            .filter(|run| {
                !run.is_empty()
                    && run
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
            })
            .map(|run| notes.join(run))
    });
    for path in private_files(keys).into_iter().chain(notes) {
        touch_tree(&path, 3);
    }
}

/// Mark `path` (a link itself, never what it points to) and what is in it as just used. Hook event
/// files get their access time only: Claude's bridge orders them by modification time, so that must
/// stay the time the hook wrote them.
fn touch_tree(path: &std::path::Path, depth: u8) {
    use std::os::unix::ffi::OsStrExt;
    let Ok(meta) = std::fs::symlink_metadata(path) else {
        return;
    };
    if let Ok(name) = std::ffi::CString::new(path.as_os_str().as_bytes()) {
        let event = path
            .extension()
            .is_some_and(|extension| extension == "event");
        let times = [
            libc::timespec {
                tv_sec: 0,
                tv_nsec: libc::UTIME_NOW,
            },
            libc::timespec {
                tv_sec: 0,
                tv_nsec: if event {
                    libc::UTIME_OMIT
                } else {
                    libc::UTIME_NOW
                },
            },
        ];
        unsafe {
            libc::utimensat(
                libc::AT_FDCWD,
                name.as_ptr(),
                times.as_ptr(),
                libc::AT_SYMLINK_NOFOLLOW,
            )
        };
    }
    if depth > 0 && meta.is_dir() {
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                touch_tree(&entry.path(), depth - 1);
            }
        }
    }
}

/// What the private directory holds for these keys: every entry named `<key name>.*`.
fn private_files(keys: &[AgentKey]) -> Vec<PathBuf> {
    let Ok(prefixes) = keys
        .iter()
        .map(|key| paths(key).map(|paths| paths.socket.with_extension("")))
        .collect::<anyhow::Result<Vec<_>>>()
    else {
        return Vec::new();
    };
    let Some(root) = prefixes.first().and_then(|path| path.parent()) else {
        return Vec::new();
    };
    let prefixes: Vec<String> = prefixes
        .iter()
        .filter_map(|path| Some(format!("{}.", path.file_name()?.to_str()?)))
        .collect();
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|entry| {
            let name = entry.file_name();
            prefixes
                .iter()
                .any(|prefix| name.to_string_lossy().starts_with(prefix))
        })
        .map(|entry| entry.path())
        .collect()
}

pub fn paths(key: &AgentKey) -> anyhow::Result<NativePaths> {
    #[cfg(unix)]
    {
        let root = private_root()?;
        let hash = terminal_key(key);
        let name = &hash[6..38];
        Ok(NativePaths {
            extension: root.join(format!(
                "{name}.{}",
                match key.agent_id.as_str() {
                    "claude" => "json",
                    "codex" => "sh",
                    "opencode" => "mjs",
                    _ => "ts",
                }
            )),
            socket: root.join(format!("{name}.sock")),
        })
    }
    #[cfg(not(unix))]
    {
        let _ = key;
        bail!("native CLI UI requires a Unix host")
    }
}

/// Materialize a private extension before launching. A live socket is never
/// replaced, including when another core tries to launch the same identity.
pub fn prepare(key: &AgentKey, provider: &str, fresh: bool) -> anyhow::Result<NativePaths> {
    ensure!(supported(provider), "provider has no native UI bridge");
    let paths = paths(key)?;
    if fresh && paths.socket.exists() {
        match std::os::unix::net::UnixStream::connect(&paths.socket) {
            Ok(_) => bail!("the native CLI session is already running"),
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::ConnectionRefused | std::io::ErrorKind::NotFound
                ) =>
            {
                let _ = std::fs::remove_file(&paths.socket);
            }
            Err(error) => return Err(error.into()),
        }
    }
    let source = if provider == "codex" {
        codex::LAUNCHER.to_string()
    } else if provider == "opencode" {
        include_str!("opencode-plugin.mjs").replace(
            "\"__PERCH_NATIVE_SOCKET__\"",
            &serde_json::to_string(&paths.socket)?,
        )
    } else if provider == "claude" {
        claude::settings(&paths.extension, fresh, claude::cli_version().as_deref())?
    } else {
        include_str!("pi-extension.ts")
            .replace(
                "\"__PERCH_NATIVE_SOCKET__\"",
                &serde_json::to_string(&paths.socket)?,
            )
            .replace(
                "\"__PERCH_NATIVE_PROVIDER__\"",
                &serde_json::to_string(provider)?,
            )
    };
    write_private(&paths.extension, &source)?;
    Ok(paths)
}

/// Write what `provider` reads from its Instructions file, privately (0600, replaced
/// atomically), and return its path. Written from the session's pin on every launch, so wake and
/// resume pass the same bytes as the first launch.
pub(crate) fn write_instructions_file(
    key: &AgentKey,
    provider: &str,
    pinned: &crate::instructions::Pinned,
) -> anyhow::Result<PathBuf> {
    let path = paths(key)?
        .extension
        .with_extension(format!("instructions.{provider}.md"));
    write_private(&path, &pinned.file_text(provider))?;
    Ok(path)
}

/// Remove the Instructions file [`write_instructions_file`] wrote for `key`'s `provider`, once its agent is confirmed
/// gone: the next launch writes it again from what is current.
pub(crate) fn remove_instructions_file(key: &AgentKey, provider: &str) -> anyhow::Result<()> {
    let path = paths(key)?
        .extension
        .with_extension(format!("instructions.{provider}.md"));
    match std::fs::remove_file(path) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}

fn write_private(path: &std::path::Path, source: &str) -> anyhow::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result = (|| -> anyhow::Result<()> {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&temporary)?;
        file.write_all(source.as_bytes())?;
        file.sync_all()?;
        std::fs::rename(&temporary, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum NativeEvent {
    Snapshot {
        #[serde(flatten)]
        snapshot: Box<NativeUiSnapshot>,
    },
    Ack {
        #[serde(rename = "requestId")]
        request_id: String,
        accepted: bool,
        #[serde(default)]
        error: Option<String>,
    },
    /// What the running CLI itself offers after `/`: extensions, prompt templates and skills.
    Commands { commands: Vec<CommandEntry> },
    /// The answer to a `page` request: messages older than the one asked about, oldest first.
    Page {
        #[serde(rename = "requestId")]
        request_id: String,
        messages: Vec<NativeUiMessage>,
        more: bool,
    },
}

struct Command {
    id: String,
    payload: String,
    reply: oneshot::Sender<Result<bool, String>>,
}

pub struct NativeBridge {
    key: AgentKey,
    snapshot: watch::Receiver<Option<NativeUiSnapshot>>,
    commands: mpsc::Sender<Command>,
    slash: Arc<Mutex<Vec<CommandEntry>>>,
    /// How many messages a Claude snapshot may hold; `load_older` raises it.
    window: Arc<std::sync::atomic::AtomicUsize>,
    /// One page request at a time: a second one waits and then reads the next page.
    paging: tokio::sync::Mutex<()>,
    /// Pi and OMP: asks the bridge task, which keeps their conversation (`history.rs`), for a page.
    pager: mpsc::Sender<oneshot::Sender<OlderPageOutcome>>,
}
impl NativeBridge {
    /// Read one page further back (`agent.ui.older`). Claude's bridge can: the core reads its
    /// transcript file itself. Pi and OMP can, all the way back: their extension sends pages the core
    /// keeps. Codex can too, through its turn cursor. OpenCode sends a fixed window. The longer snapshot
    /// reaches viewers the usual way; this says what came of the request.
    pub async fn load_older(&self) -> OlderPageOutcome {
        use std::sync::atomic::Ordering::Relaxed;
        let _one_at_a_time = self.paging.lock().await;
        let Some(before) = self.latest() else {
            return OlderPageOutcome::Failed;
        };
        if matches!(self.key.agent_id.as_str(), "pi" | "omp" | "codex") {
            if !before.truncated {
                return OlderPageOutcome::Exhausted;
            }
            let (reply, outcome) = oneshot::channel();
            if self.pager.try_send(reply).is_err() {
                return OlderPageOutcome::Failed;
            }
            return match tokio::time::timeout(Duration::from_secs(15), outcome).await {
                Ok(Ok(outcome)) => outcome,
                _ => OlderPageOutcome::Failed,
            };
        }
        if !before.truncated || self.key.agent_id != "claude" {
            return OlderPageOutcome::Exhausted;
        }
        // Watch for the longer snapshot before asking, so it cannot slip past.
        let mut receiver = self.snapshot.clone();
        let window = self.window.load(Relaxed);
        if window >= claude::MAX_WINDOW {
            return OlderPageOutcome::Exhausted;
        }
        self.window
            .store((window + claude::PAGE).min(claude::MAX_WINDOW), Relaxed);
        let wait = async {
            loop {
                if receiver.changed().await.is_err() {
                    return None;
                }
                let after = receiver.borrow().clone()?;
                if after.revision > before.revision
                    && after.provider_session_id == before.provider_session_id
                {
                    return Some(after);
                }
            }
        };
        match tokio::time::timeout(Duration::from_secs(10), wait).await {
            Ok(Some(after)) => paging_outcome(&before, &after),
            _ => OlderPageOutcome::Failed,
        }
    }

    /// The slash commands the CLI reported for this session; empty until it has, and for CLIs that
    /// report none over the bridge.
    pub fn slash_commands(&self) -> Vec<CommandEntry> {
        self.slash.lock().unwrap().clone()
    }
    /// The most recent snapshot, if one has arrived; never waits.
    pub fn latest(&self) -> Option<NativeUiSnapshot> {
        self.snapshot.borrow().clone()
    }
    pub async fn snapshot(&self) -> anyhow::Result<NativeUiSnapshot> {
        let mut receiver = self.snapshot.clone();
        let result = tokio::time::timeout(Duration::from_secs(10), async {
            loop {
                if let Some(snapshot) = receiver.borrow().clone() {
                    return Ok(snapshot);
                }
                receiver
                    .changed()
                    .await
                    .context("native CLI UI disconnected")?;
            }
        })
        .await;
        if result.is_err() && self.key.agent_id == "opencode" {
            use std::io::Read;
            if let Ok(file) =
                std::fs::File::open(paths(&self.key)?.extension.with_extension("tui.json.error"))
            {
                let mut message = String::new();
                file.take(4096).read_to_string(&mut message)?;
                bail!("{}", message.trim());
            }
        }
        result.context("waiting for the CLI's native UI bridge timed out")?
    }
    // Called while the runtime's input authority lock is held. Once enqueued,
    // this command has the same ordering guarantee as accepted PTY input.
    /// A prompt that, if a turn is running, goes into it (`steer`) rather than behind it. Pi, OMP and
    /// Codex decide at their end, where "running" is known exactly, so a turn that has just ended starts
    /// a new one instead of failing the steer. Claude and OpenCode ignore the flag.
    pub fn enqueue_prompt(
        &self,
        id: &str,
        text: &str,
        steer: bool,
    ) -> anyhow::Result<oneshot::Receiver<Result<bool, String>>> {
        let mut payload = serde_json::json!({ "type": "prompt", "requestId": id, "text": text });
        if steer {
            payload["steer"] = true.into();
        }
        self.send(id, payload)
    }

    pub fn enqueue(
        &self,
        id: &str,
        text: Option<&str>,
    ) -> anyhow::Result<oneshot::Receiver<Result<bool, String>>> {
        let payload = match text {
            Some(text) => serde_json::json!({ "type": "prompt", "requestId": id, "text": text }),
            None => serde_json::json!({ "type": "cancel", "requestId": id }),
        };
        self.send(id, payload)
    }

    /// Put `text` into the provider's *running* turn (Codex `turn/steer`, Pi and OMP `deliverAs:
    /// "steer"`), answered only when a turn runs. Claude has no such bridge command: its steer is a
    /// typed prompt that Claude's own queue absorbs (`enqueue` and a verified write).
    pub fn enqueue_steer(
        &self,
        id: &str,
        text: &str,
    ) -> anyhow::Result<oneshot::Receiver<Result<bool, String>>> {
        anyhow::ensure!(
            self.key.agent_id != "claude",
            "Claude takes a steer through its own prompt queue"
        );
        self.send(
            id,
            serde_json::json!({ "type": "steer", "requestId": id, "text": text }),
        )
    }

    /// Whether the provider reports its turn over (no turn running) within `within`: the event that
    /// confirms an interrupt. A bridge that went away is not a confirmation.
    pub async fn wait_turn_end(&self, within: Duration) -> bool {
        let mut receiver = self.snapshot.clone();
        tokio::time::timeout(within, async {
            loop {
                if receiver
                    .borrow()
                    .as_ref()
                    .is_some_and(|snapshot| !snapshot.running)
                {
                    return true;
                }
                if receiver.changed().await.is_err() {
                    return false;
                }
            }
        })
        .await
        .unwrap_or(false)
    }

    fn send(
        &self,
        id: &str,
        mut payload: serde_json::Value,
    ) -> anyhow::Result<oneshot::Receiver<Result<bool, String>>> {
        let (tx, rx) = oneshot::channel();
        if self.key.agent_id == "claude" {
            payload["after"] = claude::prompt_stamp(&paths(&self.key)?.extension).into();
        }
        self.commands
            .try_send(Command {
                id: id.to_string(),
                payload: serde_json::to_string(&payload)? + "\n",
                reply: tx,
            })
            .map_err(|_| {
                anyhow::anyhow!("native CLI is disconnected or its command queue is full")
            })?;
        Ok(rx)
    }
}

#[derive(Default)]
pub struct NativeUiRegistry {
    bridges: Mutex<HashMap<AgentKey, Arc<NativeBridge>>>,
}
impl NativeUiRegistry {
    pub fn get(&self, key: &AgentKey) -> Option<Arc<NativeBridge>> {
        self.bridges.lock().unwrap().get(key).cloned()
    }
    /// The latest snapshot of a bridge of `session_id`, the one of `provider` first, with its key.
    pub fn latest_of_session(
        &self,
        session_id: &str,
        provider: &str,
    ) -> Option<(AgentKey, NativeUiSnapshot)> {
        let mut bridges: Vec<(AgentKey, Arc<NativeBridge>)> = self
            .bridges
            .lock()
            .unwrap()
            .iter()
            .filter(|(key, _)| key.session_id == session_id)
            .map(|(key, bridge)| (key.clone(), bridge.clone()))
            .collect();
        bridges.sort_by_key(|(key, _)| key.agent_id != provider);
        bridges
            .into_iter()
            .find_map(|(key, bridge)| Some((key, bridge.latest()?)))
    }
    pub fn start(
        self: &Arc<Self>,
        key: AgentKey,
        provider_session_id: Option<String>,
        alive: Arc<dyn Fn() -> bool + Send + Sync>,
        on_snapshot: Arc<dyn Fn(NativeUiSnapshot) + Send + Sync>,
    ) -> anyhow::Result<()> {
        let mut bridges = self.bridges.lock().unwrap();
        if bridges.contains_key(&key) {
            return Ok(());
        }
        ensure!(
            bridges.len() < MAX_BRIDGES,
            "too many native UI connections"
        );
        let socket = paths(&key)?.socket;
        let (snapshot_tx, snapshot) = watch::channel(None);
        let (commands, mut commands_rx) = mpsc::channel::<Command>(16);
        let slash = Arc::new(Mutex::new(Vec::new()));
        let window = Arc::new(std::sync::atomic::AtomicUsize::new(claude::WINDOW));
        let (pager, mut pager_rx) = mpsc::channel::<oneshot::Sender<OlderPageOutcome>>(4);
        bridges.insert(
            key.clone(),
            Arc::new(NativeBridge {
                key: key.clone(),
                snapshot,
                commands,
                slash: slash.clone(),
                window: window.clone(),
                paging: tokio::sync::Mutex::new(()),
                pager,
            }),
        );
        let registry = Arc::downgrade(self);
        tokio::spawn(async move {
            if matches!(key.agent_id.as_str(), "claude" | "codex") {
                if key.agent_id == "codex" {
                    codex::observe(
                        &key,
                        provider_session_id,
                        alive,
                        on_snapshot,
                        snapshot_tx,
                        commands_rx,
                        pager_rx,
                    )
                    .await;
                } else {
                    claude::observe(&key, alive, on_snapshot, snapshot_tx, commands_rx, window)
                        .await;
                }
                if let Some(registry) = registry.upgrade() {
                    registry.bridges.lock().unwrap().remove(&key);
                }
                return;
            }
            let mut pending = HashMap::<String, oneshot::Sender<Result<bool, String>>>::new();
            // Pi and OMP: the conversation as far back as it has been asked for, and the page request
            // in flight (its id and who is waiting). Kept across reconnects; a new session resets it.
            let paged = matches!(key.agent_id.as_str(), "pi" | "omp");
            let mut history = history::History::default();
            let mut awaiting: Option<(String, oneshot::Sender<OlderPageOutcome>)> = None;
            while alive() {
                let stream = match UnixStream::connect(&socket).await {
                    Ok(stream) => stream,
                    Err(_) => {
                        tokio::time::sleep(Duration::from_millis(250)).await;
                        continue;
                    }
                };
                let (reader, mut writer) = stream.into_split();
                let mut reader = BufReader::new(reader);
                let mut line = Vec::new();
                // The extension knows a human is needed; the screen supplies the choices, and the
                // dialog may draw after the event, so keep reading while blocked.
                let mut last: Option<NativeUiSnapshot> = None;
                let mut dialog_tick = tokio::time::interval(Duration::from_millis(100));
                loop {
                    if !alive() {
                        break;
                    }
                    pending.retain(|_, reply| !reply.is_closed());
                    if awaiting
                        .as_ref()
                        .is_some_and(|(_, reply)| reply.is_closed())
                    {
                        awaiting = None;
                    }
                    tokio::select! {
                        _ = dialog_tick.tick(), if last.as_ref().is_some_and(|s| s.blocked) => {
                            if let Some(shown) = last.as_mut() {
                                let request = dialog::read(&key);
                                if request != shown.request {
                                    shown.request = request;
                                    on_snapshot(shown.clone());
                                    let _ = snapshot_tx.send(Some(shown.clone()));
                                }
                            }
                        }
                        frame = read_frame(&mut reader, &mut line) => {
                            let event = match frame.and_then(|_| serde_json::from_slice::<NativeEvent>(&line).map_err(Into::into)) {
                                Ok(event) => event, Err(_) => break,
                            };
                            match event {
                                NativeEvent::Snapshot { mut snapshot } => {
                                    if snapshot.version != 1 || (snapshot.provider_session_id.is_empty() && key.agent_id != "opencode") || snapshot.messages.len() > 129 { break; }
                                    if snapshot.blocked { snapshot.request = dialog::read(&key); }
                                    let snapshot = if paged { history.apply(*snapshot) } else { *snapshot };
                                    last = Some(snapshot.clone());
                                    on_snapshot(snapshot.clone());
                                    let _ = snapshot_tx.send(Some(snapshot));
                                }
                                NativeEvent::Commands { commands } => {
                                    // Bounded like every other frame from the CLI's process.
                                    *slash.lock().unwrap() = commands.into_iter().take(512).collect();
                                }
                                NativeEvent::Ack { request_id, accepted, error } => {
                                    if let Some(reply) = pending.remove(&request_id) { let _ = reply.send(error.map_or(Ok(accepted), Err)); }
                                }
                                NativeEvent::Page { request_id, messages, more } => {
                                    if !paged || messages.len() > history::PAGE { break; }
                                    // Only the page asked for; a late or repeated one is ignored.
                                    if let Some((_, reply)) = awaiting.take_if(|(id, _)| *id == request_id) {
                                        history.page_in(messages, more);
                                        let added = history.widen();
                                        if let Some(mut view) = history.republish() {
                                            view.request = last.as_ref().and_then(|shown| shown.request.clone());
                                            last = Some(view.clone());
                                            on_snapshot(view.clone());
                                            let _ = snapshot_tx.send(Some(view));
                                        }
                                        let _ = reply.send(if added > 0 { OlderPageOutcome::Applied } else if history.at_start() { OlderPageOutcome::Exhausted } else { OlderPageOutcome::Unchanged });
                                    }
                                }
                            }
                            line.clear();
                        }
                        reply = pager_rx.recv(), if awaiting.is_none() => {
                            let Some(reply) = reply else { break; };
                            if history.held_older() > 0 {
                                // Already held (an earlier page, or messages that slid out of the tail): show more.
                                history.widen();
                                if let Some(mut view) = history.republish() {
                                    view.request = last.as_ref().and_then(|shown| shown.request.clone());
                                    last = Some(view.clone());
                                    on_snapshot(view.clone());
                                    let _ = snapshot_tx.send(Some(view));
                                }
                                let _ = reply.send(OlderPageOutcome::Applied);
                            } else if history.at_start() {
                                let _ = reply.send(OlderPageOutcome::Exhausted);
                            } else {
                                let id = uuid::Uuid::new_v4().to_string();
                                let payload = serde_json::json!({ "type": "page", "requestId": id, "before": history.oldest_id() }).to_string() + "\n";
                                if !matches!(tokio::time::timeout(Duration::from_secs(2), writer.write_all(payload.as_bytes())).await, Ok(Ok(()))) {
                                    let _ = reply.send(OlderPageOutcome::Failed);
                                    break;
                                }
                                awaiting = Some((id, reply));
                            }
                        }
                        command = commands_rx.recv(), if pending.len() < 16 => {
                            let Some(command) = command else { break; };
                            if command.reply.is_closed() { continue; }
                            if !matches!(tokio::time::timeout(Duration::from_secs(2), writer.write_all(command.payload.as_bytes())).await, Ok(Ok(()))) {
                                let _ = command.reply.send(Err("native CLI disconnected before confirming delivery".into()));
                                break;
                            }
                            pending.insert(command.id, command.reply);
                        }
                        _ = tokio::time::sleep(Duration::from_secs(1)) => { if !alive() { break; } }
                    }
                }
                snapshot_tx.send_replace(None);
                awaiting = None;
                for (_, reply) in pending.drain() {
                    let _ = reply.send(Err(
                        "native CLI disconnected before confirming delivery".into()
                    ));
                }
                // Never automatically replay a command across reconnect. A
                // successful write may already have started a provider turn.
                while let Ok(command) = commands_rx.try_recv() {
                    let _ = command.reply.send(Err("native CLI disconnected".into()));
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            if let Some(registry) = registry.upgrade() {
                registry.bridges.lock().unwrap().remove(&key);
            }
        });
        Ok(())
    }
}

/// Bounded and cancellation-safe line framing: the partial line stays with
/// the reader across select branches, never in a discarded read future.
async fn read_frame(
    reader: &mut BufReader<tokio::net::unix::OwnedReadHalf>,
    line: &mut Vec<u8>,
) -> anyhow::Result<()> {
    loop {
        let available = reader.fill_buf().await?;
        ensure!(!available.is_empty(), "native CLI closed its UI socket");
        let newline = available.iter().position(|byte| *byte == b'\n');
        let count = newline.map_or(available.len(), |index| index + 1);
        ensure!(
            line.len() + count <= MAX_FRAME,
            "native CLI frame too large"
        );
        line.extend_from_slice(&available[..count]);
        reader.consume(count);
        if newline.is_some() {
            return Ok(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use tokio::net::UnixListener;

    /// A run's notes folder is private to this user, only a plain run id names one, and removing it
    /// takes its files with it and never anything outside it.
    #[test]
    fn a_notes_folder_is_private_named_by_a_plain_run_id_and_removed_whole() {
        use std::os::unix::fs::PermissionsExt;
        let run = format!("notes-test-{}", uuid::Uuid::new_v4());
        let dir = notes_dir(&run).unwrap();
        assert_eq!(
            std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777,
            0o700
        );
        std::fs::write(dir.join("plan.md"), "x").unwrap();
        for bad in ["", "..", "a/b", "a.b", &"x".repeat(129)] {
            assert!(notes_dir(bad).is_err(), "{bad:?}");
        }
        let sibling = notes_dir(&format!("{run}-other")).unwrap();
        remove_notes_dir(&run);
        remove_notes_dir("../..");
        assert!(!dir.exists(), "the folder and its files are gone");
        assert!(sibling.exists(), "another run's folder is untouched");
        remove_notes_dir(&format!("{run}-other"));
        assert!(!sibling.exists());
    }

    /// The OS deletes temp files nobody touched for days, and a live runtime relies on its files for as
    /// long as it lives: marking them used (never changing them) keeps them out of that cleaning.
    #[test]
    fn keeping_files_refreshes_their_times_and_leaves_other_runtimes_alone() {
        use std::os::unix::fs::MetadataExt;
        let session = format!("keep-{}", uuid::Uuid::new_v4());
        let key = AgentKey::new("w", &session, "terminal").unwrap();
        let other = AgentKey::new("w", format!("{session}-other"), "terminal").unwrap();
        let (mine, theirs) = (paths(&key).unwrap(), paths(&other).unwrap());
        let shell = mine.socket.with_extension("shell");
        let (settings, wrapper) = (
            mine.socket.with_extension("json"),
            shell.join("bin").join("claude"),
        );
        let run = format!("keep-run-{}", uuid::Uuid::new_v4());
        let note = notes_dir(&run).unwrap().join("plan.md");
        let stranger = theirs.socket.with_extension("json");
        let event = mine.socket.with_extension("Stop.event");
        std::fs::create_dir_all(shell.join("bin")).unwrap();
        for file in [&settings, &wrapper, &note, &stranger, &event] {
            std::fs::write(file, "keep").unwrap();
        }
        let ten_days_ago = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64
            - 10 * 86_400;
        let age = |path: &std::path::Path| {
            use std::os::unix::ffi::OsStrExt;
            let times = [libc::timespec {
                tv_sec: ten_days_ago,
                tv_nsec: 0,
            }; 2];
            let name = std::ffi::CString::new(path.as_os_str().as_bytes()).unwrap();
            assert_eq!(
                unsafe { libc::utimensat(libc::AT_FDCWD, name.as_ptr(), times.as_ptr(), 0) },
                0
            );
        };
        let mtime = |path: &std::path::Path| std::fs::metadata(path).unwrap().mtime();
        let all = [&settings, &wrapper, &note, &stranger, &shell, &event];
        all.iter().for_each(|path| age(path));
        keep_files(std::slice::from_ref(&key), &[run.clone(), "../..".into()]);
        for path in [&settings, &wrapper, &note, &shell] {
            assert!(
                mtime(path) > ten_days_ago + 86_400,
                "{path:?} was not refreshed"
            );
        }
        assert_eq!(
            mtime(&stranger),
            ten_days_ago,
            "another runtime's file was touched"
        );
        // A hook event keeps the time it was written (the bridge orders events by it), and is
        // still marked as read.
        assert_eq!(mtime(&event), ten_days_ago);
        assert!(std::fs::metadata(&event).unwrap().atime() > ten_days_ago + 86_400);
        assert_eq!(std::fs::read_to_string(&settings).unwrap(), "keep");
        remove_files(&[key, other]);
        remove_notes_dir(&run);
        assert!(!settings.exists() && !stranger.exists() && !event.exists());
    }

    fn shown(
        revision: u64,
        count: usize,
        truncated: bool,
        can_load_older: bool,
    ) -> NativeUiSnapshot {
        NativeUiSnapshot {
            version: 1,
            revision,
            pid: 1,
            provider_session_id: "s".into(),
            cwd: "/".into(),
            model: None,
            running: false,
            blocked: false,
            request: None,
            context: None,
            messages: (0..count)
                .map(|n| crate::protocol::NativeUiMessage {
                    id: n.to_string(),
                    role: "user".into(),
                    ..Default::default()
                })
                .collect(),
            truncated,
            can_load_older,
            transcript: None,
            ..Default::default()
        }
    }

    #[test]
    fn a_page_is_applied_when_messages_grew_and_exhausted_when_nothing_older_is_left() {
        let before = shown(1, 128, true, true);
        assert_eq!(
            paging_outcome(&before, &shown(2, 328, true, true)),
            OlderPageOutcome::Applied
        );
        assert_eq!(
            paging_outcome(&before, &shown(2, 128, false, false)),
            OlderPageOutcome::Exhausted
        );
        assert_eq!(
            paging_outcome(&before, &shown(2, 128, true, false)),
            OlderPageOutcome::Exhausted
        );
        assert_eq!(
            paging_outcome(&before, &shown(2, 128, true, true)),
            OlderPageOutcome::Unchanged
        );
    }

    /// A bridge whose "observer" answers a bigger window with a longer snapshot, as Claude's does.
    fn claude_bridge(total: usize) -> (Arc<NativeBridge>, watch::Sender<Option<NativeUiSnapshot>>) {
        let (snapshot_tx, snapshot) = watch::channel(Some(shown(
            1,
            claude::WINDOW.min(total),
            total > claude::WINDOW,
            total > claude::WINDOW,
        )));
        let (commands, _unused) = mpsc::channel(1);
        let window = Arc::new(std::sync::atomic::AtomicUsize::new(claude::WINDOW));
        let bridge = Arc::new(NativeBridge {
            key: AgentKey::new("workspace", "session", "claude").unwrap(),
            snapshot,
            commands,
            slash: Arc::new(Mutex::new(vec![])),
            window: window.clone(),
            paging: tokio::sync::Mutex::new(()),
            pager: mpsc::channel(1).0,
        });
        let publisher = snapshot_tx.clone();
        tokio::spawn(async move {
            let mut seen = claude::WINDOW;
            let mut revision = 1;
            loop {
                tokio::time::sleep(Duration::from_millis(5)).await;
                let now = window.load(Ordering::Relaxed);
                if now != seen {
                    seen = now;
                    revision += 1;
                    let count = now.min(total);
                    publisher.send_replace(Some(shown(
                        revision,
                        count,
                        count < total,
                        count < total && now < claude::MAX_WINDOW,
                    )));
                }
            }
        });
        (bridge, snapshot_tx)
    }

    /// An interrupt is confirmed by the provider reporting its turn over, not by its answer alone.
    #[tokio::test]
    async fn an_interrupt_is_confirmed_only_when_the_provider_reports_the_turn_over() {
        let (bridge, publisher) = claude_bridge(1);
        let mut running = shown(2, 1, false, false);
        running.running = true;
        publisher.send_replace(Some(running.clone()));
        // Still running when the wait ends: not confirmed.
        assert!(!bridge.wait_turn_end(Duration::from_millis(60)).await);
        let later = publisher.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(30)).await;
            later.send_replace(Some(shown(3, 1, false, false)));
        });
        assert!(bridge.wait_turn_end(Duration::from_secs(2)).await);
        // A bridge with nothing to say (it went away) is not a confirmation either.
        publisher.send_replace(None);
        assert!(!bridge.wait_turn_end(Duration::from_millis(60)).await);
    }

    /// Claude has no bridge command for a steer: its text goes through its own prompt queue.
    #[tokio::test]
    async fn claude_takes_no_bridge_steer_and_the_others_queue_one() {
        let (claude, _keep) = claude_bridge(1);
        assert!(claude.enqueue_steer("s1", "use the other file").is_err());
        let (commands, mut queued) = mpsc::channel(4);
        let (_tx, snapshot) = watch::channel(None);
        let codex = NativeBridge {
            key: AgentKey::new("workspace", "session", "codex").unwrap(),
            snapshot,
            commands,
            slash: Arc::new(Mutex::new(vec![])),
            window: Arc::new(std::sync::atomic::AtomicUsize::new(claude::WINDOW)),
            paging: tokio::sync::Mutex::new(()),
            pager: mpsc::channel(1).0,
        };
        let _reply = codex.enqueue_steer("s1", "use the other file").unwrap();
        let command = queued.recv().await.unwrap();
        let payload: serde_json::Value = serde_json::from_str(&command.payload).unwrap();
        assert_eq!(
            (payload["type"].as_str(), payload["text"].as_str()),
            (Some("steer"), Some("use the other file"))
        );
    }

    #[tokio::test]
    async fn pages_load_one_at_a_time_until_there_is_nothing_older() {
        let (bridge, _keep) = claude_bridge(500);
        let (first, second) = tokio::join!(bridge.load_older(), bridge.load_older());
        // Two requests at once are two pages, not one page twice.
        assert_eq!(first, OlderPageOutcome::Applied);
        assert_eq!(second, OlderPageOutcome::Applied);
        assert_eq!(bridge.latest().unwrap().messages.len(), 500);
        assert!(!bridge.latest().unwrap().truncated);
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Exhausted);
    }

    #[tokio::test]
    async fn paging_stops_at_the_window_ceiling_and_other_providers_do_not_page() {
        let (bridge, _keep) = claude_bridge(5_000);
        for _ in 0..2 {
            assert_eq!(bridge.load_older().await, OlderPageOutcome::Applied);
        }
        assert_eq!(bridge.latest().unwrap().messages.len(), claude::MAX_WINDOW);
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Exhausted);
    }

    /// Pi's whole conversation is reachable: the bridge asks the extension for the page before the oldest
    /// message it holds, shows it, and says so when the start is reached. OpenCode has no page to ask for.
    #[tokio::test]
    async fn pi_pages_all_the_way_back_through_its_extension() {
        use tokio::io::AsyncBufReadExt;
        let key = AgentKey::new("native-test", uuid::Uuid::new_v4().to_string(), "pi").unwrap();
        let listener = UnixListener::bind(paths(&key).unwrap().socket).unwrap();
        let registry = Arc::new(NativeUiRegistry::default());
        registry
            .start(key.clone(), None, Arc::new(|| true), Arc::new(|_| {}))
            .unwrap();
        let bridge = registry.get(&key).unwrap();
        let (peer, _) = listener.accept().await.unwrap();
        let (reader, mut extension) = peer.into_split();
        let frame = |value: serde_json::Value| (value.to_string() + "\n").into_bytes();
        let tail: Vec<_> = (300..428).map(|n| serde_json::json!({"id": n.to_string(), "role": "user", "text": "", "thinking": "", "tools": []})).collect();
        extension.write_all(&frame(serde_json::json!({"type": "snapshot", "version": 1, "revision": 1, "pid": 1, "providerSessionId": "s", "cwd": "/", "model": null, "running": false, "messages": tail, "truncated": true}))).await.unwrap();
        let first = bridge.snapshot().await.unwrap();
        assert!(first.truncated && first.can_load_older && first.messages.len() == 128);
        let extension_side = tokio::spawn(async move {
            let mut lines = BufReader::new(reader).lines();
            // Two pages of 150 messages: the second is the start of the conversation.
            for (from, more) in [(150, true), (0, false)] {
                let request: serde_json::Value =
                    serde_json::from_str(&lines.next_line().await.unwrap().unwrap()).unwrap();
                assert_eq!(request["type"], "page");
                let older: Vec<_> = (from..from + 150).map(|n| serde_json::json!({"id": n.to_string(), "role": "user", "text": "", "thinking": "", "tools": []})).collect();
                extension.write_all(&frame(serde_json::json!({"type": "page", "requestId": request["requestId"], "messages": older, "more": more}))).await.unwrap();
            }
            extension
        });
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Applied);
        assert_eq!(bridge.latest().unwrap().messages.len(), 278);
        assert!(bridge.latest().unwrap().can_load_older);
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Applied);
        let all = bridge.latest().unwrap();
        assert_eq!(all.messages.len(), 428);
        assert!(!all.truncated && !all.can_load_older);
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Exhausted);
        let _extension = extension_side.await.unwrap();
    }

    #[tokio::test]
    async fn opencode_has_no_page_to_ask_for() {
        let (snapshot_tx, snapshot) = watch::channel(Some(shown(1, 128, true, true)));
        let (commands, mut queued) = mpsc::channel(4);
        let opencode = NativeBridge {
            key: AgentKey::new("workspace", "session", "opencode").unwrap(),
            snapshot,
            commands,
            slash: Arc::new(Mutex::new(vec![])),
            window: Arc::new(std::sync::atomic::AtomicUsize::new(claude::WINDOW)),
            paging: tokio::sync::Mutex::new(()),
            pager: mpsc::channel(1).0,
        };
        assert_eq!(opencode.load_older().await, OlderPageOutcome::Exhausted);
        assert!(queued.try_recv().is_err(), "nothing was sent to OpenCode");
        drop(snapshot_tx);
    }

    #[tokio::test]
    async fn a_bridge_that_went_away_fails_the_page() {
        let (snapshot_tx, snapshot) = watch::channel(Some(shown(1, 128, true, true)));
        let (commands, _unused) = mpsc::channel(1);
        let bridge = NativeBridge {
            key: AgentKey::new("workspace", "session", "claude").unwrap(),
            snapshot,
            commands,
            slash: Arc::new(Mutex::new(vec![])),
            window: Arc::new(std::sync::atomic::AtomicUsize::new(claude::WINDOW)),
            paging: tokio::sync::Mutex::new(()),
            pager: mpsc::channel(1).0,
        };
        drop(snapshot_tx);
        assert_eq!(bridge.load_older().await, OlderPageOutcome::Failed);
    }

    #[test]
    fn prepare_preserves_live_codex_session_even_with_pid_sidecar() {
        let key = AgentKey::new("native-test", uuid::Uuid::new_v4().to_string(), "codex").unwrap();
        let paths = paths(&key).unwrap();
        let listener = std::os::unix::net::UnixListener::bind(&paths.socket).unwrap();
        let pid_path = paths.extension.with_extension("pid");
        std::fs::write(&pid_path, std::process::id().to_string()).unwrap();
        assert!(prepare(&key, "codex", true)
            .err()
            .unwrap()
            .to_string()
            .contains("already running"));
        assert!(pid_path.exists());
        assert!(std::os::unix::net::UnixStream::connect(&paths.socket).is_ok());
        drop(listener);
        std::fs::remove_file(&paths.socket).unwrap();
        std::fs::remove_file(pid_path).unwrap();
    }

    #[tokio::test]
    async fn framing_preserves_partial_data_after_cancellation_and_rejects_oversize() {
        let (client, mut peer) = UnixStream::pair().unwrap();
        let (reader, _) = client.into_split();
        let mut reader = BufReader::new(reader);
        let mut line = Vec::new();
        peer.write_all(b"partial").await.unwrap();
        assert!(tokio::time::timeout(
            Duration::from_millis(10),
            read_frame(&mut reader, &mut line)
        )
        .await
        .is_err());
        assert_eq!(line, b"partial");
        peer.write_all(b" complete\nnext\n").await.unwrap();
        read_frame(&mut reader, &mut line).await.unwrap();
        assert_eq!(line, b"partial complete\n");
        line.clear();
        read_frame(&mut reader, &mut line).await.unwrap();
        assert_eq!(line, b"next\n");
        line.resize(MAX_FRAME, b'x');
        peer.write_all(b"\n").await.unwrap();
        assert!(read_frame(&mut reader, &mut line).await.is_err());
        assert_eq!(line.len(), MAX_FRAME);
    }

    #[tokio::test]
    async fn disconnect_fails_delivery_without_replaying_into_reconnected_cli() {
        let key = AgentKey::new("native-test", uuid::Uuid::new_v4().to_string(), "pi").unwrap();
        let socket = paths(&key).unwrap().socket;
        let listener = UnixListener::bind(&socket).unwrap();
        let alive = Arc::new(AtomicBool::new(true));
        let running = alive.clone();
        let registry = Arc::new(NativeUiRegistry::default());
        registry
            .start(
                key.clone(),
                None,
                Arc::new(move || running.load(Ordering::SeqCst)),
                Arc::new(|_| {}),
            )
            .unwrap();
        let bridge = registry.get(&key).unwrap();
        let (peer, _) = listener.accept().await.unwrap();
        let (reader, mut writer) = peer.into_split();
        let mut reader = BufReader::new(reader);
        let snapshot = serde_json::json!({"type":"snapshot","version":1,"revision":1,"pid":123,"providerSessionId":"/native/session.jsonl","cwd":"/native","model":null,"running":false,"messages":[],"truncated":false}).to_string() + "\n";
        writer.write_all(snapshot.as_bytes()).await.unwrap();
        assert_eq!(bridge.snapshot().await.unwrap().pid, 123);
        let reply = bridge.enqueue("once", Some("exactly one prompt")).unwrap();
        let mut line = Vec::new();
        read_frame(&mut reader, &mut line).await.unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&line).unwrap()["requestId"],
            "once"
        );
        drop(reader);
        drop(writer); // Native CLI saw the prompt, but no receipt reached Perch.
        assert!(reply.await.unwrap().is_err());
        let (peer, _) = listener.accept().await.unwrap();
        let (reader, mut writer) = peer.into_split();
        let mut reader = BufReader::new(reader);
        writer.write_all(snapshot.as_bytes()).await.unwrap();
        assert_eq!(
            bridge.snapshot().await.unwrap().provider_session_id,
            "/native/session.jsonl"
        );
        line.clear();
        assert!(tokio::time::timeout(
            Duration::from_millis(30),
            read_frame(&mut reader, &mut line)
        )
        .await
        .is_err());
        // New explicit controls still work after reconnect.
        let reply = bridge.enqueue("cancel", None).unwrap();
        read_frame(&mut reader, &mut line).await.unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&line).unwrap()["type"],
            "cancel"
        );
        writer
            .write_all(b"{\"type\":\"ack\",\"requestId\":\"cancel\",\"accepted\":true}\n")
            .await
            .unwrap();
        assert_eq!(reply.await.unwrap(), Ok(true));
        alive.store(false, Ordering::SeqCst);
        drop(reader);
        drop(writer);
        drop(listener);
        tokio::time::timeout(Duration::from_secs(2), async {
            while registry.get(&key).is_some() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        std::fs::remove_file(socket).unwrap();
    }
}
