//! The suggested tasks a lead left, in a bar at the bottom of its pane, under its terminal (`stock:terminal-suggestions`,
//! the web's cards unchanged, on the native React runtime), in a real window:
//!
//! - the window asks the core for the cards of the agent terminal it shows (`suggestions.get`, once the core says
//!   it keeps them) and draws the bar only while a task waits;
//! - Start is put to the core on the terminal's own connection (the one that holds the agent's input lease), with
//!   the card and task, and the cards are asked for again once the core answers: a started task leaves the bar;
//! - a terminal this window does not hold the input of cannot answer: Start is disabled and nothing is sent;
//! - the bar is the lead's own: another session's tab, a split pane showing another session and the drawer never
//!   draw it.
//!
//! Offscreen, as the other render tests: no window is shown or focused, and no core runs. The window's questions
//! and the terminal's connection are channels this test answers on.

use futures::channel::mpsc::{unbounded, UnboundedReceiver, UnboundedSender};
use gpui::{
    px, size, AppContext as _, Bounds, HeadlessAppContext, Modifiers, MouseButton, MouseDownEvent,
    MouseUpEvent, Pixels, PlatformInput, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::agent_fleet::AgentState;
use perch_core::protocol::ServerMessage;
use perch_native::client::{Command, Core};
use perch_native::mods::{self, POLL};
use perch_native::sidebar::State;
use perch_native::terminal::attach::{AgentInfo, FromCore, ToCore};
use perch_native::terminal::view::TerminalView;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

const WIDTH: f32 = 1000.;
const HEIGHT: f32 = 700.;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// `alpha`, a Claude lead, and `bravo`, another Claude session, on a computer whose core keeps suggested tasks.
fn state() -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["suggestions.v1"]})));
    state.apply(&message(json!({"type": "session.list", "sessions": [{
        "id": "alpha", "title": "alpha", "cwd": "/work", "createdAt": 0, "status": "idle",
        "hostId": "local", "cliProviderId": "claude"}, {
        "id": "bravo", "title": "bravo", "cwd": "/work", "createdAt": 1, "status": "idle",
        "hostId": "local", "cliProviderId": "claude"}]})));
    state
}

