//! Suggested tasks in the Terminal view: a lead shown as its terminal has no chat to carry the cards a
//! `perch suggest` left, so the window draws one compact line at the bottom of its pane, under the terminal, while a task
//! waits: the chip "Pending decisions (N)" (`stock:terminal-suggestions`, one copy per pane,
//! `terminal-suggestions#<tab id>`). Its height is reserved, never laid over the terminal: [`LINE`] while anything
//! waits, so the terminal's grid shrinks once when the chip comes and once when it goes. The chip opens the decisions
//! dialog (`stock:terminal-decisions`, a modal screen: Escape closes it and the keyboard goes back to the terminal),
//! which lists every waiting task and answers them. The core owns what the cards say and what each action does: the
//! window only asks for them (`suggestions.get`, again on `suggestions.changed`) and puts the person's click to the
//! core on the terminal's own connection, the one that holds the agent's input lease, as typing in it would
//! (`suggestion.act`; a terminal without the lease refuses, and the dialog says to take control).
//!
//! A bot's session also holds the bot's posts that wait for the person and messages from other sessions (`inbound.get`,
//! again on `inbound.changed`): the chip counts them and the dialog answers them (`inbound.act`), as the chat does. While
//! the bot is stopped no view can hold its input, so a post's answer and a task's Cancel go on the window's own
//! connection without it; the core takes them only then. When `inbound.get` fails while `suggestions.get` answers, what was
//! known of the bot stays and `inbound.get` is asked again after 2, 4 and 8 seconds ([`inbound_retry`]).

use super::context_bridge::{settled, within, Answer};
use super::*;
use futures::channel::oneshot;

/// What the core advertises when it keeps suggested tasks.
const CAPABILITY: &str = "suggestions.v1";
/// What a click says when the core did not answer in time: the task may have started, so it is never sent again.
const UNCONFIRMED: &str = "Perch did not confirm it. Check the sub-sessions before starting again.";
const DROPPED: &str = "The connection was lost. Check the sub-sessions before starting again.";
/// The same for a post or a held message.
const UNHEARD: &str =
    "Perch did not hear back, so it cannot say what happened. Look again before trying twice.";
/// The height of the chip's line (px).
const LINE: f32 = 28.;
/// The decisions dialog's screen id.
const DIALOG: &str = "terminal-decisions";
/// The action fields a screen may name, as `suggestion.act` takes them, and as `inbound.act` does.
const FIELDS: [&str; 5] = ["action", "suggestionId", "agent", "model", "effort"];
const INBOUND_FIELDS: [&str; 4] = ["action", "messageId", "postId", "text"];

#[derive(Default)]
pub(super) struct Suggestions {
    /// The cards the core last gave for each session shown (only those with a task waiting).
    cards: HashMap<String, Vec<Value>>,
    /// What each bot's session shown holds for its person (`inbound.state`: `held`, `posts`, `stopped`).
    inbound: HashMap<String, Value>,
    /// Sessions asked and not yet answered, and whether what they hold changed meanwhile.
    asking: HashMap<String, bool>,
    /// The connection went since they were asked: all of it is asked for again.
    stale: bool,
    /// The terminal whose decisions dialog is open.
    dialog: Option<String>,
}

/// How long to wait before asking again after the `attempt`th failure of `inbound.get` in a row (2, 4, then 8 seconds);
/// none after that: the next change the core tells, or a new connection, asks again.
fn inbound_retry(attempt: u8) -> Option<Duration> {
    (attempt < 3).then(|| Duration::from_secs(2 << attempt))
}

/// The tasks of these cards that wait for the person.
fn pending(cards: &[Value]) -> usize {
    cards
        .iter()
        .map(|card| {
            card["items"].as_array().map_or(0, |items| {
                items.iter().filter(|i| i["state"] == "pending").count()
            })
        })
        .sum()
}

/// What a bot's session holds that waits for the person: messages from other sessions, and the bot's posts as the core
/// counts them (`bots_waiting`: not the note to a refused sender).
fn held(inbound: &Value) -> usize {
    let posts = inbound["posts"].as_array().map_or(0, |posts| {
        posts
            .iter()
            .filter(|post| {
                post["kind"] != "refusal"
                    && matches!(
                        post["state"].as_str(),
                        Some("held" | "failed" | "unconfirmed" | "unresolved")
                    )
            })
            .count()
    });
    posts + inbound["held"].as_array().map_or(0, Vec::len)
}

