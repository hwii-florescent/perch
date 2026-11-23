//! A session's terminal, attached from a thread of its own: the connection to the core is async
//! and the view lives on GPUI's thread, so the two talk over channels, in bytes.
//!
//! The thread attaches once. When the socket drops it says so and stops: a view cannot tell a
//! dropped socket from a dead shell, so it never takes the drop for an exit. Attaching again is
//! the window's policy ([`reattach`]); the core attaches to the shell it still has and says no
//! when it has none, so a retry cannot start the session over. Dropping the view's sender
//! detaches (the shell keeps running in the core).

use crate::client::{Core, Terminal};
use futures::channel::mpsc::{unbounded, UnboundedReceiver, UnboundedSender};
use futures::StreamExt;
use perch_core::agent_fleet::AgentState;
use perch_core::iterm_profile::TerminalProfile;
use perch_core::protocol::ServerMessage;
use perch_core::protocol::SettingsData;

/// The capability with which the core lets a view type without holding the input lease.
pub const SHARED_INPUT: &str = "terminal.sharedInput";

/// The capability with which the core copies a dropped file to the computer a session runs on.
pub const UPLOAD_SCP: &str = "upload.scp.v1";

/// What the view asks of the core.
#[derive(Debug, PartialEq, Eq)]
pub enum ToCore {
    /// Bytes for the shell's input.
    Input(Vec<u8>),
    /// Size the shell's terminal. Only the holder of the resize lease changes it.
    Resize(u16, u16),
    /// Take the input and the size from whichever view holds them.
    TakeControl,
    /// Take only the size, from whichever view or phone holds it.
    TakeSize,
    /// Give the size up, so another view sizes the shell.
    GiveSize,
    /// End the shell. Needs the input lease. A lead's sub-sessions stop too only with
    /// `stop_sub_sessions`, once the lead has; otherwise they keep running as ordinary sessions.
    Kill { stop_sub_sessions: bool },
    /// End the session, from this connection, which holds the keyboard: the core refuses to end
    /// a session another connection controls. It answers with [`FromCore::Ended`] or
    /// [`FromCore::EndRefused`]. A lead's sub-sessions stop with it only with
    /// `stop_sub_sessions`; otherwise they keep running as ordinary sessions.
    End { stop_sub_sessions: bool },
    /// Copy these files to the core, in order, over a connection of their own, so typing is not
    /// held up: staged on this computer, or, with `host_id`, copied to that computer over SSH.
    /// Answered with [`FromCore::Uploaded`].
    Upload {
        host_id: Option<String>,
        files: Vec<std::path::PathBuf>,
    },
    /// Have the core stage this image (`extension` names its format) on this computer. Answered
    /// with [`FromCore::Uploaded`].
    StageImage {
        extension: &'static str,
        bytes: Vec<u8>,
    },
    /// Put a request (a Context Bridge send) to the core on this connection, which holds the
    /// agent's input lease: from any other connection the core refuses it as another view's.
    /// Its request id is added here; the core's answer goes to `reply`, and is dropped unanswered
    /// when the connection goes.
    Request {
        frame: serde_json::Value,
        reply: Reply,
    },
    /// Put a chat's message to the core on this connection (`client::exchange_frame` with
    /// `terminal`), its `"generation": null` filled with this connection's input lease as a
    /// [`ToCore::Request`]'s is. `reply` gets the core's whole answer, `type` included; an
    /// `agent.ui.get`'s snapshot goes to [`FromCore::NativeUi`] instead, as every snapshot does.
    Exchange {
        frame: serde_json::Value,
        reply: Reply,
    },
}

type Answer = futures::channel::oneshot::Sender<Result<serde_json::Value, String>>;

/// Where the answer to a [`ToCore::Request`] goes. Equal only to itself.
#[derive(Clone)]
pub struct Reply(std::sync::Arc<std::sync::Mutex<Option<Answer>>>);

impl Reply {
    pub fn new() -> (
        Self,
        futures::channel::oneshot::Receiver<Result<serde_json::Value, String>>,
    ) {
        let (tx, rx) = futures::channel::oneshot::channel();
        (
            Self(std::sync::Arc::new(std::sync::Mutex::new(Some(tx)))),
            rx,
        )
    }

