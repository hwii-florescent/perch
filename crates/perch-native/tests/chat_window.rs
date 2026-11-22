//! The stock chat in a real window, offscreen and with no core: an agent tab whose computer's view is Chat draws the
//! web's own chat (`stock:chat`) instead of its terminal, from the transcript the window keeps (`Perch::set_chat`, as
//! the tab's terminal connection hands it over); the chat's messages that are not the agent's go out on the window's
//! connection (`Command::Exchange`); and switching the view to Terminal and back draws the same transcript again at
//! once, with no new request for it. A picture pasted with Cmd+V and a file dropped from Finder on the transcript are
//! staged with the core (`chatUpload`) and their staged paths go out with the next message (`agent.ui.prompt`), while
//! a text paste still pastes text. A message the person sent with a picture shows it in their bubble (the core staged
//! it; the window fetches it from the core's upload route) and opens it in the same lightbox as the composer's chip.
//! `PERCH_NATIVE_SHOT_DIR` saves the composer with its attachments, and the bubble with its picture.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    px, size, AppContext as _, ClipboardItem, ExternalPaths, FileDropEvent, HeadlessAppContext, Keystroke,
    Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput, Window, WindowHandle,
};
use std::cell::RefCell;
use std::rc::Rc;
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::{Command, Update};
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn message(value: Value) -> ServerMessage {
    serde_json::from_value(value).unwrap()
}

/// A Claude session `alpha` on this computer, whose core shows agents' conversations; the view is `chat_mode`.
fn state(chat_mode: &str) -> State {
    state_with(
        chat_mode,
        &["workspace.snapshot", "agent.ui.get", "agent.ui.options"],
    )
}

/// [`state`] with a core that advertises `capabilities`.
fn state_with(chat_mode: &str, capabilities: &[&str]) -> State {
    let mut state = State::default();
    state.connect();
    state.apply(&message(json!({
        "type": "server.info", "hostname": "studio", "isSsh": false, "platform": "macOS",
        "capabilities": capabilities})));
    state.apply(&message(json!({"type": "session.list", "sessions": [
        {"id": "alpha", "title": "alpha", "cwd": "/work", "createdAt": 0, "status": "idle",
         "hostId": "local", "cliProviderId": "claude", "cliStarted": true}]})));
    state.apply(&message(json!({"type": "settings.current", "settings": {"defaultCwd": null, "chatMode": chat_mode}})));
    state
}

fn transcript(tail: &str) -> Value {
    json!({"version": 1, "revision": 1, "pid": 1, "providerSessionId": "p", "cwd": "/work", "model": "claude-haiku-4-5",
        "running": false, "truncated": false,
        "messages": [
            {"id": "u0", "role": "user", "text": "What is in this folder?", "thinking": "", "tools": []},
            {"id": "a0", "role": "assistant", "text": format!("Two files: `a.rs` and `b.rs`.{tail}"), "thinking": "", "tools": []}],
        "transcript": {"blocks": [
            {"kind": "message", "id": "u0", "turn": "u0"},
            {"kind": "run", "id": "r0", "turn": "u0", "summary": "Ran 1 command", "calls": 1, "failed": 0,
             "steps": [{"id": "r0-1", "kind": "tool", "label": "Ran ls", "tool": {"state": "done", "output": "a.rs\nb.rs"}}]},
            {"kind": "message", "id": "a0", "turn": "u0"}]}})
}

struct Rig {
    cx: HeadlessAppContext,
    window: WindowHandle<Workspace>,
    asked: UnboundedReceiver<Command>,
}

impl Rig {
    fn ws<R>(
        &mut self,
        f: impl FnOnce(&mut Workspace, &mut Window, &mut gpui::Context<Workspace>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |ws, window, cx| f(ws, window, cx))
            .unwrap()
    }

