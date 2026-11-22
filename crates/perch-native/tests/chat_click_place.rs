//! The stock chat keeps its place when the person clicks in it, in a real window offscreen with no core: expanding a
//! tool run, opening a subagent roster, copying a code block, and opening the Tasks and Pending decisions chips in
//! the middle of a long transcript leave the row under the pointer, and the rows around it, where they were (within
//! 1 px). Streaming output that arrives while the reader is in the middle does not move them or jump to the end; the
//! view follows new output only while the reader is at the end. `SHOT=<dir>` saves each case before and after.

use futures::channel::mpsc::unbounded;
use gpui::{
    point, px, size, AppContext as _, HeadlessAppContext, Modifiers, MouseButton, MouseDownEvent,
    MouseUpEvent, PlatformInput, ScrollDelta, ScrollEvent, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

fn state() -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "agent.ui.get", "suggestions.v1"]})));
    state.apply(&message(json!({"type": "session.list", "sessions": [
        {"id": "alpha", "title": "alpha", "cwd": "/work", "createdAt": 0, "status": "idle",
         "hostId": "local", "cliProviderId": "claude", "cliStarted": true}]})));
    state.apply(&message(
        json!({"type": "settings.current", "settings": {"defaultCwd": null, "chatMode": "ui"}}),
    ));
    state
}

/// `turns` turns, each a question, a folded run of two tool calls and an answer with a code block; a roster of
/// subagents after every fourth run; the agent's tasks. `tail` is appended to the newest answer (streamed output),
/// and `running` keeps the turn live.
fn transcript(turns: usize, revision: u64, tail: &str) -> Value {
    let mut messages = vec![];
    let mut blocks = vec![];
    let mut subagents = vec![];
    for n in 0..turns {
        // A code block in every fourth answer. The fixture stays under the script budget: a press in a window of 120 rich
        // blocks can take a render past 50 ms, and the chat that is stopped then starts afresh at its newest messages.
        let code = if n % 4 == 1 {
            format!("\n\n```ts\nconst n = {n};\n```")
        } else {
            String::new()
        };
        let answer = format!(
            "Answer {n}.{code}{}",
            if n + 1 == turns { tail } else { "" }
        );
        messages.push(json!({"id": format!("u{n}"), "role": "user", "text": format!("Question {n}"), "thinking": "", "tools": []}));
        messages.push(json!({"id": format!("a{n}"), "role": "assistant", "text": answer, "thinking": "", "tools": []}));
        blocks.push(json!({"kind": "message", "id": format!("u{n}"), "turn": format!("u{n}")}));
        blocks.push(json!({"kind": "run", "id": format!("r{n}"), "turn": format!("u{n}"), "summary": format!("Ran 2 commands ({n})"), "calls": 2, "failed": 0,
            "steps": (0..2).map(|s| json!({"id": format!("r{n}-{s}"), "kind": "tool", "label": format!("Ran step {s}"), "body": "",
                "tool": {"category": "command", "state": "completed", "output": "one
two
three
four"}})).collect::<Vec<_>>()}));
        blocks.push(json!({"kind": "message", "id": format!("a{n}"), "turn": format!("u{n}")}));
        if n % 4 == 0 {
            subagents.push(json!({"turn": format!("u{n}"), "after": format!("r{n}"), "working": false, "headline": "Ran 2 subagents",
                "verdictState": "completed", "verdict": "2 done", "agents": [
                    {"id": format!("s{n}-1"), "label": "Scout the files", "state": "completed", "stateLabel": "Done"},
                    {"id": format!("s{n}-2"), "label": "Run the tests", "state": "completed", "stateLabel": "Done"}]}));
        }
    }
    json!({"version": 1, "revision": revision, "pid": 1, "providerSessionId": "p", "cwd": "/work", "model": "claude-haiku-4-5",
        "running": !tail.is_empty(), "truncated": false, "messages": messages,
        "transcript": {"blocks": blocks, "subagents": subagents, "tasks": {"tasks": [
            {"content": "Read the code", "status": "completed"},
            {"content": "Fix it", "status": "in_progress", "activeForm": "Fixing it"},
            {"content": "Run the suite", "status": "pending"}]}}})
}

const TURNS: usize = 40;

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

    fn settle(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..5 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    probe::clear();
                    window.refresh();
                    let _ = window.draw(cx);
                })
                .unwrap();
        }
        probe::records().into_values().collect()
    }

    fn input(&mut self, input: PlatformInput) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(input, cx);
            })
            .unwrap();
        self.cx.advance_clock(POLL);
        self.cx.run_until_parked();
    }

    fn feed(&mut self, snapshot: Value) {
        self.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat("alpha", "claude", snapshot);
            perch.flush(cx);
        });
        self.settle();
    }

    fn list(&mut self) -> gpui::Bounds<gpui::Pixels> {
        self.settle()
            .into_iter()
            .find(|r| r.name == "chat-list")
            .expect("the transcript is drawn")
            .bounds
    }

    fn wheel(&mut self, steps: usize, dy: f32) {
        let at = self.list().center();
        for _ in 0..steps {
            self.input(PlatformInput::Scroll(ScrollEvent {
                position: at,
                delta: ScrollDelta::Pixels(point(px(0.), px(dy))),
                ..Default::default()
            }));
            self.settle();
        }
    }

    fn click_at(&mut self, at: gpui::Point<gpui::Pixels>) {
        let (button, modifiers) = (MouseButton::Left, Modifiers::default());
        self.input(PlatformInput::MouseDown(MouseDownEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
            first_mouse: false,
        }));
        self.input(PlatformInput::MouseUp(MouseUpEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
        }));
    }

    /// Each drawn transcript row's name and top: questions, answers, runs and rosters.
    fn rows(&mut self) -> Vec<(String, f32)> {
        let records = self.settle();
        records
            .iter()
            .filter(|r| {
                [
                    "chat-user",
                    "chat-assistant",
                    "chat-run",
                    ":native-cli-subagents",
                ]
                .iter()
                .any(|n| r.name.starts_with(n) || r.name.ends_with(n))
            })
            .map(|r| (r.name.to_string(), f32::from(r.bounds.origin.y)))
            .collect()
    }

    fn shot(&mut self, name: &str) {
        let Some(dir) = std::env::var_os("SHOT") else {
            return;
        };
        self.settle();
        let image = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.render_to_image().unwrap()
            })
            .unwrap();
        std::fs::create_dir_all(&dir).unwrap();
        image
            .save(std::path::Path::new(&dir).join(format!("{name}.png")))
            .unwrap();
    }

    fn error(&mut self) -> Option<String> {
        self.ws(|ws, _, cx| ws.screen_error("chat", cx))
    }
}