    pub fn answer(&self, outcome: Result<serde_json::Value, String>) {
        if let Some(tx) = self.0.lock().unwrap().take() {
            let _ = tx.send(outcome);
        }
    }
}

impl PartialEq for Reply {
    fn eq(&self, other: &Self) -> bool {
        std::sync::Arc::ptr_eq(&self.0, &other.0)
    }
}

impl Eq for Reply {}

impl std::fmt::Debug for Reply {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Reply")
    }
}

/// What the core says about the terminal.
#[derive(Debug)]
pub enum FromCore {
    /// Attached. `replay` repaints the screen and its history; `input` and `resize` say whether
    /// this connection holds the leases that let it type and size the shell.
    Attached {
        replay: String,
        input: bool,
        resize: bool,
        agent: Option<AgentInfo>,
    },
    /// The user's terminal profile, as the core sent it on connecting (`server.info`).
    Profile(Option<TerminalProfile>),
    /// What the core can do, as it advertised on connecting (`server.info`).
    Capabilities(Vec<String>),
    /// The session this terminal is in and the workspace that session belongs to, said before
    /// the repaint.
    Place {
        session_id: String,
        workspace_id: String,
    },
    /// The settings, as the core sent them on connecting and sends them again when they change.
    Settings(Box<SettingsData>),
    /// The agent's lifecycle changed, or another view took a lease this one held.
    Agent(AgentInfo),
    /// Live output, in order after the replay.
    Output(String),
    /// The agent's transcript as the core projects it now (`agent.ui.snapshot`, the
    /// `NativeUiSnapshot` as JSON), for provider `provider_id` of this session.
    NativeUi {
        provider_id: String,
        snapshot: Box<serde_json::Value>,
    },
    /// The shell ended; the core said so.
    Exited(i32),
    /// The core confirmed that the session ended.
    Ended,
    /// The core would not end the session; it keeps running.
    EndRefused(String),
    /// What an [`ToCore::Upload`] or [`ToCore::StageImage`] came to: the path of each file that
    /// arrived, in order, and a line for each that did not.
    Uploaded {
        paths: Vec<String>,
        errors: Vec<String>,
    },
    /// Could not attach.
    Failed(String),
    /// The connection to the core dropped after attaching. The shell is not known to have ended.
    Disconnected(String),
}

/// What the core says about the agent in this terminal and who may type and size it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AgentInfo {
    pub state: AgentState,
    /// This connection holds the lease that lets it type.
    pub input: bool,
    /// This connection holds the lease that lets it size the shell.
    pub resize: bool,
    /// Another view holds the input lease.
    pub input_elsewhere: bool,
    /// A paired device (a phone), not this computer, holds the size.
    pub resize_on_device: bool,
}

impl AgentInfo {
    fn of(terminal: &Terminal) -> Self {
        let status = &terminal.status;
        Self {
            state: status.state,
            input: terminal.owns_input(),
            resize: terminal.owns_resize(),
            input_elsewhere: !terminal.owns_input() && status.input_owner.is_some(),
            // "local" is the device id of this computer's own windows.
            resize_on_device: !terminal.owns_resize()
                && status
                    .resize_owner
                    .as_ref()
                    .is_some_and(|o| o.device_id != "local"),
        }
    }
}

/// Attach `session_id`'s terminal of `provider` at `cols` x `rows` (the size a new shell
/// starts at). Returns the view's end of the channels.
pub fn attach(
    core: Core,
    session_id: String,
    provider: String,
    cols: u16,
    rows: u16,
) -> (UnboundedSender<ToCore>, UnboundedReceiver<FromCore>) {
    start(core, session_id, provider, cols, rows, false)
}

/// [`attach`] again, after the connection dropped. A core that cannot be reached, or does not
/// answer, is a connection that is still down ([`FromCore::Disconnected`]), to be tried again;
/// only a core that read the request and refused it fails the attach, as it does for a session
/// it no longer has.
pub fn reattach(
    core: Core,
    session_id: String,
    provider: String,
    cols: u16,
    rows: u16,
) -> (UnboundedSender<ToCore>, UnboundedReceiver<FromCore>) {
    start(core, session_id, provider, cols, rows, true)
}