    fn draw(&mut self) -> Vec<ProbeRecord> {
        for _ in 0..3 {
            self.cx.advance_clock(POLL);
            self.cx.run_until_parked();
            self.cx
                .update_window(self.window.into(), |_, window: &mut Window, cx| {
                    probe::clear();
                    window.refresh();
                    let _ = window.draw(cx);
                })
                .unwrap();
        }
        probe::records().into_values().collect()
    }

    fn count(&mut self, test_id: &str) -> usize {
        let suffix = format!(":{test_id}");
        self.draw()
            .iter()
            .filter(|r| r.name.ends_with(&suffix) || r.name == test_id)
            .count()
    }

    fn show(&mut self, state: State) {
        let model = state.model();
        self.ws(|ws, _, cx| {
            ws.sidebar()
                .update(cx, |sidebar, cx| sidebar.apply(Update::Model(model), cx))
        });
        self.draw();
    }

    fn feed(&mut self, snapshot: Value) {
        self.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat("alpha", "claude", snapshot);
            perch.flush(cx);
        });
        self.draw();
    }

    fn exchanged(&mut self) -> Vec<Value> {
        let mut out = vec![];
        while let Ok(command) = self.asked.try_recv() {
            if let Command::Exchange { frame, .. } = command {
                out.push(frame);
            }
        }
        out
    }

    fn find(&mut self, test_id: &str) -> Option<ProbeRecord> {
        let suffix = format!(":{test_id}");
        self.draw().into_iter().find(|r| r.name.ends_with(&suffix) || r.name == test_id)
    }

    fn input(&mut self, input: PlatformInput) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_event(input, cx);
            })
            .unwrap();
        self.draw();
    }

    fn click(&mut self, test_id: &str) {
        let at = self.find(test_id).unwrap_or_else(|| panic!("{test_id} is drawn")).bounds.center();
        let (button, modifiers) = (MouseButton::Left, Modifiers::default());
        self.input(PlatformInput::MouseDown(MouseDownEvent { button, position: at, modifiers, click_count: 1, first_mouse: false }));
        self.input(PlatformInput::MouseUp(MouseUpEvent { button, position: at, modifiers, click_count: 1 }));
    }

    fn press(&mut self, keys: &'static str) {
        let keystroke = Keystroke::parse(keys).unwrap();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.dispatch_keystroke(keystroke.clone(), cx);
            })
            .unwrap();
        self.draw();
    }

    fn shot(&mut self, name: &str) {
        let Some(dir) = std::env::var_os("PERCH_NATIVE_SHOT_DIR") else {
            return;
        };
        self.draw();
        let image = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, _| window.render_to_image().unwrap())
            .unwrap();
        image.save(std::path::Path::new(&dir).join(format!("{name}.png"))).unwrap();
    }

    /// The colour drawn at window point `at`.
    fn pixel(&mut self, at: gpui::Point<gpui::Pixels>) -> [u8; 3] {
        self.draw();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                let scale = window.scale_factor();
                let image = window.render_to_image().unwrap();
                let p = image.get_pixel((f32::from(at.x) * scale) as u32, (f32::from(at.y) * scale) as u32);
                [p[0], p[1], p[2]]
            })
            .unwrap()
    }

    fn error(&mut self) -> Option<String> {
        self.ws(|ws, _, cx| ws.screen_error("chat", cx))
    }
}

