//! The stock sidebar's budget at the owner's shape (10 projects, 44 sessions, 10 of them
//! sub-sessions of one lead, and 15 of them five bots' leads with two jobs each) on the React runtime, offscreen, no core. Prints first draw, a status
//! update that re-sorts a row, a refresh frame, and RSS with the sidebar and Settings.
//!
//! A release measurement (`cargo test --release -p perch-native --test screen_engine_measure`); a
//! debug build only says so, as its unoptimised glue cannot meet the shipped script budgets at
//! this shape. Asserted: the sidebar loads within the shipped budgets and draws every row, status
//! changes stay within them, a frame that changes nothing runs no script, and the times stay under
//! ceilings that catch a regression. The owner's targets are printed as met or missed.
//!
//! Then the chat's (`chat_budget`): 500 turns and a 2,000-line tool output in a tab whose view is Chat, first draw and
//! a streamed update, each script render under 50 ms; then a press (a run summary opened and folded) in a window of
//! 120 rich blocks (runs, subagent rosters, code blocks, tables), each script render under 30 ms (`chat_press`).
//! The largest `perch-ui` blocks (a 200 by 20 table; 200 tiles, steps and bars) draw within the same 50 ms
//! (`chat_perch_ui_budget`), and so do twenty diagrams and formulas in one reply (`chat_diagram_budget`).
//! `PERCH_MEASURE=chat` measures only that, `PERCH_MEASURE=chat-press` only the press.
//!
//! A Tab press through the sidebar's stops (`tab_press`): each press moves the focus and runs one describe; the 90th percentile
//! costs under 16 ms of script and the worst under 32 ms, from the key to the settled frame (`PERCH_MEASURE=tab` measures only that).
//! The Review's is in `git_many_files_window.rs`.

use futures::channel::mpsc::unbounded;
use gpui::{
    point, px, size, AppContext as _, HeadlessAppContext, Modifiers, MouseButton, MouseDownEvent,
    MouseUpEvent, PlatformInput, ScrollDelta, ScrollEvent, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::Update;
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::{Request, State};
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

const WIDTH: f32 = 1100.;
const HEIGHT: f32 = 1400.;
const SESSIONS: usize = 44;
const PROJECTS: usize = 10;
const KIDS: usize = 10;
/// The last sessions are the bots': each bot's lead, then its jobs.
const BOTS: usize = 5;
const BOT_JOBS: usize = 2;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

fn project(p: usize) -> Value {
    json!({"id": format!("p{p}"), "hostId": "local", "name": format!("project-{p}"),
           "path": format!("/code/project-{p}"), "favorite": p < 2, "createdAt": p, "updatedAt": 0})
}

/// `tick` moves which sessions are running, so each tick is one status change for the sidebar.
fn state(sessions: usize, tick: usize) -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "bots.v1"]})));
    let projects: Vec<Value> = (0..PROJECTS).map(project).collect();
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": projects})));
    let mut checkouts = vec![];
    for p in 0..PROJECTS {
        for w in 0..(if p < 3 { 2 } else { 1 }) {
            let path = format!("/code/project-{p}{}", if w == 1 { "-wt" } else { "" });
            checkouts.push(
                json!({"id": format!("w{p}-{w}"), "projectId": format!("p{p}"),
                "hostId": "local", "path": path, "name": format!("w{p}-{w}"), "dirty": w == 0,
                "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false}),
            );
        }
    }
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": projects, "workspaces": checkouts})));
    let first_lead = sessions - BOTS * (1 + BOT_JOBS);
    let list: Vec<Value> = (0..sessions)
        .map(|n| {
            let p = if n <= KIDS { 0 } else { n % PROJECTS };
            let cwd = format!(
                "/code/project-{p}{}",
                if p < 3 && n % 2 == 1 { "-wt" } else { "" }
            );
            let busy = n == 12 + tick % 20 || n.is_multiple_of(4);
            let mut session = json!({
                "id": format!("s{n}"), "title": format!("Session {n} doing some real work here"),
                "cwd": cwd, "createdAt": n, "status": if busy { "running" } else { "idle" },
                "hostId": "local", "projectId": format!("p{p}"),
                "cliProviderId": if n % 3 == 0 { "codex" } else { "claude" }});
            if (1..=KIDS).contains(&n) {
                session["parentSessionId"] = json!("s0");
            }
            if let Some(at) = n.checked_sub(first_lead) {
                let lead = n - at % (1 + BOT_JOBS);
                if n == lead {
                    session["botName"] = json!(format!("Bot {n}"));
                    session["cwd"] = json!(format!("/bots/{n}"));
                    session["projectId"] = json!("bots");
                } else {
                    session["parentSessionId"] = json!(format!("s{lead}"));
                }
            }
            session
        })
        .collect();
    state.apply(&message(json!({"type": "session.list", "sessions": list})));
    let bots: Vec<Value> = (first_lead..sessions)
        .step_by(1 + BOT_JOBS)
        .map(|n| {
            json!({"id": format!("b{n}"), "name": format!("Bot {n}"), "agent": "claude",
                "approval": "ask", "posting": "now", "allowlist": [], "secrets": [],
                "sources": [{"kind": "slack", "enabled": true}], "leadSessionId": format!("s{n}"),
                "state": "running", "subSessions": BOT_JOBS})
        })
        .collect();
    state.asked(&Request::Bots, "b");
    state.apply(&message(
        json!({"type": "bots.state", "requestId": "b", "bots": bots}),
    ));
    state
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

    fn settle(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.draw_frame(true);
        }
        probe::records().into_values().collect()
    }

    fn draw_frame(&mut self, refresh: bool) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                // A window the timers left dirty has drawn itself by now: without `refresh` its records stay.
                if refresh {
                    probe::clear();
                    window.refresh();
                }
                let _ = window.draw(cx);
            })
            .unwrap();
    }

    /// Session rows drawn: by parity name, or (names off, as a release build) by test id.
    fn rows(&self) -> usize {
        probe::records()
            .keys()
            .filter(|name| {
                name.starts_with("session-button:")
                    || (name.contains(":workspace-session-s") && !name.contains("-close-"))
            })
            .count()
    }

    fn metrics(&mut self) -> gpui_shell::RuntimeMetrics {
        self.cx
            .update(|cx| cx.global::<WindowMods>().host.metrics())
    }
}

