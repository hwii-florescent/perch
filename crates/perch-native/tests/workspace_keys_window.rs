//! The window's keys that the keybind help lists, pressed in a real window, each followed by what
//! it did and the keyboard back in the terminal:
//!
//! - Resize mode and the leader's grow and shrink: the focused pane of a split takes or gives the
//!   web's step against its neighbour, resize mode stays armed for its next key, and Escape, any
//!   other key or its timeout end it.
//! - Back and Forward: the tabs shown before and after, by when they were shown.
//! - The leader's `w`: the newest session of the next folder, folders ordered by their newest.
//! - Add project (Cmd+O): the sidebar's form, with the folder browser listing through the core.
//! - Closing an agent's session that has no tab here asks first, as its tab's × does.
//! - Closing a session the sidebar does not show, as a hidden terminal, ends it through the core.
//! - A new project with a program (`project.new` with `argv`): the window's own Run question
//!   asks first about the folder's real path (a cancel does nothing), that folder is added once
//!   confirmed, then the program run in its workspace there once the core lists it, never in
//!   another project listed meanwhile nor a worktree of it listed first, and its terminal shown
//!   once listed. A refused add runs nothing.
//! - A field of an in-flow screen that holds the keyboard lets go of it when its screen is no
//!   longer drawn or loads again, so the terminal takes the keyboard back.
//! - Holding the workspace keys' modifiers (Control+Shift) numbers the sidebar's workspaces, and
//!   holding the tab keys' (Command) numbers the strip's tabs, as the web's; letting go clears them.
//!
//! Offscreen, as the other render tests: no window is shown or focused, no core runs, and every
//! event goes through the window's own dispatch.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    px, size, AppContext as _, Focusable as _, HeadlessAppContext, Keystroke, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::{Command, Update};
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::tabs::Node;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

const WIDTH: f32 = 1200.;
const HEIGHT: f32 = 700.;
const MAC: bool = cfg!(target_os = "macos");

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// Project `p` in `/work` with `alpha` and `bravo`, and `charlie` alone in `/other`, newest last;
/// `echo`, in `/work` as old as `alpha`, is never opened.
fn state() -> State {
    let project = json!({"id": "p", "hostId": "local", "name": "Work", "path": "/work",
        "favorite": false, "createdAt": 0, "updatedAt": 0});
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project]})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [{"id": "w1", "projectId": "p",
        "hostId": "local", "path": "/work", "name": "main", "dirty": false, "state": "active",
        "createdAt": 0, "updatedAt": 0, "pinned": false}]})));
    let sessions: Vec<Value> = [
        ("alpha", "/work"),
        ("bravo", "/work"),
        ("charlie", "/other"),
    ]
    .iter()
    .enumerate()
    .map(|(i, (title, cwd))| {
        let mut session = json!({"id": title, "title": title, "cwd": cwd, "createdAt": i,
                "status": "idle", "hostId": "local", "cliProviderId": "claude"});
        if *cwd == "/work" {
            session["projectId"] = json!("p");
        }
        session
    })
    .chain([
        json!({"id": "echo", "title": "echo", "cwd": "/work", "createdAt": 0,
        "status": "idle", "hostId": "local", "projectId": "p", "cliProviderId": "claude"}),
    ])
    .collect();
    state.apply(&message(
        json!({"type": "session.list", "sessions": sessions}),
    ));
    state
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
    asked: UnboundedReceiver<Command>,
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

    fn draw(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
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

    fn drawn(&mut self, name: &str) -> bool {
        self.draw().iter().any(|r| r.name == name)
    }

    /// A key through the window's dispatch; true when the window took it.
    fn press(&mut self, spec: &str) -> bool {
        let keystroke = Keystroke::parse_with_os(spec, gpui::OperatingSystem::Mac).unwrap();
        let taken = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_keystroke(keystroke, cx)
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
        taken
    }

    fn leader(&mut self, follow_up: &str) {
        assert!(self.press("ctrl-space"));
        assert!(self.press(follow_up), "the leader took {follow_up}");
    }

    fn active(&mut self) -> Option<String> {
        self.ws(|ws, _, _| ws.tabs().active().map(str::to_string))
    }

    fn open(&mut self, id: &str) {
        let id = id.to_string();
        self.ws(|ws, _, cx| {
            ws.sidebar().update(cx, |s, cx| {
                s.open("local".into(), id, Some("claude".into()), cx)
            })
        });
        self.draw();
    }

    fn terminal_focused(&mut self) -> bool {
        self.ws(|ws, window, cx| {
            ws.terminal()
                .expect("a terminal")
                .focus_handle(cx)
                .is_focused(window)
        })
    }

    /// The shares of the split on screen.
    fn sizes(&mut self) -> Vec<f32> {
        match self.ws(|ws, _, _| ws.tabs().visible()) {
            Some(Node::Split { sizes, .. }) => sizes,
            other => panic!("not a split: {other:?}"),
        }
    }

    fn asked(&mut self) -> Vec<Command> {
        std::iter::from_fn(|| self.asked.try_recv().ok()).collect()
    }
}

fn rig(user: PathBuf) -> Rig {
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, asked) = unbounded();
    let model = state().model();
    let window = cx
        .open_window(size(px(WIDTH), px(HEIGHT)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(user, &workspace, window.into(), cx));
    Rig { cx, window, asked }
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

/// The key of the screen that holds the keyboard.
fn holder(rig: &mut Rig) -> Option<String> {
    rig.ws(|ws, _, _| ws.keyboard_holder().map(str::to_string))
}

/// Runs window command `name`, as a key or the palette would.
fn command(rig: &mut Rig, name: &str, args: Value) -> Result<(), String> {
    rig.ws(|ws, window, cx| ws.run_command(name, Some(&args), window, cx))
}

/// One frame, as `draw` runs three.
fn frame(rig: &mut Rig) {
    rig.cx.advance_clock(POLL);
    rig.cx.run_until_parked();
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.refresh();
            let _ = window.draw(cx);
        })
        .unwrap();
}

/// Whether a request for a screen's keyboard is on its way.
fn on_its_way(rig: &mut Rig) -> bool {
    rig.cx.update(|cx| {
        mods::screens::mods(cx)
            .expect("mods are running")
            .1
            .transfer()
            .is_some()
    })
}

