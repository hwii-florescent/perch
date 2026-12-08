//! A terminal keeps Tab: against a real perch-core and a real shell, a Tab pressed while a terminal tab has the keyboard
//! reaches the shell (it reads the key and prints its code) and no stock screen takes it or draws a focus ring.
//!
//! Everything is `common`'s: the core is a child of this test, private to a scratch directory, and stopped and checked
//! gone by PID before the test returns.

mod common;

use common::{Harness, Rig};
use gpui::Window;
use gpui_shell::probe;
use perch_native::client::follow;
use perch_native::mods;
use std::time::Duration;

fn main() {
    common::run("keyboard_nav_terminal_window", window);
}

/// Whether any stock screen draws a focus ring.
fn ring_drawn(h: &mut Harness) -> bool {
    h.cx.run_until_parked();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        probe::clear();
        window.refresh();
        let _ = window.draw(cx);
    })
    .unwrap();
    probe::records()
        .values()
        .any(|r| r.name.starts_with("~focus-ring:"))
}

fn window(rig: &mut Rig) {
    let folder = rig.scratch.join("work");
    std::fs::create_dir_all(&folder).unwrap();
    let folder = folder.to_string_lossy().into_owned();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    let shell = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection.create_project(&folder).await.expect("project");
        let session_id = connection
            .create_session(Some(&folder), None)
            .await
            .expect("create");
        let terminal = connection
            .open_terminal(&session_id, 80, 24)
            .await
            .expect("open terminal");
        connection.release_terminal(&terminal).await.unwrap();
        session_id
    });
    let (commands, command_rx) = futures::channel::mpsc::unbounded();
    let (update_tx, updates) = futures::channel::mpsc::unbounded();
    let followed = core.clone();
    let _follower = runtime.spawn(follow(
        move || Ok(followed.clone()),
        command_rx,
        update_tx,
        Duration::from_millis(100),
    ));
    let mut h = Harness::new(core, commands, updates);
    let user = rig.scratch.join("native-mods");
    let workspace = h.window.entity(&h.cx).unwrap();
    let handle = h.window.into();
    h.cx.update(|cx| mods::start_in(user, &workspace, handle, cx));
    h.wait("the session", |h| {
        h.ws(|ws, cx| {
            ws.sidebar()
                .read(cx)
                .model()
                .store
                .sessions
                .iter()
                .any(|s| s.id == shell)
        })
    });
    h.show_tab(&shell);
    h.wait("the shell", |h| h.ready(&shell));

    // The shell reads one key and prints its code: Tab is 9, and nothing took it before it got there.
    let script = rig.scratch.join("key.sh");
    std::fs::write(&script, "IFS= read -rsn1 k\nprintf 'code:%d\\n' \"'$k\"\n").unwrap();
    h.type_text(&format!("bash {}", script.display()));
    assert!(h.press("tab"), "the window took Tab");
    h.wait("the shell's answer", |h| h.has_row(&shell, "code:9"));
    assert!(!ring_drawn(&mut h), "a terminal's Tab draws no focus ring");
    assert_eq!(
        h.ws(|ws, _| ws.keyboard_holder().map(str::to_string)),
        None,
        "no screen holds the keyboard"
    );
    h.close();
}