/// A Claude transcript of `turns` turns as the core projects it (`NativeUiSnapshot`): each turn a question, a run of
/// two tool calls and an answer in Markdown; the last run's call printed `output_lines` lines. `tick` streams the
/// last answer on; `stamp` gives every message and block a new field, so each is a new entry (the screen copying
/// the whole transcript on every update, as before the feed).
fn transcript(turns: usize, output_lines: usize, tick: usize, stamp: Option<usize>) -> Value {
    let mut messages = vec![];
    let mut blocks = vec![];
    for n in 0..turns {
        let last = n + 1 == turns;
        let answer = format!(
            "Turn {n}: the change is in `src/lib.rs`, **two** functions moved and [the docs](https://example.com) say why.{}",
            if last { " more".repeat(tick) } else { String::new() }
        );
        messages.push(json!({"id": format!("u{n}"), "role": "user", "text": format!("Please look at part {n} of the code"), "thinking": "", "tools": []}));
        messages.push(json!({"id": format!("a{n}"), "role": "assistant", "text": answer, "thinking": "", "tools": []}));
        let output = if last {
            (0..output_lines)
                .map(|l| format!("line {l}: some tool output here"))
                .collect::<Vec<_>>()
                .join("\n")
        } else {
            "ok".into()
        };
        blocks.push(json!({"kind": "message", "id": format!("u{n}"), "turn": format!("u{n}")}));
        blocks.push(json!({"kind": "run", "id": format!("r{n}"), "turn": format!("u{n}"), "summary": "Read 2 files", "calls": 2, "failed": 0,
            "steps": [{"id": format!("r{n}-1"), "kind": "tool", "label": "Read src/lib.rs", "tool": {"state": "done"}},
                      {"id": format!("r{n}-2"), "kind": "tool", "label": "Ran cargo test", "tool": {"state": "done", "output": output}}]}));
        blocks.push(json!({"kind": "message", "id": format!("a{n}"), "turn": format!("u{n}")}));
    }
    if let Some(stamp) = stamp {
        for entry in messages.iter_mut().chain(blocks.iter_mut()) {
            entry["stamp"] = json!(stamp);
        }
    }
    json!({"version": 1, "revision": tick, "pid": 1, "providerSessionId": "p", "cwd": "/code/project-2",
           "model": "claude-haiku-4-5", "running": false, "messages": messages, "truncated": false,
           "transcript": {"blocks": blocks}})
}

/// A tab of session `s2` whose view is Chat, drawn.
fn chat_open(rig: &mut Rig, sessions: usize) {
    let mut state = state(sessions, 0);
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "agent.ui.get", "chat.diagrams.v1"]})));
    state.apply(&message(
        json!({"type": "settings.current", "settings": {"defaultCwd": null, "chatMode": "ui"}}),
    ));
    let model = state.model();
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
    });
    rig.ws(|ws, _, cx| ws.show_session("s2", cx)).unwrap();
    rig.settle();
}

/// The chat's budget with a long transcript: 500 turns and a 2,000-line tool output, in a tab whose view is Chat.
/// Prints the first draw and a streamed update, both as the feed sends it (only the entry that changed) and with
/// every entry new (the whole transcript re-sent, as before), and asserts each script render stays under 50 ms.
fn chat_budget(rig: &mut Rig, sessions: usize) {
    const TURNS: usize = 500;
    const LINES: usize = 2_000;
    chat_open(rig, sessions);
    let feed = |rig: &mut Rig, snapshot: Value| {
        rig.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat("s2", "claude", snapshot);
            perch.flush(cx);
        })
    };
    let step = |rig: &mut Rig, snapshot: Value| {
        let before = rig.metrics();
        let t = Instant::now();
        feed(rig, snapshot);
        rig.settle();
        let spent = rig.metrics().since(&before);
        (
            t.elapsed(),
            spent.slowest_script_render(),
            spent.script_render_time(),
        )
    };
    let (first, first_slowest, _) = step(rig, transcript(TURNS, LINES, 0, None));
    let copies = probe::records()
        .keys()
        .filter(|k| k.contains("copy-message"))
        .count();
    let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
    println!(
        "chat {TURNS} turns, {LINES}-line output: first draw {} (slowest script render {}); {copies} messages drawn; error {error:?}",
        ms(first),
        ms(first_slowest)
    );
    let mut after = vec![];
    let mut whole = vec![];
    for tick in 1..=6 {
        after.push(step(rig, transcript(TURNS, LINES, tick, None)));
        whole.push(step(rig, transcript(TURNS, LINES, tick, Some(tick))));
    }
    let report = |name: &str, rows: &mut Vec<(Duration, Duration, Duration)>| {
        rows.sort();
        let (took, slowest, script) = rows[rows.len() / 2];
        println!(
            "chat update, {name} (median of {}): {} (script render {}, slowest {})",
            rows.len(),
            ms(took),
            ms(script),
            ms(slowest)
        );
        slowest
    };
    let after_slowest = report("changed entry only", &mut after);
    let whole_slowest = report("every entry new (before)", &mut whole);
    let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
    assert_eq!(error, None, "the chat stays within the shipped budgets");
    for (what, slowest) in [("first draw", first_slowest), ("update", after_slowest)] {
        assert!(
            slowest <= Duration::from_millis(50),
            "a chat {what} script render took {} (budget 50 ms)",
            ms(slowest)
        );
    }
    let _ = whole_slowest;
    wheel_bursts(rig);
    chat_press(rig);
    // Last, in a tab of its own drawn from its newest message, so it moves no measurement above.
    rig.ws(|ws, _, cx| ws.show_session("s5", cx)).unwrap();
    rig.settle();
    chat_perch_ui_budget(rig, "s5", &transcript(TURNS, LINES, 6, Some(6)));
    rig.ws(|ws, _, cx| ws.show_session("s7", cx)).unwrap();
    rig.settle();
    chat_diagram_budget(rig, "s7", &transcript(TURNS, LINES, 6, Some(6)));
}

