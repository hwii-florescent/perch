//! The native Navigator's file search, recent files, Run and saved commands, through the stock
//! screen in a real (offscreen) window: the screen reads what the workspace's core advertises, lists
//! Run terminals with their confirmed state (Running, Exited, Unknown), and a `>` command goes to the
//! window's own Run question (host, folder, command): `workspace.run` is sent for the workspace it
//! opened on, with the folder confirmed, only on a fresh Enter, once.
//!
//! Offscreen, as the other render tests: no window is shown or focused, no core runs, and every
//! event goes through the window's own dispatch.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    point, px, size, AppContext as _, Focusable as _, HeadlessAppContext, KeyDownEvent, Keystroke,
    Modifiers, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, PlatformInput, Window,
    WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::browser::fake::{browsers, Calls};
use perch_native::client::{Command, Update};
use perch_native::mods::{self, POLL};
use perch_native::sidebar::State;
use perch_native::ui::{OpenSession, Workspace};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;

const WIDTH: f32 = 1000.;
const HEIGHT: f32 = 700.;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// Project `p` (saved Run command `npm test`) with workspace `w`, on a core that has search with
/// recent files, Run and saved commands; session `alpha` is an agent in it, and three Run
/// terminals stand for the three states.
fn state() -> State {
    state_saving(&["npm test"])
}

/// [`state`] with the project's saved Run commands `saved`.
fn state_saving(saved: &[&str]) -> State {
    let project = json!({"id": "p", "hostId": "local", "name": "Work", "path": "/work",
        "favorite": false, "createdAt": 0, "updatedAt": 0, "settings": {"commands": saved}});
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "inbound.v1", "fs.search", "fs.search.recent.v1",
            "workspace.run.v1", "project.commands.v1"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project]})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [{"id": "w",
        "projectId": "p", "hostId": "local", "path": "/work", "name": "main",
        "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false}]})));
    let session = |id: &str, run: Option<&str>, at: i64| {
        let mut s = json!({"id": id, "title": id, "cwd": "/work", "createdAt": at, "status": "idle",
            "hostId": "local", "projectId": "p", "workspaceId": "w", "cliProviderId": "claude"});
        if let Some(run) = run {
            s["runState"] = json!(run);
        }
        s
    };
    state.apply(&message(json!({"type": "session.list", "sessions": [
        session("alpha", None, 0),
        session("run-running", Some("running"), 1),
        session("run-exited", Some("exited"), 2),
        session("run-unknown", Some("unknown"), 3),
    ]})));
    state
}

#[allow(dead_code)]
struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
    opened: Rc<RefCell<Vec<OpenSession>>>,
    asked: UnboundedReceiver<Command>,
    pages: Rc<RefCell<Calls>>,
}

#[allow(dead_code)]
impl Rig {
    fn ws<R>(
        &mut self,
        f: impl FnOnce(&mut Workspace, &mut Window, &mut gpui::Context<Workspace>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |ws, window, cx| f(ws, window, cx))
            .unwrap()
    }

    /// Draws the window afresh, letting mod loads, React's commits and timers settle first, and
    /// returns what was named.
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

    fn record(&mut self, name: &str) -> Option<ProbeRecord> {
        // A node with a test id the parity names do not list is named `~n<id>:<test id>`.
        let suffixed = format!(":{name}");
        self.draw()
            .into_iter()
            .find(|r| r.name == name || (r.name.starts_with('~') && r.name.ends_with(&suffixed)))
    }

    /// The keys of the records named `name:<key>`, top to bottom.
    fn keys(&mut self, name: &str) -> Vec<String> {
        let prefix = format!("{name}:");
        let mut found: Vec<(f32, String)> = self
            .draw()
            .into_iter()
            .filter_map(|r| {
                let key = r.name.strip_prefix(prefix.as_str())?.to_string();
                Some((f32::from(r.bounds.origin.y), key))
            })
            .collect();
        found.sort_by(|a, b| a.0.total_cmp(&b.0));
        found.into_iter().map(|(_, key)| key).collect()
    }

    /// A left press and release at `(x, y)`, through the window's dispatch.
    fn mouse(&mut self, x: f32, y: f32) {
        self.mouse_with(MouseButton::Left, x, y);
    }

    fn mouse_with(&mut self, button: MouseButton, x: f32, y: f32) {
        let position = point(px(x), px(y));
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(
                    PlatformInput::MouseDown(MouseDownEvent {
                        button,
                        position,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                        first_mouse: false,
                    }),
                    cx,
                );
                window.dispatch_event(
                    PlatformInput::MouseUp(MouseUpEvent {
                        button,
                        position,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                    }),
                    cx,
                );
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
    }

