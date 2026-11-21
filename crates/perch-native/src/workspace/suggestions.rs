//! Suggested tasks in the Terminal view: a lead shown as its terminal has no chat to carry the cards a
//! `perch suggest` left, so the window draws them in a bar under the terminal, at the bottom of its pane (`stock:terminal-suggestions`, one copy
//! per pane, `terminal-suggestions#<tab id>`, while a task waits there). The bar's height is reserved, never laid over
//! the terminal: [`LINE`] per row, at most [`VISIBLE`] rows before it scrolls, and [`PANEL`] more while a task's Options
//! are open, so the terminal's grid shrinks once when the bar comes, again if Options open, and once when it goes. The core owns what the cards say
//! and what each action does: the window only asks for them (`suggestions.get`, again on `suggestions.changed`) and
//! puts the person's click to the core on the terminal's own connection, the one that holds the agent's input lease,
//! as typing in it would (`suggestion.act`; a terminal without the lease refuses, and the bar says to take control).

use super::context_bridge::{settled, within, Answer};
use super::*;
use futures::channel::oneshot;

/// What the core advertises when it keeps suggested tasks.
const CAPABILITY: &str = "suggestions.v1";
/// What a click says when the core did not answer in time: the task may have started, so it is never sent again.
const UNCONFIRMED: &str = "Perch did not confirm it. Check the sub-sessions before starting again.";
const DROPPED: &str = "The connection was lost. Check the sub-sessions before starting again.";
/// A row of the bar, the most rows shown before it scrolls, and the Options panel under them (px).
const LINE: f32 = 32.;
const VISIBLE: usize = 3;
const PANEL: f32 = 76.;
/// The action fields a screen may name, as `suggestion.act` takes them.
const FIELDS: [&str; 5] = ["action", "suggestionId", "agent", "model", "effort"];

#[derive(Default)]
pub(super) struct Suggestions {
    /// The cards the core last gave for each session shown (only those with a task waiting).
    cards: HashMap<String, Vec<Value>>,
    /// Sessions asked and not yet answered.
    asking: HashSet<String>,
    /// The task whose Options are open in a session's bar.
    options: HashMap<String, String>,
}

/// The rows of a bar (`rowsOf` in the screen): each card's waiting tasks, and one more for a card of several.
fn rows(cards: &[Value]) -> usize {
    cards
        .iter()
        .map(|card| {
            let waiting = card["items"].as_array().map_or(0, |items| {
                items.iter().filter(|i| i["state"] == "pending").count()
            });
            waiting + usize::from(waiting > 1)
        })
        .sum()
}

/// A bar's height: its rows, up to [`VISIBLE`], and the Options panel while one is open.
fn bar_height(cards: &[Value], options_open: bool) -> f32 {
    rows(cards).min(VISIBLE) as f32 * LINE + if options_open { PANEL } else { 0. }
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
                // Options of a task that is gone close with it.
                let gone = ws.suggestions.options.get(&session_id).is_some_and(|open| {
                    !cards.iter().any(|c: &Value| {
                        c["items"].as_array().is_some_and(|i| {
                            i.iter()
                                .any(|i| i["id"] == *open && i["state"] == "pending")
                        })
                    })
                });
                if gone {
                    ws.suggestions.options.remove(&session_id);
                }
                ws.suggestions.cards.insert(session_id, cards);
                cx.notify();
            });
        })
        .detach();
    }

    /// The bar under terminal `id`: its cards, and whether this window may answer them (it holds the terminal's input).
    pub(super) fn suggestions_wanted(&self, id: &str, can_act: bool) -> Option<Value> {
        let cards = self.suggestions.cards.get(id).filter(|c| !c.is_empty())?;
        Some(json!({
            "id": id, "cards": cards, "canAct": can_act, "options": self.suggestions.options.get(id),
            "line": LINE, "visible": rows(cards).min(VISIBLE), "panel": PANEL,
        }))
    }

    /// The height reserved under terminal `id` for its bar, when it has one.
    pub(super) fn suggestions_height(&self, id: &str) -> Option<f32> {
        let cards = self.suggestions.cards.get(id).filter(|c| !c.is_empty())?;
        Some(bar_height(cards, self.suggestions.options.contains_key(id)))
    }

    /// The bar's Options for one task of terminal `tab` open, or closed with `None`.
    pub fn suggestion_options(&mut self, tab: &str, item: Option<String>, cx: &mut Context<Self>) {
        match item {
            Some(item) => self.suggestions.options.insert(tab.to_string(), item),
            None => self.suggestions.options.remove(tab),
        };
        cx.notify();
    }

    /// The bar's click on card `card_id` of terminal `tab` (`action`, with the task and what Options chose): put to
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
    fn the_bar_reserves_a_row_per_waiting_task_one_more_for_a_card_of_several_and_a_panel_for_options(
    ) {
        let one = card(&["pending"]);
        assert_eq!(bar_height(std::slice::from_ref(&one), false), LINE);
        assert_eq!(bar_height(std::slice::from_ref(&one), true), LINE + PANEL);
        // Two waiting tasks and a started one: two rows and the Start all row; the started one has none.
        let two = card(&["pending", "pending", "started"]);
        assert_eq!(rows(std::slice::from_ref(&two)), 3);
        // More than three rows scroll inside the bar: the height stops at three.
        assert_eq!(
            bar_height(&[two.clone(), two, one], false),
            VISIBLE as f32 * LINE
        );
        assert_eq!(rows(&[card(&["started"])]), 0);
    }
}