fn main() {
    let scratch: PathBuf =
        std::env::temp_dir().join(format!("perch-chat-window-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(scratch.join("home")).unwrap();
    std::env::set_var("HOME", scratch.join("home"));
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let (tx, asked) = unbounded();
    let model = state("ui").model();
    let window = cx
        .open_window(size(px(1000.), px(700.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(model, Some(tx), cx)
                    .with_core(|| Err(anyhow::anyhow!("no core in this test")))
            })
        })
        .unwrap();
    let workspace = window.entity(&cx).unwrap();
    cx.update(|cx| mods::start_in(scratch.join("native-mods"), &workspace, window.into(), cx));
    let mut rig = Rig { cx, window, asked };
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx)).unwrap();
    rig.draw();

    rig.feed(transcript(""));
    assert_eq!(rig.error(), None, "the chat draws within its budgets");
    assert_eq!(
        rig.count("copy-message"),
        2,
        "both messages are drawn, each with its Copy"
    );
    // The parity map names the composer's field `chat-composer` (`e2e/native-parity/named-elements.json`).
    assert_eq!(rig.count("chat-composer"), 1, "with its composer");
    assert_eq!(
        rig.exchanged(),
        Vec::<serde_json::Value>::new(),
        "drawing the transcript asks the core nothing"
    );

    // The view goes to Terminal and back: the transcript is the window's, drawn again at once.
    rig.show(state("cli"));
    assert_eq!(rig.count("copy-message"), 0, "the terminal is shown");
    rig.show(state("ui"));
    assert_eq!(
        rig.count("copy-message"),
        2,
        "the same transcript, with no wait for the core"
    );
    // A streamed line moves only the answer.
    rig.feed(transcript(" And a README."));
    assert_eq!(rig.error(), None);

    attachments(&mut rig, &scratch);
    picker(&mut rig, &scratch);
    message_pictures(&mut rig);
    terminal_drop(&mut rig);
    decisions(&mut rig);
    println!("chat window: ok");
    let _ = std::fs::remove_dir_all(&scratch);
}

