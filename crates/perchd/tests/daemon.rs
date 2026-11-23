//! End-to-end against the real `perchd` binary with `/bin/sh` sessions.

use perchd::client::{AttachEnd, AttachReader, Client};
use std::io::Read;
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::{Duration, Instant};

fn test_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("perchd-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn connect(dir: &std::path::Path) -> Client {
    Client::connect_or_spawn(dir, || {
        perchd::spawn_command(&[env!("CARGO_BIN_EXE_perchd").to_string()], dir)
    })
    .expect("daemon starts")
}

/// Read in the background so a missing needle fails instead of hanging.
fn collector(mut reader: AttachReader) -> mpsc::Receiver<Vec<u8>> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 || tx.send(buf[..n].to_vec()).is_err() {
                break;
            }
        }
    });
    rx
}

fn wait_for(rx: &mpsc::Receiver<Vec<u8>>, seen: &mut Vec<u8>, needle: &str) {
    let deadline = Instant::now() + Duration::from_secs(10);
    // Only the new bytes (plus a needle's overlap) need searching each time.
    let mut from = 0;
    while !String::from_utf8_lossy(&seen[from..]).contains(needle) {
        let left = deadline.saturating_duration_since(Instant::now());
        match rx.recv_timeout(left) {
            Ok(chunk) => {
                from = seen.len().saturating_sub(needle.len() + 3);
                seen.extend(chunk);
            }
            Err(_) => panic!(
                "never saw {needle:?}; got {:?}",
                String::from_utf8_lossy(seen)
            ),
        }
    }
}

fn sh(client: &Client, id: &str) {
    let env = vec![("PS1".to_string(), "$ ".to_string())];
    client
        .create(id, vec!["/bin/sh".into()], Some("/".into()), env, 100, 30)
        .unwrap();
}

#[test]
fn sessions_outlive_clients_and_replay_their_output() {
    let dir = test_dir("outlive");
    let a = connect(&dir);
    sh(&a, "shell-1");
    let (attached, reader, _) = a.attach("shell-1", None).unwrap();
    assert!(attached.alive);
    let rx = collector(reader);
    a.input("shell-1", b"echo perch-$((6*7))\n").unwrap();
    let mut seen = Vec::new();
    wait_for(&rx, &mut seen, "perch-42");

    // A duplicate create is refused, not a second process.
    let dup = a
        .create("shell-1", vec!["/bin/sh".into()], None, vec![], 80, 24)
        .unwrap_err();
    assert!(dup.is(perchd::proto::ERR_EXISTS), "{dup}");

    // The runtime "crashes": its connection goes away without detaching.
    drop(rx);
    drop(a);

    let b = connect(&dir);
    let info = b.session("shell-1").unwrap().expect("still listed");
    assert!(info.alive, "a lost client must not kill the session");
    let (attached, reader, waiter) = b.attach("shell-1", None).unwrap();
    assert_eq!(attached.start, 0);
    let rx = collector(reader);
    let mut seen = Vec::new();
    wait_for(&rx, &mut seen, "perch-42"); // replayed from the history log

    // Live output continues on the new attachment, and the screen follows.
    b.input("shell-1", b"echo second-$((1+1))\n").unwrap();
    wait_for(&rx, &mut seen, "second-2");
    let snap = b.snapshot("shell-1").unwrap();
    assert!(snap.text.contains("second-2"), "{:?}", snap.text);

    // `since` resumes at an exact byte offset. A default attach ends its
    // replay with a repaint that isn't stream bytes, so measure on the
    // stream itself.
    let c = connect(&dir);
    let (_, stream, _) = c.attach("shell-1", Some(0)).unwrap();
    let mut whole = Vec::new();
    wait_for(&collector(stream), &mut whole, "second-2");
    let offset = String::from_utf8_lossy(&whole).find("second-2").unwrap() as u64;
    let (resumed, reader2, _) = c.attach("shell-1", Some(offset)).unwrap();
    assert_eq!(resumed.start, offset);
    let rx2 = collector(reader2);
    let mut tail = Vec::new();
    wait_for(&rx2, &mut tail, "second-2");
    assert!(String::from_utf8_lossy(&tail).starts_with("second-2"));

    b.resize("shell-1", 120, 40).unwrap();
    assert_eq!(b.session("shell-1").unwrap().unwrap().cols, 120);

    // Exit codes reach every subscriber.
    b.input("shell-1", b"exit 3\n").unwrap();
    assert_eq!(waiter.wait(), AttachEnd::Exited(3));
    let info = b.session("shell-1").unwrap().unwrap();
    assert!(!info.alive);
    assert_eq!(info.exit_code, Some(3));

    // An exited session holds no fds (its history log closes with the PTY),
    // yet still replays.
    let pid = b.health().unwrap().pid;
    let open_logs = || {
        let out = std::process::Command::new("lsof")
            .args(["-p", &pid.to_string()])
            .output()
            .unwrap();
        String::from_utf8_lossy(&out.stdout)
            .lines()
            .filter(|l| l.contains("/history/") && l.ends_with(".log"))
            .count()
    };
    let deadline = Instant::now() + Duration::from_secs(5);
    while open_logs() > 0 && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    assert_eq!(
        open_logs(),
        0,
        "an exited session still holds its history log"
    );
    let (_, reader, _) = b.attach("shell-1", None).unwrap();
    wait_for(&collector(reader), &mut Vec::new(), "second-2");

    // An exited session can be recreated under the same id.
    sh(&b, "shell-1");
    assert!(b.session("shell-1").unwrap().unwrap().alive);
    b.kill("shell-1", libc::SIGKILL).unwrap();
    let _ = std::fs::remove_dir_all(&dir);
    let pid = b.health().unwrap().pid;
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
}

