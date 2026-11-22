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

use super::context_bridge::{settled, within, Answer};
use super::*;
use futures::channel::oneshot;

/// What the core advertises when it keeps suggested tasks.
const CAPABILITY: &str = "suggestions.v1";
/// What a click says when the core did not answer in time: the task may have started, so it is never sent again.
const UNCONFIRMED: &str = "Perch did not confirm it. Check the sub-sessions before starting again.";
const DROPPED: &str = "The connection was lost. Check the sub-sessions before starting again.";
/// The height of the chip's line (px).
const LINE: f32 = 28.;
/// The decisions dialog's screen id.
const DIALOG: &str = "terminal-decisions";
/// The action fields a screen may name, as `suggestion.act` takes them.
const FIELDS: [&str; 5] = ["action", "suggestionId", "agent", "model", "effort"];

#[derive(Default)]
pub(super) struct Suggestions {
    /// The cards the core last gave for each session shown (only those with a task waiting).
    cards: HashMap<String, Vec<Value>>,
    /// Sessions asked and not yet answered.
    asking: HashSet<String>,
    /// The terminal whose decisions dialog is open.
    dialog: Option<String>,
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

/// Whether a card still has a task for the person to answer.
fn waiting(card: &Value) -> bool {
    card["items"]
        .as_array()
        .is_some_and(|items| items.iter().any(|item| item["state"] == "pending"))
}

impl Workspace {
    /// Asks the core for the cards of each agent terminal on screen that has none yet.
    pub(super) fn ask_for_suggestions(&mut self, cx: &mut Context<Self>) {
        let offered = self
            .sidebar
            .read(cx)
            .model()
            .store
            .local_capabilities
            .iter()
            .any(|c| c == CAPABILITY);
        if !offered {
            return;
        }
        let shown: Vec<String> = self
            .tabs
            .shown()
            .into_iter()
            .filter(|id| {
                self.panes
                    .get(id)
                    .is_some_and(|p| p.open.provider_id.is_some() && p.open.host_id == LOCAL)
            })
            .filter(|id| !self.suggestions.cards.contains_key(id))
            .collect();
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

    fn ask_suggestions(&mut self, session_id: String, cx: &mut Context<Self>) {
        if !self.suggestions.asking.insert(session_id.clone()) {
            return;
        }
        let answer = self.ask(
            json!({"type": "suggestions.get", "sessionId": session_id}),
            cx,
        );
        cx.spawn(async move |this, cx| {
            let state = answer.await.ok().and_then(Result::ok);
            let _ = this.update(cx, |ws, cx| {
                ws.suggestions.asking.remove(&session_id);
                // Nothing known stays nothing shown; a session that cannot have cards is not asked again.
                let cards: Vec<Value> = state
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

    /// The chip under terminal `id`: how many tasks wait, when any does.
    pub(super) fn suggestions_wanted(&self, id: &str) -> Option<Value> {
        let count = self.suggestions.cards.get(id).map_or(0, |c| pending(c));
        (count > 0).then(|| json!({ "id": id, "count": count }))
    }

    /// The height reserved under terminal `id` for its chip, when it has one.
    pub(super) fn suggestions_height(&self, id: &str) -> Option<f32> {
        let cards = self.suggestions.cards.get(id)?;
        (pending(cards) > 0).then_some(LINE)
    }

    /// What the decisions dialog of terminal `id` is given: its cards, and whether this window may answer them (it
    /// holds the terminal's input).
    fn decisions_props(&self, id: &str, cx: &App) -> Value {
        let can_act = self
            .panes
            .get(id)
            .and_then(|p| p.view.as_ref())
            .is_some_and(|view| view.read(cx).can_stop());
        json!({
            "id": id, "canAct": can_act,
            "cards": self.suggestions.cards.get(id).cloned().unwrap_or_default(),
        })
    }

    /// The chip's press: opens the decisions dialog of terminal `tab`, while a task waits.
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

    /// The open dialog follows the cards and the input lease.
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
            ["id", "canAct", "cards"]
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
        let Some(view) = self.panes.get(&tab).and_then(|p| p.view.clone()) else {
            return settled(Err("That terminal is gone.".into()));
        };
        let mut frame = json!({"type": "suggestion.act", "sessionId": tab, "cardId": card_id, "generation": null});
        for key in FIELDS {
            if let Some(value) = click.get(key).filter(|v| !v.is_null()) {
                frame[key] = value.clone();
            }
        }
        if let Some(worktree) = click.get("worktree").and_then(Value::as_bool) {
            frame["worktree"] = worktree.into();
        }
        let Some(answer) = view.read(cx).request(frame) else {
            return settled(Ok(json!({
                "outcome": "refused",
                "reason": "Take control of this terminal first",
            })));
        };
        let timer = cx.background_executor().timer(Duration::from_secs(60));
        let (tx, rx) = oneshot::channel();
        cx.spawn(async move |this, cx| {
            let outcome = within(answer, timer, UNCONFIRMED, DROPPED).await;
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
}