/// The record that `is` picks nearest the middle of the transcript's viewport.
fn middle(
    records: &[ProbeRecord],
    list: gpui::Bounds<gpui::Pixels>,
    is: &dyn Fn(&ProbeRecord) -> bool,
) -> Option<ProbeRecord> {
    let mid = f32::from(list.center().y);
    records
        .iter()
        .filter(|r| is(r))
        .filter(|r| {
            r.bounds.origin.y > list.origin.y + px(40.)
                && r.bounds.origin.y < list.origin.y + list.size.height - px(140.)
        })
        .min_by(|a, b| {
            (f32::from(a.bounds.origin.y) - mid)
                .abs()
                .total_cmp(&(f32::from(b.bounds.origin.y) - mid).abs())
        })
        .cloned()
}

/// A record named `name` or one of its numbered copies (`chat-run@4`).
fn named(name: &'static str) -> impl Fn(&ProbeRecord) -> bool {
    move |r| {
        r.name == name
            || r.name
                .strip_prefix(name)
                .is_some_and(|rest| rest.starts_with('@'))
    }
}

/// Wheels up a step at a time until a record `is` picks is near the middle of the viewport.
fn seek(rig: &mut Rig, what: &str, is: &dyn Fn(&ProbeRecord) -> bool) -> ProbeRecord {
    for _ in 0..40 {
        let list = rig.list();
        if let Some(found) = middle(&rig.settle(), list, is) {
            return found;
        }
        rig.wheel(1, 60.);
        if let Some(error) = rig.error() {
            panic!("seeking {what}, the chat was stopped: {error}");
        }
    }
    panic!("no {what} came into view");
}

