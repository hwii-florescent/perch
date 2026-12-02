//! `terminal.*` and `agent.terminal.*` arm bodies, plus
//! `open_agent_terminal`/`release_agent_terminal` and the small helpers
//! they use. Pure move from `server.rs` — see the refactor plan's
//! Phase 3. No logic changed.
//!
//! `claude_conversation_exists_in` is pub(super): the still-resident
//! `blocked_pattern_tests` module calls it directly.
//! `lifecycle_control_key` lives in agents.rs (already pub(super) there);
//! imported by name below. `persist_agent_runtime`, `notify_session_updated`,
//! `direct_host`, and `connection_client_identity`/`now_millis` stay in
//! mod.rs/agents.rs — shared with the not-yet-extracted session domain and
//! the agent-lifecycle background task — and are reached via `super::`.

use super::*;
use crate::agent_fleet::{ClientIdentity, ClientKind};
use crate::protocol::WorktreeSetupOutcome;
use agents::lifecycle_control_key;

/// Why a bot's lead is not started from its terminal.
pub(super) const BOT_LEAD_STARTS_IN_SETTINGS: &str =
    "This is a bot's session. Start it with Start in Settings > Bots, or in the desktop app in the bot's menu in the sidebar, so its agent gets its memory first.";

/// Resolve the durable session and provider identity before touching a PTY.
/// Serialize first allocation across connections; a live process always keeps
/// its existing continuation identity, even if another view has stale state.
#[allow(clippy::too_many_arguments)]
fn open_agent_terminal(
    state: &Arc<ConnState>,
    request_id: &str,
    session_id: &str,
    provider_id: &str,
    view_id: &str,
    cols: u16,
    rows: u16,
    expected_incarnation: Option<&str>,
) -> anyhow::Result<()> {
    let _operation = state.app.agent_operation_lock.lock().unwrap();
    anyhow::ensure!(
        request_id == view_id && !view_id.is_empty() && view_id.len() <= 128,
        "invalid terminal view identity"
    );
    anyhow::ensure!(
        cols > 0 && rows > 0 && cols <= 1000 && rows <= 1000,
        "invalid terminal size"
    );
    anyhow::ensure!(
        state.app.hub.route_for_session(session_id).is_none(),
        "persistent agent views are not supported by this remote host"
    );
    let client = connection_client_identity(state).map_err(anyhow::Error::msg)?;
    let (registration, cwd, extra_args, resume_existing, bot_lead) = {
        let _guard = state.app.foundation_lock.lock().unwrap();
        let row = state
            .app
            .db
            .get_session(session_id)?
            .ok_or_else(|| anyhow::anyhow!("unknown session"))?;
        anyhow::ensure!(
            row.host_id.is_empty() || row.host_id == "local",
            "persistent agent views are not supported by this direct host"
        );
        let key = AgentKey::new(
            row.workspace_id
                .as_deref()
                .unwrap_or(&format!("session-{session_id}")),
            session_id,
            provider_id,
        )?;
        let manifest = state
            .app
            .agent_runtime
            .providers()
            .get(provider_id)
            .ok_or_else(|| anyhow::anyhow!("unknown provider {provider_id}"))?;
        let live = state.app.agent_runtime.runtime(&key);
        if let Some(expected) = expected_incarnation {
            // Attach-only: check before anything is recorded for a launch.
            let runtime = match &live {
                Some(handle) => crate::daemon::SessionRuntime {
                    state: state
                        .app
                        .agent_runtime
                        .terminals()
                        .runtime_state(&handle.terminal),
                    incarnation: handle.terminal.incarnation.clone(),
                    exit_code: None,
                },
                None => crate::daemon::session_info(&crate::agent_runtime::terminal_key(&key)),
            };
            crate::daemon::expect_incarnation(&runtime, expected)?;
        }
        // A bot's lead starts only through its bot's Start, which gives its agent its memory first
        // (`server/bots.rs`): here it is attached to while its agent runs, never launched or woken.
        let bot_lead = state.app.db.bot_for_lead(session_id)?.is_some();
        anyhow::ensure!(
            !bot_lead
                || live.is_some()
                || crate::daemon::session_state(&crate::agent_runtime::terminal_key(&key))
                    == crate::daemon::RuntimeState::Alive,
            BOT_LEAD_STARTS_IN_SETTINGS
        );
        if live.is_none() && row.cli_provider_id.as_deref() != Some(provider_id) {
            let (_, preferences) = state.app.db.provider_preferences()?;
            anyhow::ensure!(
                preferences
                    .get(provider_id)
                    .is_none_or(|preference| preference.enabled),
                "This agent is disabled. Enable it in Agents before starting a new session."
            );
        }
        anyhow::ensure!(
            state.app.agent_terminals.runtime_identity(session_id).is_none()
                && !crate::daemon::session_alive(session_id),
            "a previous CLI process is still open; close its existing view before opening this agent"
        );
        if live.is_none() {
            anyhow::ensure!(
                !state
                    .app
                    .running_sessions
                    .lock()
                    .unwrap()
                    .contains(session_id),
                "a Chat turn is still running in this session"
            );
        }
        let mut extra = Vec::new();
        let mut resume = true;
        let mut provider_session_id = live
            .as_ref()
            .and_then(|runtime| runtime.provider_session_id.clone());
        if live.is_none() {
            provider_session_id = match provider_id {
                "claude" => {
                    let id = row
                        .claude_session_id
                        .clone()
                        .unwrap_or_else(|| Uuid::new_v4().to_string());
                    state.app.db.set_claude_session_id(session_id, &id)?;
                    if row.claude_session_id.is_none()
                        || claude_conversation_exists(&id) == Some(false)
                    {
                        resume = false;
                        extra.extend(["--session-id".to_string(), id.clone()]);
                    }
                    Some(id)
                }
                "codex" => row.codex_thread_id.clone(),
                "opencode" => row.opencode_session_id.clone(),
                _ => state
                    .app
                    .agent_runtime
                    .snapshot(&key)
                    .ok()
                    .and_then(|snapshot| snapshot.provider_session_id),
            };
        }
        if crate::native_ui::supported(provider_id) {
            let fresh = live.is_none()
                && !crate::daemon::session_alive(&crate::agent_runtime::terminal_key(&key));
            let paths = crate::native_ui::prepare(&key, provider_id, fresh)?;
            if !matches!(provider_id, "codex" | "opencode") {
                extra.extend([
                    if provider_id == "claude" {
                        "--settings"
                    } else {
                        "--extension"
                    }
                    .into(),
                    paths.extension.to_string_lossy().into_owned(),
                ]);
            }
        }
        let registration = crate::agent_fleet::AgentRegistration {
            key: key.clone(),
            provider_id: provider_id.to_string(),
            provider_session_id,
            resumable: manifest.supports_capability(
                AgentMode::Cli,
                crate::agent_fleet::ProviderCapability::Resume,
            ),
            now_ms: now_millis(),
        };
        match state.app.agent_runtime.snapshot(&key) {
            Ok(snapshot) => {
                anyhow::ensure!(
                    snapshot.provider_id == provider_id,
                    "provider identity changed"
                );
                if live.is_none() {
                    state
                        .app
                        .agent_runtime
                        .lifecycle()
                        .set_provider_session_id(&key, registration.provider_session_id.clone())?;
                }
            }
            Err(_) => {
                state
                    .app
                    .agent_runtime
                    .lifecycle()
                    .register(registration.clone())?;
            }
        }
        state.app.db.set_cli_provider(session_id, provider_id)?;
        // A terminal tab is named "Terminal", not after its first command.
        if provider_id == crate::agent_fleet::TERMINAL_PROVIDER
            && row.cli_provider_id.as_deref() != Some(provider_id)
        {
            state.app.db.set_cli_title(session_id, "Terminal")?;
        }
        persist_agent_runtime(&state.app, &key)?;
        (registration, row.cwd, extra, resume, bot_lead)
    };
    let key = registration.key.clone();
    // Serializes opens/releases on this connection. The host spawn reservation
    // independently serializes the same process across different connections.
    let mut views = state.agent_views.lock().unwrap();
    if state
        .released_agent_views
        .lock()
        .unwrap()
        .iter()
        .any(|id| id == view_id)
    {
        return Ok(());
    }
    anyhow::ensure!(
        views.values().map(HashSet::len).sum::<usize>() < 64,
        "too many agent views"
    );
    let listeners = || {
        let tx = state.out_tx.clone();
        let on_data: crate::terminal::TerminalDataListener = Arc::new(move |terminal_id, data| {
            let _ = tx.send(ServerMessage::TerminalData {
                terminal_id,
                data,
                view_id: None,
            });
        });
        let tx = state.out_tx.clone();
        let runtime = state.app.agent_runtime.clone();
        let on_exit: crate::terminal::TerminalExitListener = Arc::new(move |terminal_id, code| {
            if code == crate::terminal::TRANSPORT_LOST
                || runtime
                    .key_for_terminal(&terminal_id)
                    .is_some_and(|key| runtime.runtime_alive(&key))
            {
                // A lost daemon attachment is not a process exit. The browser
                // reconnects with backoff and reattaches without a spawn.
                tx.disconnect();
            } else {
                let _ = tx.send(ServerMessage::TerminalExit {
                    terminal_id,
                    code,
                    view_id: None,
                });
            }
        });
        (on_data, on_exit)
    };
    let announce = |handle: &crate::agent_runtime::AgentRuntimeHandle, replay: &str| {
        if let Ok(snapshot) = state.app.agent_runtime.snapshot(&key) {
            let mut status = lifecycle_status_to_wire(&state.app, snapshot);
            status.runtime_incarnation = handle.terminal.incarnation.clone();
            let _ = state.out_tx.send(ServerMessage::AgentTerminalOpened {
                request_id: request_id.to_string(),
                terminal_id: handle.terminal.terminal_id.clone(),
                status,
                replay: replay.to_string(),
            });
        }
    };
    let (on_data, on_exit) = listeners();
    let result = if expected_incarnation.is_some() {
        state.app.agent_runtime.attach_cli_existing_with_ready(
            registration,
            cwd.clone(),
            client.clone(),
            cols,
            rows,
            on_data,
            on_exit,
            |handle, replay| announce(handle, replay),
        )
    } else {
        state.app.agent_runtime.attach_cli_with_ready(
            registration,
            cwd.clone(),
            client.clone(),
            cols,
            rows,
            extra_args.as_slice(),
            resume_existing,
            on_data,
            on_exit,
            // Borrowed rather than moved: the wake retry below announces too.
            |handle, replay| announce(handle, replay),
        )
    };
    // The agent was hibernated while nobody was watching it. Wake resumes the
    // recorded provider session; it never falls back to a fresh one, so an
    // attach either restores the same conversation or fails loudly.
    let result = match result {
        // Waking starts a process; an attach-only open never does.
        Err(crate::agent_runtime::RuntimeAdapterError::RequiresWake(_))
            if expected_incarnation.is_some() =>
        {
            return Err(crate::daemon::RuntimeRefusal::new(
                "runtime_exited",
                "The agent is asleep; it was not woken.",
            )
            .into());
        }
        Err(crate::agent_runtime::RuntimeAdapterError::RequiresWake(_)) if bot_lead => {
            return Err(anyhow::anyhow!(BOT_LEAD_STARTS_IN_SETTINGS));
        }
        Err(crate::agent_runtime::RuntimeAdapterError::RequiresWake(_)) => {
            let (on_data, on_exit) = listeners();
            let woken = state.app.agent_runtime.wake_cli_with_args(
                &key,
                cwd,
                client.clone(),
                cols,
                rows,
                &extra_args,
                on_data,
                on_exit,
                now_millis(),
            );
            if let Ok(attach) = &woken {
                announce(&attach.handle, &attach.replay);
            }
            woken
        }
        other => other,
    };
    match result {
        Ok(_) if !state.out_tx.is_closed() => {
            if crate::native_ui::supported(provider_id) {
                if let Err(error) = native_ui::observe(&state.app, key.clone()) {
                    tracing::warn!(%error, "native UI observation unavailable; terminal remains attached");
                }
            }
            views
                .entry(key.clone())
                .or_default()
                .insert(view_id.to_string());
        }
        Ok(_) => {
            let _ = state.app.agent_runtime.detach(&key, &client);
        }
        Err(error) => return Err(error.into()),
    }
    // This protocol is gated by an explicit CLI start in the view. Keep the
    // opened session and its selected provider discoverable even before the
    // first keystroke, so a reload cannot strand a running custom provider.
    if let Err(error) = state.app.db.mark_cli_activity(session_id) {
        tracing::warn!(%error, "could not persist opened CLI session visibility");
    } else {
        state
            .app
            .cli_active_sessions
            .lock()
            .unwrap()
            .insert(session_id.to_string());
        notify_session_updated(&state.app, session_id);
    }
    if let Err(error) = persist_agent_runtime(&state.app, &key) {
        tracing::warn!(%error, "could not checkpoint opened agent; periodic checkpoint will retry");
    }
    Ok(())
}

