//! The person's side of agent consent (`crate::agent_consent`, capability `agent.consent.v1`): which connections
//! show cards and bars, their answers and Stop, the cards' expiry, and the end of a run's grants when its token ends
//! (exit or relaunch, `agent_identity.rs`). A verb that needs the person waits here ([`ensure`]) for at most
//! `CARD_TTL`, and never when no viewer can show the card (`no_window_to_ask`).
//!
//! Who may answer (DECISIONS 2026-12-01): only this exact build of the signed Perch app, over the consent socket
//! ([`listen`]: `consent.sock` in the core's private directory beside `core.json`). As the core accepts a connection
//! there it checks the code of the process that connected (`crate::peer_signature`), and closes it unless it passes; a
//! token is not enough. The WebSocket carries no consent message at all: watch, answer and Stop sent on it are ignored
//! and it is sent no card, so neither the web UI, the Tauri app, a remote core nor a relay connection answers (the
//! phone's path waits for its own phase). ponytail: a window is a viewer only once it has connected to the socket,
//! just after its WebSocket opens; a verb that needs a card in that moment is refused `no_window_to_ask`, and the
//! agent asks again.

use super::*;
use crate::agent_consent::{self as rules, Decision, Outcome, Question, Who};
use crate::agent_identity::AgentIdentity;
use crate::browser_agent::Refusal;
use std::sync::atomic::{AtomicUsize, Ordering};

/// The grants and cards, how many consent socket connections show them, and the requirement their process must meet.
#[derive(Default)]
pub(super) struct Consent {
    pub(super) table: rules::Consents,
    viewers: AtomicUsize,
    /// The requirement read from the bundle, with the stamp of the signature it was read from.
    requirement: Mutex<Option<(String, Stamp)>>,
    /// When the core last logged a refused connection (milliseconds since the epoch), so a loop of them is one line.
    refused_logged: std::sync::atomic::AtomicU64,
}

/// What identifies a bundle's signature on disk (`crate::peer_signature::bundle_stamp`).
type Stamp = (u64, i64, i64);

/// The requirement for the signature stamped `stamp`: `kept` while it was read from that same signature, read again
/// (`read`) otherwise. A new build counts only when signed as the one before was (the same designated requirement,
/// another cdhash), as an update is; otherwise the one before stays the only one. One read without a stamp is used
/// once and not kept.
fn refreshed(
    kept: &mut Option<(String, Stamp)>,
    stamp: Option<Stamp>,
    read: impl FnOnce() -> Option<String>,
) -> Option<String> {
    if let (Some((requirement, at)), Some(stamp)) = (kept.as_ref(), stamp) {
        if *at == stamp {
            return Some(requirement.clone());
        }
    }
    let mut requirement = read()?;
    if let Some((before, _)) = kept.as_ref() {
        if crate::peer_signature::designated(before)
            != crate::peer_signature::designated(&requirement)
        {
            requirement = before.clone();
        }
    }
    *kept = stamp.map(|stamp| (requirement.clone(), stamp));
    Some(requirement)
}

impl Consent {
    /// The designated requirement of the app bundle this core runs from (`crate::peer_signature`), kept once read: at
    /// The requirement a consent viewer's process must meet (`crate::peer_signature`), read from the app bundle this core
    /// runs from: kept while the bundle's signature on disk is the one it was read from, read again once it changed (an
    /// update installed while the core runs), so the new app's window is let in and the old one's is not.
    pub(super) fn requirement(&self) -> Option<String> {
        let exe = std::env::current_exe().ok()?;
        let stamp = crate::peer_signature::bundle_stamp(&exe);
        refreshed(&mut self.requirement.lock().unwrap(), stamp, || {
            crate::peer_signature::bundle_requirement(&exe)
        })
    }

    /// Whether any viewer can show a card now.
    pub(super) fn can_ask(&self) -> bool {
        self.viewers.load(Ordering::SeqCst) > 0
    }

    #[cfg(test)]
    pub(super) fn add_viewer(&self) {
        self.viewers.fetch_add(1, Ordering::SeqCst);
    }
}

fn tell(events: &tokio::sync::broadcast::Sender<Arc<ServerMessage>>, messages: Vec<ServerMessage>) {
    for message in messages {
        let _ = events.send(Arc::new(message));
    }
}

