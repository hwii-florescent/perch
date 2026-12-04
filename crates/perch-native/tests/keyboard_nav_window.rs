//! Keyboard navigation of the stock screens, in a headless window: Tab through the sidebar, Settings and a confirmation
//! with real keys, the focus ring where the focused control is, and the keys that stay a terminal's, a file editor's and a
//! browser page's. Every key goes through `dispatch_keystroke` on an offscreen window; nothing takes focus on a screen.
//!
//! Not covered here: the bots and Quickchat section headers, the folded section persisted in the sidebar's settings file,
//! the recorder's refusal message (the runtime and keymap tests read that) and the value a Settings switch stores (nothing
//! reads it yet: Space is checked to press the switch and describe the screen again).

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    px, size, AppContext as _, Focusable as _, HeadlessAppContext, Hsla, Keystroke, Modifiers,
    MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::Command;
use perch_native::mods::{self, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

const WIDTH: f32 = 1200.;
const HEIGHT: f32 = 800.;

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

/// The probe record named `name`, or the one named `<something>:<name>` (a test id under a table name).
fn record(rig: &mut Rig, name: &str) -> Option<ProbeRecord> {
    let suffix = format!(":{name}");
    rig.draw()
        .into_iter()
        .find(|r| r.name.as_ref() == name || r.name.ends_with(&suffix))
}

/// The focus rings drawn now, by the test id of the element each is over.
fn rings(rig: &mut Rig) -> Vec<String> {
    rig.draw()
        .into_iter()
        .filter_map(|r| r.name.strip_prefix("~focus-ring:").map(str::to_string))
        .collect()
}

/// With `SHOT=<dir>`, saves the window as `<dir>/<name>.png` for a person to look at; never asserted.
fn shot(rig: &mut Rig, name: &str) {
    let Some(dir) = std::env::var_os("SHOT") else {
        return;
    };
    let image = rig
        .cx
        .update_window(rig.window.into(), |_, window: &mut Window, _| {
            window.render_to_image().expect("an offscreen render")
        })
        .unwrap();
    std::fs::create_dir_all(&dir).expect("the SHOT folder");
    image
        .save(std::path::Path::new(&dir).join(format!("{name}.png")))
        .expect("the picture is written");
}

/// Shift-Tab back to `id`: the last stops of a screen are a wrap away from its first.
fn shift_tab_to(rig: &mut Rig, key: &str, id: &str) {
    for _ in 0..80 {
        if focus_of(rig, key)["active"] == id {
            return;
        }
        assert!(rig.press("shift-tab"));
    }
    panic!("Shift-Tab never reached {id}: {}", focus_of(rig, key));
}

/// Presses Tab until the ring is over `id` (fails after 60).
fn tab_to(rig: &mut Rig, key: &str, id: &str) {
    for _ in 0..60 {
        if focus_of(rig, key)["active"] == id {
            return;
        }
        assert!(rig.press("tab"));
    }
    panic!("Tab never reached {id}: {}", focus_of(rig, key));
}

/// A press and release at the middle of `name`'s box.
fn click(rig: &mut Rig, name: &str) {
    let at = record(rig, name)
        .unwrap_or_else(|| panic!("{name} is drawn"))
        .bounds
        .center();
    for input in [true, false] {
        let event = if input {
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            })
        } else {
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
            })
        };
        rig.cx
            .update_window(rig.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(event, cx);
            })
            .unwrap();
        rig.cx.run_until_parked();
        rig.draw();
    }
}