/// F6 and Shift-F6 walk the parts of the window in the web's order: the drawer's screen, the status bar, the sidebar,
/// the strip, and the terminal; the terminal does not take the keyboard back from a screen on its way, and Shift-F6 walks
/// the same way back.
fn f6_walk(rig: &mut Rig) {
    rig.open("alpha");
    rig.ws(|ws, _, cx| ws.show_files("w1", cx));
    rig.draw();
    assert!(rig.terminal_focused());
    for key in ["files#drawer", "status", "sidebar", "tabs"] {
        assert!(rig.press("f6"), "F6 is the window's");
        assert_eq!(holder(rig).as_deref(), Some(key));
        assert!(
            !rig.terminal_focused(),
            "the terminal does not take the keyboard from {key}"
        );
    }
    assert!(rig.press("f6"));
    assert_eq!(holder(rig), None);
    assert!(
        rig.terminal_focused(),
        "the terminal has the keyboard back at its own part"
    );
    for key in ["tabs", "sidebar", "status", "files#drawer"] {
        assert!(rig.press("shift-f6"));
        assert_eq!(holder(rig).as_deref(), Some(key));
        assert!(!rig.terminal_focused());
    }
    assert!(rig.press("shift-f6"));
    assert!(rig.terminal_focused() && holder(rig).is_none());
    // The drawer closed, the status bar is the next part.
    command(rig, "global.drawer", json!({})).unwrap();
    rig.draw();
    assert!(rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("status"));
    assert!(rig.press("shift-f6"));
    assert!(rig.terminal_focused());
    // Frame by frame, the terminal does not take the keyboard back while the screen has not answered (a key typed
    // meanwhile would reach the program).
    command(rig, "focus.region.next", json!({})).unwrap();
    assert!(on_its_way(rig));
    for _ in 0..10 {
        assert!(!rig.terminal_focused(), "the terminal has let go");
        if holder(rig).is_some() {
            break;
        }
        frame(rig);
    }
    assert_eq!(holder(rig).as_deref(), Some("status"));
    assert!(!rig.terminal_focused());
    // A second F6 before the first is answered goes on from where the first was going.
    assert!(rig.press("shift-f6"));
    assert!(rig.terminal_focused());
    command(rig, "focus.region.prev", json!({})).unwrap();
    command(rig, "focus.region.prev", json!({})).unwrap();
    rig.draw();
    assert_eq!(
        holder(rig).as_deref(),
        Some("tabs"),
        "two parts back from the terminal, not the last part"
    );
    assert!(rig.press("escape"));
    assert!(rig.terminal_focused());
    println!("f6 walk: ok");
}