/// One card with one waiting task, as the core sends it.
fn cards(state: &str) -> Value {
    json!({"sessionId": "alpha", "cards": [{
        "id": "c1", "efforts": {"claude": ["low", "high"]},
        "items": [{"id": "s0", "task": "Add the tests", "agent": "claude", "worktree": false, "state": state}]}]})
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

    fn view<R>(
        &mut self,
        f: impl FnOnce(&mut TerminalView, &mut gpui::Context<TerminalView>) -> R,
    ) -> R {
        self.ws(|ws, _, cx| {
            let view = ws.terminal().expect("a terminal on screen").clone();
            view.update(cx, f)
        })
    }

    /// Draws the window afresh, letting the mod's loads, React's commits and deferred calls settle first, and
    /// returns what the mods named.
    fn draw(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..4 {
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

    fn drawn(&mut self) -> Vec<String> {
        let mut names: Vec<String> = self
            .draw()
            .into_iter()
            .map(|r| r.name.to_string())
            .filter(|n| n.starts_with("terminal-suggestions"))
            .collect();
        names.sort();
        names
    }

    fn bounds(&mut self, name: &str) -> Bounds<Pixels> {
        self.draw()
            .into_iter()
            .find(|r| r.name == name)
            .unwrap_or_else(|| panic!("{name} is drawn"))
            .bounds
    }

    /// The window as drawn, at the screen's scale.
    fn image(&mut self) -> image::RgbaImage {
        self.draw();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.render_to_image().expect("offscreen render")
            })
            .unwrap()
    }

    fn click(&mut self, name: &str) {
        let at = self.bounds(name).center();
        self.press(MouseButton::Left, at);
    }

    fn press(&mut self, button: MouseButton, at: gpui::Point<Pixels>) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                for input in [
                    PlatformInput::MouseDown(MouseDownEvent {
                        button,
                        position: at,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                        first_mouse: false,
                    }),
                    PlatformInput::MouseUp(MouseUpEvent {
                        button,
                        position: at,
                        modifiers: Modifiers::default(),
                        click_count: 1,
                    }),
                ] {
                    window.dispatch_event(input, cx);
                }
            })
            .unwrap();
        self.cx.run_until_parked();
        self.draw();
    }

    /// Lets the view's resize wait pass, then the sizes it asked the core for since the last call.
    fn resizes(&mut self, to_core: &mut UnboundedReceiver<ToCore>) -> Vec<(u16, u16)> {
        self.cx.advance_clock(std::time::Duration::from_millis(200));
        self.draw();
        std::iter::from_fn(|| to_core.try_recv().ok())
            .filter_map(|m| match m {
                ToCore::Resize(c, r) => Some((c, r)),
                _ => None,
            })
            .collect()
    }

    /// Answers every `suggestions.get` the window asked for `session` with no cards, as the core does for a session
    /// that left none; true when it asked at least once.
    fn no_cards_for(&mut self, session: &str) -> bool {
        self.draw();
        let mut asked = false;
        while let Ok(command) = self.asked.try_recv() {
            if let Command::Ask { frame, reply } = command {
                if frame["type"] == "suggestions.get" && frame["sessionId"] == session {
                    asked = true;
                    let _ = reply.send(Ok(json!({"sessionId": session, "cards": []})));
                }
            }
        }
        asked
    }

    /// The question the window put to the core, if any, with where its answer goes.
    fn question(
        &mut self,
    ) -> Option<(
        Value,
        futures::channel::oneshot::Sender<Result<Value, String>>,
    )> {
        self.draw();
        std::iter::from_fn(|| self.asked.try_recv().ok()).find_map(|command| match command {
            Command::Ask { frame, reply } => Some((frame, reply)),
            _ => None,
        })
    }

    /// Joins the terminal on screen to channels this test answers on.
    fn link(&mut self, input: bool) -> (UnboundedReceiver<ToCore>, UnboundedSender<FromCore>) {
        let agent = AgentInfo {
            state: AgentState::Idle,
            input,
            resize: input,
            input_elsewhere: !input,
            resize_on_device: false,
        };
        let (to_core, sent) = unbounded();
        let (core, from_core) = unbounded();
        self.view(|view, cx| view.link(to_core, from_core, cx));
        core.unbounded_send(FromCore::Attached {
            replay: String::new(),
            input,
            resize: input,
            agent: Some(agent),
        })
        .unwrap();
        self.cx.run_until_parked();
        (sent, core)
    }
}

