//! Relay for runtimes a remote core owns (capability `runtime.relay.v1`): persistent
//! shells, provider terminals, their leases and Run. The remote core and its
//! perchd decide what runs; this hub only routes, bounds and correlates, and
//! keeps nothing durable.
//!
//! - A request names its host by `hostId` (which must match the session's
//!   route) or by a qualified terminal/workspace id; it never falls through to a
//!   local handler, and `hostId` is stripped before forwarding.
//! - Request ids are rewritten per request (except `workspace.run`, whose UUID is
//!   the remote's one-shot admission key); replies go only to the requester.
//! - Every browser behind this hub is one client to the remote, so views and
//!   control leases are kept here per browser connection: shell frames name
//!   their view, agent frames go once to each connection viewing the terminal,
//!   and input or resize from a connection the remote's lease was not granted
//!   for is refused here.
//! - Mutations are sent once. Input is never queued: a bounded per-host budget,
//!   and nothing is held across a disconnect. A disconnect fails in-flight
//!   requests as `remote_outcome_unknown`; the browser settles a lost close or
//!   stop by reading the terminal's state. Input is never overtaken by a frame
//!   queued after it.
//! - A request whose browser left, or whose reply timed out, is kept for a while:
//!   a view or lease its late reply grants is released at the remote, never kept.

use super::workspace::{qualify, split};
use super::*;
use crate::protocol::ClientMessage as C;
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

/// Input bytes a host may have queued toward its socket. Over it, input is
/// refused rather than held.
pub(super) const INPUT_BUDGET: usize = 256 * 1024;
const MAX_PENDING: usize = 128;
const REPLY_TIMEOUT: Duration = Duration::from_secs(30);
/// Run questions one browser may have waiting at a remote; past it a new one is refused, never
/// one dropped that a person may still answer.
const RUN_MAX_WAITING: usize = 16;
/// What lets a remote drop a Run question a person cancelled (`workspace.run.cancel`).
const RUN_CANCEL: &str = "workspace.run.cancel.v2";
/// How long an abandoned request waits for a late reply to release.
const ABANDONED_FOR: Duration = Duration::from_secs(300);

/// One input frame and the budget it holds until the socket has written it.
pub(super) type InputFrame = (String, OwnedSemaphorePermit);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Open,
    List,
    Close,
    Kill,
    AgentOpen,
    Control,
    Run,
    RunAsk,
}

struct Pending {
    /// This request, of all sent under the same id: a timer expires only the one it was armed for.
    seq: u64,
    host: String,
    kind: Kind,
    conn: String,
    tx: Outbox,
    request_id: String,
    view: Option<String>,
}

struct View {
    conn: String,
    tx: Outbox,
    /// The browser's view id.
    view_id: String,
    /// The id the remote knows this view by.
    remote_view: String,
    /// `(sessionId, agentId)` for a provider terminal; none for a shell.
    agent: Option<(String, String)>,
}

#[derive(Clone)]
struct Lease {
    conn: String,
    /// Where to tell that connection it lost the lease to another one.
    tx: Outbox,
    generation: u64,
}

type LeaseKey = (String, String, String, String);
/// The channel a host's socket drains input from, and its byte budget.
type InputSink = (UnboundedSender<InputFrame>, Arc<Semaphore>);

#[derive(Default)]
pub(super) struct RuntimeRelay {
    pending: Mutex<HashMap<String, Pending>>,
    /// (host, remote terminal id) → the browser views opened through this hub.
    views: Mutex<HashMap<(String, String), Vec<View>>>,
    /// (host, session, agent, channel) → the browser connection granted it.
    leases: Mutex<HashMap<LeaseKey, Lease>>,
    inputs: Mutex<HashMap<String, InputSink>>,
    /// Request id → a request nobody waits for any more (its browser left or it
    /// timed out), and since when.
    /// ponytail: pruned by age on insert, so a remote that never answers keeps
    /// at most what MAX_PENDING admits in ABANDONED_FOR.
    abandoned: Mutex<HashMap<String, (Instant, Pending)>>,
    /// (host, Run request id) → the browser connection whose question the remote holds it for:
    /// the remote sees one client, so only this hub can keep another browser from confirming it.
    /// At most RUN_MAX_WAITING per browser; a cancel or the browser leaving drops its own.
    run_asks: Mutex<std::collections::VecDeque<((String, String), String)>>,
}

fn error(request_id: Option<String>, code: &str, message: impl Into<String>) -> ServerMessage {
    ServerMessage::Error {
        message: message.into(),
        request_id,
        code: Some(code.to_string()),
        retryable: false,
    }
}

/// The id the remote knows a browser view by: unique per browser connection,
/// within the remote's view-id rules (at most 128 bytes, no `:`).
fn remote_view(conn: &str, view_id: &str) -> Option<String> {
    use sha2::{Digest, Sha256};
    if view_id.is_empty()
        || view_id.len() > 100
        || view_id.contains(':')
        || view_id.chars().any(char::is_control)
    {
        return None;
    }
    let digest = Sha256::digest(conn.as_bytes());
    let tag: String = digest[..4]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Some(format!("r{tag}-{view_id}"))
}

fn channel_name(channel: &crate::agent_fleet::ControlChannel) -> String {
    format!("{channel:?}").to_lowercase()
}

/// A browser's `hostId` on a session-scoped request: none (or "local") means the
/// request is not relayed; any other host must be the session's route.
fn explicit_host(
    hub: &HubManager,
    host_id: Option<&str>,
    session_id: &str,
) -> Result<Option<String>, &'static str> {
    let Some(host) = host_id.filter(|host| !host.is_empty() && *host != "local") else {
        return Ok(None);
    };
    match hub.route_for_session(session_id) {
        Some(route) if route == host => Ok(Some(route)),
        _ => Err("This session is not known on that host yet; nothing was run here"),
    }
}

impl HubManager {
    fn host_relays(&self, host: &str, capability: &str) -> bool {
        matches!(self.host_states.lock().unwrap().get(host),
            Some(HostState::Connected(info)) if info.capabilities.iter().any(|cap| cap == capability))
    }

    /// Called from the connection task once a remote socket is up: the
    /// channel its sink drains input frames from, budget released per write.
    pub(super) fn connect_runtime_input(
        &self,
        host: &str,
    ) -> tokio::sync::mpsc::UnboundedReceiver<InputFrame> {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        self.runtime_relay.inputs.lock().unwrap().insert(
            host.to_string(),
            (tx, Arc::new(Semaphore::new(INPUT_BUDGET))),
        );
        rx
    }

