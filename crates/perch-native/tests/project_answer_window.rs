//! A Project's answer on a real consent card ("Allow local pages in this Project until Perch quits", DECISIONS
//! 2026-12-02) reaches Settings > General > Browser and lasts: through the run that asked ending, a new run of the
//! Project (no card), a page an agent closes, and a sub-session that opened a page and was stopped with `perch stop`.
//! Only Stop, Settings' Ask again, or the window's link end it, and the link never drops here.
//!
//! The window (offscreen, never shown or focused) and a real core run from a throwaway signed bundle, as in
//! `consent_signature`, so the consent link is the one the app uses; its pages are fake views (no WebKit). The agent is
//! a stand-in `pi` typed into a shell of the Project, as the e2e scripted agent is: only `perch` and sh, no model.
//! It builds `perch` itself, into its own profile directory.

mod common;

use common::Harness;
use perch_native::client::{follow, Core, Update};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

const IDENTIFIER: &str = "dev.perch.project-answer-window";

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("__window") {
        return window(Path::new(&args[2]), &args[3], &args[4]);
    }
    common::run("project_answer_window", |rig| {
        let exe = std::env::current_exe().unwrap();
        // The agents' `perch`, built from this checkout as the app ships it beside the core.
        let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".into());
        // Built into this test's own profile directory (target/<profile>/deps/<test>), so `--release` gets a release one.
        let profile_dir = exe.parent().unwrap().parent().unwrap();
        let profile = match profile_dir.file_name().unwrap().to_str().unwrap() {
            "debug" => "dev",
            other => other,
        };
        let built = Command::new(cargo)
            .args([
                "build",
                "-q",
                "-p",
                "perchd",
                "--bin",
                "perch",
                "--profile",
                profile,
            ])
            .arg("--target-dir")
            .arg(profile_dir.parent().unwrap())
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .status()
            .unwrap();
        assert!(built.success(), "cargo build -p perchd --bin perch");
        let cli = profile_dir.join("perch");
        let identity = Identity::new(&rig.scratch);
        let bundle = rig.scratch.join("Probe.app");
        let app = bundle.join("Contents/MacOS/project_answer_window");
        let core = bundle.join("Contents/MacOS/perch-core");
        let perch = bundle.join("Contents/MacOS/perch");
        std::fs::create_dir_all(app.parent().unwrap()).unwrap();
        std::fs::copy(&exe, &app).unwrap();
        std::fs::copy(&exe, &core).unwrap();
        std::fs::copy(&cli, &perch).unwrap();
        std::fs::write(
            bundle.join("Contents/Info.plist"),
            format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\"><dict>\
                 <key>CFBundleIdentifier</key><string>{IDENTIFIER}</string>\
                 <key>CFBundleExecutable</key><string>project_answer_window</string>\
                 <key>CFBundleVersion</key><string>1</string>\
                 <key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n"
            ),
        )
        .unwrap();
        identity.sign(&perch, &format!("{IDENTIFIER}.perch"));
        identity.sign(&core, &format!("{IDENTIFIER}.core"));
        identity.sign(&bundle, IDENTIFIER);
        let work = rig.scratch.join("work");
        std::fs::create_dir_all(work.join("bin")).unwrap();
        std::fs::write(work.join("bin/pi"), agent_script(&work)).unwrap();
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(work.join("bin/pi"), std::fs::Permissions::from_mode(0o755))
                .unwrap();
        }
        // The core launches a sub-session's pi from its PATH.
        let path = std::env::var("PATH").unwrap_or_default();
        std::env::set_var("PATH", format!("{}:{path}", work.join("bin").display()));
        // The typed lines are POSIX shell, whatever the person's login shell is.
        std::env::set_var("SHELL", "/bin/zsh");
        let (base, code) = rig.start_core_from(&core);
        let mut window = Command::new(&app)
            .arg("__window")
            .arg(&rig.scratch)
            .arg(&base)
            .arg(&code)
            .spawn()
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(600);
        let status = loop {
            if let Some(status) = window.try_wait().unwrap() {
                break status;
            }
            if Instant::now() > deadline {
                let _ = window.kill();
                let _ = window.wait();
                panic!("the window's run took over 10 minutes");
            }
            std::thread::sleep(Duration::from_millis(200));
        };
        assert!(status.success(), "the window's run failed");
    });
}