/// Tab reaches a section header and its ring is drawn over exactly its box, in the accent colour, one ring at a time; Enter
/// and Space fold and unfold it, and a press on it takes the ring away and folds it all the same.
fn sidebar_rings(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.press("f6") && rig.press("f6"));
    assert_eq!(holder(rig).as_deref(), Some("sidebar"));
    let theme = rig
        .cx
        .update(|cx| mods::screens::mods(cx).expect("mods are running").1.theme());
    let near = |a: Hsla, b: &str| {
        let b: Hsla = gpui::Rgba::try_from(b).unwrap().into();
        (a.l - b.l).abs() < 0.01
            && (a.s - b.s).abs() < 0.01
            && (a.h - b.h).abs() < 0.01
            && (a.a - b.a).abs() < 0.02
    };
    // The project's header has the web's own ring (1px, the overlay colour); the section header has the app's (accent).
    for (id, name, token) in [
        ("workspace-projects-collapse", "projects-toggle", "accent"),
        ("project-toggle-p", "project-toggle:p", "overlay-1"),
    ] {
        tab_to(rig, "sidebar", id);
        assert_eq!(rings(rig), vec![id.to_string()], "one ring, over {id}");
        let header = record(rig, name).unwrap_or_else(|| panic!("{name} is drawn"));
        let ring = record(rig, &format!("~focus-ring:{id}")).unwrap();
        for (a, b) in [
            (header.bounds.origin.x, ring.bounds.origin.x),
            (header.bounds.origin.y, ring.bounds.origin.y),
            (header.bounds.size.width, ring.bounds.size.width),
            (header.bounds.size.height, ring.bounds.size.height),
        ] {
            assert!(
                (f32::from(a) - f32::from(b)).abs() < 0.51,
                "the ring is over {id}'s box: {header:?} {ring:?}"
            );
        }
        shot(rig, &format!("sidebar-ring-{id}"));
        let colour = ring.border_color.expect("a ring has a border colour");
        assert!(
            near(colour, theme.token(token).unwrap()),
            "{id}'s ring is the {token} colour: {colour:?}"
        );
    }
    // Enter folds the Projects section and Space opens it again, the ring staying on its header.
    assert!(rig.press("escape"));
    assert!(rig.terminal_focused());
    assert!(rig.press("f6") && rig.press("f6"));
    tab_to(rig, "sidebar", "workspace-projects-collapse");
    assert!(record(rig, "project-toggle:p").is_some());
    assert!(rig.press("enter"));
    assert!(
        record(rig, "project-toggle:p").is_none(),
        "Enter folds the section"
    );
    assert_eq!(rings(rig), vec!["workspace-projects-collapse".to_string()]);
    assert!(rig.press("space"));
    assert!(
        record(rig, "project-toggle:p").is_some(),
        "Space opens it again"
    );
    // A press on the focused header takes the ring away, and still folds it.
    click(rig, "projects-toggle");
    assert!(
        rings(rig).is_empty(),
        "a press shows no ring: {:?}",
        rings(rig)
    );
    assert!(
        record(rig, "project-toggle:p").is_none(),
        "the press folds the section"
    );
    click(rig, "projects-toggle");
    assert!(record(rig, "project-toggle:p").is_some());
    rig.press("escape");
    assert!(rig.terminal_focused());
    println!("sidebar rings: ok");
}

/// Settings: no autofocus, so the first Tab lands on its first stop; Tab reaches a switch that Space changes; Shift-Tab on the
/// first stop wraps to the last; Escape closes it and the keyboard goes back to the terminal.
fn settings(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.terminal_focused());
    assert!(rig.press("cmd-,"));
    rig.draw();
    let order = focus_of(rig, "settings")["order"].clone();
    let order: Vec<String> = serde_json::from_value(order).unwrap();
    assert_eq!(order[0], "settings-close");
    assert!(rig.press("tab"));
    assert_eq!(
        focus_of(rig, "settings")["active"],
        order[0],
        "the first Tab lands on the first stop"
    );
    // A switch: Space presses it, its screen describes again for the new value, and the focus stays on it.
    // ponytail: its value is read from the description count, as the screen keeps it in its own storage and draws it in
    // unnamed boxes the probe does not record; reading the stored value is the upgrade.
    tab_to(rig, "settings", "settings-pane-labels");
    shot(rig, "settings-switch-ring");
    let described = |rig: &mut Rig| focus_of(rig, "settings")["describes"].as_u64().unwrap();
    let before = described(rig);
    assert!(rig.press("space"));
    let once = described(rig);
    assert!(
        once > before,
        "Space presses the switch: {before} -> {once}"
    );
    assert_eq!(focus_of(rig, "settings")["active"], "settings-pane-labels");
    assert!(rig.press("space"));
    assert!(described(rig) > once, "and presses it back");
    // Shift-Tab on the first stop wraps to the last, and Tab on the last to the first.
    let last = order.last().unwrap().clone();
    tab_to(rig, "settings", &order[0]);
    assert!(rig.press("shift-tab"));
    assert_eq!(
        focus_of(rig, "settings")["active"],
        last,
        "Shift-Tab wraps to the last stop"
    );
    assert!(rig.press("tab"));
    assert_eq!(
        focus_of(rig, "settings")["active"],
        order[0],
        "Tab wraps to the first"
    );
    // Escape closes it and the keyboard goes back to where it was: the terminal.
    assert!(rig.press("escape"));
    rig.draw();
    assert!(
        rig.ws(|ws, _, _| ws.screen_opening("settings")).is_none(),
        "Escape closes Settings"
    );
    assert!(rig.terminal_focused());
    println!("settings: ok");
}

