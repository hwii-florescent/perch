//! The person's side of agent consent (`crate::agent_consent`, capability `agent.consent.v1`): which connections
//! show cards and bars, their answers and Stop, the cards' expiry, and the end of a run's grants when its token ends
//! (exit or relaunch, `agent_identity.rs`). A verb that needs the person waits here ([`ensure`]) for at most
//! `CARD_TTL`, and never when no viewer can show the card (`no_window_to_ask`). A phone neither watches nor answers
//! (as the owner chose for computer use; whether a phone may answer the browser's cards is still open).

use super::*;
use crate::agent_consent::{self as rules, Decision, Outcome, Question, Who};
use crate::agent_identity::AgentIdentity;
use crate::browser_agent::Refusal;
use std::sync::atomic::{AtomicUsize, Ordering};

/// The grants and cards, and how many connections show them.
#[derive(Default)]
pub(super) struct Consent {
    pub(super) table: rules::Consents,
    viewers: AtomicUsize,
}

impl Consent {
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

/// Whether `state` is a viewer that may answer: it watches, and it is not a phone.
fn answers(state: &ConnState) -> bool {
    !state.phone && state.consent_subscribed.load(Ordering::SeqCst)
}

/// `agent.consent.watch`: this connection shows cards; it is told what waits and what is granted.
pub(super) fn handle_watch(state: &Arc<ConnState>) {
    if state.phone {
        return;
    }
    if !state.consent_subscribed.swap(true, Ordering::SeqCst) {
        state.app.consent.viewers.fetch_add(1, Ordering::SeqCst);
    }
    for message in state.app.consent.table.current() {
        let _ = state.out_tx.send(message);
    }
}

/// The person answered a card on this viewer.
pub(super) fn handle_answer(state: &Arc<ConnState>, request_id: String, answer: String) {
    if !answers(state) {
        return;
    }
    let allow = match answer.as_str() {
        "allow" => true,
        "not_now" => false,
        _ => return,
    };
    let waiting = state.app.consent.table.waiting_sessions();
    let told = state
        .app
        .consent
        .table
        .answer(&request_id, allow, now_millis());
    tell(&state.app.hub.hub_events_tx, told);
    sessions_changed(&state.app, &waiting);
}

/// Stop on an agent bar: the run's grants end at once (every run's, without a session).
pub(super) fn handle_revoke(state: &Arc<ConnState>, session_id: Option<String>) {
    if !answers(state) {
        return;
    }
    let waiting = state.app.consent.table.waiting_sessions();
    let told = state.app.consent.table.stop(session_id.as_deref());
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