fn main() {
    let scratch: PathBuf = std::env::temp_dir().join(format!(
        "perch-terminal-suggestions-window-{}",
        std::process::id()
    ));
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
    let window = cx
        .open_window(size(px(WIDTH), px(HEIGHT)), |_, cx| {
            cx.new(|cx| {
                // A core that refuses connections: the terminal's own connection is the test's channels.
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Core::with_token("http://127.0.0.1:9/", "test"))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(user, &workspace, window.into(), cx));
    let mut rig = Rig { cx, window, asked };
    rig.ws(|ws, _, cx| {
        ws.sidebar().update(cx, |s, cx| {
            s.open("local".into(), "alpha".into(), Some("claude".into()), cx)
        })
    });
    rig.draw();
    let (mut to_core, core) = rig.link(true);

    // The agent has written its first row; the terminal fills the pane.
    core.unbounded_send(FromCore::Output("FIRST ROW\r\n".into()))
        .unwrap();
    rig.draw();
    let (cols, full) = rig.view(|v, _| v.fitted_size()).expect("laid out");
    let cell = rig.view(|v, _| v.cell_size()).expect("a cell").height;
    rig.resizes(&mut to_core);

    // The window asks for the cards of the agent terminal it shows, and draws the bar once a task waits.
    let (frame, reply) = rig.question().expect("the window asks for the suggestions");
    assert_eq!(frame["type"], "suggestions.get");
    assert_eq!(frame["sessionId"], "alpha");
    assert_eq!(
        rig.drawn(),
        Vec::<String>::new(),
        "nothing waits yet: no bar"
    );
    reply.send(Ok(cards("pending"))).unwrap();
    let drawn = rig.drawn();
    assert!(
        ["bar", "start", "options", "dismiss"].iter().all(|n| drawn
            .iter()
            .any(|d| d == &format!("terminal-suggestions-{n}"))),
        "the bar with the task's buttons: {drawn:?}"
    );

    // The bar has its own height under the terminal, which gives up that much: the first row is still drawn at the top,
    // and the shell was sized once, to the smaller grid.
    let bar = rig
        .draw()
        .into_iter()
        .find(|r| r.name == "terminal-suggestions-bar")
        .expect("the bar")
        .bounds;
    assert_eq!(f32::from(bar.size.height), 32., "one row high: {bar:?}");
    let (_, shrunk) = rig.view(|v, _| v.fitted_size()).expect("laid out");
    assert!(
        shrunk < full,
        "the terminal gave up room: {full} rows then {shrunk}"
    );
    assert!(
        f32::from(cell) * f32::from(full - shrunk) >= 32. - f32::from(cell)
            && f32::from(cell) * f32::from(full - shrunk) < 32. + f32::from(cell),
        "by the bar's height, not more"
    );
    assert_eq!(
        rig.resizes(&mut to_core),
        [(cols, shrunk)],
        "the shell was sized once"
    );
    assert!(
        rig.view(|v, _| (0..v.frame().rows.len()).any(|y| v.frame().row_text(y) == "FIRST ROW")),
        "the agent's first row is still on screen"
    );
    // The bar is at the bottom of the pane, and the terminal's last row is drawn above it, not under it: the pixels that
    // text on the last row changes all lie above the bar's top.
    assert!(
        f32::from(bar.origin.y) > HEIGHT / 2.,
        "at the bottom of the pane: {bar:?}"
    );
    core.unbounded_send(FromCore::Output(format!("\x1b[{shrunk};1HLAST ROW")))
        .unwrap();
    let with = rig.image();
    core.unbounded_send(FromCore::Output(format!("\x1b[{shrunk};1H\x1b[2K")))
        .unwrap();
    let without = rig.image();
    let scale = with.height() as f32 / HEIGHT;
    let changed: Vec<u32> = (0..with.height())
        .filter(|&y| (0..with.width()).any(|x| with.get_pixel(x, y) != without.get_pixel(x, y)))
        .collect();
    let (top, bottom) = (
        *changed.first().expect("the last row is drawn") as f32 / scale,
        *changed.last().unwrap() as f32 / scale,
    );
    assert!(
        bottom <= f32::from(bar.origin.y) && top >= f32::from(bar.origin.y) - 2. * f32::from(cell),
        "the last row ({top}..{bottom}) sits just above the bar ({bar:?})"
    );

    // Start goes to the core on the terminal's own connection, naming the card and the task, and the cards are
    // asked for again once it answers: a started task leaves the bar.
    rig.click("terminal-suggestions-start");
    let sent: Vec<ToCore> = std::iter::from_fn(|| to_core.try_recv().ok()).collect();
    let Some(ToCore::Request { frame, reply }) = sent
        .into_iter()
        .find(|m| matches!(m, ToCore::Request { .. }))
    else {
        panic!("Start asks the core on the terminal's connection");
    };
    assert_eq!(
        frame,
        json!({"type": "suggestion.act", "sessionId": "alpha", "cardId": "c1", "action": "start",
               "suggestionId": "s0", "generation": null}),
        "the lease generation is filled in on the terminal's own connection"
    );
    reply.answer(Ok(
        json!({"sessionId": "alpha", "action": "start", "outcome": "started"}),
    ));
    let (again, reply) = rig.question().expect("the cards are asked for again");
    assert_eq!(again["type"], "suggestions.get");
    reply.send(Ok(cards("started"))).unwrap();
    assert_eq!(
        rig.drawn(),
        Vec::<String>::new(),
        "a started task leaves the bar"
    );
    assert_eq!(
        rig.view(|v, _| v.fitted_size()),
        Some((cols, full)),
        "and the terminal has its room back"
    );
    assert_eq!(rig.resizes(&mut to_core), [(cols, full)], "sized once more");
    assert!(rig.ws(|ws, _, _| ws.screen_view("terminal-suggestions#alpha").is_none()));

    // Another view types in this agent: the cards show, but Start is disabled and sends nothing.
    let (mut other, core_other) = rig.link(false);
    core_other
        .unbounded_send(FromCore::Agent(AgentInfo {
            state: AgentState::Idle,
            input: false,
            resize: false,
            input_elsewhere: true,
            resize_on_device: false,
        }))
        .unwrap();
    while other.try_recv().is_ok() {}
    drop(core);
    let (_, reply) = {
        // A change the core announces: the window asks again.
        rig.ws(|ws, _, cx| ws.on_suggestions_changed("alpha", cx));
        rig.question().expect("a change is asked for again")
    };
    reply.send(Ok(cards("pending"))).unwrap();
    assert!(rig
        .drawn()
        .iter()
        .any(|n| n == "terminal-suggestions-start"));
    rig.click("terminal-suggestions-start");
    assert!(
        !std::iter::from_fn(|| other.try_recv().ok()).any(|m| matches!(m, ToCore::Request { .. })),
        "without the input lease nothing is sent"
    );

    // The bar is the lead's own. Another session's tab asks for that session's cards (it left none) and draws no bar.
    rig.ws(|ws, _, cx| {
        ws.sidebar().update(cx, |s, cx| {
            s.open("local".into(), "bravo".into(), Some("claude".into()), cx)
        })
    });
    assert!(rig.no_cards_for("bravo"), "bravo's own cards are asked for");
    assert_eq!(rig.drawn(), Vec::<String>::new(), "no bar on another tab");
    assert!(rig.ws(|ws, _, _| ws.screen_view("terminal-suggestions#bravo").is_none()));

    // A split of the lead and another session: one bar, in the lead's pane only.
    rig.ws(|ws, window, cx| {
        ws.run_command("tab.select", Some(&json!({"id": "alpha"})), window, cx)
    })
    .unwrap();
    rig.press(
        MouseButton::Right,
        gpui::point(px(WIDTH / 2.), px(HEIGHT / 3.)),
    );
    rig.click("pane-menu-item:split-session");
    rig.click("session-split-option:bravo");
    rig.no_cards_for("bravo");
    assert_eq!(
        rig.ws(|ws, _, _| ws.tabs().shown()),
        ["alpha", "bravo"],
        "the lead and bravo side by side"
    );
    let bars = |rig: &mut Rig| -> Vec<Bounds<Pixels>> {
        rig.draw()
            .into_iter()
            .filter(|r| r.name == "terminal-suggestions-bar")
            .map(|r| r.bounds)
            .collect()
    };
    let split = bars(&mut rig);
    assert_eq!(split.len(), 1, "one bar: {split:?}");
    assert!(
        f32::from(split[0].right()) <= WIDTH / 2. + 140.,
        "in the lead's (left) pane, not bravo's: {:?}",
        split[0]
    );
    assert!(rig.ws(|ws, _, _| ws.screen_view("terminal-suggestions#bravo").is_none()));

    // The drawer holds no terminal: opening it adds no bar.
    rig.ws(|ws, window, cx| ws.run_command("global.drawer", None, window, cx))
        .unwrap();
    rig.no_cards_for("bravo");
    assert!(
        rig.ws(|ws, _, _| ws.drawer().is_some()),
        "the drawer is open"
    );
    assert_eq!(bars(&mut rig).len(), 1, "still one bar, the lead's");
}