/// The most diagrams a message draws (`MAX_DIAGRAMS`): ten Mermaid diagrams and ten display formulas in one reply, as a
/// new turn at the end of `base` in `session`'s chat. The first draw and a streamed line after it each render in script
/// under 50 ms, every block is an engine slot (none left as code), and the engine stops neither. The pictures are drawn
/// by the core and decoded off the UI thread (`chat_visuals::decode_diagram`, bounded and tested there); with no core
/// here, the slots stay empty.
fn chat_diagram_budget(rig: &mut Rig, session: &str, base: &Value) {
    let set = |rig: &mut Rig, snapshot: Value| {
        rig.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat(session, "claude", snapshot);
            perch.flush(cx);
        });
        rig.settle();
    };
    set(rig, base.clone());
    let reply: String = (0..10)
        .map(|i| {
            format!(
                "Step {i}:\n\n```mermaid\nflowchart LR\n  A{i}[Agent] --> B{i}{{Ready?}}\n  B{i} -->|yes| C{i}[Picture]\n```\n\n$$\nx_{i} = \\frac{{-b \\pm \\sqrt{{b^2 - 4ac}}}}{{2a}}\n$$\n\n"
            )
        })
        .collect();
    let mut slowest = vec![];
    for tail in ["", " And one more line."] {
        let mut snapshot = base.clone();
        snapshot["messages"].as_array_mut().unwrap().extend([
            json!({"id": "u-dg", "role": "user", "text": "Draw it", "thinking": "", "tools": []}),
            json!({"id": "a-dg", "role": "assistant", "text": format!("{reply}That is all.{tail}"), "thinking": "", "tools": []}),
        ]);
        snapshot["transcript"]["blocks"]
            .as_array_mut()
            .unwrap()
            .extend([
                json!({"kind": "message", "id": "u-dg", "turn": "u-dg"}),
                json!({"kind": "message", "id": "a-dg", "turn": "u-dg"}),
            ]);
        let before = rig.metrics();
        let t = Instant::now();
        set(rig, snapshot);
        let spent = rig.metrics().since(&before);
        let when = if tail.is_empty() {
            "first draw"
        } else {
            "a line streamed after it"
        };
        println!(
            "chat diagrams, 10 Mermaid diagrams and 10 formulas, {when}: {} (script render {}, slowest in the run {})",
            ms(t.elapsed()),
            ms(spent.script_render_time()),
            ms(spent.slowest_script_render())
        );
        slowest.push((when, spent.slowest_script_render()));
    }
    let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
    assert_eq!(
        error, None,
        "the chat draws diagrams within the shipped budgets"
    );
    let held = perch_native::files::markdown::documents();
    assert!(
        held.iter().any(|d| d.starts_with("\nThat is all."))
            && held
                .iter()
                .all(|d| !d.contains("mermaid") && !d.contains("$$")),
        "every diagram and formula is an engine slot, not code: {:?}",
        held.iter()
            .map(|d| d.chars().take(40).collect::<String>())
            .collect::<Vec<_>>()
    );
    for (when, slowest) in slowest {
        assert!(
            slowest <= Duration::from_millis(50),
            "a script render of 20 diagrams, {when}, took {} (budget 50 ms)",
            ms(slowest)
        );
    }
}

/// The largest `perch-ui` blocks a message holds (`uiBlocks.ts`), drawn by the web's `PerchUi` on the runtime (up to its
/// `MAX_UI_ELEMENTS`): a table of 200 rows of 20 columns, and 200 tiles, 200 steps and 200 bars in one block. The first
/// draw and a streamed line after it each render in script under 50 ms, and the engine stops neither. Each arrives as a
/// new turn at the end of `base`, as an agent's reply does, in `session`'s chat.
fn chat_perch_ui_budget(rig: &mut Rig, session: &str, base: &Value) {
    let set = |rig: &mut Rig, snapshot: Value| {
        rig.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat(session, "claude", snapshot);
            perch.flush(cx);
        });
        rig.settle();
    };
    set(rig, base.clone());
    let columns: Vec<String> = (0..20).map(|c| format!("Column {c}")).collect();
    let rows: Vec<Vec<String>> = (0..200)
        .map(|r| (0..20).map(|c| format!("r{r} c{c}")).collect())
        .collect();
    let table = json!({"type": "table", "caption": "Every cell", "columns": columns, "rows": rows});
    let items = |f: &dyn Fn(usize) -> Value| (0..200).map(f).collect::<Vec<_>>();
    let states = ["todo", "doing", "done", "failed"];
    let lists = json!([
        {"type": "stats", "items": items(&|i| json!({"label": format!("Metric {i}"), "value": format!("{i}"), "hint": "per run"}))},
        {"type": "steps", "items": items(&|i| json!({"text": format!("Step {i}"), "state": states[i % 4]}))},
        {"type": "bars", "title": "Every bar", "items": items(&|i| json!({"label": format!("Bar {i}"), "value": i}))},
    ]);
    let mut slowest = vec![];
    for (what, block) in [
        ("a table of 200 rows of 20 columns", table),
        ("200 tiles, 200 steps and 200 bars", lists),
    ] {
        slowest.extend(chat_perch_ui_block(rig, &set, base, what, &block));
    }
    for (what, slowest) in slowest {
        assert!(
            slowest <= Duration::from_millis(50),
            "a script render of {what} took {} (budget 50 ms)",
            ms(slowest)
        );
    }
}

