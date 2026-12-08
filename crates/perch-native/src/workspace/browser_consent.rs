//! The person's side of agent consent in this window (`agent.consent.v1`, DECISIONS 2026-11-30): the card an agent's
//! question waits on, and each page's agent bar with Stop. The window draws both itself, never a mod's screen (as the
//! Run question, `run_ask.rs`): a screen any mod could clone must not be able to answer for the person. Both sit in
//! the layout's flow (the card at the foot of the main area, the bar above its page), so no native page view ever
//! covers them, and neither takes the keyboard. Only the card's own buttons answer a card; Stop is also the person's
//! own key, `agent.consent.stop` (DECISIONS 2026-12-01), which no mod may run. Each button names what it does for
//! VoiceOver. The card's buttons ignore clicks for a second after it appears or moves, counted while the window is the
//! active one ([`SETTLE`]).
//!
//! The core decides what to ask, and this sends it the person's answer. The window enforces consent for its own pages
//! too, where the click happens, because `core.json` and the app bundle belong to the user and an agent could point it
//! at a core of its own: it keeps the grants the person gave here by Allow ([`Consent::give`]) and refuses an agent's
//! command on its pages without one ([`Consent::permits`]), whatever a core says it granted. Stop clears them first.
//! An Allow for a whole Project's local pages is kept here the same way, in memory only ([`Consent::give_project`]): a
//! run of that Project is then given its local pages as if the person had allowed it ([`Consent::admit`]), so one check
//! serves both. It goes with the window, Stop on a run of the Project, Settings > General > Browser, or the link.
//! While the consent link to the checked core (`client::listener_is_core`) is down, nothing acts on its pages and the
//! agent bar says Stop can't reach the core. Cards and grants come only over that link; a page an agent opens loads
//! only on an Allow given here, and a new connection, which may be another core, clears them.

use super::*;
use perch_core::agent_consent::{covers, Grant};
use perch_core::protocol::{ConsentGrant, ConsentProject, ConsentTarget, ServerMessage};
use std::collections::{BTreeSet, VecDeque};

/// What the agent bar and Stop say while this window has no checked link to the core.
const UNREACHABLE: &str =
    "Stop can't reach the core, and no agent acts on this window's pages until it can";

/// The third answer of a local page's card.
const ALLOW_PROJECT: &str = "Allow local pages in this Project until Perch quits";

/// Most recent agent actions an agent bar keeps per page.
const HISTORY: usize = 5;

/// How long a card's buttons ignore clicks after it appears or moves, as browsers' permission prompts do: a click aimed
/// at what stood there a moment before must not land on Allow.
const SETTLE: std::time::Duration = std::time::Duration::from_secs(1);

/// A grant the person gave in this window, by Allow on a card ([`Consent::give`]). The window itself requires one
/// before an agent's command runs on its pages ([`Consent::permits`]), so a core that is not the real one can raise
/// cards but act on no page without the person's click. It lasts until the core no longer lists it (once it has), its
/// card closes otherwise, Stop, or the consent link goes.
#[derive(Clone, Debug)]
struct Given {
    request_id: String,
    session_id: String,
    /// What the Allow grants; an upload's grants nothing beyond itself.
    grant: Option<Grant>,
    /// An upload's site: one upload there.
    upload: Option<String>,
    /// The core listed it.
    confirmed: bool,
    /// The Project whose answer gave it ([`Consent::admit`]): it ends with that.
    project: Option<String>,
}

/// A Project the person allowed local pages in this window.
#[derive(Clone, Debug)]
struct AllowedProject {
    request_id: String,
    project: ConsentProject,
    /// The core listed it.
    confirmed: bool,
}

/// Where the shown card was drawn, and since when it has stood there.
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Placed {
    request_id: String,
    origin: gpui::Point<gpui::Pixels>,
    since: std::time::Instant,
    /// It was drawn in the active window.
    active: bool,
}

impl Placed {
    /// Card `request_id` drawn at `origin` at `now`, in the active window or not (`active`): `placed` while neither
    /// changed, the window was active then and now, and nothing was drawn over the card where the pointer is
    /// (`covered`: a menu, a popover); a new start otherwise. So the wait starts once the person can see the card: the
    /// click that brings Perch to the front answers nothing.
    fn at(
        placed: Option<Placed>,
        request_id: &str,
        origin: gpui::Point<gpui::Pixels>,
        covered: bool,
        active: bool,
        now: std::time::Instant,
    ) -> Placed {
        match placed {
            Some(placed)
                if !covered
                    && active
                    && placed.active
                    && placed.request_id == request_id
                    && placed.origin == origin =>
            {
                placed
            }
            _ => Placed {
                request_id: request_id.to_string(),
                origin,
                since: now,
                active,
            },
        }
    }

    /// Whether a click on card `request_id` at `now` answers it.
    fn settled(placed: Option<&Placed>, request_id: &str, now: std::time::Instant) -> bool {
        placed.is_some_and(|placed| {
            placed.active
                && placed.request_id == request_id
                && now.saturating_duration_since(placed.since) >= SETTLE
        })
    }
}

/// One question waiting on the person.
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Card {
    pub request_id: String,
    pub session_id: String,
    pub agent: String,
    pub title: String,
    pub detail: String,
    pub allow_label: String,
    pub expires_at: u64,
    /// What an Allow grants, as the window records it ([`Consent::give`]) and the card says it ([`scope`]).
    pub target: ConsentTarget,
    /// The Project it may be answered for.
    pub project: Option<ConsentProject>,
}

/// The person's answer to a card.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Answer {
    NotNow,
    Allow,
    /// Local pages, for the card's whole Project.
    Project,
}

/// What the core said of agent consent and agents' pages, as this window shows it.
#[derive(Default)]
pub(super) struct Consent {
    pub cards: Vec<Card>,
    pub grants: Vec<ConsentGrant>,
    /// Per page id: the agent's latest actions, newest last (`browser.activity`).
    activity: HashMap<String, VecDeque<(String, String, String)>>,
    /// Pages agents opened (`browser.agent.open`): key to (session, address it opened at).
    pub opened: HashMap<String, (String, String)>,
    /// Pages whose agent bar shows its earlier actions too.
    expanded: HashSet<String>,
    /// Sessions this window stopped whose Stop the core has not answered yet: a command for one runs nothing.
    pub stopped: HashSet<String>,
    /// The shown card's place, kept as it is drawn ([`SETTLE`]).
    placed: std::rc::Rc<std::cell::RefCell<Option<Placed>>>,
    /// The grants the person gave in this window.
    given: Vec<Given>,
    /// The Projects the person allowed local pages in this window.
    projects: Vec<AllowedProject>,
    /// The consent link to the checked core is up (`Update::ConsentLinked`), not merely a core's word.
    pub linked: bool,
}

