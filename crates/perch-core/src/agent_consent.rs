//! One consent system for what agents do on the person's behalf (DECISIONS 2026-11-30): browser pages now
//! (`browser_agent`), and apps on this Mac later (computer use adds an app target and a foreground class to these same
//! rules, cards and grants instead of building a second engine). The pure rules ([`decide`]) and the table of grants and
//! waiting cards ([`Consents`]), with no database, process or socket: `server/agent_consent.rs` broadcasts the cards,
//! takes the answers and ends the grants of runs that ended.
//!
//! A grant belongs to one agent run (its token's incarnation, `agent_identity.rs`) and ends with it, or at once when
//! the person presses Stop. A card names the agent, the workspace, what it would reach and why, waits at most
//! [`CARD_TTL`], and is answered once: the first answer from any viewer that shows cards wins and closes it everywhere.
//! The card and the agent bar are drawn by the host, never by a screen a person can clone (DECISIONS 2026-11-30).

use crate::agent_identity::AgentIdentity;
use crate::browser_agent::Refusal;
use crate::protocol::{ConsentGrant, ConsentTarget, ServerMessage};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::oneshot;

/// The capability of a core that asks the person through `agent.consent.request` and takes the answers.
pub const CAPABILITY: &str = "agent.consent.v1";

/// The consent socket's file in the core's daemon directory, beside `core.json`: the only way a window shows and
/// answers cards (`server/agent_consent.rs`, `listen`).
pub const SOCKET: &str = "consent.sock";
/// How long a card waits for the person; past it the verb answers `not_answered`.
pub const CARD_TTL: Duration = Duration::from_secs(120);

/// What a verb does, as consent sees it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Class {
    /// Reads a page: its elements, text, picture, console or requests.
    Observe,
    /// Changes a page: navigates, clicks, types.
    Act,
    /// Puts one of the person's files into a page: asked every time.
    Upload,
    /// Takes a picture or PDF of a page that is not local: Perch's script cannot find everything on it that it keeps
    /// from the agent (a frame or secret field in a closed shadow root), so it is asked once per run for that site
    /// (DECISIONS 2026-12-01).
    Pictures,
}

impl Class {
    pub fn name(self) -> &'static str {
        match self {
            Class::Observe => "observe",
            Class::Act => "act",
            Class::Upload => "upload",
            Class::Pictures => "pictures",
        }
    }
}

/// What a verb reaches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Target {
    /// A browser page of the agent's own workspace, by its origin. `local`: a loopback page (`localhost`,
    /// `*.localhost`, `127.0.0.0/8`, `::1`).
    Page { origin: String, local: bool },
}

impl Target {
    /// A page by its address; `None` for one without a web origin (a blank page).
    pub fn page(url: &str) -> Option<Target> {
        Some(Target::Page {
            origin: crate::browser_agent::origin(url)?,
            local: crate::browser_agent::is_loopback(url),
        })
    }

    /// The grant that covers it.
    pub fn grant(&self) -> Grant {
        match self {
            Target::Page { local: true, .. } => Grant::LocalPages,
            Target::Page { origin, .. } => Grant::Origin(origin.clone()),
        }
    }
}

/// Whether `grants` let a run read and act on the page at `url`.
pub fn covers(grants: &BTreeSet<Grant>, url: &str) -> bool {
    Target::page(url).is_some_and(|target| grants.contains(&target.grant()))
}

/// The kind of field a verb types into.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Field {
    /// No field, or an ordinary one.
    Plain,
    /// A password, credit-card or one-time-code field.
    Secret,
}

/// What a run may do without asking again.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Grant {
    /// Every loopback page of the run's workspace.
    LocalPages,
    /// Every page of one origin (`https://example.com`) in the run's workspace.
    Origin(String),
    /// Pictures and PDFs of that origin's pages, which Perch cannot fully check ([`Class::Pictures`]).
    /// It reaches no page by itself: [`covers`] never counts it.
    Pictures(String),
}

impl Grant {
    /// As the wire names it.
    pub fn target(&self) -> ConsentTarget {
        match self {
            Grant::LocalPages => ConsentTarget {
                kind: "local_pages".into(),
                origin: None,
                file: None,
            },
            Grant::Origin(origin) => ConsentTarget {
                kind: "origin".into(),
                origin: Some(origin.clone()),
                file: None,
            },
            Grant::Pictures(origin) => ConsentTarget {
                kind: "pictures".into(),
                origin: Some(origin.clone()),
                file: None,
            },
        }
    }
}

/// Who asks: the agent's name and its workspace's, as the card shows them.
#[derive(Clone, Copy, Debug)]
pub struct Who<'a> {
    pub agent: &'a str,
    pub workspace: &'a str,
}

/// The words of a card, and what an Allow grants (nothing for an upload, which asks every time).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Card {
    pub target: ConsentTarget,
    pub title: String,
    pub detail: String,
    pub allow: String,
    pub grant: Option<Grant>,
}