/// Whether a card still has a task for the person to answer.
fn waiting(card: &Value) -> bool {
    card["items"]
        .as_array()
        .is_some_and(|items| items.iter().any(|item| item["state"] == "pending"))
}

impl Workspace {
    /// Asks the core for the cards of each agent terminal on screen that has none yet.
    pub(super) fn ask_for_suggestions(&mut self, cx: &mut Context<Self>) {
        let model = self.sidebar.read(cx).model();
        // What changed while the core was away was not told: it is asked for again once it is back. Until then what
        // was known stays, so an open dialog keeps what is being written in it.
        if !model.connected {
            self.suggestions.stale = true;
            return;
        }
        // A session that is no bot's any more (its bot started in another, or is gone) holds nothing of one.
        let leads = &model.store.sessions;
        self.suggestions.inbound.retain(|id, _| {
            leads
                .iter()
                .any(|s| s.id == *id && navigation::is_bot_lead(s))
        });
        let offered = model
            .store
            .local_capabilities
            .iter()
            .any(|c| c == CAPABILITY);
        if !offered {
            return;
        }
        let stale = std::mem::take(&mut self.suggestions.stale);
        let shown: Vec<String> = self
            .tabs
            .shown()
            .into_iter()
            .filter(|id| {
                self.panes
                    .get(id)
                    .is_some_and(|p| p.open.provider_id.is_some() && p.open.host_id == LOCAL)
            })
            .filter(|id| stale || !self.suggestions.cards.contains_key(id))
            .collect();
        if stale {
            self.suggestions.cards.retain(|id, _| shown.contains(id));
            self.suggestions.inbound.retain(|id, _| shown.contains(id));
        }
        for id in shown {
            self.ask_suggestions(id, cx);
        }
    }

    /// `suggestions.changed`: the cards of a session on screen (or shown before) are asked for again.
    pub fn on_suggestions_changed(&mut self, session_id: &str, cx: &mut Context<Self>) {
        self.chat_told(
            json!({"type": "suggestions.changed", "sessionId": session_id}),
            cx,
        );
        if self.suggestions.cards.contains_key(session_id)
            || self.tabs.shown().iter().any(|id| id == session_id)
        {
            self.ask_suggestions(session_id.to_string(), cx);
        }
    }

    /// `inbound.changed` for the chip and its dialog: a bot's session on screen (or shown before) is asked again.
    pub(super) fn bot_inbound_changed(&mut self, session_id: &str, cx: &mut Context<Self>) {
        if self.leads_a_bot(session_id, cx)
            && (self.suggestions.cards.contains_key(session_id)
                || self.tabs.shown().iter().any(|id| id == session_id))
        {
            self.ask_suggestions(session_id.to_string(), cx);
        }
    }

    fn ask_suggestions(&mut self, session_id: String, cx: &mut Context<Self>) {
        self.ask_attempt(session_id, 0, cx);
    }

    /// `attempt`: how many times `inbound.get` has failed in a row for this session (see [`inbound_retry`]).
    fn ask_attempt(&mut self, session_id: String, attempt: u8, cx: &mut Context<Self>) {
        if let Some(again) = self.suggestions.asking.get_mut(&session_id) {
            *again = true;
            return;
        }
        self.suggestions.asking.insert(session_id.clone(), false);
        let inbound = self.leads_a_bot(&session_id, cx).then(|| {
            self.ask(
                json!({"type": "inbound.get", "sessionId": session_id, "bots": true}),
                cx,
            )
        });
        let answer = self.ask(
            json!({"type": "suggestions.get", "sessionId": session_id}),
            cx,
        );
        cx.spawn(async move |this, cx| {
            let state = answer.await;
            let asked_inbound = inbound.is_some();
            let inbound = match inbound {
                Some(inbound) => inbound.await.ok().and_then(Result::ok),
                None => None,
            }
            .filter(|state| state["error"].is_null());
            let _ = this.update(cx, |ws, cx| {
                let again = ws.suggestions.asking.remove(&session_id);
                if again == Some(true) {
                    ws.ask_suggestions(session_id.clone(), cx);
                }
                // The connection went before the answer: asked again once it is back.
                let Ok(state) = state else {
                    return;
                };
                // The cards and what the bot holds are two answers: when only the second fails, what was known of it
                // stays (a number that is old, not one that is wrong) and it is asked for again, a few times.
                if let Some(inbound) = inbound {
                    ws.suggestions.inbound.insert(session_id.clone(), inbound);
                } else if asked_inbound {
                    if let Some(wait) = inbound_retry(attempt) {
                        let id = session_id.clone();
                        cx.spawn(async move |this, cx| {
                            cx.background_executor().timer(wait).await;
                            let _ = this.update(cx, |ws, cx| {
                                // A session on screen, or shown before (its cards are kept), as on `suggestions.changed`.
                                if ws.sidebar.read(cx).model().connected
                                    && (ws.suggestions.cards.contains_key(&id)
                                        || ws.tabs.shown().contains(&id))
                                {
                                    ws.ask_attempt(id, attempt + 1, cx);
                                }
                            });
                        })
                        .detach();
                    }
                }
                // Nothing known stays nothing shown; a session that cannot have cards is not asked again.
                let cards: Vec<Value> = state
                    .ok()
                    .and_then(|s| s["cards"].as_array().cloned())
                    .unwrap_or_default()
                    .into_iter()
                    .filter(waiting)
                    .collect();
                ws.suggestions.cards.insert(session_id, cards);
                cx.notify();
            });
        })
        .detach();
    }

