//! The Run question, asked before the window starts a program a person did not type into a
//! terminal: the Navigator's Run and `project.new` with `argv` (a mod, a key, `perch mod do`).
//! The window draws it itself, never a mod's screen: installing a mod is not a person's intent to
//! run a program (DECISIONS 2026-11-28), so no mod draws the question or hands back its answer. It
//! shows the host, folder and command line as they will be used, any hidden character written out
//! (`perch_core::visible_text`), and runs only on the person's own press while it is up: Run
//! clicked, or a fresh Enter (one held over from before is not a press). While it is up the window
//! keeps every key for it, so one Enter answers one question; Escape, Cancel or a press outside
//! runs nothing. A newer question replaces an unanswered one, which never runs later.

use super::*;
use perch_core::visible_text::{is_hidden, visible};

type Then = Box<dyn FnOnce(&mut Workspace, &mut Context<Workspace>)>;

pub(super) struct RunAsk {
    host: String,
    folder: String,
    command: String,
    then: Then,
}

impl Workspace {
    /// Ask the person to run `command` on `host` in `folder`; `then` runs once if they accept.
    /// A command holding a character the question could not show as it runs is refused unasked.
    pub(super) fn ask_run(
        &mut self,
        host: &str,
        folder: String,
        command: String,
        then: impl FnOnce(&mut Workspace, &mut Context<Workspace>) + 'static,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        if command.trim().is_empty() || command.chars().any(is_hidden) {
            return Err(
                "Run takes one line without control or invisible formatting \
                        characters; nothing was asked or run."
                    .into(),
            );
        }
        self.run_ask = Some(RunAsk {
            host: host.to_string(),
            folder,
            command,
            then: Box::new(then),
        });
        cx.notify();
        Ok(())
    }

    /// The Run question on screen: its host, folder and command as shown.
    pub fn run_question(&self) -> Option<[String; 3]> {
        self.run_ask
            .as_ref()
            .map(|ask| [&ask.host, &ask.folder, &ask.command].map(|text| visible(text)))
    }

    fn answer_run(&mut self, run: bool, cx: &mut Context<Self>) {
        if let Some(ask) = self.run_ask.take() {
            if run {
                (ask.then)(self, cx);
            }
            cx.notify();
        }
    }

    /// A key while the Run question is up, which keeps every key: true when it is up.
    pub(super) fn run_ask_key(&mut self, event: &KeyDownEvent, cx: &mut Context<Self>) -> bool {
        if self.run_ask.is_none() {
            return false;
        }
        let key = &event.keystroke;
        if !event.is_held && !key.modifiers.modified() {
            match key.key.as_str() {
                "enter" => self.answer_run(true, cx),
                "escape" => self.answer_run(false, cx),
                _ => {}
            }
        }
        true
    }

    /// The question over the whole window, above every screen, while it is up.
    pub(super) fn run_ask_view(
        &self,
        tokens: &Tokens,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        let ask = self.run_ask.as_ref()?;
        let field = |label: &'static str, value: &str| {
            div()
                .flex()
                .gap_3()
                .items_baseline()
                .child(
                    div()
                        .w(px(64.))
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
                        .child(visible(value)),
                )
        };
        let button = |id: &'static str, label: &'static str, primary: bool| {
            div()
                .id(id)
                .px_3()
                .py_1()
                .rounded(px(4.))
                .text_xs()
                .cursor_pointer()
                .when(primary, |b| b.bg(tokens.accent).text_color(tokens.panel))
                .when(!primary, |b| {
                    b.text_color(tokens.text).hover(|b| b.bg(tokens.surface_1))
                })
                .child(label)
        };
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
                    cx.listener(|this, _: &MouseDownEvent, _, cx| this.answer_run(false, cx)),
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
                        .child(field("Host", &ask.host))
                        .child(field("Folder", &ask.folder))
                        .child(field("Command", &ask.command))
                        .child(
                            div()
                                .flex()
                                .justify_end()
                                .gap_2()
                                .child(button("run-ask-cancel", "Cancel", false).on_click(
                                    cx.listener(|this, _, _, cx| this.answer_run(false, cx)),
                                ))
                                .child(button("run-ask-run", "Run", true).on_click(
                                    cx.listener(|this, _, _, cx| this.answer_run(true, cx)),
                                )),
                        ),
                )
                .into_any_element(),
        )
    }
}
