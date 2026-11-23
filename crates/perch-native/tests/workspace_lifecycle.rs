//! How the window treats a terminal whose connection or shell goes away, against a real
//! perch-core: a shell that ended before anyone attached, and a core that drops and returns while
//! the shell keeps running in the terminal daemon.
//!
//! Closing a tab ends its session only when the core confirms it, and says so when it does not.
//!
//! The core and the teardown are in `common`. Plain shells only; no agent runs.

mod common;

use common::{Harness, Rig};
use perch_native::client::{follow, Core};
use perch_native::terminal::actions::Action;
use perch_native::terminal::Status;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

fn main() {
    common::run("workspace_lifecycle", scenario);
}

/// `count` new plain shells in the core, started and let go again. The first ends at once when
/// `first_exits`, with nobody attached to see it.
fn new_shells(
    runtime: &tokio::runtime::Runtime,
    core: &Core,
    count: usize,
    first_exits: bool,
) -> Vec<String> {
    runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        let mut ids = Vec::new();
        for n in 0..count {
            let id = connection.create_session(None, None).await.expect("create");
            let terminal = connection.open_terminal(&id, 80, 24).await.expect("open");
            if first_exits && n == 0 {
                connection
                    .terminal_input(&terminal, "exit\r", false)
                    .await
                    .unwrap();
            }
            connection.release_terminal(&terminal).await.unwrap();
            ids.push(id);
        }
        ids
    })
}

fn has_tab(h: &mut Harness, id: &str) -> bool {
    h.ws(|ws, _| ws.tabs().contains(id))
}

/// The shells the daemon has, as `(pid, alive)`.
fn shells(rig: &Rig) -> Vec<(u64, bool)> {
    let text = common::daemon_tool(&rig.daemon_dir, &["ps"]).expect("the daemon lists its shells");
    let list: serde_json::Value = serde_json::from_str(&text).unwrap();
    list.as_array()
        .unwrap()
        .iter()
        .map(|s| {
            (
                s["pid"].as_u64().unwrap_or(0),
                s["alive"].as_bool().unwrap(),
            )
        })
        .collect()
}

fn scenario(rig: &mut Rig) {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    // The core the window and the follower look for, each time they need one.
    let current = Arc::new(Mutex::new(core.clone()));
    let ids = new_shells(&runtime, &core, 2, true);
    let (ended, kept) = (ids[0].clone(), ids[1].clone());
    common::wait_until("the first shell to end", || {
        shells(rig).iter().filter(|s| s.1).count() == 1
    })
    .unwrap();
    let (commands, command_rx) = futures::channel::mpsc::unbounded();
    let (update_tx, updates) = futures::channel::mpsc::unbounded();
    let for_follower = current.clone();
    let follower = runtime.spawn(follow(
        move || Ok(for_follower.lock().unwrap().clone()),
        command_rx,
        update_tx,
        Duration::from_millis(100),
    ));
    let for_window = current.clone();
    let mut h = Harness::locating(
        move || Ok(for_window.lock().unwrap().clone()),
        commands,
        updates,
    );
    h.wait("the sessions to be listed", |h| {
        h.attention(&ended).is_some() && h.attention(&kept).is_some()
    });

    a_shell_that_ended_before_attach(rig, &mut h, &ended);
    a_core_that_drops_and_returns(rig, &runtime, &current, &mut h, &kept);
    closing_waits_for_the_core(rig, &runtime, &current, &mut h);
    typing_is_shared_but_stopping_is_not(rig, &runtime, &current, &mut h);
    an_exit_ends_the_session(rig, &runtime, &current, &mut h);
    a_watched_exit_is_the_controllers(rig, &runtime, &current, &mut h);
    a_lost_connection_is_not_an_exit(rig, &runtime, &current, &mut h);
    files_and_images_reach_the_core(rig, &runtime, &current, &mut h);

    h.close();
    follower.abort();
    drop(runtime);
}