fn release_agent_terminal(
    state: &Arc<ConnState>,
    session_id: &str,
    provider_id: &str,
    view_id: &str,
) {
    if view_id.is_empty() || view_id.len() > 128 {
        return;
    }
    let mut views = state.agent_views.lock().unwrap();
    {
        let mut released = state.released_agent_views.lock().unwrap();
        released.push_back(view_id.to_string());
        if released.len() > 128 {
            released.pop_front();
        }
    }
    let key = views
        .keys()
        .find(|key| key.session_id == session_id && key.agent_id == provider_id)
        .cloned();
    let Some(key) = key else {
        return;
    };
    let Some(ids) = views.get_mut(&key) else {
        return;
    };
    if !ids.remove(view_id) || !ids.is_empty() {
        return;
    }
    views.remove(&key);
    if let Ok(client) = connection_client_identity(state) {
        let _ = state.app.agent_runtime.detach(&key, &client);
    }
    state
        .agent_input_leases
        .lock()
        .unwrap()
        .remove(&lifecycle_control_key(&key, ControlChannel::Input));
}

/// Feed one CLI keystroke payload into this session's first-prompt
/// reconstruction, and persist the result as the session title once the user
/// submits a line. See `cli_title.rs` for what "reconstruction" means and
/// `db.rs::set_cli_title` for the write-once rule.
///
/// The `Option<CliTitleBuffer>` slot encodes three states in one map lookup,
/// which is what keeps this cheap on the per-keystroke hot path:
///   - vacant: first keystroke this process lifetime; consult the DB once.
///   - `Some`: actively buffering an untitled session.
///   - `None`: settled (already titled, or we just titled it) — every later
///     keystroke returns immediately.
fn maybe_capture_cli_title(app: &AppState, session_id: &str, data: &str) {
    let submitted = {
        let mut buffers = app.cli_title_buffers.lock().unwrap();
        let slot = match buffers.entry(session_id.to_string()) {
            Entry::Occupied(occupied) => occupied.into_mut(),
            Entry::Vacant(vacant) => {
                // Seeding from the DB (not just from "have we seen this
                // session yet") is what makes a perch restart mid-session
                // safe: the buffer map is empty after a restart, and without
                // this check the session's *next* prompt would look like its
                // first. It also keeps us off sessions that already have a
                // title from Hosted mode or a user rename.
                let already_titled = match app.db.get_session_row(session_id) {
                    Ok(Some(row)) => !row.title.trim().is_empty(),
                    // No row (or a DB error): stay out of the way rather than
                    // risk titling something we can't see.
                    Ok(None) => true,
                    Err(err) => {
                        tracing::warn!(%session_id, %err, "cli title: session lookup failed");
                        true
                    }
                };
                vacant.insert(if already_titled {
                    None
                } else {
                    Some(CliTitleBuffer::new())
                })
            }
        };
        match slot {
            None => return,
            Some(buffer) => buffer.feed(data),
        }
    };

    let Some(title) = submitted else { return };
    match app.db.set_cli_title(session_id, &title) {
        Ok(wrote) => {
            // Settle the slot either way: `Ok(false)` means another writer
            // beat us to it, which is just as final as writing it ourselves.
            app.cli_title_buffers
                .lock()
                .unwrap()
                .insert(session_id.to_string(), None);
            if wrote {
                notify_session_updated(app, session_id);
            }
        }
        // Leave the buffer in place so the next submitted line retries.
        Err(err) => tracing::warn!(%session_id, %err, "failed to set cli_title"),
    }
}

/// Does the claude CLI actually have a conversation for `session_id`?
///
/// perch mints the claude session id *optimistically* — the id is recorded on
/// the runtime (and in the DB) when CLI mode first attaches, but claude only
/// writes the transcript once the conversation has a first message. A session
/// whose CLI was opened and closed again (`/exit` before typing anything)
/// therefore has a known id and **no** conversation, and `claude --resume
/// <id>` on the next attach dies instantly with "No conversation found with
/// session ID" — a dead pane the user cannot get out of. Passing
/// `--session-id <id>` instead creates the conversation under the *same* id,
/// so hosted and CLI mode still share one conversation either way.
///
/// The probe deliberately searches every `~/.claude/projects/*/` dir for
/// `<session_id>.jsonl` rather than re-deriving claude's cwd→directory slug,
/// so it cannot be broken by that (undocumented) naming scheme. `None` means
/// "can't tell" (no `~/.claude/projects` at all) — callers keep the
/// conservative `--resume` behaviour in that case.
pub(super) fn claude_conversation_exists(session_id: &str) -> Option<bool> {
    let home = std::env::var("HOME").ok()?;
    claude_conversation_exists_in(
        &Path::new(&home).join(".claude").join("projects"),
        session_id,
    )
}

pub(super) fn claude_conversation_exists_in(projects: &Path, session_id: &str) -> Option<bool> {
    let file = format!("{session_id}.jsonl");
    let entries = std::fs::read_dir(projects).ok()?;
    for entry in entries.flatten() {
        if entry.path().join(&file).exists() {
            return Some(true);
        }
    }
    Some(false)
}