/// Tab past a screen's last control carries on into the next part, and Shift-Tab before its first into the previous: the
/// sidebar to the strip, and back to the status bar's last control; Escape gives the keyboard to the terminal.
fn tab_into_the_next_part(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.terminal_focused());
    assert!(rig.press("f6") && rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    let stops = focus_of(rig, "sidebar")["order"].as_array().unwrap().len();
    assert!(stops > 1, "the sidebar has controls to walk");
    for _ in 1..stops {
        assert!(rig.press("tab"));
        assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    }
    let last = focus_of(rig, "sidebar")["order"]
        .as_array()
        .unwrap()
        .last()
        .cloned()
        .unwrap();
    assert_eq!(focus_of(rig, "sidebar")["active"], last, "its last control");
    assert!(rig.press("tab"));
    assert_eq!(holder(rig).as_deref(), Some("tabs"), "the strip is next");
    let tabs = focus_of(rig, "tabs");
    assert_eq!(tabs["active"], tabs["order"][0], "at its first control");
    assert_eq!(
        focus_of(rig, "sidebar")["active"],
        Value::Null,
        "the sidebar's focus is gone"
    );
    // Back: Shift-Tab on the strip's first control is the sidebar's last.
    assert!(rig.press("shift-tab"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    assert_eq!(
        focus_of(rig, "sidebar")["active"],
        last,
        "at its last control"
    );
    // Shift-Tab on the sidebar's first control: the status bar's last control.
    for _ in 1..stops {
        assert!(rig.press("shift-tab"));
        assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    }
    let sidebar = focus_of(rig, "sidebar");
    assert_eq!(sidebar["active"], sidebar["order"][0], "its first control");
    assert!(rig.press("shift-tab"));
    assert_eq!(holder(rig).as_deref(), Some("status"));
    let status = focus_of(rig, "status");
    assert_eq!(
        status["active"],
        status["order"].as_array().unwrap().last().cloned().unwrap()
    );
    // Escape, with nothing to cancel, gives the keyboard to the terminal.
    assert!(rig.press("escape"));
    assert_eq!(holder(rig), None);
    assert!(rig.terminal_focused());
    println!("tab into the next part: ok");
}

/// A modal opened over the sidebar while it holds the keyboard, then closed with Escape: the sidebar holds again, at the
/// control it left.
fn restore_after_modal(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.press("f6") && rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    assert!(rig.press("tab"));
    let before = focus_of(rig, "sidebar")["active"].clone();
    assert!(before.is_string());
    assert!(rig.press(if MAC { "cmd-," } else { "ctrl-," }));
    rig.draw();
    assert_eq!(holder(rig), None, "the modal has the keyboard");
    assert!(rig.press("escape"));
    rig.draw();
    assert_eq!(
        holder(rig).as_deref(),
        Some("sidebar"),
        "the sidebar holds again"
    );
    assert_eq!(
        focus_of(rig, "sidebar")["active"],
        before,
        "at the control it left"
    );
    assert!(rig.press("escape"));
    assert!(rig.terminal_focused());
    // A modal that closes with a result that shows another tab gives the keyboard to that tab's terminal, not back to
    // the sidebar.
    rig.open("alpha");
    assert!(rig.press("f6") && rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    let on_result: perch_native::mods::screens::OnResult = Box::new(|ws, _, _, cx| {
        ws.sidebar().update(cx, |s, cx| {
            s.open("local".into(), "bravo".into(), Some("claude".into()), cx)
        })
    });
    assert!(rig.ws(|ws, _, cx| ws.open_screen("settings", json!({}), None, Some(on_result), cx)));
    rig.draw();
    assert_eq!(holder(rig), None, "the modal has the keyboard");
    rig.ws(|ws, window, cx| ws.screen_closed("settings", json!({"changed": true}), window, cx));
    rig.draw();
    assert_eq!(rig.active().as_deref(), Some("bravo"));
    assert_eq!(holder(rig), None, "the sidebar does not take it back");
    assert!(!on_its_way(rig));
    assert!(rig.terminal_focused(), "the picked tab's terminal has it");
    // A confirm that is cancelled, or a modal whose result changes nothing, leaves the keyboard where it was.
    rig.open("alpha");
    assert!(rig.press("f6") && rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    assert!(rig.ws(|ws, _, cx| ws.open_screen("confirm", json!({}), None, None, cx)));
    rig.draw();
    rig.ws(|ws, window, cx| ws.screen_closed("confirm", json!({"confirmed": false}), window, cx));
    rig.draw();
    assert_eq!(
        holder(rig).as_deref(),
        Some("sidebar"),
        "Cancel gives it back"
    );
    let nothing: perch_native::mods::screens::OnResult = Box::new(|_, _, _, _| {});
    assert!(rig.ws(|ws, _, cx| ws.open_screen("settings", json!({}), None, Some(nothing), cx)));
    rig.draw();
    rig.ws(|ws, window, cx| ws.screen_closed("settings", json!({"changed": true}), window, cx));
    rig.draw();
    assert_eq!(
        holder(rig),
        None,
        "a result that went somewhere is not given back"
    );
    assert!(rig.terminal_focused());
    println!("restore after a modal: ok");
}

/// A request for a screen's keyboard that its screen cannot answer is dropped: its copy loads again, a modal opens, or
/// a press lands on a pane. The terminal keeps the keyboard it had in each case, or the modal has it.
fn dropped_requests(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.terminal_focused());
    // The status bar's copy loads again between F6 and the next draw.
    command(rig, "focus.region.next", json!({})).unwrap();
    assert!(on_its_way(rig));
    rig.cx.update(|cx| {
        cx.global::<WindowMods>().perch.module("status");
    });
    rig.draw();
    assert!(!on_its_way(rig));
    assert_eq!(holder(rig), None);
    assert!(rig.terminal_focused(), "the terminal keeps the keyboard");
    // A modal opens between F6 and the next draw.
    command(rig, "focus.region.next", json!({})).unwrap();
    command(rig, "global.settings", json!({})).unwrap();
    rig.draw();
    assert!(!on_its_way(rig));
    assert_eq!(holder(rig), None);
    assert!(rig.press("escape"));
    rig.draw();
    assert!(
        rig.terminal_focused(),
        "the terminal has it back once the modal closes"
    );
    // A press on the terminal between F6 and the next draw.
    command(rig, "focus.region.next", json!({})).unwrap();
    assert!(on_its_way(rig));
    click_at(rig, gpui::point(px(600.), px(300.)));
    assert!(!on_its_way(rig));
    assert_eq!(holder(rig), None);
    assert!(rig.terminal_focused());
    // A Tab-edge leave of a copy that loaded again since moves nothing.
    let stale = rig
        .cx
        .update(|cx| cx.global::<WindowMods>().perch.loads("sidebar"))
        - 1;
    command(
        rig,
        "focus.region.leave",
        json!({"from": "sidebar", "load": stale, "dir": "next"}),
    )
    .unwrap();
    rig.draw();
    assert_eq!(holder(rig), None);
    assert!(!on_its_way(rig));
    assert!(rig.terminal_focused());
    println!("dropped requests: ok");
}

/// A screen with no stop to take the keyboard hands it on, and a walk of screens that all have none ends after one round
/// with the keyboard in the window, not looping.
fn no_stops_end_the_walk(rig: &mut Rig) {
    rig.open("alpha");
    // F6 until the strip holds the keyboard.
    let hold_strip = |rig: &mut Rig| {
        for _ in 0..8 {
            if holder(rig).as_deref() == Some("tabs") {
                return;
            }
            assert!(rig.press("f6"));
        }
        panic!("the strip never took the keyboard");
    };
    hold_strip(rig);
    assert!(!rig.terminal_focused(), "the strip has the keyboard");
    let load = rig
        .cx
        .update(|cx| cx.global::<WindowMods>().perch.loads("tabs"));
    // The walk has gone a full round of screens with no stop: no screen is asked again, and the window's frame gives
    // the keyboard to the terminal.
    command(
        rig,
        "focus.region.leave",
        json!({"from": "tabs", "load": load, "dir": "next", "hops": 99}),
    )
    .unwrap();
    assert!(!on_its_way(rig));
    assert_eq!(holder(rig), None);
    rig.draw();
    assert!(rig.terminal_focused());
    // With hops to spare, the next part (the pane's controls) is asked.
    hold_strip(rig);
    let load = rig
        .cx
        .update(|cx| cx.global::<WindowMods>().perch.loads("tabs"));
    command(
        rig,
        "focus.region.leave",
        json!({"from": "tabs", "load": load, "dir": "next", "hops": 0}),
    )
    .unwrap();
    assert!(on_its_way(rig), "the part after the strip is asked");
    rig.draw();
    if holder(rig).is_some() {
        assert!(rig.press("escape"));
    }
    assert!(rig.terminal_focused());
    println!("no stops end the walk: ok");
}

/// Tab out of the find bar over a terminal, which is no part of its own, goes on from the terminal's part.
fn tab_out_of_the_find_bar(rig: &mut Rig) {
    rig.open("alpha");
    let id = rig.active().unwrap();
    command(rig, "terminal.find", json!({})).unwrap();
    rig.draw();
    let bar = format!("terminal-search#{id}");
    assert_eq!(
        holder(rig).as_deref(),
        Some(bar.as_str()),
        "the find field has the keyboard"
    );
    let stops = focus_of(rig, &bar)["order"].as_array().unwrap().len();
    for _ in 0..stops {
        assert!(rig.press("tab"));
    }
    assert_eq!(
        holder(rig).as_deref(),
        Some("status"),
        "the part after the terminal's"
    );
    assert!(rig.press("shift-f6"));
    rig.press("escape");
    println!("tab out of the find bar: ok");
}

/// No tab, as a window starts: F6 from nothing lands on the sidebar, then the strip, then the start page, whose first
/// control holds. (Run first: the later tests load copies again by hand, which the window's requests do not follow.)
fn f6_without_a_tab(rig: &mut Rig) {
    assert!(rig.active().is_none());
    rig.ws(|_, window, cx| window.blur(cx));
    for key in ["sidebar", "tabs", "start"] {
        assert!(rig.press("f6"));
        assert_eq!(holder(rig).as_deref(), Some(key));
    }
    let start = focus_of(rig, "start");
    assert_eq!(
        start["active"], start["order"][0],
        "the start page's first control"
    );
    println!("f6 without a tab: ok");
}

/// A split with the pane headers drawn: F6 reaches the active pane's header.
fn f6_into_a_pane_header(rig: &mut Rig) {
    assert_eq!(
        rig.ws(|ws, _, _| ws.tabs().shown().len()),
        2,
        "the split resize left"
    );
    let id = rig.active().unwrap();
    assert!(
        rig.terminal_focused(),
        "the active pane's terminal has the keyboard"
    );
    assert!(rig.press("shift-f6"));
    assert_eq!(holder(rig), Some(format!("pane-header#{id}")));
    assert!(rig.press("f6"));
    assert!(rig.terminal_focused());
    println!("f6 into a pane header: ok");
}

fn history(rig: &mut Rig) {
    let (back, forward) = if MAC {
        ("ctrl--", "ctrl-shift-_")
    } else {
        ("alt-shift-left", "alt-shift-right")
    };
    rig.open("alpha");
    rig.open("bravo");
    rig.open("charlie");
    // Back and Forward are per workspace: charlie's own has nothing before it.
    assert!(rig.press(back));
    assert_eq!(rig.active().as_deref(), Some("charlie"));
    rig.open("bravo");
    assert!(rig.press(back));
    assert_eq!(rig.active().as_deref(), Some("alpha"));
    assert!(rig.terminal_focused(), "the terminal has the keyboard");
    assert!(rig.press(back));
    assert_eq!(rig.active().as_deref(), Some("alpha"));
    assert!(
        rig.press(back),
        "the key is the window's even with nothing before"
    );
    assert_eq!(rig.active().as_deref(), Some("alpha"));
    assert!(rig.press(forward));
    assert_eq!(rig.active().as_deref(), Some("bravo"));
    // A tab shown by other means is a visit, which drops what was ahead.
    rig.open("alpha");
    assert!(rig.press(forward));
    assert_eq!(rig.active().as_deref(), Some("alpha"), "nothing ahead");
    assert!(rig.press(back));
    assert_eq!(rig.active().as_deref(), Some("bravo"));
    assert!(rig.terminal_focused());
    println!("history: ok");
}

fn next_project(rig: &mut Rig) {
    // From /work, the next folder by newest session is /other: its newest, charlie.
    rig.open("alpha");
    rig.leader("w");
    assert_eq!(rig.active().as_deref(), Some("charlie"));
    assert!(rig.terminal_focused());
    // And on round to /work's newest, bravo.
    rig.leader("w");
    assert_eq!(rig.active().as_deref(), Some("bravo"));
    assert!(rig.terminal_focused());
    println!("next project: ok");
}

fn resize(rig: &mut Rig) {
    // alpha with a new terminal beside it, which has the keyboard.
    rig.open("alpha");
    rig.ws(|ws, window, cx| ws.run_command("panes.splitRight", None, window, cx))
        .unwrap();
    rig.ws(|ws, _, cx| {
        ws.sidebar().update(cx, |sidebar, cx| {
            sidebar.apply(
                Update::Launched {
                    host_id: "local".into(),
                    session_id: "delta".into(),
                    provider: "terminal".into(),
                },
                cx,
            )
        })
    });
    rig.draw();
    assert_eq!(rig.active().as_deref(), Some("delta"));
    let even = rig.sizes();
    assert!((even[0] - 0.5).abs() < 1e-4, "{even:?}");

    // Leader then `r`: resize mode. `l` grows the focused pane, and the mode stays for the next.
    rig.leader("r");
    assert!(rig.ws(|ws, _, _| ws.resize_armed()), "resize mode is armed");
    assert!(rig.press("l"));
    let grown = rig.sizes();
    assert!(grown[1] > even[1] + 0.01, "{even:?} then {grown:?}");
    assert!(rig.ws(|ws, _, _| ws.resize_armed()), "still in resize mode");
    assert!(rig.press("l"));
    let more = rig.sizes();
    assert!(more[1] > grown[1] + 0.01, "{grown:?} then {more:?}");
    assert!(rig.press("h"));
    assert!(
        (rig.sizes()[1] - grown[1]).abs() < 1e-4,
        "h shrinks it back"
    );
    // Escape ends it: the next `l` is the terminal's and resizes nothing.
    assert!(rig.press("escape"));
    assert!(!rig.ws(|ws, _, _| ws.resize_armed()));
    let before = rig.sizes();
    rig.press("l");
    assert_eq!(rig.sizes(), before, "the terminal's key");
    assert!(rig.terminal_focused());

    // Any other key ends it too, and so does its time running out.
    rig.leader("r");
    rig.press("v");
    assert!(
        !rig.ws(|ws, _, _| ws.resize_armed()),
        "another key ended it"
    );
    rig.leader("r");
    rig.cx.advance_clock(Duration::from_millis(1600));
    rig.cx.run_until_parked();
    assert!(!rig.ws(|ws, _, _| ws.resize_armed()), "its time ran out");

    // The leader's grow and shrink, one step each, with no mode.
    let before = rig.sizes();
    rig.leader("shift-=");
    let grown = rig.sizes();
    assert!(grown[1] > before[1] + 0.01, "{before:?} then {grown:?}");
    rig.leader("-");
    assert!((rig.sizes()[1] - before[1]).abs() < 1e-4);
    assert!(!rig.ws(|ws, _, _| ws.resize_armed()));
    assert!(rig.terminal_focused());
    println!("resize: ok");
}

fn add_project(rig: &mut Rig) {
    rig.asked();
    assert!(rig.press(if MAC { "cmd-o" } else { "ctrl-shift-o" }));
    // The sidebar's form opens, its folder browser listing through the core.
    let mut listed = false;
    for command in rig.asked() {
        if let Command::Ask { frame, reply } = command {
            assert_eq!(frame["type"], "fs.browse", "only the listing");
            let _ = reply.send(Ok(
                json!({"path": "/home/dev", "parent": "/home", "entries": [
                {"name": "code", "path": "/home/dev/code", "isGitRepo": false}]}),
            ));
            listed = true;
        }
    }
    assert!(listed, "the folder browser asked for its listing");
    assert!(rig.drawn("folder-browser-filter"), "the form is open");
    rig.press("escape");
    assert!(!rig.drawn("folder-browser"), "Escape closed it");
    assert!(rig.terminal_focused(), "the terminal has the keyboard back");
    println!("add project: ok");
}

/// The sidebar's copy says one of its fields holds the keyboard, as `screen.js` does on focus.
fn hold_in_sidebar(rig: &mut Rig) {
    let load = rig
        .cx
        .update(|cx| cx.global::<WindowMods>().perch.loads("sidebar"));
    assert!(load > 0, "the sidebar's copy is loaded");
    // The field takes the focus from the terminal and says so; the window leaves it there.
    rig.ws(|ws, window, cx| {
        window.blur(cx);
        ws.hold_keyboard("sidebar", load, true, cx)
    });
    rig.draw();
    assert!(rig.ws(|ws, _, _| ws.keyboard_held()));
    assert!(!rig.terminal_focused(), "the terminal does not take it");
}

fn held_keyboard(rig: &mut Rig) {
    // The sidebar goes while one of its fields holds the keyboard: the terminal takes it back.
    hold_in_sidebar(rig);
    assert!(rig.press(if MAC { "cmd-b" } else { "ctrl-shift-b" }));
    assert!(!rig.ws(|ws, _, _| ws.keyboard_held()), "let go");
    assert!(rig.terminal_focused());
    assert!(rig.press(if MAC { "cmd-b" } else { "ctrl-shift-b" }));
    // The sidebar's copy loads again (its files changed): the new copy holds nothing.
    hold_in_sidebar(rig);
    rig.cx.update(|cx| {
        cx.global::<WindowMods>().perch.module("sidebar");
    });
    rig.draw();
    assert!(!rig.ws(|ws, _, _| ws.keyboard_held()), "let go");
    assert!(rig.terminal_focused());
    println!("held keyboard: ok");
}

/// A left press and release at `at`, through the window's dispatch.
fn click_at(rig: &mut Rig, at: gpui::Point<gpui::Pixels>) {
    let (button, modifiers) = (gpui::MouseButton::Left, gpui::Modifiers::default());
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(
                gpui::PlatformInput::MouseDown(gpui::MouseDownEvent {
                    button,
                    position: at,
                    modifiers,
                    click_count: 1,
                    first_mouse: false,
                }),
                cx,
            );
            window.dispatch_event(
                gpui::PlatformInput::MouseUp(gpui::MouseUpEvent {
                    button,
                    position: at,
                    modifiers,
                    click_count: 1,
                }),
                cx,
            );
        })
        .unwrap();
    rig.draw();
}

fn close_untabbed(rig: &mut Rig) {
    rig.asked();
    let close = |rig: &mut Rig, id: &str| {
        let result = rig.ws(|ws, window, cx| {
            ws.run_command(
                "session.request_close",
                Some(&json!({"id": id})),
                window,
                cx,
            )
        });
        rig.draw();
        result
    };
    // Its workspace's strip lists it, but no terminal was ever attached to it.
    assert!(rig.ws(|ws, _, _| ws.view("echo").is_none()), "no terminal");
    close(rig, "echo").unwrap();
    assert_eq!(
        rig.ws(|ws, _, _| ws.screens_open()),
        ["confirm"],
        "asked first"
    );
    assert!(rig.asked().is_empty(), "nothing before the answer");
    rig.press("escape");
    assert!(rig.asked().is_empty(), "cancelled: nothing ended");
    assert!(rig.terminal_focused());
    close(rig, "echo").unwrap();
    let accept = rig
        .draw()
        .into_iter()
        .find(|r| r.name == "confirm-accept")
        .expect("the guard's Stop")
        .bounds
        .center();
    click_at(rig, accept);
    let asked = rig.asked();
    assert!(
        matches!(&asked[..], [Command::DeleteSession { session_id, .. }] if session_id == "echo"),
        "the answer ends it through the core: {asked:?}"
    );
    assert!(rig.ws(|ws, _, _| ws.screens_open()).is_empty());
    assert!(rig.terminal_focused());
    assert!(close(rig, "nope").is_err());

    // A terminal the sidebar does not show is still the core's: it is ended at once.
    let mut more = state();
    more.apply(&message(
        json!({"type": "session.updated", "session": {"id": "foxtrot",
        "title": "", "cwd": "/loose", "createdAt": 9, "status": "idle", "hostId": "local",
        "cliProviderId": "terminal", "cliStarted": true}}),
    ));
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(more.model()), cx))
    });
    rig.draw();
    assert!(
        rig.ws(|ws, _, cx| ws.sidebar().read(cx).session_to_open("foxtrot"))
            .is_none(),
        "not in the sidebar"
    );
    close(rig, "foxtrot").unwrap();
    let asked = rig.asked();
    assert!(
        matches!(&asked[..], [Command::DeleteSession { session_id, .. }] if session_id == "foxtrot"),
        "ended through the core: {asked:?}"
    );
    println!("close untabbed: ok");
}