/// `base` with a new turn whose reply holds `block`, then a line streamed after it; the slowest script render of each.
fn chat_perch_ui_block(
    rig: &mut Rig,
    set: &dyn Fn(&mut Rig, Value),
    base: &Value,
    what: &str,
    block: &Value,
) -> Vec<(String, Duration)> {
    let snapshot = |tail: &str| {
        let mut snapshot = base.clone();
        snapshot["messages"].as_array_mut().unwrap().extend([
            json!({"id": "u-ui", "role": "user", "text": "Show every cell", "thinking": "", "tools": []}),
            json!({"id": "a-ui", "role": "assistant", "text": format!("Here:\n\n```perch-ui\n{block}\n```\n\nThat is all.{tail}"), "thinking": "", "tools": []}),
        ]);
        snapshot["transcript"]["blocks"]
            .as_array_mut()
            .unwrap()
            .extend([
                json!({"kind": "message", "id": "u-ui", "turn": "u-ui"}),
                json!({"kind": "message", "id": "a-ui", "turn": "u-ui"}),
            ]);
        snapshot
    };
    let mut slowest = vec![];
    for tail in ["", " And one more line."] {
        let before = rig.metrics();
        let t = Instant::now();
        set(rig, snapshot(tail));
        let spent = rig.metrics().since(&before);
        let when = if tail.is_empty() {
            "first draw"
        } else {
            "a line streamed after it"
        };
        println!(
            "chat perch-ui, {what}, {when}: {} (script render {}, slowest in the run {})",
            ms(t.elapsed()),
            ms(spent.script_render_time()),
            ms(spent.slowest_script_render())
        );
        slowest.push((format!("{what}, {when}"), spent.slowest_script_render()));
    }
    let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
    assert_eq!(
        error, None,
        "the chat draws {what} within the shipped budgets"
    );
    let held = perch_native::files::markdown::documents();
    assert!(
        held.iter().any(|d| d.starts_with("\nThat is all."))
            && held.iter().all(|d| !d.contains("perch-ui")),
        "the block is drawn as elements, not as code: {:?}",
        held.iter()
            .map(|d| d.chars().take(40).collect::<String>())
            .collect::<Vec<_>>()
    );
    slowest
}

/// A rich transcript of `turns` turns: each a question, a folded run of two tool calls, and an answer with a code
/// block, every other one a table too; a roster of subagents after every other run.
fn rich_transcript(turns: usize) -> Value {
    let mut messages = vec![];
    let mut blocks = vec![];
    let mut subagents = vec![];
    for n in 0..turns {
        let table = if n % 2 == 0 {
            "\n\n| File | Change | Lines |\n| --- | --- | --- |\n| `src/lib.rs` | moved two functions | 42 |\n| `src/main.rs` | new flag | 7 |\n| `README.md` | docs | 3 |"
        } else {
            ""
        };
        let answer = format!(
            "Turn {n}: the change is in `src/lib.rs`, **two** functions moved.\n\n```rust\nfn part_{n}() -> usize {{\n    let x = {n};\n    x * 2\n}}\n```{table}\n\nThat is all for part {n}."
        );
        messages.push(json!({"id": format!("u{n}"), "role": "user", "text": format!("Please look at part {n} of the code"), "thinking": "", "tools": []}));
        messages.push(json!({"id": format!("a{n}"), "role": "assistant", "text": answer, "thinking": "", "tools": []}));
        blocks.push(json!({"kind": "message", "id": format!("u{n}"), "turn": format!("u{n}")}));
        blocks.push(json!({"kind": "run", "id": format!("r{n}"), "turn": format!("u{n}"), "summary": format!("Ran 2 commands ({n})"), "calls": 2, "failed": 0,
            "steps": (0..2).map(|s| json!({"id": format!("r{n}-{s}"), "kind": "tool", "label": format!("Ran step {s}"), "body": "",
                "tool": {"category": "command", "state": "completed", "output": "one\ntwo\nthree\nfour"}})).collect::<Vec<_>>()}));
        blocks.push(json!({"kind": "message", "id": format!("a{n}"), "turn": format!("u{n}")}));
        if n % 2 == 0 {
            subagents.push(json!({"turn": format!("u{n}"), "after": format!("r{n}"), "working": false, "headline": "Ran 2 subagents",
                "verdictState": "completed", "verdict": "2 done", "agents": [
                    {"id": format!("s{n}-1"), "label": "Scout the files", "state": "completed", "stateLabel": "Done"},
                    {"id": format!("s{n}-2"), "label": "Run the tests", "state": "completed", "stateLabel": "Done"}]}));
        }
    }
    json!({"version": 1, "revision": 1, "pid": 1, "providerSessionId": "p-rich", "cwd": "/code/project-2",
           "model": "claude-haiku-4-5", "running": false, "messages": messages, "truncated": false,
           "transcript": {"blocks": blocks, "subagents": subagents}})
}

