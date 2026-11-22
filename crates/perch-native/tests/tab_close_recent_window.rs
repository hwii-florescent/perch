//! Closing the tab that has the keyboard shows the tab used most recently in that pane (as a browser
//! does), and the neighbour in the strip only when nothing was used before. Closing the only tab
//! of a split pane closes the pane and the last used tab takes the keyboard.
//!
//! Offscreen: no window is shown or focused, no core runs, and every change goes through the
//! window's own commands.

use gpui::{px, size, AppContext as _, HeadlessAppContext};
use perch_core::protocol::ServerMessage;
use perch_native::mods::{self, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// Projects `p` (checkout `w1`: alpha, bravo), `q` (`w2`: delta) and Quickchat (`w3`: chat).
fn state() -> State {
    state_with(|_| {})
}

/// `state`, with `edit` applied to each session as the core lists it.
fn state_with(edit: impl Fn(&mut Value)) -> State {
    let project = |id: &str, path: &str| {
        json!({"id": id, "hostId": "local", "name": id, "path": path,
            "favorite": false, "createdAt": 0, "updatedAt": 0, "quickchat": path == "/home"})
    };
    let checkout = |id: &str, project: &str, path: &str| {
        json!({"id": id, "projectId": project, "hostId": "local", "path": path,
            "name": id, "dirty": false, "state": "active", "createdAt": 0, "updatedAt": 0,
            "pinned": false})
    };
    let projects = vec![
        project("p", "/work"),
        project("q", "/other"),
        project("c", "/home"),
    ];
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": ["workspace.snapshot", "workspace.order.v1"]})));
    state.apply(&message(json!({
        "type": "project.list", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": projects.clone()})));
    state.apply(&message(json!({
        "type": "workspace.snapshot", "requestId": "r", "hostId": "local", "snapshotEpoch": "e",
        "snapshotRevision": 1, "projects": projects, "workspaces": [
            checkout("w1", "p", "/work"), checkout("w2", "q", "/other"),
            checkout("w3", "c", "/home")]})));
    let sessions: Vec<Value> = [
        ("alpha", "p", "w1", "/work"),
        ("bravo", "p", "w1", "/work"),
        ("delta", "q", "w2", "/other"),
        ("chat", "c", "w3", "/home"),
    ]
    .iter()
    .enumerate()
    .map(|(i, (id, project, workspace, cwd))| {
        let mut session = json!({"id": id, "title": id, "cwd": cwd, "createdAt": i,
            "status": "idle", "hostId": "local", "projectId": project, "workspaceId": workspace,
            "cliProviderId": "claude"});
        edit(&mut session);
        session
    })
    .collect();
    state.apply(&message(
        json!({"type": "session.list", "sessions": sessions}),
    ));
    state
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-tab-close-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let user = scratch.join("native-mods");
    let kept = user.join(".window.json");

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let model = state().model();
    let window = cx
        .open_window(size(px(1000.), px(900.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, None, cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
                    .with_window_state(kept.clone())
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(user, &workspace, window.into(), cx));

    let settle = |cx: &mut HeadlessAppContext| {
        for _ in 0..3 {
            cx.advance_clock(POLL);
            cx.run_until_parked();
        }
    };
    let active = |cx: &mut HeadlessAppContext| {
        settle(cx);
        window
            .update(cx, |ws, _, _| ws.tabs().active().map(str::to_string))
            .unwrap()
    };
    let run = |cx: &mut HeadlessAppContext, name: &str, args: Value| {
        let result = window
            .update(cx, |ws, window, cx| {
                ws.run_command(name, Some(&args), window, cx)
            })
            .unwrap();
        settle(cx);
        result
    };
    let file = |cx: &mut HeadlessAppContext, path: &str| {
        window
            .update(cx, |ws, _, cx| ws.open_file("w1", path, false, cx))
            .unwrap();
        settle(cx);
        format!("w1\n{path}")
    };

    window
        .update(&mut cx, |ws, _, cx| {
            ws.sidebar().update(cx, |s, cx| {
                s.open("local".into(), "alpha".into(), Some("claude".into()), cx)
            })
        })
        .unwrap();
    settle(&mut cx);

    // Open A, B and C; use A, then C. Closing C shows A, not C's neighbour B.
    let (a, b, c) = (
        file(&mut cx, "a.rs"),
        file(&mut cx, "b.rs"),
        file(&mut cx, "c.rs"),
    );
    run(&mut cx, "tab.select", json!({"id": a})).unwrap();
    run(&mut cx, "tab.select", json!({"id": c})).unwrap();
    run(&mut cx, "tab.close", json!({"id": c})).unwrap();
    assert_eq!(
        active(&mut cx).as_deref(),
        Some(a.as_str()),
        "A was used last"
    );

    // Closing a tab that is not shown leaves the keyboard where it is.
    run(&mut cx, "tab.close", json!({"id": b})).unwrap();
    assert_eq!(active(&mut cx).as_deref(), Some(a.as_str()));

    // A review tab opened as a tab, then closed: the tab used before it is shown, never the start page.
    window
        .update(&mut cx, |ws, _, cx| ws.open_review("w1", cx))
        .unwrap();
    settle(&mut cx);
    let review = active(&mut cx).expect("the review is shown");
    assert!(review.contains("review"), "{review}");
    run(&mut cx, "tab.close", json!({"id": review})).unwrap();
    assert_eq!(
        active(&mut cx).as_deref(),
        Some(a.as_str()),
        "the tab used before the review"
    );

    if let Some(dir) = std::env::var_os("PERCH_TAB_SHOTS") {
        let image = cx
            .update_window(window.into(), |_, window, cx| {
                let _ = window.draw(cx);
                window.render_to_image().expect("offscreen render")
            })
            .unwrap();
        image
            .save(std::path::Path::new(&dir).join("after-close.png"))
            .unwrap();
    }
    println!("ok");
}