/// A bot keeps its session: closing its tab puts the tab away with no question and asks the core for
/// nothing, and no other way of closing it does either.
fn close_bot(rig: &mut Rig) {
    let mut more = state();
    more.apply(&message(
        json!({"type": "session.updated", "session": {"id": "night",
        "title": "night", "cwd": "/work", "createdAt": 9, "status": "idle", "hostId": "local",
        "projectId": "p", "cliProviderId": "claude", "botName": "Night"}}),
    ));
    let listed = more.model();
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(listed), cx))
    });
    rig.open("night");
    assert_eq!(rig.active().as_deref(), Some("night"));
    rig.asked();
    rig.ws(|ws, window, cx| ws.run_command("tabs.close", None, window, cx))
        .unwrap();
    rig.draw();
    assert!(
        !rig.ws(|ws, _, _| ws.tabs().contains("night")),
        "the tab is gone"
    );
    assert!(
        rig.ws(|ws, _, _| ws.screens_open()).is_empty(),
        "nothing is asked"
    );
    for command in ["session.request_close", "session.close"] {
        let refused = rig.ws(|ws, window, cx| {
            ws.run_command(command, Some(&json!({"id": "night"})), window, cx)
        });
        assert!(
            refused.unwrap_err().contains("keeps its session"),
            "{command}"
        );
    }
    let asked = rig.asked();
    assert!(
        !asked
            .iter()
            .any(|command| matches!(command, Command::DeleteSession { .. })),
        "{asked:?}"
    );
    let model = state().model();
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(model), cx))
    });
    rig.draw();
    println!("close bot: ok");
}