fn start(
    core: Core,
    session_id: String,
    provider: String,
    cols: u16,
    rows: u16,
    again: bool,
) -> (UnboundedSender<ToCore>, UnboundedReceiver<FromCore>) {
    let (to_core, commands) = unbounded();
    let (events, from_core) = unbounded();
    let spawned = std::thread::Builder::new()
        .name("perch-terminal".into())
        .spawn({
            let events = events.clone();
            move || {
                let runtime = match tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                {
                    Ok(runtime) => runtime,
                    Err(error) => {
                        let _ = events.unbounded_send(FromCore::Failed(error.to_string()));
                        return;
                    }
                };
                runtime.block_on(run(
                    core, session_id, provider, cols, rows, again, commands, events,
                ));
            }
        });
    if let Err(error) = spawned {
        let _ = events.unbounded_send(FromCore::Failed(error.to_string()));
    }
    (to_core, from_core)
}

#[allow(clippy::too_many_arguments)]
async fn run(
    core: Core,
    session_id: String,
    provider: String,
    cols: u16,
    rows: u16,
    again: bool,
    mut commands: UnboundedReceiver<ToCore>,
    events: UnboundedSender<FromCore>,
) {
    let attached = async {
        let mut connection = core.connect().await?;
        let terminal = connection
            .open_terminal_as(&session_id, &provider, cols, rows)
            .await?;
        anyhow::Ok((connection, terminal))
    }
    .await;
    let (mut connection, mut terminal) = match attached {
        Ok(attached) => attached,
        Err(error) => {
            let reason = format!("{error:#}");
            let said = if again && !crate::client::is_refusal(&error) {
                FromCore::Disconnected(reason)
            } else {
                FromCore::Failed(reason)
            };
            let _ = events.unbounded_send(said);
            return;
        }
    };
    let place = FromCore::Place {
        session_id: session_id.clone(),
        workspace_id: terminal.workspace_id.clone(),
    };
    if events.unbounded_send(place).is_err() {
        let _ = connection.release_terminal(&terminal).await;
        return;
    }
    let attached = FromCore::Attached {
        replay: terminal.replay.clone(),
        input: terminal.owns_input(),
        resize: terminal.owns_resize(),
        agent: Some(AgentInfo::of(&terminal)),
    };
    if events.unbounded_send(attached).is_err() {
        let _ = connection.release_terminal(&terminal).await;
        return;
    }
    // Whether the core lets a view that does not hold the keyboard type (`server.info`).
    let mut shared = false;
    // The session this connection asked the core to end, until the core answers.
    let mut ending = false;
    // Requests put on this connection, by request id, until the core answers.
    let mut asked: std::collections::HashMap<String, Reply> = Default::default();
    // Chats' exchanges on this connection, by request id, until the core answers.
    let mut exchanges: std::collections::HashMap<String, Reply> = Default::default();
    let dropped = loop {
        tokio::select! {
            message = connection.next() => match message {
                Ok(ServerMessage::TerminalData { terminal_id, data, .. }) if terminal_id == terminal.id => {
                    if events.unbounded_send(FromCore::Output(data)).is_err() {
                        break None;
                    }
                }
                Ok(ServerMessage::TerminalExit { terminal_id, code, .. }) if terminal_id == terminal.id => {
                    if events.unbounded_send(FromCore::Exited(code)).is_err() {
                        break None;
                    }
                }
                Ok(ServerMessage::ServerInfo { terminal_profile, capabilities, .. }) => {
                    shared = capabilities.iter().any(|c| c == SHARED_INPUT);
                    if events.unbounded_send(FromCore::Profile(terminal_profile)).is_err()
                        || events.unbounded_send(FromCore::Capabilities(capabilities)).is_err()
                    {
                        break None;
                    }
                }
                Ok(ServerMessage::SettingsCurrent { settings }) => {
                    if events.unbounded_send(FromCore::Settings(Box::new(settings))).is_err() {
                        break None;
                    }
                }
                Ok(ServerMessage::AgentLifecycleChanged { host_id, status }) if host_id == "local" => {
                    terminal.follow_owners(&status);
                    if events.unbounded_send(FromCore::Agent(AgentInfo::of(&terminal))).is_err() {
                        break None;
                    }
                }
                Ok(ServerMessage::AgentUiSnapshot { request_id, session_id: of, provider_id, snapshot }) if of == session_id => {
                    if let Some(reply) = request_id.as_ref().and_then(|id| exchanges.remove(id)) {
                        reply.answer(Ok(serde_json::json!({
                            "type": "agent.ui.snapshot", "requestId": request_id,
                            "sessionId": of, "providerId": provider_id,
                        })));
                    }
                    let snapshot = Box::new(serde_json::to_value(snapshot).unwrap_or_default());
                    if events.unbounded_send(FromCore::NativeUi { provider_id, snapshot }).is_err() {
                        break None;
                    }
                }
                Ok(message) if !exchanges.is_empty()
                    && crate::client::exchanged(&message).is_some_and(|(id, _)| exchanges.contains_key(&id)) =>
                {
                    if let Some((id, whole)) = crate::client::exchanged(&message) {
                        if let Some(reply) = exchanges.remove(&id) {
                            reply.answer(Ok(whole));
                        }
                    }
                }
                Ok(message) if crate::client::answer_of(&message)
                    .is_some_and(|(id, _)| asked.contains_key(id)) =>
                {
                    if let Some((id, outcome)) = crate::client::answer_of(&message) {
                        if let Some(reply) = asked.remove(id) {
                            reply.answer(outcome);
                        }
                    }
                }
                Ok(message) => match end_answer(&message, &session_id, ending) {
                    Some(EndAnswer::Ended) => {
                        let _ = events.unbounded_send(FromCore::Ended);
                        break None;
                    }
                    Some(EndAnswer::Refused(reason)) => {
                        ending = false;
                        if events.unbounded_send(FromCore::EndRefused(reason)).is_err() {
                            break None;
                        }
                    }
                    None => {}
                },
                Err(error) => break Some(format!("{error:#}")),
            },
            command = commands.next() => {
                let sent = match command {
                    // The view is gone: stop watching.
                    None => break None,
                    Some(ToCore::Input(bytes)) => {
                        // The core takes input as a JSON string, so the view sends only what is
                        // UTF-8 (it drops an X10 mouse report whose bytes are not).
                        connection
                            .terminal_input(&terminal, &String::from_utf8_lossy(&bytes), shared)
                            .await
                    }
                    Some(ToCore::Resize(cols, rows)) => {
                        connection.terminal_resize(&terminal, cols, rows).await
                    }
                    Some(taking @ (ToCore::TakeControl | ToCore::TakeSize | ToCore::GiveSize)) => {
                        let taken = match taking {
                            ToCore::TakeControl => connection.take_control(&mut terminal).await,
                            ToCore::TakeSize => connection.take_resize(&mut terminal).await,
                            _ => connection.release_resize(&mut terminal).await,
                        };
                        if taken.is_ok()
                            && events.unbounded_send(FromCore::Agent(AgentInfo::of(&terminal))).is_err()
                        {
                            break None;
                        }
                        taken
                    }
                    Some(ToCore::Kill { stop_sub_sessions }) => {
                        connection.terminal_kill(&terminal, stop_sub_sessions).await
                    }
                    Some(ToCore::Request { mut frame, reply }) => {
                        let id = connection.request_id();
                        frame["requestId"] = serde_json::Value::from(id.clone());
                        with_lease(&mut frame, terminal.input_generation());
                        asked.insert(id, reply);
                        connection.send(frame).await
                    }
                    Some(ToCore::Exchange { mut frame, reply }) => {
                        let id = connection.request_id();
                        frame["requestId"] = serde_json::Value::from(id.clone());
                        with_lease(&mut frame, terminal.input_generation());
                        exchanges.insert(id, reply);
                        connection.send(frame).await
                    }
                    Some(ToCore::End { stop_sub_sessions }) => {
                        ending = true;
                        connection.delete_session(&session_id, stop_sub_sessions).await
                    }
                    Some(job) => {
                        transfer(core.clone(), session_id.clone(), events.clone(), job);
                        Ok(())
                    }
                };
                if let Err(error) = sent {
                    break Some(format!("{error:#}"));
                }
            }
        }
    };
    match dropped {
        Some(reason) => {
            let _ = events.unbounded_send(FromCore::Disconnected(reason));
        }
        None => {
            let _ = connection.release_terminal(&terminal).await;
        }
    }
}

