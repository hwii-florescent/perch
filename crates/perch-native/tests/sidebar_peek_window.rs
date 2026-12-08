//! The hidden sidebar's peek (`workspace.rs`): with the sidebar hidden, a pointer resting at the window's start
//! edge brings it over the content, and nothing runs a script while the pointer moves there or rests; leaving it or
//! Escape puts it away, and the content never moves.
//!
//! Offscreen, as the other render tests: no window is shown or focused, no core runs, and every event goes through the
//! window's own dispatch.

use gpui::{
    point, px, size, AppContext as _, HeadlessAppContext, Keystroke, Modifiers, MouseMoveEvent,
    PlatformInput, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// One project with a checkout and three sessions.
fn state() -> State {
    let mut state = State::default();
    state.connect();
    let project = json!({"id": "p", "hostId": "local", "name": "Work", "path": "/work", "favorite": false,
        "createdAt": 0, "updatedAt": 0});
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot"]})));
    let checkout = json!({"id": "w1", "projectId": "p", "hostId": "local", "path": "/work",
        "name": "w1", "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false});
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [checkout]})));
    let sessions: Vec<Value> = (1..=3)
        .map(|n| json!({"id": format!("s{n}"), "title": format!("Session {n}"), "cwd": "/work",
            "createdAt": n, "status": "idle", "hostId": "local", "projectId": "p", "cliProviderId": "claude"}))
        .collect();
    state.apply(&message(
        json!({"type": "session.list", "sessions": sessions}),
    ));
    state
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
}

impl Rig {
    /// Lets loads, React's commits and timers settle, then draws everything afresh.
    fn settle(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.draw();
        }
        probe::records().into_values().collect()
    }

    fn draw(&mut self) -> Vec<ProbeRecord> {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                probe::clear();
                window.refresh();
                let _ = window.draw(cx);
            })
            .unwrap();
        probe::records().into_values().collect()
    }

    fn move_to(&mut self, x: f32, y: f32) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(
                    PlatformInput::MouseMove(MouseMoveEvent {
                        position: point(px(x), px(y)),
                        pressed_button: None,
                        modifiers: Modifiers::default(),
                    }),
                    cx,
                );
            })
            .unwrap();
        self.cx.run_until_parked();
    }

    /// Time passes (the window's timers run), then a frame is drawn.
    fn wait(&mut self, ms: u64) -> Vec<ProbeRecord> {
        self.cx.advance_clock(Duration::from_millis(ms));
        self.cx.run_until_parked();
        self.draw()
    }

    fn metrics(&mut self) -> gpui_shell::RuntimeMetrics {
        self.cx
            .update(|cx| cx.global::<WindowMods>().host.metrics())
    }
}

fn find<'a>(records: &'a [ProbeRecord], name: &str) -> Option<&'a ProbeRecord> {
    records.iter().find(|r| r.name == name)
}

fn main() {
    let scratch: PathBuf = std::env::temp_dir().join(format!("perch-peek-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let model = state().model();
    let window = cx
        .open_window(size(px(1000.), px(700.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, None, cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(scratch.join("native-mods"), &workspace, window.into(), cx));
    let mut rig = Rig { cx, window };
    let records = rig.settle();
    assert!(
        find(&records, "sidebar-root").is_some(),
        "the sidebar is drawn at first: {:?}",
        records
            .iter()
            .map(|r| r.name.as_str())
            .take(40)
            .collect::<Vec<_>>()
    );

    // ⌘B hides it: the content takes its column. (The pointer is away from the edge, where the window's idle
    // pointer at its corner would rest.)
    rig.move_to(500., 300.);
    rig.cx.update(|cx| {
        workspace
            .read(cx)
            .sidebar()
            .clone()
            .update(cx, |s, cx| s.run_action("global.sidebar", cx));
    });
    let records = rig.settle();
    assert!(find(&records, "sidebar-root").is_none(), "hidden");
    let strip = |records: &[ProbeRecord]| {
        records
            .iter()
            .find(|r| r.name == "tab-strip")
            .map(|r| r.bounds.origin.x)
    };
    let content_x = strip(&records);

    // The pointer comes to the start edge and moves along it, resting less than the delay: no script runs and
    // nothing is shown yet.
    rig.move_to(400., 300.);
    rig.draw();
    let before = rig.metrics();
    for y in [300., 320., 360., 400., 450.] {
        rig.move_to(3., y);
        rig.wait(10);
    }
    let spent = rig.metrics().since(&before);
    assert_eq!(
        spent.script_renders(),
        0,
        "moving along the edge runs no script"
    );
    assert!(
        find(&rig.draw(), "sidebar-root").is_none(),
        "not before the pointer rests"
    );

    // It rests: the sidebar comes over the content, which stays where it was.
    let before = rig.metrics();
    rig.wait(20);
    assert_eq!(
        rig.metrics().since(&before).script_renders(),
        0,
        "the rest itself runs no script"
    );
    assert!(
        find(&rig.draw(), "sidebar-root").is_none(),
        "70 ms at the edge is not yet a rest"
    );
    rig.wait(30);
    let records = rig.settle();
    let root = find(&records, "sidebar-root").expect("the peek shows the sidebar");
    assert!(
        f32::from(root.bounds.origin.x) < 40.,
        "at the start edge: {:?}",
        root.bounds
    );
    assert_eq!(strip(&records), content_x, "the content does not move");
    // `SHOT=<dir>` saves the open peek.
    if let Some(dir) = std::env::var_os("SHOT") {
        let image = rig
            .cx
            .update_window(rig.window.into(), |_, window: &mut Window, _| {
                window.render_to_image()
            })
            .unwrap()
            .expect("offscreen render");
        image
            .save(PathBuf::from(dir).join("sidebar-peek.png"))
            .unwrap();
    }

    // Moving within it keeps it; leaving it puts it away.
    rig.move_to(60., 300.);
    rig.wait(200);
    assert!(
        find(&rig.settle(), "sidebar-root").is_some(),
        "kept while the pointer is over it"
    );
    rig.move_to(700., 300.);
    rig.wait(200);
    assert!(
        find(&rig.settle(), "sidebar-root").is_none(),
        "leaving it puts it away"
    );

    // Escape puts it away too.
    rig.move_to(2., 300.);
    rig.wait(100);
    assert!(find(&rig.settle(), "sidebar-root").is_some(), "shown again");
    rig.cx
        .update_window(rig.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_keystroke(Keystroke::parse("escape").unwrap(), cx)
        })
        .unwrap();
    rig.wait(200);
    assert!(
        find(&rig.settle(), "sidebar-root").is_none(),
        "Escape puts it away"
    );

    // Shown again with ⌘B, it is in its column and there is no peek to open.
    rig.cx.update(|cx| {
        workspace
            .read(cx)
            .sidebar()
            .clone()
            .update(cx, |s, cx| s.run_action("global.sidebar", cx));
    });
    let records = rig.settle();
    assert!(find(&records, "sidebar-root").is_some());
    assert_ne!(
        strip(&records),
        content_x,
        "the column is back beside the content"
    );

    rig.cx
        .update_window(rig.window.into(), |_, window, _| window.remove_window())
        .unwrap();
    rig.cx.run_until_parked();
    let _ = std::fs::remove_dir_all(&scratch);
    println!("sidebar_peek_window: ok");
}