/// Serve the consent socket in `dir` (the daemon directory beside `core.json`, kept 0700) for the core's life. A path
/// too long for a socket, or something other than a socket already there, leaves consent off: no window can show a
/// card, and verbs that need one are refused `no_window_to_ask`.
pub(super) fn listen(app: AppState, dir: &std::path::Path) -> Option<SocketFile> {
    let path = dir.join(rules::SOCKET);
    let listener = match bind(&path) {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!(
                "perch-core: no consent socket at {} ({error}), so no window can answer an agent's consent card",
                path.display()
            );
            return None;
        }
    };
    let file = SocketFile::of(path);
    tokio::spawn(async move {
        loop {
            match listener.accept().await {
                Ok((stream, _)) => {
                    tokio::spawn(viewer(app.clone(), stream));
                }
                Err(error) => {
                    tracing::warn!(%error, "the consent socket could not accept a connection");
                    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                }
            }
        }
    });
    Some(file)
}

/// The consent socket's file, removed when the core stops unless a newer core has replaced it (as `core.json`).
pub(super) struct SocketFile(std::path::PathBuf, Option<u64>);

impl SocketFile {
    fn of(path: std::path::PathBuf) -> Self {
        use std::os::unix::fs::MetadataExt;
        let inode = std::fs::symlink_metadata(&path).ok().map(|meta| meta.ino());
        Self(path, inode)
    }
}

impl Drop for SocketFile {
    fn drop(&mut self) {
        use std::os::unix::fs::MetadataExt;
        let ours = std::fs::symlink_metadata(&self.0)
            .ok()
            .map(|meta| meta.ino());
        if ours.is_some() && ours == self.1 {
            let _ = std::fs::remove_file(&self.0);
        }
    }
}

/// The longest path a Unix socket takes on macOS, in bytes.
const SOCKET_PATH_MAX: usize = 103;

fn bind(path: &std::path::Path) -> std::io::Result<tokio::net::UnixListener> {
    use std::os::unix::fs::{FileTypeExt, PermissionsExt};
    if path.as_os_str().len() > SOCKET_PATH_MAX {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            format!(
                "a socket path holds at most {SOCKET_PATH_MAX} bytes: choose a shorter PERCHD_DIR"
            ),
        ));
    }
    let dir = path.parent().unwrap_or(std::path::Path::new("."));
    std::fs::create_dir_all(dir)?;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    // An older core's socket goes, as a newer core replaces `core.json`, unless a core still listens there; anything else
    // at that path stays.
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_socket() => {
            if std::os::unix::net::UnixStream::connect(path).is_ok() {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::AddrInUse,
                    "another core listens there",
                ));
            }
            std::fs::remove_file(path)?
        }
        Ok(_) => {
            return Err(std::io::Error::new(
                std::io::ErrorKind::AlreadyExists,
                "something that is not a socket is there",
            ))
        }
        Err(_) => {}
    }
    let listener = tokio::net::UnixListener::bind(path)?;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    Ok(listener)
}