/// Closing a lead asks what becomes of its sub-sessions even with no agent warning to give (both
/// are terminals here): the default keeps them, the other button stops them with it.
fn close_lead(rig: &mut Rig) {
    rig.asked();
    let mut more = state();
    for (id, parent) in [("golf", None), ("hotel", Some("golf"))] {
        more.apply(&message(
            json!({"type": "session.updated", "session": {"id": id,
            "title": id, "cwd": "/work", "createdAt": 20, "status": "idle", "hostId": "local",
            "cliProviderId": "terminal", "cliStarted": true, "parentSessionId": parent}}),
        ));
    }
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(more.model()), cx))
    });
    rig.draw();
    let close = |rig: &mut Rig, button: &str| {
        rig.ws(|ws, window, cx| {
            ws.run_command(
                "session.request_close",
                Some(&json!({"id": "golf"})),
                window,
                cx,
            )
        })
        .unwrap();
        rig.draw();
        assert_eq!(
            rig.ws(|ws, _, _| ws.screens_open()),
            ["confirm"],
            "asked first"
        );
        assert!(rig.asked().is_empty(), "nothing before the answer");
        let drawn = rig.draw();
        let at = drawn
            .iter()
            .find(|r| r.name == "close-guard-stop-sub-sessions")
            .expect("the guard asks about the sub-sessions")
            .bounds
            .center();
        match button {
            "enter" => assert!(rig.press("enter")),
            _ => click_at(rig, at),
        }
        assert!(rig.ws(|ws, _, _| ws.screens_open()).is_empty());
        rig.asked()
    };
    let asked = close(rig, "enter");
    assert!(
        matches!(&asked[..], [Command::DeleteSession { session_id, stop_sub_sessions: false }] if session_id == "golf"),
        "the default (Enter) keeps them: {asked:?}"
    );
    let asked = close(rig, "close-guard-stop-sub-sessions");
    assert!(
        matches!(&asked[..], [Command::DeleteSession { session_id, stop_sub_sessions: true }] if session_id == "golf"),
        "the other button stops them: {asked:?}"
    );
    println!("close lead: ok");
}

