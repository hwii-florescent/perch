//! The stock chat's scrolling in a real window, offscreen and with no core: a long transcript is drawn through a
//! window of its newest blocks, and the host (not script) follows the wheel. A wheel burst that crosses no edge of
//! what is drawn runs no script at all; one that reaches the top runs one handler to ask for the next page (and one
//! more when the host reports it kept the reader's place), however many wheel steps there are; and what is drawn stays
//! bounded however far up the reader goes.

use futures::channel::mpsc::unbounded;
use gpui::{
    point, px, size, AppContext as _, HeadlessAppContext, PlatformInput, ScrollDelta, ScrollEvent,
    Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::Update;
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

fn state() -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "agent.ui.get"]})));
    state.apply(&message(json!({"type": "session.list", "sessions": [
        {"id": "alpha", "title": "alpha", "cwd": "/work", "createdAt": 0, "status": "idle",
         "hostId": "local", "cliProviderId": "claude", "cliStarted": true}]})));
    state.apply(&message(
        json!({"type": "settings.current", "settings": {"defaultCwd": null, "chatMode": "ui"}}),
    ));
    state
}

/// `turns` questions, each with a short answer: `2 * turns` blocks, more than the newest 60 the chat draws first.
fn transcript(turns: usize) -> Value {
    let mut messages = vec![];
    let mut blocks = vec![];
    for n in 0..turns {
        messages.push(json!({"id": format!("u{n}"), "role": "user", "text": format!("Question {n}"), "thinking": "", "tools": []}));
        messages.push(json!({"id": format!("a{n}"), "role": "assistant", "text": format!("Answer {n}."), "thinking": "", "tools": []}));
        blocks.push(json!({"kind": "message", "id": format!("u{n}"), "turn": format!("u{n}")}));
        blocks.push(json!({"kind": "message", "id": format!("a{n}"), "turn": format!("u{n}")}));
    }
    json!({"version": 1, "revision": 1, "pid": 1, "providerSessionId": "p", "cwd": "/work", "model": "claude-haiku-4-5",
        "running": false, "truncated": false, "messages": messages, "transcript": {"blocks": blocks}})
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
}

impl Rig {
    fn ws<R>(
        &mut self,
        f: impl FnOnce(&mut Workspace, &mut Window, &mut gpui::Context<Workspace>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |ws, window, cx| f(ws, window, cx))
            .unwrap()
    }

