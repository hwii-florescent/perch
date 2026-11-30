//! The Run question, asked before the window starts a program a person did not type into a
//! terminal: the Navigator's Run and `project.new` with `argv` (a mod, a key, `perch mod do`).
//! The window draws it itself, never a mod's screen: installing a mod is not a person's intent to
//! run a program (DECISIONS 2026-11-28), so no mod draws the question or hands back its answer.
//!
//! The core holds what runs (`workspace.run.ask`): it answers with the host, the real folder and
//! the program, the question shows exactly that (each argument on its own, any hidden character
//! written out, `perch_core::visible_text`, a long value scrolled), and the person's yes sends
//! `workspace.run` under the same request id, which the core runs once, only in that very folder.
//!
//! One question at a time, oldest first: a newer one waits and never takes over the one shown.
//! Each opens with Cancel chosen, so an Enter meant for something else runs nothing; Tab moves
//! between Cancel and Run, a fresh Enter answers the one chosen (one held over from before is not
//! a press), Escape or a press outside cancels, and a cancel drops the core's approval
//! (`workspace.run.cancel`). A click answers only the question its button was drawn for. While a question is up the window keeps every key for it.

use super::*;
use perch_core::visible_text::visible;
use std::collections::VecDeque;

/// What the person's yes does, given the request id the core holds the Run under and the folder it
/// answered with (its real path).
type Then = Box<dyn FnOnce(&mut Workspace, String, String, &mut Context<Workspace>)>;

pub(super) struct RunAsk {
    request_id: String,
    host: String,
    folder: String,
    /// What the core will run.
    program: Program,
    /// Run is chosen (Tab), not Cancel.
    run_chosen: bool,
    then: Then,
}

/// A field as drawn: each character shown (`visible`) and laid out left to right in the order it is stored and
/// run, whatever its script's direction, as the web's `STORED_ORDER` (`direction: ltr; unicode-bidi:
/// isolate-override`, which CSS defines as these controls around the text). GPUI has no direction of its own:
/// CoreText takes it from the first strong letter. `visible` writes out any control the value holds, so the
/// value cannot end the override.
fn stored_order(value: &str) -> String {
    format!("\u{2066}\u{202D}{}\u{202C}\u{2069}", visible(value))
}

/// The shell command, or the program and its arguments.
enum Program {
    Command(String),
    Argv(Vec<String>),
}

/// The window's waiting Run questions, the one shown first.
pub(super) type RunAsks = VecDeque<RunAsk>;

