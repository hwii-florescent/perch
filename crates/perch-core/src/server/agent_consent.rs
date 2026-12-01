//! The person's side of agent consent (`crate::agent_consent`, capability `agent.consent.v1`): which connections
//! show cards and bars, their answers and Stop, the cards' expiry, and the end of a run's grants when its token ends
//! (exit or relaunch, `agent_identity.rs`). A verb that needs the person waits here ([`ensure`]) for at most
//! `CARD_TTL`, and never when no viewer can show the card (`no_window_to_ask`). Only the signed Perch app watches and
//! answers (DECISIONS 2026-12-01): the core checks the code signature of the process at the other end of a connection
//! (`crate::peer_signature`) before it shows it a card or takes its Allow, Not now or Stop; a token is not enough. A
//! phone neither watches nor answers yet (DECISIONS 2026-12-01 lets it answer; that is the phone's own phase).
//! ponytail: a window counts as a viewer only once its check ends (about a second after it connects); a verb that
//! needs a card meanwhile is refused `no_window_to_ask`, and the agent asks again.

use super::*;
use crate::agent_consent::{self as rules, Decision, Outcome, Question, Who};
use crate::agent_identity::AgentIdentity;
use crate::browser_agent::Refusal;
use std::sync::atomic::{AtomicUsize, Ordering};

/// The grants and cards, how many connections show them, and the signature a connection's process needs to.
#[derive(Default)]
pub(super) struct Consent {
    pub(super) table: rules::Consents,
    viewers: AtomicUsize,
    requirement: std::sync::OnceLock<String>,
}

impl Consent {
    /// The designated requirement of the app bundle this core runs from (`crate::peer_signature`), kept once read: at
    /// boot, so a bundle changed later does not change it. A read that failed is tried again on the next message.
    pub(super) fn requirement(&self) -> Option<String> {
        if let Some(known) = self.requirement.get() {
            return Some(known.clone());
        }
        let read = std::env::current_exe()
            .ok()
            .and_then(|exe| crate::peer_signature::bundle_requirement(&exe))?;
        Some(self.requirement.get_or_init(|| read).clone())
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

/// What a viewer said of agent consent.
pub(super) enum Said {
    /// `agent.consent.watch`: it shows cards; it is told what waits and what is granted.
    Watch,
    /// The person answered a card on it.
    Answer { request_id: String, answer: String },
    /// Stop on an agent bar: the run's grants end at once (every run's, without a session).
    Revoke { session_id: Option<String> },
}

/// Carry out what `state` said, in the order it said it, once the core knows its process is the signed Perch app
/// ([`signed_app`]); from anything else, a phone included, it is ignored (DECISIONS 2026-12-01).
pub(super) fn heard(state: &Arc<ConnState>, said: Said) {
    if state.phone {
        return;
    }
    // Each message is checked in turn (two `lsof` runs): past a few waiting, more are dropped, not queued.
    if state.consent_queued.fetch_add(1, Ordering::SeqCst) >= QUEUED {
        state.consent_queued.fetch_sub(1, Ordering::SeqCst);
        return;
    }
    // An answer counts from when it came, not from when its sender was checked.
    let at = now_millis();
    let (done, turn) = tokio::sync::oneshot::channel::<()>();
    let before = state.consent_turn.lock().unwrap().replace(turn);
    let state = state.clone();
    tokio::spawn(async move {
        if let Some(before) = before {
            let _ = before.await;
        }
        if signed_app(&state).await {
            match said {
                Said::Watch => watch(&state),
                Said::Answer { request_id, answer } => {
                    answer_card(&state, &request_id, &answer, at)
                }
                Said::Revoke { session_id } => revoke(&state, session_id.as_deref()),
            }
        }
        state.consent_queued.fetch_sub(1, Ordering::SeqCst);
        drop(done);
    });
}

/// Consent messages one connection may have waiting for their check.
const QUEUED: usize = 8;

/// Whether the process at the other end of `state` is the signed Perch app (`crate::peer_signature`), checked for
/// every message: the processes holding a connection can change. A core outside a signed app bundle has no
/// requirement, and nobody passes.
async fn signed_app(state: &Arc<ConnState>) -> bool {
    let (app, peer) = (state.app.clone(), state.peer);
    let signed = tokio::task::spawn_blocking(move || {
        app.consent
            .requirement()
            .is_some_and(|requirement| crate::peer_signature::signed(peer, &requirement))
    })
    .await
    .unwrap_or(false);
    if !signed && !state.consent_refused.swap(true, Ordering::SeqCst) {
        eprintln!(
            "perch-core: the connection from {peer} is not the signed Perch app, so it is shown no consent card and \
             its answers are ignored"
        );
    }
    signed
}

fn watch(state: &Arc<ConnState>) {
    // A connection that closed while it was checked is no viewer (`forget` ran first).
    let gone = state.consent_gone.lock().unwrap();
    if *gone {
        return;
    }
    if !state.consent_subscribed.swap(true, Ordering::SeqCst) {
        state.app.consent.viewers.fetch_add(1, Ordering::SeqCst);
    }
    drop(gone);
    for message in state.app.consent.table.current() {
        let _ = state.out_tx.send(message);
    }
}

/// The person answered a card on a viewer (one that watches).
fn answer_card(state: &Arc<ConnState>, request_id: &str, answer: &str, at: u64) {
    if !state.consent_subscribed.load(Ordering::SeqCst) {
        return;
    }
    let allow = match answer {
        "allow" => true,
        "not_now" => false,
        _ => return,
    };
    let waiting = state.app.consent.table.waiting_sessions();
    let told = state.app.consent.table.answer(request_id, allow, at);
    tell(&state.app.hub.hub_events_tx, told);
    sessions_changed(&state.app, &waiting);
}

/// Stop on a viewer's agent bar.
fn revoke(state: &Arc<ConnState>, session_id: Option<&str>) {
    if !state.consent_subscribed.load(Ordering::SeqCst) {
        return;
    }
    let waiting = state.app.consent.table.waiting_sessions();
    let told = state.app.consent.table.stop(session_id);
    tell(&state.app.hub.hub_events_tx, told);
    sessions_changed(&state.app, &waiting);
}

/// `agent.consent.*` goes only to a connection that shows cards; an older client never asked and is sent nothing new.
pub(super) fn held_back(msg: &ServerMessage, subscribed: bool) -> bool {
    matches!(
        msg,
        ServerMessage::AgentConsentRequest { .. }
            | ServerMessage::AgentConsentClosed { .. }
            | ServerMessage::AgentConsentGrants { .. }
    ) && !subscribed
}

/// The connection closed.
pub(super) fn forget(state: &ConnState) {
    *state.consent_gone.lock().unwrap() = true;
    if state.consent_subscribed.swap(false, Ordering::SeqCst) {
        state.app.consent.viewers.fetch_sub(1, Ordering::SeqCst);
    }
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