    /// A left press, a move with it held or its release at `(x, y)`, through the window's
    /// dispatch.
    fn down(&mut self, (x, y): (f32, f32)) {
        self.input(PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position: point(px(x), px(y)),
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }));
    }

    fn held_to(&mut self, (x, y): (f32, f32)) {
        self.input(PlatformInput::MouseMove(MouseMoveEvent {
            position: point(px(x), px(y)),
            pressed_button: Some(MouseButton::Left),
            modifiers: Modifiers::default(),
        }));
    }

    fn up(&mut self, (x, y): (f32, f32)) {
        self.input(PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position: point(px(x), px(y)),
            modifiers: Modifiers::default(),
            click_count: 1,
        }));
    }

    fn input(&mut self, input: PlatformInput) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(input, cx);
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
    }

    fn center(&mut self, name: &str) -> (f32, f32) {
        let at = self
            .record(name)
            .unwrap_or_else(|| panic!("{name} is drawn"))
            .bounds
            .center();
        (f32::from(at.x), f32::from(at.y))
    }

    /// A click in the middle of what is named `name`.
    fn click(&mut self, name: &str) {
        let at = self
            .record(name)
            .unwrap_or_else(|| panic!("{name} is drawn"))
            .bounds
            .center();
        self.mouse(f32::from(at.x), f32::from(at.y));
    }

    fn press(&mut self, spec: &str) {
        let keystroke = Keystroke::parse_with_os(spec, gpui::OperatingSystem::Mac).unwrap();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_keystroke(keystroke, cx)
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
    }

    /// `spec` as a key held down from before (auto-repeat), not a fresh press.
    fn held(&mut self, spec: &str) {
        let keystroke = Keystroke::parse_with_os(spec, gpui::OperatingSystem::Mac).unwrap();
        let held = PlatformInput::KeyDown(KeyDownEvent {
            keystroke,
            is_held: true,
            prefer_character_input: false,
        });
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(held, cx);
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
    }

    /// Types `text` a key at a time where the keyboard is.
    fn type_text(&mut self, text: &str) {
        for c in text.chars() {
            let key = if c == ' ' {
                "space".to_string()
            } else {
                c.to_lowercase().to_string()
            };
            let keystroke = Keystroke {
                modifiers: Modifiers {
                    shift: c.is_uppercase(),
                    ..Modifiers::default()
                },
                key,
                key_char: Some(c.to_string()),
            };
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    window.dispatch_keystroke(keystroke, cx)
                })
                .unwrap();
            self.cx.run_until_parked();
        }
        self.draw();
    }

    /// The window as drawn, written to `PERCH_NATIVE_SHOT_DIR/<name>.png` when that is set.
    fn shot(&mut self, name: &str) {
        let Some(dir) = std::env::var_os("PERCH_NATIVE_SHOT_DIR") else {
            return;
        };
        self.draw();
        let image = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.render_to_image().expect("offscreen render")
            })
            .unwrap();
        image
            .save(std::path::Path::new(&dir).join(format!("{name}.png")))
            .expect("the picture is saved");
    }

    fn open_screens(&mut self) -> Vec<&'static str> {
        self.ws(|ws, _, _| ws.screens_open())
    }

    fn terminal_focused(&mut self) -> bool {
        self.ws(|ws, window, cx| {
            ws.terminal()
                .expect("a terminal")
                .focus_handle(cx)
                .is_focused(window)
        })
    }

    /// What the window asked the core for since the last call.
    fn asked(&mut self) -> Vec<Command> {
        std::iter::from_fn(|| self.asked.try_recv().ok()).collect()
    }

    fn shown(&mut self) -> Option<String> {
        self.ws(|ws, _, _| ws.open().map(|o| o.session_id.clone()))
    }
}

/// What the window hands the Navigator: the core's capabilities, the saved commands, and each Run
/// terminal's confirmed state (an agent has none); the stock screen lists every row.
fn props(rig: &mut Rig, toggle: &str) {
    let props = rig.ws(|ws, _, cx| ws.navigator_props(cx));
    for flag in [
        "supportsSearch",
        "supportsRecent",
        "supportsRun",
        "supportsSavedCommands",
    ] {
        assert_eq!(props[flag], true, "{flag}: {props}");
    }
    assert_eq!(props["savedCommands"], json!(["npm test"]));
    assert_eq!(props["workspace"]["id"], "w");
    let run = |id: &str| {
        let row = props["sessions"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["id"] == id)
            .unwrap();
        row.get("run").cloned()
    };
    assert_eq!(run("run-running"), Some(json!("running")));
    assert_eq!(run("run-exited"), Some(json!("exited")));
    assert_eq!(run("run-unknown"), Some(json!("unknown")));
    assert_eq!(run("alpha"), None, "an agent has no run state");
    rig.press(toggle);
    assert_eq!(rig.open_screens(), ["navigator"]);
    let rows = rig.keys("navigator-row");
    assert_eq!(rows.len(), 4, "every session is listed: {rows:?}");
    rig.press("escape");
}