impl Consent {
    /// The consent link closed while the connection stays: its cards and grants are no longer this window's to answer
    /// or stop until the link opens again and is told them anew. What it held since a Stop goes too: no command of
    /// the closed link comes on the next, nor the Stop's marker queued on it. Whether anything shown changed.
    pub fn lost(&mut self) -> bool {
        let had = !self.cards.is_empty() || !self.grants.is_empty() || self.linked;
        self.cards.clear();
        self.grants.clear();
        self.stopped.clear();
        // Stop can't reach the core: nothing acts on this window's pages until the link is back.
        self.given.clear();
        self.projects.clear();
        self.linked = false;
        had
    }

    /// The Projects allowed local pages here, oldest first, for Settings.
    pub fn allowed_projects(&self) -> impl Iterator<Item = &ConsentProject> {
        self.projects.iter().map(|allowed| &allowed.project)
    }

    /// Allow on card `request_id` for its whole Project: this window's own record of it. Nothing for a card that is not
    /// about local pages or names no Project, or while the link to the checked core is down.
    fn give_project(&mut self, request_id: &str) {
        if !self.linked {
            return;
        }
        let card = self.cards.iter().find(|card| card.request_id == request_id);
        let Some((card, project)) = card
            .filter(|card| card.target.kind == "local_pages")
            .and_then(|card| Some((card, card.project.clone()?)))
        else {
            return;
        };
        let session = card.session_id.clone();
        self.projects
            .retain(|allowed| allowed.project.id != project.id);
        let id = project.id.clone();
        self.projects.push(AllowedProject {
            request_id: request_id.to_string(),
            project,
            confirmed: false,
        });
        self.admit(&session, Some(&id));
    }

    /// `session` is about to use a page of Project `project`: it has its local pages when the person allowed them to the
    /// whole Project here.
    pub(super) fn admit(&mut self, session: &str, project: Option<&str>) {
        let Some(allowed) = self
            .projects
            .iter()
            .find(|allowed| Some(allowed.project.id.as_str()) == project)
        else {
            return;
        };
        let has =
            |given: &Given| given.session_id == session && given.grant == Some(Grant::LocalPages);
        if self.given.iter().any(has) {
            return;
        }
        self.given.push(Given {
            request_id: allowed.request_id.clone(),
            session_id: session.to_string(),
            grant: Some(Grant::LocalPages),
            upload: None,
            confirmed: false,
            project: Some(allowed.project.id.clone()),
        });
    }

    /// The answer for Project `id` ends here, with what it gave.
    fn end_project(&mut self, id: &str) {
        self.projects.retain(|allowed| allowed.project.id != id);
        self.given
            .retain(|given| given.project.as_deref() != Some(id));
    }

    /// Allow on card `request_id`: this window's own record of what it grants, from the card's target. Nothing while the
    /// link to the checked core is down.
    pub fn give(&mut self, request_id: &str) {
        if !self.linked {
            return;
        }
        let Some(card) = self.cards.iter().find(|card| card.request_id == request_id) else {
            return;
        };
        let origin = card.target.origin.clone();
        let (grant, upload) = match (card.target.kind.as_str(), origin) {
            ("local_pages", _) => (Some(Grant::LocalPages), None),
            ("origin", Some(origin)) => (Some(Grant::Origin(origin)), None),
            ("pictures", Some(origin)) => (Some(Grant::Pictures(origin)), None),
            ("upload", Some(origin)) => (None, Some(origin)),
            _ => return,
        };
        self.given.push(Given {
            request_id: request_id.to_string(),
            session_id: card.session_id.clone(),
            grant,
            upload,
            confirmed: false,
            project: None,
        });
    }

