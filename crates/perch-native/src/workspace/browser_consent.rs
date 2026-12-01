//! The person's side of agent consent in this window (`agent.consent.v1`, DECISIONS 2026-11-30): the card an agent's
//! question waits on, and each page's agent bar with Stop. The window draws both itself, never a mod's screen (as the
//! Run question, `run_ask.rs`): a screen any mod could clone must not be able to answer for the person. Both sit in
//! the layout's flow (the card at the foot of the main area, the bar above its page), so no native page view ever
//! covers them, and neither takes the keyboard. Only the card's own buttons answer a card; Stop is also the person's
//! own key, `agent.consent.stop` (DECISIONS 2026-12-01), which no mod may run. Each button names what it does for
//! VoiceOver. The card's buttons ignore clicks for a second after it appears or moves ([`SETTLE`]).
//!
//! The core decides everything: this keeps the cards and grants it broadcast, sends the person's answer, and draws.

use super::*;
use perch_core::protocol::{ConsentGrant, ServerMessage};
use std::collections::VecDeque;

/// Most recent agent actions an agent bar keeps per page.
const HISTORY: usize = 5;

/// How long a card's buttons ignore clicks after it appears or moves, as browsers' permission prompts do: a click aimed
/// at what stood there a moment before must not land on Allow.
const SETTLE: std::time::Duration = std::time::Duration::from_secs(1);

/// Where the shown card was drawn, and since when it has stood there.
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Placed {
    request_id: String,
    origin: gpui::Point<gpui::Pixels>,
    since: std::time::Instant,
}

impl Placed {
    /// Card `request_id` drawn at `origin` at `now`: `placed` while neither changed and nothing was drawn over the
    /// card where the pointer is (`covered`: a menu, a popover), a new start otherwise.
    fn at(
        placed: Option<Placed>,
        request_id: &str,
        origin: gpui::Point<gpui::Pixels>,
        covered: bool,
        now: std::time::Instant,
    ) -> Placed {
        match placed {
            Some(placed)
                if !covered && placed.request_id == request_id && placed.origin == origin =>
            {
                placed
            }
            _ => Placed {
                request_id: request_id.to_string(),
                origin,
                since: now,
            },
        }
    }