    /// Called before local dispatch. true means handled, including refusal.
    pub fn route_runtime_request(
        self: &Arc<Self>,
        conn: &str,
        tx: &Outbox,
        request: &crate::protocol::ClientMessage,
        raw: &str,
    ) -> bool {
        let refuse = |request_id: Option<&String>, code: &str, message: &str| {
            let _ = tx.send(error(request_id.cloned(), code, message));
            true
        };
        let session_host = |host_id: &Option<String>, session_id: &str| {
            explicit_host(self, host_id.as_deref(), session_id)
        };
        match request {
            C::TerminalOpen {
                request_id,
                session_id,
                host_id,
                view_id,
                ..
            } => match session_host(host_id, session_id) {
                Ok(Some(host)) => {
                    self.send_request(conn, tx, raw, host, Kind::Open, request_id, Some(view_id))
                }
                Ok(None) => false,
                Err(message) => refuse(Some(request_id), "invalid_remote_identity", message),
            },
            C::TerminalList {
                request_id,
                session_id,
                host_id,
            } => match session_host(host_id, session_id) {
                Ok(Some(host)) => {
                    self.send_request(conn, tx, raw, host, Kind::List, request_id, None)
                }
                Ok(None) => false,
                Err(message) => refuse(Some(request_id), "invalid_remote_identity", message),
            },
            C::AgentTerminalOpen {
                request_id,
                session_id,
                host_id,
                view_id,
                ..
            } => match session_host(host_id, session_id) {
                Ok(Some(host)) => self.send_request(
                    conn,
                    tx,
                    raw,
                    host,
                    Kind::AgentOpen,
                    request_id,
                    Some(view_id),
                ),
                Ok(None) => false,
                Err(message) => refuse(Some(request_id), "invalid_remote_identity", message),
            },
            C::TerminalClose {
                request_id,
                session_id,
                terminal_id,
                host_id,
                ..
            } => {
                let qualified = match split(terminal_id) {
                    Ok(qualified) => qualified,
                    Err(message) => {
                        return refuse(Some(request_id), "invalid_remote_identity", message)
                    }
                };
                let host = match (session_host(host_id, session_id), qualified) {
                    (Ok(None), None) => return false,
                    (Ok(Some(host)), Some((owner, _))) if host == owner => host,
                    (Ok(None), Some((owner, _)))
                        if self.route_for_session(session_id).as_deref() == Some(&owner) =>
                    {
                        owner
                    }
                    (Err(message), _) => {
                        return refuse(Some(request_id), "invalid_remote_identity", message)
                    }
                    _ => {
                        return refuse(
                            Some(request_id),
                            "invalid_remote_identity",
                            "The terminal and its session belong to different hosts",
                        )
                    }
                };
                self.send_request(conn, tx, raw, host, Kind::Close, request_id, None)
            }
            C::TerminalKill {
                terminal_id,
                request_id,
                ..
            } => {
                let (host, local) = match split(terminal_id) {
                    Ok(Some(target)) => target,
                    Ok(None) => return false,
                    Err(message) => {
                        return refuse(request_id.as_ref(), "invalid_remote_identity", message)
                    }
                };
                let Some(request_id) = request_id else {
                    return refuse(
                        None,
                        "invalid_request",
                        "A stop on a remote host needs a requestId, so its outcome can be confirmed",
                    );
                };
                if !self.holds_view(&host, &local, conn)
                    || !self.holds_control(&host, &local, conn, "input", None)
                {
                    return refuse(
                        Some(request_id),
                        "agent_control_required",
                        "Open this agent and take control of it before stopping it",
                    );
                }
                self.send_request(conn, tx, raw, host, Kind::Kill, request_id, None)
            }
            C::AgentControlAcquire {
                request_id,
                session_id,
                agent_id,
                channel,
                if_unowned,
                ..
            } => {
                let Some(host) = self
                    .route_for_session(session_id)
                    .filter(|host| self.host_relays(host, "runtime.relay.v1"))
                else {
                    return false;
                };
                let key = (
                    host.clone(),
                    session_id.clone(),
                    agent_id.clone(),
                    channel_name(channel),
                );
                let held = self.runtime_relay.leases.lock().unwrap().get(&key).cloned();
                if *if_unowned && held.is_some_and(|lease| lease.conn != conn) {
                    return refuse(
                        Some(request_id),
                        "agent_control_held",
                        "Another view controls this agent",
                    );
                }
                self.send_request(conn, tx, raw, host, Kind::Control, request_id, None)
            }
            C::AgentControlRelease {
                request_id,
                session_id,
                agent_id,
                channel,
                generation,
                ..
            } => {
                let Some(host) = self
                    .route_for_session(session_id)
                    .filter(|host| self.host_relays(host, "runtime.relay.v1"))
                else {
                    return false;
                };
                let key = (
                    host.clone(),
                    session_id.clone(),
                    agent_id.clone(),
                    channel_name(channel),
                );
                let held = self.runtime_relay.leases.lock().unwrap().get(&key).cloned();
                if !held.is_some_and(|lease| lease.conn == conn && lease.generation == *generation)
                {
                    return refuse(
                        Some(request_id),
                        "agent_control_required",
                        "This view does not hold that control",
                    );
                }
                self.send_request(conn, tx, raw, host, Kind::Control, request_id, None)
            }
            C::WorkspaceRunAsk {
                request_id,
                workspace_id,
                host_id,
                ..
            } => {
                let host = match workspace_id.as_deref().map(split) {
                    Some(Ok(Some((host, _)))) => host,
                    Some(Err(message)) => {
                        return refuse(Some(request_id), "invalid_remote_identity", message)
                    }
                    _ => match host_id
                        .as_deref()
                        .filter(|h| !h.is_empty() && *h != "local")
                    {
                        Some(host) => host.to_string(),
                        None => return false,
                    },
                };
                let waiting = self
                    .runtime_relay
                    .run_asks
                    .lock()
                    .unwrap()
                    .iter()
                    .filter(|(_, asker)| asker == conn)
                    .count();
                if waiting >= RUN_MAX_WAITING {
                    return refuse(
                        Some(request_id),
                        "workspace_run_failed",
                        "Too many Run questions are waiting here; answer or cancel one first. Nothing was asked or run",
                    );
                }
                self.send_request(conn, tx, raw, host, Kind::RunAsk, request_id, None)
            }
            C::WorkspaceRunCancel { request_id } => {
                // Under `pending`'s lock, which every move of a Run question takes: the remote's
                // answer, the hub's timer and the browser leaving find it on its way or held, never
                // between, so it is dropped exactly once whatever comes first.
                let host = {
                    let mut requests = self.runtime_relay.pending.lock().unwrap();
                    let held = {
                        let mut asks = self.runtime_relay.run_asks.lock().unwrap();
                        let at = asks
                            .iter()
                            .position(|((_, id), asker)| id == request_id && asker == conn);
                        at.and_then(|at| asks.remove(at))
                    };
                    // Or one still on its way from the remote (the browser gave up waiting).
                    let asked = held.is_none()
                        && requests.get(request_id).is_some_and(|pending| {
                            pending.kind == Kind::RunAsk && pending.conn == conn
                        });
                    match held {
                        Some(((host, _), _)) => Some(host),
                        None => asked
                            .then(|| requests.remove(request_id))
                            .flatten()
                            .and_then(|pending| self.abandon(request_id.clone(), pending))
                            .map(|(host, _)| host),
                    }
                };
                // Not a question this browser has at a remote: this core's own, if any.
                let Some(host) = host else {
                    return false;
                };
                self.cancel_run(&host, request_id);
                true
            }
            C::WorkspaceRun {
                request_id,
                workspace_id,
                ..
            } => match split(workspace_id) {
                Ok(Some((host, _))) => {
                    let key = (host.clone(), request_id.clone());
                    // Another browser's attempt leaves the question to the one that asked it.
                    // The guard ends here: `send_request` takes `pending`, which comes first.
                    let asked = {
                        let mut asks = self.runtime_relay.run_asks.lock().unwrap();
                        let at = asks
                            .iter()
                            .position(|(k, asker)| *k == key && asker == conn);
                        at.and_then(|at| asks.remove(at))
                    };
                    if asked.is_none() {
                        return refuse(
                            Some(request_id),
                            "workspace_run_failed",
                            "This Run was not asked through Perch's question here, or was answered already; nothing ran",
                        );
                    }
                    self.send_request(conn, tx, raw, host, Kind::Run, request_id, None)
                }
                Ok(None) => false,
                Err(message) => refuse(Some(request_id), "invalid_remote_identity", message),
            },
            C::TerminalInput {
                terminal_id,
                generation,
                shared,
                ..
            } => match split(terminal_id) {
                Ok(Some((host, local))) => {
                    if let Err((code, message)) =
                        self.send_input(conn, raw, &host, &local, *generation, *shared)
                    {
                        let _ = tx.send(error(None, code, message));
                    }
                    true
                }
                Ok(None) => false,
                Err(message) => refuse(None, "invalid_remote_identity", message),
            },
            C::TerminalResize {
                terminal_id,
                generation,
                ..
            } => match split(terminal_id) {
                Ok(Some((host, local))) => {
                    // Like a local resize without the lease: dropped, never queued.
                    if self.holds_view(&host, &local, conn)
                        && self.holds_control(&host, &local, conn, "resize", *generation)
                    {
                        let mut forwarded: Value = serde_json::from_str(raw).expect("validated");
                        forwarded["terminalId"] = json!(local);
                        let _ = self.forward(&host, &forwarded.to_string());
                    }
                    true
                }
                Ok(None) => false,
                Err(_) => true,
            },
            C::TerminalRelease {
                terminal_id,
                view_id,
            } => match split(terminal_id) {
                Ok(Some((host, local))) => {
                    if let Some(view) = self.take_view(&host, &local, conn, view_id) {
                        // A release to a disconnected host is moot: its views died with the socket.
                        let _ = self.forward(
                            &host,
                            &json!({"type": "terminal.release", "terminalId": local, "viewId": view.remote_view})
                                .to_string(),
                        );
                    }
                    true
                }
                Ok(None) => false,
                Err(_) => true,
            },
            C::AgentTerminalRelease {
                session_id,
                provider_id,
                view_id,
                host_id,
            } => match session_host(host_id, session_id) {
                Ok(Some(host)) => {
                    let terminal = self
                        .runtime_relay
                        .views
                        .lock()
                        .unwrap()
                        .iter()
                        .find(|((owner, _), views)| {
                            *owner == host
                                && views.iter().any(|view| {
                                    view.conn == conn
                                        && view.view_id == *view_id
                                        && view.agent.as_ref().is_some_and(|(session, agent)| {
                                            session == session_id && agent == provider_id
                                        })
                                })
                        })
                        .map(|((_, terminal), _)| terminal.clone());
                    let view = terminal
                        .and_then(|terminal| self.take_view(&host, &terminal, conn, view_id));
                    if let Some(view) = view {
                        // A release to a disconnected host is moot: its views died with the socket.
                        let _ = self.forward(
                            &host,
                            &json!({"type": "agent.terminal.release", "sessionId": session_id,
                                "providerId": provider_id, "viewId": view.remote_view})
                            .to_string(),
                        );
                    }
                    true
                }
                Ok(None) => false,
                Err(_) => true,
            },
            _ => false,
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn send_request(
        self: &Arc<Self>,
        conn: &str,
        tx: &Outbox,
        raw: &str,
        host: String,
        kind: Kind,
        request_id: &str,
        view: Option<&String>,
    ) -> bool {
        let refuse = |code: &str, message: &str| {
            let _ = tx.send(error(Some(request_id.to_string()), code, message));
            true
        };
        // A `.v1` remote runs any `workspace.run` it is sent: Run goes only to one that holds
        // what its question showed (`workspace.run.v2`) and takes a question's place before
        // resolving it, so a cancel sent at any time drops it (`RUN_CANCEL`).
        let relays = if matches!(kind, Kind::Run | Kind::RunAsk) {
            self.host_relays(&host, "workspace.run.v2") && self.host_relays(&host, RUN_CANCEL)
        } else {
            self.host_relays(&host, "runtime.relay.v1")
        };
        if !relays {
            return refuse(
                "remote_unavailable",
                "The host is disconnected or cannot own this terminal remotely. Nothing was run here.",
            );
        }
        let mut forwarded: Value = serde_json::from_str(raw).expect("validated client message");
        let object = forwarded
            .as_object_mut()
            .expect("client messages are objects");
        object.remove("hostId");
        for key in ["terminalId", "workspaceId"] {
            if let Some(Ok(Some((_, local)))) = object.get(key).and_then(Value::as_str).map(split) {
                object.insert(key.into(), json!(local));
            }
        }
        let remote_view = match view {
            Some(view_id) => match remote_view(conn, view_id) {
                Some(remote_view) => {
                    object.insert("viewId".into(), json!(remote_view));
                    Some(remote_view)
                }
                None => return refuse("terminal_invalid_view", "Invalid terminal view"),
            },
            None => None,
        };
        // The remote requires an agent view's request id to be its view id;
        // Run's UUID is the remote's one-shot key and goes unchanged.
        let id = match kind {
            Kind::AgentOpen => remote_view.clone().expect("agent opens name a view"),
            Kind::Run | Kind::RunAsk => request_id.to_string(),
            _ => uuid::Uuid::new_v4().to_string(),
        };
        object.insert("requestId".into(), json!(id));
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let seq = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let pending = Pending {
            seq,
            host: host.clone(),
            kind,
            conn: conn.to_string(),
            tx: tx.clone(),
            request_id: request_id.to_string(),
            view: view.cloned(),
        };
        // Register and enqueue under the connection lock, so a disconnect
        // cannot miss an in-flight request. Nothing is queued for reconnect.
        let connections = self.connections.lock().unwrap();
        let mut requests = self.runtime_relay.pending.lock().unwrap();
        if requests.len() >= MAX_PENDING || requests.contains_key(&id) {
            return refuse(
                "remote_busy",
                "Too many pending remote requests, or this one is already in flight. Nothing was queued.",
            );
        }
        let sent = connections
            .get(&host)
            .is_some_and(|connection| connection.ws_tx.send(forwarded.to_string()).is_ok());
        if !sent {
            return refuse(
                "remote_unavailable",
                "The host disconnected before the request could be sent. Nothing was run here.",
            );
        }
        requests.insert(id.clone(), pending);
        drop(requests);
        drop(connections);
        let hub = Arc::downgrade(self);
        tokio::spawn(async move {
            tokio::time::sleep(REPLY_TIMEOUT).await;
            if let Some(hub) = hub.upgrade() {
                hub.expire(id, seq);
            }
        });
        true
    }

    /// The reply timer armed for request `seq` under `id` ran out. A Run's question and its
    /// confirmation share the id: the question's timer must not expire the confirmation sent after
    /// it was answered. Moved to `abandoned` under `pending`'s lock, so a reply arriving now finds
    /// it in one or the other.
    fn expire(&self, id: String, seq: u64) {
        let mut requests = self.runtime_relay.pending.lock().unwrap();
        if requests.get(&id).is_some_and(|pending| pending.seq == seq) {
            let pending = requests.remove(&id).expect("just found");
            self.outcome_unknown(&pending, "The host did not answer in time");
            let asked = self.abandon(id, pending);
            drop(requests);
            if let Some((host, id)) = asked {
                self.cancel_run(&host, &id);
            }
        }
    }

    /// Drop a Run question at the remote, if it can. Never under `pending`'s lock: forwarding takes
    /// the connections', which is taken before it.
    fn cancel_run(&self, host: &str, request_id: &str) {
        if self.host_relays(host, RUN_CANCEL) {
            let cancel = json!({"type": "workspace.run.cancel", "requestId": request_id});
            // A disconnected host dropped the question with its socket.
            let _ = self.forward(host, &cancel.to_string());
        }
    }

    fn outcome_unknown(&self, pending: &Pending, why: &str) {
        let _ = pending.tx.send(error(
            Some(pending.request_id.clone()),
            "remote_outcome_unknown",
            format!("{why}; the outcome is unknown. Read the terminal's state before trying again; nothing was resent."),
        ));
    }

    /// Nobody waits for this request any more. What its late reply opens or grants is released at
    /// the remote (`release_late`). A Run question is returned (host, id) for the caller to
    /// `cancel_run` at once: the remote takes the question's place before resolving it, so no late
    /// reply is waited for; one is only kept from the browsers.
    #[must_use]
    fn abandon(&self, id: String, pending: Pending) -> Option<(String, String)> {
        if !matches!(
            pending.kind,
            Kind::Open | Kind::AgentOpen | Kind::Control | Kind::RunAsk
        ) {
            return None;
        }
        let asked = (pending.kind == Kind::RunAsk).then(|| (pending.host.clone(), id.clone()));
        let mut abandoned = self.runtime_relay.abandoned.lock().unwrap();
        abandoned.retain(|_, (since, _)| since.elapsed() < ABANDONED_FOR);
        abandoned.insert(id, (Instant::now(), pending));
        asked
    }

    /// A late reply to an abandoned request: release the view or lease it
    /// grants, so the remote does not keep a viewer or a lease nobody holds.
    fn release_late(&self, host: &str, pending: &Pending, message: &ServerMessage) {
        let view = pending
            .view
            .as_deref()
            .and_then(|view_id| remote_view(&pending.conn, view_id));
        let release = match message {
            ServerMessage::TerminalOpened { terminal, .. } => view.map(|view| {
                json!({"type": "terminal.release", "terminalId": terminal.id, "viewId": view})
            }),
            ServerMessage::AgentTerminalOpened { status, .. } => view.map(|view| {
                json!({"type": "agent.terminal.release", "sessionId": status.key.session_id,
                    "providerId": status.key.agent_id, "viewId": view})
            }),
            // The remote sees one client: a lease another connection here
            // holds is the same lease, and stays.
            ServerMessage::AgentControl {
                session_id,
                agent_id,
                channel,
                lease: Some(lease),
                ..
            } if !self.runtime_relay.leases.lock().unwrap().contains_key(&(
                host.to_string(),
                session_id.clone(),
                agent_id.clone(),
                channel_name(channel),
            )) =>
            {
                Some(json!({"type": "agent.control.release",
                    "requestId": uuid::Uuid::new_v4().to_string(), "sessionId": session_id,
                    "agentId": agent_id, "channel": channel_name(channel), "generation": lease.generation}))
            }
            _ => None,
        };
        if let Some(release) = release {
            let _ = self.forward(host, &release.to_string());
        }
    }

    fn holds_view(&self, host: &str, terminal: &str, conn: &str) -> bool {
        self.runtime_relay
            .views
            .lock()
            .unwrap()
            .get(&(host.to_string(), terminal.to_string()))
            .is_some_and(|views| views.iter().any(|view| view.conn == conn))
    }

    /// Whether `conn` holds this hub's record of the remote lease for an agent
    /// terminal (with `generation`, when one is given). A shell has no lease.
    fn holds_control(
        &self,
        host: &str,
        terminal: &str,
        conn: &str,
        channel: &str,
        generation: Option<u64>,
    ) -> bool {
        let agent = self
            .runtime_relay
            .views
            .lock()
            .unwrap()
            .get(&(host.to_string(), terminal.to_string()))
            .and_then(|views| views.iter().find_map(|view| view.agent.clone()));
        let Some((session, agent)) = agent else {
            return true;
        };
        let key = (host.to_string(), session, agent, channel.to_string());
        self.runtime_relay
            .leases
            .lock()
            .unwrap()
            .get(&key)
            .is_some_and(|lease| {
                lease.conn == conn
                    && generation.is_none_or(|generation| generation == lease.generation)
            })
    }

    fn take_view(&self, host: &str, terminal: &str, conn: &str, view_id: &str) -> Option<View> {
        let mut views = self.runtime_relay.views.lock().unwrap();
        let key = (host.to_string(), terminal.to_string());
        let list = views.get_mut(&key)?;
        let index = list
            .iter()
            .position(|view| view.conn == conn && view.view_id == view_id)?;
        let view = list.remove(index);
        if list.is_empty() {
            views.remove(&key);
        }
        Some(view)
    }

    fn send_input(
        &self,
        conn: &str,
        raw: &str,
        host: &str,
        terminal: &str,
        generation: Option<u64>,
        shared: bool,
    ) -> Result<(), (&'static str, &'static str)> {
        const NOT_DELIVERED: &str = "input_not_delivered";
        if !self.is_connected(host) {
            return Err((
                NOT_DELIVERED,
                "The host is disconnected; this input was not delivered",
            ));
        }
        if !self.holds_view(host, terminal, conn) {
            return Err(("terminal_view_required", "Open this terminal before typing"));
        }
        if !shared && !self.holds_control(host, terminal, conn, "input", generation) {
            return Err((
                "agent_control_required",
                "Take control of this agent before typing",
            ));
        }
        let mut forwarded: Value = serde_json::from_str(raw).expect("validated client message");
        forwarded["terminalId"] = json!(terminal);
        let text = forwarded.to_string();
        let inputs = self.runtime_relay.inputs.lock().unwrap();
        let Some((input_tx, budget)) = inputs.get(host) else {
            return Err((
                NOT_DELIVERED,
                "The host is disconnected; this input was not delivered",
            ));
        };
        let permit = u32::try_from(text.len())
            .ok()
            .and_then(|bytes| budget.clone().try_acquire_many_owned(bytes).ok())
            .ok_or((
                NOT_DELIVERED,
                "The host is not keeping up; this input was not delivered",
            ))?;
        input_tx.send((text, permit)).map_err(|_| {
            (
                NOT_DELIVERED,
                "The host is disconnected; this input was not delivered",
            )
        })
    }

    /// Consume replies and frames for runtime requests this hub relayed.
    /// false leaves a message to the legacy relay.
    pub(super) fn relay_runtime_message(&self, host: &str, message: &ServerMessage) -> bool {
        let request_id = match message {
            ServerMessage::TerminalOpened { request_id, .. }
            | ServerMessage::TerminalListResult { request_id, .. }
            | ServerMessage::TerminalClosed { request_id, .. }
            | ServerMessage::AgentTerminalOpened { request_id, .. }
            | ServerMessage::AgentControl { request_id, .. }
            | ServerMessage::TerminalKillResult { request_id, .. }
            | ServerMessage::WorkspaceRunStarted { request_id, .. }
            | ServerMessage::WorkspaceRunAsked { request_id, .. }
            | ServerMessage::Error {
                request_id: Some(request_id),
                ..
            } => request_id,
            ServerMessage::TerminalData {
                terminal_id,
                view_id,
                ..
            }
            | ServerMessage::TerminalExit {
                terminal_id,
                view_id,
                ..
            } => return self.relay_frame(host, terminal_id, view_id.as_deref(), message),
            _ => return false,
        };
        // Held until the reply has moved to where cleanup looks for it (`abandoned`, `run_asks`):
        // a timer, cancel or departure taking the same lock sees it in one place, never in neither.
        let mut requests = self.runtime_relay.pending.lock().unwrap();
        let pending = {
            match requests.get(request_id) {
                // A Run opens and releases its own creation view under the
                // Run's id before it answers; those replies are the remote's
                // alone and must not settle the Run.
                Some(pending)
                    if pending.host == host
                        && pending.kind == Kind::Run
                        && !matches!(
                            message,
                            ServerMessage::WorkspaceRunStarted { .. } | ServerMessage::Error { .. }
                        ) =>
                {
                    return true
                }
                Some(pending) if pending.host == host => requests.remove(request_id),
                _ => None,
            }
        };
        let Some(pending) = pending else {
            let late = {
                let mut abandoned = self.runtime_relay.abandoned.lock().unwrap();
                match abandoned.get(request_id) {
                    Some((_, pending)) if pending.host == host => abandoned.remove(request_id),
                    _ => None,
                }
            };
            drop(requests);
            let Some((_, pending)) = late else {
                return false;
            };
            self.release_late(host, &pending, message);
            return true;
        };
        if let ServerMessage::WorkspaceRunAsked { request_id, .. } = message {
            let mut asks = self.runtime_relay.run_asks.lock().unwrap();
            let key = (host.to_string(), request_id.clone());
            asks.retain(|(k, _)| *k != key);
            asks.push_back((key, pending.conn.clone()));
        }
        drop(requests);
        let mut reply = message.clone();
        match &mut reply {
            ServerMessage::TerminalOpened { terminal, .. } => {
                if let Some(view_id) = &pending.view {
                    self.add_view(host, &terminal.id, &pending, view_id, None);
                }
                terminal.id = qualify(host, &terminal.id);
                terminal.host_id = Some(host.to_string());
            }
            ServerMessage::TerminalListResult { terminals, .. } => {
                for terminal in terminals {
                    terminal.id = qualify(host, &terminal.id);
                    terminal.host_id = Some(host.to_string());
                }
            }
            ServerMessage::AgentTerminalOpened {
                terminal_id,
                status,
                ..
            } => {
                if let Some(view_id) = &pending.view {
                    let agent = (status.key.session_id.clone(), status.key.agent_id.clone());
                    self.add_view(host, terminal_id, &pending, view_id, Some(agent));
                }
                *terminal_id = qualify(host, terminal_id);
            }
            ServerMessage::TerminalClosed { terminal_id, .. }
            | ServerMessage::TerminalKillResult { terminal_id, .. } => {
                *terminal_id = qualify(host, terminal_id);
            }
            ServerMessage::AgentControl {
                session_id,
                agent_id,
                channel,
                lease,
                status,
                ..
            } => {
                let key = (
                    host.to_string(),
                    session_id.clone(),
                    agent_id.clone(),
                    channel_name(channel),
                );
                let mut leases = self.runtime_relay.leases.lock().unwrap();
                match lease {
                    Some(lease) => {
                        let previous = leases.insert(
                            key,
                            Lease {
                                conn: pending.conn.clone(),
                                tx: pending.tx.clone(),
                                generation: lease.generation,
                            },
                        );
                        // The remote sees one client, so taking over from
                        // another browser here changes nothing there: tell
                        // the one that held it that it no longer does.
                        if let (Some(previous), Some(status)) = (
                            previous.filter(|previous| previous.conn != pending.conn),
                            status,
                        ) {
                            let mut status = status.clone();
                            match channel {
                                crate::agent_fleet::ControlChannel::Input => {
                                    status.input_owner = None
                                }
                                crate::agent_fleet::ControlChannel::Resize => {
                                    status.resize_owner = None
                                }
                            }
                            let _ = previous.tx.send(ServerMessage::AgentLifecycleChanged {
                                host_id: host.to_string(),
                                status,
                            });
                        }
                    }
                    None => {
                        leases.remove(&key);
                    }
                }
            }
            ServerMessage::WorkspaceRunAsked {
                host_id,
                workspace_id,
                ..
            } => {
                *host_id = host.to_string();
                if let Some(workspace_id) = workspace_id {
                    *workspace_id = qualify(host, workspace_id);
                }
            }
            ServerMessage::WorkspaceRunStarted { session_id, .. } => {
                // Deterministic `run-<requestId>`: route it to the host that ran it.
                self.remote_sessions
                    .lock()
                    .unwrap()
                    .insert(session_id.clone(), host.to_string());
            }
            _ => {}
        }
        set_request_id(&mut reply, pending.request_id.clone());
        let _ = pending.tx.send(reply);
        true
    }

    fn add_view(
        &self,
        host: &str,
        terminal: &str,
        pending: &Pending,
        view_id: &str,
        agent: Option<(String, String)>,
    ) {
        let Some(remote_view) = remote_view(&pending.conn, view_id) else {
            return;
        };
        let mut views = self.runtime_relay.views.lock().unwrap();
        let list = views
            .entry((host.to_string(), terminal.to_string()))
            .or_default();
        list.retain(|view| !(view.conn == pending.conn && view.view_id == view_id));
        list.push(View {
            conn: pending.conn.clone(),
            tx: pending.tx.clone(),
            view_id: view_id.to_string(),
            remote_view,
            agent,
        });
    }

    /// Shell frames go to the one view they name; agent frames (no view) once
    /// to each connection viewing that terminal. A terminal with no view here
    /// is not this relay's (a legacy terminal) and is left to it.
    fn relay_frame(
        &self,
        host: &str,
        terminal: &str,
        remote_view: Option<&str>,
        message: &ServerMessage,
    ) -> bool {
        let exit = matches!(message, ServerMessage::TerminalExit { .. });
        let key = (host.to_string(), terminal.to_string());
        let mut views = self.runtime_relay.views.lock().unwrap();
        let Some(list) = views.get_mut(&key) else {
            return false;
        };
        let qualified = qualify(host, terminal);
        let frame = |view_id: Option<String>| match message {
            ServerMessage::TerminalData { data, .. } => ServerMessage::TerminalData {
                terminal_id: qualified.clone(),
                data: data.clone(),
                view_id,
            },
            ServerMessage::TerminalExit { code, .. } => ServerMessage::TerminalExit {
                terminal_id: qualified.clone(),
                code: *code,
                view_id,
            },
            _ => unreachable!("only frames reach here"),
        };
        match remote_view {
            Some(remote_view) => {
                if let Some(index) = list.iter().position(|view| view.remote_view == remote_view) {
                    let _ = list[index]
                        .tx
                        .send(frame(Some(list[index].view_id.clone())));
                    if exit {
                        list.remove(index);
                    }
                }
            }
            None => {
                let mut sent = std::collections::HashSet::new();
                for view in list.iter() {
                    if sent.insert(view.conn.clone()) {
                        let _ = view.tx.send(frame(None));
                    }
                }
                if exit {
                    list.clear();
                }
            }
        }
        if list.is_empty() {
            views.remove(&key);
        }
        true
    }

    /// The host's socket is gone: every in-flight request's outcome is
    /// unknown, and its views, leases, abandoned requests and queued input are
    /// dropped (the remote dropped them with the socket). Nothing is resent or
    /// reopened.
    pub(super) fn fail_runtime_requests(&self, host: &str) {
        let failed: Vec<Pending> = {
            let mut requests = self.runtime_relay.pending.lock().unwrap();
            let ids: Vec<String> = requests
                .iter()
                .filter(|(_, pending)| pending.host == host)
                .map(|(id, _)| id.clone())
                .collect();
            ids.iter().filter_map(|id| requests.remove(id)).collect()
        };
        for pending in failed {
            self.outcome_unknown(&pending, "The host disconnected");
        }
        // Its socket held the questions it asked: none is there to confirm or keep a place.
        self.runtime_relay
            .run_asks
            .lock()
            .unwrap()
            .retain(|((owner, _), _)| owner != host);
        self.runtime_relay
            .abandoned
            .lock()
            .unwrap()
            .retain(|_, (_, pending)| pending.host != host);
        self.runtime_relay
            .views
            .lock()
            .unwrap()
            .retain(|(owner, _), _| owner != host);
        self.runtime_relay
            .leases
            .lock()
            .unwrap()
            .retain(|(owner, ..), _| owner != host);
        self.runtime_relay.inputs.lock().unwrap().remove(host);
    }

    /// A browser connection closed: abandon its requests, release its views
    /// and the leases it held at each remote, so another browser can take them.
    pub(super) fn unregister_runtime_connection(&self, conn: &str) {
        // Its requests and the Run questions it held move under one hold of `pending`'s lock, so
        // a reply arriving meanwhile is either abandoned with them or already held and dropped.
        let asked: Vec<(String, String)> = {
            let mut requests = self.runtime_relay.pending.lock().unwrap();
            let ids: Vec<String> = requests
                .iter()
                .filter(|(_, pending)| pending.conn == conn)
                .map(|(id, _)| id.clone())
                .collect();
            let mut asked = Vec::new();
            for id in ids {
                if let Some(pending) = requests.remove(&id) {
                    asked.extend(self.abandon(id, pending));
                }
            }
            self.runtime_relay
                .run_asks
                .lock()
                .unwrap()
                .retain(|(key, asker)| {
                    if asker == conn {
                        asked.push(key.clone());
                    }
                    asker != conn
                });
            asked
        };
        let mut releases = Vec::new();
        self.runtime_relay
            .views
            .lock()
            .unwrap()
            .retain(|(host, terminal), views| {
                views.retain(|view| {
                    if view.conn != conn {
                        return true;
                    }
                    releases.push((
                        host.clone(),
                        match &view.agent {
                            Some((session, agent)) => json!({"type": "agent.terminal.release",
                        "sessionId": session, "providerId": agent, "viewId": view.remote_view}),
                            None => json!({"type": "terminal.release", "terminalId": terminal,
                        "viewId": view.remote_view}),
                        },
                    ));
                    false
                });
                !views.is_empty()
            });
        self.runtime_relay.leases.lock().unwrap().retain(
            |(host, session, agent, channel), lease| {
                if lease.conn != conn {
                    return true;
                }
                releases.push((
                    host.clone(),
                    json!({"type": "agent.control.release",
                "requestId": uuid::Uuid::new_v4().to_string(), "sessionId": session,
                "agentId": agent, "channel": channel, "generation": lease.generation}),
                ));
                false
            },
        );
        // Its Run questions, held or on their way: nobody can answer them any more.
        for (host, request_id) in asked {
            self.cancel_run(&host, &request_id);
        }
        for (host, message) in releases {
            // A disconnected host dropped these views and leases itself.
            let _ = self.forward(&host, &message.to_string());
        }
    }
}

/// The next frame for a host's socket, with the input budget it holds until
/// written. Input goes first, so a key is never overtaken by a close, stop,
/// release or resize queued after it.
pub(super) async fn next_outgoing(
    frames: &mut tokio::sync::mpsc::UnboundedReceiver<String>,
    input: &mut tokio::sync::mpsc::UnboundedReceiver<InputFrame>,
) -> Option<(String, Option<OwnedSemaphorePermit>)> {
    tokio::select! {
        biased;
        Some((text, budget)) = input.recv() => Some((text, Some(budget))),
        Some(text) = frames.recv() => Some((text, None)),
        else => None,
    }
}

fn set_request_id(message: &mut ServerMessage, id: String) {
    match message {
        ServerMessage::TerminalOpened { request_id, .. }
        | ServerMessage::TerminalListResult { request_id, .. }
        | ServerMessage::TerminalClosed { request_id, .. }
        | ServerMessage::AgentTerminalOpened { request_id, .. }
        | ServerMessage::AgentControl { request_id, .. }
        | ServerMessage::TerminalKillResult { request_id, .. }
        | ServerMessage::WorkspaceRunStarted { request_id, .. }
        | ServerMessage::WorkspaceRunAsked { request_id, .. } => *request_id = id,
        ServerMessage::Error { request_id, .. } => *request_id = Some(id),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::sync::mpsc::UnboundedReceiver;

    type Browser = tokio::sync::mpsc::Receiver<(String, OwnedSemaphorePermit)>;

    struct Remote {
        hub: Arc<HubManager>,
        ws: UnboundedReceiver<String>,
        input: UnboundedReceiver<InputFrame>,
    }

    fn connected(capabilities: &[&str]) -> Remote {
        let hub = HubManager::new(1);
        let (ws_tx, ws) = tokio::sync::mpsc::unbounded_channel();
        hub.connections
            .lock()
            .unwrap()
            .insert("a".into(), Arc::new(HubConnection { ws_tx }));
        hub.set_host_state(
            "a",
            "remote",
            HostState::Connected(RemoteInfo {
                hostname: "test".into(),
                platform: "linux".into(),
                is_ssh: false,
                capabilities: capabilities.iter().map(|cap| cap.to_string()).collect(),
            }),
        );
        hub.remote_sessions
            .lock()
            .unwrap()
            .insert("s".into(), "a".into());
        let input = hub.connect_runtime_input("a");
        Remote { hub, ws, input }
    }

    fn relayed() -> Remote {
        connected(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL])
    }

    fn route(hub: &Arc<HubManager>, conn: &str, tx: &Outbox, request: Value) -> bool {
        let raw = request.to_string();
        let message = serde_json::from_value(request).unwrap();
        hub.route_runtime_request(conn, tx, &message, &raw)
    }

    fn reply(hub: &HubManager, host: &str, message: Value) -> bool {
        hub.relay_runtime_message(host, &serde_json::from_value(message).unwrap())
    }

    fn next(rx: &mut Browser) -> Value {
        serde_json::from_str(&rx.try_recv().expect("a message").0).unwrap()
    }

    fn sent(ws: &mut UnboundedReceiver<String>) -> Value {
        serde_json::from_str(&ws.try_recv().expect("a forwarded request")).unwrap()
    }

    fn shell(id: &str) -> Value {
        json!({"id": id, "sessionId": "s", "workspaceId": "w", "paneId": "p", "cwd": "/",
               "cols": 80, "rows": 24, "backend": "daemon", "state": "running",
               "runtimeIncarnation": "i1"})
    }

    /// Opens a remote shell for `conn` and returns its qualified id.
    fn open_shell(
        remote: &mut Remote,
        conn: &str,
        tx: &Outbox,
        rx: &mut Browser,
        view: &str,
    ) -> String {
        assert!(route(
            &remote.hub,
            conn,
            tx,
            json!({"type": "terminal.open", "requestId": "open",
            "sessionId": "s", "paneId": "p", "viewId": view, "cols": 80, "rows": 24, "hostId": "a"})
        ));
        let forwarded = sent(&mut remote.ws);
        assert!(forwarded.get("hostId").is_none());
        assert_ne!(forwarded["requestId"], "open");
        assert_ne!(forwarded["viewId"], view);
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "terminal.opened",
            "requestId": forwarded["requestId"], "terminal": shell("t"), "replay": ""})
        ));
        let opened = next(rx);
        assert_eq!(opened["requestId"], "open");
        assert_eq!(opened["terminal"]["hostId"], "a");
        opened["terminal"]["id"].as_str().unwrap().to_string()
    }

    fn status() -> Value {
        json!({"key": {"workspaceId": "w", "sessionId": "s", "agentId": "claude"},
               "providerId": "claude", "resumable": true, "state": "idle", "reason": "",
               "lastTransitionMs": 1, "lastActivityMs": 1, "revision": 1, "transitionSequence": 1})
    }

    /// A remote session nothing has run in yet is left out of the remote's list; after a
    /// (re)connect the hub still routes its shell panes from the ids it asked for, and lists it
    /// to no one.
    #[tokio::test]
    async fn a_session_the_remote_does_not_list_still_routes_its_panes() {
        let mut remote = relayed();
        let request: C = serde_json::from_str(SESSION_LIST_REQUEST).unwrap();
        assert!(matches!(
            request,
            C::SessionList {
                with_unlisted: true
            }
        ));
        remote
            .hub
            .handle_remote_message(
                "a",
                "remote",
                &json!({"type": "session.list", "sessions": [], "unlistedSessionIds": ["quiet"]})
                    .to_string(),
            )
            .await;
        assert!(remote.hub.remote_sessions_snapshot().is_empty());
        let (tx, mut rx) = crate::ws_outbox::channel();
        assert!(route(
            &remote.hub,
            "c",
            &tx,
            json!({"type": "terminal.open", "requestId": "open", "sessionId": "quiet",
                "paneId": "p", "viewId": "v", "cols": 80, "rows": 24, "hostId": "a"})
        ));
        assert_eq!(sent(&mut remote.ws)["sessionId"], "quiet");
        assert!(rx.try_recv().is_err(), "nothing refused");
    }

    /// A lost remote Run is settled only by that host's own fresh list, so the broadcast names
    /// the host whose list it carries: every other host's cached rows may predate a drop.
    #[tokio::test]
    async fn a_broadcast_session_list_names_the_host_it_refreshed() {
        let remote = relayed();
        let mut events = remote.hub.subscribe_events();
        remote
            .hub
            .handle_remote_message(
                "a",
                "remote",
                &json!({"type": "session.list", "sessions": []}).to_string(),
            )
            .await;
        let broadcast = serde_json::to_value(&*events.try_recv().unwrap()).unwrap();
        assert_eq!(broadcast["type"], "session.list");
        assert_eq!(broadcast["refreshedHostId"], "a");
    }

    /// A remote core's pictures (`perch show`) are its own copies at its own `visual` route, which the hub does not
    /// carry: its chat reaches viewers without them, so no row names a copy the hub cannot serve.
    #[tokio::test]
    async fn a_remote_snapshot_reaches_viewers_without_its_visuals() {
        let remote = relayed();
        let mut events = remote.hub.subscribe_events();
        let empty = crate::protocol::NativeUiSnapshot::default();
        let mut snapshot = serde_json::to_value(&empty).unwrap();
        snapshot["transcript"] =
            serde_json::to_value(crate::native_ui::transcript::project(&empty)).unwrap();
        snapshot["transcript"]["visuals"] =
            json!([{"id": "v1", "after": "", "kind": "picture", "title": "t"}]);
        remote
            .hub
            .handle_remote_message(
                "a",
                "remote",
                &json!({"type": "agent.ui.snapshot", "sessionId": "s", "providerId": "claude", "snapshot": snapshot})
                    .to_string(),
            )
            .await;
        let broadcast = serde_json::to_value(&*events.try_recv().unwrap()).unwrap();
        assert_eq!(broadcast["type"], "agent.ui.snapshot");
        assert!(broadcast["snapshot"]["transcript"].is_object());
        assert_eq!(broadcast["snapshot"]["transcript"].get("visuals"), None);
    }

    #[tokio::test]
    async fn qualified_or_unknown_runtime_requests_never_reach_local_handlers() {
        let Remote { hub, mut ws, .. } = relayed();
        let (tx, mut rx) = crate::ws_outbox::channel();
        let refused = [
            // A host the session does not belong to.
            (
                json!({"type": "terminal.open", "requestId": "r", "sessionId": "s", "paneId": "p",
                    "viewId": "v", "cols": 80, "rows": 24, "hostId": "b"}),
                "invalid_remote_identity",
            ),
            (
                json!({"type": "terminal.list", "requestId": "r", "sessionId": "local-session", "hostId": "a"}),
                "invalid_remote_identity",
            ),
            (
                json!({"type": "terminal.close", "requestId": "r", "sessionId": "s",
                    "terminalId": qualify("b", "t")}),
                "invalid_remote_identity",
            ),
            (
                json!({"type": "terminal.close", "requestId": "r", "sessionId": "s",
                    "terminalId": "remote:broken"}),
                "invalid_remote_identity",
            ),
            (
                json!({"type": "terminal.input", "terminalId": qualify("absent", "t"), "data": "rm -rf ~\r"}),
                "input_not_delivered",
            ),
            (
                json!({"type": "terminal.kill", "terminalId": qualify("a", "t")}),
                "invalid_request",
            ),
            (
                json!({"type": "workspace.run.ask", "requestId": "r", "workspaceId": qualify("absent", "w"),
                    "command": "make"}),
                "remote_unavailable",
            ),
            (
                json!({"type": "workspace.run.ask", "requestId": "r", "hostId": "absent",
                    "folder": "/repo", "command": "make"}),
                "remote_unavailable",
            ),
        ];
        for (request, code) in refused {
            assert!(
                route(&hub, "one", &tx, request.clone()),
                "{request} fell through"
            );
            assert_eq!(next(&mut rx)["code"], code, "{request}");
        }
        assert!(
            ws.try_recv().is_err(),
            "a refused request reached the remote"
        );
        // Unqualified ids and no host stay local.
        for request in [
            json!({"type": "terminal.input", "terminalId": "t", "data": "x"}),
            json!({"type": "terminal.open", "requestId": "r", "sessionId": "s", "paneId": "p",
                   "viewId": "v", "cols": 80, "rows": 24}),
        ] {
            assert!(!route(&hub, "one", &tx, request));
        }

        // A host that does not own runtimes remotely is refused, never run here.
        let Remote { hub, mut ws, .. } = connected(&["fs.read"]);
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "terminal.open", "requestId": "r",
            "sessionId": "s", "paneId": "p", "viewId": "v", "cols": 80, "rows": 24, "hostId": "a"})
        ));
        assert_eq!(next(&mut rx)["code"], "remote_unavailable");
        assert!(ws.try_recv().is_err());
        // A Run for a host that relays terminals but does not hold Run's question (an older
        // `workspace.run.v1` core, which runs any `workspace.run`) is refused here, never forwarded
        // and never run on this computer.
        // So is one that holds the question but reserves it only after resolving its folder (an
        // unreleased `workspace.run.cancel.v1` build): a cancel sent early would be lost there.
        for capabilities in [
            &["runtime.relay.v1"][..],
            &["runtime.relay.v1", "workspace.run.v1"],
            &[
                "runtime.relay.v1",
                "workspace.run.v2",
                "workspace.run.cancel.v1",
            ],
        ] {
            let Remote { hub, mut ws, .. } = connected(capabilities);
            assert!(route(
                &hub,
                "one",
                &tx,
                json!({"type": "workspace.run.ask", "requestId": "0b7c1c5e-8f43-4c5e-9a43-0c0a5f8b1d2e",
                "workspaceId": qualify("a", "w"), "command": "make"})
            ));
            assert_eq!(next(&mut rx)["code"], "remote_unavailable");
            assert!(ws.try_recv().is_err());
        }
        assert!(relayed_capabilities(&["terminal.open".into()]).is_empty());
        // Run is published only with the cancel the hub requires to relay it, so no browser offers
        // a Run this hub would refuse.
        let caps =
            |list: &[&str]| -> Vec<String> { list.iter().map(|cap| cap.to_string()).collect() };
        assert_eq!(
            relayed_capabilities(&caps(&["runtime.relay.v1", "workspace.run.v2"])),
            caps(&["runtime.relay.v1"])
        );
        assert_eq!(
            relayed_capabilities(&caps(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL])),
            caps(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL])
        );
        assert_eq!(
            relayed_capabilities(&["runtime.relay.v1".into(), "terminal.open".into()]).len(),
            2
        );
    }

    #[tokio::test]
    async fn a_close_in_flight_when_the_host_drops_is_unknown_and_never_resent() {
        let mut remote = relayed();
        let (tx, mut rx) = crate::ws_outbox::channel();
        let (other, mut other_rx) = crate::ws_outbox::channel();
        let terminal = open_shell(&mut remote, "one", &tx, &mut rx, "v");
        assert_eq!(terminal, qualify("a", "t"));
        open_shell(&mut remote, "two", &other, &mut other_rx, "v");

        // Shell frames reach only the view they name, under the browser's view id.
        let views: Vec<String> = remote.hub.runtime_relay.views.lock().unwrap()
            [&("a".to_string(), "t".to_string())]
            .iter()
            .map(|view| view.remote_view.clone())
            .collect();
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "terminal.data", "terminalId": "t",
            "data": "x", "viewId": views[0]})
        ));
        let frame = next(&mut rx);
        assert_eq!(
            (frame["terminalId"].as_str(), frame["viewId"].as_str()),
            (Some(terminal.as_str()), Some("v"))
        );
        assert!(other_rx.try_recv().is_err());

        assert!(route(
            &remote.hub,
            "one",
            &tx,
            json!({"type": "terminal.close", "requestId": "close",
            "sessionId": "s", "terminalId": terminal, "expectedIncarnation": "i1", "hostId": "a"})
        ));
        let close = sent(&mut remote.ws);
        assert_eq!(close["terminalId"], "t");
        assert!(close.get("hostId").is_none());
        let late = json!({"type": "terminal.closed", "requestId": close["requestId"],
            "sessionId": "s", "terminalId": "t"});

        remote.hub.connections.lock().unwrap().remove("a");
        remote.hub.fail_runtime_requests("a");
        let unknown = next(&mut rx);
        assert_eq!(unknown["requestId"], "close");
        assert_eq!(unknown["code"], "remote_outcome_unknown");

        // Reconnect: nothing is resent or reopened, and a late reply settles nothing.
        let (ws_tx, mut ws) = tokio::sync::mpsc::unbounded_channel();
        remote
            .hub
            .connections
            .lock()
            .unwrap()
            .insert("a".into(), Arc::new(HubConnection { ws_tx }));
        assert!(!reply(&remote.hub, "a", late));
        assert!(ws.try_recv().is_err());
        assert!(rx.try_recv().is_err());
        // Views died with the socket: a frame for the old view is not delivered.
        assert!(!reply(
            &remote.hub,
            "a",
            json!({"type": "terminal.data", "terminalId": "t",
            "data": "x", "viewId": views[0]})
        ));
    }

    #[tokio::test]
    async fn input_is_refused_not_queued_when_disconnected_or_over_budget() {
        let mut remote = relayed();
        let (tx, mut rx) = crate::ws_outbox::channel();
        let terminal = open_shell(&mut remote, "one", &tx, &mut rx, "v");
        let input = |size: usize| json!({"type": "terminal.input", "terminalId": terminal, "data": "x".repeat(size)});

        assert!(route(&remote.hub, "one", &tx, input(INPUT_BUDGET - 1024)));
        assert!(rx.try_recv().is_err());
        assert!(route(&remote.hub, "one", &tx, input(2048)));
        assert_eq!(next(&mut rx)["code"], "input_not_delivered");
        // Once the socket has written the first frame, input flows again.
        let (first, _budget) = remote.input.try_recv().unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&first).unwrap()["terminalId"],
            "t"
        );
        drop(_budget);
        assert!(
            remote.input.try_recv().is_err(),
            "the refused input was queued"
        );
        assert!(route(&remote.hub, "one", &tx, input(2048)));
        assert!(rx.try_recv().is_err());

        remote.hub.connections.lock().unwrap().remove("a");
        remote.hub.fail_runtime_requests("a");
        assert!(route(&remote.hub, "one", &tx, input(1)));
        assert_eq!(next(&mut rx)["code"], "input_not_delivered");
    }

    #[test]
    fn forwarding_to_a_disconnected_host_says_so() {
        let remote = relayed();
        assert!(remote.hub.forward("a", "{}"));
        assert!(!remote.hub.forward("b", "{}"));
        remote.hub.connections.lock().unwrap().remove("a");
        assert!(!remote.hub.forward("a", "{}"));
    }

    #[tokio::test]
    async fn only_the_connection_granted_a_lease_may_type_resize_or_stop() {
        let mut remote = relayed();
        let (one, mut one_rx) = crate::ws_outbox::channel();
        let (two, mut two_rx) = crate::ws_outbox::channel();
        for (conn, tx, rx) in [("one", &one, &mut one_rx), ("two", &two, &mut two_rx)] {
            assert!(route(
                &remote.hub,
                conn,
                tx,
                json!({"type": "agent.terminal.open", "requestId": "v",
                "sessionId": "s", "providerId": "claude", "viewId": "v", "cols": 80, "rows": 24, "hostId": "a"})
            ));
            let forwarded = sent(&mut remote.ws);
            assert_eq!(forwarded["requestId"], forwarded["viewId"]);
            assert!(reply(
                &remote.hub,
                "a",
                json!({"type": "agent.terminal.opened",
                "requestId": forwarded["requestId"], "terminalId": "t", "status": status(), "replay": ""})
            ));
            assert_eq!(next(rx)["terminalId"], qualify("a", "t"));
        }
        let terminal = qualify("a", "t");

        assert!(route(
            &remote.hub,
            "one",
            &one,
            json!({"type": "agent.control.acquire", "requestId": "take",
            "sessionId": "s", "agentId": "claude", "channel": "input"})
        ));
        let acquire = sent(&mut remote.ws);
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "agent.control", "requestId": acquire["requestId"],
            "sessionId": "s", "agentId": "claude", "channel": "input",
            "lease": {"clientId": "hub", "deviceId": "hub", "generation": 7, "acquiredAtMs": 1, "lastActivityMs": 1}})
        ));
        assert_eq!(next(&mut one_rx)["requestId"], "take");

        // The remote sees one client; the hub keeps the lease to the browser it was granted to.
        assert!(route(
            &remote.hub,
            "two",
            &two,
            json!({"type": "terminal.input", "terminalId": terminal, "data": "x", "generation": 7})
        ));
        assert_eq!(next(&mut two_rx)["code"], "agent_control_required");
        assert!(route(
            &remote.hub,
            "two",
            &two,
            json!({"type": "terminal.kill", "terminalId": terminal, "requestId": "stop"})
        ));
        assert_eq!(next(&mut two_rx)["code"], "agent_control_required");
        assert!(route(
            &remote.hub,
            "two",
            &two,
            json!({"type": "agent.control.release", "requestId": "drop",
            "sessionId": "s", "agentId": "claude", "channel": "input", "generation": 7})
        ));
        assert_eq!(next(&mut two_rx)["code"], "agent_control_required");
        assert!(remote.input.try_recv().is_err());
        assert!(remote.ws.try_recv().is_err());

        assert!(route(
            &remote.hub,
            "one",
            &one,
            json!({"type": "terminal.input", "terminalId": terminal, "data": "x", "generation": 7})
        ));
        assert!(one_rx.try_recv().is_err());
        assert_eq!(
            serde_json::from_str::<Value>(&remote.input.try_recv().unwrap().0).unwrap()
                ["terminalId"],
            "t"
        );

        // Agent frames carry no view: each viewing connection gets one copy.
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "terminal.data", "terminalId": "t", "data": "y"})
        ));
        for rx in [&mut one_rx, &mut two_rx] {
            assert_eq!(next(rx)["terminalId"], terminal);
            assert!(rx.try_recv().is_err());
        }

        // The holder leaving releases its lease at the remote.
        remote.hub.unregister_all_for_connection("one");
        let mut released = Vec::new();
        while let Ok(message) = remote.ws.try_recv() {
            released.push(serde_json::from_str::<Value>(&message).unwrap()["type"].clone());
        }
        assert!(released.contains(&json!("agent.control.release")));
        assert!(released.contains(&json!("agent.terminal.release")));
    }

    #[tokio::test]
    async fn remote_run_forwards_its_uuid_unchanged_and_routes_the_run_session() {
        let Remote { hub, mut ws, .. } = relayed();
        let (tx, mut rx) = crate::ws_outbox::channel();
        let id = "0b7c1c5e-8f43-4c5e-9a43-0c0a5f8b1d2e";
        let run = json!({"type": "workspace.run", "requestId": id,
            "workspaceId": qualify("a", "w"), "command": "make"});
        // Not asked through the remote's question: refused here, never sent.
        assert!(route(&hub, "one", &tx, run.clone()));
        assert_eq!(next(&mut rx)["code"], "workspace_run_failed");
        assert!(ws.try_recv().is_err());
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run.ask", "requestId": id,
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        let ask = sent(&mut ws);
        assert_eq!(
            (ask["requestId"].as_str(), ask["workspaceId"].as_str()),
            (Some(id), Some("w"))
        );
        assert!(reply(
            &hub,
            "a",
            json!({"type": "workspace.run.asked", "requestId": id, "hostId": "local",
            "workspaceId": "w", "folder": "/srv/repo", "command": "make"})
        ));
        let asked = next(&mut rx);
        assert_eq!(
            (asked["hostId"].as_str(), asked["workspaceId"].as_str()),
            (Some("a"), Some(qualify("a", "w").as_str()))
        );
        // Another browser behind this hub cannot confirm the question it did not ask.
        let (other, mut other_rx) = crate::ws_outbox::channel();
        assert!(route(&hub, "two", &other, run.clone()));
        assert_eq!(next(&mut other_rx)["code"], "workspace_run_failed");
        assert!(ws.try_recv().is_err());
        assert!(route(&hub, "one", &tx, run.clone()));
        let forwarded = sent(&mut ws);
        assert_eq!(
            (
                forwarded["requestId"].as_str(),
                forwarded["workspaceId"].as_str()
            ),
            (Some(id), Some("w"))
        );
        // The remote's own creation view answers under the Run's id first; it
        // neither reaches the browser nor settles the Run.
        assert!(reply(
            &hub,
            "a",
            json!({"type": "agent.terminal.opened", "requestId": id, "terminalId": "t",
            "replay": "", "status": status()})
        ));
        assert!(rx.try_recv().is_err());
        // The same UUID again is not sent twice: its question was answered.
        assert!(route(&hub, "one", &tx, run));
        assert_eq!(next(&mut rx)["code"], "workspace_run_failed");
        assert!(ws.try_recv().is_err());

        let session = format!("run-{id}");
        assert!(reply(
            &hub,
            "a",
            json!({"type": "workspace.run.started", "requestId": id, "sessionId": session})
        ));
        assert_eq!(next(&mut rx)["sessionId"], session);
        assert_eq!(hub.route_for_session(&session).as_deref(), Some("a"));
    }

    /// A Run's question and its confirmation share one id; the question's reply timer, still armed
    /// when the person confirms, must not expire the confirmation while the remote is running it.
    #[tokio::test(start_paused = true)]
    async fn a_run_question_timer_never_expires_its_confirmation() {
        let Remote { hub, mut ws, .. } = relayed();
        let (tx, mut rx) = crate::ws_outbox::channel();
        let id = "0b7c1c5e-8f43-4c5e-9a43-0c0a5f8b1d2e";
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run.ask", "requestId": id,
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        sent(&mut ws);
        assert!(reply(
            &hub,
            "a",
            json!({"type": "workspace.run.asked", "requestId": id,
            "hostId": "local", "workspaceId": "w", "folder": "/srv/repo", "command": "make"})
        ));
        next(&mut rx);
        // Let the question's timer start counting from its ask.
        tokio::task::yield_now().await;
        // The person reads it for most of the question's timeout, then confirms.
        tokio::time::advance(REPLY_TIMEOUT - Duration::from_secs(2)).await;
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run", "requestId": id,
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        sent(&mut ws);
        tokio::task::yield_now().await;
        // The question's timer fires while the remote is still starting the Run.
        tokio::time::advance(Duration::from_secs(5)).await;
        for _ in 0..10 {
            tokio::task::yield_now().await;
        }
        assert!(
            rx.try_recv().is_err(),
            "nothing said the Run's outcome was unknown"
        );
        let session = format!("run-{id}");
        assert!(reply(
            &hub,
            "a",
            json!({"type": "workspace.run.started", "requestId": id,
            "sessionId": session})
        ));
        assert_eq!(next(&mut rx)["sessionId"], session);
        // Its own timer still settles a confirmation the remote never answers.
        let late = "1b7c1c5e-8f43-4c5e-9a43-0c0a5f8b1d2e";
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run.ask", "requestId": late,
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        tokio::task::yield_now().await;
        tokio::time::advance(REPLY_TIMEOUT + Duration::from_secs(1)).await;
        for _ in 0..10 {
            tokio::task::yield_now().await;
        }
        assert_eq!(next(&mut rx)["code"], "remote_outcome_unknown");
    }

    /// A browser's Run questions at a remote are dropped there when it cancels one or leaves, and a
    /// browser with too many waiting is refused a new one rather than losing one it may answer.
    #[tokio::test]
    async fn a_cancelled_or_abandoned_remote_run_question_is_dropped_at_the_remote() {
        let Remote { hub, mut ws, .. } =
            connected(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL]);
        let (tx, mut rx) = crate::ws_outbox::channel();
        let ask = |hub: &Arc<HubManager>, ws: &mut UnboundedReceiver<String>, n: usize| {
            let id = format!("00000000-0000-4000-8000-{n:012}");
            assert!(route(
                hub,
                "one",
                &tx,
                json!({"type": "workspace.run.ask", "requestId": id,
                "workspaceId": qualify("a", "w"), "command": "make"})
            ));
            sent(ws);
            assert!(reply(
                hub,
                "a",
                json!({"type": "workspace.run.asked", "requestId": id,
                "hostId": "local", "workspaceId": "w", "folder": "/srv/repo", "command": "make"})
            ));
            id
        };
        let ids: Vec<String> = (0..RUN_MAX_WAITING)
            .map(|n| ask(&hub, &mut ws, n))
            .collect();
        while rx.try_recv().is_ok() {}
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run.ask",
            "requestId": "00000000-0000-4000-8000-999999999999",
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        assert_eq!(next(&mut rx)["code"], "workspace_run_failed");
        assert!(
            ws.try_recv().is_err(),
            "the extra question never reached the remote"
        );
        // Another browser cannot cancel this one's question; its cancel stays local.
        let (other, _other_rx) = crate::ws_outbox::channel();
        let cancel = json!({"type": "workspace.run.cancel", "requestId": ids[0]});
        assert!(!route(&hub, "two", &other, cancel.clone()));
        assert!(route(&hub, "one", &tx, cancel));
        assert_eq!(
            sent(&mut ws),
            json!({"type": "workspace.run.cancel", "requestId": ids[0]})
        );
        // A cancelled question cannot be confirmed, and it made room for a new one.
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run", "requestId": ids[0],
            "workspaceId": qualify("a", "w"), "command": "make"})
        ));
        assert_eq!(next(&mut rx)["code"], "workspace_run_failed");
        ask(&hub, &mut ws, 100);
        // The browser leaving drops every question it still had there.
        hub.unregister_runtime_connection("one");
        let mut dropped = 0;
        while let Ok(frame) = ws.try_recv() {
            let frame: Value = serde_json::from_str(&frame).unwrap();
            assert_eq!(frame["type"], "workspace.run.cancel");
            dropped += 1;
        }
        assert_eq!(dropped, RUN_MAX_WAITING);
        assert!(hub.runtime_relay.run_asks.lock().unwrap().is_empty());
    }

    /// A question still on its way when its browser leaves, gives up waiting or the hub's own timer
    /// expires is dropped at the remote at once, not when it answers (which may be after the hub
    /// forgot it), so it holds no approval nobody sees and takes no browser's place.
    #[tokio::test(start_paused = true)]
    async fn a_remote_run_question_asked_after_its_browser_left_or_gave_up_is_dropped() {
        let Remote { hub, mut ws, .. } =
            connected(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL]);
        let (tx, mut rx) = crate::ws_outbox::channel();
        let ask =
            |hub: &Arc<HubManager>, ws: &mut UnboundedReceiver<String>, conn: &str, n: usize| {
                let id = format!("00000000-0000-4000-8000-{n:012}");
                assert!(route(
                    hub,
                    conn,
                    &tx,
                    json!({"type": "workspace.run.ask", "requestId": id,
                "workspaceId": qualify("a", "w"), "command": "make"})
                ));
                assert_eq!(sent(ws)["type"], "workspace.run.ask");
                id
            };
        let asked = |hub: &Arc<HubManager>, id: &str| {
            assert!(reply(
                hub,
                "a",
                json!({"type": "workspace.run.asked", "requestId": id,
                "hostId": "local", "workspaceId": "w", "folder": "/srv/repo", "command": "make"})
            ));
        };
        let dropped = |ws: &mut UnboundedReceiver<String>, id: &str| {
            assert_eq!(
                sent(ws),
                json!({"type": "workspace.run.cancel", "requestId": id})
            );
        };
        // The browser leaves before the remote asks.
        let left = ask(&hub, &mut ws, "gone", 1);
        hub.unregister_runtime_connection("gone");
        dropped(&mut ws, &left);
        asked(&hub, &left);
        // The browser stops waiting and cancels; the remote asks afterwards.
        let given_up = ask(&hub, &mut ws, "one", 2);
        assert!(route(
            &hub,
            "one",
            &tx,
            json!({"type": "workspace.run.cancel", "requestId": given_up})
        ));
        dropped(&mut ws, &given_up);
        // The remote answers only after the hub forgot the request: nothing is left to cancel.
        hub.runtime_relay.abandoned.lock().unwrap().clear();
        let _ = hub.relay_runtime_message(
            "a",
            &serde_json::from_value(json!({"type": "workspace.run.asked", "requestId": given_up,
                "hostId": "local", "workspaceId": "w", "folder": "/srv/repo", "command": "make"}))
            .unwrap(),
        );
        assert!(ws.try_recv().is_err(), "it was cancelled once, at once");
        // The hub's own timer expires first.
        let late = ask(&hub, &mut ws, "one", 3);
        tokio::task::yield_now().await;
        tokio::time::advance(REPLY_TIMEOUT + Duration::from_secs(1)).await;
        for _ in 0..10 {
            tokio::task::yield_now().await;
        }
        assert_eq!(next(&mut rx)["code"], "remote_outcome_unknown");
        dropped(&mut ws, &late);
        asked(&hub, &late);
        assert!(ws.try_recv().is_err());
        assert!(
            rx.try_recv().is_err(),
            "no browser was shown a late question"
        );
        assert!(hub.runtime_relay.run_asks.lock().unwrap().is_empty());
        // None of them takes a place: the browser can still have every question it may wait on.
        for n in 0..RUN_MAX_WAITING {
            let id = ask(&hub, &mut ws, "one", 100 + n);
            asked(&hub, &id);
            assert_eq!(next(&mut rx)["type"], "workspace.run.asked");
        }
    }

    /// Whatever order the remote's answer, the browser's cancel, the hub's timer and the browser
    /// leaving come in, and however they interleave on their own tasks, a remote Run question is
    /// dropped at the remote exactly once and keeps no browser's place.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_remote_run_question_is_dropped_once_whatever_order_its_ends_come_in() {
        #[derive(Clone, Copy, Debug, PartialEq)]
        enum End {
            Asked,
            Cancel,
            Timeout,
            Leave,
        }
        let Remote { hub, mut ws, .. } =
            connected(&["runtime.relay.v1", "workspace.run.v2", RUN_CANCEL]);
        let (tx, _rx) = crate::ws_outbox::channel();
        let end = |hub: &Arc<HubManager>, conn: &str, id: &str, seq: u64, end: End| match end {
            End::Asked => {
                reply(
                    hub,
                    "a",
                    json!({"type": "workspace.run.asked", "requestId": id, "hostId": "local",
                        "workspaceId": "w", "folder": "/srv/repo", "command": "make"}),
                );
            }
            End::Cancel => {
                route(
                    hub,
                    conn,
                    &tx,
                    json!({"type": "workspace.run.cancel", "requestId": id}),
                );
            }
            End::Timeout => hub.expire(id.to_string(), seq),
            End::Leave => hub.unregister_runtime_connection(conn),
        };
        let ask = |hub: &Arc<HubManager>, conn: &str, id: &str| {
            assert!(route(
                hub,
                conn,
                &tx,
                json!({"type": "workspace.run.ask", "requestId": id,
                    "workspaceId": qualify("a", "w"), "command": "make"})
            ));
            hub.runtime_relay.pending.lock().unwrap()[id].seq
        };
        let check = |hub: &Arc<HubManager>, ws: &mut UnboundedReceiver<String>, id: &str, how| {
            let mut cancels = 0;
            while let Ok(frame) = ws.try_recv() {
                let frame: Value = serde_json::from_str(&frame).unwrap();
                if frame["type"] == "workspace.run.cancel" {
                    assert_eq!(frame["requestId"], id);
                    cancels += 1;
                }
            }
            assert_eq!(cancels, 1, "{how}");
            assert!(
                hub.runtime_relay.run_asks.lock().unwrap().is_empty(),
                "{how}"
            );
            assert!(
                hub.runtime_relay.pending.lock().unwrap().is_empty(),
                "{how}"
            );
            assert!(
                !hub.runtime_relay.abandoned.lock().unwrap().contains_key(id),
                "{how}"
            );
        };
        // Every order, one after another.
        let ends = [End::Asked, End::Cancel, End::Timeout, End::Leave];
        let mut orders = vec![vec![]];
        for _ in 0..ends.len() {
            orders = orders
                .into_iter()
                .flat_map(|order: Vec<End>| {
                    ends.iter()
                        .filter(|e| !order.contains(e))
                        .map(|e| [order.clone(), vec![*e]].concat())
                        .collect::<Vec<_>>()
                })
                .collect();
        }
        assert_eq!(orders.len(), 24);
        for (n, order) in orders.iter().enumerate() {
            let (conn, id) = (format!("b{n}"), format!("00000000-0000-4000-8000-{n:012}"));
            let seq = ask(&hub, &conn, &id);
            for e in order {
                end(&hub, &conn, &id, seq, *e);
            }
            check(&hub, &mut ws, &id, format!("{order:?}"));
        }
        // The answer racing each way out on its own thread.
        for departure in [End::Cancel, End::Timeout, End::Leave] {
            for n in 0..2000 {
                let (conn, id) = (format!("r{n}"), format!("00000000-0000-4000-9000-{n:012}"));
                let seq = ask(&hub, &conn, &id);
                let start = std::sync::Barrier::new(2);
                std::thread::scope(|threads| {
                    for e in [End::Asked, departure] {
                        let (hub, start, end, conn, id) = (&hub, &start, &end, &conn, &id);
                        threads.spawn(move || {
                            start.wait();
                            end(hub, conn, id, seq, e);
                        });
                    }
                });
                // Whatever stays held, its browser's other ways out still drop it once.
                end(&hub, &conn, &id, seq, End::Leave);
                check(&hub, &mut ws, &id, format!("{departure:?} race {n}"));
            }
        }
    }

    /// Each of `conns` opens a view of the remote agent terminal "t".
    fn open_agents(remote: &mut Remote, conns: [(&str, &Outbox, &mut Browser); 2]) {
        for (conn, tx, rx) in conns {
            assert!(route(
                &remote.hub,
                conn,
                tx,
                json!({"type": "agent.terminal.open", "requestId": "v",
                "sessionId": "s", "providerId": "claude", "viewId": "v", "cols": 80, "rows": 24, "hostId": "a"})
            ));
            let forwarded = sent(&mut remote.ws);
            assert!(reply(
                &remote.hub,
                "a",
                json!({"type": "agent.terminal.opened",
                "requestId": forwarded["requestId"], "terminalId": "t", "status": status(), "replay": ""})
            ));
            assert_eq!(next(rx)["terminalId"], qualify("a", "t"));
        }
    }

    /// Takes input control for `conn`; the remote, seeing one client, grants the same lease each time.
    fn take_control(remote: &mut Remote, conn: &str, tx: &Outbox, rx: &mut Browser) {
        let lease = json!({"clientId": "hub", "deviceId": "hub", "generation": 7, "acquiredAtMs": 1, "lastActivityMs": 1});
        assert!(route(
            &remote.hub,
            conn,
            tx,
            json!({"type": "agent.control.acquire", "requestId": "take",
            "sessionId": "s", "agentId": "claude", "channel": "input"})
        ));
        let acquire = sent(&mut remote.ws);
        let mut owned = status();
        owned["inputOwner"] = lease.clone();
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "agent.control", "requestId": acquire["requestId"],
            "sessionId": "s", "agentId": "claude", "channel": "input", "lease": lease, "status": owned})
        ));
        assert_eq!(next(rx)["requestId"], "take");
    }

    #[tokio::test]
    async fn a_browser_taking_control_tells_the_one_that_held_it() {
        let mut remote = relayed();
        let (one, mut one_rx) = crate::ws_outbox::channel();
        let (two, mut two_rx) = crate::ws_outbox::channel();
        open_agents(
            &mut remote,
            [("one", &one, &mut one_rx), ("two", &two, &mut two_rx)],
        );
        take_control(&mut remote, "one", &one, &mut one_rx);
        assert!(one_rx.try_recv().is_err(), "nobody held it before");

        take_control(&mut remote, "two", &two, &mut two_rx);
        let lost = next(&mut one_rx);
        assert_eq!(
            (lost["type"].as_str(), lost["hostId"].as_str()),
            (Some("agent.lifecycle.changed"), Some("a"))
        );
        assert!(lost["status"].get("inputOwner").is_none(), "{lost}");
        assert!(two_rx.try_recv().is_err());
        // Taking it again from the same browser tells no one.
        take_control(&mut remote, "two", &two, &mut two_rx);
        assert!(one_rx.try_recv().is_err());
    }

    #[tokio::test]
    async fn what_a_late_reply_opens_or_grants_for_a_browser_that_left_is_released() {
        let mut remote = relayed();
        let (one, mut one_rx) = crate::ws_outbox::channel();
        let (two, mut two_rx) = crate::ws_outbox::channel();
        let (three, mut three_rx) = crate::ws_outbox::channel();
        // A shell open, and a control taken, whose browser leaves before the remote answers.
        assert!(route(
            &remote.hub,
            "one",
            &one,
            json!({"type": "terminal.open", "requestId": "open",
            "sessionId": "s", "paneId": "p", "viewId": "v", "cols": 80, "rows": 24, "hostId": "a"})
        ));
        let open = sent(&mut remote.ws);
        assert!(route(
            &remote.hub,
            "one",
            &one,
            json!({"type": "agent.control.acquire", "requestId": "take",
            "sessionId": "s", "agentId": "claude", "channel": "input"})
        ));
        let acquire = sent(&mut remote.ws);
        remote.hub.unregister_all_for_connection("one");
        assert!(remote.ws.try_recv().is_err(), "nothing was held yet");

        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "terminal.opened",
            "requestId": open["requestId"], "terminal": shell("t"), "replay": ""})
        ));
        let release = sent(&mut remote.ws);
        assert_eq!(
            (
                release["type"].as_str(),
                release["terminalId"].as_str(),
                release["viewId"].as_str()
            ),
            (Some("terminal.release"), Some("t"), open["viewId"].as_str())
        );
        let lease = json!({"clientId": "hub", "deviceId": "hub", "generation": 7, "acquiredAtMs": 1, "lastActivityMs": 1});
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "agent.control", "requestId": acquire["requestId"],
            "sessionId": "s", "agentId": "claude", "channel": "input", "lease": lease})
        ));
        let release = sent(&mut remote.ws);
        assert_eq!(
            (release["type"].as_str(), release["generation"].as_u64()),
            (Some("agent.control.release"), Some(7))
        );
        assert!(one_rx.try_recv().is_err());
        assert!(remote.hub.runtime_relay.views.lock().unwrap().is_empty());

        // A lease another browser here holds is the same lease at the remote: a late grant leaves it.
        open_agents(
            &mut remote,
            [("two", &two, &mut two_rx), ("three", &three, &mut three_rx)],
        );
        take_control(&mut remote, "two", &two, &mut two_rx);
        assert!(route(
            &remote.hub,
            "three",
            &three,
            json!({"type": "agent.control.acquire", "requestId": "take",
            "sessionId": "s", "agentId": "claude", "channel": "input"})
        ));
        let acquire = sent(&mut remote.ws);
        remote.hub.unregister_all_for_connection("three");
        while remote.ws.try_recv().is_ok() {}
        assert!(reply(
            &remote.hub,
            "a",
            json!({"type": "agent.control", "requestId": acquire["requestId"],
            "sessionId": "s", "agentId": "claude", "channel": "input", "lease": lease})
        ));
        assert!(remote.ws.try_recv().is_err(), "the held lease was released");
    }

    #[tokio::test]
    async fn a_host_going_away_answers_its_workspace_and_runtime_requests_at_once() {
        let remote = connected(&["runtime.relay.v1", "fs.read"]);
        let (tx, mut rx) = crate::ws_outbox::channel();
        let read = json!({"type": "fs.read", "requestId": "read", "workspaceId": qualify("a", "w"), "path": "f"});
        let message = serde_json::from_value(read.clone()).unwrap();
        assert!(remote
            .hub
            .route_workspace_request("one", &tx, &message, &read.to_string()));
        assert!(route(
            &remote.hub,
            "one",
            &tx,
            json!({"type": "terminal.list", "requestId": "list", "sessionId": "s", "hostId": "a"})
        ));
        remote.hub.connection_gone("a");
        let mut answered: Vec<(Value, Value)> = Vec::new();
        while let Ok((text, _)) = rx.try_recv() {
            let message: Value = serde_json::from_str(&text).unwrap();
            answered.push((message["requestId"].clone(), message["code"].clone()));
        }
        answered.sort_by_key(|(id, _)| id.to_string());
        assert_eq!(
            answered,
            [
                (json!("list"), json!("remote_outcome_unknown")),
                (json!("read"), json!("remote_outcome_unknown")),
            ]
        );
        assert!(!remote.hub.forward("a", "{}"));
    }

    #[tokio::test]
    async fn input_is_written_before_a_frame_queued_after_it() {
        let budget = Arc::new(Semaphore::new(64));
        // Unordered, a select would pick either about half the time.
        for _ in 0..32 {
            let (frames_tx, mut frames) = tokio::sync::mpsc::unbounded_channel();
            let (input_tx, mut input) = tokio::sync::mpsc::unbounded_channel();
            input_tx
                .send((
                    "key".to_string(),
                    budget.clone().try_acquire_owned().unwrap(),
                ))
                .unwrap();
            frames_tx.send("close".to_string()).unwrap();
            let (first, held) = next_outgoing(&mut frames, &mut input).await.unwrap();
            assert_eq!((first.as_str(), held.is_some()), ("key", true));
            assert_eq!(
                next_outgoing(&mut frames, &mut input).await.unwrap().0,
                "close"
            );
        }
    }
}