    /// Whether this window lets `session`'s command `verb` run on its page at `url`, going to `destination` (a
    /// navigation's): only on what the person allowed in this window ([`Consent::give`]). A local page, or one
    /// without a site, is read and pictured without one; every action, and every read and picture of another site,
    /// needs it. `where` says only where the page is. Nothing while the link to the checked core is down.
    /// `no_window_grant`: the page (or an `open`'s address) lacks the person's Allow here;
    /// `no_window_grant_destination`: the page has it and where a navigation goes does not.
    pub fn permits(
        &self,
        session: Option<&str>,
        verb: &str,
        url: &str,
        destination: Option<&str>,
    ) -> Result<(), &'static str> {
        use perch_core::browser_agent::{is_loopback, origin, Verb};
        if !self.linked {
            return Err("no_window_grant");
        }
        if verb == "where" {
            return Ok(());
        }
        let verb = Verb::parse(verb).ok_or("bad_request")?;
        let given: Vec<&Given> = self
            .given
            .iter()
            .filter(|given| Some(given.session_id.as_str()) == session)
            .collect();
        let grants: BTreeSet<Grant> = given
            .iter()
            .filter_map(|given| given.grant.clone())
            .collect();
        let site = origin(url);
        let free = is_loopback(url) || site.is_none();
        let covered = covers(&grants, url);
        // A destination with no site (a blank history entry) holds nothing of anyone's, as the core counts it.
        let goes = destination.is_none_or(|to| origin(to).is_none() || covers(&grants, to));
        let ok = match verb {
            Verb::Snapshot | Verb::Text | Verb::Console | Verb::Network => free || covered,
            Verb::Shot | Verb::Pdf => {
                free || (covered
                    && site.is_some_and(|site| grants.contains(&Grant::Pictures(site))))
            }
            Verb::Upload => {
                covered
                    && given
                        .iter()
                        .any(|given| given.upload.is_some() && given.upload == site)
            }
            // A blank page has no site: going somewhere from it needs only the destination's.
            Verb::Goto => (covered || site.is_none()) && destination.is_some(),
            Verb::Open => destination.is_some() && goes,
            verb if verb.acts() => covered,
            _ => false,
        };
        match (ok, verb) {
            (false, _) => Err("no_window_grant"),
            (true, Verb::Open) => Ok(()),
            (true, verb) if verb.acts() && !goes => Err("no_window_grant_destination"),
            (true, _) => Ok(()),
        }
    }

    /// Whether this window makes the page an agent's `open` told it of: only an agent's page (`is_agent_key`) of its
    /// workspace, at an address the person allowed that run in this window.
    pub fn opens(
        &self,
        key: &str,
        workspace_id: &str,
        session_id: &str,
        url: &str,
    ) -> Result<(), &'static str> {
        if !perch_core::browser_agent::is_agent_key(key, workspace_id) {
            return Err("bad_request");
        }
        self.permits(Some(session_id), "open", "", Some(url))
    }

    /// The window became active or stopped being so: the shown card waits its second again from the next frame.
    pub(super) fn unsettle(&self) {
        self.placed.borrow_mut().take();
    }

    /// An upload ran on `session`'s page at `url`: its Allow is spent.
    pub fn uploaded(&mut self, session: &str, url: &str) {
        let site = perch_core::browser_agent::origin(url);
        if let Some(at) = self.given.iter().position(|given| {
            given.session_id == session && given.upload.is_some() && given.upload == site
        }) {
            self.given.remove(at);
        }
    }

    /// Takes one of the core's messages; whether anything shown changed.
    pub fn apply(&mut self, message: &ServerMessage) -> bool {
        match message {
            ServerMessage::AgentConsentRequest {
                request_id,
                session_id,
                agent,
                title,
                detail,
                allow_label,
                expires_at,
                target,
                project,
                ..
            } => {
                if self.cards.iter().any(|card| &card.request_id == request_id) {
                    return false;
                }
                self.cards.push(Card {
                    request_id: request_id.clone(),
                    session_id: session_id.clone(),
                    agent: agent.clone(),
                    title: title.clone(),
                    detail: detail.clone(),
                    allow_label: allow_label.clone(),
                    expires_at: *expires_at,
                    target: target.clone(),
                    // Only local pages are allowed to a whole Project.
                    project: project.clone().filter(|_| target.kind == "local_pages"),
                });
                true
            }
            ServerMessage::AgentConsentClosed {
                request_id,
                outcome,
            } => {
                // Answered otherwise (another window's Not now, the time up, Stop): this window's Allow grants nothing.
                if outcome != "allowed" {
                    self.given.retain(|given| &given.request_id != request_id);
                    self.projects
                        .retain(|allowed| &allowed.request_id != request_id);
                }
                let before = self.cards.len();
                self.cards.retain(|card| &card.request_id != request_id);
                before != self.cards.len()
            }
            ServerMessage::AgentConsentGrants { grants, projects } => {
                let on =
                    |allowed: &AllowedProject| projects.iter().any(|p| p.id == allowed.project.id);
                for allowed in &mut self.projects {
                    allowed.confirmed |= on(allowed);
                }
                let ended: Vec<String> = self
                    .projects
                    .iter()
                    .filter(|allowed| allowed.confirmed && !on(allowed))
                    .map(|allowed| allowed.project.id.clone())
                    .collect();
                for id in ended {
                    self.end_project(&id);
                }
                // What the person allowed here lasts while the core lists it, once it has.
                let listed = |given: &Given| {
                    given.grant.as_ref().is_some_and(|grant| {
                        let target = grant.target();
                        grants
                            .iter()
                            .any(|g| g.session_id == given.session_id && g.target == target)
                    })
                };
                for given in &mut self.given {
                    given.confirmed |= listed(given);
                }
                self.given
                    .retain(|given| given.grant.is_none() || !given.confirmed || listed(given));
                let changed = &self.grants != grants;
                self.grants = grants.clone();
                changed
            }
            // The core took a Stop, on the channel commands come on and behind each one it sent before: those of the
            // session were refused here, and it sends later ones only once the person allowed the run again.
            ServerMessage::BrowserStopped { session_id } => {
                self.stopped
                    .retain(|session| session_id.as_ref().is_some_and(|id| id != session));
                false
            }
            ServerMessage::BrowserActivity {
                page_id,
                session_id,
                agent,
                summary,
                ..
            } => {
                let kept = self.activity.entry(page_id.clone()).or_default();
                kept.push_back((session_id.clone(), agent.clone(), summary.clone()));
                while kept.len() > HISTORY {
                    kept.pop_front();
                }
                true
            }
            // A page an agent opened loads only where the person allowed that run in this window.
            ServerMessage::BrowserAgentOpen {
                key,
                workspace_id,
                session_id,
                url,
                ..
            } => {
                if self.opens(key, workspace_id, session_id, url).is_err() {
                    return false;
                }
                self.opened
                    .insert(key.clone(), (session_id.clone(), url.clone()));
                true
            }
            // A new connection: a core that speaks consent tells its cards and grants again; an older one has none, so
            // nothing kept from before offers an answer or a Stop it would not understand.
            ServerMessage::ServerInfo { .. } => {
                let had = !self.cards.is_empty() || !self.grants.is_empty();
                self.cards.clear();
                self.grants.clear();
                // A new connection carries no command sent before, and no Allow given to the core before: it may not be
                // the same core.
                self.stopped.clear();
                self.given.clear();
                self.projects.clear();
                // Its consent link opens anew and is checked again.
                self.linked = false;
                had
            }
            _ => false,
        }
    }

    /// The card on screen: the oldest that still waits at `now` (milliseconds since the epoch).
    pub fn shown(&self, now: u64) -> Option<&Card> {
        self.cards.iter().find(|card| card.expires_at > now)
    }

    /// The agent's actions on page `key` before its latest, newest first.
    pub fn earlier(&self, key: &str) -> Vec<String> {
        let page = perch_core::browser_agent::page_id(key);
        self.activity.get(&page).map_or_else(Vec::new, |kept| {
            kept.iter()
                .rev()
                .skip(1)
                .map(|(_, _, summary)| summary.clone())
                .collect()
        })
    }

    /// What the agent bar of page `key` (of `workspace`, at `url`) says, and the sessions Stop ends (every one that may
    /// use the page, whichever the bar names); `None` when no agent uses it.
    pub fn bar(&self, key: &str, workspace: &str, url: &str) -> Option<(String, Vec<String>)> {
        let page = perch_core::browser_agent::page_id(key);
        let latest = self.activity.get(&page).and_then(|kept| kept.back());
        let target = perch_core::agent_consent::Target::page(url);
        let covering: Vec<&ConsentGrant> = self
            .grants
            .iter()
            .filter(|grant| {
                grant.workspace_id == workspace
                    && target.as_ref().is_some_and(|target| match target {
                        perch_core::agent_consent::Target::Page { origin, local } => {
                            // A `pictures` grant reaches no page by itself.
                            (grant.target.kind == "local_pages" && *local)
                                || (grant.target.kind == "origin"
                                    && grant.target.origin.as_deref() == Some(origin.as_str()))
                        }
                    })
            })
            .collect();
        let grant = covering.first().copied();
        let opened = self.opened.get(key);
        if grant.is_none() && latest.is_none() && opened.is_none() {
            return None;
        }
        let agent = latest
            .map(|(_, agent, _)| agent.as_str())
            .or(grant.map(|grant| grant.agent.as_str()))
            .unwrap_or("An agent");
        let agent = agent_name(agent);
        let mut text = match (grant, opened) {
            (_, Some(_)) => format!("Opened by {agent}, without your logins"),
            (Some(_), None) => format!("{agent} may use this page"),
            (None, None) => format!("{agent} used this page"),
        };
        if let Some((_, _, summary)) = latest {
            text += &format!(": {summary}");
        }
        if !self.linked {
            text += &format!(". {UNREACHABLE}");
        }
        let mut sessions: Vec<String> = covering.iter().map(|g| g.session_id.clone()).collect();
        sessions.sort();
        sessions.dedup();
        Some((text, sessions))
    }
}