/// A request that names the input lease as `"generation": null` (a suggestion's answer, which the core takes
/// only from the connection holding it) gets this connection's generation; with none held it stays null and the
/// core refuses it.
fn with_lease(frame: &mut serde_json::Value, input: Option<u64>) {
    if let (Some(generation), true) = (input, frame.get("generation").is_some_and(|g| g.is_null()))
    {
        frame["generation"] = generation.into();
    }
}

/// What the core's answer to ending the session is.
#[derive(Debug, PartialEq, Eq)]
enum EndAnswer {
    /// The session is gone.
    Ended,
    /// The core would not end it, and why.
    Refused(String),
}

/// The error codes with which the core refuses `session.delete` (`handle_session_delete`): another
/// view controls the session, or it could not be ended. The refusal carries no request id.
const END_REFUSALS: [&str; 2] = ["agent_control_required", "session_delete_failed"];

/// Whether `message` settles the end of `session_id`. The session being deleted is the answer
/// whenever it arrives and whoever asked: a late one still ends the tab. An error is a refusal
/// only while this connection has asked and only with a code the core refuses with; any other
/// error is not about the request, so the wait goes on.
fn end_answer(message: &ServerMessage, session_id: &str, ending: bool) -> Option<EndAnswer> {
    match message {
        ServerMessage::SessionDeleted { session_id: gone } if gone == session_id => {
            Some(EndAnswer::Ended)
        }
        ServerMessage::Error {
            message,
            code: Some(code),
            ..
        } if ending && END_REFUSALS.contains(&code.as_str()) => {
            Some(EndAnswer::Refused(message.clone()))
        }
        _ => None,
    }
}