/// `state()` with a core that runs programs, and `more` of what it said.
fn running(more: &[Value]) -> perch_native::sidebar::Model {
    let mut state = state();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "workspace.run.v2"]})));
    for m in more {
        state.apply(&message(m.clone()));
    }
    state.model()
}

fn new_project_running(rig: &mut Rig) {
    // Asked for with a trailing slash; the core lists the folder by its real path, `/new`.
    let args = json!({"folder": "/new/", "argv": ["claude", "--model", "x"], "task": "go"});
    let run = |rig: &mut Rig| {
        rig.asked();
        let result =
            rig.ws(|ws, window, cx| ws.run_command("project.new", Some(&args), window, cx));
        rig.draw();
        result
    };
    // A core that cannot run a program is refused before anything is added.
    assert!(run(rig).unwrap_err().contains("updated core"));
    assert!(rig.asked().is_empty());
    let model = |more: &[Value]| Update::Model(running(more));
    let apply = |rig: &mut Rig, update: Update| {
        rig.ws(|ws, _, cx| ws.sidebar().update(cx, |s, cx| s.apply(update, cx)));
        rig.draw();
    };
    apply(rig, model(&[]));
    // A bad argv is refused too.
    let bad = json!({"folder": "/new", "argv": []});
    assert!(rig
        .ws(|ws, window, cx| ws.run_command("project.new", Some(&bad), window, cx))
        .is_err());

    // A mod's, a key's or `perch mod do`'s program runs only once the person confirms what the
    // core holds to run (the host, the folder's real path, each argument) in the window's own
    // question, never a mod's screen; a cancel adds and runs nothing.
    let asked_id = std::cell::RefCell::new(String::new());
    let confirm = |rig: &mut Rig, keys: &[&str]| {
        run(rig).unwrap();
        let held = rig.asked().into_iter().find_map(|c| match c {
            Command::Ask { frame, reply } if frame["type"] == "workspace.run.ask" => {
                Some((frame, reply))
            }
            _ => None,
        });
        let (frame, reply) = held.expect("the core is asked to hold the Run first");
        assert_eq!(frame["folder"], "/new/");
        assert_eq!(
            frame["argv"],
            json!(["claude", "--model", "x", "go"]),
            "as data, by no shell"
        );
        *asked_id.borrow_mut() = frame["requestId"].as_str().unwrap().to_string();
        let mut answer = frame.clone();
        answer["hostId"] = json!("local");
        answer["folder"] = json!("/new");
        reply.send(Ok(answer)).unwrap();
        rig.cx.run_until_parked();
        rig.draw();
        assert_eq!(
            rig.ws(|ws, _, _| ws.run_question()),
            Some(
                ["This computer", "/new", "claude", "--model", "x", "go"]
                    .map(String::from)
                    .to_vec()
            ),
            "asked first, about the core's real path"
        );
        assert!(
            rig.ws(|ws, _, _| ws.screens_open()).is_empty(),
            "no mod screen asks"
        );
        assert!(rig.asked().is_empty(), "nothing before the answer");
        for key in keys {
            assert!(rig.press(key));
        }
        rig.draw();
        assert_eq!(rig.ws(|ws, _, _| ws.run_question()), None);
    };
    confirm(rig, &["escape"]);
    assert!(rig.asked().is_empty(), "a cancel adds nothing");
    confirm(rig, &["enter"]);
    assert!(rig.asked().is_empty(), "Enter on a new question is Cancel");
    let add = |rig: &mut Rig| {
        confirm(rig, &["tab", "enter"]);
        let added = rig.asked().into_iter().find_map(|c| match c {
            Command::AddProject { path, reply, .. } => Some((path, reply)),
            _ => None,
        });
        let (path, reply) = added.expect("the folder is added through the core");
        assert_eq!(path, "/new", "the folder confirmed");
        reply
    };
    let asked_run = |rig: &mut Rig| {
        rig.asked().into_iter().find_map(|c| match c {
            Command::Ask { frame, reply } if frame["type"] == "workspace.run" => {
                Some((frame, reply))
            }
            _ => None,
        })
    };

    // The core refuses the folder: nothing runs, and the window says why.
    add(rig).send(Err("not a folder".into())).unwrap();
    rig.draw();
    assert!(asked_run(rig).is_none(), "nothing runs");
    assert!(rig
        .ws(|ws, _, _| ws.notice().map(str::to_string))
        .is_some_and(|n| n.contains("not a folder") && n.contains("/new was not started")));

    // The folder is added, answered before the core lists it, while another device adds
    // `/b`, listed first. The program runs in the folder's own workspace, once listed.
    let reply = add(rig);
    reply.send(Ok(Value::Null)).unwrap();
    rig.draw();
    assert!(asked_run(rig).is_none(), "not before the folder is listed");
    let other = json!({"id": "pb", "hostId": "local", "name": "B", "path": "/b",
        "favorite": false, "createdAt": 0, "updatedAt": 0});
    let project = json!({"id": "p2", "hostId": "local", "name": "New", "path": "/new",
        "favorite": false, "createdAt": 0, "updatedAt": 0});
    let workspace = |id: &str, project: &str, path: &str| {
        json!({"id": id, "projectId": project, "hostId": "local", "path": path, "name": "main",
            "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false})
    };
    let listed = [
        json!({"type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
            "snapshotRevision": 2, "projects": [{"id": "p", "hostId": "local", "name": "Work",
            "path": "/work", "favorite": false, "createdAt": 0, "updatedAt": 0}, other, project]}),
        json!({"type": "workspace.snapshot", "requestId": "r", "hostId": "local",
            "snapshotEpoch": "e", "snapshotRevision": 2, "projects": [other, project],
            "workspaces": [workspace("wb", "pb", "/b"), workspace("w2-pinned", "p2", "/new-worktrees/x"),
                workspace("w2", "p2", "/new")]}),
    ];
    apply(rig, model(&listed));
    rig.cx.advance_clock(Duration::from_millis(200));
    rig.draw();
    let (frame, reply) = asked_run(rig).expect("the program is run through the core");
    assert_eq!(
        frame["workspaceId"], "w2",
        "the folder's, not the other device's nor a worktree listed first"
    );
    assert_eq!(
        frame["requestId"],
        asked_id.borrow().as_str(),
        "the question's own request"
    );
    assert_eq!(frame["argv"], json!(["claude", "--model", "x", "go"]));
    reply.send(Ok(json!({"sessionId": "run1"}))).unwrap();
    rig.draw();
    assert_ne!(
        rig.active().as_deref(),
        Some("run1"),
        "not before it is listed"
    );
    // Listed: its terminal is shown, with the keyboard.
    let mut more = listed.to_vec();
    more.push(
        json!({"type": "session.list", "sessions": [{"id": "run1", "title": "claude",
        "cwd": "/new", "createdAt": 9, "status": "idle", "hostId": "local", "projectId": "p2",
        "workspaceId": "w2"}]}),
    );
    apply(rig, model(&more));
    rig.cx.advance_clock(Duration::from_millis(200));
    rig.draw();
    assert_eq!(rig.active().as_deref(), Some("run1"));
    assert!(rig.terminal_focused());
    println!("new project running: ok");
}

/// Closing the last tab: the terminal that goes lets go of the keyboard, even while something
/// still holds its view, and the window keeps it, so its keys still work.
fn close_last_tab(rig: &mut Rig) {
    rig.open("alpha");
    let mut closed = Vec::new();
    // What the core has said: each session it deletes stays deleted.
    let mut core = state();
    while rig.active().is_some() {
        let handle = rig.ws(|ws, _, cx| ws.terminal().expect("a terminal").focus_handle(cx));
        rig.ws(|ws, window, cx| ws.run_command("tabs.close", None, window, cx))
            .unwrap();
        rig.draw();
        // An agent attached to nothing asks first; Stop for everyone asks the core, and its tab
        // goes once the core says the session is deleted.
        if rig.ws(|ws, _, _| ws.screens_open()) == ["confirm"] {
            let gone = rig.active().expect("the tab asked about");
            rig.press("enter");
            core.apply(&message(
                json!({"type": "session.deleted", "sessionId": gone}),
            ));
            let model = core.model();
            rig.ws(|ws, _, cx| {
                ws.sidebar()
                    .update(cx, |s, cx| s.apply(Update::Model(model), cx))
            });
            rig.draw();
        }
        closed.push(handle);
        assert!(closed.len() < 20, "the tabs close");
    }
    // The steps after open these sessions again: a core that lists them all.
    let model = state().model();
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(model), cx))
    });
    let held = rig.ws(|_, window, _| closed.iter().any(|h| h.is_focused(window)));
    assert!(!held, "no closed terminal keeps the keyboard");
    assert!(
        rig.ws(|_, window, cx| window.focused(cx).is_some()),
        "the window has it"
    );
    assert!(
        rig.press(if MAC { "cmd-b" } else { "ctrl-b" }),
        "its keys still work"
    );
    rig.press(if MAC { "cmd-b" } else { "ctrl-b" });
    println!("close last tab: ok");
}