/// What an Allow on a card for `target` lets the agent do, and its answer for `project`, in the window's own words: a
/// core writes the card's title and detail, but what this window records is this ([`Consent::give`],
/// [`Consent::give_project`]).
fn scope(target: &ConsentTarget, project: Option<&ConsentProject>) -> String {
    let site = target.origin.as_deref().unwrap_or("this site");
    let run = match target.kind.as_str() {
        "local_pages" => {
            "Allow lets it use your local pages (localhost, any port) in this run.".into()
        }
        "origin" => format!("Allow lets it read and act on pages of {site} in this run."),
        "pictures" => {
            format!("Allow lets it take pictures and PDFs of pages of {site} in this run.")
        }
        "upload" => format!("Allow lets it upload this one file to {site}."),
        _ => "Allow grants nothing this window knows.".into(),
    };
    match project {
        Some(project) => format!(
            "{run} Allowed in this Project, every agent in {} may use them without asking, until Perch quits or you press Stop.",
            project.name
        ),
        None => run,
    }
}

/// The agent as a person reads it.
fn agent_name(provider: &str) -> &str {
    match provider {
        "claude" => "Claude",
        "codex" => "Codex",
        "pi" => "Pi",
        "omp" => "OMP",
        "opencode" => "OpenCode",
        other => other,
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|since| since.as_millis() as u64)
        .unwrap_or(0)
}

impl Workspace {
    /// The window's consent link closed (`Update::ConsentLost`).
    pub fn on_consent_lost(&mut self, cx: &mut Context<Self>) {
        if self.consent.lost() {
            cx.notify();
        }
    }

    /// The window's consent link to the checked core heard from it (`Update::ConsentLinked`).
    pub fn on_consent_linked(&mut self, cx: &mut Context<Self>) {
        if !std::mem::replace(&mut self.consent.linked, true) {
            cx.notify();
        }
    }

    /// A message of the consent family, an agent's page or its activity: kept and drawn.
    pub(super) fn on_agent_consent(&mut self, message: &ServerMessage, cx: &mut Context<Self>) {
        // An opened page starts at the agent's address when its tab arrives (`keep_agent_pages`), in the agents' store
        // (`view.rs`). Whether it will is answered, so a refused `open` makes the core ask the person again.
        if let ServerMessage::BrowserAgentOpen {
            key,
            workspace_id,
            session_id,
            url,
            request_id,
        } = message
        {
            self.admit(session_id, workspace_id, cx);
            if let Some(request_id) = request_id {
                let will = self.consent.opens(key, workspace_id, session_id, url);
                let answer = will
                    .map(|()| serde_json::Value::Null)
                    .map_err(str::to_string);
                self.send_to_core(crate::client::browser_result_frame(request_id, answer), cx);
            }
        }
        if self.consent.apply(message) {
            cx.notify();
        }
    }

    /// `session` is about to use a page of workspace `workspace`: it has the local pages of its Project when the person
    /// allowed them ([`Consent::admit`]). Its own Project, as this window lists it, and the page's: a session of another
    /// one, or one the window does not know, asks on a card.
    pub(super) fn admit(&mut self, session: &str, workspace: &str, cx: &App) {
        let store = &self.sidebar.read(cx).model().store;
        let listed = store.sessions.iter().find(|s| s.id == session);
        let own = listed.and_then(|s| {
            let of = |workspace: &String| self.project_of(workspace, cx);
            s.workspace_id
                .as_ref()
                .and_then(of)
                .or(s.project_id.clone())
        });
        if own.is_some() && own == self.project_of(workspace, cx) {
            self.consent.admit(session, own.as_deref());
        }
    }

    /// The Project of workspace `workspace`.
    fn project_of(&self, workspace: &str, cx: &App) -> Option<String> {
        let store = &self.sidebar.read(cx).model().store;
        let found = store.workspaces.iter().find(|w| w.id == workspace);
        found.map(|w| w.project_id.clone())
    }

    /// A click the person aimed at a card they could see: not the one that brought Perch to the front.
    fn seen_click(event: &gpui::ClickEvent, window: &Window) -> bool {
        !event.first_focus() && window.is_window_active()
    }

    /// The person's answer to card `request_id`; the core takes the first answer from any window. A click before the
    /// card stood still for [`SETTLE`] answers nothing.
    fn answer_consent(&mut self, request_id: &str, answer: Answer, cx: &mut Context<Self>) {
        if !Placed::settled(
            self.consent.placed.borrow().as_ref(),
            request_id,
            std::time::Instant::now(),
        ) {
            return;
        }
        let answer = match answer {
            Answer::NotNow => "not_now",
            Answer::Allow => {
                self.consent.give(request_id);
                "allow"
            }
            Answer::Project => {
                self.consent.give_project(request_id);
                "allow_project"
            }
        };
        self.send_to_core(crate::client::consent_answer_frame(request_id, answer), cx);
    }

    /// The Projects allowed local pages here (`[{id, name}]`), for Settings.
    pub fn local_access(&self) -> Value {
        json!(self.consent.allowed_projects().collect::<Vec<_>>())
    }

    /// Settings > General > Browser: the answer for Project `id` ends, here first.
    pub(super) fn end_local_access(&mut self, id: &str, cx: &mut Context<Self>) {
        self.consent.end_project(id);
        self.send_to_core(crate::client::consent_end_project_frame(id), cx);
        cx.notify();
    }

    /// Stop: the grants of these sessions end at once, and their Projects' answers.
    fn stop_agents(&mut self, sessions: &[String], cx: &mut Context<Self>) {
        // This window's own grants first, then the core; commands for them already on their way run nothing here.
        let workspaces: Vec<String> = {
            let store = &self.sidebar.read(cx).model().store;
            let listed = store.sessions.iter().filter(|s| sessions.contains(&s.id));
            let granted = self.consent.grants.iter();
            let granted = granted.filter(|g| sessions.contains(&g.session_id));
            listed
                .filter_map(|s| s.workspace_id.clone())
                .chain(granted.map(|g| g.workspace_id.clone()))
                .collect()
        };
        for workspace in workspaces {
            if let Some(project) = self.project_of(&workspace, cx) {
                self.consent.end_project(&project);
            }
        }
        self.consent
            .given
            .retain(|given| !sessions.contains(&given.session_id));
        self.consent.stopped.extend(sessions.iter().cloned());
        for session in sessions {
            self.send_to_core(crate::client::consent_revoke_frame(Some(session)), cx);
        }
    }