    /// Whether a click on card `request_id` at `now` answers it.
    fn settled(placed: Option<&Placed>, request_id: &str, now: std::time::Instant) -> bool {
        placed.is_some_and(|placed| {
            placed.request_id == request_id && now.saturating_duration_since(placed.since) >= SETTLE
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
}

impl Consent {
    /// The consent link closed while the connection stays: its cards and grants are no longer this window's to answer
    /// or stop until the link opens again and is told them anew. Commands held since a Stop stay held. Whether
    /// anything shown changed.
    pub fn lost(&mut self) -> bool {
        let had = !self.cards.is_empty() || !self.grants.is_empty();
        self.cards.clear();
        self.grants.clear();
        had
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
                });
                true
            }
            ServerMessage::AgentConsentClosed { request_id, .. } => {
                let before = self.cards.len();
                self.cards.retain(|card| &card.request_id != request_id);
                before != self.cards.len()
            }
            ServerMessage::AgentConsentGrants { grants } => {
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
            ServerMessage::BrowserAgentOpen {
                key,
                session_id,
                url,
                ..
            } => {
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
                // A new connection carries no command sent before.
                self.stopped.clear();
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
        let mut sessions: Vec<String> = covering.iter().map(|g| g.session_id.clone()).collect();
        sessions.sort();
        sessions.dedup();
        Some((text, sessions))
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
    /// A message of the consent family, an agent's page or its activity: kept and drawn.
    /// The window's consent link closed (`Update::ConsentLost`).
    pub fn on_consent_lost(&mut self, cx: &mut Context<Self>) {
        if self.consent.lost() {
            cx.notify();
        }
    }

    pub(super) fn on_agent_consent(&mut self, message: &ServerMessage, cx: &mut Context<Self>) {
        // An opened page starts at the agent's address when its tab arrives (`browser_frame`), in a store of its own
        // (`view.rs`).
        if self.consent.apply(message) {
            cx.notify();
        }
    }

    /// The person's answer to card `request_id`; the core takes the first answer from any window. A click before the
    /// card stood still for [`SETTLE`] answers nothing.
    fn answer_consent(&mut self, request_id: &str, allow: bool, cx: &mut Context<Self>) {
        if !Placed::settled(
            self.consent.placed.borrow().as_ref(),
            request_id,
            std::time::Instant::now(),
        ) {
            return;
        }
        self.send_to_core(crate::client::consent_answer_frame(request_id, allow), cx);
    }

    /// Stop: the grants of these sessions end at once.
    fn stop_agents(&mut self, sessions: &[String], cx: &mut Context<Self>) {
        // Commands for them already on their way run nothing here.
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
        // Grants and cards come only from a core that speaks `agent.consent.v1`: with none, nothing to stop.
        if self.consent.grants.is_empty() && self.consent.cards.is_empty() {
            return Some(Err("No agent may use pages now.".into()));
        }
        let every: Vec<String> = self
            .consent
            .grants
            .iter()
            .map(|g| g.session_id.clone())
            .collect();
        self.consent.stopped.extend(every);
        self.send_to_core(crate::client::consent_revoke_frame(None), cx);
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
        let id = card.request_id.clone();
        let button = |name: &'static str, label: String, primary: bool| {
            div()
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
        };
        let (no, yes, drawn) = (id.clone(), id.clone(), id.clone());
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
                .items_center()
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
                        .when(more > 0, |d| {
                            d.child(
                                div()
                                    .text_xs()
                                    .text_color(tokens.subtext)
                                    .child(format!("{more} more waiting")),
                            )
                        }),
                )
                .child(gpui_shell::probe_wrap(
                    "consent-not-now".into(),
                    Default::default(),
                    button("consent-not-now", "Not now".into(), false)
                        .on_click(
                            cx.listener(move |this, _, _, cx| this.answer_consent(&no, false, cx)),
                        )
                        .into_any_element(),
                ))
                .child(gpui_shell::probe_wrap(
                    "consent-allow".into(),
                    Default::default(),
                    button("consent-allow", card.allow_label.clone(), true)
                        .on_click(
                            cx.listener(move |this, _, _, cx| this.answer_consent(&yes, true, cx)),
                        )
                        .into_any_element(),
                ))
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
        });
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
        consent.apply(&ServerMessage::AgentConsentGrants { grants: vec![] });
        assert_eq!(
            consent.bar(key, "w1", "http://localhost:3000/"),
            Some((
                "Claude used this page: clicked another element".into(),
                Vec::new()
            )),
            "after Stop the bar says what happened, with nothing left to stop"
        );
        let opened = "w1\n\0browser\nblank:agent-1a2b3c4d";
        consent.apply(&ServerMessage::BrowserAgentOpen {
            key: opened.into(),
            workspace_id: "w1".into(),
            session_id: "s1".into(),
            url: "https://example.com/".into(),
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
        consent.apply(&ServerMessage::AgentConsentGrants { grants: vec![] });
        consent.apply(&ServerMessage::AgentConsentGrants {
            grants: vec![grant("s2")],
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
        });
        // The consent link closed: nothing left to answer or stop here, and held commands stay held.
        assert!(consent.lost());
        assert!(consent.grants.is_empty() && consent.stopped.contains("s1"));
        consent.apply(&stopped(None));
        assert!(consent.stopped.is_empty(), "a Stop of every run");
    }

    #[test]
    fn a_card_answers_a_click_only_once_it_has_stood_still_for_a_moment() {
        let start = std::time::Instant::now();
        let here = gpui::point(gpui::px(8.), gpui::px(600.));
        let placed = Placed::at(None, "c1", here, false, start);
        assert!(!Placed::settled(Some(&placed), "c1", start), "just shown");
        let later = start + SETTLE;
        let placed = Placed::at(Some(placed), "c1", here, false, later);
        assert!(
            Placed::settled(Some(&placed), "c1", later),
            "still there a second on"
        );
        assert!(
            !Placed::settled(Some(&placed), "c2", later),
            "another card's click"
        );
        // It moved: the click may have been aimed at what was there.
        let moved = Placed::at(
            Some(placed.clone()),
            "c1",
            gpui::point(gpui::px(8.), gpui::px(560.)),
            false,
            later,
        );
        assert!(!Placed::settled(Some(&moved), "c1", later));
        // A menu over it where the pointer is: once it goes, the click may have been aimed at the menu.
        let covered = Placed::at(Some(placed.clone()), "c1", here, true, later);
        assert!(!Placed::settled(Some(&covered), "c1", later));
        let uncovered = Placed::at(Some(covered), "c1", here, false, later + SETTLE / 2);
        assert!(!Placed::settled(Some(&uncovered), "c1", later + SETTLE / 2));
        assert!(Placed::settled(Some(&uncovered), "c1", later + SETTLE));
        // The next card in the same place starts again too.
        let next = Placed::at(Some(placed), "c2", here, false, later);
        assert!(!Placed::settled(Some(&next), "c2", later));
        assert!(Placed::settled(Some(&next), "c2", later + SETTLE));
        assert!(!Placed::settled(None, "c1", later), "a card never drawn");
    }
}
