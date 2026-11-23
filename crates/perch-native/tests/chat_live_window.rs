//! The agent tab's Chat in a real window, against a real perch-core running a real Claude Code on
//! `claude-haiku-4-5` (pinned by `ANTHROPIC_MODEL`, checked before the first prompt): a message sent from the
//! composer gets its answer; a message sent with Alt+Enter while a turn runs is queued, and answered without cutting
//! that turn short;
//! the agent's question card is answered by a click; and the tab switched to Terminal and back shows the same
//! transcript at once, on the same CLI process. A picture pasted with Cmd+V and a file dropped from Finder reach the
//! agent through the core's upload, in the chat and in CLI mode's terminal. The parity map names the composer's field
//! `chat-composer`.
//!
//! Real turns spend the owner's quota, so this runs only with `PERCH_LIVE_AGENT=1`:
//!
//! ```sh
//! PERCH_LIVE_AGENT=1 cargo test -p perch-native --test chat_live_window
//! ```
//!
//! Everything else is `common`'s: the core is a child of this test, private to a scratch directory whose `HOME`
//! links only Claude's own state and the keychains (Claude signs in from them) and holds a copy of
//! `.claude.json` that trusts the scratch folder, and it is stopped and checked gone by PID.

mod common;

use common::{Harness, Rig};
use gpui::{Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput, Window};
use gpui_shell::probe::{self, ProbeRecord};
use perch_native::client::{follow, Command as Order};
use perch_native::mods::{self, WindowMods};
use serde_json::{json, Value};
use std::path::Path;
use std::time::{Duration, Instant};

const MODEL: &str = "claude-haiku-4-5";
/// A real turn on haiku, with room for a slow start.
const TURN: Duration = Duration::from_secs(120);

fn main() {
    // The core and the daemon are this executable too (`__core`, `__perchd`), started without the variable.
    let inner = std::env::args()
        .nth(1)
        .is_some_and(|arg| arg.starts_with("__"));
    if !inner && std::env::var_os("PERCH_LIVE_AGENT").is_none() {
        println!("chat_live_window: skipped (PERCH_LIVE_AGENT=1 runs real {MODEL} turns)");
        return;
    }
    std::env::set_var("ANTHROPIC_MODEL", MODEL);
    // Run from inside a Claude Code session, the CLI would take itself for that session's child and save no
    // transcript, and the core projects the chat from the transcript.
    for (name, _) in std::env::vars() {
        if name.starts_with("CLAUDE_") || name == "CLAUDECODE" {
            std::env::remove_var(name);
        }
    }
    common::run("chat_live_window", window);
}

/// A private home for the core and what it starts: Claude's state, its binary and the keychains are the
/// person's (linked, never copied); `.claude.json` is a copy that trusts `folder`.
fn home(scratch: &Path, folder: &Path) {
    let real = std::path::PathBuf::from(std::env::var("HOME").unwrap());
    let home = scratch.join("home");
    std::fs::create_dir_all(home.join("Library")).unwrap();
    for name in [".claude", ".local"] {
        std::os::unix::fs::symlink(real.join(name), home.join(name)).unwrap();
    }
    std::os::unix::fs::symlink(
        real.join("Library/Keychains"),
        home.join("Library/Keychains"),
    )
    .unwrap();
    let mut config: Value = std::fs::read_to_string(real.join(".claude.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_else(|| json!({}));
    let folder = folder.to_string_lossy().into_owned();
    if !config["projects"].is_object() {
        config["projects"] = json!({});
    }
    config["projects"][folder.as_str()] = json!({"hasTrustDialogAccepted": true});
    std::fs::write(home.join(".claude.json"), config.to_string()).unwrap();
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

/// The drawn element with this test id (probe names are `~nN:<test id>`).
fn find(h: &mut Harness, test_id: &str) -> Option<ProbeRecord> {
    let suffix = format!(":{test_id}");
    records(h)
        .into_iter()
        .find(|r| r.name.ends_with(&suffix) || r.name == test_id)
}

fn count(h: &mut Harness, test_id: &str) -> usize {
    let suffix = format!(":{test_id}");
    records(h)
        .iter()
        .filter(|r| r.name.ends_with(&suffix) || r.name == test_id)
        .count()
}

fn enabled(h: &mut Harness, test_id: &str) -> bool {
    find(h, test_id).is_some_and(|r| r.opacity.is_none_or(|o| o > 0.9))
}

fn click(h: &mut Harness, test_id: &str) {
    let at = find(h, test_id)
        .unwrap_or_else(|| panic!("{test_id} is drawn"))
        .bounds
        .center();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
        for input in [
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
                first_mouse: false,
            }),
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::default(),
                click_count: 1,
            }),
        ] {
            window.dispatch_event(input, cx);
        }
    })
    .unwrap();
    h.cx.run_until_parked();
}

