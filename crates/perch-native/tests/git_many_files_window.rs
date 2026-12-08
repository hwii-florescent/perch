//! The Git screen on a big working tree: 300 changed files, against a real perch-core and a scratch Git repository.
//! The review loads, takes a status refresh and a new diff, and no script render runs past its 50 ms budget (the
//! screen once received the whole diff on every change of the review and compared it deeply: a refresh ran 105 ms
//! and was cut off).
//!
//! Prints the slowest script render of each step. A release measurement holds the budget with room to spare; a
//! debug build only checks that the screen shows no error.

mod common;

use common::{Harness, Rig};
use gpui::Window;
use gpui_shell::probe::{self, ProbeRecord};
use perch_native::client::follow;
use perch_native::mods::WindowMods;
use std::path::Path;
use std::time::Duration;

const FILES: usize = 300;
/// Every line of every file changes: about 60,000 diff lines, near the core's patch limit, as a working tree with
/// many new files has.
const LINES: usize = 100;

fn git(repo: &Path, args: &[&str]) {
    let status = perch_core::source_control::git_command()
        .current_dir(repo)
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .status()
        .expect("git runs");
    assert!(status.success(), "git {args:?}");
}

fn records(h: &mut Harness) -> Vec<ProbeRecord> {
    h.cx.run_until_parked();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        probe::clear();
        window.refresh();
        let _ = window.draw(cx);
    })
    .unwrap();
    probe::records().into_values().collect()
}

fn metrics(h: &mut Harness) -> gpui_shell::RuntimeMetrics {
    h.cx.update(|cx| cx.global::<WindowMods>().host.metrics())
}

/// What the collection between frames has cost so far: runs, collections among them, and the wall time of the
/// runs that did not collect (the heap check, outside `script_time`).
fn heap_check(h: &mut Harness) -> (u64, u64, Duration) {
    h.cx.update(|cx| cx.global::<WindowMods>().host.collect_cost())
}

fn error(h: &mut Harness) -> Option<String> {
    h.ws(|ws, cx| ws.screen_error("review", cx))
}

fn click_at(h: &mut Harness, (x, y): (f32, f32)) {
    use gpui::{point, px, Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput};
    let position = point(px(x), px(y));
    for input in [
        PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position,
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }),
        PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position,
            modifiers: Modifiers::default(),
            click_count: 1,
        }),
    ] {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx);
        })
        .unwrap();
        h.settle();
    }
}

fn report(what: &str, m: &gpui_shell::RuntimeMetrics) {
    println!(
        "{FILES} files, {what}: {} script renders taking {} (host calls {}), all script {}",
        m.script_renders(),
        ms(m.script_render_time()),
        ms(m.native_time()),
        ms(m.script_time()),
    );
}

fn ms(d: Duration) -> String {
    format!("{:.1} ms", d.as_secs_f64() * 1000.)
}

fn main() {
    // Twice: with the parity names the other tests read (the default of a test build), and without them, as a release build
    // runs a screen (a screen decides at mount whether it names its elements, and naming costs a pass over the tree).
    common::run("git_many_files_window", |rig| scenario(rig, true));
    common::run("git_many_files_window without names", |rig| {
        scenario(rig, false)
    });
}