/// The wire code of a refusal in `error`'s chain, else `fallback`.
fn error_code(error: &anyhow::Error, fallback: &'static str) -> &'static str {
    crate::daemon::RuntimeRefusal::find(error).map_or(fallback, |refusal| refusal.code)
}

/// A request naming another host reached local handling: a hub that relays the
/// family strips `hostId` after checking its route, so this one never runs
/// it here (no local fallback).
fn refuse_foreign_host(
    state: &Arc<ConnState>,
    request_id: Option<String>,
    host_id: Option<&str>,
) -> bool {
    let Some(host_id) = host_id.filter(|host| !host.is_empty() && *host != "local") else {
        return false;
    };
    fail(
        &state.out_tx,
        request_id,
        "invalid_remote_identity",
        format!("This request is for host {host_id}; it was not run here"),
        false,
    );
    true
}

#[allow(clippy::too_many_arguments)]
pub(super) fn handle_terminal_open(
    state: &Arc<ConnState>,
    request_id: String,
    session_id: String,
    pane_id: String,
    view_id: String,
    cols: u16,
    rows: u16,
    expected_incarnation: Option<String>,
    host_id: Option<String>,
) {
    if refuse_foreign_host(state, Some(request_id.clone()), host_id.as_deref()) {
        return;
    }
    // A hub relays persistent shells only for hosts that own them end to end
    // (`runtime.relay.v1`); any other remote is refused, never opened here.
    if state.app.hub.route_for_session(&session_id).is_some() {
        fail(
            &state.out_tx,
            request_id,
            "terminal_remote_unsupported",
            "Persistent shells on this remote host are not available yet",
            false,
        );
        return;
    }
    if view_id.is_empty() || view_id.len() > 128 || view_id.contains(':') {
        fail(
            &state.out_tx,
            request_id,
            "terminal_invalid_view",
            "Invalid terminal view",
            false,
        );
        return;
    }
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let data_tx = state.out_tx.clone();
        let exit_tx = state.out_tx.clone();
        let viewer = format!("{}:{view_id}", state.conn_id);
        // Each view of a shell gets its own frames, so they name the view.
        let (data_view, exit_view) = (view_id.clone(), view_id.clone());
        let result = state.app.workspace_terminals.open(
            &session_id,
            &pane_id,
            &viewer,
            cols,
            rows,
            state.app.settings.get().terminal_login_shell,
            expected_incarnation.as_deref(),
            Arc::new(move |terminal_id, data| {
                let _ = data_tx.send(ServerMessage::TerminalData {
                    terminal_id,
                    data,
                    view_id: Some(data_view.clone()),
                });
            }),
            Arc::new(move |terminal_id, code| {
                if code == crate::terminal::TRANSPORT_LOST {
                    exit_tx.disconnect();
                } else {
                    let _ = exit_tx.send(ServerMessage::TerminalExit {
                        terminal_id,
                        code,
                        view_id: Some(exit_view.clone()),
                    });
                }
            }),
            |terminal, replay| {
                let _ = state.out_tx.send(ServerMessage::TerminalOpened {
                    request_id: request_id.clone(),
                    terminal: terminal.clone(),
                    replay,
                });
            },
        );
        if let Err(error) = result {
            let code = error_code(&error, "terminal_open_failed");
            fail(
                &state.out_tx,
                request_id,
                code,
                error.to_string(),
                code == "runtime_state_unknown",
            );
        }
        if state.out_tx.is_closed() {
            state
                .app
                .workspace_terminals
                .release_connection(&state.conn_id);
        }
    });
}

pub(super) fn handle_terminal_list(
    state: &Arc<ConnState>,
    request_id: String,
    session_id: String,
    host_id: Option<String>,
) {
    if refuse_foreign_host(state, Some(request_id.clone()), host_id.as_deref()) {
        return;
    }
    let result = state.app.workspace_terminals.list(&session_id);
    let message = match result {
        Ok(terminals) => ServerMessage::TerminalListResult {
            request_id,
            session_id,
            terminals,
        },
        Err(error) => request_error(
            Some(request_id),
            Some("terminal_list_failed".into()),
            error.to_string(),
            true,
        ),
    };
    let _ = state.out_tx.send(message);
}

pub(super) fn handle_terminal_release(
    state: &Arc<ConnState>,
    terminal_id: String,
    view_id: String,
) {
    state
        .app
        .workspace_terminals
        .release(&terminal_id, &format!("{}:{view_id}", state.conn_id));
}

pub(super) fn handle_terminal_close(
    state: &Arc<ConnState>,
    request_id: String,
    session_id: String,
    terminal_id: String,
    expected_incarnation: Option<String>,
    host_id: Option<String>,
) {
    if refuse_foreign_host(state, Some(request_id.clone()), host_id.as_deref()) {
        return;
    }
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let message = match state.app.workspace_terminals.close(
            &session_id,
            &terminal_id,
            expected_incarnation.as_deref(),
        ) {
            Ok(_) => ServerMessage::TerminalClosed {
                request_id,
                session_id,
                terminal_id,
            },
            Err(error) => request_error(
                Some(request_id),
                Some(error_code(&error, "terminal_close_failed").into()),
                error.to_string(),
                false,
            ),
        };
        let _ = state.out_tx.send(message);
    });
}

/// What Run accepts, and a project may save: one line of 1–4096 bytes with nothing hidden in it
/// (no control character, no bidi or zero-width formatting), so the confirmation shows it as it runs.
pub(super) fn check_run_command(command: &str) -> anyhow::Result<()> {
    anyhow::ensure!(
        !command.trim().is_empty()
            && command.len() <= 4096
            && !command.chars().any(crate::visible_text::is_hidden),
        "Use a command of 1–4096 bytes without control or invisible formatting characters"
    );
    Ok(())
}

use crate::agent_runtime::RunProgram;

/// A Run's program as the wire names it.
trait RunWire: Sized {
    fn from_wire(command: Option<String>, argv: Option<Vec<String>>) -> anyhow::Result<Self>;
    fn wire(&self) -> (Option<String>, Option<Vec<String>>);
}

impl RunWire for RunProgram {
    /// Exactly one of `command` and `argv`, checked: nothing hidden (`check_run_command` for
    /// each line or argument), at most what the launch passes on.
    fn from_wire(command: Option<String>, argv: Option<Vec<String>>) -> anyhow::Result<Self> {
        match (command.filter(|c| !c.is_empty()), argv) {
            (Some(command), None) => {
                check_run_command(&command)?;
                Ok(Self::Shell(command))
            }
            (None, Some(argv)) => {
                anyhow::ensure!(
                    !argv.is_empty()
                        && argv.len() <= RUN_MAX_ARGUMENTS
                        && argv.iter().all(|arg| {
                            !arg.is_empty()
                                && arg.len() <= 4096
                                && !arg.chars().any(crate::visible_text::is_hidden)
                        }),
                    "Use a program and at most {RUN_MAX_ARGUMENTS} arguments, each of 1–4096 bytes \
                     without control or invisible formatting characters"
                );
                // `env` would read a bare `NAME=value` as a variable, not the program.
                anyhow::ensure!(
                    argv[0].contains('/') || !argv[0].contains('='),
                    "A program named with '=' needs its path"
                );
                Ok(Self::Argv(argv))
            }
            _ => anyhow::bail!("Run takes a command or an argv, not both or neither"),
        }
    }

    fn wire(&self) -> (Option<String>, Option<Vec<String>>) {
        match self {
            Self::Shell(command) => (Some(command.clone()), None),
            Self::Argv(argv) => (None, Some(argv.clone())),
        }
    }
}

/// Arguments a typed Run may pass: the launch adds its own three (`agent_runtime::run_launch`).
const RUN_MAX_ARGUMENTS: usize = crate::agent_fleet::MAX_FIXED_ARGUMENTS - 3;
/// Questions one connection may have waiting; past it a new one is refused, never one dropped that
/// a person may still answer. A cancel drops its own (`workspace.run.cancel`).
const RUN_MAX_WAITING: usize = 16;

/// A folder as Run checks it: its real path (links resolved) and which directory it is. A folder
/// moved away and another made at the same path, or a link put in its place, is not the same one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RunFolder {
    pub path: String,
    pub dev: u64,
    pub ino: u64,
}

impl RunFolder {
    pub(crate) fn of(path: &str) -> anyhow::Result<Self> {
        use std::os::unix::fs::MetadataExt;
        let real = std::fs::canonicalize(path)
            .map_err(|_| anyhow::anyhow!("The workspace folder is unavailable"))?;
        let meta = std::fs::metadata(&real)?;
        anyhow::ensure!(meta.is_dir(), "The workspace folder is unavailable");
        Ok(Self {
            path: real
                .to_str()
                .ok_or_else(|| anyhow::anyhow!("The workspace folder's name is not text"))?
                .to_owned(),
            dev: meta.dev(),
            ino: meta.ino(),
        })
    }
}

/// One Run the core holds for the person to confirm: what the question showed, for one request id
/// of one connection. Confirming takes it, so it runs at most once; a request id it was not asked
/// for never inherits it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RunApproval {
    /// The workspace asked about; none when asked before its project was added (`project.new`),
    /// when any workspace of this host at `folder` may run it.
    pub workspace_id: Option<String>,
    pub folder: RunFolder,
    pub program: RunProgram,
}

/// A connection's waiting Run questions, oldest first: none while the core still resolves what it
/// would run, then the approval the question shows.
#[derive(Default)]
pub(super) struct RunAsks(std::collections::VecDeque<(String, Option<RunApproval>)>);

impl RunAsks {
    /// A question arrived: it takes its place before the core resolves it, so a cancel sent while it
    /// resolves finds and drops it.
    fn ask(&mut self, request_id: String) -> anyhow::Result<()> {
        self.0.retain(|(id, _)| *id != request_id);
        anyhow::ensure!(
            self.0.len() < RUN_MAX_WAITING,
            "Too many Run questions are waiting here; answer or cancel one first"
        );
        self.0.push_back((request_id, None));
        Ok(())
    }

    /// The question resolved: held, and to be shown, only if it was not cancelled meanwhile.
    fn hold(&mut self, request_id: &str, approval: RunApproval) -> bool {
        let Some((_, held)) = self.0.iter_mut().find(|(id, _)| id == request_id) else {
            return false;
        };
        *held = Some(approval);
        true
    }

    /// `workspace.run.cancel`, or the question failed: drop it, resolved or not.
    pub(super) fn cancel(&mut self, request_id: &str) {
        self.0.retain(|(id, _)| id != request_id);
    }

    /// The person confirmed: the approval, once; nothing for a question still resolving.
    fn take(&mut self, request_id: &str) -> Option<RunApproval> {
        let at = self
            .0
            .iter()
            .position(|(id, held)| id == request_id && held.is_some())?;
        self.0.remove(at).and_then(|(_, approval)| approval)
    }
}