/// The stand-in agent: modes open, close and spawn when typed; anything else is the sub-session a spawn started.
fn agent_script(work: &Path) -> String {
    let w = work.display();
    let url = "http://127.0.0.1:8123/";
    let pick = r#"sed -nE 's/.*"(page|pageId|id|sessionId|session)": *"([^"]*)".*/\2/p'"#;
    format!(
        "#!/bin/sh\nW='{w}'\nset -- $(cat \"$W/next\" 2>/dev/null); rm -f \"$W/next\"\nmode=$1; tag=$2\n\
         case \"$mode\" in\n\
         open) perch browser open {url} --json > \"$W/$tag.txt\" 2>&1; echo \"rc=$?\" >> \"$W/$tag.txt\";;\n\
         close) perch browser open {url} --json > \"$W/$tag.txt\" 2>&1; echo \"rc=$?\" >> \"$W/$tag.txt\"\n\
           page=$({pick} \"$W/$tag.txt\" | head -1)\n\
           echo \"page=$page\" >> \"$W/$tag.txt\"\n\
           perch browser close \"$page\" >> \"$W/$tag.txt\" 2>&1; echo \"closed=$?\" >> \"$W/$tag.txt\"; sleep 8; echo done >> \"$W/$tag.txt\";;\n\
         spawn) perch spawn --agent pi --task child > \"$W/$tag.txt\" 2>&1; echo \"rc=$?\" >> \"$W/$tag.txt\"\n\
           n=0; while [ ! -f \"$W/child.txt\" ] && [ $n -lt 120 ]; do sleep 0.5; n=$((n+1)); done; sleep 2\n\
           perch list --json > \"$W/$tag-list.txt\" 2>&1\n\
           id=$({pick} \"$W/$tag-list.txt\" | head -1)\n\
           echo \"child=$id\" >> \"$W/$tag.txt\"\n\
           perch stop \"$id\" >> \"$W/$tag.txt\" 2>&1; echo \"stopped=$?\" >> \"$W/$tag.txt\"; sleep 8; echo done >> \"$W/$tag.txt\";;\n\
         *) perch browser open {url} --json > \"$W/child.part\" 2>&1; echo \"rc=$?\" >> \"$W/child.part\"; mv \"$W/child.part\" \"$W/child.txt\"\n\
           perch report opened; sleep 300;;\n\
         esac\n"
    )
}

/// What the window saw that matters here.
#[derive(Default, Debug)]
struct Seen {
    lost: usize,
    linked: usize,
    card_drawn: bool,
}

fn card_drawn(h: &mut Harness) -> bool {
    h.cx.update_window(h.window.into(), |_, window: &mut gpui::Window, cx| {
        gpui_shell::probe::clear();
        window.refresh();
        let _ = window.draw(cx);
        gpui_shell::probe::records()
            .into_values()
            .any(|r| r.name == "consent-allow-project")
    })
    .unwrap()
}

fn pump(h: &mut Harness, seen: &mut Seen) {
    while let Ok(update) = h.updates.try_recv() {
        h.window
            .update(&mut h.cx, |ws, window, cx| match update {
                Update::Files(message) => ws.on_files_message(&message, cx),
                Update::Suggestions(session) => ws.on_suggestions_changed(&session, cx),
                Update::Inbound(session) => ws.on_inbound_changed(&session, cx),
                Update::ConsentLost => {
                    seen.lost += 1;
                    ws.on_consent_lost(cx)
                }
                Update::ConsentLinked => {
                    seen.linked += 1;
                    ws.on_consent_linked(cx)
                }
                Update::Browser(message) => {
                    ws.on_browser_command(&message, cx);
                    ws.agent_pages_ready(window, cx);
                }
                other => ws
                    .sidebar()
                    .update(cx, |sidebar, cx| sidebar.apply(other, cx)),
            })
            .unwrap();
    }
    h.cx.run_until_parked();
    seen.card_drawn |= card_drawn(h);
    h.cx.advance_clock(Duration::from_millis(25));
    std::thread::sleep(Duration::from_millis(25));
}