    /// How much waits for the person at session `id`.
    fn decisions(&self, id: &str) -> usize {
        self.suggestions.cards.get(id).map_or(0, |c| pending(c))
            + self.suggestions.inbound.get(id).map_or(0, held)
    }

    /// The chip under terminal `id`: how much waits, when anything does.
    pub(super) fn suggestions_wanted(&self, id: &str) -> Option<Value> {
        let count = self.decisions(id);
        (count > 0).then(|| json!({ "id": id, "count": count }))
    }

    /// The height reserved under terminal `id` for its chip, when it has one.
    pub(super) fn suggestions_height(&self, id: &str) -> Option<f32> {
        (self.decisions(id) > 0).then_some(LINE)
    }

    /// What the decisions dialog of terminal `id` is given: its cards, what a bot's session holds, and whether this window
    /// may answer them (it holds the terminal's input).
    fn decisions_props(&self, id: &str, cx: &App) -> Value {
        let can_act = self
            .panes
            .get(id)
            .and_then(|p| p.view.as_ref())
            .is_some_and(|view| view.read(cx).can_stop());
        json!({
            "id": id, "canAct": can_act,
            "cards": self.suggestions.cards.get(id).cloned().unwrap_or_default(),
            "inbound": self.suggestions.inbound.get(id),
        })
    }

    /// The chip's press: opens the decisions dialog of terminal `tab`, while anything waits.
    pub fn open_suggestions(&mut self, tab: &str, cx: &mut Context<Self>) {
        if self.suggestions_wanted(tab).is_none() {
            return;
        }
        let props = self.decisions_props(tab, cx);
        self.suggestions.dialog = Some(tab.to_string());
        let opened = self.open_screen(
            DIALOG,
            props,
            None,
            Some(Box::new(|this, _, _, cx| {
                this.suggestions.dialog = None;
                cx.notify();
            })),
            cx,
        );
        if !opened {
            self.suggestions.dialog = None;
        }
    }

    /// The open dialog follows the cards, what is held and the input lease.
    pub(super) fn refresh_suggestions_dialog(&mut self, cx: &mut Context<Self>) {
        let Some(tab) = self.suggestions.dialog.clone() else {
            return;
        };
        if !self.screens.is_open(DIALOG) {
            self.suggestions.dialog = None;
            return;
        }
        let props = self.decisions_props(&tab, cx);
        if self.screens.props(DIALOG).is_none_or(|old| {
            ["id", "canAct", "cards", "inbound"]
                .iter()
                .any(|k| old.get(*k) != props.get(*k))
        }) {
            self.update_screen(DIALOG, props, cx);
        }
    }