/// Cmd+V of a picture and a file dropped on the transcript become attachment chips; Enter sends their staged paths
/// in the prompt, as the web's `withAttachmentPaths` does. A text paste types its text.
fn attachments(rig: &mut Rig, scratch: &std::path::Path) {
    let uploads = Rc::new(RefCell::new(Vec::<Value>::new()));
    let prompts = Rc::new(RefCell::new(Vec::<Value>::new()));
    let unanswered = Rc::new(RefCell::new(Vec::new()));
    let (seen_uploads, seen_prompts) = (uploads.clone(), prompts.clone());
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat_view("alpha", json!({"live": true, "controlling": true, "inputElsewhere": false,
            "canTakeControl": false, "taking": false, "exited": false, "lifecycle": null}));
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            if kind == "chat.upload" {
                seen_uploads.borrow_mut().push(args.clone());
                let name = std::path::Path::new(args["path"].as_str().unwrap()).file_name().unwrap().to_string_lossy().into_owned();
                let _ = tx.send(Ok(json!({"path": format!("/staged/alpha/{name}"), "name": name})));
            } else if args["type"] == "agent.ui.prompt" {
                seen_prompts.borrow_mut().push(args.clone());
                let _ = tx.send(Ok(json!({"type": "agent.ui.result", "requestId": args["requestId"], "accepted": true})));
            } else {
                unanswered.borrow_mut().push(tx);
            }
            rx
        }));
        perch.flush(cx);
    });
    rig.draw();
    rig.click("chat-composer");

    // Text on the clipboard pastes as text.
    rig.cx.update(|cx| cx.write_to_clipboard(ClipboardItem::new_string("look at these".into())));
    rig.press("cmd-v");
    assert_eq!(uploads.borrow().len(), 0, "a text paste attaches nothing");

    // A picture on the clipboard (a screenshot) is attached.
    let red = |size: u32, rgb: [u8; 3]| {
        let mut png = std::io::Cursor::new(Vec::new());
        image::RgbImage::from_pixel(size, size, image::Rgb(rgb)).write_to(&mut png, image::ImageFormat::Png).unwrap();
        png.into_inner()
    };
    let picture = gpui::Image::from_bytes(gpui::ImageFormat::Png, red(64, [220, 20, 20]));
    rig.cx.update(|cx| cx.write_to_clipboard(ClipboardItem::new_image(&picture)));
    rig.press("cmd-v");

    // Files dropped from Finder anywhere on the chat are attached too, right after a key (the keyboard was the last
    // input, which a drop must not need the pointer to move after): a text file and a picture.
    let notes = scratch.join("notes.txt");
    std::fs::write(&notes, "zebra-42").unwrap();
    let shot_png = scratch.join("shot.png");
    std::fs::write(&shot_png, red(64, [20, 20, 220])).unwrap();
    let on_transcript = rig.find("chat-list").expect("the transcript is drawn").bounds.center();
    rig.input(PlatformInput::FileDrop(FileDropEvent::Entered { position: on_transcript, paths: ExternalPaths(vec![notes.clone(), shot_png.clone()].into()) }));
    rig.input(PlatformInput::FileDrop(FileDropEvent::Pending { position: on_transcript }));
    rig.input(PlatformInput::FileDrop(FileDropEvent::Submit { position: on_transcript }));
    assert_eq!(rig.error(), None, "pasting and dropping keep the chat within its budgets");

    let sources: Vec<String> = uploads.borrow().iter().map(|u| u["path"].as_str().unwrap().to_string()).collect();
    assert_eq!(sources.len(), 3, "the pictures and the file were uploaded: {sources:?}");
    assert!(sources[0].ends_with("/image.png") && sources[0].contains(".data/chat/attachments"), "the picture is staged from its preview copy: {}", sources[0]);
    assert_eq!(sources[1..], [notes.to_string_lossy(), shot_png.to_string_lossy()], "dropped files are uploaded from where they are, in order");
    assert!(uploads.borrow().iter().all(|u| u["sessionId"] == "alpha"));
    assert_eq!(rig.count("native-cli-attachment-remove"), 3, "a chip for each above the composer, each removable");
    assert_eq!(rig.count("native-cli-attachment-preview"), 2, "each picture, pasted or dropped, is a thumbnail; the text file a chip");
    rig.shot("chat-attachments");

    // The thumbnails draw the pictures themselves, and one opens full size over the window until Escape.
    let tiles: Vec<_> = rig.draw().into_iter().filter(|r| r.name.ends_with(":native-cli-attachment-preview")).map(|r| r.bounds).collect();
    let mut tiles = tiles;
    tiles.sort_by(|a, b| f32::from(a.origin.x).total_cmp(&f32::from(b.origin.x)));
    assert_eq!(rig.pixel(tiles[0].center()), [220, 20, 20], "the pasted picture's thumbnail");
    assert_eq!(rig.pixel(tiles[1].center()), [20, 20, 220], "the dropped picture's thumbnail");
    let (button, modifiers) = (MouseButton::Left, Modifiers::default());
    let at = tiles[1].center();
    rig.input(PlatformInput::MouseDown(MouseDownEvent { button, position: at, modifiers, click_count: 1, first_mouse: false }));
    rig.input(PlatformInput::MouseUp(MouseUpEvent { button, position: at, modifiers, click_count: 1 }));
    let lightbox = rig.find("native-cli-image-preview").expect("the picture opens full size");
    assert_eq!(rig.pixel(lightbox.bounds.center()), [20, 20, 220], "the enlarged view draws the picture");
    rig.shot("chat-attachment-lightbox");
    rig.press("escape");
    assert_eq!(rig.count("native-cli-image-preview"), 0, "Escape closes it");
    assert_eq!(rig.count("native-cli-attachment-preview"), 2, "and the draft keeps its pictures");

    rig.click("chat-composer");
    rig.press("enter");
    let sent = prompts.borrow().clone();
    assert_eq!(sent.len(), 1, "Enter sends one message: {sent:#?}");
    assert_eq!(
        sent[0]["text"], "look at these\n/staged/alpha/image.png\n/staged/alpha/notes.txt\n/staged/alpha/shot.png",
        "the prompt carries the typed text and the staged paths, in order"
    );
    println!("chat attachments: ok");
}