/// What [`decide`] says.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Ask(Card),
    Refuse(Refusal),
}

/// One verb's question to the rules.
#[derive(Clone, Copy, Debug)]
pub struct Question<'a> {
    pub class: Class,
    pub target: &'a Target,
    pub field: Field,
    /// The file an upload puts into the page, by name.
    pub file: Option<&'a str>,
}

/// The rules (plan "Consent model"): a loopback page of the agent's workspace needs one grant per run for all of
/// them; any other origin is asked once per run, reads and actions alike; an upload asks every time, naming the file
/// and the origin; a picture or PDF of a page that is not local, which Perch cannot fully check, is asked once per run
/// for that site; typing into a password, card or one-time-code field is allowed only on loopback
/// pages (test logins on a dev server). Script evaluation, cookies, storage, the clipboard, credentials, headers, `file:` pages and other
/// workspaces' pages are not verbs at all, so nothing here can grant them.
pub fn decide(question: Question, grants: &BTreeSet<Grant>, who: Who) -> Decision {
    let Target::Page { origin, local } = question.target;
    let Who { agent, workspace } = who;
    if question.field == Field::Secret && !*local {
        return Decision::Refuse(Refusal::new(
            "secret_field",
            "that is a password, card or one-time-code field: an agent types into one only on a local page (localhost, 127.0.0.1 or ::1)",
        ));
    }
    if question.class == Class::Upload {
        let file = question.file.unwrap_or("a file");
        return Decision::Ask(Card {
            target: ConsentTarget {
                kind: "upload".into(),
                origin: Some(origin.clone()),
                file: Some(file.to_string()),
            },
            title: format!("Let {agent} upload \"{file}\" to {origin}?"),
            detail: format!(
                "{agent} in {workspace} wants to put this file from the workspace into a page of {origin}. Perch asks for every upload."
            ),
            allow: "Upload this file".into(),
            grant: None,
        });
    }
    if question.class == Class::Pictures {
        // A local page is pictured as before.
        let grant = Grant::Pictures(origin.clone());
        if *local || grants.contains(&grant) {
            return Decision::Allow;
        }
        return Decision::Ask(Card {
            target: grant.target(),
            title: format!("Let {agent} take pictures of {origin}?"),
            detail: format!(
                "{agent} in {workspace} wants a picture or PDF of a page of {origin}. Perch cannot check everything on a site that is not local: a part closed to its script may show another site or a password or card field. Allowing lets it take pictures and PDFs of that site's pages until this run ends."
            ),
            allow: "Allow pictures for this run".into(),
            grant: Some(grant),
        });
    }
    let grant = question.target.grant();
    if grants.contains(&grant) {
        return Decision::Allow;
    }
    let wants = match question.class {
        Class::Observe => "read",
        _ => "act in",
    };
    Decision::Ask(if *local {
        Card {
            target: grant.target(),
            title: format!("Let {agent} use browser pages in {workspace}?"),
            detail: format!(
                "{agent} wants to {wants} a local page ({origin}). Allowing lets it read and act in the local pages of this workspace (localhost, 127.0.0.1, ::1) until this run ends; any other site asks again."
            ),
            allow: "Allow local pages".into(),
            grant: Some(grant),
        }
    } else {
        Card {
            target: grant.target(),
            title: format!("Let {agent} use {origin}?"),
            detail: format!(
                "{agent} in {workspace} wants to {wants} a page of {origin}. Allowing lets it read and act in that site's pages of this workspace until this run ends, signed in as you wherever you are signed in."
            ),
            allow: "Allow for this run".into(),
            grant: Some(grant),
        }
    })
}

/// How a card ended, for the verb that waited on it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Allowed,
    NotNow,
    NotAnswered,
    /// The person pressed Stop, or the run ended.
    Stopped,
}

impl Outcome {
    pub fn name(self) -> &'static str {
        match self {
            Outcome::Allowed => "allowed",
            Outcome::NotNow => "not_now",
            Outcome::NotAnswered => "not_answered",
            Outcome::Stopped => "stopped",
        }
    }

    /// What the agent is told when it is not [`Outcome::Allowed`].
    pub fn refusal(self) -> Refusal {
        match self {
            Outcome::Allowed => Refusal::new("allowed", "the person allowed it"),
            Outcome::NotNow => Refusal::new(
                "not_allowed",
                "the person chose Not now: nothing was done. Do not ask again in a loop; tell the person what you need instead",
            ),
            Outcome::NotAnswered => Refusal::new(
                "not_answered",
                "the person did not answer within 2 minutes: nothing was done",
            ),
            Outcome::Stopped => Refusal::new(
                "stopped",
                "the person stopped this run's use of the browser (or the run ended): nothing more was done",
            ),
        }
    }
}

struct Run {
    session_id: String,
    agent: String,
    workspace_id: String,
    grants: BTreeMap<Grant, u64>,
}