/// `>` lists the saved command and the typed one; Run goes to the window's own question, which shows
/// the host, folder and command; only a fresh Enter there sends `workspace.run`, once, for the
/// workspace the Navigator opened on and the folder confirmed.
fn run_confirmation(rig: &mut Rig, toggle: &str) {
    let ran = |rig: &mut Rig| -> Vec<Value> {
        rig.asked()
            .into_iter()
            .filter_map(|c| match c {
                Command::Ask { frame, .. } if frame["type"] == "workspace.run" => Some(frame),
                _ => None,
            })
            .collect()
    };
    let question = |rig: &mut Rig| rig.ws(|ws, _, _| ws.run_question());
    let choose = |rig: &mut Rig| {
        rig.press(toggle);
        rig.type_text("> make");
        let commands = rig.keys("navigator-command");
        assert!(
            commands.contains(&"run".to_string()),
            "the typed command is offered: {commands:?}"
        );
        rig.press("enter");
    };
    choose(rig);
    assert_eq!(
        question(rig),
        Some([
            "This computer".to_string(),
            "/work".to_string(),
            "make".to_string()
        ]),
        "the window asks, about what will run"
    );
    assert!(ran(rig).is_empty(), "nothing ran before the answer");
    // Escape cancels: nothing runs.
    rig.press("escape");
    assert_eq!(question(rig), None);
    assert!(ran(rig).is_empty(), "a cancel runs nothing");

    choose(rig);
    // An Enter held over from before is no press of Run.
    rig.held("enter");
    assert!(question(rig).is_some(), "a held Enter answers nothing");
    assert!(ran(rig).is_empty());
    rig.press("enter");
    let frames = ran(rig);
    assert_eq!(frames.len(), 1, "one confirmation, one run: {frames:?}");
    assert_eq!(frames[0]["workspaceId"], "w");
    assert_eq!(frames[0]["command"], "make");
    assert_eq!(frames[0]["expectedPath"], "/work", "the folder confirmed");
    assert_eq!(question(rig), None);
    rig.press("enter");
    assert!(ran(rig).is_empty(), "the next Enter runs nothing more");
    assert!(rig.open_screens().is_empty(), "the Navigator closed");

    // The workspace moves while the question is up (a linked worktree's folder can change under
    // the same id): the confirmed folder is not where it now leads, so nothing runs anywhere.
    choose(rig);
    let mut moved = state();
    moved.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r2", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 2, "projects": [{"id": "p", "hostId": "local", "name": "Work",
        "path": "/work", "favorite": false, "createdAt": 0, "updatedAt": 0}],
        "workspaces": [{"id": "w", "projectId": "p", "hostId": "local", "path": "/moved",
        "name": "main", "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0,
        "pinned": false}]})));
    let model = moved.model();
    rig.ws(|ws, _, cx| {
        ws.sidebar()
            .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
    });
    rig.press("enter");
    assert!(ran(rig).is_empty(), "a moved workspace runs nothing");
    assert_eq!(question(rig), None);
    rig.ws(|ws, _, cx| {
        let model = state().model();
        ws.sidebar()
            .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
    });

    // The project's saved command is listed under `>` and runs through the same confirmation.
    rig.press(toggle);
    rig.type_text(">");
    assert!(
        rig.keys("navigator-command")
            .iter()
            .any(|k| k == "saved:npm test"),
        "the saved command is offered"
    );
    rig.press("escape");
}