/// Clicks `at` (a point of `clicked`), then checks that `clicked` and every row that was in view before the click
/// are where they were.
fn assert_kept(
    rig: &mut Rig,
    case: &str,
    clicked: &str,
    at: gpui::Point<gpui::Pixels>,
    after_click: impl FnOnce(&mut Rig),
) {
    let list = rig.list();
    let in_view = |rows: &[(String, f32)]| -> Vec<(String, f32)> {
        rows.iter()
            .filter(|(_, y)| {
                *y >= f32::from(list.origin.y) && *y < f32::from(list.origin.y + list.size.height)
            })
            .cloned()
            .collect()
    };
    let before = in_view(&rig.rows());
    let clicked_before = rig
        .settle()
        .into_iter()
        .find(|r| r.name == clicked)
        .map(|r| f32::from(r.bounds.origin.y));
    let in_transcript = clicked_before.is_some_and(|y| {
        y >= f32::from(list.origin.y) && y < f32::from(list.origin.y + list.size.height)
    });
    rig.shot(&format!("{case}-before"));
    rig.click_at(at);
    after_click(rig);
    rig.settle();
    rig.shot(&format!("{case}-after"));
    let after = rig.rows();
    let clicked_after = rig
        .settle()
        .into_iter()
        .find(|r| r.name == clicked)
        .map(|r| f32::from(r.bounds.origin.y));
    if let Some(error) = rig.error() {
        panic!("{case}: the chat was stopped: {error}");
    }
    if let (Some(b), Some(a)) = (clicked_before, clicked_after) {
        println!("  {case}: clicked {clicked} at y {b} -> {a}");
        assert!(
            (a - b).abs() <= 1.,
            "{case}: the clicked {clicked} moved from y {b} to {a}"
        );
    }
    let mut moved = vec![];
    for (name, y) in &before {
        match after.iter().find(|(n, _)| n == name) {
            Some((_, now)) if (now - y).abs() <= 1. => {}
            // A row below the clicked one moves by what the click opened or folded; only the rows above it hold.
            _ if in_transcript && clicked_before.is_some_and(|c| *y > c + 1.) => {}
            Some((_, now)) => moved.push(format!("{name} {y} -> {now}")),
            None => moved.push(format!("{name} {y} -> gone")),
        }
    }
    assert!(
        moved.is_empty(),
        "{case}: the rows in view moved: {moved:?}"
    );
    assert_eq!(rig.error(), None, "{case}: no script error");
    println!("chat click place: {case} kept");
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-chat-click-{}", std::process::id()));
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
        // One suggestion waits, so the Pending decisions chip shows.
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            if let ("chat.exchange", Some("suggestions.get")) = (kind, args["type"].as_str()) {
                let _ = tx.send(Ok(json!({"type": "suggestions.state", "sessionId": "alpha", "cards": [
                    {"id": "c1", "items": [{"id": "s1", "state": "pending", "task": "Check the docs", "agent": "claude"}]}]})));
            } else {
                std::mem::forget(tx);
            }
            rx
        }));
        perch.flush(cx);
    });
    let mut revision = 1;
    rig.feed(transcript(TURNS, revision, ""));
    rig.ws(|ws, _, cx| ws.on_suggestions_changed("alpha", cx));
    rig.settle();
    assert_eq!(rig.error(), None, "the chat draws within its budgets");

    // Into the middle of what is drawn, away from both edges.
    rig.wheel(30, 60.);
    println!("chat click place: list {:?}", rig.list());

    // A run's summary: the run opens below its summary.
    let run = seek(&mut rig, "a run", &named("chat-run-summary"));
    let at = run.bounds.center();
    assert_kept(&mut rig, "run-expand", &run.name.clone(), at, |_| {});
    // And folds again.
    assert_kept(&mut rig, "run-collapse", &run.name.clone(), at, |_| {});

    // A roster's headline.
    // The roster's headline is a button with no test id, the width of the column, right under a run.
    let runs: Vec<f32> = rig
        .settle()
        .iter()
        .filter(|r| named("chat-run")(r))
        .map(|r| f32::from(r.bounds.origin.y + r.bounds.size.height))
        .collect();
    let roster = seek(&mut rig, "a roster", &move |r| {
        r.name.starts_with("~n")
            && !r.name.contains(':')
            && r.bounds.size.width > px(600.)
            && r.bounds.size.height == px(24.)
            && runs
                .iter()
                .any(|end| (f32::from(r.bounds.origin.y) - end).abs() < 24.)
    });
    let at = point(roster.bounds.center().x, roster.bounds.origin.y + px(10.));
    assert_kept(&mut rig, "roster", &roster.name.clone(), at, |_| {});

    // A code block's Copy.
    // A code block's Copy sits at the right of its bar, under the answer's first line (the button is not probed).
    let answer = seek(&mut rig, "an answer with code", &|r| {
        named("chat-markdown")(r) && r.bounds.size.height > px(80.)
    });
    let at = point(
        answer.bounds.origin.x + answer.bounds.size.width - px(19.),
        answer.bounds.origin.y + px(46.),
    );
    assert_kept(&mut rig, "copy-code", &answer.name.clone(), at, |_| {});

    // The Tasks chip opens its popover over the transcript; clicking it again closes it.
    let records = rig.settle();
    let chip = records
        .iter()
        .find(|r| named("chat-tasks-chip")(r))
        .expect("the Tasks chip")
        .clone();
    assert_kept(
        &mut rig,
        "tasks-chip-open",
        &chip.name.clone(),
        chip.bounds.center(),
        |_| {},
    );
    assert_kept(
        &mut rig,
        "tasks-chip-close",
        &chip.name.clone(),
        chip.bounds.center(),
        |_| {},
    );

    // Pending decisions opens its dialog; Escape closes it and gives the composer the keyboard.
    let records = rig.settle();
    let chip = records
        .iter()
        .find(|r| named("chat-decisions-chip")(r))
        .expect("the Pending decisions chip")
        .clone();
    assert_kept(
        &mut rig,
        "decisions-chip",
        &chip.name.clone(),
        chip.bounds.center(),
        |rig| {
            rig.cx
                .update_window(rig.window.into(), |_, window: &mut Window, cx| {
                    window.dispatch_keystroke(gpui::Keystroke::parse("escape").unwrap(), cx)
                })
                .unwrap();
        },
    );

    // Output streams in while the reader is in the middle and clicks a run: nothing moves, and the view does not
    // jump to the end.
    let run = seek(&mut rig, "a run", &named("chat-run-summary"));
    let at = run.bounds.center();
    assert_kept(&mut rig, "streaming", &run.name.clone(), at, |rig| {
        let mut tail = String::new();
        for n in 0..6 {
            tail.push_str(&format!(
                "

Streamed line {n}."
            ));
            revision += 1;
            rig.feed(transcript(TURNS, revision, &tail));
        }
    });

    // At the end, the newest run opened and folded: it stays under the pointer too (the end is held only for output).
    rig.wheel(60, -200.);
    let newest = |rig: &mut Rig| {
        rig.settle()
            .into_iter()
            .filter(|r| named("chat-run-summary")(r))
            .max_by(|a, b| a.bounds.origin.y.partial_cmp(&b.bounds.origin.y).unwrap())
            .expect("a run at the end")
    };
    let run = newest(&mut rig);
    assert_kept(
        &mut rig,
        "end-expand",
        &run.name.clone(),
        run.bounds.center(),
        |_| {},
    );
    assert_kept(
        &mut rig,
        "end-collapse",
        &run.name.clone(),
        run.bounds.center(),
        |_| {},
    );

    // At the end the view follows new output.
    rig.wheel(60, -200.);
    let end = |rig: &mut Rig| {
        let list = rig.list();
        let last = rig
            .settle()
            .into_iter()
            .filter(|r| r.name.starts_with("chat-assistant"))
            .map(|r| r.bounds.origin.y + r.bounds.size.height)
            .fold(px(f32::MIN), |a, b| a.max(b));
        f32::from(list.origin.y + list.size.height - last)
    };
    let gap = end(&mut rig);
    let mut tail = String::from(
        "

At the end.",
    );
    for n in 0..6 {
        tail.push_str(&format!(
            "

More output {n}."
        ));
        revision += 1;
        rig.feed(transcript(TURNS, revision, &tail));
    }
    let after = end(&mut rig);
    println!("chat click place: newest answer ends {gap} px above the list's end, {after} px after more output");
    assert!(
        after >= 0. && after < 120.,
        "at the end the view follows new output ({gap} -> {after})"
    );

    // Followed to the end by output, with no wheel since: a click on the newest run still keeps it under the pointer,
    // and the output after it no longer moves the reader, who has left the end by opening it.
    let run = newest(&mut rig);
    assert_kept(
        &mut rig,
        "followed-expand",
        &run.name.clone(),
        run.bounds.center(),
        |_| {},
    );
    assert_kept(
        &mut rig,
        "followed-collapse",
        &run.name.clone(),
        run.bounds.center(),
        |_| {},
    );
    assert_kept(
        &mut rig,
        "followed-expand-output",
        &run.name.clone(),
        run.bounds.center(),
        |rig| {
            for n in 0..3 {
                tail.push_str(&format!("\n\nAfter the click {n}."));
                revision += 1;
                rig.feed(transcript(TURNS, revision, &tail));
            }
        },
    );
    assert_eq!(rig.error(), None);
    println!("chat click place: ok");
    let _ = std::fs::remove_dir_all(&scratch);
}