/// Settings > Keyboard, recording a global command: Tab is refused, the focus stays where it is, and a free chord is taken.
fn recorder(rig: &mut Rig) {
    rig.open("alpha");
    assert!(rig.press("cmd-,"));
    rig.draw();
    assert!(rig.press("tab"));
    tab_to(rig, "settings", "settings-nav-keyboard");
    assert!(rig.press("enter"));
    tab_to(rig, "settings", "keybinding-global.navigator");
    // The page draws every command at once: the web's 241 stops and the 20 of the last group, 14 of them Settings' own.
    let stops = focus_of(rig, "settings")["order"]
        .as_array()
        .map_or(0, Vec::len);
    assert!(stops >= 255, "the Keyboard page has all its stops: {stops}");
    assert!(rig.press("enter"), "Enter starts recording");
    // A plain key is no global command's chord: the recorder refuses it, the focus stays on the field, and it still records.
    assert!(rig.press("tab"));
    assert_eq!(
        focus_of(rig, "settings")["active"],
        "keybinding-global.navigator",
        "Tab did not move the focus"
    );
    // A free chord is taken: the recording ends, so Tab moves the focus again (it stayed while recording).
    rig.press("cmd-shift-y");
    assert!(rig.press("tab"));
    assert_ne!(
        focus_of(rig, "settings")["active"],
        "keybinding-global.navigator",
        "the chord ended the recording"
    );
    // The commands only this app has are the page's last group: F6's own command takes a new key there, and F6 (the window's key
    // for the next part) is a key another row records. A plain key is refused while recording, so a Tab that moves the focus
    // shows the recording ended.
    shift_tab_to(rig, "settings", "keybinding-focus.region.next");
    assert!(rig.press("enter"), "Enter starts recording");
    assert!(rig.press("f7"));
    assert!(rig.press("tab"));
    assert_ne!(
        focus_of(rig, "settings")["active"],
        "keybinding-focus.region.next",
        "F7 ended the recording"
    );
    tab_to(rig, "settings", "keybinding-global.help");
    assert!(rig.press("enter"), "Enter starts recording");
    assert!(rig.press("f6"));
    assert!(rig.press("tab"));
    assert_ne!(
        focus_of(rig, "settings")["active"],
        "keybinding-global.help",
        "F6 was recorded, not taken by the window"
    );
    assert!(rig.press("escape"));
    rig.draw();
    assert!(rig.ws(|ws, _, _| ws.screen_opening("settings")).is_none());
    assert!(rig.terminal_focused());
    println!("recorder: ok");
}

/// The close guard: Tab and Shift-Tab wrap inside it and never reach the screens behind it; its "Don't ask again" box shows a ring
/// when Tab reaches it; Shift-Tab to Cancel and Enter closes nothing.
fn confirm(rig: &mut Rig) {
    rig.open("alpha");
    rig.asked();
    let close = |rig: &mut Rig| {
        rig.ws(|ws, window, cx| {
            ws.run_command(
                "session.request_close",
                Some(&json!({"id": "echo"})),
                window,
                cx,
            )
        })
        .unwrap();
        rig.draw();
    };
    close(rig);
    assert_eq!(rig.ws(|ws, _, _| ws.screens_open()), ["confirm"]);
    let order: Vec<String> =
        serde_json::from_value(focus_of(rig, "confirm")["order"].clone()).unwrap();
    assert!(
        order.iter().any(|k| k == "confirm-accept") && order.iter().any(|k| k == "confirm-cancel"),
        "{order:?}"
    );
    // Round and round in both directions: the stops are the guard's, and nothing behind it takes the keyboard.
    for key in ["tab", "shift-tab"] {
        for _ in 0..order.len() * 2 + 1 {
            assert!(rig.press(key));
            let active = focus_of(rig, "confirm")["active"]
                .as_str()
                .map(str::to_string);
            assert!(
                active.is_some_and(|a| order.contains(&a)),
                "{key} stays among the guard's stops"
            );
            assert_eq!(
                focus_of(rig, "sidebar")["active"],
                Value::Null,
                "the sidebar behind it has no focus"
            );
            assert_eq!(
                focus_of(rig, "tabs")["active"],
                Value::Null,
                "the strip behind it has no focus"
            );
            assert_eq!(rig.ws(|ws, _, _| ws.screens_open()), ["confirm"]);
            assert!(
                !rig.terminal_focused(),
                "{key} gave the terminal behind the guard the keyboard"
            );
        }
    }
    // The "Don't ask again" box shows a ring when Tab reaches it.
    tab_to(rig, "confirm", "close-agent-never");
    assert_eq!(rings(rig), vec!["close-agent-never".to_string()]);
    shot(rig, "confirm-checkbox-ring");
    // Shift-Tab to Cancel, then Enter: nothing is ended and the session is still listed.
    for _ in 0..order.len() {
        if focus_of(rig, "confirm")["active"] == "confirm-cancel" {
            break;
        }
        assert!(rig.press("shift-tab"));
    }
    assert_eq!(focus_of(rig, "confirm")["active"], "confirm-cancel");
    rig.press("enter");
    rig.draw();
    assert!(rig.asked().is_empty(), "Cancel ended nothing");
    assert!(
        rig.ws(|ws, _, _| ws.screens_open()).is_empty(),
        "the guard closed"
    );
    assert!(rig.terminal_focused());
    println!("confirm: ok");
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-keyboard-nav-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut rig = rig(scratch.join("native-mods"));
    rig.draw();
    sidebar_rings(&mut rig);
    settings(&mut rig);
    recorder(&mut rig);
    confirm(&mut rig);
    let _ = std::fs::remove_dir_all(&scratch);
    println!("keyboard_nav_window: ok");
}