    /// The dialog's click on card `card_id` of terminal `tab` (`action`, with the task and what Options chose): put to
    /// the core on the terminal's connection. Answers `{outcome, reason, results}`, a refusal when the window does not
    /// hold the terminal's input.
    pub fn suggestion_act(
        &mut self,
        tab: String,
        card_id: String,
        click: Value,
        cx: &mut Context<Self>,
    ) -> Answer {
        let mut frame = json!({"type": "suggestion.act", "sessionId": tab, "cardId": card_id, "generation": null});
        for key in FIELDS {
            if let Some(value) = click.get(key).filter(|v| !v.is_null()) {
                frame[key] = value.clone();
            }
        }
        if let Some(worktree) = click.get("worktree").and_then(Value::as_bool) {
            frame["worktree"] = worktree.into();
        }
        let typed = frame["action"] != "dismiss";
        self.decide(tab, frame, typed, [UNCONFIRMED, DROPPED], cx)
    }

    /// The dialog's click on what the bot's session `tab` holds (`action`, with the message or the post and its edited
    /// text), as [`Self::suggestion_act`].
    pub fn inbound_act(&mut self, tab: String, click: Value, cx: &mut Context<Self>) -> Answer {
        let mut frame = json!({"type": "inbound.act", "sessionId": tab, "generation": null});
        for key in INBOUND_FIELDS {
            if let Some(value) = click.get(key).filter(|v| !v.is_null()) {
                frame[key] = value.clone();
            }
        }
        let typed = click.get("postId").is_none();
        self.decide(tab, frame, typed, [UNHEARD; 2], cx)
    }

    /// Puts the person's answer `frame` at terminal `tab` to the core on the terminal's connection, whose input lease it
    /// needs; or, when the session's bot is stopped and nothing is `typed` into an agent, on the window's, without one.
    fn decide(
        &mut self,
        tab: String,
        mut frame: Value,
        typed: bool,
        [late, gone]: [&'static str; 2],
        cx: &mut Context<Self>,
    ) -> Answer {
        let Some(view) = self.panes.get(&tab).and_then(|p| p.view.clone()) else {
            return settled(Err("That terminal is gone.".into()));
        };
        let stopped = self.suggestions.inbound.get(&tab);
        let answer = if !typed && stopped.is_some_and(|state| state["stopped"] == true) {
            if let Some(fields) = frame.as_object_mut() {
                fields.remove("generation");
            }
            Some(self.ask(frame, cx))
        } else {
            view.read(cx).request(frame)
        };
        let Some(answer) = answer else {
            return settled(Ok(json!({
                "outcome": "refused",
                "reason": "Take control of this terminal first",
            })));
        };
        let timer = cx.background_executor().timer(Duration::from_secs(60));
        let (tx, rx) = oneshot::channel();
        cx.spawn(async move |this, cx| {
            let outcome = within(answer, timer, late, gone).await;
            // What was done changes the cards: ask again (the core also says so with `suggestions.changed`).
            let _ = this.update(cx, |ws, cx| {
                ws.ask_suggestions(tab, cx);
            });
            let _ = tx.send(outcome);
        })
        .detach();
        rx
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(states: &[&str]) -> Value {
        json!({"id": "c", "items": states.iter().enumerate().map(|(i, s)| json!({"id": format!("s{i}"), "state": s})).collect::<Vec<_>>()})
    }

    #[test]
    fn the_chip_counts_the_waiting_tasks_across_cards_and_ignores_answered_ones() {
        assert_eq!(pending(&[card(&["pending"])]), 1);
        assert_eq!(
            pending(&[card(&["pending", "pending", "started"]), card(&["pending"])]),
            3
        );
        assert_eq!(pending(&[card(&["started", "dismissed"])]), 0);
        assert_eq!(pending(&[]), 0);
    }

    #[test]
    fn a_failed_inbound_get_is_asked_again_three_times_with_longer_waits() {
        let waits: Vec<_> = (0..5).map(inbound_retry).collect();
        let secs = |s| Some(Duration::from_secs(s));
        assert_eq!(waits, [secs(2), secs(4), secs(8), None, None]);
    }

    #[test]
    fn a_bots_posts_count_while_they_wait_and_a_refused_senders_note_never() {
        let post = |kind: &str, state: &str| json!({"kind": kind, "state": state});
        let state = json!({"held": [{"id": "m"}], "posts": [
            post("reply", "held"), post("report", "failed"), post("reply", "unconfirmed"),
            post("delivery", "unresolved"), post("refusal", "failed"), post("reply", "posted"),
            post("reply", "dismissed"),
        ]});
        assert_eq!(held(&state), 5);
        assert_eq!(held(&json!({"held": []})), 0);
    }
}
