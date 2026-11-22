//! Files dropped on a terminal in the window, against a real perch-core and shell, as the web's
//! `agentFileDrop`: the drop arrives right after typing (the keyboard was the last input), each
//! file is uploaded through the core into its staging folder, and the quoted paths of the copies,
//! never the originals, are pasted in drop order with a trailing space and no Enter, in single or
//! double quotes (`droppedPathDoubleQuotes`); a folder is refused with the web's notice.
//!
//! `PERCH_NATIVE_SHOT_DIR=<dir>` saves the window after each drop. The core and its teardown are
//! `common`'s: private to a scratch directory, stopped and checked gone by PID.

mod common;

use common::{Harness, Rig};
use gpui::{point, px, ExternalPaths, FileDropEvent, Keystroke, Modifiers, PlatformInput, Window};
use perch_native::client::{follow, Command as Order};
use perch_native::settings::Change;
use perch_native::terminal::drop;
use std::path::{Path, PathBuf};
use std::time::Duration;

fn main() {
    common::run("terminal_drop_window", window);
}

/// `text` a key at a time, as the keyboard sends it, with no Enter.
fn type_keys(h: &mut Harness, text: &str) {
    for c in text.chars() {
        let key = Keystroke {
            modifiers: Modifiers::default(),
            key: c.to_string(),
            key_char: Some(c.to_string()),
        };
        assert!(h.key(key), "the window took {c:?}");
    }
}

/// Files dragged in from Finder and let go over the terminal, with nothing else moving the pointer.
fn drop_files(h: &mut Harness, files: &[PathBuf]) {
    let at = point(px(900.), px(400.));
    for input in [
        PlatformInput::FileDrop(FileDropEvent::Entered {
            position: at,
            paths: ExternalPaths(files.to_vec().into()),
        }),
        PlatformInput::FileDrop(FileDropEvent::Pending { position: at }),
        PlatformInput::FileDrop(FileDropEvent::Submit { position: at }),
    ] {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx);
        })
        .unwrap();
        h.cx.run_until_parked();
    }
}

fn shot(h: &mut Harness, name: &str) {
    let Some(dir) = std::env::var_os("PERCH_NATIVE_SHOT_DIR") else {
        return;
    };
    h.draw();
    let image =
        h.cx.update_window(h.window.into(), |_, window: &mut Window, _| {
            window.render_to_image().unwrap()
        })
        .unwrap();
    image
        .save(Path::new(&dir).join(format!("{name}.png")))
        .unwrap();
}

/// The screen as one string, wrapped rows joined back.
fn screen(h: &mut Harness, id: &str) -> String {
    h.rows(id).concat()
}

fn window(rig: &mut Rig) {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    let shell = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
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
    h.wait("the terminal settings", |h| h.settings().is_some());
    h.send(Order::UpdateSettings(
        Change::DroppedPathDoubleQuotes(false).patch(),
    ));
    h.wait("single quotes", |h| {
        h.settings().is_some_and(|s| !s.dropped_path_double_quotes)
    });
    h.wait("the session to be listed", |h| {
        h.attention(&shell).is_some()
    });
    h.show_tab(&shell);
    h.wait("the shell", |h| h.ready(&shell));

    let originals = rig.scratch.join("from finder");
    std::fs::create_dir_all(&originals).unwrap();
    let first = originals.join("drop a.txt");
    let second = originals.join("it's.png");
    let third = originals.join("third.txt");
    for file in [&first, &second, &third] {
        std::fs::write(file, "content").unwrap();
    }
    // Each word the loop gets: a copy in the core's staging folder, a file, or the original.
    let report = "; do case $f in */uploads/*) [ -f \"$f\" ] && echo \"staged:${f##*/}\";; *) echo \"original:$f\";; esac; done";

    // Typed, then dropped without the pointer moving first: two files, single quotes, in order.
    type_keys(&mut h, "for f in ");
    drop_files(&mut h, &[first.clone(), second.clone()]);
    // The core names its copies safely (`drop_a.txt`, `it_s.png`).
    h.wait("both copies pasted", |h| {
        screen(h, &shell).contains("it_s.png'")
    });
    shot(&mut h, "terminal-drop-single-quotes");
    let line = screen(&mut h, &shell);
    assert!(line.contains("for f in '/"), "single-quoted words: {line}");
    assert!(
        !line.contains("from finder"),
        "the originals are never pasted: {line}"
    );
    assert_eq!(
        h.view(&shell, |v| v.drop_notice().map(str::to_string)),
        Some(None)
    );
    type_keys(&mut h, report);
    assert!(
        screen(&mut h, &shell).contains("it_s.png' ; do"),
        "a space after the last word, and no Enter"
    );
    assert!(h.press("enter"));
    h.wait("the shell to read both copies", |h| {
        let rows = h.rows(&shell);
        let a = rows.iter().position(|r| r == "staged:drop_a.txt");
        let b = rows.iter().position(|r| r == "staged:it_s.png");
        matches!((a, b), (Some(a), Some(b)) if a < b)
    });

    // Double quotes.
    h.send(Order::UpdateSettings(
        Change::DroppedPathDoubleQuotes(true).patch(),
    ));
    h.wait("double quotes", |h| {
        h.view(&shell, |v| v.settings().dropped_path_double_quotes) == Some(true)
    });
    type_keys(&mut h, "clear");
    assert!(h.press("enter"));
    h.wait("a clear screen", |h| !screen(h, &shell).contains("staged:"));
    type_keys(&mut h, "for f in ");
    drop_files(&mut h, std::slice::from_ref(&third));
    h.wait("the copy pasted", |h| {
        screen(h, &shell).contains("third.txt\"")
    });
    shot(&mut h, "terminal-drop-double-quotes");
    assert!(
        screen(&mut h, &shell).contains("for f in \"/"),
        "double-quoted word"
    );
    type_keys(&mut h, report);
    assert!(h.press("enter"));
    h.wait("the shell to read the copy", |h| {
        h.has_row(&shell, "staged:third.txt")
    });

    // A folder is refused with the web's words, and nothing is typed.
    let before = screen(&mut h, &shell);
    drop_files(&mut h, std::slice::from_ref(&originals));
    h.settle();
    assert_eq!(
        h.view(&shell, |v| (
            v.drop_notice().map(str::to_string),
            v.drop_error()
        )),
        Some((Some(drop::NOT_FOLDERS.into()), true))
    );
    assert_eq!(screen(&mut h, &shell), before, "nothing typed for a folder");
    shot(&mut h, "terminal-drop-folder");

    h.close();
    follower.abort();
    drop(runtime);
}