/// One connection to the consent socket. It is closed at once unless the process that connected is this build of the
/// signed Perch app (`crate::peer_signature`). Otherwise it is a viewer once it watches: it is told every card and
/// grant, and its answers and Stop are carried out in the order it sent them. One JSON message per line each way, as
/// the WebSocket's frames.
async fn viewer(app: AppState, stream: tokio::net::UnixStream) {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt};
    use tokio::sync::broadcast::error::RecvError;
    let token = crate::peer_signature::peer_token(&stream);
    let consent = app.consent.clone();
    let signed = tokio::task::spawn_blocking(move || {
        token.is_some_and(|token| {
            consent
                .requirement()
                .is_some_and(|requirement| crate::peer_signature::signed(&token, &requirement))
        })
    })
    .await
    .unwrap_or(false);
    if !signed {
        // Once a minute at most: a process that connects in a loop makes one line, not a flood.
        let now = now_millis();
        let last = app.consent.refused_logged.load(Ordering::SeqCst);
        if now.saturating_sub(last) >= 60_000
            && app
                .consent
                .refused_logged
                .compare_exchange(last, now, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
        {
            eprintln!(
                "perch-core: a process that is not this build of the signed Perch app connected to the consent \
                 socket; it is shown no card and was closed"
            );
        }
        return;
    }
    let (read, mut write) = stream.into_split();
    let mut lines = tokio::io::BufReader::new(read).lines();
    let mut events = app.hub.hub_events_tx.subscribe();
    let mut watching = false;
    'connection: loop {
        let out: Vec<ServerMessage> = tokio::select! {
            line = lines.next_line() => {
                let Ok(Some(line)) = line else { break };
                match serde_json::from_str::<ClientMessage>(&line) {
                    Ok(ClientMessage::AgentConsentWatch {}) => {
                        if !watching {
                            watching = true;
                            app.consent.viewers.fetch_add(1, Ordering::SeqCst);
                        }
                        app.consent.table.current()
                    }
                    Ok(ClientMessage::AgentConsentAnswer { request_id, answer }) if watching => {
                        answer_card(&app, &request_id, &answer);
                        Vec::new()
                    }
                    Ok(ClientMessage::AgentConsentRevoke { session_id }) if watching => {
                        revoke(&app, session_id.as_deref());
                        Vec::new()
                    }
                    _ => Vec::new(),
                }
            }
            event = events.recv() => match event {
                Ok(message) if watching && is_consent(&message) => vec![(*message).clone()],
                // Behind: everything as it stands now.
                Err(RecvError::Lagged(_)) if watching => app.consent.table.current(),
                Err(RecvError::Closed) => break,
                _ => Vec::new(),
            },
        };
        for message in out {
            let Ok(mut line) = serde_json::to_string(&message) else {
                continue;
            };
            line.push('\n');
            if write.write_all(line.as_bytes()).await.is_err() {
                break 'connection;
            }
        }
    }
    if watching {
        app.consent.viewers.fetch_sub(1, Ordering::SeqCst);
    }
}

/// The person answered a card on a viewer.
fn answer_card(app: &AppState, request_id: &str, answer: &str) {
    let allow = match answer {
        "allow" => true,
        "not_now" => false,
        _ => return,
    };
    let waiting = app.consent.table.waiting_sessions();
    let told = app.consent.table.answer(request_id, allow, now_millis());
    tell(&app.hub.hub_events_tx, told);
    sessions_changed(app, &waiting);
}

/// Stop on a viewer's agent bar.
fn revoke(app: &AppState, session_id: Option<&str>) {
    let waiting = app.consent.table.waiting_sessions();
    let told = app.consent.table.stop(session_id);
    // Behind every command already sent: a window holds the session's commands from its Stop until it hears this.
    app.browser_agent.stopped(session_id);
    tell(&app.hub.hub_events_tx, told);
    sessions_changed(app, &waiting);
}

/// `agent.consent.*` goes only over the consent socket, never on a WebSocket.
pub(super) fn is_consent(msg: &ServerMessage) -> bool {
    matches!(
        msg,
        ServerMessage::AgentConsentRequest { .. }
            | ServerMessage::AgentConsentClosed { .. }
            | ServerMessage::AgentConsentGrants { .. }
    )
}

/// A session's agent started or stopped waiting on a card: its sidebar status shows it (By status).
fn sessions_changed(app: &AppState, before: &HashSet<String>) {
    let after = app.consent.table.waiting_sessions();
    for session in before.symmetric_difference(&after) {
        notify_session_updated(app, session);
    }
}

/// Whether the person lets `identity`'s run do `question`: at once from its grants, or after a card. `changed` hears
/// of each session whose waiting changed.
pub(super) async fn ensure(
    consent: &Consent,
    events: &tokio::sync::broadcast::Sender<Arc<ServerMessage>>,
    identity: &AgentIdentity,
    workspace: &str,
    question: Question<'_>,
    changed: &(dyn Fn(&str) + Sync),
) -> Result<(), Refusal> {
    let grants = consent.table.grants(&identity.incarnation);
    let who = Who {
        agent: agent_name(&identity.provider_id),
        workspace,
    };
    let card = match rules::decide(question, &grants, who) {
        Decision::Allow => return Ok(()),
        Decision::Refuse(refusal) => return Err(refusal),
        Decision::Ask(card) => card,
    };
    if !consent.can_ask() {
        return Err(Refusal::new(
            "no_window_to_ask",
            "this needs the person's consent, and no Perch window is open to ask them: nothing was done",
        ));
    }
    let asked = consent
        .table
        .ask(identity, question.class, card, now_millis());
    if let Some(card) = asked.card {
        let _ = events.send(Arc::new(card));
        changed(&identity.session_id);
    }
    // However this ends, a card nobody waits on closes.
    struct Abandon<'a>(
        &'a Consent,
        &'a tokio::sync::broadcast::Sender<Arc<ServerMessage>>,
        String,
        &'a (dyn Fn(&str) + Sync),
        String,
    );
    impl Drop for Abandon<'_> {
        fn drop(&mut self) {
            let told = self.0.table.abandon(&self.2);
            if !told.is_empty() {
                tell(self.1, told);
                (self.3)(&self.4);
            }
        }
    }
    let _abandon = Abandon(
        consent,
        events,
        asked.request_id.clone(),
        changed,
        identity.session_id.clone(),
    );
    let outcome = match tokio::time::timeout(rules::CARD_TTL, asked.answer).await {
        Ok(Ok(outcome)) => outcome,
        Ok(Err(_)) => Outcome::NotAnswered,
        Err(_) => {
            tell(events, consent.table.expire(&asked.request_id));
            changed(&identity.session_id);
            Outcome::NotAnswered
        }
    };
    match outcome {
        Outcome::Allowed => Ok(()),
        other => Err(other.refusal()),
    }
}