/// "Save command" sends the whole list for the workspace's project and keeps the Navigator open,
/// as on the web: a refusal shows in the palette, and the saved list follows the core.
fn saved_commands(rig: &mut Rig, toggle: &str) {
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx).unwrap());
    rig.draw();
    rig.press(toggle);
    rig.type_text("> make");
    rig.asked();
    for answer in [Err("invalid_command".to_string()), Ok(json!({}))] {
        rig.click("navigator-command:save");
        let mut asked: Vec<_> = rig
            .asked()
            .into_iter()
            .filter_map(|c| match c {
                Command::Ask { frame, reply } => Some((frame, reply)),
                _ => None,
            })
            .collect();
        assert_eq!(asked.len(), 1, "one press, one request");
        let (frame, reply) = asked.pop().unwrap();
        assert_eq!(frame["type"], "project.commands");
        assert_eq!(frame["projectId"], "p");
        assert_eq!(frame["commands"], json!(["npm test", "make"]));
        assert_eq!(rig.open_screens(), ["navigator"], "the Navigator stays");
        let refused = answer.is_err();
        reply.send(answer).unwrap();
        rig.cx.run_until_parked();
        rig.draw();
        if refused {
            rig.shot("navigator-save-refused");
        }
    }
    let model = state_saving(&["npm test", "make"]).model();
    rig.ws(|ws, _, cx| {
        ws.sidebar().update(cx, |s, cx| {
            s.apply(perch_native::client::Update::Model(model), cx)
        })
    });
    let commands = rig.keys("navigator-command");
    assert!(
        commands.iter().any(|k| k == "unsave"),
        "the open palette offers Forget: {commands:?}"
    );
    assert_eq!(rig.open_screens(), ["navigator"]);
    rig.press("escape");
}

/// A file opened here is that workspace's most recent, once, and goes to the next search; a file
/// picked from that search opens in the workspace the Navigator opened on.
fn recent_files(rig: &mut Rig) {
    rig.ws(|ws, _, cx| {
        ws.open_file("w", "src/a.rs", false, cx);
        ws.open_file("w", "src/b.rs", false, cx);
        ws.open_file("w", "src/a.rs", false, cx);
    });
    let recent = rig.ws(|ws, _, _| ws.files().recent().get("w").cloned());
    assert_eq!(
        recent,
        Some(vec!["src/a.rs".to_string(), "src/b.rs".to_string()])
    );

    let toggle = if cfg!(target_os = "macos") {
        "cmd-p"
    } else {
        "ctrl-p"
    };
    // Back on the session's tab: it names the Navigator's workspace.
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx).unwrap());
    rig.draw();
    rig.asked();
    rig.press(toggle);
    rig.type_text("c");
    let mut searches = Vec::new();
    for _ in 0..10 {
        rig.draw();
        searches.extend(rig.asked().into_iter().filter_map(|c| match c {
            Command::Send(frame) if frame["type"] == "fs.search" => Some(frame),
            _ => None,
        }));
        if searches.iter().any(|f| f["query"] == "c") {
            break;
        }
    }
    let search = searches.pop().expect("the Navigator searches");
    assert_eq!(search["workspaceId"], "w");
    assert_eq!(search["recent"], json!(["src/a.rs", "src/b.rs"]));
    let found = message(
        json!({"type": "fs.search.result", "requestId": search["requestId"],
        "workspaceId": "w", "query": "c", "truncated": false,
        "entries": [{"name": "c.rs", "path": "src/c.rs", "kind": "file", "size": 1,
        "readonly": false, "executable": false}]}),
    );
    rig.ws(|ws, _, cx| ws.with_files(|files, now| files.handle(&found, now), cx));
    rig.click("navigator-command:file:src/c.rs");
    assert!(rig.open_screens().is_empty(), "the Navigator closed");
    let recent = rig.ws(|ws, _, _| ws.files().recent()["w"].first().cloned());
    assert_eq!(recent.as_deref(), Some("src/c.rs"), "opened in `w`");
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-navigator-run-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let user = scratch.join("native-mods");

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, asked) = unbounded();
    let model = state().model();
    let (browser_pages, pages) = browsers();
    let window = cx
        .open_window(size(px(WIDTH), px(HEIGHT)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
                    .with_browser_pages(browser_pages)
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(user, &workspace, window.into(), cx));
    let opened: Rc<RefCell<Vec<OpenSession>>> = Rc::default();
    let mut rig = Rig {
        cx,
        window,
        opened,
        asked,
        pages,
    };
    rig.ws(|ws, _, cx| {
        ws.sidebar().update(cx, |s, cx| {
            s.open("local".into(), "alpha".into(), Some("claude".into()), cx)
        })
    });
    rig.draw();
    let toggle = if cfg!(target_os = "macos") {
        "cmd-p"
    } else {
        "ctrl-p"
    };

    props(&mut rig, toggle);
    run_confirmation(&mut rig, toggle);
    recent_files(&mut rig);
    saved_commands(&mut rig, toggle);

    rig.cx
        .update_window(rig.window.into(), |_, window, _| window.remove_window())
        .unwrap();
    rig.cx.run_until_parked();
    let _ = std::fs::remove_dir_all(&scratch);
    println!("navigator_run_window: ok");
}