/// A press in a long, rich window: the transcript of `rich_transcript`, scrolled up until the drawn window holds 120
/// blocks, then a run's summary in the middle of the view opened and folded a few times (the first press also moves
/// the focus into the chat). Prints the slowest script render of a press and asserts it stays well under the 50 ms
/// budget, so the chat is not stopped and started afresh at its newest messages (a jump).
fn chat_press(rig: &mut Rig) {
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat("s2", "claude", rich_transcript(80));
        perch.flush(cx);
    });
    rig.settle();
    let records = rig.settle();
    let list = records
        .iter()
        .find(|r| r.name == "native-cli-chat" || r.name.ends_with(":native-cli-chat"))
        .expect("the chat is drawn")
        .bounds;
    // Run summaries: a release build draws without parity names, as the app does, so a summary is the full-width
    // pressable row 25.5 px high (a roster's headline under it is 24 px).
    let summaries = |rig: &mut Rig| {
        rig.settle()
            .into_iter()
            .filter(|r| {
                r.name.starts_with("~n")
                    && !r.name.contains(':')
                    && r.bounds.size.width > px(600.)
                    && r.bounds.size.height > px(25.)
                    && r.bounds.size.height < px(26.)
            })
            .collect::<Vec<_>>()
    };
    // Up through the history until 40 turns (120 blocks) are drawn.
    for _ in 0..20 {
        if summaries(rig).len() >= 40 {
            break;
        }
        for _ in 0..10 {
            wheel(rig, list.center(), 150.);
        }
    }
    // Back into the middle of what is drawn.
    for _ in 0..4 {
        wheel(rig, list.center(), -150.);
    }
    let drawn = summaries(rig).len();
    let mut slowest = Duration::ZERO;
    let mut worst = String::new();
    let mut busiest = Duration::ZERO;
    for press in 0..6 {
        let mid = f32::from(list.center().y);
        let run = summaries(rig)
            .into_iter()
            .filter(|r| {
                r.bounds.origin.y > list.origin.y + px(40.)
                    && r.bounds.origin.y < list.origin.y + list.size.height - px(200.)
            })
            .min_by(|a, b| {
                (f32::from(a.bounds.origin.y) - mid)
                    .abs()
                    .total_cmp(&(f32::from(b.bounds.origin.y) - mid).abs())
            })
            .expect("a run in view");
        let at = run.bounds.center();
        let before = rig.metrics();
        let t = Instant::now();
        // The engine's slowest render is the run's, not the press's: each frame's script render time is read instead
        // (a frame renders the chat at most once).
        let mut frame_worst = Duration::ZERO;
        let mut step = |rig: &mut Rig, f: &dyn Fn(&mut Rig)| {
            let was = rig.metrics();
            f(rig);
            let spent = rig.metrics().since(&was);
            frame_worst = frame_worst.max(spent.script_render_time());
        };
        for input in [
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            }),
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
            }),
        ] {
            step(rig, &|rig| {
                rig.cx
                    .update_window(rig.window.into(), |_, window: &mut Window, cx| {
                        window.dispatch_event(input.clone(), cx);
                    })
                    .unwrap()
            });
            step(rig, &|rig| {
                rig.cx.advance_clock(POLL);
                rig.cx.run_until_parked();
            });
            step(rig, &|rig| rig.draw_frame(false));
        }
        for _ in 0..4 {
            step(rig, &|rig| {
                rig.cx.advance_clock(POLL);
                rig.cx.run_until_parked();
            });
            step(rig, &|rig| rig.draw_frame(false));
        }
        let spent = rig.metrics().since(&before);
        println!(
            "chat press {press} ({}): {} in all, {} script calls, script {}, {} script renders taking {} (slowest {})",
            if press % 2 == 0 { "open" } else { "fold" },
            ms(t.elapsed()),
            spent.script_calls(),
            ms(spent.script_time()),
            spent.script_renders(),
            ms(spent.script_render_time()),
            ms(frame_worst)
        );
        busiest = busiest.max(spent.script_time());
        if frame_worst > slowest {
            slowest = frame_worst;
            worst = format!("press {press}");
        }
        let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
        assert_eq!(
            error, None,
            "a press in a rich window stays within the shipped budgets"
        );
    }
    println!(
        "chat press, {drawn} runs (of 80) drawn: slowest script render {} ({worst}); most script in one press {}",
        ms(slowest),
        ms(busiest)
    );
    // The budget is 50 ms; 30 leaves room for a slower Mac. Before a focus change stopped restyling every row and a
    // kept transcript stopped being rebuilt whole, the first press took 27 ms to render and 250 ms of script.
    assert!(
        slowest <= Duration::from_millis(30),
        "a press in a rich window took a script render of {} (budget 50 ms, target 30 ms)",
        ms(slowest)
    );
    assert!(
        busiest <= Duration::from_millis(100),
        "a press in a rich window took {} of script",
        ms(busiest)
    );
}

/// One wheel step of `dy` pixels (positive is towards older messages) over the transcript, then a frame.
fn wheel(rig: &mut Rig, at: gpui::Point<gpui::Pixels>, dy: f32) {
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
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
    rig.cx.advance_clock(POLL);
    rig.cx.run_until_parked();
    rig.draw_frame(false);
}