struct Waiting {
    incarnation: String,
    /// The window holding the page it is about: only that window shows the card, so the Allow is given where the
    /// page is (`None`: every viewer).
    window: Option<String>,
    session_id: String,
    agent: String,
    workspace_id: String,
    class: Class,
    card: Card,
    expires_at: u64,
    waiters: Vec<oneshot::Sender<Outcome>>,
}

#[derive(Default)]
struct Inner {
    /// By incarnation.
    runs: HashMap<String, Run>,
    /// Cards waiting for the person, by request id.
    cards: HashMap<String, Waiting>,
    /// How often each run was stopped or ended (by incarnation): an action keeps the count it began with, so an
    /// approval given before a Stop never comes back with a later grant.
    stops: HashMap<String, u64>,
}

/// A verb waiting on a card.
pub struct Asked {
    pub request_id: String,
    pub answer: oneshot::Receiver<Outcome>,
    /// The card to show, when this verb opened it (a verb that joins a waiting card has none).
    pub card: Option<ServerMessage>,
}

/// Every run's grants and every card waiting for the person.
#[derive(Default)]
pub struct Consents(Mutex<Inner>);

impl Consents {
    /// What `incarnation` may do without asking.
    pub fn grants(&self, incarnation: &str) -> BTreeSet<Grant> {
        self.0
            .lock()
            .unwrap()
            .runs
            .get(incarnation)
            .map(|run| run.grants.keys().cloned().collect())
            .unwrap_or_default()
    }

    /// Asks the person `card` for `identity`'s run. A card for the same grant already waiting for this run is joined,
    /// not shown twice; an upload always gets its own.
    pub fn ask(
        &self,
        identity: &AgentIdentity,
        class: Class,
        card: Card,
        window: Option<&str>,
        now: u64,
    ) -> Asked {
        let (reply, answer) = oneshot::channel();
        let mut inner = self.0.lock().unwrap();
        if card.grant.is_some() {
            if let Some((id, waiting)) = inner.cards.iter_mut().find(|(_, waiting)| {
                waiting.incarnation == identity.incarnation && waiting.card.grant == card.grant
            }) {
                waiting.waiters.push(reply);
                // The same question about a page in another window, or about none: one card, shown in every window.
                let widened = waiting.window.is_some() && waiting.window.as_deref() != window;
                if widened {
                    waiting.window = None;
                }
                return Asked {
                    request_id: id.clone(),
                    answer,
                    card: widened.then(|| request_message(id, waiting)),
                };
            }
        }
        let request_id = uuid::Uuid::new_v4().to_string();
        let waiting = Waiting {
            incarnation: identity.incarnation.clone(),
            window: window.map(str::to_string),
            session_id: identity.session_id.clone(),
            agent: identity.provider_id.clone(),
            workspace_id: identity.workspace_id.clone(),
            class,
            card,
            expires_at: now + CARD_TTL.as_millis() as u64,
            waiters: vec![reply],
        };
        let message = request_message(&request_id, &waiting);
        inner.cards.insert(request_id.clone(), waiting);
        Asked {
            request_id,
            answer,
            card: Some(message),
        }
    }