/// A later process under a reused id must never pass for the earlier one:
/// create, attach and list all name the same incarnation, and a recreate
/// after Remove gets a different one.
#[test]
fn a_reused_id_gets_a_new_incarnation_and_attach_reports_it() {
    let dir = test_dir("incarnation");
    let client = connect(&dir);
    let created = client
        .create(
            "shell-i",
            vec!["/bin/sh".into()],
            Some("/".into()),
            vec![],
            80,
            24,
        )
        .unwrap();
    let first = created.incarnation.clone().expect("create reports it");
    let (attached, _reader, waiter) = client.attach("shell-i", None).unwrap();
    assert_eq!(attached.incarnation.as_deref(), Some(first.as_str()));
    let listed = client.session("shell-i").unwrap().unwrap();
    assert_eq!(listed.cleanup.incarnation, first);

    client.kill("shell-i", libc::SIGKILL).unwrap();
    assert!(matches!(waiter.wait(), AttachEnd::Exited(_)));
    client.remove("shell-i").unwrap();
    let second = client
        .create(
            "shell-i",
            vec!["/bin/sh".into()],
            Some("/".into()),
            vec![],
            80,
            24,
        )
        .unwrap()
        .incarnation
        .expect("create reports it");
    assert_ne!(first, second, "a reused id must not reuse the incarnation");
    let (attached, _, _) = client.attach("shell-i", None).unwrap();
    assert_eq!(attached.incarnation.as_deref(), Some(second.as_str()));

    client.kill("shell-i", libc::SIGKILL).unwrap();
    let pid = client.health().unwrap().pid;
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_restarted_daemon_keeps_scrollback_of_lost_sessions() {
    let dir = test_dir("restart");
    let a = connect(&dir);
    sh(&a, "agent-9");
    let (_, reader, _) = a.attach("agent-9", None).unwrap();
    let rx = collector(reader);
    a.input("agent-9", b"echo before-$((2*2))\n").unwrap();
    let mut seen = Vec::new();
    wait_for(&rx, &mut seen, "before-4");

    let pid = a.health().unwrap().pid;
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    let deadline = Instant::now() + Duration::from_secs(5);
    while !a.is_closed() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }

    let b = connect(&dir);
    assert_ne!(b.health().unwrap().pid, pid, "a new daemon took over");
    let info = b.session("agent-9").unwrap().expect("reloaded from disk");
    assert!(!info.alive, "its process died with the old daemon");
    let (attached, reader, waiter) = b.attach("agent-9", None).unwrap();
    assert!(!attached.alive);
    let rx = collector(reader);
    let mut replay = Vec::new();
    wait_for(&rx, &mut replay, "before-4");
    assert!(matches!(waiter.wait(), AttachEnd::Exited(_)));

    b.remove("agent-9").unwrap();
    assert!(b.session("agent-9").unwrap().is_none());
    let pid = b.health().unwrap().pid;
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    let _ = std::fs::remove_dir_all(&dir);
}

