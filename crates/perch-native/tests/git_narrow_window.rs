//! The Git screen in a narrow drawer (about 300 px), against a real perch-core and a scratch Git repository.
//! Nothing in the header or the toolbar overlaps or runs past the screen's edge: the commit hash sits beside the
//! branch (it was drawn under the session picker), and the session picker takes a row of its own.
//!
//! `PERCH_GIT_SHOTS=dir` saves the window's frame.

mod common;

use common::{Harness, Rig};
use gpui::{
    point, px, Bounds, Modifiers, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    Pixels, PlatformInput, ScrollDelta, ScrollEvent, ScrollSource, TouchPhase, Window,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_native::client::follow;
use std::path::Path;
use std::process::Command;
use std::time::Duration;

fn git(repo: &Path, args: &[&str]) {
    let status = Command::new("git")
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
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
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

fn dispatch(h: &mut Harness, input: PlatformInput) {
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        window.dispatch_event(input, cx);
    })
    .unwrap();
}

/// A press at `from`, the pointer dragged to `to` and let go there.
fn drag(h: &mut Harness, from: (f32, f32), to: (f32, f32)) {
    let at = |(x, y): (f32, f32)| point(px(x), px(y));
    dispatch(
        h,
        PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position: at(from),
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }),
    );
    for step in 1..=10 {
        let x = from.0 + (to.0 - from.0) * step as f32 / 10.;
        dispatch(
            h,
            PlatformInput::MouseMove(MouseMoveEvent {
                position: at((x, from.1)),
                pressed_button: Some(MouseButton::Left),
                modifiers: Modifiers::default(),
            }),
        );
    }
    dispatch(
        h,
        PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position: at(to),
            modifiers: Modifiers::default(),
            click_count: 1,
        }),
    );
    h.settle();
}

fn click_at(h: &mut Harness, (x, y): (f32, f32)) {
    let position = point(px(x), px(y));
    dispatch(
        h,
        PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position,
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        }),
    );
    h.settle();
    dispatch(
        h,
        PlatformInput::MouseUp(MouseUpEvent {
            button: MouseButton::Left,
            position,
            modifiers: Modifiers::default(),
            click_count: 1,
        }),
    );
    h.settle();
}

fn shot(h: &mut Harness, name: &str) {
    let Some(dir) = std::env::var_os("PERCH_GIT_SHOTS") else {
        return;
    };
    let image =
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            let _ = window.draw(cx);
            window.render_to_image().expect("offscreen render")
        })
        .unwrap();
    image
        .save(Path::new(&dir).join(format!("{name}.png")))
        .unwrap();
}

fn main() {
    common::run("git_narrow_window", scenario);
}

