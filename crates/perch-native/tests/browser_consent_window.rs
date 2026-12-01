//! The host's own consent card and agent bar in a real (offscreen) window: an agent's question shows as a card in the
//! window's flow, never takes the keyboard, and the person's click or command sends their answer; a page an agent may
//! use shows the agent bar, whose Stop ends the run's grants.
//!
//! Offscreen, as the other render tests: no window is shown or focused, no core runs, and every event goes through the
//! window's own dispatch.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    point, px, size, AppContext as _, HeadlessAppContext, Modifiers, MouseButton, MouseDownEvent,
    MouseUpEvent, PlatformInput, Window, WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::browser::fake::browsers;
use perch_native::client::Command;
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

fn state() -> State {
    let project = json!({"id": "p", "hostId": "local", "name": "Work", "path": "/work",
        "favorite": false, "createdAt": 0, "updatedAt": 0});
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "browser.agent.v1", "agent.consent.v1"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project]})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [{"id": "w",
        "projectId": "p", "hostId": "local", "path": "/work", "name": "main",
        "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false}]})));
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
        for _ in 0..2 {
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
        self.draw().into_iter().find(|r| r.name == name)
    }

    fn click(&mut self, name: &str) {
        let r = self
            .record(name)
            .unwrap_or_else(|| panic!("{name} is drawn"));
        let position = point(
            r.bounds.origin.x + r.bounds.size.width / 2.,
            r.bounds.origin.y + r.bounds.size.height / 2.,
        );
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                let down = MouseDownEvent {
                    button: MouseButton::Left,
                    position,
                    modifiers: Modifiers::default(),
                    click_count: 1,
                    first_mouse: false,
                };
                let up = MouseUpEvent {
                    button: MouseButton::Left,
                    position,
                    modifiers: Modifiers::default(),
                    click_count: 1,
                };
                window.dispatch_event(PlatformInput::MouseDown(down), cx);
                window.dispatch_event(PlatformInput::MouseUp(up), cx);
            })
            .unwrap();
        self.cx.run_until_parked();
    }

    /// Let the shown card stand still long enough for its buttons to answer.
    fn settle(&mut self) {
        std::thread::sleep(std::time::Duration::from_millis(1100));
        self.draw();
    }

    /// The frames the window sent the core since last asked.
    fn sent(&mut self) -> Vec<Value> {
        let mut frames = Vec::new();
        while let Ok(command) = self.asked.try_recv() {
            if let Command::Send(frame) = command {
                frames.push(frame);
            }
        }
        frames
    }

    fn hear(&mut self, value: Value) {
        let message = message(value);
        self.ws(|ws, _, cx| ws.on_browser_command(&message, cx));
        self.draw();
    }
}

fn card(id: &str) -> Value {
    json!({"type": "agent.consent.request", "requestId": id, "sessionId": "s1", "agent": "Claude",
        "workspaceId": "w", "target": {"kind": "local_pages"}, "class": "observe",
        "title": "Let Claude use browser pages in main?", "detail": "Claude wants to read a local page.",
        "allowLabel": "Allow local pages", "expiresAt": 4_102_444_800_000u64})
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-consent-window-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, asked) = unbounded();
    let model = state().model();
    let (pages, _calls) = browsers();
    let window = cx
        .open_window(size(px(1000.), px(700.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
                    .with_browser_pages(pages)
            })
        })
        .unwrap();
    let mut rig = Rig { cx, window, asked };
    rig.draw();
    rig.sent();
    assert!(
        rig.record("consent-allow").is_none(),
        "no card while nothing waits"
    );

    // A card: drawn in the window, and the keyboard stays where it was.
    let before = rig.ws(|_, window, cx| window.focused(cx));
    rig.hear(card("c1"));
    let allow = rig.record("consent-allow").expect("the card's Allow");
    assert!(rig.record("consent-not-now").is_some());
    assert!(
        f32::from(allow.bounds.origin.y) > 350.,
        "the card sits at the foot of the window: {:?}",
        allow.bounds
    );
    assert_eq!(
        rig.ws(|_, window, cx| window.focused(cx)),
        before,
        "a card never takes the keyboard"
    );
    // A click as the card appears answers nothing: it was aimed at what stood there before.
    rig.click("consent-allow");
    assert!(
        rig.sent().is_empty(),
        "a click as the card appears is ignored"
    );
    rig.settle();
    rig.click("consent-allow");
    assert_eq!(
        rig.sent(),
        vec![json!({"type": "agent.consent.answer", "requestId": "c1", "answer": "allow"})]
    );
    assert_eq!(
        rig.ws(|_, window, cx| window.focused(cx)),
        before,
        "nor does answering it"
    );
    rig.hear(json!({"type": "agent.consent.closed", "requestId": "c1", "outcome": "allowed"}));
    assert!(rig.record("consent-allow").is_none(), "a closed card goes");

    // No key answers a card (DECISIONS 2026-12-01): not the person's, nor what a mod's screen or notification reaches
    // (`run_command`). Its own Not now does.
    rig.hear(card("c2"));
    for name in ["agent.consent.allow", "agent.consent.notNow"] {
        assert!(rig
            .ws(|ws, window, cx| ws.run_key(name, None, window, cx))
            .is_err());
        assert!(rig
            .ws(|ws, window, cx| ws.run_command(name, None, window, cx))
            .is_err());
    }
    assert!(rig.sent().is_empty(), "no key answers a card");
    rig.settle();
    rig.click("consent-not-now");
    assert_eq!(
        rig.sent(),
        vec![json!({"type": "agent.consent.answer", "requestId": "c2", "answer": "not_now"})]
    );
    rig.hear(json!({"type": "agent.consent.closed", "requestId": "c2", "outcome": "not_now"}));

    // A page this run may use shows the agent bar; Stop ends the run's grants.
    rig.ws(|ws, window, cx| {
        ws.run_command(
            "browser.open",
            Some(&json!({"workspaceId": "w", "url": "http://localhost:3000/"})),
            window,
            cx,
        )
    })
    .unwrap();
    rig.draw();
    assert!(
        rig.record("agent-bar-stop").is_none(),
        "no bar before any grant"
    );
    rig.hear(
        json!({"type": "agent.consent.grants", "grants": [{"sessionId": "s1", "agent": "claude",
        "workspaceId": "w", "target": {"kind": "local_pages"}, "since": 1}]}),
    );
    rig.sent();
    rig.click("agent-bar-stop");
    assert_eq!(
        rig.sent(),
        vec![json!({"type": "agent.consent.revoke", "sessionId": "s1"})]
    );
    rig.hear(json!({"type": "agent.consent.grants", "grants": []}));
    assert!(
        rig.record("agent-bar-stop").is_none(),
        "after Stop there is nothing to stop"
    );
    let _ = std::fs::remove_dir_all(&scratch);
    println!("browser_consent_window: ok");
}