/// Whether `approval` may run `program` in workspace `workspace_id`, whose folder is `now`: the
/// same program, the workspace asked about (or, asked by folder, one at it), and the very folder
/// confirmed. Anything else runs nothing.
fn check_run_approval(
    approval: &RunApproval,
    workspace_id: &str,
    program: &RunProgram,
    now: &RunFolder,
) -> anyhow::Result<()> {
    anyhow::ensure!(
        approval.program == *program,
        "This is not the command you confirmed; nothing ran"
    );
    anyhow::ensure!(
        approval
            .workspace_id
            .as_deref()
            .is_none_or(|asked| asked == workspace_id),
        "This is not the workspace you confirmed; nothing ran"
    );
    anyhow::ensure!(
        *now == approval.folder,
        "The workspace folder is not the one you confirmed ({}); nothing ran",
        crate::visible_text::visible(&approval.folder.path)
    );
    Ok(())
}

/// `workspace.run.ask`: resolve what would run (a local workspace's real folder, or the folder a
/// project is about to be added at), hold it for this connection under `request_id` and answer with
/// exactly that, for the question to show. Nothing runs here.
#[allow(clippy::too_many_arguments)]
pub(super) fn handle_workspace_run_ask(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: Option<String>,
    folder: Option<String>,
    host_id: Option<String>,
    command: Option<String>,
    argv: Option<Vec<String>>,
) {
    if let Err(error) = state.run_asks.lock().unwrap().ask(request_id.clone()) {
        return fail(
            &state.out_tx,
            request_id,
            "workspace_run_failed",
            format!("{error}. Nothing was asked or run."),
            false,
        );
    }
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let result = (|| -> anyhow::Result<Option<ServerMessage>> {
            anyhow::ensure!(
                Uuid::parse_str(&request_id).is_ok(),
                "Run requires a UUID request id"
            );
            let program = RunProgram::from_wire(command, argv)?;
            anyhow::ensure!(
                host_id
                    .as_deref()
                    .is_none_or(|host| host.is_empty() || host == "local"),
                "Run in an owned terminal is not supported on remote hosts yet"
            );
            let folder = match (&workspace_id, folder) {
                (Some(workspace_id), None) => {
                    let workspace = {
                        let _foundation = state.app.foundation_lock.lock().unwrap();
                        state.app.db.resolve_workspace(workspace_id)?
                    };
                    anyhow::ensure!(
                        workspace.host_id == "local" && !workspace_id.starts_with("remote:"),
                        "Run in an owned terminal is not supported on remote hosts yet"
                    );
                    anyhow::ensure!(
                        super::workspace::in_listed_project(&state.app, &workspace),
                        "That folder is a bot's home, not a Project"
                    );
                    RunFolder::of(&workspace.path)?
                }
                (None, Some(folder)) => {
                    RunFolder::of(&crate::db::canonical_path_for_host("local", &folder))?
                }
                _ => anyhow::bail!("Run asks about a workspace or a folder, not both or neither"),
            };
            let (command, argv) = program.wire();
            let asked = ServerMessage::WorkspaceRunAsked {
                request_id: request_id.clone(),
                host_id: "local".into(),
                workspace_id: workspace_id.clone(),
                folder: folder.path.clone(),
                command,
                argv,
            };
            // Cancelled while it resolved: nobody waits for it, so it is neither held nor shown.
            let held = state.run_asks.lock().unwrap().hold(
                &request_id,
                RunApproval {
                    workspace_id,
                    folder,
                    program,
                },
            );
            Ok(held.then_some(asked))
        })();
        match result {
            Ok(Some(asked)) => {
                let _ = state.out_tx.send(asked);
            }
            Ok(None) => {}
            Err(error) => {
                state.run_asks.lock().unwrap().cancel(&request_id);
                fail(
                    &state.out_tx,
                    request_id,
                    "workspace_run_failed",
                    format!("{error}. Nothing was asked or run."),
                    false,
                );
            }
        }
    });
}

/// `workspace.run`: the person confirmed the Run this connection asked as `request_id`. It runs
/// that approval once (taken first, so a refusal below still uses it up), only with the program
/// asked and in the very folder confirmed, through [`start_owned_run`]. Confirmed Run has its own
/// correlated, durably one-shot admission. It does not use the uncorrelated session.create UI path or
/// write to an existing PTY.
pub(super) fn handle_workspace_run(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    command: String,
    argv: Option<Vec<String>>,
) {
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let asked = (|| -> anyhow::Result<(RunApproval, RunProgram)> {
            anyhow::ensure!(
                Uuid::parse_str(&request_id).is_ok(),
                "Run requires a UUID request id"
            );
            let approval = state.run_asks.lock().unwrap().take(&request_id).ok_or_else(|| {
                anyhow::anyhow!(
                    "This Run was not asked through Perch's question, or was answered already; nothing ran"
                )
            })?;
            let program = RunProgram::from_wire(Some(command), argv)?;
            Ok((approval, program))
        })();
        let (approval, program) = match asked {
            Ok(asked) => asked,
            Err(error) => return run_failed(&state, request_id, error),
        };
        let started = start_owned_run(&state.app, &request_id, &workspace_id, |workspace| {
            check_run_approval(
                &approval,
                &workspace_id,
                &program,
                &RunFolder::of(&workspace.path)?,
            )?;
            Ok((approval.folder.clone(), approval.program.clone()))
        });
        match started {
            Ok(session_id) => {
                session::insert_runtime(&state, &session_id, &approval.folder.path);
                if let Some(session) = session::local_sessions_snapshot(&state.app)
                    .into_iter()
                    .find(|row| row.id == session_id)
                {
                    let _ = state.out_tx.send(ServerMessage::SessionUpdated { session });
                }
                let _ = state.out_tx.send(ServerMessage::WorkspaceRunStarted {
                    request_id: request_id.clone(),
                    session_id,
                });
            }
            Err(RunStartError::Refused(error)) => run_failed(&state, request_id, error),
            Err(RunStartError::Unknown(session_id, error)) => {
                session::insert_runtime(&state, &session_id, &approval.folder.path);
                run_failed(&state, request_id, error);
            }
        }
    });
}

fn run_failed(state: &Arc<ConnState>, request_id: String, error: anyhow::Error) {
    fail(
        &state.out_tx,
        request_id,
        "workspace_run_failed",
        format!(
            "{error}. No automatic retry; check the workspace's terminals before running again."
        ),
        false,
    );
}

/// Why a Run in a new owned terminal did not start: refused before its admission (nothing ran), or
/// admitted and its start not confirmed (the kept session `run-<request id>`): unknown, never retried.
pub(super) enum RunStartError {
    Refused(anyhow::Error),
    Unknown(String, anyhow::Error),
}

/// A Run admitted to start: its session, the workspace that session is in, the folder and the launch.
pub(super) struct AdmittedRun<'a> {
    pub session_id: &'a str,
    pub workspace_id: &'a str,
    pub cwd: &'a str,
    pub launch: &'a [String],
}

/// Start a Run in a new owned terminal: the one start of `workspace.run` and of a new checkout's setup
/// command ([`start_worktree_setup_with`]). In workspace `workspace_id` (on this computer, in a listed
/// Project) `admit` checks the Run and names its folder and program, under the foundation lock. Then
/// `request_id` is admitted durably once (`claim_workspace_run`), the session `run-<request id>` is kept
/// in the workspace with the folder as its cwd, and the program starts in a new terminal nobody views
/// yet; a tab attaches to it through the provider view API. The launch checks the folder again where the
/// program starts (`agent_runtime::run_launch`). After the admission a failed start keeps the session and
/// its bookkeeping and is reported as unknown; nothing retries it.
pub(super) fn start_owned_run(
    app: &AppState,
    request_id: &str,
    workspace_id: &str,
    admit: impl FnOnce(&crate::db::WorkspaceRow) -> anyhow::Result<(RunFolder, RunProgram)>,
) -> Result<String, RunStartError> {
    start_owned_run_with(app, request_id, workspace_id, admit, open_run_terminal)
}

/// [`start_owned_run`] with the terminal's start given: a test admits and records a Run and starts nothing.
pub(super) fn start_owned_run_with(
    app: &AppState,
    request_id: &str,
    workspace_id: &str,
    admit: impl FnOnce(&crate::db::WorkspaceRow) -> anyhow::Result<(RunFolder, RunProgram)>,
    open: impl FnOnce(&AppState, &AdmittedRun) -> anyhow::Result<()>,
) -> Result<String, RunStartError> {
    let run =
        admit_owned_run(app, request_id, workspace_id, admit).map_err(RunStartError::Refused)?;
    open_owned_run(app, run, open)
}

/// A Run admitted durably once ([`admit_owned_run`]) and not started yet ([`open_owned_run`]).
pub(super) struct OwnedRun {
    session_id: String,
    workspace_id: String,
    folder: RunFolder,
    program: RunProgram,
}

/// The admission of [`start_owned_run`]: the checks, `admit` and the one durable claim of `request_id`, all under
/// one hold of the foundation lock, and the session kept in the workspace. Nothing has started yet.
pub(super) fn admit_owned_run(
    app: &AppState,
    request_id: &str,
    workspace_id: &str,
    admit: impl FnOnce(&crate::db::WorkspaceRow) -> anyhow::Result<(RunFolder, RunProgram)>,
) -> anyhow::Result<OwnedRun> {
    let session_id = format!("{}{request_id}", super::session::RUN_SESSION_PREFIX);
    let _foundation = app.foundation_lock.lock().unwrap();
    let workspace = app.db.resolve_workspace(workspace_id)?;
    anyhow::ensure!(
        workspace.host_id == "local" && !workspace_id.starts_with("remote:"),
        "Run in an owned terminal is not supported on remote hosts yet"
    );
    anyhow::ensure!(
        super::workspace::in_listed_project(app, &workspace),
        "That folder is a bot's home, not a Project"
    );
    let (folder, program) = admit(&workspace)?;
    anyhow::ensure!(
        app.db.claim_workspace_run(request_id)?,
        "This Run request was already admitted. Check its terminal; it will not be run again."
    );
    app.db
        .create_session_in_workspace(&session_id, &workspace, &folder.path)?;
    Ok(OwnedRun {
        session_id,
        workspace_id: workspace.id,
        folder,
        program,
    })
}