/// The core refuses to attach a shell that is gone; the view says it could not open the terminal,
/// with the core's reason. It does not call that an exit (the core does not say the shell
/// exited) and nothing starts a new shell in its place.
fn a_shell_that_ended_before_attach(rig: &Rig, h: &mut Harness, id: &str) {
    let alive_before = shells(rig).iter().filter(|s| s.1).count();
    h.show_tab(id);
    h.wait("the refusal", |h| {
        h.view(id, |v| matches!(v.status(), Status::Failed(_)))
            .unwrap_or(false)
    });
    let status = h.view(id, |v| v.status().clone()).unwrap();
    let Status::Failed(reason) = status else {
        unreachable!()
    };
    assert!(reason.contains("no longer available"), "{reason}");
    // The agent's chip says it is unavailable, with the core's reason and Retry CLI, which
    // only a click runs.
    let control = h.view(id, |v| v.agent_control()).unwrap();
    assert_eq!(control["label"], "Agent unavailable");
    assert!(
        control["error"]
            .as_str()
            .is_some_and(|e| e.contains("no longer available")),
        "{control}"
    );
    assert_eq!(control["retry"], true);
    // Nothing is retried or started over.
    h.settle();
    assert!(matches!(
        h.view(id, |v| v.status().clone()),
        Some(Status::Failed(_))
    ));
    assert_eq!(
        shells(rig).iter().filter(|s| s.1).count(),
        alive_before,
        "no shell was started in its place"
    );
    // A tab the core never attached has no connection of its own to end over: the main
    // connection asks the core to delete the session, as the web does, and the tab goes with it.
    assert!(h.press("cmd-w"));
    // The workspace's other session (listed by the core, so in the strip) is what shows next.
    h.wait("the tab to go", |h| h.ws(|ws, _| !ws.tabs().contains(id)));
    h.wait("the session to be gone", |h| h.attention(id).is_none());
}

/// The core goes away and comes back at another address. The pane keeps its screen and says it is
/// waiting, never shows an exit, tries again with growing waits, and attaches to the same shell
/// when the core is back: the screen is repainted once, typing works, a search keeps working.
fn a_core_that_drops_and_returns(
    rig: &mut Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
    id: &str,
) {
    h.show_tab(id);
    h.wait("the shell", |h| h.ready(id));
    h.type_text("echo pid-$$");
    h.wait("the pid", |h| {
        h.rows(id).iter().any(|r| r.starts_with("pid-"))
    });
    let pid_line = h
        .rows(id)
        .into_iter()
        .find(|r| r.starts_with("pid-"))
        .unwrap();
    let pid: u64 = pid_line.trim_start_matches("pid-").parse().unwrap();
    assert!(shells(rig).contains(&(pid, true)));
    h.view_cx(id, |v, cx| {
        v.open_find(cx);
        v.set_find_query("pid-", cx)
    });
    let found = |h: &mut Harness| {
        // The index is built in steps on a timer; the test takes the steps itself.
        let label = h
            .view_cx(id, |v, cx| {
                v.search_tick(cx);
                v.find_label()
            })
            .unwrap();
        label.contains(" / ") || label.contains("matches")
    };
    h.wait("the search", found);

    let old_core = rig.core_pid().unwrap();
    rig.stop_core().unwrap();
    assert!(common::pid_gone(old_core));
    // Dropped, not ended; the screen stays and the note says the window is waiting.
    let mut seen = Vec::new();
    let until = Instant::now() + Duration::from_millis(2500);
    h.wait("the drop", |h| {
        h.view(id, |v| {
            matches!(v.status(), Status::Disconnected(_) | Status::Connecting)
        })
        .unwrap_or(false)
    });
    // The core stays away for a while: several tries fail, none of them is an exit or a failure.
    while Instant::now() < until {
        h.wait("a quiet moment", |_| true);
        h.settle();
        seen.push(h.view(id, |v| v.status().clone()).unwrap());
    }
    assert!(
        seen.iter()
            .all(|s| matches!(s, Status::Disconnected(_) | Status::Connecting)),
        "{seen:?}"
    );
    assert!(h.rows(id).contains(&pid_line), "the screen is kept");
    let label = h
        .view(id, |v| v.agent_control()["label"].clone())
        .unwrap_or_default();
    assert_eq!(
        label, "Reconnecting\u{2026}",
        "the agent's chip says the window is waiting"
    );
    assert!(
        shells(rig).contains(&(pid, true)),
        "the shell keeps running"
    );

    // The core comes back, listening elsewhere.
    let (_, core) = rig.start_core(runtime);
    *current.lock().unwrap() = core;
    let mut seen = Vec::new();
    h.wait("the pane to attach again", |h| {
        seen.push(h.view(id, |v| v.status().clone()).unwrap());
        h.ready(id)
    });
    assert!(
        seen.iter()
            .all(|s| !matches!(s, Status::Exited(_) | Status::Failed(_))),
        "never an exit: {seen:?}"
    );
    // The same shell, repainted once: the old screen was replaced, not added to.
    let lines = h.rows(id).iter().filter(|r| **r == pid_line).count();
    assert_eq!(lines, 1, "{:?}", h.rows(id));
    // The find field holds the keys while it is open: close it to type at the shell.
    h.view_cx(id, |v, cx| v.close_find(cx));
    h.type_text("echo again-$$");
    let again = format!("again-{pid}");
    h.wait("the same shell", |h| h.has_row(id, &again));
    let alive: Vec<_> = shells(rig).into_iter().filter(|s| s.1).collect();
    assert_eq!(alive, [(pid, true)], "no second shell was started");
    // The search kept its query across the reattach.
    assert_eq!(h.view(id, |v| v.find_query().to_string()).unwrap(), "pid-");
    h.view_cx(id, |v, cx| v.open_find(cx));
    h.wait("the search to find the repainted line", found);
}