/// Wheel bursts over the long transcript: from the end, up through the history a long way, and inside the window that
/// is then drawn. Prints what each burst cost in script (calls into it, time, renders) and how many messages stay
/// drawn. The host scrolls the transcript itself, so a burst that crosses no edge runs no script; crossing the top
/// asks for the next page once, and what is drawn stays within the window.
fn wheel_bursts(rig: &mut Rig) {
    let at = {
        let records = probe::records();
        let chat = records
            .values()
            .find(|r| r.name == "native-cli-chat" || r.name.ends_with(":native-cli-chat"))
            .expect("the chat is drawn");
        chat.bounds.center()
    };
    let drawn = || {
        probe::records()
            .keys()
            .filter(|k| k.contains("copy-message"))
            .count()
    };
    let burst = |rig: &mut Rig, name: &str, steps: usize, dy: f32| {
        let before = rig.metrics();
        let t = Instant::now();
        for _ in 0..steps {
            wheel(rig, at, dy);
        }
        let spent = rig.metrics().since(&before);
        let took = t.elapsed();
        rig.settle();
        println!(
            "chat wheel burst, {name}: {steps} steps of {dy} px in {}: {} script calls, script {}, {} script renders (slowest {}); {} messages drawn",
            ms(took),
            spent.script_calls(),
            ms(spent.script_time()),
            spent.script_renders(),
            ms(spent.slowest_script_render()),
            drawn()
        );
        spent
    };
    // The transcript is pinned to its end: a short burst up from there.
    burst(rig, "from the end", 40, 30.);
    // Towards older messages for a long way: each page is one request, and what stays drawn is bounded.
    let mut most = 0;
    for round in 0..6 {
        burst(
            rig,
            &format!("up through the history, round {round}"),
            150,
            150.,
        );
        most = most.max(drawn());
    }
    // Back down a good way, then a burst that crosses no edge.
    burst(rig, "back down", 150, -150.);
    let spent = burst(rig, "inside the window", 40, 30.);
    println!("chat wheel burst: {} script calls over 40 wheel steps inside the window; most messages drawn at once {most}", spent.script_calls());
    assert!(
        most <= 150,
        "the drawn window stays bounded ({most} messages drawn)"
    );
    // Checked here, or a render cut while paging is reported by the next step that checks.
    let error = rig.ws(|ws, _, cx| ws.screen_error("chat", cx));
    assert_eq!(
        error, None,
        "paging through the history stays within the shipped budgets"
    );
}

/// The latest focus report of screen `key` (`{ active, order, describes }`).
fn focus_of(rig: &mut Rig, key: &str) -> Value {
    rig.cx.update(|cx| {
        mods::screens::mods(cx)
            .expect("mods are running")
            .1
            .focus_report(key)
            .unwrap_or(Value::Null)
    })
}

/// One key press, to the settled frame.
/// What the collection between frames has cost so far: runs, collections among them, and the wall time of the
/// runs that did not collect (the heap check, outside `script_time`).
fn heap_check(rig: &mut Rig) -> (u64, u64, Duration) {
    rig.cx
        .update(|cx| cx.global::<WindowMods>().host.collect_cost())
}

/// The check's cost of each press that ran it, as a line to print.
fn check_line(checks: &mut [Duration], presses: usize) -> String {
    checks.sort();
    format!(
        "heap check ran after {} of {presses} presses: median {}, worst {}",
        checks.len(),
        ms(checks.get(checks.len() / 2).copied().unwrap_or_default()),
        ms(checks.last().copied().unwrap_or_default())
    )
}

/// Adds a press's check to `checks` when it ran one.
fn note_check(
    checks: &mut Vec<Duration>,
    before: (u64, u64, Duration),
    after: (u64, u64, Duration),
) {
    // A run that collected is not a check: only the runs that did not are timed.
    if after.0 - before.0 > after.1 - before.1 {
        checks.push(after.2 - before.2);
    }
}

fn press(rig: &mut Rig, spec: &str) {
    let keystroke = gpui::Keystroke::parse_with_os(spec, gpui::OperatingSystem::Mac).unwrap();
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_keystroke(keystroke, cx)
        })
        .unwrap();
    rig.cx.advance_clock(POLL);
    rig.cx.run_until_parked();
    rig.draw_frame(false);
}

/// Tab and Shift-Tab through Settings > Keyboard, the page of every command (261 stops): each press costs, at the
/// 90th percentile, under 16 ms of script (the worst under 32 ms), as the sidebar's does.
fn settings_keyboard_press(rig: &mut Rig) {
    rig.ws(|ws, window, cx| {
        ws.run_command(
            "global.settings",
            Some(&json!({ "page": "keyboard" })),
            window,
            cx,
        )
    })
    .unwrap();
    rig.settle();
    assert_eq!(
        rig.ws(|ws, _, cx| ws.screen_error("settings", cx)),
        None,
        "Settings > Keyboard draws within the budgets"
    );
    press(rig, "tab");
    let mut times = vec![];
    let mut checks = vec![];
    // 90 presses forward walk past the first screenful, so the page scrolls to follow the focus.
    for spec in ["tab", "shift-tab"] {
        for _ in 0..90 {
            let metrics = rig.metrics();
            let checked = heap_check(rig);
            press(rig, spec);
            times.push(rig.metrics().since(&metrics).script_time());
            let after = heap_check(rig);
            note_check(&mut checks, checked, after);
        }
    }
    println!(
        "settings keyboard tab press {}",
        check_line(&mut checks, times.len())
    );
    times.sort();
    let (median, worst) = (times[times.len() / 2], *times.last().unwrap());
    println!(
        "settings keyboard tab press ({} presses): median {}, worst {}",
        times.len(),
        ms(median),
        ms(worst)
    );
    let p90 = times[times.len() * 9 / 10];
    assert!(
        p90 <= Duration::from_millis(16) && worst <= Duration::from_millis(32),
        "Tab presses on the Keyboard page took {} (90th percentile) and {} (worst) of script (budget 16 ms, worst 32 ms)",
        ms(p90),
        ms(worst)
    );
    assert_eq!(
        rig.ws(|ws, _, cx| ws.screen_error("settings", cx)),
        None,
        "Settings > Keyboard still draws within the budgets after the presses"
    );
    press(rig, "escape");
    rig.settle();
    // Opened again with the focus report on (names are fixed when a screen mounts): the page has its stops, and a press
    // moves the focus.
    let named = probe::named();
    probe::set_named(true);
    rig.ws(|ws, window, cx| {
        ws.run_command(
            "global.settings",
            Some(&json!({ "page": "keyboard" })),
            window,
            cx,
        )
    })
    .unwrap();
    rig.settle();
    press(rig, "tab");
    let report = focus_of(rig, "settings");
    let stops = report["order"].as_array().map_or(0, Vec::len);
    assert!(stops >= 255, "the Keyboard page has its stops: {stops}");
    let first = report["active"].clone();
    press(rig, "tab");
    assert_ne!(
        focus_of(rig, "settings")["active"],
        first,
        "a press moves the focus"
    );
    press(rig, "escape");
    rig.settle();
    probe::set_named(named);
}