/// The start of an admitted Run in its new terminal. A failed start keeps the session and its bookkeeping and is
/// unknown; nothing retries it.
pub(super) fn open_owned_run(
    app: &AppState,
    run: OwnedRun,
    open: impl FnOnce(&AppState, &AdmittedRun) -> anyhow::Result<()>,
) -> Result<String, RunStartError> {
    let OwnedRun {
        session_id,
        workspace_id,
        folder,
        program,
    } = run;
    // Even if opening fails, keep the session discoverable; never delete
    // bookkeeping or silently retry after an uncertain start.
    (|| {
        app.db
            .set_cli_provider(&session_id, crate::agent_fleet::TERMINAL_PROVIDER)?;
        app.db.mark_cli_activity(&session_id)?;
        notify_session_updated(app, &session_id);
        let launch =
            crate::agent_runtime::run_launch(&folder.path, folder.dev, folder.ino, &program);
        open(
            app,
            &AdmittedRun {
                session_id: &session_id,
                workspace_id: &workspace_id,
                cwd: &folder.path,
                launch: &launch,
            },
        )
    })()
    .map_err(|error| RunStartError::Unknown(session_id.clone(), error))?;
    Ok(session_id)
}

/// A Run's program in a new terminal with nobody viewing it yet, as a sub-session's agent starts
/// (`sub_sessions::launch_agent`): registered, named "Run: <program>", launched and let go.
pub(super) fn open_run_terminal(app: &AppState, run: &AdmittedRun) -> anyhow::Result<()> {
    let _operation = app.agent_operation_lock.lock().unwrap();
    let provider = crate::agent_fleet::TERMINAL_PROVIDER;
    let key = AgentKey::new(run.workspace_id, run.session_id, provider)?;
    anyhow::ensure!(
        app.agent_runtime.runtime(&key).is_none()
            && !crate::daemon::session_alive(&crate::agent_runtime::terminal_key(&key)),
        "Run requires a new terminal"
    );
    let manifest = app
        .agent_runtime
        .providers()
        .get(provider)
        .ok_or_else(|| anyhow::anyhow!("unknown provider {provider}"))?;
    let registration = crate::agent_fleet::AgentRegistration {
        key: key.clone(),
        provider_id: provider.to_string(),
        provider_session_id: None,
        resumable: manifest.supports_capability(
            AgentMode::Cli,
            crate::agent_fleet::ProviderCapability::Resume,
        ),
        now_ms: now_millis(),
    };
    {
        let _guard = app.foundation_lock.lock().unwrap();
        app.agent_runtime
            .lifecycle()
            .register(registration.clone())?;
        let program = crate::agent_runtime::run_launch_program(run.launch).join(" ");
        app.db.set_cli_title(
            run.session_id,
            &format!("Run: {}", program.chars().take(60).collect::<String>()),
        )?;
        persist_agent_runtime(app, &key)?;
    }
    let client = ClientIdentity::new("run-launcher", "perch-core", ClientKind::Service)?;
    let on_data: crate::terminal::TerminalDataListener = Arc::new(|_, _| {});
    let on_exit: crate::terminal::TerminalExitListener = Arc::new(|_, _| {});
    app.agent_runtime.attach_cli_with_ready(
        registration,
        run.cwd,
        client.clone(),
        80,
        24,
        run.launch,
        true,
        on_data,
        on_exit,
        |_, _| {},
    )?;
    // Creation is not a viewer: the new tab attaches through the provider view API.
    let _ = app.agent_runtime.detach(&key, &client);
    app.cli_active_sessions
        .lock()
        .unwrap()
        .insert(run.session_id.to_string());
    notify_session_updated(app, run.session_id);
    if let Err(error) = persist_agent_runtime(app, &key) {
        tracing::warn!(%error, "could not checkpoint a started Run; periodic checkpoint will retry");
    }
    Ok(())
}

/// Who a new checkout's setup command runs for: a person whose create form showed this command and this folder,
/// or an agent (`perch spawn --worktree`).
pub(super) enum SetupApproval {
    Person { command: String, folder: String },
    Agent,
}

/// A new checkout's setup command, admitted once ([`admit_worktree_setup`]) and not started yet.
pub(super) struct AdmittedSetup {
    run: OwnedRun,
    command: String,
}

impl AdmittedSetup {
    pub(super) fn command(&self) -> &str {
        &self.command
    }
}

fn setup_outcome(
    state: &str,
    session_id: Option<String>,
    reason: Option<String>,
) -> WorktreeSetupOutcome {
    WorktreeSetupOutcome {
        state: state.into(),
        session_id,
        reason,
    }
}

/// Run the Project's setup command (`project.setup`) once in the new checkout `folder`, in a new Run
/// terminal of workspace `workspace_id`: the checkout's own, or for an agent's checkout the Workspace its
/// session is in. Skipped, and nothing runs, when the Project has no setup command, when it is not the
/// command or the checkout is not the folder the person's form showed, when an agent made the checkout and
/// the Project runs setup only for a person's, or when Run refuses (another computer's workspace, a folder
/// gone). An admitted start that is not confirmed is unknown and never retried. Whatever comes of it, the
/// checkout stays created. Also returns the command it started, when it started one. Blocking: `open` talks
/// to perchd; a test gives one that records the start.
pub(super) fn start_worktree_setup_with(
    app: &AppState,
    workspace_id: &str,
    folder: &str,
    approval: SetupApproval,
    open: impl FnOnce(&AppState, &AdmittedRun) -> anyhow::Result<()>,
) -> (WorktreeSetupOutcome, Option<String>) {
    match admit_worktree_setup(app, workspace_id, folder, approval) {
        Ok(setup) => open_worktree_setup(app, setup, open),
        Err(outcome) => (outcome, None),
    }
}

/// The admission of [`start_worktree_setup_with`], quick and without perchd: the Project's setting is read, checked
/// and claimed under one hold of the foundation lock, so a save that lands first is the one it sees. `Err` is
/// the outcome when nothing is to start.
pub(super) fn admit_worktree_setup(
    app: &AppState,
    workspace_id: &str,
    folder: &str,
    approval: SetupApproval,
) -> Result<AdmittedSetup, WorktreeSetupOutcome> {
    let skipped = |reason: String| setup_outcome("skipped", None, Some(reason));
    let checkout =
        RunFolder::of(folder).map_err(|error| skipped(format!("{error}. Nothing ran.")))?;
    // The checkout names its one admission: a retried create (a lost reply, a restart, a retried spawn) reuses
    // its checkout and finds that admission, so setup never runs twice there.
    // ponytail: a filesystem that reuses directory numbers can give a checkout remade at the same path an old
    // admission's id, and setup is then refused as already started (never run twice). Upgrade: a setup
    // generation kept with the workspace.
    let request_id = format!("setup-{workspace_id}-{}-{}", checkout.dev, checkout.ino);
    let mut command = String::new();
    let admit = |workspace: &crate::db::WorkspaceRow| {
        let setup = app
            .db
            .get_project(&workspace.project_id)?
            .and_then(|project| project.worktree_setup())
            .ok_or_else(|| anyhow::anyhow!("This Project has no setup command"))?;
        match &approval {
            SetupApproval::Person { command: shown, .. } if *shown != setup.command => {
                anyhow::bail!("The setup command changed after the form opened")
            }
            SetupApproval::Person { folder: shown, .. }
                if std::fs::canonicalize(crate::worktree::expand_tilde(shown))
                    .ok()
                    .as_deref()
                    != Some(std::path::Path::new(&checkout.path)) =>
            {
                anyhow::bail!(
                    "The checkout is in {}, not in {shown} as the form showed",
                    checkout.path
                )
            }
            SetupApproval::Agent if !setup.for_agents => {
                anyhow::bail!(
                    "This Project runs its setup command only for worktrees a person creates"
                )
            }
            _ => {}
        }
        let program = RunProgram::from_wire(Some(setup.command.clone()), None)?;
        command = setup.command;
        Ok((checkout.clone(), program))
    };
    match admit_owned_run(app, &request_id, workspace_id, admit) {
        Ok(run) => Ok(AdmittedSetup { run, command }),
        Err(error) => {
            let session_id = format!("{}{request_id}", super::session::RUN_SESSION_PREFIX);
            if app.db.get_session(&session_id).ok().flatten().is_some() {
                return Err(setup_outcome(
                    "unknown",
                    Some(session_id),
                    Some(
                        "Setup was already started once for this checkout, so it will not run again. Check its terminal."
                            .into(),
                    ),
                ));
            }
            Err(skipped(format!("{error}. Nothing ran.")))
        }
    }
}