/// Closing a plain terminal's tab asks the core over the terminal's own connection and keeps the
/// tab until the core says the session ended. A core that does not answer leaves the tab open,
/// saying the terminal is still running; the shell is never taken for ended on a guess.
fn closing_waits_for_the_core(
    rig: &mut Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    let ids = new_shells(runtime, &core, 2, false);
    let (confirmed, silent) = (ids[0].clone(), ids[1].clone());
    let alive = |rig: &Rig| shells(rig).iter().filter(|s| s.1).count();

    // The core answers: the shell ends, the session is gone, and then the tab goes.
    h.wait("the sessions to be listed", |h| {
        h.attention(&confirmed).is_some() && h.attention(&silent).is_some()
    });
    h.show_tab(&confirmed);
    h.wait("the shell", |h| h.ready(&confirmed));
    let before = alive(rig);
    assert!(h.press("cmd-w"));
    h.wait("the tab to go", |h| !has_tab(h, &confirmed));
    h.wait("the session to be gone", |h| {
        h.attention(&confirmed).is_none()
    });
    assert_eq!(alive(rig), before - 1, "the shell ended");

    // The core does not answer: frozen, it reads nothing.
    h.show_tab(&silent);
    h.wait("the shell", |h| h.ready(&silent));
    let before = alive(rig);
    let core_pid = rig.core_pid().unwrap() as i32;
    // SAFETY: stops, then resumes, the core process this test started.
    unsafe { libc::kill(core_pid, libc::SIGSTOP) };
    assert!(h.press("cmd-w"));
    h.settle();
    assert!(has_tab(h, &silent), "the tab waits for the core");
    let note = h
        .ws(|ws, _| ws.notice().map(str::to_owned))
        .unwrap_or_default();
    assert!(note.contains("Ending"), "{note}");
    h.cx.advance_clock(Duration::from_secs(6));
    h.settle();
    assert!(has_tab(h, &silent), "the tab stays");
    assert_eq!(alive(rig), before, "nothing was stopped on a guess");
    let note = h
        .ws(|ws, _| ws.notice().map(str::to_owned))
        .unwrap_or_default();
    assert!(
        note.contains("still running") && note.contains("did not answer"),
        "{note}"
    );
    // SAFETY: as above.
    unsafe { libc::kill(core_pid, libc::SIGCONT) };
}

/// Typing `exit` in a tab that holds the keyboard ends the shell, and the core's word that it
/// exited ends the session: the session is deleted and the tab goes, while another view watches
/// the same shell. That watcher does not hold the keyboard and does not stop the deletion.
fn an_exit_ends_the_session(
    rig: &Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    let id = new_shells(runtime, &core, 1, false).remove(0);
    h.wait("the session to be listed", |h| h.attention(&id).is_some());
    h.show_tab(&id);
    h.wait("the shell", |h| h.ready(&id));
    assert!(
        h.view(&id, |v| v.can_stop()).unwrap(),
        "this tab holds the keyboard"
    );
    // A second view attaches and only watches.
    let _watcher = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        let terminal = connection.open_terminal(&id, 80, 24).await.expect("open");
        assert!(!terminal.owns_input(), "the second view only watches");
        (connection, terminal)
    });
    let alive = shells(rig).iter().filter(|s| s.1).count();
    h.type_text("exit");
    h.wait("the tab to go", |h| !has_tab(h, &id));
    h.wait("the session to be gone", |h| h.attention(&id).is_none());
    assert_eq!(
        shells(rig).iter().filter(|s| s.1).count(),
        alive - 1,
        "the shell ended"
    );
}