/// Tab and Shift-Tab through the sidebar's stops (a screen of 44 sessions has about 140): each press moves the focus,
/// runs one describe and stays, at the 90th percentile, under 16 ms of script (the worst under 32 ms) (the keyboard is on the screen's own copy, so a press never
/// renders React again). The median and the worst are printed.
fn tab_press(rig: &mut Rig) {
    // F6 walks the parts of the window until the sidebar has the keyboard.
    for _ in 0..4 {
        if rig.ws(|ws, _, _| ws.keyboard_holder() == Some("sidebar")) {
            break;
        }
        press(rig, "f6");
    }
    // As shipped (no parity names, no focus report): the script every press costs, and the keyboard staying on the sidebar.
    let presses = 30;
    let mut times = vec![];
    let mut checks = vec![];
    for spec in ["tab", "shift-tab"] {
        for _ in 0..presses {
            let metrics = rig.metrics();
            let checked = heap_check(rig);
            press(rig, spec);
            times.push(rig.metrics().since(&metrics).script_time());
            let after = heap_check(rig);
            note_check(&mut checks, checked, after);
            assert_eq!(
                rig.ws(|ws, _, _| ws.keyboard_holder().map(str::to_string))
                    .as_deref(),
                Some("sidebar")
            );
        }
    }
    times.sort();
    let (median, worst) = (times[times.len() / 2], *times.last().unwrap());
    println!(
        "tab press ({} presses): median {}, worst {}",
        times.len(),
        ms(median),
        ms(worst)
    );
    println!("tab press {}", check_line(&mut checks, times.len()));
    // The 90th percentile is held to the budget and the worst to twice it: a press that shares the machine with a build can
    // cross the budget alone without the code having changed.
    let p90 = times[times.len() * 9 / 10];
    assert!(
        p90 <= Duration::from_millis(16) && worst <= Duration::from_millis(32),
        "Tab presses took {} (90th percentile) and {} (worst) of script (budget 16 ms, worst 32 ms)",
        ms(p90),
        ms(worst)
    );
    // With the focus report on: the sidebar has about 140 stops, every press moves the focus and runs one describe.
    let named = probe::named();
    probe::set_named(true);
    press(rig, "tab");
    rig.cx.advance_clock(POLL);
    rig.cx.run_until_parked();
    let stops = focus_of(rig, "sidebar")["order"]
        .as_array()
        .map_or(0, Vec::len);
    assert!(stops > 40, "the sidebar has stops: {stops}");
    for spec in ["tab", "shift-tab"] {
        for _ in 0..10 {
            let before = focus_of(rig, "sidebar");
            press(rig, spec);
            let after = focus_of(rig, "sidebar");
            assert_ne!(before["active"], after["active"], "{spec} moves the focus");
            assert_eq!(
                after["describes"].as_u64().unwrap() - before["describes"].as_u64().unwrap(),
                1,
                "{spec} runs one describe"
            );
        }
    }
    println!("tab press: {stops} stops, each press moves the focus and runs one describe");
    probe::set_named(named);
}

fn rss_mb() -> f64 {
    let out = std::process::Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .unwrap();
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<f64>()
        .unwrap()
        / 1024.
}

fn ms(d: Duration) -> String {
    format!("{:.1} ms", d.as_secs_f64() * 1000.)
}