/// Carry out an upload or an image staging beside the attached connection and say how it went.
fn transfer(core: Core, session_id: String, events: UnboundedSender<FromCore>, job: ToCore) {
    tokio::spawn(async move {
        let (mut paths, mut errors) = (Vec::new(), Vec::new());
        match job {
            ToCore::Upload { host_id, files } => {
                for file in files {
                    match core.upload(&session_id, host_id.as_deref(), &file).await {
                        Ok(path) => paths.push(path),
                        Err(error) => {
                            let name = file
                                .file_name()
                                .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
                            errors.push(format!("{name}: {error:#}"));
                        }
                    }
                }
            }
            ToCore::StageImage { extension, bytes } => {
                match core.stage_clipboard_image(extension, &bytes).await {
                    Ok(path) => paths.push(path),
                    Err(error) => errors.push(format!("clipboard image: {error:#}")),
                }
            }
            _ => return,
        }
        let _ = events.unbounded_send(FromCore::Uploaded { paths, errors });
    });
}

/// A piece of output: text for the terminal, or the PTY's new size.
#[derive(Debug, PartialEq, Eq)]
pub enum Piece<'a> {
    Text(&'a str),
    /// `ESC [ 8 ; rows ; cols t`, which the core puts in the stream, in order with the output,
    /// each time the shell's terminal is resized, and at the start of a replay. It tells the
    /// terminal to take that size; it is not for the emulator.
    Size {
        cols: u16,
        rows: u16,
    },
}

/// Split output around the core's size markers.
pub fn split_size_markers(data: &str) -> Vec<Piece<'_>> {
    const PREFIX: &str = "\x1b[8;";
    let mut pieces = Vec::new();
    let mut rest = data;
    let mut text_from = 0;
    let mut at = 0;
    while let Some(found) = rest[at..].find(PREFIX) {
        let start = at + found;
        match parse_marker(&rest[start..]) {
            Some((cols, rows, len)) => {
                if start > text_from {
                    pieces.push(Piece::Text(&rest[text_from..start]));
                }
                pieces.push(Piece::Size { cols, rows });
                at = start + len;
                text_from = at;
            }
            None => at = start + 1,
        }
    }
    rest = &rest[text_from..];
    if !rest.is_empty() {
        pieces.push(Piece::Text(rest));
    }
    pieces
}