/// This tab only watches a shell another connection controls. Typing `exit` (shared typing) ends
/// the shell, but the tab asks nothing: only the controller may end the session. It stays, ended,
/// until the controller deletes the session, and then it goes.
fn a_watched_exit_is_the_controllers(
    rig: &Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    let (mut holder, id) = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        let id = connection.create_session(None, None).await.expect("create");
        let terminal = connection.open_terminal(&id, 80, 24).await.expect("open");
        assert!(terminal.owns_input(), "the first view holds the keyboard");
        (connection, id)
    });
    h.wait("the session to be listed", |h| h.attention(&id).is_some());
    h.show_tab(&id);
    h.wait("the shared view", |h| {
        h.view(&id, |v| v.can_type() && !v.can_stop())
            .unwrap_or(false)
    });
    let alive = shells(rig).iter().filter(|s| s.1).count();
    h.type_text("exit");
    h.wait("the shell to end", |h| {
        h.view(&id, |v| matches!(v.status(), Status::Exited(_)))
            .unwrap_or(false)
    });
    assert_eq!(
        shells(rig).iter().filter(|s| s.1).count(),
        alive - 1,
        "the shell ended"
    );
    h.settle();
    assert!(
        has_tab(h, &id),
        "the watcher leaves the ending to the controller"
    );
    assert!(h.attention(&id).is_some(), "the session is still listed");
    runtime
        .block_on(holder.delete_session(&id, false))
        .expect("the controller deletes it");
    h.wait("the tab to go", |h| !has_tab(h, &id));
    h.wait("the session to be gone", |h| h.attention(&id).is_none());
}

/// The connection to the core is lost just after `exit` was typed, before the core read it: the
/// shell is not known to have ended, so nothing is deleted and the tab stays. Once the core is
/// back the same shell is still running, and an `exit` it does read ends the session.
fn a_lost_connection_is_not_an_exit(
    rig: &mut Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    let id = new_shells(runtime, &core, 1, false).remove(0);
    h.wait("the session to be listed", |h| h.attention(&id).is_some());
    h.show_tab(&id);
    h.wait("the shell", |h| h.ready(&id));
    let alive = shells(rig).iter().filter(|s| s.1).count();
    let core_pid = rig.core_pid().unwrap() as i32;
    // SAFETY: stops the core process this test started; it is killed below, never resumed.
    unsafe { libc::kill(core_pid, libc::SIGSTOP) };
    h.type_text("exit");
    rig.stop_core().unwrap();
    h.wait("the drop", |h| {
        h.view(&id, |v| {
            matches!(v.status(), Status::Disconnected(_) | Status::Connecting)
        })
        .unwrap_or(false)
    });
    h.settle();
    assert!(has_tab(h, &id), "a lost connection is not an exit");
    assert_eq!(
        shells(rig).iter().filter(|s| s.1).count(),
        alive,
        "the shell keeps running"
    );

    let (_, core) = rig.start_core(runtime);
    *current.lock().unwrap() = core;
    h.wait("the pane to attach again", |h| h.ready(&id));
    assert!(h.attention(&id).is_some(), "the session was kept");
    h.type_text("exit");
    h.wait("the tab to go", |h| !has_tab(h, &id));
    h.wait("the session to be gone", |h| h.attention(&id).is_none());
    assert_eq!(
        shells(rig).iter().filter(|s| s.1).count(),
        alive - 1,
        "the shell ended"
    );
}