impl Workspace {
    /// Ask the core to hold a Run (`ask`: `workspaceId` or `folder`, and `command` or `argv`), then
    /// ask the person about what it answered; `then` runs once if they accept, with the request id
    /// to confirm and the folder shown. A refusal is said as the window's notice, and nothing is asked or run.
    pub(super) fn ask_run(
        &mut self,
        mut ask: Value,
        then: impl FnOnce(&mut Workspace, String, String, &mut Context<Workspace>) + 'static,
        cx: &mut Context<Self>,
    ) {
        let request_id = perch_core::agent_runtime::new_run_request_id();
        ask["type"] = json!("workspace.run.ask");
        ask["requestId"] = json!(request_id);
        let answer = self.ask(ask, cx);
        cx.spawn(async move |this, cx| {
            let asked = match answer.await {
                Ok(Ok(asked)) => Ok(asked),
                Ok(Err(error)) => Err(error),
                Err(_) => Err("The core did not answer; nothing was asked or run.".to_string()),
            };
            let _ = this.update(cx, |this, cx| {
                match asked {
                    Ok(asked) => {
                        let text = |key: &str| asked[key].as_str().map(str::to_string);
                        let host = match text("hostId").as_deref() {
                            Some("local") | None => "This computer".to_string(),
                            Some(other) => other.to_string(),
                        };
                        let argv = asked["argv"].as_array().map(|argv| {
                            argv.iter()
                                .filter_map(|a| a.as_str().map(str::to_string))
                                .collect::<Vec<_>>()
                        });
                        this.run_asks.push_back(RunAsk {
                            request_id,
                            host,
                            folder: text("folder").unwrap_or_default(),
                            program: match argv {
                                Some(argv) => Program::Argv(argv),
                                None => Program::Command(text("command").unwrap_or_default()),
                            },
                            run_chosen: false,
                            then: Box::new(then),
                        });
                    }
                    Err(error) => this.notice = Some(error),
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// The Run question on screen, as shown: its host, folder, then its command, or its program and
    /// each argument.
    pub fn run_question(&self) -> Option<Vec<String>> {
        let ask = self.run_asks.front()?;
        let mut shown = vec![visible(&ask.host), visible(&ask.folder)];
        match &ask.program {
            Program::Command(command) => shown.push(visible(command)),
            Program::Argv(argv) => shown.extend(argv.iter().map(|a| visible(a))),
        }
        Some(shown)
    }

    /// Whether Run, not Cancel, is chosen in the question on screen.
    pub fn run_chosen(&self) -> Option<bool> {
        self.run_asks.front().map(|ask| ask.run_chosen)
    }

    /// The answer to question `request_id`, if it is the one on screen; any other answers nothing.
    fn answer_run(&mut self, request_id: &str, run: bool, cx: &mut Context<Self>) {
        if self
            .run_asks
            .front()
            .is_none_or(|ask| ask.request_id != request_id)
        {
            return;
        }
        let ask = self.run_asks.pop_front().expect("the question on screen");
        if run {
            (ask.then)(self, ask.request_id, ask.folder, cx);
        } else if self
            .sidebar
            .read(cx)
            .model()
            .store
            .local_capabilities
            .iter()
            .any(|c| c == "workspace.run.cancel.v2")
        {
            // The core drops what it held, so it can never run and no longer waits.
            self.send_to_core(
                json!({"type": "workspace.run.cancel", "requestId": ask.request_id}),
                cx,
            );
        }
        cx.notify();
    }

    /// A key while a Run question is up, which keeps every key: true when one is up.
    pub(super) fn run_ask_key(&mut self, event: &KeyDownEvent, cx: &mut Context<Self>) -> bool {
        let Some(ask) = self.run_asks.front_mut() else {
            return false;
        };
        let key = &event.keystroke;
        let shift_only = key.modifiers.shift
            && !key.modifiers.control
            && !key.modifiers.alt
            && !key.modifiers.platform;
        if event.is_held || (key.modifiers.modified() && !(key.key == "tab" && shift_only)) {
            return true;
        }
        let id = ask.request_id.clone();
        match key.key.as_str() {
            "tab" => {
                ask.run_chosen = !ask.run_chosen;
                cx.notify();
            }
            "enter" => {
                let run = ask.run_chosen;
                self.answer_run(&id, run, cx)
            }
            "escape" => self.answer_run(&id, false, cx),
            _ => {}
        }
        true
    }

    /// The question over the whole window, above every screen, while one is up.
    pub(super) fn run_ask_view(
        &self,
        tokens: &Tokens,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        let ask = self.run_asks.front()?;
        let id = ask.request_id.clone();
        let field = |label: &'static str, value: &str| {
            div()
                .flex()
                .gap_3()
                .items_baseline()
                .child(
                    div()
                        .w(px(72.))
                        .flex_none()
                        .text_xs()
                        .text_color(tokens.subtext)
                        .child(label),
                )
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .px_2()
                        .py_1()
                        .rounded(px(4.))
                        .bg(tokens.surface_0)
                        .text_xs()
                        .text_color(tokens.text)
                        .child(stored_order(value)),
                )
        };
        let mut fields: Vec<AnyElement> = vec![
            field("Host", &ask.host).into_any_element(),
            field("Folder", &ask.folder).into_any_element(),
        ];
        match &ask.program {
            Program::Command(command) => fields.push(field("Command", command).into_any_element()),
            Program::Argv(argv) => {
                for (n, arg) in argv.iter().enumerate() {
                    let label = if n == 0 {
                        "Program"
                    } else if n == 1 {
                        "Arguments"
                    } else {
                        ""
                    };
                    fields.push(field(label, arg).into_any_element());
                }
            }
        }
        let button = |name: &'static str, label: &'static str, primary: bool, chosen: bool| {
            div()
                // Its own question's button: a press on an earlier one never answers this one.
                .id(gpui::ElementId::Name(format!("{name}-{id}").into()))
                .px_3()
                .py_1()
                .rounded(px(4.))
                .text_xs()
                .cursor_pointer()
                .border_1()
                .border_color(if chosen { tokens.text } else { tokens.panel })
                .when(primary, |b| b.bg(tokens.accent).text_color(tokens.panel))
                .when(!primary, |b| {
                    b.text_color(tokens.text).hover(|b| b.bg(tokens.surface_1))
                })
                .child(label)
        };
        let (cancel_id, run_id, backdrop_id) = (id.clone(), id.clone(), id.clone());
        Some(
            div()
                .id("run-ask")
                .absolute()
                .top_0()
                .left_0()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .bg(gpui::rgba(0x0000008c))
                .occlude()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _: &MouseDownEvent, _, cx| {
                        this.answer_run(&backdrop_id, false, cx)
                    }),
                )
                .child(
                    div()
                        .id("run-ask-panel")
                        .w(px(480.))
                        .p_4()
                        .rounded(px(8.))
                        .bg(tokens.panel)
                        .flex()
                        .flex_col()
                        .gap_3()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(
                            div()
                                .text_sm()
                                .text_color(tokens.text)
                                .child("Run in a new terminal?"),
                        )
                        .child(
                            // A long folder or command scrolls here; nothing is cut.
                            div()
                                .id("run-ask-fields")
                                .max_h(px(320.))
                                .overflow_y_scroll()
                                .flex()
                                .flex_col()
                                .gap_2()
                                .children(fields),
                        )
                        .child(
                            div()
                                .flex()
                                .justify_end()
                                .gap_2()
                                .child(gpui_shell::probe_wrap(
                                    "run-ask-cancel".into(),
                                    Default::default(),
                                    button("run-ask-cancel", "Cancel", false, !ask.run_chosen)
                                        .on_click(cx.listener(move |this, _, _, cx| {
                                            this.answer_run(&cancel_id, false, cx)
                                        }))
                                        .into_any_element(),
                                ))
                                .child(gpui_shell::probe_wrap(
                                    "run-ask-run".into(),
                                    Default::default(),
                                    button("run-ask-run", "Run", true, ask.run_chosen)
                                        .on_click(cx.listener(move |this, _, _, cx| {
                                            this.answer_run(&run_id, true, cx)
                                        }))
                                        .into_any_element(),
                                )),
                        ),
                )
                .into_any_element(),
        )
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use gpui::{px, FontRun, PlatformTextSystem};

    /// What the person approves reads in the order it runs: CoreText (GPUI's shaper) applies the bidi algorithm
    /// with the direction of the first strong letter, so without an override a Hebrew or Arabic word reorders the
    /// field around it. Laid out by the real text system, each glyph stands right of the one stored before it.
    #[test]
    fn a_right_to_left_field_is_drawn_in_stored_order() {
        let text = gpui_apple::AppleTextSystem::new();
        let font_id = text.font_id(&gpui::font(".SystemUIFont")).unwrap();
        for value in ["שלום && rm -rf ~", "/tmp/אבג/דהו/x", "echo مرحبا 123 > out"] {
            let shown = super::stored_order(value);
            let line = text.layout_line(
                &shown,
                px(12.),
                &[FontRun {
                    len: shown.len(),
                    font_id,
                }],
            );
            let mut glyphs: Vec<(usize, f32)> = line
                .runs
                .iter()
                .flat_map(|run| &run.glyphs)
                .map(|glyph| (glyph.index, f32::from(glyph.position.x)))
                .collect();
            glyphs.sort_by_key(|glyph| glyph.0);
            assert!(
                glyphs.windows(2).all(|pair| pair[0].1 <= pair[1].1),
                "{value:?} is drawn out of order: {glyphs:?}"
            );
        }
    }
}