/// The agent as a card names it.
pub(super) fn agent_name(provider: &str) -> &str {
    match provider {
        "claude" => "Claude",
        "codex" => "Codex",
        "pi" => "Pi",
        "omp" => "OMP",
        "opencode" => "OpenCode",
        "" => "An agent",
        other => other,
    }
}

/// Ends the grants and cards of runs whose token ended (exit, relaunch, deletion), within a couple of seconds.
/// ponytail: a 2 s poll of the identity table while anything is granted or waiting; an event from
/// `agent_identity`'s revocation would make it instant.
pub(super) fn spawn_sweep(app: AppState) {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(std::time::Duration::from_secs(2));
        loop {
            tick.tick().await;
            if app.consent.table.is_empty() {
                continue;
            }
            let Ok(live) = app.db.active_agent_identities() else {
                continue;
            };
            let live: HashSet<String> = live
                .into_iter()
                .map(|identity| identity.incarnation)
                .collect();
            let waiting = app.consent.table.waiting_sessions();
            let told = app.consent.table.retain_runs(&live);
            if !told.is_empty() {
                tell(&app.hub.hub_events_tx, told);
                sessions_changed(&app, &waiting);
            }
        }
    });
}

#[cfg(test)]
mod requirement_tests {
    use super::refreshed;

    #[test]
    fn the_requirement_is_read_again_only_once_the_bundles_signature_changed() {
        let reads = std::cell::Cell::new(0);
        let read = |what: &str| {
            reads.set(reads.get() + 1);
            Some(what.to_string())
        };
        let pinned = |cdhash: &str| format!("(identifier \"a\") and cdhash H\"{cdhash}\"");
        let mut kept = None;
        let old = pinned("01");
        assert_eq!(
            refreshed(&mut kept, Some((1, 1, 0)), || read(&old)),
            Some(old.clone())
        );
        assert_eq!(
            refreshed(&mut kept, Some((1, 1, 0)), || read("other")),
            Some(old.clone())
        );
        assert_eq!(reads.get(), 1, "the same signature is not read again");
        // An update replaced the bundle while the core ran: its window is let in, the old one's no longer.
        let new = pinned("02");
        assert_eq!(
            refreshed(&mut kept, Some((2, 5, 0)), || read(&new)),
            Some(new.clone())
        );
        // A read that failed keeps nothing and is tried again next time.
        assert_eq!(refreshed(&mut kept, Some((3, 6, 0)), || None), None);
        let newer = pinned("03");
        assert_eq!(
            refreshed(&mut kept, Some((3, 6, 0)), || read(&newer)),
            Some(newer.clone())
        );
        // A bundle signed otherwise (ad hoc, or by another identity) is not taken for an update.
        let other = "(cdhash H\"04\") and cdhash H\"04\"".to_string();
        assert_eq!(
            refreshed(&mut kept, Some((4, 7, 0)), || read(&other)),
            Some(newer.clone())
        );
        assert_eq!(
            refreshed(&mut kept, Some((4, 7, 0)), || read(&other)),
            Some(newer.clone())
        );
        assert_eq!(reads.get(), 4, "nor read again while it stays");
        // Without a stamp nothing is kept.
        let mut unstamped = None;
        assert_eq!(
            refreshed(&mut unstamped, None, || read("x")).as_deref(),
            Some("x")
        );
        assert!(unstamped.is_none());
    }
}