    /// The person's answer to card `request_id`: the first wins; a later one, or one for a card that is gone, does
    /// nothing. What to broadcast: the card closed, and the grants when an Allow added one.
    pub fn answer(&self, request_id: &str, allow: bool, now: u64) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        let Some(waiting) = inner.cards.remove(request_id) else {
            return Vec::new();
        };
        // An answer after the card's time is up (before its timer closed it) grants nothing.
        let outcome = if now >= waiting.expires_at {
            Outcome::NotAnswered
        } else if allow {
            Outcome::Allowed
        } else {
            Outcome::NotNow
        };
        let mut out = vec![closed(request_id, outcome)];
        if let (Outcome::Allowed, Some(grant)) = (outcome, waiting.card.grant.clone()) {
            inner
                .runs
                .entry(waiting.incarnation.clone())
                .or_insert_with(|| Run {
                    session_id: waiting.session_id.clone(),
                    agent: waiting.agent.clone(),
                    workspace_id: waiting.workspace_id.clone(),
                    grants: BTreeMap::new(),
                })
                .grants
                .entry(grant)
                .or_insert(now);
            out.push(grants_message(&inner));
        }
        for waiter in waiting.waiters {
            let _ = waiter.send(outcome);
        }
        out
    }

    /// Forgets what of `incarnation`'s grants reaches the page at `url`: its site, local pages, pictures of its site. A
    /// window answered that the person gave no Allow in it for that (`no_window_grant`), so the agent's next try asks
    /// the person again. What to broadcast: the grants, when one went.
    pub fn forget(&self, incarnation: &str, url: &str) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        let site = crate::browser_agent::origin(url);
        let Some(run) = inner.runs.get_mut(incarnation) else {
            return Vec::new();
        };
        let before = run.grants.len();
        run.grants.retain(|grant, _| {
            let pictures = matches!(grant, Grant::Pictures(of) if Some(of) == site.as_ref());
            !(pictures || covers(&BTreeSet::from([grant.clone()]), url))
        });
        if run.grants.len() == before {
            return Vec::new();
        }
        vec![grants_message(&inner)]
    }

    /// Card `request_id`'s time is up: it closes, and whoever still waits on it hears `not_answered`.
    pub fn expire(&self, request_id: &str) -> Vec<ServerMessage> {
        self.end(request_id, Outcome::NotAnswered)
    }

    /// A verb waiting on `request_id` went away (its agent's request was dropped). A card nobody waits on any more
    /// closes, so it never outlives the verbs that asked.
    pub fn abandon(&self, request_id: &str) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        let Some(waiting) = inner.cards.get_mut(request_id) else {
            return Vec::new();
        };
        waiting.waiters.retain(|waiter| !waiter.is_closed());
        if !waiting.waiters.is_empty() {
            return Vec::new();
        }
        inner.cards.remove(request_id);
        vec![closed(request_id, Outcome::NotAnswered)]
    }

    fn end(&self, request_id: &str, outcome: Outcome) -> Vec<ServerMessage> {
        let Some(waiting) = self.0.lock().unwrap().cards.remove(request_id) else {
            return Vec::new();
        };
        for waiter in waiting.waiters {
            let _ = waiter.send(outcome);
        }
        vec![closed(request_id, outcome)]
    }

    /// Stop: every grant of the runs of `session` (of every run, without one) ends at once, and their waiting cards
    /// close. What to broadcast.
    pub fn stop(&self, session: Option<&str>) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        let hit = |id: &str| session.is_none_or(|session| session == id);
        let ended: Vec<String> = inner
            .runs
            .iter()
            .filter(|(_, run)| hit(&run.session_id))
            .map(|(incarnation, _)| incarnation.clone())
            .chain(
                inner
                    .cards
                    .values()
                    .filter(|waiting| hit(&waiting.session_id))
                    .map(|waiting| waiting.incarnation.clone()),
            )
            .collect();
        for incarnation in ended {
            *inner.stops.entry(incarnation).or_default() += 1;
        }
        inner.runs.retain(|_, run| !hit(&run.session_id));
        let stopped: Vec<String> = inner
            .cards
            .iter()
            .filter(|(_, waiting)| hit(&waiting.session_id))
            .map(|(id, _)| id.clone())
            .collect();
        let mut out = Vec::new();
        for id in stopped {
            if let Some(waiting) = inner.cards.remove(&id) {
                for waiter in waiting.waiters {
                    let _ = waiter.send(Outcome::Stopped);
                }
                out.push(closed(&id, Outcome::Stopped));
            }
        }
        // Always, changed or not: a window takes the grants after its Stop as the core's answer to it.
        out.push(grants_message(&inner));
        out
    }

    /// Keeps only the grants and cards of runs in `live` (incarnations whose token still opens `/agent`): a run that
    /// exited or was relaunched loses everything it was given. What to broadcast.
    pub fn retain_runs(&self, live: &HashSet<String>) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        // An ended run's count goes: nothing of it is sent again, as each send also checks that its token still works.
        inner
            .stops
            .retain(|incarnation, _| live.contains(incarnation));
        let before = inner.runs.len();
        inner
            .runs
            .retain(|incarnation, _| live.contains(incarnation));
        let ended: Vec<String> = inner
            .cards
            .iter()
            .filter(|(_, waiting)| !live.contains(&waiting.incarnation))
            .map(|(id, _)| id.clone())
            .collect();
        let mut out = Vec::new();
        for id in ended {
            if let Some(waiting) = inner.cards.remove(&id) {
                for waiter in waiting.waiters {
                    let _ = waiter.send(Outcome::Stopped);
                }
                out.push(closed(&id, Outcome::Stopped));
            }
        }
        if inner.runs.len() != before {
            out.push(grants_message(&inner));
        }
        out
    }

    /// How often run `incarnation` was stopped or ended so far.
    pub fn stops(&self, incarnation: &str) -> u64 {
        self.0
            .lock()
            .unwrap()
            .stops
            .get(incarnation)
            .copied()
            .unwrap_or(0)
    }

    /// Whether nothing is granted or waiting (then nothing needs checking).
    pub fn is_empty(&self) -> bool {
        let inner = self.0.lock().unwrap();
        inner.runs.is_empty() && inner.cards.is_empty()
    }

    /// The incarnations with a grant or a waiting card.
    pub fn incarnations(&self) -> HashSet<String> {
        let inner = self.0.lock().unwrap();
        inner
            .runs
            .keys()
            .cloned()
            .chain(inner.cards.values().map(|w| w.incarnation.clone()))
            .collect()
    }

    /// For a viewer that starts showing cards: every waiting card, then the grants.
    pub fn current(&self, viewer: &str) -> Vec<ServerMessage> {
        let inner = self.0.lock().unwrap();
        let mut cards: Vec<(&String, &Waiting)> = inner
            .cards
            .iter()
            .filter(|(_, waiting)| shown_in(waiting, viewer))
            .collect();
        cards.sort_by_key(|(_, waiting)| waiting.expires_at);
        cards
            .into_iter()
            .map(|(id, waiting)| request_message(id, waiting))
            .chain(std::iter::once(grants_message(&inner)))
            .collect()
    }

    /// Whether viewer `viewer` is shown `message`: a card only by the window it is for (or every viewer).
    pub fn shown_to(&self, message: &ServerMessage, viewer: &str) -> bool {
        match message {
            ServerMessage::AgentConsentRequest { request_id, .. } => self
                .0
                .lock()
                .unwrap()
                .cards
                .get(request_id)
                .is_some_and(|waiting| shown_in(waiting, viewer)),
            _ => true,
        }
    }

    /// Window `viewer`'s link closed: its cards show in every window from now on (it may come back under another
    /// name), as these messages say again.
    pub fn unpin(&self, viewer: &str) -> Vec<ServerMessage> {
        let mut inner = self.0.lock().unwrap();
        inner
            .cards
            .iter_mut()
            .filter(|(_, waiting)| waiting.window.as_deref() == Some(viewer))
            .map(|(id, waiting)| {
                waiting.window = None;
                request_message(id, waiting)
            })
            .collect()
    }

    /// The sessions whose agent waits on the person's answer to a card.
    pub fn waiting_sessions(&self) -> HashSet<String> {
        self.0
            .lock()
            .unwrap()
            .cards
            .values()
            .map(|waiting| waiting.session_id.clone())
            .collect()
    }
}