    /// `agent.consent.stop`, the person's own key: every grant of every run ends.
    pub(super) fn consent_command(
        &mut self,
        name: &str,
        cx: &mut Context<Self>,
    ) -> Option<Result<(), String>> {
        if name != "agent.consent.stop" {
            return None;
        }
        // This window's own grants first: nothing acts on its pages from here on, whatever the core hears.
        let projects = !self.consent.projects.is_empty();
        self.consent.given.clear();
        self.consent.projects.clear();
        if !self.consent.linked {
            return Some(Err(format!("{UNREACHABLE}.")));
        }
        let every: Vec<String> = self
            .consent
            .grants
            .iter()
            .map(|g| g.session_id.clone())
            .collect();
        self.consent.stopped.extend(every);
        // The core hears it whatever is listed here: a Project's answer, given in any window, outlives the runs that used it.
        self.send_to_core(crate::client::consent_revoke_frame(None), cx);
        if !projects && self.consent.grants.is_empty() && self.consent.cards.is_empty() {
            return Some(Err("No agent may use pages now.".into()));
        }
        Some(Ok(()))
    }

    /// The card at the foot of the main area while an agent waits on the person.
    pub(super) fn consent_card_view(
        &self,
        tokens: &Tokens,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        let now = now_ms();
        let card = self.consent.shown(now)?;
        let more = self
            .consent
            .cards
            .iter()
            .filter(|c| c.expires_at > now)
            .count()
            .saturating_sub(1);
        let button = |name: &'static str, label: &str, answer: Answer| {
            let (id, label) = (card.request_id.clone(), label.to_string());
            let primary = answer == Answer::Allow;
            let button = div()
                .id(gpui::ElementId::Name(format!("{name}-{id}").into()))
                .role(gpui::Role::Button)
                .aria_label(label.clone())
                .px_3()
                .py_1()
                .rounded(px(4.))
                .text_xs()
                .cursor_pointer()
                .border_1()
                .border_color(tokens.panel)
                .when(primary, |b| b.bg(tokens.accent).text_color(tokens.panel))
                .when(!primary, |b| {
                    b.text_color(tokens.text).hover(|b| b.bg(tokens.surface_1))
                })
                .child(label)
                .on_click(
                    cx.listener(move |this, event: &gpui::ClickEvent, window, cx| {
                        if Self::seen_click(event, window) {
                            this.answer_consent(&id, answer, cx)
                        }
                    }),
                )
                .into_any_element();
            gpui_shell::probe_wrap(name.into(), Default::default(), button)
        };
        let drawn = card.request_id.clone();
        let placed = self.consent.placed.clone();
        Some(
            div()
                .id("consent-card")
                .role(gpui::Role::Alert)
                .aria_label(card.title.clone())
                .relative()
                // Where the card is drawn this frame: a new card, a new place, or something drawn over it where the
                // pointer is (gone by the click that follows) starts its settling again.
                .child(
                    gpui::canvas(
                        |bounds, window, _| {
                            window.insert_hitbox(bounds, gpui::HitboxBehavior::Normal)
                        },
                        move |bounds, hitbox, window, _| {
                            let covered = bounds.contains(&window.mouse_position())
                                && !hitbox.is_hovered(window);
                            let mut placed = placed.borrow_mut();
                            *placed = Some(Placed::at(
                                placed.take(),
                                &drawn,
                                bounds.origin,
                                covered,
                                window.is_window_active(),
                                std::time::Instant::now(),
                            ));
                        },
                    )
                    .absolute()
                    .size_full(),
                )
                .flex_none()
                .mx(px(8.))
                .mb(px(8.))
                .p_3()
                .rounded(px(8.))
                .bg(tokens.surface_0)
                .flex()
                // The Project's answer is a sentence: its card has the buttons in a row of their own.
                .when(card.project.is_none(), |card| card.items_center())
                .when(card.project.is_some(), |card| card.flex_col())
                .gap_3()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(
                            div()
                                .text_sm()
                                .text_color(tokens.text)
                                .child(card.title.clone()),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(tokens.subtext)
                                .child(card.detail.clone()),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(tokens.text)
                                .child(scope(&card.target, card.project.as_ref())),
                        )
                        .when(more > 0, |d| {
                            d.child(
                                div()
                                    .text_xs()
                                    .text_color(tokens.subtext)
                                    .child(format!("{more} more waiting")),
                            )
                        }),
                )
                .child(
                    div()
                        .flex_none()
                        .flex()
                        .justify_end()
                        .gap_3()
                        .child(button("consent-not-now", "Not now", Answer::NotNow))
                        .children(card.project.as_ref().map(|_| {
                            button("consent-allow-project", ALLOW_PROJECT, Answer::Project)
                        }))
                        .child(button("consent-allow", &card.allow_label, Answer::Allow)),
                )
                .into_any_element(),
        )
    }

    /// The bar above page `key` (of `workspace`) while an agent may use it or did: who, what it did last (and before,
    /// on a press), and Stop.
    pub(super) fn agent_bar_view(
        &self,
        key: &str,
        workspace: &str,
        url: &str,
        tokens: &Tokens,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        let (text, sessions) = self.consent.bar(key, workspace, url)?;
        let earlier = self.consent.earlier(key);
        let open = self.consent.expanded.contains(key);
        let toggle = (!earlier.is_empty()).then(|| {
            let page = key.to_string();
            let label = if open {
                "Hide earlier".to_string()
            } else {
                format!("{} earlier", earlier.len())
            };
            div()
                .id(gpui::ElementId::Name(format!("agent-earlier-{key}").into()))
                .role(gpui::Role::Button)
                .aria_label(if open {
                    "Hide the agent's earlier actions".to_string()
                } else {
                    format!("Show the agent's {} earlier actions", earlier.len())
                })
                .px_2()
                .rounded(px(4.))
                .cursor_pointer()
                .hover(|b| b.bg(tokens.surface_1))
                .child(label)
                .on_click(cx.listener(move |this, _, _, cx| {
                    if !this.consent.expanded.remove(&page) {
                        this.consent.expanded.insert(page.clone());
                    }
                    cx.notify();
                }))
        });
        let stop = (!sessions.is_empty()).then(|| {
            gpui_shell::probe_wrap(
                "agent-bar-stop".into(),
                Default::default(),
                div()
                    .id(gpui::ElementId::Name(format!("agent-stop-{key}").into()))
                    .role(gpui::Role::Button)
                    .aria_label(if sessions.len() > 1 {
                        "Stop: end the access to pages of every agent using this page"
                    } else {
                        "Stop: end this agent's access to pages"
                    })
                    .px_2()
                    .rounded(px(4.))
                    .text_xs()
                    .cursor_pointer()
                    .text_color(tokens.text)
                    .hover(|b| b.bg(tokens.surface_1))
                    .child("Stop")
                    .on_click(cx.listener(move |this, _, _, cx| this.stop_agents(&sessions, cx)))
                    .into_any_element(),
            )
        });
        let row = div()
            .id(gpui::ElementId::Name(format!("agent-bar-{key}").into()))
            .role(gpui::Role::Status)
            .aria_label(text.clone())
            .h(px(24.))
            .px_2()
            .flex()
            .items_center()
            .gap_2()
            .child(div().flex_1().min_w_0().overflow_hidden().child(text))
            .children(toggle)
            .children(stop);
        Some(
            div()
                .flex_none()
                .flex()
                .flex_col()
                .bg(tokens.surface_0)
                .text_xs()
                .text_color(tokens.subtext)
                .child(row)
                .when(open, |d| {
                    d.children(
                        earlier
                            .into_iter()
                            .map(|summary| div().px_2().pb_1().child(summary)),
                    )
                })
                .into_any_element(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use perch_core::protocol::ConsentTarget;

    fn request(id: &str, expires_at: u64) -> ServerMessage {
        ServerMessage::AgentConsentRequest {
            request_id: id.into(),
            session_id: "s1".into(),
            agent: "Claude".into(),
            workspace_id: "w1".into(),
            target: ConsentTarget {
                kind: "local_pages".into(),
                origin: None,
                file: None,
            },
            class: "observe".into(),
            title: "Let Claude use browser pages in perch?".into(),
            detail: "d".into(),
            allow_label: "Allow local pages".into(),
            expires_at,
            project: None,
        }
    }

    #[test]
    fn cards_show_oldest_first_until_closed_or_expired_and_the_bar_follows_grants() {
        let mut consent = Consent::default();
        assert!(consent.apply(&request("a", 100)));
        assert!(consent.apply(&request("b", 300)));
        assert!(!consent.apply(&request("a", 100)), "a card is shown once");
        assert_eq!(consent.shown(50).unwrap().request_id, "a");
        assert_eq!(
            consent.shown(150).unwrap().request_id,
            "b",
            "an expired card is not shown"
        );
        consent.apply(&ServerMessage::AgentConsentClosed {
            request_id: "b".into(),
            outcome: "allowed".into(),
        });
        assert!(consent.shown(150).is_none());

        let key = "w1\n\0browser\nhttp://localhost:3000/";
        assert_eq!(consent.bar(key, "w1", "http://localhost:3000/"), None);
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![ConsentGrant {
                session_id: "s1".into(),
                agent: "claude".into(),
                workspace_id: "w1".into(),
                target: ConsentTarget {
                    kind: "local_pages".into(),
                    origin: None,
                    file: None,
                },
                since: 1,
            }],
            projects: vec![],
        });
        // Until the checked core's consent link is up, the bar says Stop can't reach it.
        let (text, _) = consent.bar(key, "w1", "http://localhost:3000/").unwrap();
        assert_eq!(text, format!("Claude may use this page. {UNREACHABLE}"));
        consent.linked = true;
        let (text, stop) = consent.bar(key, "w1", "http://localhost:3000/").unwrap();
        assert_eq!(
            (text.as_str(), stop),
            ("Claude may use this page", vec!["s1".to_string()])
        );
        assert_eq!(
            consent.bar(key, "w1", "https://bank.test/"),
            None,
            "a grant for local pages covers no other site"
        );
        assert_eq!(
            consent.bar(
                "w2\n\0browser\nhttp://localhost:3000/",
                "w2",
                "http://localhost:3000/"
            ),
            None
        );
        consent.apply(&ServerMessage::BrowserActivity {
            page_id: perch_core::browser_agent::page_id(key),
            session_id: "s1".into(),
            agent: "claude".into(),
            verb: "click".into(),
            summary: "clicked an element".into(),
            at: 2,
        });
        assert_eq!(
            consent.bar(key, "w1", "http://localhost:3000/").unwrap().0,
            "Claude may use this page: clicked an element"
        );
        consent.apply(&ServerMessage::BrowserActivity {
            page_id: perch_core::browser_agent::page_id(key),
            session_id: "s1".into(),
            agent: "claude".into(),
            verb: "click".into(),
            summary: "clicked another element".into(),
            at: 3,
        });
        assert_eq!(consent.earlier(key), vec!["clicked an element".to_string()]);
        // A drawer page's key names no workspace: the bar is told it.
        let drawer = "drawer\nd1";
        consent.apply(&ServerMessage::BrowserActivity {
            page_id: perch_core::browser_agent::page_id(drawer),
            session_id: "s1".into(),
            agent: "claude".into(),
            verb: "click".into(),
            summary: "clicked".into(),
            at: 4,
        });
        assert_eq!(
            consent
                .bar(drawer, "w1", "http://localhost:3000/")
                .unwrap()
                .1,
            vec!["s1".to_string()],
            "Stop is offered on a drawer page too"
        );
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![],
            projects: vec![],
        });
        assert_eq!(
            consent.bar(key, "w1", "http://localhost:3000/"),
            Some((
                "Claude used this page: clicked another element".into(),
                Vec::new()
            )),
            "after Stop the bar says what happened, with nothing left to stop"
        );
        let opened = "w1\n\0browser\nblank:agent-1a2b3c4d";
        // The person allowed the run that site in this window.
        consent.given.push(Given {
            request_id: "c9".into(),
            session_id: "s1".into(),
            grant: Some(Grant::Origin("https://example.com".into())),
            upload: None,
            confirmed: false,
            project: None,
        });
        consent.apply(&ServerMessage::BrowserAgentOpen {
            key: opened.into(),
            workspace_id: "w1".into(),
            session_id: "s1".into(),
            url: "https://example.com/".into(),
            request_id: None,
        });
        assert!(consent
            .bar(opened, "w1", "https://example.com/")
            .unwrap()
            .0
            .starts_with("Opened by An agent, without your logins"));
    }

    #[test]
    fn stop_ends_every_agent_that_may_use_the_page_whichever_the_bar_names() {
        let mut consent = Consent::default();
        let key = "w1\n\0browser\nhttp://localhost:3000/";
        let grant = |session: &str, agent: &str, kind: &str, origin: Option<&str>| ConsentGrant {
            session_id: session.into(),
            agent: agent.into(),
            workspace_id: "w1".into(),
            target: ConsentTarget {
                kind: kind.into(),
                origin: origin.map(String::from),
                file: None,
            },
            since: 1,
        };
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![
                grant("s1", "claude", "local_pages", None),
                grant("s2", "codex", "origin", Some("http://localhost:3000")),
                grant("s3", "pi", "origin", Some("https://example.com")),
                // Pictures of a site reach no page by themselves.
                grant("s4", "omp", "pictures", Some("http://localhost:3000")),
            ],
            projects: vec![],
        });
        consent.apply(&ServerMessage::BrowserActivity {
            page_id: perch_core::browser_agent::page_id(key),
            session_id: "s2".into(),
            agent: "codex".into(),
            verb: "click".into(),
            summary: "clicked an element".into(),
            at: 2,
        });
        let (text, stop) = consent.bar(key, "w1", "http://localhost:3000/").unwrap();
        assert!(text.starts_with("Codex"), "{text}");
        assert_eq!(stop, vec!["s1".to_string(), "s2".to_string()]);
    }

    #[test]
    fn a_stop_holds_commands_here_until_the_core_answers_it_on_their_channel() {
        let mut consent = Consent::default();
        let grant = |session: &str| ConsentGrant {
            session_id: session.into(),
            agent: "claude".into(),
            workspace_id: "w1".into(),
            target: ConsentTarget {
                kind: "local_pages".into(),
                origin: None,
                file: None,
            },
            since: 1,
        };
        let stopped = |session: Option<&str>| ServerMessage::BrowserStopped {
            session_id: session.map(str::to_string),
        };
        consent.stopped.insert("s1".into());
        consent.stopped.insert("s2".into());
        // Grants come over the consent socket, which commands do not: even ones that lack the session release nothing.
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![],
            projects: vec![],
        });
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![grant("s2")],
            projects: vec![],
        });
        assert_eq!(consent.stopped.len(), 2, "grants are on another channel");
        // The core's answer to a Stop, behind every command it sent before.
        consent.apply(&stopped(Some("s2")));
        assert!(consent.stopped.contains("s1") && !consent.stopped.contains("s2"));
        consent.apply(&stopped(Some("s3")));
        assert!(consent.stopped.contains("s1"), "another session's Stop");
        consent.stopped.insert("s1".into());
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![grant("s1")],
            projects: vec![],
        });
        consent.apply(&stopped(None));
        assert!(consent.stopped.is_empty(), "a Stop of every run");
        // The consent link closed before Stop's marker came: it never will, nor a command of that link, so nothing is
        // held any more, and nothing is left to answer or stop here.
        consent.stopped.insert("s1".into());
        assert!(consent.lost());
        assert!(consent.grants.is_empty() && consent.stopped.is_empty());
    }

    #[test]
    fn a_card_answers_a_click_only_once_it_has_stood_still_for_a_moment() {
        let start = std::time::Instant::now();
        let here = gpui::point(gpui::px(8.), gpui::px(600.));
        let at = |placed, id, origin, covered, active, now| {
            Placed::at(placed, id, origin, covered, active, now)
        };
        let placed = at(None, "c1", here, false, true, start);
        assert!(!Placed::settled(Some(&placed), "c1", start), "just shown");
        let later = start + SETTLE;
        let placed = at(Some(placed), "c1", here, false, true, later);
        assert!(
            Placed::settled(Some(&placed), "c1", later),
            "still there a second on"
        );
        assert!(
            !Placed::settled(Some(&placed), "c2", later),
            "another card's click"
        );
        // It moved: the click may have been aimed at what was there.
        let moved = at(
            Some(placed.clone()),
            "c1",
            gpui::point(gpui::px(8.), gpui::px(560.)),
            false,
            true,
            later,
        );
        assert!(!Placed::settled(Some(&moved), "c1", later));
        // A menu over it where the pointer is: once it goes, the click may have been aimed at the menu.
        let covered = at(Some(placed.clone()), "c1", here, true, true, later);
        assert!(!Placed::settled(Some(&covered), "c1", later));
        let uncovered = at(Some(covered), "c1", here, false, true, later + SETTLE / 2);
        assert!(!Placed::settled(Some(&uncovered), "c1", later + SETTLE / 2));
        assert!(Placed::settled(Some(&uncovered), "c1", later + SETTLE));
        // The next card in the same place starts again too.
        let next = at(Some(placed.clone()), "c2", here, false, true, later);
        assert!(!Placed::settled(Some(&next), "c2", later));
        assert!(Placed::settled(Some(&next), "c2", later + SETTLE));
        assert!(!Placed::settled(None, "c1", later), "a card never drawn");
        // Behind another app's window: it waits from when Perch is in front, so the click that brings it there
        // answers nothing, however long the card stood behind.
        let behind = at(Some(placed), "c1", here, false, false, later);
        assert!(!Placed::settled(Some(&behind), "c1", later + SETTLE * 10));
        let front = at(Some(behind), "c1", here, false, true, later + SETTLE * 10);
        assert!(!Placed::settled(Some(&front), "c1", later + SETTLE * 10));
        assert!(Placed::settled(Some(&front), "c1", later + SETTLE * 11));
    }

    #[test]
    fn a_page_here_acts_only_on_what_the_person_allowed_in_this_window() {
        let card =
            |id: &str, kind: &str, origin: Option<&str>| ServerMessage::AgentConsentRequest {
                request_id: id.into(),
                session_id: "s1".into(),
                agent: "claude".into(),
                workspace_id: "w1".into(),
                target: ConsentTarget {
                    kind: kind.into(),
                    origin: origin.map(str::to_string),
                    file: None,
                },
                class: "act".into(),
                title: "t".into(),
                detail: "d".into(),
                allow_label: "Allow".into(),
                expires_at: u64::MAX,
                project: None,
            };
        let bank = "https://bank.test/account";
        let mut consent = Consent::default();
        let may = |consent: &Consent, verb: &str, url: &str, to: Option<&str>| {
            consent.permits(Some("s1"), verb, url, to).is_ok()
        };
        // A core that is not the real one may raise cards, and may say it granted anything: nothing acts.
        consent.apply(&card("c1", "origin", Some("https://bank.test")));
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![ConsentGrant {
                session_id: "s1".into(),
                agent: "claude".into(),
                workspace_id: "w1".into(),
                target: Grant::Origin("https://bank.test".into()).target(),
                since: 1,
            }],
            projects: vec![],
        });
        for verb in [
            "click", "type", "snapshot", "text", "shot", "goto", "upload", "evaluate",
        ] {
            assert!(
                !may(&consent, verb, bank, Some(bank)),
                "{verb} with no Allow here"
            );
        }
        // Until the link to the checked core is up, not even a local page is read, and an Allow records nothing.
        assert!(!may(&consent, "snapshot", "http://localhost:3000/", None));
        consent.give("c1");
        assert!(consent.given.is_empty());
        consent.linked = true;
        assert!(
            may(&consent, "snapshot", "http://localhost:3000/", None),
            "a local page is read"
        );
        assert!(may(&consent, "where", bank, None));
        assert_eq!(
            consent.permits(Some("s1"), "click", "http://localhost:3000/", None),
            Err("no_window_grant"),
            "acting on a local page needs an Allow too"
        );
        // The person's Allow here: that site, that run, reads and actions; pictures and other sites ask apart.
        consent.give("c1");
        assert!(may(&consent, "click", bank, None));
        assert!(may(&consent, "snapshot", bank, None));
        assert!(!may(&consent, "shot", bank, None), "pictures ask apart");
        assert!(
            !may(&consent, "goto", bank, Some("https://evil.test/")),
            "nor elsewhere"
        );
        assert!(!may(&consent, "back", bank, Some("https://evil.test/")));
        assert!(may(&consent, "goto", bank, Some("https://bank.test/other")));
        assert!(
            consent.permits(Some("s2"), "click", bank, None).is_err(),
            "another run"
        );
        // An upload's Allow is one upload.
        consent.apply(&card("c2", "upload", Some("https://bank.test")));
        consent.give("c2");
        assert!(may(&consent, "upload", bank, None));
        consent.uploaded("s1", bank);
        assert!(!may(&consent, "upload", bank, None));
        // Answered otherwise elsewhere: this window's Allow grants nothing.
        consent.apply(&card("c3", "pictures", Some("https://bank.test")));
        consent.give("c3");
        assert!(may(&consent, "shot", bank, None));
        consent.apply(&ServerMessage::AgentConsentClosed {
            request_id: "c3".into(),
            outcome: "not_now".into(),
        });
        assert!(!may(&consent, "shot", bank, None));
        // The core listed it, then no longer does (the run ended): gone here too.
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![],
            projects: vec![],
        });
        assert!(may(&consent, "click", bank, None), "not yet listed: kept");
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![ConsentGrant {
                session_id: "s1".into(),
                agent: "claude".into(),
                workspace_id: "w1".into(),
                target: Grant::Origin("https://bank.test".into()).target(),
                since: 1,
            }],
            projects: vec![],
        });
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![],
            projects: vec![],
        });
        assert!(!may(&consent, "click", bank, None), "listed, then not");
        // A page an agent opens loads only where the person allowed that run in this window.
        let agent_page = "w1\n\0browser\nblank:agent-0a1b2c3d";
        let open = |url: &str| ServerMessage::BrowserAgentOpen {
            key: agent_page.into(),
            workspace_id: "w1".into(),
            session_id: "s1".into(),
            url: url.into(),
            request_id: None,
        };
        assert!(!consent.apply(&open("https://evil.test/")));
        assert_eq!(
            consent.opens(agent_page, "w1", "s1", "https://evil.test/"),
            Err("no_window_grant"),
            "refused, and answered so the core asks again"
        );
        assert!(consent.opened.is_empty());
        consent.apply(&card("c5", "origin", Some("https://bank.test")));
        consent.give("c5");
        // Never one of the person's own pages, nor another workspace's: only the agent form.
        for key in [
            "w1\n\0browser\nhttps://bank.test/",
            "w2\n\0browser\nblank:agent-0a1b2c3d",
            "w1\n\0browser\nblank:agent-",
            "w1\n\0browser\nblank:agent-0a1b\n\0browser\nx",
        ] {
            assert_eq!(
                consent.opens(key, "w1", "s1", "https://bank.test/a"),
                Err("bad_request"),
                "{key:?}"
            );
        }
        assert!(consent.apply(&open("https://bank.test/a")));
        // Where a navigation goes, refused apart from the page: the core forgets only that site's grant.
        assert_eq!(
            consent.permits(Some("s1"), "goto", bank, Some("https://evil.test/")),
            Err("no_window_grant_destination")
        );
        assert_eq!(
            consent.permits(Some("s1"), "goto", "https://evil.test/", Some(bank)),
            Err("no_window_grant")
        );
        assert_eq!(
            consent.permits(Some("s1"), "back", bank, Some("about:blank")),
            Ok(()),
            "back to a blank entry needs no site's Allow"
        );
        // A new connection may be another core: no Allow given before counts.
        consent.apply(
            &serde_json::from_value(serde_json::json!({
                "type": "server.info", "hostname": "h", "isSsh": false, "platform": "macOS"
            }))
            .unwrap(),
        );
        assert!(!may(&consent, "click", bank, None));
        // The link goes: nothing acts.
        consent.apply(&card("c4", "origin", Some("https://bank.test")));
        consent.give("c4");
        assert!(consent.lost());
        assert!(!may(&consent, "click", bank, None));
        assert!(!consent.linked);
    }

    #[test]
    fn a_projects_answer_lets_its_runs_use_local_pages_here_until_it_ends() {
        let local = "http://localhost:3000/";
        let shop = || ConsentProject {
            id: "p1".into(),
            name: "Shop".into(),
        };
        let told = |projects: Vec<ConsentProject>| ServerMessage::AgentConsentGrants {
            grants: vec![],
            projects,
        };
        let asked = |project: Option<ConsentProject>| {
            let mut message = request("c1", u64::MAX);
            if let ServerMessage::AgentConsentRequest { project: of, .. } = &mut message {
                *of = project;
            }
            message
        };
        let allowed = || {
            let mut consent = Consent {
                linked: true,
                ..Default::default()
            };
            consent.apply(&asked(Some(shop())));
            consent.give_project("c1");
            consent
        };
        // Whether `session`, about to use a page of Project `project`, may `verb` there.
        let may = |consent: &mut Consent, session: &str, project: &str, verb: &str, url: &str| {
            consent.admit(session, Some(project));
            consent.permits(Some(session), verb, url, None).is_ok()
        };
        let mut consent = allowed();
        assert!(
            may(&mut consent, "s1", "p1", "click", local),
            "the run that asked"
        );
        assert!(
            may(&mut consent, "s2", "p1", "click", local),
            "a sub-session of the Project"
        );
        assert!(consent.permits(Some("s2"), "open", "", Some(local)).is_ok());
        assert!(
            !may(&mut consent, "s3", "p2", "click", local),
            "another Project's run"
        );
        for (verb, url) in [
            ("click", "https://bank.test/"),
            ("upload", local),
            ("shot", "https://bank.test/"),
        ] {
            assert!(
                !may(&mut consent, "s2", "p1", verb, url),
                "{verb} on {url} still asks"
            );
        }
        // The core lists it, then no longer does (Stop or Settings in another window): it ends here too.
        consent.apply(&told(vec![shop()]));
        assert!(may(&mut consent, "s2", "p1", "click", local));
        consent.apply(&told(vec![]));
        assert!(
            !may(&mut consent, "s2", "p1", "click", local),
            "with what it gave"
        );
        assert_eq!(consent.allowed_projects().count(), 0);
        // Settings ends it here, whatever the core hears.
        let mut consent = allowed();
        consent.end_project("p2");
        assert!(may(&mut consent, "s1", "p1", "click", local));
        consent.end_project("p1");
        assert!(!may(&mut consent, "s1", "p1", "click", local));
        // The link to the core, a new connection, and a card that closed otherwise.
        let mut consent = allowed();
        consent.lost();
        consent.linked = true;
        assert!(
            !may(&mut consent, "s1", "p1", "click", local),
            "the link went"
        );
        let mut consent = allowed();
        consent.apply(&ServerMessage::AgentConsentClosed {
            request_id: "c1".into(),
            outcome: "not_answered".into(),
        });
        assert!(!may(&mut consent, "s1", "p1", "click", local), "too late");
        // A card without a Project, and one that is not about local pages, give none.
        let mut consent = Consent {
            linked: true,
            ..Default::default()
        };
        consent.apply(&asked(None));
        consent.give_project("c1");
        assert!(!may(&mut consent, "s1", "p1", "click", local));
    }
}
