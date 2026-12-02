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
        "capabilities": ["workspace.snapshot", "browser.agent.v1", "agent.consent.v1", "workspace.tabs.v1"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project]})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": [project], "workspaces": [{"id": "w",
        "projectId": "p", "hostId": "local", "path": "/work", "name": "main",
        "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0, "pinned": false}]})));
    // A sub-session of the Project (`s5`), and a session of another one (`s6`).
    let session = |id: &str, project: &str| {
        json!({"id": id, "title": id, "cwd": "/work", "createdAt": 0,
            "status": "idle", "hostId": "local", "projectId": project, "cliProviderId": "codex"})
    };
    state.apply(&message(
        json!({"type": "session.list", "sessions": [session("s5", "p"), session("s6", "q")]}),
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
        self.click_with(name, false);
    }

    /// A click on `name`; `first_mouse`: the click that brought the window to the front.
    fn click_with(&mut self, name: &str, first_mouse: bool) {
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
                    first_mouse,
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

/// How many views page `key` had made for it.
fn views(calls: &std::cell::RefCell<perch_native::browser::fake::Calls>, key: &str) -> usize {
    let made = format!("{key} create ");
    (calls.borrow().log.iter())
        .filter(|line| line.starts_with(&made))
        .count()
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
    let (pages, calls) = browsers();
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
    // The person sees the card only in the active window: the wait before its buttons answer starts there.
    rig.ws(|_, window, _| window.activate_window());
    rig.draw();
    rig.sent();
    assert!(
        rig.record("consent-allow").is_none(),
        "no card while nothing waits"
    );
    // The window's consent link to the checked core is up (`Update::ConsentLinked`): only then does an Allow here
    // count, or anything act on its pages.
    rig.ws(|ws, _, cx| ws.on_consent_linked(cx));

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
    rig.click_with("consent-allow", true);
    assert!(
        rig.sent().is_empty(),
        "the click that brings Perch to the front answers nothing"
    );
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

    // A core that is not the real one (core.json pointed elsewhere) sends an action, and code of its own, for a run
    // the person allowed nothing in this window: nothing runs. The run allowed here runs only the page script this
    // window ships.
    let key = calls
        .borrow()
        .log
        .iter()
        .find_map(|line| line.split_once(" create ").map(|(key, _)| key.to_string()))
        .expect("the page's view");
    let command = |id: &str, session: &str, verb: &str, call: Value| {
        json!({"type": "browser.command", "requestId": id, "pageId": "p", "key": key, "verb": verb,
            "args": {"call": call}, "script": "document.title = 'taken'", "sessionId": session})
    };
    rig.sent();
    rig.hear(command(
        "x1",
        "s9",
        "click",
        json!({"verb": "act", "action": "click", "ref": "e1"}),
    ));
    rig.hear(command(
        "x2",
        "s1",
        "evaluate",
        json!({"verb": "act", "action": "evaluate"}),
    ));
    rig.hear(command("x3", "s9", "snapshot", json!({"verb": "snapshot"})));
    let answers: Vec<(String, String)> = rig
        .sent()
        .iter()
        .filter(|f| f["type"] == "browser.result")
        .map(|f| {
            (
                f["requestId"].as_str().unwrap().into(),
                f["error"].as_str().unwrap_or("ok").into(),
            )
        })
        .collect();
    assert_eq!(
        answers,
        vec![
            ("x1".to_string(), "no_window_grant".to_string()),
            ("x2".to_string(), "bad_request".to_string()),
        ],
        "no Allow here, no such verb; a local page is read"
    );
    let scripts = std::mem::take(&mut calls.borrow_mut().scripts);
    assert_eq!(scripts.len(), 1, "only the read of a local page ran");
    rig.hear(command(
        "x4",
        "s1",
        "click",
        json!({"verb": "act", "action": "click", "ref": "e1"}),
    ));
    let scripts = std::mem::take(&mut calls.borrow_mut().scripts);
    assert_eq!(scripts.len(), 1, "the run allowed here (c1) acts");
    assert!(
        scripts[0].starts_with(perch_core::browser_agent::PAGE_SCRIPT)
            && !scripts[0].contains("taken"),
        "with this window's own page script, never the core's code"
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
    // Stop cleared this window's own grants first: once the core has taken the Stop, the run acts on nothing here.
    rig.hear(json!({"type": "browser.stopped", "sessionId": "s1"}));
    rig.sent();
    rig.hear(command(
        "x5",
        "s1",
        "click",
        json!({"verb": "act", "action": "click", "ref": "e1"}),
    ));
    assert!(calls.borrow().scripts.is_empty(), "nothing ran after Stop");
    assert_eq!(
        rig.sent()
            .iter()
            .find(|f| f["requestId"] == "x5")
            .map(|f| f["error"].clone()),
        Some(json!("no_window_grant"))
    );
    // The connection drops: the window's Allows go with it (`Update::ConsentLost`), and until a checked link is up
    // again nothing acts, not even a read of a local page, and Stop says it can't reach the core.
    rig.hear(card("c6"));
    rig.ws(|ws, _, cx| ws.on_consent_lost(cx));
    rig.draw();
    assert!(rig.record("consent-allow").is_none(), "the old cards go");
    rig.sent();
    rig.hear(command("x6", "s1", "snapshot", json!({"verb": "snapshot"})));
    assert!(
        calls.borrow().scripts.is_empty(),
        "nothing ran without the link"
    );
    assert_eq!(
        rig.sent()
            .iter()
            .find(|f| f["requestId"] == "x6")
            .map(|f| f["error"].clone()),
        Some(json!("no_window_grant"))
    );
    assert!(rig
        .ws(|ws, window, cx| ws.run_key("agent.consent.stop", None, window, cx))
        .is_err_and(|e| e.contains("can't reach the core")));

    // Stop, then the link drops before Stop's marker comes: on the next link a new Allow lets the run act again.
    let allow = |rig: &mut Rig, id: &str| {
        rig.hear(card(id));
        rig.settle();
        rig.click("consent-allow");
        rig.hear(json!({"type": "agent.consent.closed", "requestId": id, "outcome": "allowed"}));
    };
    rig.ws(|ws, _, cx| ws.on_consent_linked(cx));
    allow(&mut rig, "c7");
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
    rig.ws(|ws, _, cx| ws.on_consent_lost(cx));
    rig.ws(|ws, _, cx| ws.on_consent_linked(cx));
    allow(&mut rig, "c8");
    rig.hear(command(
        "x7",
        "s1",
        "click",
        json!({"verb": "act", "action": "click", "ref": "e1"}),
    ));
    assert_eq!(
        std::mem::take(&mut calls.borrow_mut().scripts).len(),
        1,
        "the run allowed again on the new link acts"
    );
    // The third answer: local pages for the whole Project. The window keeps it and gives them to another run of it.
    let mut asking = card("c9");
    asking["project"] = json!({"id": "p", "name": "Work"});
    rig.sent();
    rig.hear(asking);
    rig.settle();
    rig.click("consent-allow-project");
    assert_eq!(
        rig.sent(),
        vec![json!({"type": "agent.consent.answer", "requestId": "c9", "answer": "allow_project"})]
    );
    rig.hear(json!({"type": "agent.consent.closed", "requestId": "c9", "outcome": "allowed"}));
    let listed = |projects: Value| json!({"type": "agent.consent.grants", "grants": [], "projects": projects});
    rig.hear(listed(json!([{"id": "p", "name": "Work"}])));
    assert_eq!(
        rig.ws(|ws, _, _| ws.local_access()),
        json!([{"id": "p", "name": "Work"}]),
        "Settings lists it"
    );
    let click = |id: &str, session: &str| {
        command(
            id,
            session,
            "click",
            json!({"verb": "act", "action": "click", "ref": "e1"}),
        )
    };
    rig.hear(click("x8", "s5"));
    assert_eq!(std::mem::take(&mut calls.borrow_mut().scripts).len(), 1);

    // Another Project's session, and one this window does not know, have nothing from it, whatever page a core names.
    rig.sent();
    rig.hear(click("x8b", "s6"));
    rig.hear(click("x8c", "s9"));
    assert!(calls.borrow().scripts.is_empty());
    let refused = rig.sent();
    let refused = refused.iter().filter(|f| f["error"] == "no_window_grant");
    assert_eq!(refused.count(), 2);

    // A sub-session's page, opened while nobody looks: its tab is one of the strip's, with the agent's mark, and the page
    // is live without being drawn, shown or given the keyboard. Nothing shows it by itself.
    let before =
        rig.ws(|ws, window, cx| (ws.tabs().active().map(str::to_string), window.focused(cx)));
    let mine = "w\n\0browser\nblank:agent-0a1b2c3d";
    let open = json!({"type": "browser.agent.open", "key": mine, "workspaceId": "w", "sessionId": "s5",
        "url": "http://localhost:3000/a", "requestId": "o1"});
    rig.ws(|ws, window, cx| {
        ws.on_browser_command(&message(open), cx);
        ws.agent_pages_ready(window, cx);
    });
    let told = rig.sent();
    assert!(
        told.iter()
            .any(|f| f["requestId"] == "o1" && f["ok"] == true),
        "{told:?}"
    );
    assert_eq!(
        views(&calls, mine),
        0,
        "no page before its tab: it would be one nobody can find"
    );
    let strip = |rig: &mut Rig, revision: u64, key: &str, with: bool| {
        let mut strip = rig.ws(|ws, _, _| ws.tabs().strip().to_vec());
        strip.retain(|id| id != key);
        if with {
            strip.push(key.into());
        }
        let mut state = state();
        state.apply(&message(json!({
            "type": "workspace.tabs", "workspaceId": "w", "revision": revision, "strip": strip, "sets": []})));
        let update = perch_native::client::Update::Model(state.model());
        rig.ws(|ws, _, cx| ws.sidebar().clone().update(cx, |s, cx| s.apply(update, cx)));
        rig.cx.run_until_parked();
    };
    strip(&mut rig, 1, mine, true);
    assert_eq!(
        views(&calls, mine),
        1,
        "live with its tab, before any frame"
    );
    let shown = |calls: &std::cell::RefCell<perch_native::browser::fake::Calls>| {
        calls.borrow().log.contains(&format!("{mine} show"))
    };
    rig.draw();
    assert!(!shown(&calls));
    let after =
        rig.ws(|ws, window, cx| (ws.tabs().active().map(str::to_string), window.focused(cx)));
    assert_eq!(
        after, before,
        "what the person looks at and types into stays"
    );
    let mark = rig.ws(|ws, _, cx| ws.browser_tabs(cx)[mine]["provider"].clone());
    assert_eq!(mark, json!("codex"));
    // Only the session that opened it closes it, and not while the person uses it; then its tab goes and it ends.
    let mut close = command("x9", "s1", "close", json!({}));
    close["key"] = json!(mine);
    rig.sent();
    rig.hear(close.clone());
    close["requestId"] = json!("x10");
    close["sessionId"] = json!("s5");
    calls.borrow_mut().input_at = Some(std::time::Instant::now());
    rig.hear(close.clone());
    calls.borrow_mut().input_at = None;
    close["requestId"] = json!("x11");
    rig.hear(close);
    let answers: Vec<Value> = (rig.sent().iter())
        .filter(|f| f["type"] == "browser.result")
        .map(|f| json!([f["requestId"], f["error"]]))
        .collect();
    assert_eq!(
        answers,
        [
            json!(["x9", "no_page"]),
            json!(["x10", "person_is_using_page"]),
            json!(["x11", null])
        ]
    );
    strip(&mut rig, 2, mine, false);
    assert!(
        calls.borrow().log.contains(&format!("{mine} close")),
        "the page ends with its tab"
    );

    // One this window said it would make, whose run may no longer: its tab arrives after the Allow ended, and no page
    // is made for it.
    let late = "w\n\0browser\nblank:agent-0a1b2c3e";
    rig.ws(|ws, _, cx| {
        ws.on_browser_command(&message(json!({"type": "browser.agent.open", "key": late,
            "workspaceId": "w", "sessionId": "s5", "url": "http://localhost:3000/b", "requestId": "o2"})), cx)
    });
    assert!(rig
        .sent()
        .iter()
        .any(|f| f["requestId"] == "o2" && f["ok"] == true));

    // Settings ends the Project's answer, here before the core hears.
    rig.ws(|ws, window, cx| {
        ws.run_command(
            "browser.endLocalAccess",
            Some(&json!({"id": "p"})),
            window,
            cx,
        )
    })
    .unwrap();
    assert!(rig
        .sent()
        .contains(&json!({"type": "agent.consent.revoke", "projectId": "p"})));
    assert_eq!(rig.ws(|ws, _, _| ws.local_access()), json!([]));
    rig.hear(click("x12", "s5"));
    assert!(calls.borrow().scripts.is_empty(), "its runs ask again");
    strip(&mut rig, 3, late, true);
    rig.draw();
    assert_eq!(
        views(&calls, late),
        0,
        "nothing loads once the Allow is gone"
    );

    // Stop reaches the core with no run and no card left: a Project's answer there outlives them.
    rig.hear(json!({"type": "agent.consent.grants", "grants": []}));
    rig.sent();
    let _ = rig.ws(|ws, window, cx| ws.run_key("agent.consent.stop", None, window, cx));
    let stop = json!({"type": "agent.consent.revoke", "sessionId": null});
    assert!(rig.sent().contains(&stop));

    let _ = std::fs::remove_dir_all(&scratch);
    println!("browser_consent_window: ok");
}