/// Start an admitted setup command in its new terminal (blocking: it talks to perchd). Also returns the command
/// when it started.
pub(super) fn open_worktree_setup(
    app: &AppState,
    setup: AdmittedSetup,
    open: impl FnOnce(&AppState, &AdmittedRun) -> anyhow::Result<()>,
) -> (WorktreeSetupOutcome, Option<String>) {
    let AdmittedSetup { run, command } = setup;
    match open_owned_run(app, run, open) {
        Ok(session_id) => (setup_outcome("started", Some(session_id), None), Some(command)),
        Err(RunStartError::Unknown(session_id, error)) => (
            setup_outcome(
                "unknown",
                Some(session_id),
                Some(format!(
                    "{error}. Whether setup started is unknown; it will not run again. Check its terminal."
                )),
            ),
            None,
        ),
        Err(RunStartError::Refused(error)) => (
            setup_outcome("skipped", None, Some(format!("{error}. Nothing ran."))),
            None,
        ),
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn handle_agent_terminal_open(
    state: &Arc<ConnState>,
    request_id: String,
    session_id: String,
    provider_id: String,
    view_id: String,
    cols: u16,
    rows: u16,
    expected_incarnation: Option<String>,
    host_id: Option<String>,
) {
    if refuse_foreign_host(state, Some(request_id.clone()), host_id.as_deref()) {
        return;
    }
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        if let Err(error) = open_agent_terminal(
            &state,
            &request_id,
            &session_id,
            &provider_id,
            &view_id,
            cols,
            rows,
            expected_incarnation.as_deref(),
        ) {
            let code = error_code(&error, "agent_terminal_open_failed");
            fail(
                &state.out_tx,
                request_id,
                code,
                error.to_string(),
                !matches!(code, "runtime_exited" | "runtime_incarnation_changed"),
            );
        }
    });
}

pub(super) fn handle_agent_terminal_release(
    state: &Arc<ConnState>,
    session_id: String,
    provider_id: String,
    view_id: String,
    host_id: Option<String>,
) {
    if host_id.is_some_and(|host| !host.is_empty() && host != "local") {
        return;
    }
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        release_agent_terminal(&state, &session_id, &provider_id, &view_id)
    });
}

pub(super) fn handle_terminal_create(
    state: &Arc<ConnState>,
    raw_text: &str,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
    agent_attach: &Option<crate::protocol::AgentAttach>,
) {
    // If this terminal is an agentAttach for a remote session, forward.
    if let Some(attach) = agent_attach {
        if let Some(host_id) = state.app.hub.route_for_session(&attach.session_id) {
            // Register a Terminal unicast using the session_id as a
            // placeholder key.  The hub swaps it to Terminal(terminal_id)
            // when terminal.created arrives from the remote.
            state.app.hub.register_unicast(
                PendingKey::Terminal(attach.session_id.clone()),
                state.conn_id.clone(),
                state.out_tx.clone(),
            );
            forward_or_fail(&state.app.hub, &state.out_tx, &host_id, raw_text);
            return;
        }
    }

    let agent_attach = agent_attach.clone();
    let Some(attach) = agent_attach else {
        let cwd = Some(cwd.unwrap_or_else(|| state.app.default_cwd.clone()));
        // Read the flag per-create rather than caching it: settings
        // are live-editable, and the next pane the user opens should
        // honour what the toggle says now.
        let login_shell = state.app.settings.get().terminal_login_shell;
        match state.terminals.create(cols, rows, cwd, None, login_shell) {
            Ok(terminal_id) => {
                let _ = state
                    .out_tx
                    .send(ServerMessage::TerminalCreated { terminal_id });
            }
            Err(err) => {
                let _ = state.out_tx.send(ServerMessage::Error {
                    message: format!("failed to create terminal: {err}"),
                    request_id: None,
                    code: None,
                    retryable: false,
                });
            }
        }
        return;
    };

    // The legacy agent terminal starts a plain CLI, never a bot's launch text: a bot's lead (or a session Perch cannot
    // tell is not one) is refused here, whatever the daemon holds (`bots::launch_permit`).
    if super::bots::launch_permit(&state.app.db, &state.app.bot_launches, &attach.session_id)
        .is_some()
    {
        fail(
            &state.out_tx,
            None,
            "bot_lead_starts_in_settings",
            BOT_LEAD_STARTS_IN_SETTINGS.to_string(),
            false,
        );
        return;
    }
    let runtime_cwd = {
        let map = state.runtimes.lock().unwrap();
        let Some(runtime) = map.get(&attach.session_id) else {
            drop(map);
            let _ = state.out_tx.send(ServerMessage::Error {
                message: format!("unknown session {}", attach.session_id),
                request_id: None,
                code: None,
                retryable: false,
            });
            return;
        };
        runtime.cwd.clone()
    };

    // Direct-mode host (CLI mode over ssh): the local pty's child is
    // `ssh -tt <host> tmux new-session -A …` rather than the CLI
    // itself. tmux keeps the TUI (and its scrollback) alive across a
    // dropped connection, and `terminal.resize` still works because
    // ssh propagates SIGWINCH from the local pty.
    let runtime_host = {
        let map = state.runtimes.lock().unwrap();
        map.get(&attach.session_id)
            .map(|r| r.host_id.clone())
            .unwrap_or_default()
    };
    if runtime_host != "local" && !runtime_host.is_empty() {
        let Some(host) = direct_host(state, &runtime_host) else {
            let _ = state.out_tx.send(ServerMessage::Error {
                message: format!("host {runtime_host} is no longer configured"),
                request_id: None,
                code: None,
                retryable: false,
            });
            return;
        };
        let row = state.app.db.get_session(&attach.session_id).ok().flatten();
        let provider_id = match attach.agent {
            AgentKind::Claude => {
                // Mint the claude session id up front when the session
                // has never run, so later attaches resume one conversation.
                let id = row.as_ref().and_then(|r| r.claude_session_id.clone());
                let id = match id {
                    Some(id) => id,
                    None => {
                        let fresh = Uuid::new_v4().to_string();
                        let _ = state.app.db.create_session_on_host(
                            &attach.session_id,
                            &runtime_cwd,
                            &runtime_host,
                        );
                        let _ = state
                            .app
                            .db
                            .set_claude_session_id(&attach.session_id, &fresh);
                        fresh
                    }
                };
                Some(id)
            }
            AgentKind::Codex => row.as_ref().and_then(|r| r.codex_thread_id.clone()),
        };
        let argv = crate::direct_host::cli_attach_argv(
            &host.ssh_host,
            &attach.session_id,
            &runtime_cwd,
            attach.agent,
            provider_id.as_deref(),
            host.forward_agent,
        );
        // cwd is `None`: the *local* pty just runs ssh, and the remote
        // cd happens inside the tmux command.
        let created = argv.and_then(|argv| {
            state
                .terminals
                .create(cols, rows, None, Some(argv), false)
                .map_err(|err| err.to_string())
        });
        match created {
            Ok(terminal_id) => {
                let _ = state.app.db.create_session_on_host(
                    &attach.session_id,
                    &runtime_cwd,
                    &runtime_host,
                );
                state
                    .terminal_agent_sessions
                    .lock()
                    .unwrap()
                    .insert(terminal_id.clone(), attach.session_id.clone());
                let _ = state
                    .out_tx
                    .send(ServerMessage::TerminalCreated { terminal_id });
            }
            Err(err) => {
                let _ = state.out_tx.send(ServerMessage::Error {
                    message: format!("failed to create terminal: {err}"),
                    request_id: None,
                    code: None,
                    retryable: false,
                });
            }
        }
        return;
    }

    let _agent_operation = state.app.agent_operation_lock.lock().unwrap();
    if state
        .app
        .agent_runtime
        .lifecycle()
        .list()
        .iter()
        .any(|snapshot| {
            snapshot.key.session_id == attach.session_id
                && state.app.agent_runtime.runtime_alive(&snapshot.key)
        })
    {
        fail(
            &state.out_tx,
            None,
            "agent_runtime_already_open",
            "This session has a persistent CLI; reload this client to attach to it".to_string(),
            false,
        );
        return;
    }
    let argv = match attach.agent {
        AgentKind::Claude => {
            let claude_session_id = state
                .app
                .db
                .get_session(&attach.session_id)
                .ok()
                .flatten()
                .and_then(|row| row.claude_session_id);
            let mut argv = vec!["claude".to_string()];
            match claude_session_id {
                // Known id *and* claude has (or might have) the
                // conversation on disk → resume it.
                Some(id) if claude_conversation_exists(&id) != Some(false) => {
                    argv.push("--resume".to_string());
                    argv.push(id);
                }
                // Known id but claude never created the conversation
                // (CLI opened and closed without a single message).
                // `--resume` would fail instantly; create it under the
                // same id so the conversation stays one.
                Some(id) => {
                    argv.push("--session-id".to_string());
                    argv.push(id);
                }
                None => {
                    let id = Uuid::new_v4().to_string();
                    // The sessions row is normally inserted lazily
                    // further down (once the pty actually spawned),
                    // but `set_claude_session_id` is an UPDATE — on a
                    // session whose first activity is this CLI attach
                    // there is no row yet, so it would silently affect
                    // 0 rows and the claude session id would never be
                    // persisted (CLI-mode context lost on reconnect /
                    // restart). Insert first, exactly like the
                    // direct-mode branch above does.
                    let _ = state
                        .app
                        .db
                        .create_session(&attach.session_id, &runtime_cwd);
                    let _ = state.app.db.set_claude_session_id(&attach.session_id, &id);
                    argv.push("--session-id".to_string());
                    argv.push(id);
                }
            }
            argv
        }
        AgentKind::Codex => {
            let codex_thread_id = state
                .app
                .db
                .get_session(&attach.session_id)
                .ok()
                .flatten()
                .and_then(|row| row.codex_thread_id);
            match codex_thread_id {
                Some(id) => vec!["codex".to_string(), "resume".to_string(), id],
                None => vec!["codex".to_string()],
            }
        }
    };

    // Task 1: an agent-attached terminal is a per-session singleton,
    // not a per-connection one — a second attach (another tab,
    // another device) must share the one live `claude --resume` /
    // `codex resume` process rather than spawning a second one
    // against the same on-disk conversation (which corrupts it).
    // `AgentTerminalRegistry::attach` lives on `AppState`, so it's the
    // same registry no matter which connection asks.
    match state.app.agent_terminals.attach(
        &attach.session_id,
        &state.conn_id,
        cols,
        rows,
        Some(runtime_cwd.clone()),
        argv,
        state.agent_on_data.clone(),
        state.agent_on_exit.clone(),
    ) {
        Ok(AttachOutcome::Created(terminal_id)) | Ok(AttachOutcome::Reused(terminal_id)) => {
            // Fix 3: lazily insert the sessions row on first terminal activity
            // (same as on first chat.send). INSERT OR IGNORE is a no-op if the
            // row already exists.
            let _ = state
                .app
                .db
                .create_session(&attach.session_id, &runtime_cwd);
            // Phase 6: remember this is a CLI-attached (agentAttach)
            // terminal so the on_data/on_exit closures and
            // TerminalInput below can do blocked-state bookkeeping.
            // Every viewer connection gets its own entry here (this
            // map is per-connection), whether it created the terminal
            // or reused it.
            state
                .terminal_agent_sessions
                .lock()
                .unwrap()
                .insert(terminal_id.clone(), attach.session_id.clone());
            let _ = state
                .out_tx
                .send(ServerMessage::TerminalCreated { terminal_id });
        }
        Err(err) => {
            let _ = state.out_tx.send(ServerMessage::Error {
                message: format!("failed to create terminal: {err}"),
                request_id: None,
                code: None,
                retryable: false,
            });
        }
    }
}