/// A workspace key landing on a workspace with no session shows its start page, as the web's
/// `openEmptyWorkspace`: no tab of the other workspace stays on screen.
fn empty_workspace(rig: &mut Rig) {
    let mut more = state();
    more.apply(&message(json!({
        "type": "project.list", "requestId": "r2", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 2, "projects": [
            {"id": "p", "hostId": "local", "name": "Work", "path": "/work", "favorite": false,
             "createdAt": 0, "updatedAt": 0},
            {"id": "q", "hostId": "local", "name": "Empty", "path": "/empty", "favorite": false,
             "createdAt": 1, "updatedAt": 1}]})));
    more.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r2", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 2,
        "projects": [
            {"id": "p", "hostId": "local", "name": "Work", "path": "/work", "favorite": false,
             "createdAt": 0, "updatedAt": 0},
            {"id": "q", "hostId": "local", "name": "Empty", "path": "/empty", "favorite": false,
             "createdAt": 1, "updatedAt": 1}],
        "workspaces": [
            {"id": "w1", "projectId": "p", "hostId": "local", "path": "/work", "name": "main",
             "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false},
            {"id": "w2", "projectId": "q", "hostId": "local", "path": "/empty", "name": "main",
             "dirty": false, "state": "active", "createdAt": 1, "updatedAt": 1, "pinned": false}]})));
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |s, cx| s.apply(Update::Model(more.model()), cx))
    });
    rig.open("alpha");
    assert!(rig.active().is_some());
    let mut seen_empty = false;
    for _ in 0..4 {
        assert!(rig.press("ctrl-shift-down"), "the workspace key is taken");
        if rig.active().is_none() {
            seen_empty = true;
            assert!(rig.drawn("start-card") || rig.ws(|ws, _, _| ws.tabs().visible().is_none()));
            break;
        }
    }
    assert!(seen_empty, "the empty workspace shows its start page");
    println!("empty workspace: ok");
}

/// The modifiers held now, as the system reports a change to them.
fn hold(rig: &mut Rig, modifiers: gpui::Modifiers) {
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(
                gpui::PlatformInput::ModifiersChanged(gpui::ModifiersChangedEvent {
                    modifiers,
                    capslock: Default::default(),
                }),
                cx,
            );
        })
        .unwrap();
    rig.cx.run_until_parked();
}