/// Types `text` where the keyboard is (the focused composer), a key at a time, without sending it. A screen's
/// field does not report a key as taken to the window, so what it did is checked by what follows.
fn type_in(h: &mut Harness, text: &str) {
    for c in text.chars() {
        let key = if c == ' ' {
            "space".to_string()
        } else {
            c.to_lowercase().to_string()
        };
        h.key(gpui::Keystroke {
            modifiers: Modifiers {
                shift: c.is_uppercase(),
                ..Modifiers::default()
            },
            key,
            key_char: Some(c.to_string()),
        });
    }
    h.draw();
}

/// `text` and Enter in the composer.
fn send(h: &mut Harness, text: &str) {
    click(h, "chat-composer");
    type_in(h, text);
    h.press("enter");
}

/// The chat as the window holds it: the snapshot's head and its messages.
fn chat(h: &mut Harness, session: &str) -> (Value, Vec<Value>) {
    h.cx.update(|cx| cx.global::<WindowMods>().perch.chat(session, "claude"))
        .unwrap_or((Value::Null, vec![]))
}

fn texts(h: &mut Harness, session: &str, role: &str) -> Vec<String> {
    chat(h, session)
        .1
        .iter()
        .filter(|m| m["role"] == role)
        .map(|m| m["text"].as_str().unwrap_or("").to_string())
        .collect()
}

/// The colour drawn at window point `at`.
fn pixel(h: &mut Harness, at: gpui::Point<gpui::Pixels>) -> [u8; 3] {
    h.draw();
    h.cx.update_window(h.window.into(), |_, window: &mut Window, _| {
        let scale = window.scale_factor();
        let image = window.render_to_image().unwrap();
        let p = image.get_pixel(
            (f32::from(at.x) * scale) as u32,
            (f32::from(at.y) * scale) as u32,
        );
        [p[0], p[1], p[2]]
    })
    .unwrap()
}

/// Saves the window as `<PERCH_NATIVE_SHOT_DIR>/<name>.png`, when that is set.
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

fn screen_ok(h: &mut Harness) {
    let error = h.ws(|ws, cx| ws.screen_error("chat", cx));
    assert!(error.is_none(), "the chat screen failed: {error:?}");
}

/// `Harness::wait` with a real turn's patience.
fn wait_long(h: &mut Harness, what: &str, mut done: impl FnMut(&mut Harness) -> bool) {
    let deadline = Instant::now() + TURN;
    loop {
        h.pump();
        h.cx.run_until_parked();
        h.draw();
        if done(h) {
            return;
        }
        if Instant::now() > deadline {
            let active = h.active().unwrap_or_default();
            let (head, messages) = chat(h, &active);
            let rows = h.rows(&active);
            panic!("timed out waiting for {what}; running {}, model {}, messages {messages:#?}, grid {:?}, terminal {rows:#?}", head["running"], head["model"], h.grid(&active));
        }
        h.cx.advance_clock(Duration::from_millis(50));
        std::thread::sleep(Duration::from_millis(50));
    }
}

fn idle(h: &mut Harness, session: &str) -> bool {
    chat(h, session).0["running"] == json!(false)
}