/// `(cols, rows, length)` of a marker at the start of `text`.
fn parse_marker(text: &str) -> Option<(u16, u16, usize)> {
    let body = text.strip_prefix("\x1b[8;")?;
    let (rows, after_rows) = number(body)?;
    let after_rows = after_rows.strip_prefix(';')?;
    let (cols, after_cols) = number(after_rows)?;
    let after_cols = after_cols.strip_prefix('t')?;
    Some((cols, rows, text.len() - after_cols.len()))
}

fn number(text: &str) -> Option<(u16, &str)> {
    let end = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    Some((text[..end].parse().ok()?, &text[end..]))
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_request_naming_the_lease_gets_this_connections_generation() {
        let mut frame =
            serde_json::json!({"type": "suggestion.act", "generation": null, "cardId": "c"});
        with_lease(&mut frame, Some(7));
        assert_eq!(frame["generation"], 7);
        let mut other = serde_json::json!({"type": "context.send", "operationId": "o"});
        with_lease(&mut other, Some(7));
        assert!(
            other.get("generation").is_none(),
            "a request that names none is left alone"
        );
        let mut none = serde_json::json!({"generation": null});
        with_lease(&mut none, None);
        assert!(
            none["generation"].is_null(),
            "no lease held: the core refuses it"
        );
    }

    use super::*;

    fn error(code: Option<&str>) -> ServerMessage {
        ServerMessage::Error {
            message: "no".into(),
            request_id: None,
            code: code.map(str::to_string),
            retryable: false,
        }
    }

    #[test]
    fn the_session_being_deleted_ends_it_whenever_that_arrives() {
        let gone = |id: &str| ServerMessage::SessionDeleted {
            session_id: id.into(),
        };
        for ending in [true, false] {
            assert_eq!(
                end_answer(&gone("s1"), "s1", ending),
                Some(EndAnswer::Ended)
            );
            assert_eq!(end_answer(&gone("other"), "s1", ending), None);
        }
    }

    #[test]
    fn only_a_refusal_the_core_gives_to_a_delete_stops_the_wait() {
        let refused = |code| end_answer(&error(code), "s1", true);
        assert_eq!(
            refused(Some("agent_control_required")),
            Some(EndAnswer::Refused("no".into()))
        );
        assert_eq!(
            refused(Some("session_delete_failed")),
            Some(EndAnswer::Refused("no".into()))
        );
        // An error about something else leaves the request unanswered.
        assert_eq!(refused(Some("invalid_message")), None);
        assert_eq!(refused(None), None);
        // And nothing was asked, so no error is a refusal.
        assert_eq!(
            end_answer(&error(Some("agent_control_required")), "s1", false),
            None
        );
    }

    #[test]
    fn size_markers_are_cut_out_wherever_they_sit() {
        assert_eq!(split_size_markers("plain"), vec![Piece::Text("plain")]);
        assert_eq!(split_size_markers(""), Vec::<Piece>::new());
        assert_eq!(
            split_size_markers("\x1b[8;30;100t"),
            vec![Piece::Size {
                cols: 100,
                rows: 30
            }]
        );
        assert_eq!(
            split_size_markers("\x1b[8;24;80tfirst\x1b[8;30;100tsecond\x1b[1mthird"),
            vec![
                Piece::Size { cols: 80, rows: 24 },
                Piece::Text("first"),
                Piece::Size {
                    cols: 100,
                    rows: 30
                },
                Piece::Text("second\x1b[1mthird"),
            ]
        );
    }

    #[test]
    fn things_that_only_look_like_a_marker_stay_text() {
        for text in [
            "\x1b[8;30;100",
            "\x1b[8;30t",
            "\x1b[8;;100t",
            "\x1b[8;99999;100t",
            "\x1b[8;a;b t",
            "x\x1b[8",
        ] {
            assert_eq!(
                split_size_markers(text),
                vec![Piece::Text(text)],
                "{text:?}"
            );
        }
        // A broken one doesn't hide the real one after it.
        assert_eq!(
            split_size_markers("\x1b[8;3\x1b[8;5;6tz"),
            vec![
                Piece::Text("\x1b[8;3"),
                Piece::Size { cols: 6, rows: 5 },
                Piece::Text("z"),
            ]
        );
    }
}