/// Run after `empty_workspace`: two projects, `w1` and `w2`, each one place. Each key's hints have
/// their own part: holding the workspace keys re-renders what reads the navigation (the sidebar,
/// and the status bar for its home folder), holding Command only the strip, never the sidebar
/// (the web's `kbd` draws them: `content.test.tsx`, `tabs.test.tsx`).
fn held_hints(rig: &mut Rig) {
    rig.open("alpha");
    let none = gpui::Modifiers::default();
    let nests = gpui::Modifiers {
        control: MAC,
        alt: !MAC,
        shift: true,
        ..none
    };
    let tabs = gpui::Modifiers {
        platform: MAC,
        alt: !MAC,
        ..none
    };
    let hints = |rig: &mut Rig| rig.ws(|ws, _, cx| ws.shortcut_hints(cx));
    let refreshes = |rig: &mut Rig| {
        rig.cx
            .update(|cx| cx.global::<WindowMods>().perch.refreshes())
    };
    rig.draw();
    assert_eq!(hints(rig), Default::default(), "nothing held, no hint");
    let before = refreshes(rig);
    hold(rig, nests);
    rig.draw();
    let held = hints(rig);
    assert_eq!(held.workspaces.get("w1").map(String::as_str), Some("1"));
    assert_eq!(held.workspaces.get("w2").map(String::as_str), Some("2"));
    assert!(held.tabs.is_empty(), "the tab keys' modifiers are not held");
    let after = refreshes(rig);
    let moved: Vec<&String> = after
        .iter()
        .filter(|(key, n)| before.get(*key) != Some(n))
        .map(|(key, _)| key)
        .collect();
    assert!(
        moved.iter().any(|k| k.starts_with("sidebar")),
        "the sidebar shows them: {moved:?}"
    );
    assert!(
        moved
            .iter()
            .all(|k| k.starts_with("sidebar") || k.starts_with("status")),
        "only navigation readers re-render: {moved:?}"
    );
    hold(
        rig,
        gpui::Modifiers {
            control: MAC,
            alt: !MAC,
            ..none
        },
    );
    rig.draw();
    assert_eq!(
        hints(rig),
        Default::default(),
        "only exactly the keys' modifiers"
    );
    let before = refreshes(rig);
    hold(rig, tabs);
    rig.draw();
    let after = refreshes(rig);
    let moved: Vec<&String> = after
        .iter()
        .filter(|(key, n)| before.get(*key) != Some(n))
        .map(|(key, _)| key)
        .collect();
    assert!(
        moved.iter().any(|k| k.starts_with("tabs"))
            && !moved.iter().any(|k| k.starts_with("sidebar")),
        "Command re-renders the strip, not the sidebar: {moved:?}"
    );
    let held = hints(rig);
    let first = rig
        .ws(|ws, _, cx| ws.drawn_strip(cx))
        .first()
        .cloned()
        .expect("a tab");
    assert_eq!(
        held.tabs.get(&first).map(String::as_str),
        Some("1"),
        "the strip's first tab"
    );
    assert!(held.workspaces.is_empty());
    hold(rig, none);
    rig.draw();
    assert_eq!(hints(rig), Default::default(), "let go, no hint");
    println!("held hints: ok");
}

/// Before the core has made the Quickchat project, the sidebar draws the Quickchat section with
/// its +, and New quickchat shows Quickchat's start page, as the web's (whose client makes the
/// project as it connects).
fn quickchat_before_first(rig: &mut Rig) {
    let header = rig
        .draw()
        .into_iter()
        .find(|r| r.name == "chats-header")
        .expect("chats-header is drawn with no Quickchat project")
        .bounds;
    // Its + is the header's last 28 px. Like the web's, it is transparent until the pointer is over the
    // header (4e3dbc66), and a node built transparent is never named in the probe, so it is pressed where
    // it is laid out: the press runs New quickchat.
    let plus = gpui::point(header.right() - px(14.), header.center().y);
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(
                gpui::PlatformInput::MouseMove(gpui::MouseMoveEvent {
                    position: plus,
                    pressed_button: None,
                    modifiers: gpui::Modifiers::default(),
                }),
                cx,
            );
        })
        .unwrap();
    click_at(rig, plus);
    rig.draw();
    assert_eq!(rig.active(), None, "the start page");
    let drawn = rig.draw();
    assert!(
        drawn.iter().any(|r| r.name == "start-target"),
        "Quickchat's start page, not home"
    );
    // An agent picked there starts a quickchat (no folder), which makes the project.
    rig.asked();
    let start = drawn
        .iter()
        .find(|r| r.name == "start-action:workspace-start-claude")
        .expect("the start page's agents")
        .bounds
        .center();
    click_at(rig, start);
    let asked = rig.asked();
    assert!(
        asked
            .iter()
            .any(|c| matches!(c, Command::Launch { cwd: None, provider, .. }
            if provider == "claude")),
        "started in the home folder: {asked:?}"
    );
    println!("quickchat before first: ok");
}

/// Commands the web has that the window now runs as it does: `key.bind` keeps a key in the core's
/// settings (and refuses one the web refuses), leader 9 is the 9th tab or the last, leader c
/// starts a terminal in the project on screen with no picker, and `agent.next` skips terminals.
fn web_commands(rig: &mut Rig) {
    let run = |rig: &mut Rig, name: &str, args: Value| {
        rig.ws(|ws, window, cx| ws.run_command(name, Some(&args), window, cx))
    };
    rig.asked();
    run(
        rig,
        "key.bind",
        json!({"command": "global.sidebar", "keys": "cmd+shift+y"}),
    )
    .unwrap();
    let saved: Vec<Value> = rig
        .asked()
        .into_iter()
        .filter_map(|c| match c {
            Command::UpdateSettings(patch) => Some(patch),
            _ => None,
        })
        .collect();
    assert_eq!(
        saved,
        [json!({"keybindings": {"global.sidebar": "cmd+shift+y"}})]
    );
    let refused = run(
        rig,
        "key.bind",
        json!({"command": "global.sidebar", "keys": "y"}),
    );
    assert!(refused.unwrap_err().contains("cannot be bound"));
    assert!(
        run(rig, "key.bind", json!({"keys": "cmd+y"})).is_err(),
        "needs a command"
    );
    assert!(rig.asked().is_empty(), "nothing saved for a refused key");

    rig.open("alpha");
    rig.open("bravo");
    run(rig, "tabs.jump1", json!({})).unwrap();
    assert_eq!(rig.active().as_deref(), Some("alpha"));
    run(rig, "leader.jump9", json!({})).unwrap();
    assert_eq!(
        rig.active().as_deref(),
        Some("bravo"),
        "fewer than 9: the last"
    );

    rig.asked();
    run(rig, "leader.newSession", json!({})).unwrap();
    let launched: Vec<_> = rig
        .asked()
        .into_iter()
        .filter_map(|c| match c {
            Command::Launch { cwd, provider, .. } => Some((cwd, provider)),
            _ => None,
        })
        .collect();
    assert_eq!(
        launched,
        [(Some("/work".to_string()), "terminal".to_string())]
    );
    println!("web-commands: ok");
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-keys-window-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut rig = rig(scratch.join("native-mods"));
    rig.draw();

    f6_without_a_tab(&mut rig);
    quickchat_before_first(&mut rig);
    history(&mut rig);
    next_project(&mut rig);
    f6_walk(&mut rig);
    tab_into_the_next_part(&mut rig);
    restore_after_modal(&mut rig);
    no_stops_end_the_walk(&mut rig);
    tab_out_of_the_find_bar(&mut rig);
    dropped_requests(&mut rig);
    resize(&mut rig);
    f6_into_a_pane_header(&mut rig);
    add_project(&mut rig);
    held_keyboard(&mut rig);
    close_untabbed(&mut rig);
    close_bot(&mut rig);
    close_lead(&mut rig);
    new_project_running(&mut rig);
    empty_workspace(&mut rig);
    held_hints(&mut rig);
    close_last_tab(&mut rig);
    web_commands(&mut rig);

    rig.cx
        .update_window(rig.window.into(), |_, window, _| window.remove_window())
        .unwrap();
    rig.cx.run_until_parked();
    let _ = std::fs::remove_dir_all(&scratch);
    println!("workspace_keys_window: ok");
}