fn window(rig: &mut Rig) {
    let folder = rig.scratch.join("project");
    std::fs::create_dir_all(&folder).unwrap();
    let folder = folder.canonicalize().unwrap();
    home(&rig.scratch, &folder);
    std::fs::write(rig.scratch.join("settings.json"), r#"{"chatMode":"ui"}"#).unwrap();
    let folder = folder.to_string_lossy().into_owned();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let (_, core) = rig.start_core(&runtime);
    runtime.block_on(async {
        let mut connection = core.connect().await.expect("connect");
        connection.create_project(&folder).await.expect("project");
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

    // Started as the window starts an agent (its launcher's choice).
    h.send(Order::Launch {
        host_id: "local".into(),
        cwd: Some(folder.clone()),
        provider: "claude".into(),
    });
    let mut started = None;
    wait_long(&mut h, "the Claude session", |h| {
        started = h.ws(|ws, cx| {
            let store = &ws.sidebar().read(cx).model().store;
            store
                .sessions
                .iter()
                .find(|s| s.cli_provider_id.as_deref() == Some("claude"))
                .map(|s| s.id.clone())
        });
        started.is_some()
    });
    let session = started.unwrap();
    h.show_tab(&session);
    wait_long(&mut h, "the chat's composer", |h| {
        enabled(h, "chat-composer")
    });
    screen_ok(&mut h);
    // The model, before anything is sent: the CLI's banner in the terminal under the chat.
    wait_long(&mut h, "Claude's banner", |h| {
        h.rows(&session).join("\n").contains("Haiku 4.5")
    });

    // Send: the answer arrives in the chat.
    send(&mut h, "Reply with the single word pong and nothing else.");
    wait_long(&mut h, "the first answer", |h| {
        idle(h, &session)
            && texts(h, &session, "assistant")
                .iter()
                .any(|t| t.to_lowercase().contains("pong"))
    });
    screen_ok(&mut h);
    let model = chat(&mut h, &session).0["model"].clone();
    assert!(
        model.as_str().is_some_and(|m| m.contains("haiku")),
        "the turn ran on haiku: {model}"
    );

    // Queue: while a turn runs, a message sent with Alt+Enter goes to the CLI's own queue (Claude hands it to the running
    // turn once its tool call is done), and the turn is not cut short.
    send(&mut h, "Use the Bash tool to run exactly: sleep 8 && echo slept-ok. Then reply with the single word slept.");
    wait_long(&mut h, "the running turn", |h| {
        chat(h, &session).0["running"] == json!(true)
    });
    click(&mut h, "chat-composer");
    type_in(
        &mut h,
        "Reply with the single word queued and nothing else.",
    );
    h.press("alt-enter");
    h.settle();
    wait_long(&mut h, "the queued message's answer", |h| {
        idle(h, &session)
            && texts(h, &session, "assistant")
                .iter()
                .any(|t| t.to_lowercase().contains("queued"))
    });
    let (_, messages) = chat(&mut h, &session);
    assert!(
        serde_json::to_string(&messages)
            .unwrap()
            .contains("slept-ok"),
        "the running turn's command finished: {messages:#?}"
    );
    screen_ok(&mut h);

    // A question card: the agent asks with its question tool, and a click answers it.
    send(&mut h, "Use the AskUserQuestion tool to ask me which colour I prefer, with exactly two options: Red and Blue. After I answer, reply with the single word done.");
    // Clicked once the CLI waits on it (`blocked`): the card is drawn from the tool call as it streams, before the
    // CLI's own question is up to take the answer.
    wait_long(&mut h, "the question card", |h| {
        find(h, "chat-request-option:1").is_some() && chat(h, &session).0["blocked"] == json!(true)
    });
    screen_ok(&mut h);
    // The card takes the keyboard when it appears ("Press a number"); a click on its option is the other way, and
    // the list's Bottom pill can lie over that option while the list is not at its end.
    h.press("1");
    let answered = |h: &mut Harness| chat(h, &session).0["blocked"] != json!(true);
    let deadline = Instant::now() + Duration::from_secs(10);
    while !answered(&mut h) && Instant::now() < deadline {
        h.settle();
    }
    if !answered(&mut h) {
        click(&mut h, "chat-request-option:1");
    }
    wait_long(&mut h, "the answer to the card", |h| {
        idle(h, &session)
            && texts(h, &session, "assistant")
                .iter()
                .any(|t| t.to_lowercase().contains("done"))
    });
    let (head, messages) = chat(&mut h, &session);
    assert!(
        serde_json::to_string(&messages).unwrap().contains("Red"),
        "the card's first option was the answer"
    );
    screen_ok(&mut h);

    // Terminal and back: the same CLI process, and the transcript at once, with nothing asked of the core.
    let copies = count(&mut h, "copy-message");
    assert!(copies >= 4, "the transcript is drawn: {copies}");
    let pid = head["pid"].clone();
    h.send(Order::UpdateSettings(json!({"chatMode": "cli"})));
    h.wait("the terminal", |h| find(h, "chat-composer").is_none());
    assert!(
        h.rows(&session).join("\n").contains("queued"),
        "the terminal shows the same conversation"
    );
    h.send(Order::UpdateSettings(json!({"chatMode": "ui"})));
    h.wait("the chat again", |h| find(h, "chat-composer").is_some());
    assert_eq!(count(&mut h, "copy-message"), copies, "the same transcript");
    assert_eq!(chat(&mut h, &session).0["pid"], pid, "the same CLI process");
    assert!(enabled(&mut h, "chat-composer"), "still holding the input");
    screen_ok(&mut h);

    // Attachments: a picture pasted with Cmd+V and a file dropped from Finder go to the core's upload, and the agent
    // reads both from the paths the message carries.
    let notes = rig.scratch.join("notes.txt");
    std::fs::write(&notes, "The code word is zebra-42.").unwrap();
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(64, 64, image::Rgb([230, 20, 20]))
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let picture = gpui::Image::from_bytes(gpui::ImageFormat::Png, png.into_inner());
    click(&mut h, "chat-composer");
    type_in(&mut h, "What single colour fills the attached picture, and what is the code word in the attached text file? Reply with just the colour and the code word.");
    h.cx.update(|cx| cx.write_to_clipboard(gpui::ClipboardItem::new_image(&picture)));
    h.press("cmd-v");
    let at = find(&mut h, "chat-composer").unwrap().bounds.center();
    for input in [
        PlatformInput::FileDrop(gpui::FileDropEvent::Entered {
            position: at,
            paths: gpui::ExternalPaths(vec![notes.clone()].into()),
        }),
        PlatformInput::FileDrop(gpui::FileDropEvent::Submit { position: at }),
    ] {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx)
        })
        .unwrap();
        h.draw();
    }
    wait_long(&mut h, "both attachments staged", |h| {
        count(h, "native-cli-attachment-remove") == 2
    });
    h.press("enter");
    wait_long(&mut h, "the answer about the attachments", |h| {
        idle(h, &session)
            && texts(h, &session, "assistant").iter().any(|t| {
                let t = t.to_lowercase();
                t.contains("red") && t.contains("zebra-42")
            })
    });
    let asked = texts(&mut h, &session, "user").join("\n");
    assert!(
        asked.contains("/uploads/"),
        "the message carries the core's staged paths: {asked}"
    );
    screen_ok(&mut h);
    // The person's message shows the picture they sent, not the CLI's "[attachment in CLI]": the core matched the
    // picture to the file it staged, and the window fetched it from the core's upload route. It is there after the
    // agent answered, and again after the chat is reopened.
    let (_, messages) = chat(&mut h, &session);
    let sent = messages
        .iter()
        .find(|m| m["attachments"].is_array())
        .unwrap_or_else(|| panic!("a message with the picture: {messages:#?}"));
    let (text, attachments) = (
        sent["text"].as_str().unwrap_or(""),
        sent["attachments"].as_array().unwrap(),
    );
    assert_eq!(attachments.len(), 1, "{sent:#?}");
    assert!(
        attachments[0]["path"]
            .as_str()
            .is_some_and(|p| p.contains("/.perch/uploads/") && p.ends_with("/image.png")),
        "{sent:#?}"
    );
    assert!(
        !text.contains("[attachment in CLI]") && !text.contains("[Image #"),
        "the CLI's words for the picture are gone: {text}"
    );
    assert!(text.starts_with("What single colour"), "{text}");
    // The thumbnail's box is there at once; the picture is drawn once the window has it from the core.
    let shown = |h: &mut Harness| {
        wait_long(h, "the sent picture's thumbnail", |h| {
            count(h, "chat-message-picture") == 1 && {
                let at = find(h, "chat-message-picture").unwrap().bounds.center();
                pixel(h, at) == [230, 20, 20]
            }
        });
    };
    shown(&mut h);
    shot(&mut h, "after-live-picture-bubble");
    h.send(Order::UpdateSettings(json!({"chatMode": "cli"})));
    h.wait("the terminal", |h| find(h, "chat-composer").is_none());
    h.send(Order::UpdateSettings(json!({"chatMode": "ui"})));
    h.wait("the chat again", |h| find(h, "chat-composer").is_some());
    shown(&mut h);
    shot(&mut h, "after-live-picture-reopened");
    click(&mut h, "chat-message-picture");
    let lightbox = find(&mut h, "native-cli-image-preview").expect("the picture opens full size");
    assert_eq!(
        pixel(&mut h, lightbox.bounds.center()),
        [230, 20, 20],
        "the enlarged view draws the picture"
    );
    h.press("escape");
    screen_ok(&mut h);
    // And the next message goes as usual.
    send(&mut h, "Reply with the single word after and nothing else.");
    wait_long(&mut h, "the answer after the attachments", |h| {
        idle(h, &session)
            && texts(h, &session, "assistant")
                .iter()
                .any(|t| t.to_lowercase().contains("after"))
    });
    screen_ok(&mut h);

    // CLI mode, the same agent's terminal: a prompt typed there, then a file dropped on it right after the keys. The
    // file is uploaded and its staged path pasted after the text (no Enter); Enter sends it, and the agent reads the copy.
    h.send(Order::UpdateSettings(json!({"chatMode": "cli"})));
    h.wait("the terminal", |h| find(h, "chat-composer").is_none());
    let otter = rig.scratch.join("cli note.txt");
    std::fs::write(&otter, "The code word is otter-77.").unwrap();
    let at = gpui::point(gpui::px(900.), gpui::px(400.));
    let (button, modifiers) = (MouseButton::Left, Modifiers::default());
    for input in [
        PlatformInput::MouseDown(MouseDownEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
            first_mouse: false,
        }),
        PlatformInput::MouseUp(MouseUpEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
        }),
    ] {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx)
        })
        .unwrap();
    }
    h.draw();
    type_in(
        &mut h,
        "What is the code word in this file? Reply with just the code word: ",
    );
    for input in [
        PlatformInput::FileDrop(gpui::FileDropEvent::Entered {
            position: at,
            paths: gpui::ExternalPaths(vec![otter.clone()].into()),
        }),
        PlatformInput::FileDrop(gpui::FileDropEvent::Submit { position: at }),
    ] {
        h.cx.update_window(h.window.into(), |_, window: &mut Window, cx| {
            window.dispatch_event(input, cx)
        })
        .unwrap();
        h.draw();
    }
    assert_eq!(
        h.view(&session, |v| v.drop_notice().map(str::to_string)),
        Some(Some("Uploading file\u{2026}".into())),
        "the drop reached the terminal"
    );
    h.wait("the staged path pasted", |h| {
        h.view(&session, |v| v.drop_notice().is_none()) == Some(true)
    });
    h.settle();
    h.press("enter");
    wait_long(&mut h, "the CLI's answer about the dropped file", |h| {
        h.rows(&session).join("\n").contains("otter-77")
    });

    h.close();
    // Claude kept this run's transcript under the person's own `~/.claude/projects`, named after the folder.
    let name: String = folder
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let projects =
        std::path::PathBuf::from(std::env::var("HOME").unwrap()).join(".claude/projects");
    let _ = std::fs::remove_dir_all(projects.join(name));
}