pub(super) fn handle_terminal_input(
    state: &Arc<ConnState>,
    raw_text: &str,
    terminal_id: String,
    data: String,
    generation: Option<u64>,
    shared: bool,
) {
    // Route remote terminals through the hub.
    if let Some(host_id) = state.app.hub.route_for_terminal(&terminal_id) {
        forward_or_fail(&state.app.hub, &state.out_tx, &host_id, raw_text);
        return;
    }
    if let Some(key) = state.app.agent_runtime.key_for_terminal(&terminal_id) {
        // Hold through the write: releasing a view must revoke shared input
        // before a later frame on this connection can use it.
        let views = state.agent_views.lock().unwrap();
        if shared && !views.contains_key(&key) {
            fail(
                &state.out_tx,
                None,
                "agent_view_required",
                "Open this agent before typing".to_string(),
                false,
            );
            return;
        }
        let lease = state
            .agent_input_leases
            .lock()
            .unwrap()
            .get(&lifecycle_control_key(&key, ControlChannel::Input))
            .cloned();
        let result = if shared {
            connection_client_identity(state)
                .map_err(anyhow::Error::msg)
                .and_then(|client| {
                    state
                        .app
                        .agent_runtime
                        .input_from_view(&key, &terminal_id, &client, &data, now_millis())
                        .map_err(anyhow::Error::from)
                })
        } else if let Some(lease) = lease.filter(|lease| Some(lease.generation) == generation) {
            state
                .app
                .agent_runtime
                .input(
                    &key,
                    &lease,
                    &data,
                    now_millis(),
                    std::time::Duration::from_secs(2),
                )
                .map_err(anyhow::Error::from)
        } else {
            Err(anyhow::anyhow!("Take control of this agent before typing"))
        };
        match result {
            Ok(()) => {
                if state
                    .app
                    .cli_active_sessions
                    .lock()
                    .unwrap()
                    .insert(key.session_id.clone())
                {
                    if let Err(error) = state.app.db.mark_cli_activity(&key.session_id) {
                        state
                            .app
                            .cli_active_sessions
                            .lock()
                            .unwrap()
                            .remove(&key.session_id);
                        tracing::warn!(%error, "could not mark CLI activity");
                    } else {
                        notify_session_updated(&state.app, &key.session_id);
                    }
                }
                maybe_capture_cli_title(&state.app, &key.session_id, &data);
            }
            Err(error) => fail(
                &state.out_tx,
                None,
                "agent_control_required",
                error.to_string(),
                false,
            ),
        }
        return;
    }
    if state.app.workspace_terminals.contains(&terminal_id) {
        let _ = state
            .app
            .workspace_terminals
            .input(&terminal_id, &state.conn_id, &data);
        return;
    }
    // Phase 6: user input to a CLI-attached terminal is treated as an
    // answer to whatever prompt it was showing — clear blocked state
    // (if set) so the dot flips back before the next poll/output.
    if let Some(session_id) = state
        .terminal_agent_sessions
        .lock()
        .unwrap()
        .get(&terminal_id)
        .cloned()
    {
        let was_blocked = state
            .app
            .blocked_sessions
            .lock()
            .unwrap()
            .remove(&session_id);
        if was_blocked {
            super::attention::answered(&state.app, &session_id);
            notify_session_updated(&state.app, &session_id);
        }
        // First keystroke into an agent-attached CLI terminal makes
        // its session nav-visible (mirrors Hosted mode's
        // first-user-message rule) — see the `cli_activity` column's
        // migration comment in db.rs for why this can't be done on
        // terminal *attach* instead. Deduped via `cli_active_sessions`
        // so the per-keystroke hot path only pays for the DB write +
        // broadcast once per session.
        let newly_active = state
            .app
            .cli_active_sessions
            .lock()
            .unwrap()
            .insert(session_id.clone());
        if newly_active {
            if let Err(err) = state.app.db.mark_cli_activity(&session_id) {
                tracing::warn!(%session_id, %err, "failed to mark_cli_activity");
            }
            notify_session_updated(&state.app, &session_id);
        }

        // Reconstruct this session's first submitted prompt from the
        // keystrokes and use it as the nav title (CLI mode's stand-in
        // for Hosted mode's first-user-message title — see
        // `cli_title.rs` and `db.rs::set_cli_title`).
        //
        // Gated on the session having no title yet so an established
        // session's keystrokes cost one map lookup and nothing else:
        // `set_cli_title` refuses to overwrite, and we drop the buffer
        // as soon as it succeeds.
        maybe_capture_cli_title(&state.app, &session_id, &data);
    }
    // Task 1: a shared local agent terminal lives in the app-wide
    // registry, not this connection's own `TerminalManager` — route
    // there instead. A plain shell or a direct-mode (ssh/tmux)
    // terminal isn't registered there at all, so this correctly
    // falls through to the per-connection manager for those. Any
    // viewer may send input (shared-terminal semantics, like `tmux
    // attach` — see `AgentTerminalRegistry::input`'s doc comment).
    if let Some(session_id) = state.app.agent_terminals.session_for_terminal(&terminal_id) {
        state.app.agent_terminals.input(&session_id, &data);
    } else {
        state.terminals.input(&terminal_id, &data);
    }
}

pub(super) fn handle_terminal_resize(
    state: &Arc<ConnState>,
    raw_text: &str,
    terminal_id: String,
    cols: u16,
    rows: u16,
    generation: Option<u64>,
) {
    // Route remote terminals through the hub.
    if let Some(host_id) = state.app.hub.route_for_terminal(&terminal_id) {
        forward_or_fail(&state.app.hub, &state.out_tx, &host_id, raw_text);
        return;
    }
    // The same bounds an open checks, so viewers are never told a size the daemon clamps.
    let (cols, rows) = (cols.clamp(1, 1000), rows.clamp(1, 1000));
    if let Some(key) = state.app.agent_runtime.key_for_terminal(&terminal_id) {
        // The lease the core holds, not only the one this connection acquired: a phone giving
        // the size back hands this connection a lease it never asked for.
        let lease = state
            .app
            .agent_runtime
            .snapshot(&key)
            .ok()
            .and_then(|snapshot| snapshot.resize_owner);
        if let Some(lease) = lease.filter(|lease| {
            lease.client.id == state.conn_id && Some(lease.generation) == generation
        }) {
            let _ = state
                .app
                .agent_runtime
                .resize(&key, &lease, cols, rows, now_millis());
        }
        return;
    }
    if state.app.workspace_terminals.contains(&terminal_id) {
        let _ = state
            .app
            .workspace_terminals
            .resize(&terminal_id, &state.conn_id, cols, rows);
        return;
    }
    if let Some(session_id) = state.app.agent_terminals.session_for_terminal(&terminal_id) {
        state.app.agent_terminals.resize(&session_id, cols, rows);
    } else {
        state.terminals.resize(&terminal_id, cols, rows);
    }
}

/// Kill on an agent's terminal, by the viewer holding its input lease (`stop`). A bot's lead stops as its bot's
/// Stop does (`bots::stop_from_terminal`: its lock, its whole process group confirmed gone, its children kept on
/// a stop that is not); any other lead through `sub_sessions::stop_lead`. Blocking.
pub(super) fn kill_agent<E: std::fmt::Debug>(
    app: &AppState,
    key: &AgentKey,
    stop_sub_sessions: bool,
    stop: impl FnOnce() -> Result<(), E>,
) -> Result<(), String> {
    if let Some(outcome) = super::bots::stop_from_terminal(app, &key.session_id, stop_sub_sessions)
    {
        return outcome;
    }
    super::sub_sessions::stop_lead(app, key, stop_sub_sessions, stop);
    Ok(())
}