fn wait(
    h: &mut Harness,
    seen: &mut Seen,
    what: &str,
    secs: u64,
    mut done: impl FnMut(&mut Harness, &Seen) -> bool,
) {
    let deadline = Instant::now() + Duration::from_secs(secs);
    loop {
        pump(h, seen);
        if done(h, seen) {
            return;
        }
        assert!(
            Instant::now() < deadline,
            "timed out waiting for {what}; seen {seen:?}"
        );
    }
}

fn run_for(h: &mut Harness, seen: &mut Seen, secs: u64) {
    let until = Instant::now() + Duration::from_secs(secs);
    while Instant::now() < until {
        pump(h, seen);
    }
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

fn access(h: &mut Harness) -> serde_json::Value {
    h.window
        .update(&mut h.cx, |ws, _, _| ws.local_access())
        .unwrap()
}

fn click_project(h: &mut Harness) {
    use gpui::{point, Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput};
    h.cx.update_window(h.window.into(), |_, window: &mut gpui::Window, cx| {
        gpui_shell::probe::clear();
        window.refresh();
        let _ = window.draw(cx);
        let r = gpui_shell::probe::records()
            .into_values()
            .find(|r| r.name == "consent-allow-project")
            .expect("the Project answer is drawn");
        let position = point(
            r.bounds.origin.x + r.bounds.size.width / 2.,
            r.bounds.origin.y + r.bounds.size.height / 2.,
        );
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
    h.cx.run_until_parked();
}

fn click_named(h: &mut Harness, name: &str) {
    use gpui::{Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput};
    h.cx.update_window(h.window.into(), |_, window: &mut gpui::Window, cx| {
        gpui_shell::probe::clear();
        window.refresh();
        let _ = window.draw(cx);
        let at = gpui_shell::probe::records()
            .into_values()
            .find(|r| r.name.as_ref() == name)
            .unwrap_or_else(|| panic!("{name} is drawn"))
            .bounds
            .center();
        let down = MouseDownEvent {
            button: MouseButton::Left,
            position: at,
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        };
        let up = MouseUpEvent {
            button: MouseButton::Left,
            position: at,
            modifiers: Modifiers::default(),
            click_count: 1,
        };
        window.dispatch_event(PlatformInput::MouseDown(down), cx);
        window.dispatch_event(PlatformInput::MouseUp(up), cx);
    })
    .unwrap();
    h.cx.run_until_parked();
}

fn typed(h: &mut Harness, seen: &mut Seen, bin: &Path, line: &str) {
    // The shim may put arguments of its own before the typed ones: the stand-in reads its mode from a file.
    std::fs::write(
        bin.parent().unwrap().join("next"),
        line.trim_start_matches("pi "),
    )
    .unwrap();
    let line = format!("PATH=\"${{PATH%%:*}}:{}:$PATH\" pi", bin.display());
    h.type_text(&line);
    h.press("enter");
    pump(h, seen);
}

/// The core of this run as the app finds it (core.json beside its consent socket), with the token a sign-in code gives:
/// a headless core publishes none.
fn discover(scratch: &Path, base: &str, code: &str) -> Core {
    use std::io::{Read, Write};
    let authority = base.trim_start_matches("http://").trim_end_matches('/');
    let mut stream = std::net::TcpStream::connect(authority).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(30)))
        .unwrap();
    write!(
        stream,
        "GET /local-login?code={code} HTTP/1.0\r\nHost: {authority}\r\n\r\n"
    )
    .unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    let token = response
        .lines()
        .filter_map(|line| line.split_once(':'))
        .filter(|(name, _)| name.eq_ignore_ascii_case("set-cookie"))
        .find_map(|(_, value)| value.trim().strip_prefix("perch_local="))
        .and_then(|value| value.split(';').next())
        .expect("the core's local token")
        .to_string();
    let daemon = scratch.join("daemon");
    let mut file: serde_json::Value =
        serde_json::from_str(&read(&daemon.join("core.json"))).unwrap();
    file["localToken"] = serde_json::json!(token);
    let found = scratch.join("found");
    // It holds the window's token: owner-only, as the core keeps its own.
    use std::os::unix::fs::DirBuilderExt;
    std::fs::DirBuilder::new()
        .mode(0o700)
        .create(&found)
        .unwrap();
    std::fs::write(found.join("core.json"), file.to_string()).unwrap();
    std::os::unix::fs::symlink(daemon.join("consent.sock"), found.join("consent.sock")).unwrap();
    Core::discover(&found).expect("core.json")
}

fn window(scratch: &Path, base: &str, code: &str) {
    common::isolate_from_outer_perch();
    let work = scratch.join("work");
    let bin = work.join("bin");
    let folder = work.display().to_string();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let core = discover(scratch, base, code);
    let shell = runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection.create_project(&folder).await.expect("project");
        let session_id = connection
            .create_session(Some(&folder), None)
            .await
            .expect("create");
        // ponytail: a fresh core sometimes still holds the new shell's first view a moment; try again.
        let mut tries = 0;
        let terminal = loop {
            match connection.open_terminal(&session_id, 120, 30).await {
                Ok(terminal) => break terminal,
                Err(error) if tries < 10 => {
                    eprintln!("open terminal (trying again): {error:#}");
                    tries += 1;
                    tokio::time::sleep(Duration::from_millis(500)).await;
                }
                Err(error) => panic!("open terminal: {error:#}"),
            }
        };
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
    let (pages, _calls) = perch_native::browser::fake::browsers();
    let mut h = Harness::with_pages(core, commands, updates, pages);
    // The stock screens, Settings among them, as the app runs them.
    let workspace = h.window.entity(&h.cx).unwrap();
    let handle = h.window.into();
    let user = scratch.join("native-mods");
    h.cx.update(|cx| perch_native::mods::start_in(user, &workspace, handle, cx));
    let mut seen = Seen::default();
    // The headless window is the active one, as the person's is when they answer (no system window exists).
    h.window
        .update(&mut h.cx, |_, window, _| window.activate_window())
        .unwrap();
    wait(&mut h, &mut seen, "the shell's row", 30, |h, _| {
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
    let project = h.ws(|ws, cx| {
        let store = &ws.sidebar().read(cx).model().store;
        let s = store.sessions.iter().find(|s| s.id == shell).unwrap();
        (s.project_id.clone(), s.workspace_id.clone())
    });
    h.show_tab(&shell);
    wait(&mut h, &mut seen, "the shell", 30, |h, _| h.ready(&shell));
    wait(&mut h, &mut seen, "the consent link", 30, |_, seen| {
        seen.linked > 0
    });

    let work_project = || serde_json::json!([{"id": project.0.clone().unwrap(), "name": "work"}]);
    // The first run asks; the person answers for the whole Project, and Settings is told.
    typed(&mut h, &mut seen, &bin, "pi open r1");
    wait(&mut h, &mut seen, "the card", 60, |h, _| card_drawn(h));
    run_for(&mut h, &mut seen, 2);
    click_project(&mut h);
    wait(&mut h, &mut seen, "r1's open", 60, |_, _| {
        read(&work.join("r1.txt")).contains("rc=")
    });
    assert!(
        read(&work.join("r1.txt")).contains("rc=0"),
        "{}",
        read(&work.join("r1.txt"))
    );
    run_for(&mut h, &mut seen, 1);
    assert_eq!(access(&mut h), work_project(), "after the answer");
    // That run ended (its script exited): the core ends its own grants once it sees the exit, never the Project's answer
    // (a later check fails too if it did).
    run_for(&mut h, &mut seen, 6);
    assert_eq!(access(&mut h), work_project(), "after the run ended");
    // A new run of the Project: no card.
    seen.card_drawn = false;
    typed(&mut h, &mut seen, &bin, "pi open r2");
    wait(&mut h, &mut seen, "r2's open", 60, |_, _| {
        read(&work.join("r2.txt")).contains("rc=")
    });
    run_for(&mut h, &mut seen, 1);
    assert!(!seen.card_drawn, "a new run asked again");
    assert!(
        read(&work.join("r2.txt")).contains("rc=0"),
        "{}",
        read(&work.join("r2.txt"))
    );
    assert_eq!(access(&mut h), work_project(), "after a second run");
    // A run opens a page and closes it.
    seen.card_drawn = false;
    typed(&mut h, &mut seen, &bin, "pi close r3");
    wait(&mut h, &mut seen, "r3", 90, |_, _| {
        read(&work.join("r3.txt")).contains("done")
    });
    run_for(&mut h, &mut seen, 4);
    let r3 = read(&work.join("r3.txt"));
    assert!(
        !seen.card_drawn && r3.contains("rc=0") && r3.contains("closed=0"),
        "{r3}"
    );
    assert_eq!(access(&mut h), work_project(), "after the page closed");
    // A lead starts a sub-session, which opens a page without a card; the lead stops it with perch stop.
    seen.card_drawn = false;
    typed(&mut h, &mut seen, &bin, "pi spawn r4");
    wait(&mut h, &mut seen, "r4", 150, |_, _| {
        read(&work.join("r4.txt")).contains("done")
    });
    run_for(&mut h, &mut seen, 4);
    let (lead, child) = (read(&work.join("r4.txt")), read(&work.join("child.txt")));
    assert!(!seen.card_drawn && child.contains("rc=0"), "child: {child}");
    assert!(
        lead.contains("is stopped") && lead.contains("stopped=0"),
        "lead: {lead}"
    );
    assert_eq!(
        access(&mut h),
        work_project(),
        "after perch stop of the sub-session"
    );
    // The core still holds it too: a new run opens a local page without a card.
    seen.card_drawn = false;
    typed(&mut h, &mut seen, &bin, "pi open r5");
    wait(&mut h, &mut seen, "r5's open", 60, |_, _| {
        read(&work.join("r5.txt")).contains("rc=")
    });
    run_for(&mut h, &mut seen, 1);
    let r5 = read(&work.join("r5.txt"));
    assert!(
        !seen.card_drawn && r5.contains("rc=0"),
        "after perch stop: {r5}"
    );
    assert_eq!(
        (seen.linked, seen.lost),
        (1, 0),
        "the consent link stayed up"
    );
    // Settings itself: General's Browser group draws the row.
    h.window
        .update(&mut h.cx, |_, window, _| {
            window.resize(gpui::size(gpui::px(1400.), gpui::px(4000.)))
        })
        .unwrap();
    h.window
        .update(&mut h.cx, |ws, window, cx| {
            ws.run_command("global.settings", None, window, cx)
        })
        .unwrap()
        .expect("Settings opens");
    run_for(&mut h, &mut seen, 3);
    click_named(&mut h, "settings-nav:general");
    run_for(&mut h, &mut seen, 3);
    let names = |h: &mut Harness| {
        h.cx.update_window(h.window.into(), |_, window: &mut gpui::Window, cx| {
            gpui_shell::probe::clear();
            window.refresh();
            let _ = window.draw(cx);
            let mut names: Vec<String> = gpui_shell::probe::records()
                .into_values()
                .map(|r| r.name.to_string())
                .collect();
            names.sort();
            names
        })
        .unwrap()
    };
    // Down the General page to its Browser group, as a person scrolls.
    let mut drawn = names(&mut h);
    for _ in 0..30 {
        if drawn
            .iter()
            .any(|n| n.ends_with(":settings-browser-local-access-end"))
        {
            break;
        }
        h.cx.update_window(h.window.into(), |_, window: &mut gpui::Window, cx| {
            gpui_shell::probe::clear();
            window.refresh();
            let _ = window.draw(cx);
            let at = gpui_shell::probe::records()
                .into_values()
                .find(|r| r.name.as_ref() == "settings-body")
                .unwrap()
                .bounds
                .center();
            window.dispatch_event(
                gpui::PlatformInput::Scroll(gpui::ScrollEvent {
                    source: gpui::ScrollSource::Pointer,
                    position: at,
                    delta: gpui::ScrollDelta::Pixels(gpui::point(gpui::px(0.), gpui::px(-300.))),
                    modifiers: gpui::Modifiers::default(),
                    touch_phase: gpui::TouchPhase::Moved,
                }),
                cx,
            );
        })
        .unwrap();
        run_for(&mut h, &mut seen, 1);
        drawn = names(&mut h);
    }
    assert!(
        drawn
            .iter()
            .any(|n| n.ends_with(":settings-browser-local-access-end")),
        "Settings draws the Project's row with Ask again"
    );
}

/// A throwaway code-signing identity: a self-signed certificate and its key in a keychain of its own, which is deleted
/// on drop. It is never added to the user's keychain list.
struct Identity {
    keychain: PathBuf,
    hash: String,
}

impl Identity {
    fn new(dir: &Path) -> Self {
        let dir = dir.join("identity");
        std::fs::create_dir_all(&dir).unwrap();
        let keychain = dir.join("probe.keychain-db");
        let run = |program: &str, args: &[&str]| {
            let out = Command::new(program)
                .args(args)
                .current_dir(&dir)
                .output()
                .unwrap();
            assert!(
                out.status.success(),
                "{program} {args:?}: {}",
                String::from_utf8_lossy(&out.stderr)
            );
            String::from_utf8_lossy(&out.stdout).into_owned()
        };
        let kc = keychain.to_str().unwrap();
        run(
            "/usr/bin/openssl",
            &[
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-keyout",
                "key.pem",
                "-out",
                "cert.pem",
                "-days",
                "1",
                "-subj",
                "/CN=Perch Consent Probe",
                "-addext",
                "extendedKeyUsage=critical,codeSigning",
                "-addext",
                "keyUsage=critical,digitalSignature",
                "-addext",
                "basicConstraints=critical,CA:false",
            ],
        );
        run(
            "/usr/bin/openssl",
            &[
                "pkcs12",
                "-export",
                "-inkey",
                "key.pem",
                "-in",
                "cert.pem",
                "-out",
                "probe.p12",
                "-passout",
                "pass:probe",
            ],
        );
        run("/usr/bin/security", &["create-keychain", "-p", "probe", kc]);
        // From here on, a failure still deletes the keychain.
        let mut identity = Identity {
            keychain: keychain.clone(),
            hash: String::new(),
        };
        run("/usr/bin/security", &["set-keychain-settings", kc]);
        run("/usr/bin/security", &["unlock-keychain", "-p", "probe", kc]);
        run(
            "/usr/bin/security",
            &[
                "import",
                "probe.p12",
                "-k",
                kc,
                "-P",
                "probe",
                "-T",
                "/usr/bin/codesign",
            ],
        );
        run(
            "/usr/bin/security",
            &[
                "set-key-partition-list",
                "-S",
                "apple-tool:,apple:,codesign:",
                "-s",
                "-k",
                "probe",
                kc,
            ],
        );
        let listed = run(
            "/usr/bin/security",
            &["find-identity", "-p", "codesigning", kc],
        );
        let hash = listed
            .lines()
            .find_map(|line| line.trim().strip_prefix("1) "))
            .and_then(|rest| rest.split_whitespace().next())
            .expect("the probe identity")
            .to_string();
        identity.hash = hash;
        identity
    }

    fn sign(&self, path: &Path, identifier: &str) {
        let out = Command::new("/usr/bin/codesign")
            .args(["--force", "--keychain"])
            .arg(&self.keychain)
            .args(["--sign", &self.hash, "--identifier", identifier])
            .arg(path)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "codesign {}: {}",
            path.display(),
            String::from_utf8_lossy(&out.stderr)
        );
    }
}

impl Drop for Identity {
    fn drop(&mut self) {
        if self.keychain.exists() {
            let _ = Command::new("/usr/bin/security")
                .arg("delete-keychain")
                .arg(&self.keychain)
                .output();
        }
    }
}