/// The remote transport: a client speaking only through `perchd connect`'s
/// stdin/stdout — exactly the bytes `ssh host perchd connect` would carry.
#[test]
fn a_client_over_connect_stdio_drives_sessions() {
    let dir = test_dir("stdio");
    let mut bridge = std::process::Command::new(env!("CARGO_BIN_EXE_perchd"))
        .args(["connect", "--dir"])
        .arg(&dir)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    let client =
        Client::from_transport(bridge.stdout.take().unwrap(), bridge.stdin.take().unwrap());
    sh(&client, "remote-1");
    let (_, reader, _) = client.attach("remote-1", None).unwrap();
    let rx = collector(reader);
    client.input("remote-1", b"echo over-$((3*3))\n").unwrap();
    let mut seen = Vec::new();
    wait_for(&rx, &mut seen, "over-9");
    assert!(client.snapshot("remote-1").unwrap().text.contains("over-9"));

    // Losing the transport (ssh dropping) leaves the session running.
    let pid = client.health().unwrap().pid;
    drop(client);
    let _ = bridge.kill();
    let _ = bridge.wait();
    let local = connect(&dir);
    assert!(local.session("remote-1").unwrap().unwrap().alive);
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    let _ = std::fs::remove_dir_all(&dir);
}

/// The app quits and comes back long after a TUI's only full paint: the
/// default window no longer holds it, or the modes the TUI set at startup.
#[test]
fn a_stalled_attachment_drops_without_stopping_the_shell_and_can_replay() {
    let dir = test_dir("slow-consumer");
    let client = connect(&dir);
    sh(&client, "fast");
    let pid = client.session("fast").unwrap().unwrap().pid;
    let (_, unread, waiter) = client.attach("fast", None).unwrap();
    client
        .input(
            "fast",
            b"head -c 40000000 /dev/zero | tr '\\000' x; printf '\\nOUTPUT_DONE\\n'\n",
        )
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(30);
    while waiter.try_end().is_none() {
        assert!(
            Instant::now() < deadline,
            "stalled attachment was not bounded"
        );
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(waiter.wait(), AttachEnd::Dropped);
    assert_eq!(client.session("fast").unwrap().unwrap().pid, pid);
    assert!(
        client.health().unwrap().alive > 0,
        "a stalled reader must not block replies"
    );
    drop(unread);
    while !client
        .snapshot("fast")
        .unwrap()
        .text
        .contains("OUTPUT_DONE")
    {
        assert!(Instant::now() < deadline, "output did not finish");
        std::thread::sleep(Duration::from_millis(20));
    }
    let (attached, replay, _) = client.attach("fast", None).unwrap();
    assert_eq!(attached.pid, pid);
    let mut seen = Vec::new();
    wait_for(&collector(replay), &mut seen, "OUTPUT_DONE");
    client.detach("fast").unwrap();
    let (gap, reader, _) = client.attach("fast", Some(0)).unwrap();
    assert!(gap.gap, "compaction must disclose unavailable history");
    drop(reader);
    let _ = client.kill("fast", libc::SIGKILL);
}

#[test]
fn a_default_attach_ends_with_the_exact_screen() {
    let dir = test_dir("restore");
    let a = connect(&dir);
    // Single-row redraws, well past the default replay window.
    let redraws = perchd::proto::DEFAULT_REPLAY / 40 + 1000;
    let script = format!(
        r#"printf '\033[?1049h\033[?1000h\033[1;1HTUI_''HEADER'; awk 'BEGIN {{ for (i = 0; i < {redraws}; i++) printf "\033[3;1H\033[2Kstatus %d ______________________", i }}'; printf '\033[3;1HTUI_''DONE'; sleep 30"#
    );
    a.create(
        "tui",
        vec!["/bin/sh".into(), "-c".into(), script],
        None,
        vec![],
        100,
        30,
    )
    .unwrap();
    let deadline = Instant::now() + Duration::from_secs(20);
    while !a.snapshot("tui").unwrap().text.contains("TUI_DONE") {
        assert!(Instant::now() < deadline, "the TUI never finished drawing");
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(a.session("tui").unwrap().unwrap().alive);

    let b = connect(&dir);
    let (attached, reader, _) = b.attach("tui", None).unwrap();
    assert!(attached.start > 0, "the window must start past the paint");
    let mut seen = Vec::new();
    wait_for(&collector(reader), &mut seen, "TUI_DONE\u{1b}");
    let mut view = perchd::screen::Screen::new(100, 30).unwrap();
    view.process(&seen);
    assert!(view.alternate_screen());
    assert!(
        view.contents().starts_with("TUI_HEADER"),
        "{}",
        view.contents()
    );
    assert!(view.dec_mode(1000));
    let _ = b.kill("tui", libc::SIGKILL);
}

#[test]
fn a_repaint_larger_than_a_frame_still_attaches() {
    // 5,000 rows of 500 columns with a style change on every cell: the
    // repaint of that history is several times the frame limit.
    let dir = test_dir("heavy");
    let a = connect(&dir);
    let script = r#"awk 'BEGIN { for (l = 0; l < 5000; l++) { s = ""; for (c = 0; c < 250; c++) s = s sprintf("\033[3%d;4%dmx", (c + l) % 8, (c + int(l / 3)) % 8); printf "%s\033[0m %d\r\n", s, l } }'; printf 'HEAVY_''DONE'; sleep 30"#;
    a.create(
        "heavy",
        vec!["/bin/sh".into(), "-c".into(), script.into()],
        None,
        vec![],
        500,
        24,
    )
    .unwrap();
    let deadline = Instant::now() + Duration::from_secs(60);
    while !a.snapshot("heavy").unwrap().text.contains("HEAVY_DONE") {
        assert!(Instant::now() < deadline, "the output never finished");
        std::thread::sleep(Duration::from_millis(100));
    }

    let b = connect(&dir);
    let (attached, reader, _) = b.attach("heavy", None).unwrap();
    let rx = collector(reader);
    let mut seen = Vec::new();
    wait_for(&rx, &mut seen, "HEAVY_DONE\u{1b}");
    // The rest of the repaint follows its screen rows; it has ended once
    // nothing more arrives.
    while let Ok(chunk) = rx.recv_timeout(Duration::from_millis(500)) {
        seen.extend(chunk);
    }
    let reset = seen
        .windows(2)
        .rposition(|w| w == b"\x1bc")
        .expect("the attach ends with a repaint");
    let repaint = &seen[reset..];
    assert!(
        repaint.len() <= perchd::proto::DEFAULT_REPLAY as usize,
        "{} bytes",
        repaint.len()
    );
    assert!(attached.start > 0);
    let mut view = perchd::screen::Screen::new(500, 24).unwrap();
    view.process(&seen);
    assert!(
        view.contents().contains("HEAVY_DONE"),
        "{}",
        view.contents()
    );
    assert!(view.scrollback_rows() > 100);
    let _ = b.kill("heavy", libc::SIGKILL);
}

#[test]
fn an_exited_session_with_a_small_stream_and_a_big_screen_replays_its_whole_repaint() {
    // The stream is a few bytes (a screen fill) but the screen is 100,000 cells: the
    // repaint is longer than the stream, and a client ends an exited
    // session's attach once its seq reaches the stream's end.
    let dir = test_dir("small-stream");
    let a = connect(&dir);
    let script = r"printf '\033#8\033[1;1HEXITED_MARK'";
    a.create(
        "painted",
        vec!["/bin/sh".into(), "-c".into(), script.into()],
        None,
        vec![],
        500,
        200,
    )
    .unwrap();
    let deadline = Instant::now() + Duration::from_secs(20);
    while a.session("painted").unwrap().unwrap().alive {
        assert!(Instant::now() < deadline, "the session never exited");
        std::thread::sleep(Duration::from_millis(50));
    }
    for round in 0..5 {
        let (attached, reader, _) = a.attach("painted", None).unwrap();
        let rx = collector(reader);
        let mut seen = Vec::new();
        while let Ok(chunk) = rx.recv_timeout(Duration::from_secs(5)) {
            seen.extend(chunk);
        }
        assert!(
            seen.len() as u64 > attached.end + 64 * 1024,
            "round {round}: {} bytes",
            seen.len()
        );
        let mut view = perchd::screen::Screen::new(500, 200).unwrap();
        view.process(&seen);
        assert!(
            view.contents().starts_with("EXITED_MARK"),
            "round {round}: {}",
            view.contents()
        );
        assert_eq!(view.cursor_position(), (0, 11), "round {round}");
        // Nothing watches an exited session, so the repaint comes alone.
        assert!(seen.starts_with(b"\x1bc"), "round {round}");
    }
}