pub(super) fn handle_terminal_kill(
    state: &Arc<ConnState>,
    raw_text: &str,
    terminal_id: String,
    stop_sub_sessions: bool,
    request_id: Option<String>,
    expected_incarnation: Option<String>,
) {
    // Route remote terminals through the hub.
    if let Some(host_id) = state.app.hub.route_for_terminal(&terminal_id) {
        forward_or_fail(&state.app.hub, &state.out_tx, &host_id, raw_text);
        return;
    }
    if let Some(key) = state.app.agent_runtime.key_for_terminal(&terminal_id) {
        let lease = state
            .agent_input_leases
            .lock()
            .unwrap()
            .get(&lifecycle_control_key(&key, ControlChannel::Input))
            .cloned();
        if let Some(request_id) = request_id {
            // Correlated: answered once perchd confirms, never assumed.
            let Some(lease) = lease else {
                fail(
                    &state.out_tx,
                    request_id,
                    "agent_control_required",
                    "Take control of this agent before stopping it",
                    false,
                );
                return;
            };
            let state = state.clone();
            tokio::task::spawn_blocking(move || {
                let app = state.app.clone();
                let mut outcome = None;
                super::sub_sessions::stop_lead(&app, &key, stop_sub_sessions, || {
                    let stopped = app.agent_runtime.stop_expected(
                        &key,
                        &lease,
                        expected_incarnation.as_deref(),
                        now_millis(),
                    );
                    let result = stopped.as_ref().map(|_| ()).map_err(|e| e.to_string());
                    outcome = Some(stopped);
                    result
                });
                let message = match outcome {
                    Some(Ok(outcome)) => ServerMessage::TerminalKillResult {
                        request_id,
                        terminal_id,
                        outcome: outcome.to_string(),
                    },
                    Some(Err(error)) => request_error(
                        Some(request_id),
                        Some(error_code(&error, "stop_unconfirmed").into()),
                        error.to_string(),
                        false,
                    ),
                    None => request_error(
                        Some(request_id),
                        Some("stop_unconfirmed".into()),
                        "The stop did not run",
                        false,
                    ),
                };
                let _ = state.out_tx.send(message);
            });
            return;
        }
        if let Some(lease) = lease {
            let app = state.app.clone();
            tokio::task::spawn_blocking(move || {
                if let Err(error) = kill_agent(&app, &key, stop_sub_sessions, || {
                    app.agent_runtime.stop(&key, &lease, now_millis())
                }) {
                    tracing::warn!(%error, "a Kill was not confirmed");
                }
            });
        }
        return;
    }
    if let Some(request_id) = request_id {
        // Only an attached agent runtime can confirm a stop here; a legacy
        // terminal's kill is fire-and-forget, so it is not claimed as one.
        fail(
            &state.out_tx,
            request_id,
            "runtime_state_unknown",
            "This terminal is not attached on this host; read its state before stopping it",
            false,
        );
        return;
    }
    // Best-effort: clear any blocked-state bookkeeping tied to this
    // terminal up front. `on_exit` (fired once the killed process
    // actually dies) does this too, but doing it here as well means a
    // fast follow-up session.delete doesn't race a still-in-flight
    // kill.
    if let Some(session_id) = state
        .terminal_agent_sessions
        .lock()
        .unwrap()
        .remove(&terminal_id)
    {
        let was_blocked = state
            .app
            .blocked_sessions
            .lock()
            .unwrap()
            .remove(&session_id);
        if was_blocked {
            super::attention::answered(&state.app, &session_id);
            notify_session_updated(&state.app, &session_id);
        }
    }
    // An explicit kill (e.g. "Restart CLI") means kill it for
    // *everyone* sharing this terminal, not just detach the caller —
    // see `AgentTerminalRegistry::kill`'s doc comment.
    if let Some(session_id) = state.app.agent_terminals.session_for_terminal(&terminal_id) {
        state.app.agent_terminals.kill(&session_id);
    } else {
        state.terminals.kill(&terminal_id);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        check_run_approval, check_run_command, RunApproval, RunAsks, RunFolder, RunProgram, RunWire,
    };

    #[test]
    fn run_refuses_a_command_that_hides_characters() {
        assert!(check_run_command("ls -la").is_ok());
        // A right-to-left override makes the confirmation read in another order than what runs.
        for hidden in [
            "ls \u{202E}fr- mr",
            "echo a\u{2066}b",
            "x\u{200B}y",
            "\u{FEFF}ls",
            "a\tb",
        ] {
            assert!(check_run_command(hidden).is_err(), "{hidden:?}");
        }
        let argv = |parts: &[&str]| {
            RunProgram::from_wire(None, Some(parts.iter().map(|p| p.to_string()).collect()))
        };
        assert!(argv(&["claude", "fix it's bug"]).is_ok());
        assert!(
            argv(&["sh", "-c", "a\u{202E}b"]).is_err(),
            "hidden in an argument"
        );
        assert!(argv(&[]).is_err() && argv(&["sh", ""]).is_err());
        // `env` would set a bare `A=b` as a variable and run the next argument.
        assert!(argv(&["A=b", "rm"]).is_err() && argv(&["./A=b"]).is_ok());
        assert!(RunProgram::from_wire(Some("ls".into()), Some(vec!["ls".into()])).is_err());
        assert!(RunProgram::from_wire(None, None).is_err());
    }

    fn approval(workspace: Option<&str>, folder: &RunFolder) -> RunApproval {
        RunApproval {
            workspace_id: workspace.map(str::to_owned),
            folder: folder.clone(),
            program: RunProgram::Shell("make".into()),
        }
    }

    #[test]
    fn one_approval_runs_once_for_the_request_it_was_asked_as() {
        let folder = RunFolder::of(&std::env::temp_dir().to_string_lossy()).unwrap();
        let mut asks = RunAsks::default();
        let hold = |asks: &mut RunAsks, id: &str| {
            asks.ask(id.into())?;
            assert!(asks.hold(id, approval(Some("w"), &folder)));
            anyhow::Ok(())
        };
        hold(&mut asks, "a").unwrap();
        // A replacement question has its own id: it never inherits another's approval.
        assert!(asks.take("b").is_none());
        assert!(asks.take("a").is_some());
        assert!(
            asks.take("a").is_none(),
            "an answered question runs nothing again"
        );
        for n in 0..super::RUN_MAX_WAITING {
            hold(&mut asks, &format!("q{n}")).unwrap();
        }
        // Too many waiting refuses the new one; the oldest, maybe on screen, still runs.
        assert!(hold(&mut asks, "new").is_err());
        assert!(asks.take("new").is_none());
        // A cancel (`workspace.run.cancel`) drops its own, which then runs nothing, and makes room.
        asks.cancel("q1");
        assert!(asks.take("q1").is_none());
        assert!(hold(&mut asks, "new").is_ok());
        assert!(asks.take("q0").is_some() && asks.take("new").is_some());
    }

    /// A cancel that comes while the core still resolves a question (the browser gave up waiting)
    /// drops it: whatever the order of ask, resolve and cancel, nothing is held or shown after a
    /// cancel, and its place is free again.
    #[test]
    fn a_run_question_cancelled_in_any_order_holds_nothing_and_keeps_no_place() {
        let folder = RunFolder::of(&std::env::temp_dir().to_string_lossy()).unwrap();
        let full = || {
            let mut asks = RunAsks::default();
            for n in 1..super::RUN_MAX_WAITING {
                asks.ask(format!("other{n}")).unwrap();
            }
            asks
        };
        // Cancel before the ask: the question then asks as usual.
        let mut asks = full();
        asks.cancel("q");
        asks.ask("q".into()).unwrap();
        assert!(asks.hold("q", approval(None, &folder)));
        assert!(asks.take("q").is_some());
        // Cancel while it resolves: not held, so not shown, and it cannot be confirmed.
        let mut asks = full();
        asks.ask("q".into()).unwrap();
        assert!(
            asks.take("q").is_none(),
            "nothing to confirm while it resolves"
        );
        asks.cancel("q");
        assert!(!asks.hold("q", approval(None, &folder)), "not shown");
        assert!(asks.take("q").is_none());
        assert!(asks.ask("fresh".into()).is_ok(), "its place is free");
        // Cancel after it was shown.
        let mut asks = full();
        asks.ask("q".into()).unwrap();
        assert!(asks.hold("q", approval(None, &folder)));
        asks.cancel("q");
        assert!(asks.take("q").is_none());
        assert!(asks.ask("fresh".into()).is_ok(), "its place is free");
    }

    #[test]
    fn run_refuses_anything_but_the_confirmed_program_workspace_and_folder() {
        let root = std::env::temp_dir().join(format!("perch-run-approval-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("repo")).unwrap();
        std::fs::create_dir_all(root.join("other")).unwrap();
        let repo = root.join("repo").to_string_lossy().into_owned();
        let asked = RunFolder::of(&repo).unwrap();
        let make = RunProgram::Shell("make".into());
        assert!(check_run_approval(&approval(Some("w"), &asked), "w", &make, &asked).is_ok());
        // Asked by folder (project.new): any workspace at it may run it.
        assert!(check_run_approval(&approval(None, &asked), "new", &make, &asked).is_ok());
        let other = RunProgram::Shell("make install".into());
        assert!(check_run_approval(&approval(Some("w"), &asked), "w", &other, &asked).is_err());
        assert!(check_run_approval(&approval(Some("w"), &asked), "v", &make, &asked).is_err());
        // The checkout moved away and another folder took its path: same string, other folder.
        std::fs::rename(root.join("repo"), root.join("moved")).unwrap();
        std::fs::create_dir(root.join("repo")).unwrap();
        let replaced = RunFolder::of(&repo).unwrap();
        assert_eq!(replaced.path, asked.path);
        let error = check_run_approval(&approval(Some("w"), &asked), "w", &make, &replaced)
            .unwrap_err()
            .to_string();
        assert!(error.contains("nothing ran"), "{error}");
        // A link in its place leads elsewhere.
        std::fs::remove_dir(root.join("repo")).unwrap();
        std::os::unix::fs::symlink(root.join("other"), root.join("repo")).unwrap();
        let linked = RunFolder::of(&repo).unwrap();
        assert!(check_run_approval(&approval(Some("w"), &asked), "w", &make, &linked).is_err());
        std::fs::remove_file(root.join("repo")).unwrap();
        assert!(RunFolder::of(&repo).is_err(), "a folder that is gone");
        let _ = std::fs::remove_dir_all(&root);
    }
}