fn main() {
    if cfg!(debug_assertions) {
        println!("screen_engine_measure: a release measurement; run it with --release");
        return;
    }
    let sessions: usize = std::env::var("PERCH_MEASURE_SESSIONS")
        .ok()
        .and_then(|n| n.parse().ok())
        .unwrap_or(SESSIONS);
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-screen-measure-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let user = scratch.join("native-mods");
    // A patched copy of a stock screen (a user override), for measurement probes.
    if let Some(dir) = std::env::var_os("PERCH_MEASURE_OVERRIDE") {
        std::fs::create_dir_all(&user).unwrap();
        let status = std::process::Command::new("cp")
            .arg("-R")
            .arg(&dir)
            .arg(user.join("sidebar"))
            .status()
            .unwrap();
        assert!(status.success());
    }

    // A release build works out no parity names (`gpui_shell::probing`); time that unless asked.
    probe::set_named(std::env::var_os("PERCH_MEASURE_NAMES").is_some());
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, _asked) = unbounded();
    let model = state(sessions, 0).model();
    let window = cx
        .open_window(size(px(WIDTH), px(HEIGHT)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    let mut rig = Rig { cx, window };
    rig.draw_frame(true);
    let rss_window = rss_mb();
    let started = Instant::now();
    rig.cx
        .update(|cx| mods::start_in(user.clone(), &workspace, window.into(), cx));
    let loaded = started.elapsed();
    let before = rig.metrics();
    let (mut timers, mut frames, mut rounds) = (Duration::ZERO, Duration::ZERO, 0);
    loop {
        rounds += 1;
        let t = Instant::now();
        rig.cx.advance_clock(POLL);
        rig.cx.run_until_parked();
        timers += t.elapsed();
        let t = Instant::now();
        rig.draw_frame(false);
        frames += t.elapsed();
        if rig.rows() == sessions || rounds > 20 {
            break;
        }
    }
    let first = started.elapsed();
    // `PERCH_MEASURE=chat-press`: only the press in a rich window (`chat_press`).
    if std::env::var("PERCH_MEASURE").as_deref() == Ok("chat-press") {
        chat_open(&mut rig, sessions);
        chat_press(&mut rig);
        let _ = std::fs::remove_dir_all(&scratch);
        return;
    }
    // `PERCH_MEASURE=tab`: only the Tab press (`tab_press`).
    if std::env::var("PERCH_MEASURE").as_deref() == Ok("tab") {
        tab_press(&mut rig);
        settings_keyboard_press(&mut rig);
        let _ = std::fs::remove_dir_all(&scratch);
        return;
    }
    // `PERCH_MEASURE=chat`: only the chat's budget, in this window with its sidebar loaded.
    if std::env::var("PERCH_MEASURE").as_deref() == Ok("chat") {
        chat_budget(&mut rig, sessions);
        let _ = std::fs::remove_dir_all(&scratch);
        return;
    }
    let spent = rig.metrics().since(&before);
    let error = rig.ws(|ws, _, cx| ws.screen_error("sidebar", cx));
    assert_eq!(error, None, "the sidebar loads within the shipped budgets");
    assert_eq!(rig.rows(), sessions, "every session has a row");
    let rss_sidebar = rss_mb();
    println!(
        "sessions {sessions}: first draw {} in {rounds} rounds (mods start {}, timers/tasks {}, frames {}); \
         script renders {}, script render {} (slowest {}), materialize {} ({}); error {error:?}",
        ms(first),
        ms(loaded),
        ms(timers),
        ms(frames),
        spent.script_renders(),
        ms(spent.script_render_time()),
        ms(spent.slowest_script_render()),
        ms(spent.materialize_time()),
        spent.materializations()
    );

    type Row = (
        Duration,
        Duration,
        Duration,
        Duration,
        Duration,
        Duration,
        u64,
    );
    let mut out: Vec<Row> = vec![];
    for tick in 1..=20 {
        let model = state(sessions, tick).model();
        let before = rig.metrics();
        let t = Instant::now();
        rig.ws(|ws, _, cx| {
            ws.sidebar()
                .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
        });
        rig.draw_frame(false);
        let notice = t.elapsed();
        let t2 = Instant::now();
        rig.cx.advance_clock(Duration::from_millis(1));
        rig.cx.run_until_parked();
        let timer = t2.elapsed();
        let t3 = Instant::now();
        rig.draw_frame(false);
        let drawn = t3.elapsed();
        let spent = rig.metrics().since(&before);
        out.push((
            t.elapsed(),
            notice,
            timer,
            drawn,
            spent.script_render_time(),
            spent.materialize_time(),
            spent.script_renders(),
        ));
    }
    let med = |f: fn(&Row) -> Duration| {
        let mut v: Vec<Duration> = out.iter().map(f).collect();
        v.sort();
        v[v.len() / 2]
    };
    println!(
        "update (median of 20): {} = notice frame {} + catch-up timer (React + describe) {} + draw frame {}; \
         script render {} over {} renders, materialize {}; worst {}",
        ms(med(|r| r.0)),
        ms(med(|r| r.1)),
        ms(med(|r| r.2)),
        ms(med(|r| r.3)),
        ms(med(|r| r.4)),
        out[0].6,
        ms(med(|r| r.5)),
        ms(out.iter().map(|r| r.0).max().unwrap())
    );
    let error = rig.ws(|ws, _, cx| ws.screen_error("sidebar", cx));
    assert_eq!(
        error, None,
        "status changes stay within the shipped budgets"
    );
    let before = rig.metrics();
    let t = Instant::now();
    for _ in 0..10 {
        rig.draw_frame(true);
    }
    let spent = rig.metrics().since(&before);
    assert_eq!(
        spent.script_renders(),
        0,
        "a frame that changes nothing runs no script"
    );
    let refresh = t.elapsed() / 10;
    println!(
        "refresh frame (mean of 10): {}; script render {}, materialize {} per frame; error {error:?}",
        ms(refresh),
        ms(spent.script_render_time() / 10),
        ms(spent.materialize_time() / 10)
    );
    tab_press(&mut rig);
    settings_keyboard_press(&mut rig);
    rig.ws(|ws, window, cx| ws.run_command("global.settings", None, window, cx))
        .unwrap();
    let t = Instant::now();
    rig.settle();
    let settings = t.elapsed();
    let rss_settings = rss_mb();
    println!(
        "settings open {}; RSS MB: window {rss_window:.1}, + sidebar {rss_sidebar:.1}, + settings {rss_settings:.1}",
        ms(settings)
    );
    chat_budget(&mut rig, sessions);
    let _ = std::fs::remove_dir_all(&scratch);

    let update = med(|r| r.0);
    for (what, took, target) in [
        ("first draw", first, 150),
        ("update", update, 8),
        ("refresh frame", refresh, 16),
    ] {
        let met = took <= Duration::from_millis(target);
        println!(
            "target {what} under {target} ms: {}",
            if met { "met" } else { "missed" }
        );
    }
    // Regression ceilings, about twice what an M4 Pro measures today: tighten them as the engine
    // gets faster.
    if sessions == SESSIONS {
        for (what, took, ceiling) in [
            ("first draw", first, 900),
            ("update", update, 80),
            ("refresh frame", refresh, 25),
        ] {
            assert!(
                took <= Duration::from_millis(ceiling),
                "{what} took {} (ceiling {ceiling} ms)",
                ms(took)
            );
        }
    }
}