    fn frame(&mut self, refresh: bool) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                probe::clear();
                if refresh {
                    window.refresh();
                }
                let _ = window.draw(cx);
            })
            .unwrap();
    }

    /// Frames until the timers and the screen have settled.
    fn settle(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..4 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.frame(true);
        }
        probe::records().into_values().collect()
    }

    fn drawn(&mut self) -> usize {
        self.settle()
            .iter()
            .filter(|r| r.name.contains("copy-message"))
            .count()
    }

    fn calls(&mut self) -> u64 {
        self.cx
            .update(|cx| cx.global::<WindowMods>().host.metrics())
            .script_calls()
    }

    /// `steps` wheel steps of `dy` pixels (positive: towards older messages) over the transcript, a frame after each.
    fn wheel(&mut self, steps: usize, dy: f32) {
        let at = self
            .settle()
            .iter()
            .find(|r| {
                r.name == "chat-list"
                    || r.name == "native-cli-chat"
                    || r.name.ends_with(":native-cli-chat")
            })
            .expect("the chat is drawn")
            .bounds
            .center();
        for step in 0..steps {
            let (calls, renders) = {
                let m = self
                    .cx
                    .update(|cx| cx.global::<WindowMods>().host.metrics());
                (m.script_calls(), m.script_renders())
            };
            if std::env::var("CHAT_SCROLL_TRACE").is_ok() {
                println!(
                    "  step {step}: calls {calls}, renders {renders}, drawn {}",
                    probe::records()
                        .keys()
                        .filter(|k| k.contains("copy-message"))
                        .count()
                );
            }
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    window.dispatch_event(
                        PlatformInput::Scroll(ScrollEvent {
                            position: at,
                            delta: ScrollDelta::Pixels(point(px(0.), px(dy))),
                            ..Default::default()
                        }),
                        cx,
                    );
                })
                .unwrap();
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.frame(false);
        }
    }
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-chat-scroll-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, _asked) = unbounded();
    let model = state().model();
    let window = cx
        .open_window(size(px(1000.), px(700.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(scratch.join("native-mods"), &workspace, window.into(), cx));
    let mut rig = Rig { cx, window };
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx)).unwrap();
    rig.settle();
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat("alpha", "claude", transcript(60));
        perch.flush(cx);
    });
    assert_eq!(rig.drawn(), 60, "the newest 60 of the 120 blocks are drawn");
    assert_eq!(
        rig.ws(|ws, _, cx| ws.screen_error("chat", cx)),
        None,
        "the chat draws within its budgets"
    );

    {
        let records = rig.settle();
        let list = records
            .iter()
            .find(|r| r.name == "chat-list")
            .unwrap()
            .bounds;
        let rows: Vec<f32> = records
            .iter()
            .filter(|r| r.name.starts_with("chat-user") || r.name.starts_with("chat-assistant"))
            .map(|r| f32::from(r.bounds.origin.y))
            .collect();
        println!(
            "chat scroll: list {:?}, {} rows from y {:?} to {:?}",
            list,
            rows.len(),
            rows.iter().cloned().fold(f32::MAX, f32::min),
            rows.iter().cloned().fold(f32::MIN, f32::max)
        );
    }
    let before = rig.calls();
    for _ in 0..50 {
        rig.cx.advance_clock(POLL);
        rig.cx.run_until_parked();
        rig.frame(false);
    }
    println!(
        "chat scroll: {} script calls over 50 idle frames",
        rig.calls() - before
    );
    // The first steps leave the end of the transcript (the host reports that once); the rest are away from every edge.
    rig.wheel(3, 40.);
    rig.settle();
    let before = rig.calls();
    rig.wheel(50, 40.);
    let spent = rig.calls() - before;
    println!("chat scroll: {spent} script calls over 50 wheel steps away from the edges");
    assert_eq!(
        spent, 0,
        "a wheel burst that crosses no edge runs no script"
    );
    assert_eq!(rig.drawn(), 60, "and draws nothing more");

    // Up to the edge: the page above is added when the reader comes within 200 px of the top, and the lines in view
    // stay where they were (the host scrolls by what the page added: row 30 of the new list is row 0 of the old).
    let viewport = |rig: &mut Rig| -> (f32, Vec<f32>) {
        let records = rig.settle();
        let top = f32::from(
            records
                .iter()
                .find(|r| r.name == "chat-list")
                .unwrap()
                .bounds
                .origin
                .y,
        );
        let mut rows: Vec<f32> = records
            .iter()
            .filter(|r| r.name.starts_with("chat-user") || r.name.starts_with("chat-assistant"))
            .map(|r| f32::from(r.bounds.origin.y))
            .collect();
        rows.sort_by(|a, b| a.partial_cmp(b).unwrap());
        (top, rows)
    };
    let before = rig.calls();
    let mut kept = false;
    for _ in 0..80 {
        let (top, rows) = viewport(&mut rig);
        let first = rows.iter().position(|y| *y >= top).expect("a row in view");
        rig.wheel(1, 40.);
        let (_, after) = viewport(&mut rig);
        if after.len() > rows.len() {
            assert_eq!(
                after.len(),
                90,
                "a page of 30 blocks was added above the newest 60"
            );
            let moved = after[first + 30] - (rows[first] + 40.);
            assert!(
                moved.abs() < 4.,
                "the row in view stays where it was, but moved by {moved} px"
            );
            kept = true;
            break;
        }
    }
    assert!(
        kept,
        "scrolling up reaches the top and asks for the page above"
    );
    let spent = rig.calls() - before;
    println!("chat scroll: {spent} script calls from the first step to the page above (the request and its renders)");

    // On to the top and a long way past it: one more page, and nothing for the steps that find nothing more.
    rig.wheel(120, 200.);
    assert_eq!(rig.drawn(), 120, "the whole transcript, within the window");
    let before = rig.calls();
    rig.wheel(120, 200.);
    let spent = rig.calls() - before;
    println!("chat scroll: {spent} script calls over 120 wheel steps against the top");
    assert_eq!(
        spent, 0,
        "steps against the top of everything run no script"
    );
    assert_eq!(rig.ws(|ws, _, cx| ws.screen_error("chat", cx)), None);
    println!("chat scroll window: ok");
    let _ = std::fs::remove_dir_all(&scratch);
}
