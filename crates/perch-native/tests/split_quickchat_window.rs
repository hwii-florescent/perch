//! Splitting a Quickchat tab against a real perch-core: the new terminal starts in Quickchat and is
//! shown beside the tab, even when a project exists that a New session would pick instead.
//!
//! The core and the teardown are in `common` (see `workspace_session.rs`).

mod common;

use common::{Harness, Rig};
use perch_native::client::follow;
use std::time::Duration;

fn main() {
    common::run("split_quickchat_window", window);
}

fn window(rig: &mut Rig) {
    let project = rig.scratch.join("project");
    std::fs::create_dir_all(&project).unwrap();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    let chat = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection
            .create_project(&project.to_string_lossy())
            .await
            .expect("create the project");
        // No folder: a Quickchat, at home.
        let session_id = connection.create_session(None, None).await.expect("create");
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
    let follower = runtime.spawn(follow(
        move || Ok(followed.clone()),
        command_rx,
        update_tx,
        Duration::from_millis(100),
    ));
    let mut h = Harness::new(core, commands, updates);
    let quickchat_of = |h: &mut Harness, id: &str| {
        h.ws(|ws, cx| {
            ws.sidebar()
                .read(cx)
                .model()
                .hosts
                .iter()
                .flat_map(|host| &host.projects)
                .find(|p| {
                    p.sessions
                        .iter()
                        .chain(p.workspaces.iter().flat_map(|w| &w.sessions))
                        .any(|s| s.id == id)
                })
                .map(|p| p.quickchat)
        })
    };
    h.wait("the project and the Quickchat", |h| {
        h.attention(&chat).is_some()
            && h.ws(|ws, cx| {
                ws.sidebar()
                    .read(cx)
                    .model()
                    .hosts
                    .iter()
                    .flat_map(|host| &host.projects)
                    .any(|p| !p.quickchat)
            })
    });
    assert_eq!(quickchat_of(&mut h, &chat), Some(true));
    h.show_tab(&chat);
    h.wait("the Quickchat shell", |h| h.ready(&chat));

    h.wait("the split to start", |h| {
        h.window
            .update(&mut h.cx, |ws, window, cx| {
                ws.run_command("panes.splitRight", None, window, cx).is_ok()
            })
            .unwrap()
    });
    h.wait("the split", |h| h.shown().len() == 2);
    let second = h.shown()[1].clone();
    assert_eq!(h.shown()[0], chat);
    assert_eq!(
        quickchat_of(&mut h, &second),
        Some(true),
        "the new terminal is a Quickchat, beside the one it split"
    );
    h.wait("both panes", |h| h.ready(&chat) && h.ready(&second));

    h.close();
    follower.abort();
    drop(runtime);
}