/// The Add menu's "Add files or photos" opens the window's file picker, and what the person chooses is staged and
/// shown as a chip exactly as a dropped file is. The picker's answer is injected (`chat.pick`) so no panel opens; a
/// cancelled picker attaches nothing.
fn picker(rig: &mut Rig, scratch: &std::path::Path) {
    let chosen = Rc::new(RefCell::new(Vec::<String>::new()));
    let uploads = Rc::new(RefCell::new(Vec::<Value>::new()));
    let (answer, seen_uploads) = (chosen.clone(), uploads.clone());
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            if kind == "chat.pick" {
                let _ = tx.send(Ok(json!(answer.borrow().clone())));
            } else if kind == "chat.upload" {
                seen_uploads.borrow_mut().push(args.clone());
                let name = std::path::Path::new(args["path"].as_str().unwrap()).file_name().unwrap().to_string_lossy().into_owned();
                let _ = tx.send(Ok(json!({"path": format!("/staged/alpha/{name}"), "name": name})));
            }
            rx
        }));
        perch.flush(cx);
    });
    let before = rig.count("native-cli-attachment-remove");
    let report = scratch.join("report.pdf");
    std::fs::write(&report, "%PDF-1.4").unwrap();

    // Cancelled: the picker opened and nothing came back.
    rig.click("chat-add");
    rig.click("native-cli-add-attach");
    assert_eq!(rig.error(), None, "the picker opens from the menu without a script error");
    assert_eq!(uploads.borrow().len(), 0, "a cancelled picker stages nothing");
    assert_eq!(rig.count("native-cli-attachment-remove"), before);

    // A file chosen: staged from where it is, one chip for it.
    chosen.borrow_mut().push(report.to_string_lossy().into_owned());
    rig.click("chat-add");
    rig.click("native-cli-add-attach");
    assert_eq!(rig.error(), None);
    let sources: Vec<String> = uploads.borrow().iter().map(|u| u["path"].as_str().unwrap().to_string()).collect();
    assert_eq!(sources, [report.to_string_lossy()], "the chosen file is uploaded from where it is, as a dropped one is");
    assert_eq!(uploads.borrow()[0]["sessionId"], "alpha");
    assert_eq!(rig.count("native-cli-attachment-remove"), before + 1, "and shows as a chip above the composer");
    println!("chat picker: ok");
}

/// What the chat's terminal says of itself (`TerminalView::chat_view`): attached and typing, or `down`.
fn view(live: bool, down: bool) -> Value {
    json!({"live": live, "controlling": live, "inputElsewhere": false, "canTakeControl": false, "taking": false,
        "exited": false, "down": down, "lifecycle": null})
}

/// The agent's terminal connection drops while the window's stays up: the transcript stays, the chat says it is
/// reconnecting (`native-cli-now`'s alert) until the terminal is attached again, and nothing is shown as Ready.
fn terminal_drop(rig: &mut Rig) {
    rig.show(state("ui"));
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat_view("alpha", view(true, false));
        perch.flush(cx);
    });
    rig.feed(transcript(""));
    assert_eq!(
        rig.count("chat-now"),
        0,
        "an attached CLI at rest says nothing"
    );
    let set = |rig: &mut Rig, view: Value| {
        rig.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_chat_view("alpha", view);
            perch.flush(cx);
        });
        rig.draw();
    };
    set(rig, view(false, true));
    assert_eq!(rig.error(), None);
    assert_eq!(
        rig.count("chat-now"),
        1,
        "the terminal alone dropped: the chat says it is reconnecting"
    );
    assert_eq!(
        rig.count("copy-message"),
        2,
        "the transcript stays while it is"
    );
    set(rig, view(true, false));
    assert_eq!(rig.count("chat-now"), 0, "attached again: nothing to say");
    assert_eq!(rig.count("copy-message"), 2, "the same transcript");
    println!("chat terminal drop: ok");
}