/// A file is copied to the core and an image staged by it, each answering with the path it made
/// under the core's own folders; a file for a computer the core does not know is refused with
/// the core's reason, and nothing is copied on this computer instead, nor typed.
fn files_and_images_reach_the_core(
    rig: &Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    let id = new_shells(runtime, &core, 1, false).remove(0);
    let file = rig.scratch.join("report 1.txt");
    std::fs::write(&file, "contents\n").unwrap();
    let home = rig.scratch.join("home");

    let path = runtime
        .block_on(core.upload(&id, None, &file))
        .expect("a local copy");
    assert!(
        path.starts_with(home.join(".perch/uploads").to_str().unwrap()),
        "{path}"
    );
    assert!(
        path.ends_with("report_1.txt") || path.ends_with("report 1.txt"),
        "{path}"
    );
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "contents\n");

    let png = vec![0x89, b'P', b'N', b'G', 13, 10, 26, 10];
    let staged = runtime
        .block_on(core.stage_clipboard_image("png", &png))
        .expect("a staged image");
    assert!(
        staged.starts_with(home.join(".perch/clipboard-images").to_str().unwrap()),
        "{staged}"
    );
    assert_eq!(std::fs::read(&staged).unwrap(), png);

    let empty = rig.scratch.join("empty");
    std::fs::write(&empty, "").unwrap();
    let refusal = runtime
        .block_on(core.upload(&id, None, &empty))
        .unwrap_err();
    assert!(refusal.to_string().contains("empty"), "{refusal:#}");
    let refusal = runtime
        .block_on(core.upload(&id, None, &rig.scratch))
        .unwrap_err();
    assert!(refusal.to_string().contains("not a file"), "{refusal:#}");

    // Through the view: a terminal the view takes for another computer's is refused while the
    // window's host list has no SSH host for it (as the web's `agentFileDrop.ts`), and the core
    // is never asked. With such a host listed and Option held the files go to the core, which
    // has no such host, says so, and the view types nothing.
    h.wait("the session to be listed", |h| h.attention(&id).is_some());
    h.show_tab(&id);
    h.wait("the shell", |h| h.ready(&id));
    h.view_cx(&id, |v, cx| {
        v.set_host("nowhere");
        assert!(!v.drop_files(std::slice::from_ref(&file), true, cx));
        assert!(
            v.drop_notice()
                .is_some_and(|n| n.contains("configured SSH host")),
            "{:?}",
            v.drop_notice()
        );
        v.set_scp_host(true);
        assert!(v.drop_files(std::slice::from_ref(&file), true, cx));
    });
    h.wait("the core's answer", |h| {
        h.view(&id, |v| {
            v.drop_notice().is_some_and(|n| n.contains("SSH host"))
        })
        .unwrap_or(false)
    });
    let note = h
        .view(&id, |v| v.drop_notice().map(str::to_string))
        .flatten()
        .unwrap();
    assert!(
        note.contains("report 1.txt") && note.contains("disabled, missing"),
        "{note}"
    );
    assert!(!h.has_row(&id, "report"), "nothing was typed");
    let staged_here = home.join(".perch/uploads").join(&id);
    let stray = std::fs::read_dir(&staged_here)
        .map(|d| d.count())
        .unwrap_or(0);
    assert_eq!(
        stray, 1,
        "only the local copy made above exists, not one for the refused drop"
    );
}

/// Another connection holds a shell's keyboard. The core allows shared typing, so this window
/// types in the same shell; stopping it, and ending its session by closing the tab, need the
/// keyboard and are not offered.
fn typing_is_shared_but_stopping_is_not(
    rig: &mut Rig,
    runtime: &tokio::runtime::Runtime,
    current: &Arc<Mutex<Core>>,
    h: &mut Harness,
) {
    let core = current.lock().unwrap().clone();
    // Kept open for the whole scenario: it is the view that holds the keyboard.
    let (_holder, id) = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        let id = connection.create_session(None, None).await.expect("create");
        let terminal = connection.open_terminal(&id, 80, 24).await.expect("open");
        assert!(terminal.owns_input(), "the first view holds the keyboard");
        ((connection, terminal), id)
    });
    h.wait("the session to be listed", |h| h.attention(&id).is_some());
    h.show_tab(&id);
    h.wait("the shared view", |h| {
        h.view(&id, |v| v.can_type() && !v.can_stop())
            .unwrap_or(false)
    });
    assert!(
        h.view(&id, |v| v.agent_control()["label"].is_null())
            .unwrap_or(false),
        "nothing to warn about"
    );

    h.type_text("echo shared-$((6*7))");
    h.wait("the shell to hear it", |h| h.has_row(&id, "shared-42"));

    // Stopping needs the keyboard.
    assert!(!h.view_cx(&id, |v, cx| v.perform(Action::Kill, cx)).unwrap());
    let alive = shells(rig).iter().filter(|s| s.1).count();
    // Closing only puts the tab away; the session and its shell go on.
    assert!(h.press("cmd-w"));
    h.wait("the tab to go", |h| !has_tab(h, &id));
    h.settle();
    assert!(h.attention(&id).is_some(), "the session is still listed");
    assert_eq!(shells(rig).iter().filter(|s| s.1).count(), alive);
}