fn scenario(rig: &mut Rig) {
    let repo = rig.scratch.join("repo");
    std::fs::create_dir_all(&repo).unwrap();
    git(&repo, &["init", "-q", "-b", "main"]);
    let body = |tag: &str| {
        (1..=80)
            .map(|i| format!("line {i} {tag}\n"))
            .collect::<String>()
    };
    std::fs::write(repo.join("long.txt"), format!("short\n{}", body("old"))).unwrap();
    std::fs::create_dir_all(repo.join("src")).unwrap();
    for i in 0..32 {
        std::fs::write(repo.join(format!("src/module_{i:02}.ts")), "export {};\n").unwrap();
    }
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-q", "-m", "first"]);
    for i in 0..32 {
        std::fs::write(
            repo.join(format!("src/module_{i:02}.ts")),
            "export const a = 1;\n",
        )
        .unwrap();
    }
    let long = "a very long line that goes on well past the edge of a narrow drawer ".repeat(6);
    std::fs::write(
        repo.join("long.txt"),
        format!("short\n{long}\n{}", body("new")),
    )
    .unwrap();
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
        let session_id = connection
            .create_session(Some(&folder), None)
            .await
            .expect("session");
        let terminal = connection
            .open_terminal(&session_id, 80, 24)
            .await
            .expect("terminal");
        connection.release_terminal(&terminal).await.unwrap();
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
    h.wait("the Git screen", |h| {
        records(h).iter().any(|r| r.name == "review-root")
    });
    h.wait("its diff", |h| {
        records(h).iter().any(|r| r.name == "git-diff-line")
    });
    // The changed-paths rail draws a row for every one of the 33 changed paths (it stopped after 16 until it was
    // scrolled), though the drawer shows fewer at once.
    let rail = records(&mut h);
    let drawn = rail
        .iter()
        .filter(|r| r.name.starts_with("git-change:"))
        .count();
    assert_eq!(drawn, 33, "every changed path has its row in the rail");

    // The drawer's edge dragged until the screen is about 300 px wide.
    let root = records(&mut h)
        .into_iter()
        .find(|r| r.name == "review-root")
        .unwrap()
        .bounds;
    let edge = (f32::from(root.left()) - 4., f32::from(root.center().y));
    drag(
        &mut h,
        edge,
        (edge.0 + f32::from(root.size.width) - 300., edge.1),
    );
    // Narrow, and laid out for it (the review reads its width on a timer): the file picker shows with the rail away.
    h.wait("the narrow screen", |h| {
        let all = records(h);
        all.iter()
            .any(|r| r.name == "review-root" && r.bounds.size.width < px(320.))
            && all.iter().any(|r| r.name.ends_with("git-diff-file-select"))
    });
    shot(&mut h, "narrow");

    // The header's and the toolbar's controls: each inside the screen, none on another.
    let all = records(&mut h);
    let root = all.iter().find(|r| r.name == "review-root").unwrap().bounds;
    let control = |suffix: &str| {
        all.iter()
            .find(|r| r.name == suffix || r.name.ends_with(&format!(":{suffix}")))
            .unwrap_or_else(|| panic!("{suffix} is drawn"))
            .bounds
    };
    let names = [
        "git-rail-toggle",
        "git-open-tab",
        "git-refresh",
        "git-diff-target",
        "git-diff-file-select",
    ];
    for name in names {
        let b = control(name);
        assert!(
            b.left() >= root.left() && b.right() <= root.right(),
            "{name} inside the screen: {b:?} in {root:?}"
        );
    }
    for (i, a) in names.iter().enumerate() {
        for b in &names[i + 1..] {
            let (a_box, b_box) = (control(a), control(b));
            assert!(
                !a_box.intersects(&b_box),
                "{a} {a_box:?} and {b} {b_box:?} overlap"
            );
        }
    }
    // Open as tab (the side panel's header button) shows the workspace's review as a tab, and again focuses it
    // instead of opening a second one.
    assert!(
        h.active().is_none_or(|tab| !tab.contains("\0review")),
        "no review tab yet"
    );
    let open = control("git-open-tab").center();
    click_at(&mut h, (f32::from(open.x), f32::from(open.y)));
    // The command goes to the window as the mods' jobs do: on the mod host's next poll.
    h.wait("the review tab", |h| {
        h.cx.advance_clock(perch_native::mods::POLL);
        records(h);
        h.active().is_some_and(|tab| tab.contains("\0review"))
    });
    let review_tab = h.active().unwrap();
    click_at(&mut h, (f32::from(open.x), f32::from(open.y)));
    h.settle();
    assert_eq!(h.active(), Some(review_tab.clone()), "the same tab again");
    assert_eq!(
        h.shown()
            .iter()
            .filter(|tab| tab.contains("\0review"))
            .count(),
        1,
        "one review tab"
    );

    // The workspace's only session is a plain shell: it is no target for a review packet, so no picker is offered.
    assert!(
        !all.iter().any(|r| r.name.ends_with(":git-review-session")),
        "a shell is not offered as a review target"
    );

    // The diff keeps to the screen's width: its long line is reached by the diff's own sideways scroll
    // (`diff_element.rs`), not by the screen growing past the drawer.
    let diff = control("git-diff");
    assert!(
        diff.left() >= root.left() && diff.right() <= root.right(),
        "{diff:?}"
    );

    // Scrolled sideways, the gutter (change bar, line number and the room for the hover `＋`) stays where it is and
    // only the code moves: the pixels of the long line's gutter are the same, those of its code are not.
    let frame = |h: &mut Harness| {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            let _ = window.draw(cx);
            window.render_to_image().expect("offscreen render")
        })
        .unwrap()
    };
    let long_line = records(&mut h)
        .into_iter()
        .find(|r| r.name == "git-diff-line@1")
        .unwrap()
        .bounds;
    let scale = 2.;
    let strip = |image: &image::RgbaImage, from: f32, to: f32| {
        let (top, bottom) = (
            f32::from(long_line.top()) * scale,
            f32::from(long_line.bottom()) * scale,
        );
        let mut pixels = Vec::new();
        for y in top as u32 + 2..bottom as u32 - 2 {
            for x in (from * scale) as u32..(to * scale) as u32 {
                pixels.push(*image.get_pixel(x, y));
            }
        }
        pixels
    };
    let left = f32::from(long_line.left());
    // The number column fits the file's own numbers (about 30 px for two digits): the strip stays inside it.
    let (gutter, code) = ((left, left + 28.), (left + 80., left + 280.));
    let before = frame(&mut h);
    let over = records(&mut h)
        .into_iter()
        .find(|r| r.name == "git-diff")
        .unwrap()
        .bounds
        .center();
    dispatch(
        &mut h,
        PlatformInput::Scroll(ScrollEvent {
            source: ScrollSource::Pointer,
            position: over,
            delta: ScrollDelta::Pixels(point(px(-100.), px(0.))),
            modifiers: Modifiers::default(),
            touch_phase: TouchPhase::Moved,
        }),
    );
    h.settle();
    let after = frame(&mut h);
    assert!(
        strip(&before, gutter.0, gutter.1) == strip(&after, gutter.0, gutter.1),
        "the gutter stays put while the code scrolls sideways"
    );
    assert!(
        strip(&before, code.0, code.1) != strip(&after, code.0, code.1),
        "the code scrolled sideways"
    );
    dispatch(
        &mut h,
        PlatformInput::Scroll(ScrollEvent {
            source: ScrollSource::Pointer,
            position: over,
            delta: ScrollDelta::Pixels(point(px(100.), px(0.))),
            modifiers: Modifiers::default(),
            touch_phase: TouchPhase::Moved,
        }),
    );
    h.settle();

    // Hovering a line shows its `＋` in the gutter (saved with PERCH_GIT_SHOTS).
    let hovered = records(&mut h)
        .into_iter()
        .find(|r| r.name == "git-diff-line@3")
        .unwrap()
        .bounds;
    dispatch(
        &mut h,
        PlatformInput::MouseMove(MouseMoveEvent {
            position: point(hovered.left() + px(20.), hovered.center().y),
            pressed_button: None,
            modifiers: Modifiers::default(),
        }),
    );
    h.settle();
    shot(&mut h, "hover");

    // A comment's field and its saved card are rows of the diff's own list: they stay under their line while the
    // diff scrolls, down the list with it and not sideways with the lines.
    let rect = |h: &mut Harness, name: &str| {
        records(h)
            .into_iter()
            .find(|r| r.name == name)
            .map(|r| r.bounds)
    };
    let c = rect(&mut h, "git-diff-line@10").unwrap().center();
    click_at(&mut h, (f32::from(c.x), f32::from(c.y)));
    h.wait("the comment's field", |h| {
        rect(h, "git-comment-composer").is_some()
    });
    let (line, field) = (
        rect(&mut h, "git-diff-line@10").unwrap(),
        rect(&mut h, "git-comment-composer").unwrap(),
    );
    assert!(
        field.top() >= line.bottom() - px(1.),
        "the field opens under its line"
    );
    shot(&mut h, "composer");
    let gap = field.top() - line.bottom();
    let scrolled = |h: &mut Harness, dx: f32, dy: f32| {
        let over = rect(h, "git-diff").unwrap().center();
        dispatch(
            h,
            PlatformInput::Scroll(ScrollEvent {
                source: ScrollSource::Pointer,
                position: over,
                delta: ScrollDelta::Pixels(point(px(dx), px(dy))),
                modifiers: Modifiers::default(),
                touch_phase: TouchPhase::Moved,
            }),
        );
        h.settle();
    };
    let attached = |h: &mut Harness, name: &str, then: Bounds<Pixels>, moved: Pixels| {
        let (line, now) = (rect(h, "git-diff-line@10").unwrap(), rect(h, name).unwrap());
        assert!(
            (now.top() - line.bottom() - gap).abs() < px(1.) || name == "git-line-comments",
            "{name} stays under its line: {line:?} {now:?}"
        );
        assert!(
            (now.top() - then.top() + moved).abs() < px(1.) && now.left() == then.left(),
            "{name} moves {moved:?} down the list and not sideways: {then:?} then {now:?}"
        );
    };
    let before = rect(&mut h, "git-comment-composer").unwrap();
    scrolled(&mut h, 0., -90.);
    attached(&mut h, "git-comment-composer", before, px(90.));
    let before = rect(&mut h, "git-comment-composer").unwrap();
    scrolled(&mut h, -120., 0.);
    attached(&mut h, "git-comment-composer", before, px(0.));
    scrolled(&mut h, 120., 90.);

    // Saved, the same goes for its card.
    let field = rect(&mut h, "git-comment-composer").unwrap();
    let field_click = |h: &mut Harness, x: f32, y: f32| {
        click_at(h, (f32::from(field.left()) + x, f32::from(field.top()) + y))
    };
    field_click(&mut h, 20., 40.);
    h.type_text("a note");
    let (width, height) = (f32::from(field.size.width), f32::from(field.size.height));
    field_click(&mut h, width - 110., height - 14.);
    h.wait("the saved card", |h| rect(h, "git-line-comments").is_some());
    let before = rect(&mut h, "git-line-comments").unwrap();
    scrolled(&mut h, 0., -90.);
    attached(&mut h, "git-line-comments", before, px(90.));
    let before = rect(&mut h, "git-line-comments").unwrap();
    scrolled(&mut h, -120., 0.);
    attached(&mut h, "git-line-comments", before, px(0.));
    h.close();
    follower.abort();
}