/// The Pending decisions chip follows the core's broadcasts after the chat is open: a lead's suggestion and a held
/// message arrive, and go when they are answered elsewhere, with no remount.
fn decisions(rig: &mut Rig) {
    let cards = Rc::new(RefCell::new(json!([])));
    let held = Rc::new(RefCell::new(json!([])));
    let unanswered = Rc::new(RefCell::new(Vec::new()));
    let (seen_cards, seen_held) = (cards.clone(), held.clone());
    rig.show(state_with(
        "ui",
        &[
            "workspace.snapshot",
            "agent.ui.get",
            "agent.ui.options",
            "suggestions.v1",
            "inbound.v1",
        ],
    ));
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat_view("alpha", view(true, false));
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            match (kind, args["type"].as_str()) {
                ("chat.exchange", Some("suggestions.get")) => {
                    let _ = tx.send(Ok(json!({"type": "suggestions.state", "sessionId": "alpha", "cards": seen_cards.borrow().clone()})));
                }
                ("chat.exchange", Some("inbound.get")) => {
                    let _ = tx.send(Ok(json!({"type": "inbound.state", "sessionId": "alpha", "mode": "hold", "held": seen_held.borrow().clone()})));
                }
                _ => unanswered.borrow_mut().push(tx),
            }
            rx
        }));
        perch.flush(cx);
    });
    rig.feed(transcript(""));
    rig.draw();
    assert_eq!(
        rig.count("chat-decisions-chip"),
        0,
        "nothing waits when the chat opens"
    );

    let card = |state: &str| json!([{"id": "c1", "items": [{"id": "s1", "state": state}]}]);
    *cards.borrow_mut() = card("pending");
    rig.ws(|ws, _, cx| ws.on_suggestions_changed("alpha", cx));
    rig.draw();
    assert_eq!(
        rig.count("chat-decisions-chip"),
        1,
        "a suggestion the lead made after the chat opened shows"
    );
    *cards.borrow_mut() = card("dismissed");
    rig.ws(|ws, _, cx| ws.on_suggestions_changed("alpha", cx));
    rig.draw();
    assert_eq!(
        rig.count("chat-decisions-chip"),
        0,
        "and goes when it is answered elsewhere"
    );

    *held.borrow_mut() = json!([{"id": "m1"}]);
    rig.ws(|ws, _, cx| ws.on_inbound_changed("alpha", cx));
    rig.draw();
    assert_eq!(
        rig.count("chat-decisions-chip"),
        1,
        "a message another session sent shows"
    );
    *held.borrow_mut() = json!([]);
    rig.ws(|ws, _, cx| ws.on_inbound_changed("alpha", cx));
    rig.draw();
    assert_eq!(
        rig.count("chat-decisions-chip"),
        0,
        "and goes when it is delivered or discarded"
    );
    assert_eq!(rig.error(), None);
    println!("chat decisions: ok");
}

/// A PNG of one colour, `size` pixels square.
fn solid(size: u32, rgb: [u8; 3]) -> Vec<u8> {
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(size, size, image::Rgb(rgb))
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    png.into_inner()
}