fn request_message(request_id: &str, waiting: &Waiting) -> ServerMessage {
    ServerMessage::AgentConsentRequest {
        request_id: request_id.to_string(),
        session_id: waiting.session_id.clone(),
        agent: waiting.agent.clone(),
        workspace_id: waiting.workspace_id.clone(),
        target: waiting.card.target.clone(),
        class: waiting.class.name().to_string(),
        title: waiting.card.title.clone(),
        detail: waiting.card.detail.clone(),
        allow_label: waiting.card.allow.clone(),
        expires_at: waiting.expires_at,
    }
}

fn closed(request_id: &str, outcome: Outcome) -> ServerMessage {
    ServerMessage::AgentConsentClosed {
        request_id: request_id.to_string(),
        outcome: outcome.name().to_string(),
    }
}

fn shown_in(waiting: &Waiting, viewer: &str) -> bool {
    waiting
        .window
        .as_deref()
        .is_none_or(|window| window == viewer)
}

fn grants_message(inner: &Inner) -> ServerMessage {
    let mut grants: Vec<ConsentGrant> = inner
        .runs
        .values()
        .flat_map(|run| {
            run.grants.iter().map(|(grant, since)| ConsentGrant {
                session_id: run.session_id.clone(),
                agent: run.agent.clone(),
                workspace_id: run.workspace_id.clone(),
                target: grant.target(),
                since: *since,
            })
        })
        .collect();
    grants.sort_by(|a, b| (a.since, &a.session_id).cmp(&(b.since, &b.session_id)));
    ServerMessage::AgentConsentGrants { grants }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WHO: Who = Who {
        agent: "Claude",
        workspace: "demo",
    };

    fn page(origin: &str, local: bool) -> Target {
        Target::Page {
            origin: origin.into(),
            local,
        }
    }

    fn identity(session: &str, incarnation: &str) -> AgentIdentity {
        AgentIdentity {
            workspace_id: "w1".into(),
            session_id: session.into(),
            provider_id: "claude".into(),
            incarnation: incarnation.into(),
        }
    }

    #[test]
    fn a_card_about_a_page_shows_only_in_the_window_holding_it() {
        let table = Consents::default();
        let run = identity("s1", "i1");
        let card = |grant| Card {
            title: "t".into(),
            detail: "d".into(),
            allow: "Allow".into(),
            target: ConsentTarget {
                kind: "local_pages".into(),
                origin: None,
                file: None,
            },
            grant,
        };
        let here = table.ask(
            &run,
            Class::Act,
            card(Some(Grant::LocalPages)),
            Some("A"),
            0,
        );
        let anywhere = table.ask(&run, Class::Act, card(None), None, 0);
        let message = here.card.unwrap();
        assert!(table.shown_to(&message, "A"));
        assert!(
            !table.shown_to(&message, "B"),
            "another window never shows it"
        );
        assert!(table.shown_to(&anywhere.card.unwrap(), "B"));
        assert_eq!(table.current("A").len(), 3);
        assert_eq!(
            table.current("B").len(),
            2,
            "B's: the card for any window and the grants"
        );
        // The same question for a page in another window joins it, and the card shows in every window.
        let there = table.ask(
            &run,
            Class::Act,
            card(Some(Grant::LocalPages)),
            Some("B"),
            0,
        );
        assert_eq!(there.request_id, here.request_id);
        assert!(table.shown_to(&there.card.unwrap(), "B"));
        // A window's link closes: its cards show everywhere, so the window coming back under another name sees them.
        let other = identity("s2", "i2");
        let pinned = table.ask(
            &other,
            Class::Act,
            card(Some(Grant::LocalPages)),
            Some("A"),
            0,
        );
        assert!(!table.shown_to(pinned.card.as_ref().unwrap(), "A2"));
        let again = table.unpin("A");
        assert_eq!(again.len(), 1);
        assert!(table.shown_to(&again[0], "A2"));
        // A card already gone (nobody waits on it) is shown nowhere.
        let id = pinned.request_id.clone();
        drop(pinned);
        table.abandon(&id);
        assert!(!table.shown_to(&again[0], "A2"));
    }

    #[test]
    fn a_window_without_the_allow_makes_the_run_ask_again_for_that_page_only() {
        let table = Consents::default();
        let run = identity("s1", "i1");
        let allow = |class, target: &Target, grants: &BTreeSet<Grant>| {
            let Decision::Ask(card) = decide(
                Question {
                    class,
                    target,
                    field: Field::Plain,
                    file: None,
                },
                grants,
                WHO,
            ) else {
                panic!("not asked");
            };
            let asked = table.ask(&run, class, card, None, 0);
            table.answer(&asked.request_id, true, 1);
        };
        let bank = page("https://bank.test", false);
        allow(
            Class::Act,
            &page("http://localhost:3000", true),
            &BTreeSet::new(),
        );
        allow(Class::Act, &bank, &table.grants("i1"));
        allow(Class::Pictures, &bank, &table.grants("i1"));
        assert_eq!(table.grants("i1").len(), 3);
        assert_eq!(table.forget("i1", "https://bank.test/account").len(), 1);
        assert_eq!(table.grants("i1"), [Grant::LocalPages].into());
        assert!(
            table.forget("i1", "https://bank.test/").is_empty(),
            "nothing left to forget"
        );
        assert!(
            table.forget("i2", "https://bank.test/").is_empty(),
            "another run"
        );
    }

    /// Each row of the plan's table: what is asked, with which grants, and the answer.
    #[test]
    fn the_grant_matrix() {
        let local = page("http://localhost:3000", true);
        let other = page("https://example.com", false);
        let none = BTreeSet::new();
        let local_only: BTreeSet<Grant> = [Grant::LocalPages].into();
        let both: BTreeSet<Grant> = [
            Grant::LocalPages,
            Grant::Origin("https://example.com".into()),
        ]
        .into();
        let ask = |class, target: &Target, field, grants: &BTreeSet<Grant>| {
            decide(
                Question {
                    class,
                    target,
                    field,
                    file: Some("cv.pdf"),
                },
                grants,
                WHO,
            )
        };
        use Decision::*;
        let grant_of = |d: Decision| match d {
            Ask(card) => card.grant,
            other => panic!("not asked: {other:?}"),
        };
        // The first verb of the run asks, on a local page and elsewhere, for reads and for actions.
        for class in [Class::Observe, Class::Act] {
            assert_eq!(
                grant_of(ask(class, &local, Field::Plain, &none)),
                Some(Grant::LocalPages)
            );
            assert_eq!(
                grant_of(ask(class, &other, Field::Plain, &none)),
                Some(Grant::Origin("https://example.com".into()))
            );
            // After that grant every local page is allowed; another origin still asks, once per origin.
            assert_eq!(ask(class, &local, Field::Plain, &local_only), Allow);
            assert!(matches!(
                ask(class, &other, Field::Plain, &local_only),
                Ask(_)
            ));
            assert_eq!(ask(class, &other, Field::Plain, &both), Allow);
            assert!(matches!(
                ask(
                    class,
                    &page("https://other.example", false),
                    Field::Plain,
                    &both
                ),
                Ask(_)
            ));
        }
        // An upload asks every time, naming the file and the origin, and grants nothing.
        for (target, grants) in [(&local, &both), (&other, &both), (&local, &none)] {
            let Ask(card) = ask(Class::Upload, target, Field::Plain, grants) else {
                panic!("an upload is always asked");
            };
            assert_eq!(card.grant, None);
            assert!(card.title.contains("cv.pdf"), "{}", card.title);
            assert!(
                card.title.contains(&target_origin(target)),
                "{}",
                card.title
            );
        }
        // A secret field: typed into on a local page once allowed, refused everywhere else whatever was granted.
        assert_eq!(ask(Class::Act, &local, Field::Secret, &local_only), Allow);
        for grants in [&none, &both] {
            let Refuse(refusal) = ask(Class::Act, &other, Field::Secret, grants) else {
                panic!("a secret field elsewhere is refused");
            };
            assert_eq!(refusal.code, "secret_field");
        }
    }

    fn target_origin(target: &Target) -> String {
        let Target::Page { origin, .. } = target;
        origin.clone()
    }

    #[test]
    fn a_card_names_the_agent_the_workspace_the_origin_and_what_it_wants() {
        let Decision::Ask(card) = decide(
            Question {
                class: Class::Act,
                target: &page("https://example.com", false),
                field: Field::Plain,
                file: None,
            },
            &BTreeSet::new(),
            WHO,
        ) else {
            panic!("asked");
        };
        for words in ["Claude", "demo", "https://example.com", "act in"] {
            assert!(
                format!("{} {}", card.title, card.detail).contains(words),
                "{words}: {card:?}"
            );
        }
        assert_eq!(card.target.kind, "origin");
    }

    fn card(grant: Option<Grant>) -> Card {
        Card {
            target: Grant::LocalPages.target(),
            title: "t".into(),
            detail: "d".into(),
            allow: "a".into(),
            grant,
        }
    }

    #[tokio::test]
    async fn the_first_answer_wins_and_grants_for_the_run() {
        let consents = Consents::default();
        let me = identity("s1", "run1");
        let first = consents.ask(&me, Class::Observe, card(Some(Grant::LocalPages)), None, 0);
        assert!(first.card.is_some(), "a new card is shown");
        let second = consents.ask(&me, Class::Act, card(Some(Grant::LocalPages)), None, 1);
        assert!(
            second.card.is_none(),
            "the same question joins the card already shown"
        );
        assert_eq!(first.request_id, second.request_id);
        let told = consents.answer(&first.request_id, true, 5);
        assert!(
            matches!(&told[0], ServerMessage::AgentConsentClosed { outcome, .. } if outcome == "allowed")
        );
        assert!(
            matches!(&told[1], ServerMessage::AgentConsentGrants { grants } if grants.len() == 1)
        );
        assert_eq!(first.answer.await.unwrap(), Outcome::Allowed);
        assert_eq!(second.answer.await.unwrap(), Outcome::Allowed);
        assert!(
            consents.answer(&first.request_id, false, 6).is_empty(),
            "a later answer does nothing"
        );
        assert_eq!(consents.grants("run1"), [Grant::LocalPages].into());
        assert!(
            consents.grants("run2").is_empty(),
            "another run has nothing"
        );
        // Not now grants nothing.
        let asked = consents.ask(
            &me,
            Class::Act,
            card(Some(Grant::Origin("https://a.test".into()))),
            None,
            7,
        );
        assert_eq!(consents.answer(&asked.request_id, false, 8).len(), 1);
        assert_eq!(asked.answer.await.unwrap(), Outcome::NotNow);
        assert_eq!(consents.grants("run1").len(), 1);
    }

    #[tokio::test]
    async fn an_upload_card_grants_nothing_and_is_never_joined() {
        let consents = Consents::default();
        let me = identity("s1", "run1");
        let a = consents.ask(&me, Class::Upload, card(None), None, 0);
        let b = consents.ask(&me, Class::Upload, card(None), None, 0);
        assert_ne!(a.request_id, b.request_id);
        assert_eq!(
            consents.answer(&a.request_id, true, 1).len(),
            1,
            "no grants change"
        );
        assert_eq!(a.answer.await.unwrap(), Outcome::Allowed);
        assert!(consents.grants("run1").is_empty());
    }

    #[tokio::test]
    async fn an_expired_card_closes_and_says_not_answered() {
        let consents = Consents::default();
        let asked = consents.ask(
            &identity("s1", "run1"),
            Class::Observe,
            card(Some(Grant::LocalPages)),
            None,
            0,
        );
        let ServerMessage::AgentConsentRequest { expires_at, .. } = asked.card.clone().unwrap()
        else {
            panic!("a request");
        };
        assert_eq!(expires_at, 120_000, "two minutes");
        assert_eq!(consents.waiting_sessions(), ["s1".to_string()].into());
        let told = consents.expire(&asked.request_id);
        assert!(
            matches!(&told[0], ServerMessage::AgentConsentClosed { outcome, .. } if outcome == "not_answered")
        );
        assert_eq!(asked.answer.await.unwrap(), Outcome::NotAnswered);
        assert!(
            consents.answer(&asked.request_id, true, 1).is_empty(),
            "too late"
        );
        assert!(consents.grants("run1").is_empty());
        assert!(consents.waiting_sessions().is_empty());

        // An Allow after its time, before the timer closed the card, grants nothing either.
        let late = consents.ask(
            &identity("s1", "run1"),
            Class::Observe,
            card(Some(Grant::LocalPages)),
            None,
            0,
        );
        let told = consents.answer(&late.request_id, true, 120_000);
        assert!(
            matches!(&told[..], [ServerMessage::AgentConsentClosed { outcome, .. }] if outcome == "not_answered"),
            "{told:?}"
        );
        assert_eq!(late.answer.await.unwrap(), Outcome::NotAnswered);
        assert!(consents.grants("run1").is_empty());
    }

    #[tokio::test]
    async fn a_card_nobody_waits_on_closes() {
        let consents = Consents::default();
        let me = identity("s1", "run1");
        let a = consents.ask(&me, Class::Observe, card(Some(Grant::LocalPages)), None, 0);
        let b = consents.ask(&me, Class::Observe, card(Some(Grant::LocalPages)), None, 0);
        drop(a.answer);
        assert!(consents.abandon(&a.request_id).is_empty(), "b still waits");
        drop(b.answer);
        assert_eq!(consents.abandon(&b.request_id).len(), 1);
        assert!(consents.is_empty());
    }

    #[tokio::test]
    async fn stop_and_the_end_of_a_run_take_every_grant_and_card() {
        let consents = Consents::default();
        for (session, run) in [("s1", "run1"), ("s2", "run2")] {
            let asked = consents.ask(
                &identity(session, run),
                Class::Act,
                card(Some(Grant::LocalPages)),
                None,
                0,
            );
            consents.answer(&asked.request_id, true, 0);
        }
        let waiting = consents.ask(
            &identity("s1", "run1"),
            Class::Act,
            card(Some(Grant::Origin("https://a.test".into()))),
            None,
            0,
        );
        let told = consents.stop(Some("s1"));
        assert!(told.iter().any(|m| matches!(m, ServerMessage::AgentConsentClosed { outcome, .. } if outcome == "stopped")));
        assert!(told.iter().any(
            |m| matches!(m, ServerMessage::AgentConsentGrants { grants } if grants.len() == 1)
        ));
        assert_eq!(waiting.answer.await.unwrap(), Outcome::Stopped);
        assert!(consents.grants("run1").is_empty(), "Stop ends them at once");
        assert_eq!(
            consents.grants("run2").len(),
            1,
            "another session keeps its own"
        );
        // The run ended (its token was revoked): its grants go.
        assert_eq!(consents.retain_runs(&HashSet::new()).len(), 1);
        assert!(consents.grants("run2").is_empty());
        assert!(consents.is_empty());
        assert!(
            consents.retain_runs(&HashSet::new()).is_empty(),
            "nothing changed, nothing told"
        );
        assert!(
            consents.0.lock().unwrap().stops.is_empty(),
            "ended runs' Stops are not kept"
        );
        assert!(
            consents
                .stop(Some("nobody"))
                .iter()
                .any(|m| matches!(m, ServerMessage::AgentConsentGrants { .. })),
            "a Stop is always answered with the grants, which the window takes as the core's answer"
        );
    }

    #[test]
    fn a_new_viewer_gets_the_waiting_cards_then_the_grants() {
        let consents = Consents::default();
        let _asked = consents.ask(
            &identity("s1", "run1"),
            Class::Observe,
            card(Some(Grant::LocalPages)),
            None,
            0,
        );
        let now = consents.current("any");
        assert!(matches!(now[0], ServerMessage::AgentConsentRequest { .. }));
        assert!(
            matches!(&now[1], ServerMessage::AgentConsentGrants { grants } if grants.is_empty())
        );
    }

    #[test]
    fn pictures_of_a_site_that_is_not_local_are_asked_once_per_run_for_that_site() {
        let who = Who {
            agent: "Claude",
            workspace: "perch",
        };
        let page = |url: &str| Target::page(url).unwrap();
        let ask = |url: &str, grants: &BTreeSet<Grant>| {
            decide(
                Question {
                    class: Class::Pictures,
                    target: &page(url),
                    field: Field::Plain,
                    file: None,
                },
                grants,
                who,
            )
        };
        let Decision::Ask(card) = ask("https://example.com/a", &BTreeSet::new()) else {
            panic!("another site asks");
        };
        assert_eq!(card.target.kind, "pictures");
        assert_eq!(card.target.origin.as_deref(), Some("https://example.com"));
        assert!(card
            .detail
            .contains("Perch cannot check everything on a site that is not local"));
        assert_eq!(
            card.grant,
            Some(Grant::Pictures("https://example.com".into()))
        );
        let granted: BTreeSet<Grant> = [Grant::Pictures("https://example.com".into())].into();
        assert_eq!(ask("https://example.com/b", &granted), Decision::Allow);
        assert!(
            matches!(ask("https://other.test/", &granted), Decision::Ask(_)),
            "only that site"
        );
        assert_eq!(
            ask("http://localhost:3000/", &BTreeSet::new()),
            Decision::Allow,
            "local pages as before"
        );
        assert!(
            !covers(&granted, "https://example.com/"),
            "it reaches no page by itself"
        );
    }
}