fn scenario(rig: &mut Rig, named: bool) {
    let repo = rig.scratch.join("repo");
    std::fs::create_dir_all(&repo).unwrap();
    git(&repo, &["init", "-q", "-b", "main"]);
    let body = |file: usize, tag: &str| {
        (1..=LINES)
            .map(|i| format!("const line_{i} = \"{file} {tag}\";\n"))
            .collect::<String>()
    };
    for f in 0..FILES {
        let dir = repo.join(format!("src/area_{:02}", f / 20));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(format!("module_{f:03}.ts")), body(f, "old")).unwrap();
    }
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-q", "-m", "first"]);
    for f in 0..FILES {
        let dir = repo.join(format!("src/area_{:02}", f / 20));
        std::fs::write(dir.join(format!("module_{f:03}.ts")), body(f, "new")).unwrap();
    }
    let folder = repo.to_string_lossy().into_owned();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection.create_project(&folder).await.expect("project");
        connection
            .create_session(Some(&folder), None)
            .await
            .expect("session");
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
    let mut h = Harness::new(core.clone(), commands, updates);
    let workspace = h.window.entity(&h.cx).unwrap();
    let window = h.window;
    let mods_dir = rig.scratch.join("native-mods");
    h.cx.update(|cx| perch_native::mods::start_in(mods_dir, &workspace, window.into(), cx));

    let mut id = String::new();
    h.wait("the workspace, with Git offered", |h| {
        let found = h.ws(|ws, cx| {
            let model = ws.sidebar().read(cx).model();
            let w = model.store.workspaces.iter().find(|w| w.path == folder)?;
            perch_native::git::can_take(model.connected, &model.store, &w.id).then(|| w.id.clone())
        });
        found.map(|found| id = found).is_some()
    });

    probe::set_named(named);
    let (mut load_slowest, mut update_slowest) = (Duration::ZERO, Duration::ZERO);
    let before = metrics(&mut h);
    h.window
        .update(&mut h.cx, |ws, window, cx| {
            ws.run_command(
                "workspace.git",
                Some(&serde_json::json!({ "id": id })),
                window,
                cx,
            )
        })
        .unwrap()
        .expect("workspace.git runs");
    if named {
        h.wait("the Git screen's diff, or its error", |h| {
            error(h).is_some()
                || records(h)
                    .iter()
                    .any(|r| r.name == "git-diff-line" || r.name.ends_with(":git-diff-line"))
        });
        h.settle();
        let load = metrics(&mut h).since(&before);
        load_slowest = load.slowest_script_render();
        println!(
            "{FILES} files, load: {} script renders, slowest {}, total {}; error {:?}",
            load.script_renders(),
            ms(load.slowest_script_render()),
            ms(load.script_render_time()),
            error(&mut h)
        );
        assert_eq!(error(&mut h), None, "the review loads within its budgets");

        // The Refresh button: the status read again (the diff is unchanged).
        let before = metrics(&mut h);
        let refresh = records(&mut h)
            .into_iter()
            .find(|r| r.name == "git-refresh" || r.name.ends_with(":git-refresh"))
            .expect("the refresh button")
            .bounds
            .center();
        let refresh = (f32::from(refresh.x), f32::from(refresh.y));
        let mid = metrics(&mut h);
        click_at(&mut h, refresh);
        for _ in 0..6 {
            h.settle();
        }
        report("status refresh", &metrics(&mut h).since(&mid));
        let diff_revision = |h: &mut Harness, id: &str| {
            h.cx.update(|cx| {
                perch_native::git::host(cx)
                    .unwrap()
                    .review(id)
                    .diff_revision
            })
        };
        let same = diff_revision(&mut h, &id);
        let mid = metrics(&mut h);
        // A deleted file, and the diff read again (as a change of the screen's options does).
        std::fs::remove_file(repo.join("src/area_00/module_000.ts")).unwrap();
        h.cx.update(|cx| {
            let git = perch_native::git::host(cx).unwrap();
            let target = git.review(&id).diff.expect("a diff").target.clone();
            git.run(
                &id,
                |store, ready, out| store.load_diff(&id, target, None, false, false, 3, ready, out),
                cx,
            );
        });
        h.wait("the new diff", |h| {
            let review =
                h.cx.update(|cx| perch_native::git::host(cx).unwrap().review(&id));
            format!("{:?}", review.diff_state) != "Loading"
        });
        h.settle();
        report("new diff", &metrics(&mut h).since(&mid));
        let review =
            h.cx.update(|cx| perch_native::git::host(cx).unwrap().review(&id));
        println!(
            "diff {:?} {:?}: {} files, target {:?}",
            review.diff_state,
            review.diff_error,
            review.diff.as_ref().map_or(0, |d| d.files.len()),
            review.diff.as_ref().map(|d| d.target.clone())
        );
        assert!(
            diff_revision(&mut h, &id) > same,
            "the deleted file made a new diff"
        );
        let rows = records(&mut h)
            .iter()
            .filter(|r| r.name.starts_with("git-change:") || r.name.contains(":git-change-"))
            .count();
        println!("{FILES} files: {rows} rows of the rail drawn");
        let update = metrics(&mut h).since(&before);
        update_slowest = update.slowest_script_render();
        println!(
            "{FILES} files, updates: {} script renders, slowest {} (mean {}); error {:?}",
            update.script_renders(),
            ms(update.slowest_script_render()),
            ms(update.mean_script_render()),
            error(&mut h)
        );
        assert_eq!(error(&mut h), None, "refreshes stay within the budgets");
    } else {
        // Nothing is named to look for: the diff is in the store, and a few frames have drawn it.
        h.wait("the diff", |h| {
            let review =
                h.cx.update(|cx| perch_native::git::host(cx).unwrap().review(&id));
            format!("{:?}", review.diff_state) == "Ready"
        });
        for _ in 0..20 {
            h.settle();
        }
    }
    // Tab through the review's stops (a rail of 300 files, each a stop): the script each press costs.
    // F6 walks the window's parts until the review has the keyboard.
    let holder = |h: &mut Harness| h.ws(|ws, _| ws.keyboard_holder().map(str::to_string));
    for _ in 0..10 {
        if holder(&mut h).is_some_and(|key| key.starts_with("review")) {
            break;
        }
        assert!(h.press("f6"));
        h.settle();
    }
    assert!(
        holder(&mut h).is_some_and(|key| key.starts_with("review")),
        "the review took the keyboard: {:?}",
        holder(&mut h)
    );
    // The script each press costs, and the keyboard staying on the review.
    let review = holder(&mut h).unwrap();
    let mut presses = vec![];
    let mut checks = vec![];
    let mut collections = 0;
    for spec in ["tab", "shift-tab"] {
        for _ in 0..30 {
            let before = metrics(&mut h);
            let checked = heap_check(&mut h);
            assert!(h.press(spec), "the window took {spec}");
            h.settle();
            presses.push(metrics(&mut h).since(&before).script_time());
            let after = heap_check(&mut h);
            // A run that collected is not a check: only the runs that did not are timed.
            if after.0 - checked.0 > after.1 - checked.1 {
                checks.push(after.2 - checked.2);
            }
            collections += after.1 - checked.1;
            assert_eq!(
                holder(&mut h).as_deref(),
                Some(review.as_str()),
                "{spec} left the review"
            );
        }
    }
    presses.sort();
    println!(
        "{FILES} files, {} Tab presses, names {}: median {}, worst {}",
        presses.len(),
        if named { "on" } else { "off" },
        ms(presses[presses.len() / 2]),
        ms(*presses.last().unwrap())
    );
    checks.sort();
    println!(
        "{FILES} files, names {}: the heap check ran after {} of {} presses (and collected {collections} times): median {}, worst {}",
        if named { "on" } else { "off" },
        checks.len(),
        presses.len(),
        ms(checks.get(checks.len() / 2).copied().unwrap_or_default()),
        ms(checks.last().copied().unwrap_or_default())
    );
    // The check reads the allocator's byte count: a walk of the heap, as it once was, took 5 to 30 ms each time here.
    if !cfg!(debug_assertions) {
        assert!(
            checks.len() >= presses.len() / 2,
            "the heap check ran after most presses"
        );
        let median = checks[checks.len() / 2];
        assert!(
            median < Duration::from_millis(1),
            "the heap check after a press took a median of {}",
            ms(median)
        );
    }
    // With the focus report (a named screen has it): every press moves the focus and runs one describe (a press that did
    // nothing costs nothing).
    if named {
        let report = |h: &mut Harness| {
            h.settle();
            h.cx.update(|cx| {
                perch_native::mods::screens::mods(cx)
                    .expect("mods are running")
                    .1
                    .focus_report(&review)
                    .expect("a focus report")
            })
        };
        h.press("tab");
        for spec in ["tab", "shift-tab"] {
            for _ in 0..10 {
                let before = report(&mut h);
                assert!(h.press(spec));
                let after = report(&mut h);
                assert_ne!(before["active"], after["active"], "{spec} moves the focus");
                assert_eq!(
                    after["describes"].as_u64().unwrap() - before["describes"].as_u64().unwrap(),
                    1,
                    "{spec} runs one describe"
                );
            }
        }
    }
    // A press onto a row of the rail costs about 20 ms in release (28 ms worst; 26 ms in debug) with parity names off, and
    // a named screen adds its naming pass, about 38 ms; a press onto a header button 11 ms. The sidebar's 16 ms target is
    // missed (printed, worst press), so what is asserted is a ceiling that catches a regression.
    let worst = *presses.last().unwrap();
    println!(
        "target a Tab press under 16 ms: {}",
        if worst <= Duration::from_millis(16) {
            "met"
        } else {
            "missed"
        }
    );
    if !cfg!(debug_assertions) {
        assert!(
            worst < Duration::from_millis(100),
            "a Tab press in the review took {} of script (ceiling 100 ms)",
            ms(worst)
        );
    }
    assert_eq!(
        error(&mut h),
        None,
        "the review draws without a script error"
    );
    if !cfg!(debug_assertions) {
        assert!(
            load_slowest < Duration::from_millis(50) && update_slowest < Duration::from_millis(50),
            "every render of the review stays under its 50 ms budget"
        );
    }
    h.close();
}