/// A person's message sent with a picture shows the picture in its bubble: the core names the staged file
/// (`attachments`), the window fetches it from the core's upload route into the chat's own data folder, and the
/// thumbnail is drawn from that copy; a click opens the lightbox. A picture the core no longer has is its name. The
/// picture arrives in one render of its own component, and drawing the chat again fetches nothing and runs no script.
fn message_pictures(rig: &mut Rig) {
    let fetched = Rc::new(RefCell::new(Vec::<String>::new()));
    let seen = fetched.clone();
    let unanswered = Rc::new(RefCell::new(Vec::new()));
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            if kind == "chat.picture" {
                let path = args["path"].as_str().unwrap().to_string();
                seen.borrow_mut().push(path.clone());
                if path.ends_with("/gone.png") {
                    let _ = tx.send(Err("no such staged picture (404)".to_string()));
                } else {
                    // What the core serves: the staged picture, kept where the screen may read it.
                    let folder = std::path::Path::new(args["previews"].as_str().unwrap())
                        .join("staged-test");
                    std::fs::create_dir_all(&folder).unwrap();
                    let file = folder.join("image.png");
                    std::fs::write(&file, solid(64, [220, 20, 20])).unwrap();
                    let _ = tx.send(Ok(json!(file.to_string_lossy())));
                }
            } else {
                unanswered.borrow_mut().push(tx);
            }
            rx
        }));
        perch.flush(cx);
    });
    let sent = |text: &str, attachments: Value| {
        let mut snapshot = transcript("");
        snapshot["messages"][0]["text"] = json!(text);
        if !attachments.is_null() {
            snapshot["messages"][0]["attachments"] = attachments;
        }
        snapshot
    };

    // What the core sent before: the CLI's own words for a picture.
    rig.feed(sent(
        "[Image #1]What colour is it?\n[attachment in CLI]",
        Value::Null,
    ));
    assert_eq!(
        rig.count("chat-message-picture"),
        0,
        "a message with no known picture draws none"
    );
    rig.shot("before-chat-picture-text");

    // After: the core names the picture it matched to the message.
    let metrics = |rig: &mut Rig| rig.cx.update(|cx| cx.global::<WindowMods>().host.metrics());
    let before = metrics(rig);
    let picture = json!([{"path": "/staged/alpha/image.png", "name": "image.png"}]);
    rig.feed(sent("What colour is it?", picture.clone()));
    let spent = metrics(rig).since(&before);
    assert_eq!(
        rig.error(),
        None,
        "a picture draws within the chat's budgets"
    );
    assert_eq!(
        fetched.borrow().clone(),
        ["/staged/alpha/image.png"],
        "the picture was fetched from the core once"
    );
    assert_eq!(
        rig.count("chat-message-picture"),
        1,
        "the bubble has a thumbnail"
    );
    let thumb = rig.find("chat-message-picture").unwrap().bounds;
    assert_eq!(
        rig.pixel(thumb.center()),
        [220, 20, 20],
        "the thumbnail draws the sent picture"
    );
    assert!(
        spent.script_renders() <= 3,
        "the transcript's new message and the picture arriving cost {} script renders",
        spent.script_renders()
    );
    rig.shot("after-chat-picture-bubble");

    // The same lightbox as the composer's chip.
    rig.click("chat-message-picture");
    let lightbox = rig
        .find("native-cli-image-preview")
        .expect("the picture opens full size");
    assert_eq!(
        rig.pixel(lightbox.bounds.center()),
        [220, 20, 20],
        "the enlarged view draws the picture"
    );
    rig.shot("after-chat-picture-lightbox");
    rig.press("escape");
    assert_eq!(rig.count("native-cli-image-preview"), 0, "Escape closes it");

    // The chat reopened (Terminal and back): the picture is there at once, with no new fetch and no script render
    // for it beyond the transcript's own redraw.
    let reopen = |rig: &mut Rig| {
        rig.show(state("cli"));
        assert_eq!(
            rig.count("chat-message-picture"),
            0,
            "the terminal is shown"
        );
        let before = metrics(rig);
        rig.show(state("ui"));
        metrics(rig).since(&before).script_renders()
    };
    rig.feed(sent("What colour is it?", Value::Null));
    let plain = reopen(rig);
    rig.feed(sent("What colour is it?", picture));
    let with_picture = reopen(rig);
    assert_eq!(
        fetched.borrow().len(),
        1,
        "the copy is kept: no second fetch"
    );
    let thumb = rig
        .find("chat-message-picture")
        .expect("the thumbnail is drawn again")
        .bounds;
    assert_eq!(rig.pixel(thumb.center()), [220, 20, 20]);
    assert!(
        with_picture <= plain,
        "a picture costs the reopened chat no script render of its own: {with_picture} against {plain} without it"
    );

    // A picture the core no longer has is only its name; the message and its text stay.
    rig.feed(sent(
        "What colour is it?",
        json!([{"path": "/staged/alpha/gone.png", "name": "gone.png"}]),
    ));
    assert_eq!(rig.error(), None);
    assert_eq!(
        rig.count("chat-message-picture-missing"),
        1,
        "the name stands where the picture was"
    );
    assert_eq!(
        rig.count("chat-message-picture"),
        0,
        "no thumbnail for a picture that is gone"
    );
    assert_eq!(
        rig.count("copy-message"),
        2,
        "both messages are still drawn"
    );
    println!("chat message pictures: ok");
}
