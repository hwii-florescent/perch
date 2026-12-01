//! The stock chat in a real window, offscreen and with no core: an agent tab whose computer's view is Chat draws the
//! web's own chat (`stock:chat`) instead of its terminal, from the transcript the window keeps (`Perch::set_chat`, as
//! the tab's terminal connection hands it over); the chat's messages that are not the agent's go out on the window's
//! connection (`Command::Exchange`); and switching the view to Terminal and back draws the same transcript again at
//! once, with no new request for it. A picture pasted with Cmd+V and a file dropped from Finder on the transcript are
//! staged with the core (`chatUpload`) and their staged paths go out with the next message (`agent.ui.prompt`), while
//! a text paste still pastes text. A message the person sent with a picture shows it in their bubble (the core staged
//! it; the window fetches it from the core's upload route) and opens it in the same lightbox as the composer's chip.
//! An agent's `perch-ui` block is drawn as the web's `PerchUi` between the Markdown around it, and one that does not
//! parse is the code card it is.
//! `PERCH_NATIVE_SHOT_DIR` saves the composer with its attachments, the bubble with its picture, and the block.

use futures::channel::mpsc::{unbounded, UnboundedReceiver};
use gpui::{
    px, size, AppContext as _, ClipboardItem, ExternalPaths, FileDropEvent, HeadlessAppContext,
    Keystroke, Modifiers, MouseButton, MouseDownEvent, MouseUpEvent, PlatformInput, Window,
    WindowHandle,
};
use gpui_shell::probe::{self, ProbeRecord};
use perch_core::protocol::ServerMessage;
use perch_native::client::{Command, Update};
use perch_native::mods::{self, WindowMods, POLL};
use perch_native::sidebar::State;
use perch_native::ui::Workspace;
use serde_json::{json, Value};
use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;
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
        self.draw()
            .into_iter()
            .find(|r| r.name.ends_with(&suffix) || r.name == test_id)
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
        let at = self
            .find(test_id)
            .unwrap_or_else(|| panic!("{test_id} is drawn"))
            .bounds
            .center();
        let (button, modifiers) = (MouseButton::Left, Modifiers::default());
        self.input(PlatformInput::MouseDown(MouseDownEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
            first_mouse: false,
        }));
        self.input(PlatformInput::MouseUp(MouseUpEvent {
            button,
            position: at,
            modifiers,
            click_count: 1,
        }));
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
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.render_to_image().unwrap()
            })
            .unwrap();
        image
            .save(std::path::Path::new(&dir).join(format!("{name}.png")))
            .unwrap();
    }

    /// The colour drawn at window point `at`.
    fn pixel(&mut self, at: gpui::Point<gpui::Pixels>) -> [u8; 3] {
        self.draw();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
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
    perch_ui_blocks(&mut rig);

    attachments(&mut rig, &scratch);
    picker(&mut rig, &scratch);
    message_pictures(&mut rig);
    chat_visuals(&mut rig);
    composer_grows(&mut rig);
    wide_picture_chip(&mut rig);
    add_menu_one_active_row(&mut rig);
    terminal_drop(&mut rig);
    decisions(&mut rig);
    println!("chat window: ok");
    let _ = std::fs::remove_dir_all(&scratch);
}

/// An agent's `perch-ui` block is lifted out of its Markdown and drawn as the web's `PerchUi`: a stats tile shows its
/// label and value as text, the Markdown before and after it is in the engine, and no code card holds the block. A
/// block that does not parse stays in the Markdown, as the code card it is.
fn perch_ui_blocks(rig: &mut Rig) {
    let held = perch_native::files::markdown::documents;
    let stats = r#"{"type":"stats","items":[{"label":"Tests","value":"42"}]}"#;
    rig.feed(transcript(&format!(
        "\n\n```perch-ui\n{stats}\n```\n\nAll green."
    )));
    assert_eq!(
        rig.error(),
        None,
        "the block draws within the chat's budgets"
    );
    rig.shot("chat-perch-ui");
    // `chat-ui` and `chat-ui-stat` are the block's and a tile's parity names (`named-elements.json`).
    assert_eq!(rig.count("chat-ui"), 1, "the block is drawn as elements");
    let tile = rig.find("chat-ui-stat").expect("its stats tile is drawn");
    let background = tile.background.expect("the tile has its own fill");
    // The label and the value are text in the tile: pixels other than its fill, on two lines.
    rig.draw();
    let ink = rig
        .cx
        .update_window(rig.window.into(), |_, window: &mut Window, _| {
            let scale = window.scale_factor();
            let image = window.render_to_image().unwrap();
            let fill = background.to_rgb();
            let fill = [fill.r, fill.g, fill.b].map(|c| (c * 255.).round() as i32);
            // Inside its rounded corners, so only what is drawn on the fill counts.
            let inset = tile
                .corner_radii
                .iter()
                .map(|r| f32::from(*r))
                .fold(0., f32::max)
                * scale
                + 2.;
            let b = tile.bounds;
            let device = |v: gpui::Pixels| f32::from(v) * scale;
            // Within the window's picture, should the tile reach past it.
            let (x0, x1) = (
                (device(b.origin.x) + inset) as u32,
                ((device(b.right()) - inset) as u32).min(image.width()),
            );
            let (y0, y1) = (
                (device(b.origin.y) + inset) as u32,
                ((device(b.bottom()) - inset) as u32).min(image.height()),
            );
            let mut rows = std::collections::BTreeSet::new();
            for y in y0..y1 {
                for x in x0..x1 {
                    let p = image.get_pixel(x, y);
                    if (0..3).any(|i| (p[i] as i32 - fill[i]).abs() > 40) {
                        rows.insert(y);
                    }
                }
            }
            rows.len()
        })
        .unwrap();
    // About 28 rows for the value alone and 16 for the label, at the test's scale.
    assert!(
        ink > 32,
        "the tile's label and value are drawn as text ({ink} pixel rows of ink)"
    );
    let documents = held();
    assert!(
        documents
            .iter()
            .all(|d| !d.contains("perch-ui") && !d.contains("Tests")),
        "no code card holds the block: {documents:?}"
    );
    assert!(
        documents.iter().any(|d| d.contains("Two files"))
            && documents.iter().any(|d| d.trim() == "All green."),
        "the Markdown before and after the block is in the engine: {documents:?}"
    );

    // A block that does not parse is the code it is, in the message's one Markdown slot.
    let invalid = "\n\n```perch-ui\n{\"type\":\n```";
    rig.feed(transcript(invalid));
    assert_eq!(rig.error(), None);
    assert_eq!(
        rig.count("chat-ui"),
        0,
        "an invalid block is not drawn as one"
    );
    let documents = held();
    assert!(
        documents
            .iter()
            .any(|d| d.contains("Two files") && d.contains("```perch-ui\n{\"type\":")),
        "an invalid block stays in the Markdown as its code card: {documents:?}"
    );
    wide_table_and_bars(rig);
    streamed_block(rig);
    rig.feed(transcript(" And a README."));
    println!("chat perch-ui blocks: ok");
}

/// Every element named `test_id` (the first is `test_id`, the next `test_id@1` and on), laid out, in the order they
/// are drawn on the screen (top to bottom, left to right).
fn boxes(rig: &mut Rig, test_id: &str) -> Vec<gpui::Bounds<gpui::Pixels>> {
    let next = format!("{test_id}@");
    let mut boxes: Vec<_> = rig
        .draw()
        .into_iter()
        .filter(|r| r.name == test_id || r.name.starts_with(&next))
        .map(|r| r.bounds)
        .collect();
    boxes.sort_by(|a, b| {
        (f32::from(a.origin.y), f32::from(a.origin.x))
            .partial_cmp(&(f32::from(b.origin.y), f32::from(b.origin.x)))
            .unwrap()
    });
    boxes
}

/// A table wider than the message keeps every column readable and scrolls sideways inside its block, as on the web
/// (20 columns need more than a phone's width for their padding alone); a bar's fill is as wide as its value's share.
fn wide_table_and_bars(rig: &mut Rig) {
    let columns: Vec<String> = (0..20).map(|c| format!("Column {c}")).collect();
    let row: Vec<String> = (0..20).map(|c| format!("cell {c}")).collect();
    let blocks = json!([
        {"type": "table", "columns": columns, "rows": [row]},
        {"type": "bars", "items": [{"label": "a", "value": 2}, {"label": "b", "value": 1}]},
    ]);
    rig.feed(transcript(&format!("\n\n```perch-ui\n{blocks}\n```")));
    assert_eq!(rig.error(), None);
    let cells = boxes(rig, "chat-ui-cell");
    assert_eq!(cells.len(), 20, "one row of 20 cells");
    // A column's least width is 4.8em of its text and 1.5rem of padding: about 80 px here, never its padding alone.
    for (c, cell) in cells.iter().enumerate() {
        assert!(
            f32::from(cell.size.width) >= 60.,
            "column {c} is readable: {cell:?}"
        );
    }
    let table = rig.find("chat-ui-table").expect("the table's block").bounds;
    let (first, last) = (cells[0], *cells.last().unwrap());
    assert!(
        last.right() > table.right() && f32::from(table.right()) <= 1000.,
        "the row is wider than its block, which stays in the window: {table:?}, last cell {last:?}"
    );
    // A wheel step sideways over the table scrolls it, and only it.
    rig.input(PlatformInput::Scroll(gpui::ScrollEvent {
        position: table.center(),
        delta: gpui::ScrollDelta::Pixels(gpui::point(px(-300.), px(0.))),
        ..Default::default()
    }));
    let scrolled = boxes(rig, "chat-ui-cell");
    let moved = f32::from(first.origin.x) - f32::from(scrolled[0].origin.x);
    assert!(
        moved > 100.,
        "the table scrolled sideways inside its block ({moved} px)"
    );
    assert_eq!(
        rig.find("chat-ui-table").unwrap().bounds,
        table,
        "the block itself stays where it was"
    );
    let fills = boxes(rig, "chat-ui-bar-fill");
    assert_eq!(fills.len(), 2, "a fill per bar");
    let (a, b) = (
        f32::from(fills[0].size.width),
        f32::from(fills[1].size.width),
    );
    assert!(
        a > 50. && (b - a / 2.).abs() <= 1.,
        "each fill is its value's share of the largest: {a} and {b}"
    );
}

/// While the message streams (its block is `live`), a fence whose JSON already parses stays the code it is until it
/// closes, as the web shows it; then it is drawn as the block.
fn streamed_block(rig: &mut Rig) {
    let held = perch_native::files::markdown::documents;
    let live = |tail: &str| {
        let mut snapshot = transcript(tail);
        snapshot["running"] = json!(true);
        let blocks = snapshot["transcript"]["blocks"].as_array_mut().unwrap();
        blocks.last_mut().unwrap()["live"] = json!(true);
        snapshot
    };
    let open = "\n\n```perch-ui\n{\"type\":\"callout\",\"text\":\"Saved\"}";
    rig.feed(live(open));
    assert_eq!(rig.error(), None);
    assert_eq!(
        rig.count("chat-ui"),
        0,
        "an open fence is not drawn as a block while it streams"
    );
    assert!(
        held()
            .iter()
            .any(|d| d.contains("```perch-ui\n{\"type\":\"callout\"")),
        "it is the code it is: {:?}",
        held()
    );
    rig.feed(live(&format!("{open}\n```")));
    assert_eq!(rig.count("chat-ui"), 1, "drawn once its fence closes");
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
    rig.cx
        .update(|cx| cx.write_to_clipboard(ClipboardItem::new_string("look at these".into())));
    rig.press("cmd-v");
    assert_eq!(uploads.borrow().len(), 0, "a text paste attaches nothing");

    // A picture on the clipboard (a screenshot) is attached.
    let red = |size: u32, rgb: [u8; 3]| {
        let mut png = std::io::Cursor::new(Vec::new());
        image::RgbImage::from_pixel(size, size, image::Rgb(rgb))
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        png.into_inner()
    };
    let picture = gpui::Image::from_bytes(gpui::ImageFormat::Png, red(64, [220, 20, 20]));
    rig.cx
        .update(|cx| cx.write_to_clipboard(ClipboardItem::new_image(&picture)));
    rig.press("cmd-v");

    // Files dropped from Finder anywhere on the chat are attached too, right after a key (the keyboard was the last
    // input, which a drop must not need the pointer to move after): a text file and a picture.
    let notes = scratch.join("notes.txt");
    std::fs::write(&notes, "zebra-42").unwrap();
    let shot_png = scratch.join("shot.png");
    std::fs::write(&shot_png, red(64, [20, 20, 220])).unwrap();
    let on_transcript = rig
        .find("chat-list")
        .expect("the transcript is drawn")
        .bounds
        .center();
    rig.input(PlatformInput::FileDrop(FileDropEvent::Entered {
        position: on_transcript,
        paths: ExternalPaths(vec![notes.clone(), shot_png.clone()].into()),
    }));
    rig.input(PlatformInput::FileDrop(FileDropEvent::Pending {
        position: on_transcript,
    }));
    rig.input(PlatformInput::FileDrop(FileDropEvent::Submit {
        position: on_transcript,
    }));
    assert_eq!(
        rig.error(),
        None,
        "pasting and dropping keep the chat within its budgets"
    );

    let sources: Vec<String> = uploads
        .borrow()
        .iter()
        .map(|u| u["path"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(
        sources.len(),
        3,
        "the pictures and the file were uploaded: {sources:?}"
    );
    assert!(
        sources[0].ends_with("/image.png") && sources[0].contains(".data/chat/attachments"),
        "the picture is staged from its preview copy: {}",
        sources[0]
    );
    assert_eq!(
        sources[1..],
        [notes.to_string_lossy(), shot_png.to_string_lossy()],
        "dropped files are uploaded from where they are, in order"
    );
    assert!(uploads.borrow().iter().all(|u| u["sessionId"] == "alpha"));
    assert_eq!(
        rig.count("native-cli-attachment-remove"),
        3,
        "a chip for each above the composer, each removable"
    );
    assert_eq!(
        rig.count("native-cli-attachment-preview"),
        2,
        "each picture, pasted or dropped, is a thumbnail; the text file a chip"
    );
    rig.shot("chat-attachments");

    // The thumbnails draw the pictures themselves, and one opens full size over the window until Escape.
    let tiles: Vec<_> = rig
        .draw()
        .into_iter()
        .filter(|r| r.name.ends_with(":native-cli-attachment-preview"))
        .map(|r| r.bounds)
        .collect();
    let mut tiles = tiles;
    tiles.sort_by(|a, b| f32::from(a.origin.x).total_cmp(&f32::from(b.origin.x)));
    assert_eq!(
        rig.pixel(tiles[0].center()),
        [220, 20, 20],
        "the pasted picture's thumbnail"
    );
    assert_eq!(
        rig.pixel(tiles[1].center()),
        [20, 20, 220],
        "the dropped picture's thumbnail"
    );
    let (button, modifiers) = (MouseButton::Left, Modifiers::default());
    let at = tiles[1].center();
    rig.input(PlatformInput::MouseDown(MouseDownEvent {
        button,
        position: at,
        modifiers,
        click_count: 1,
        first_mouse: false,
    }));
    rig.input(PlatformInput::MouseUp(MouseUpEvent {
        button,
        position: at,
        modifiers,
        click_count: 1,
    }));
    let lightbox = rig
        .find("native-cli-image-preview")
        .expect("the picture opens full size");
    assert_eq!(
        rig.pixel(lightbox.bounds.center()),
        [20, 20, 220],
        "the enlarged view draws the picture"
    );
    rig.shot("chat-attachment-lightbox");
    rig.press("escape");
    assert_eq!(rig.count("native-cli-image-preview"), 0, "Escape closes it");
    assert_eq!(
        rig.count("native-cli-attachment-preview"),
        2,
        "and the draft keeps its pictures"
    );

    rig.click("chat-composer");
    rig.press("enter");
    let sent = prompts.borrow().clone();
    assert_eq!(sent.len(), 1, "Enter sends one message: {sent:#?}");
    assert_eq!(
        sent[0]["text"],
        "look at these\n/staged/alpha/image.png\n/staged/alpha/notes.txt\n/staged/alpha/shot.png",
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
                let name = std::path::Path::new(args["path"].as_str().unwrap())
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned();
                let _ = tx.send(Ok(
                    json!({"path": format!("/staged/alpha/{name}"), "name": name}),
                ));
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
    rig.click("chat-add-item:attach");
    assert_eq!(
        rig.error(),
        None,
        "the picker opens from the menu without a script error"
    );
    assert_eq!(
        uploads.borrow().len(),
        0,
        "a cancelled picker stages nothing"
    );
    assert_eq!(rig.count("native-cli-attachment-remove"), before);

    // A file chosen: staged from where it is, one chip for it.
    chosen
        .borrow_mut()
        .push(report.to_string_lossy().into_owned());
    rig.click("chat-add");
    rig.click("chat-add-item:attach");
    assert_eq!(rig.error(), None);
    let sources: Vec<String> = uploads
        .borrow()
        .iter()
        .map(|u| u["path"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(
        sources,
        [report.to_string_lossy()],
        "the chosen file is uploaded from where it is, as a dropped one is"
    );
    assert_eq!(uploads.borrow()[0]["sessionId"], "alpha");
    assert_eq!(
        rig.count("native-cli-attachment-remove"),
        before + 1,
        "and shows as a chip above the composer"
    );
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

/// Reads a visual's bytes as the core would serve them, and remembers every read: of a visual, by id, and of any file.
struct Visuals {
    svg: Vec<u8>,
    seen: std::sync::Mutex<Vec<String>>,
}

impl perch_native::files::media::Fetch for Visuals {
    fn fetch(&self, _: &str, path: &str, _: u64) -> anyhow::Result<Vec<u8>> {
        self.seen.lock().unwrap().push(format!("file {path}"));
        anyhow::bail!("not a visual")
    }
    fn fetch_visual(&self, id: &str, _: u64) -> anyhow::Result<Vec<u8>> {
        self.seen.lock().unwrap().push(format!("visual {id}"));
        Ok(self.svg.clone())
    }
}

/// A picture an agent showed (`perch show`) is drawn after the block it names, from the core's copy (`visual?id=`) and
/// nothing else: an SVG's script does not run and the web picture it names is never asked for. A page is a card whose
/// Open puts it in a tab of its own (`visual.open`). A kind the chat does not know is a quiet row. The decoded picture
/// is let go when the chat is.
fn chat_visuals(rig: &mut Rig) {
    // Where the SVG's own picture would be fetched from, if anything fetched it.
    let watch = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    watch.set_nonblocking(true).unwrap();
    // And a picture on this computer drawn over the chart, if the renderer read the files an SVG names.
    let red = std::env::temp_dir().join(format!("perch-chat-visual-{}.png", std::process::id()));
    image::RgbaImage::from_pixel(4, 4, image::Rgba([255, 0, 0, 255]))
        .save(&red)
        .unwrap();
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><script>document.title="ran"</script><image href="http://127.0.0.1:{}/x.png" width="300" height="150"/><rect width="300" height="150" fill="rgb(20,160,40)"/><image href="{}" width="300" height="150"/></svg>"#,
        watch.local_addr().unwrap().port(),
        red.display()
    );
    let visuals = Arc::new(Visuals {
        svg: svg.into_bytes(),
        seen: Default::default(),
    });
    rig.cx
        .update(|cx| cx.global::<WindowMods>().perch.set_fetch(visuals.clone()));
    let mut snapshot = transcript("");
    snapshot["transcript"]["visuals"] = json!([
        {"id": "v1", "after": "r0", "kind": "svg", "title": "Latency by region", "width": 300, "height": 150},
        {"id": "v2", "after": "a0", "kind": "html", "title": "Latency report"},
        {"id": "v3", "after": "a0", "kind": "video", "title": "A later kind"}]);
    rig.feed(snapshot);
    assert_eq!(
        rig.error(),
        None,
        "a visual draws within the chat's budgets"
    );
    assert_eq!(rig.count("chat-visual-open"), 1, "the known kind is drawn");
    assert_eq!(
        rig.count("chat-visual-unknown"),
        1,
        "the unknown kind is a quiet row, and only it: a page is a card"
    );
    assert!(
        perch_native::mods::chat_visuals::is_ready("v1"),
        "the picture was fetched and decoded"
    );
    let picture = rig.find("chat-visual-open").unwrap().bounds;
    assert_eq!(
        rig.pixel(picture.center()),
        [20, 160, 40],
        "the SVG is drawn in its box, with no file it names read"
    );
    let _ = std::fs::remove_file(&red);
    rig.shot("after-chat-visual");
    // A page is a card, not the unknown kind's row (counted above: only the video is one); its Open is offered where
    // the session has a Workspace to open it in, and this one has none.
    assert_eq!(rig.count("chat-visual-page-open"), 0);
    assert_eq!(
        visuals.seen.lock().unwrap().clone(),
        ["visual v1"],
        "only the core's copy was read, once"
    );
    assert!(
        matches!(watch.accept(), Err(e) if e.kind() == std::io::ErrorKind::WouldBlock),
        "the SVG's web picture was never fetched"
    );

    // What Open runs puts the page in a tab of this window (where WebKit would draw it), and closing it closes it.
    rig.ws(|ws, window, cx| {
        let open = json!({"workspaceId": "w1", "id": "v2", "title": "Latency report", "sessionId": "alpha"});
        ws.run_command("visual.open", Some(&open), window, cx)
    })
    .unwrap();
    rig.draw();
    let page = perch_native::browser::visual::tab_id("w1", "v2");
    assert!(
        rig.ws(|ws, _, _| ws.tabs().contains(&page)),
        "Open put the page in a tab"
    );
    rig.ws(|ws, window, cx| ws.run_command("tabs.close", Some(&json!({ "id": page })), window, cx))
        .unwrap();
    assert!(!rig.ws(|ws, _, _| ws.tabs().contains(&page)));
    rig.ws(|ws, _, cx| ws.show_session("alpha", cx)).unwrap();
    rig.show(state("ui"));
    // The chat goes (Terminal): the decoded picture goes with it.
    rig.show(state("cli"));
    assert_eq!(rig.count("chat-visual-open"), 0);
    assert_eq!(
        perch_native::mods::chat_visuals::ready_count(),
        0,
        "unmounting let the picture go"
    );
    rig.show(state("ui"));
    rig.feed(transcript(""));
    println!("chat visuals: ok");
}

/// An asker that stages uploads and accepts prompts, for the composer tests below; every prompt it sees is returned.
fn accepting(rig: &mut Rig) -> Rc<RefCell<Vec<Value>>> {
    let prompts = Rc::new(RefCell::new(Vec::<Value>::new()));
    let seen = prompts.clone();
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_chat_view("alpha", view(true, false));
        perch.set_asker(Rc::new(move |kind: &str, args: &Value| {
            let (tx, rx) = futures::channel::oneshot::channel();
            if kind == "chat.upload" {
                let name = std::path::Path::new(args["path"].as_str().unwrap()).file_name().unwrap().to_string_lossy().into_owned();
                let _ = tx.send(Ok(json!({"path": format!("/staged/alpha/{name}"), "name": name})));
            } else if args["type"] == "agent.ui.prompt" {
                seen.borrow_mut().push(args.clone());
                let _ = tx.send(Ok(json!({"type": "agent.ui.result", "requestId": args["requestId"], "sessionId": args["sessionId"], "accepted": true})));
            } else {
                std::mem::forget(tx);
            }
            rx
        }));
        perch.flush(cx);
    });
    rig.draw();
    prompts
}

/// Empties the composer (its text and its attachments), as a person would, and leaves the keyboard in it.
fn bare_composer(rig: &mut Rig) {
    rig.click("chat-composer");
    rig.press("cmd-a");
    rig.press("backspace");
    while rig.count("native-cli-attachment-remove") > 0 {
        rig.click("native-cli-attachment-remove");
    }
    rig.click("chat-composer");
}

/// The composer's field is as tall as its text, as the web's is (`el.style.height = scrollHeight`): one line at rest,
/// five wrapped lines make it taller, a long draft stops at the web's `max-h-[30vh]` and scrolls inside, and sending
/// brings it back to one line.
fn composer_grows(rig: &mut Rig) {
    let prompts = accepting(rig);
    let height = |rig: &mut Rig| {
        f32::from(
            rig.find("chat-composer")
                .expect("the composer is drawn")
                .bounds
                .size
                .height,
        )
    };
    bare_composer(rig);
    let rest = height(rig);
    let paste = |rig: &mut Rig, text: &str| {
        rig.click("chat-composer");
        rig.cx
            .update(|cx| cx.write_to_clipboard(ClipboardItem::new_string(text.into())));
        rig.press("cmd-v");
    };

    // About 450 characters in one paragraph: it wraps in the 46rem column to five or six lines.
    let five = "the composer wraps a long draft ".repeat(14);
    paste(rig, &five);
    assert_eq!(
        rig.error(),
        None,
        "a long draft draws within the chat's budgets"
    );
    let grown = height(rig);
    rig.shot("chat-composer-five-lines");
    assert!(
        grown >= rest + 3.0 * 20.0,
        "five wrapped lines grow the field from {rest} px to at least three more lines: {grown} px"
    );
    let end = rig.find("chat-add").unwrap().bounds;
    assert!(
        f32::from(end.bottom()) <= 700.0,
        "the toolbar under it stays inside the window"
    );

    // A draft of many lines is capped at 30% of the window's height (30vh of 700 px), and the field scrolls inside.
    let many = (1..=30)
        .map(|n| format!("line {n}"))
        .collect::<Vec<_>>()
        .join("\n");
    paste(rig, &many);
    let capped = height(rig);
    rig.shot("chat-composer-capped");
    assert!(
        (capped - 210.0).abs() <= 1.0,
        "thirty lines stop at the web's max height (30vh = 210 px): {capped} px"
    );
    let end = rig.find("chat-add").unwrap().bounds;
    assert!(
        f32::from(end.bottom()) <= 700.0,
        "the toolbar under it stays inside the window"
    );

    // Sending empties the draft and the field shrinks back to one line.
    rig.press("enter");
    assert_eq!(prompts.borrow().len(), 1, "Enter sends the draft");
    // The draft goes once the transcript shows the message (the core's confirmation).
    let mut echoed = transcript("");
    let text = prompts.borrow()[0]["text"].clone();
    echoed["messages"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": "u1", "role": "user", "text": text, "thinking": "", "tools": []}));
    echoed["transcript"]["blocks"]
        .as_array_mut()
        .unwrap()
        .push(json!({"kind": "message", "id": "u1", "turn": "u1"}));
    echoed["revision"] = json!(2);
    rig.feed(echoed);
    rig.shot("chat-composer-after-send");
    let after = height(rig);
    assert!(
        (after - rest).abs() <= 1.0,
        "after sending the field is one line again: {after} px against {rest} px at rest"
    );
    println!("chat composer grows: ok");
}

/// A 16:9 screenshot pasted into the composer is the web's chip: 56 px square (`size-14`), the picture cropped to
/// fill it (`object-cover`, so its middle shows and no strip of the box is empty), with the remove button on its top
/// right corner.
fn wide_picture_chip(rig: &mut Rig) {
    accepting(rig);
    rig.click("chat-composer");
    // 160x90: green bands at both ends, red in the middle 90 columns, which is what a square crop of its middle keeps.
    let mut wide = image::RgbImage::from_pixel(160, 90, image::Rgb([20, 200, 20]));
    for x in 35..125 {
        for y in 0..90 {
            wide.put_pixel(x, y, image::Rgb([220, 20, 20]));
        }
    }
    let mut png = std::io::Cursor::new(Vec::new());
    wide.write_to(&mut png, image::ImageFormat::Png).unwrap();
    let picture = gpui::Image::from_bytes(gpui::ImageFormat::Png, png.into_inner());
    rig.cx
        .update(|cx| cx.write_to_clipboard(ClipboardItem::new_image(&picture)));
    rig.press("cmd-v");
    assert_eq!(rig.error(), None);
    rig.shot("chat-wide-picture-chip");
    let tile = rig
        .find("native-cli-attachment-preview")
        .expect("the picture is a thumbnail")
        .bounds;
    let (w, h) = (f32::from(tile.size.width), f32::from(tile.size.height));
    assert!(
        (w - 56.0).abs() <= 1.0 && (h - 56.0).abs() <= 1.0,
        "the chip is the web's 56 px square, not a strip: {w} x {h}"
    );
    for (label, at) in [
        ("top left", (4.0, 4.0)),
        ("right middle", (w - 5.0, h / 2.0)),
        ("bottom left", (4.0, h - 5.0)),
        ("bottom right", (w - 5.0, h - 5.0)),
        ("centre", (w / 2.0, h / 2.0)),
    ] {
        let point = gpui::point(tile.origin.x + px(at.0), tile.origin.y + px(at.1));
        let drawn = rig.pixel(point);
        assert!(
            drawn
                .iter()
                .zip([220i32, 20, 20])
                .all(|(d, w)| (i32::from(*d) - w).abs() <= 3),
            "the crop fills the chip: its {label} is the picture's middle, not {drawn:?}"
        );
    }
    let remove = rig
        .find("native-cli-attachment-remove")
        .expect("the chip has its remove button")
        .bounds
        .center();
    let corner = gpui::point(tile.right(), tile.top());
    assert!(
        f32::from((remove.x - corner.x).abs()) <= 8.0 && f32::from((remove.y - corner.y).abs()) <= 8.0,
        "the x sits on the thumbnail's top right corner: centre {remove:?} against corner {corner:?}"
    );
    // Remove it, as the person would, so the next case starts from a bare composer.
    rig.click("native-cli-attachment-remove");
    assert_eq!(rig.count("native-cli-attachment-preview"), 0);
    println!("chat wide picture chip: ok");
}

/// The `+` menu marks one row at a time, in both themes, as the web's does (`hover:` on a row, the keyboard's focus
/// ring only for keys): the pointer moves it, a row pressed and left behind by the pointer does not stay lit beside
/// the one under it, and an arrow key leaves the pointer's row the only one.
fn add_menu_one_active_row(rig: &mut Rig) {
    accepting(rig);
    for theme in ["perch", "catppuccin-latte"] {
        rig.cx.update(|cx| {
            let perch = cx.global::<WindowMods>().perch.clone();
            perch.set_theme(theme);
            perch.flush(cx);
        });
        bare_composer(rig);
        rig.click("chat-add");
        let rows = |rig: &mut Rig| {
            let attach = rig
                .find("chat-add-item:attach")
                .expect("the first row")
                .bounds;
            let slash = rig
                .find("chat-add-item:slash")
                .expect("the second row")
                .bounds;
            (attach, slash)
        };
        let (attach, slash) = rows(rig);
        // A row is lit when its fill is not the menu's own.
        let fill = |rig: &mut Rig, row: gpui::Bounds<gpui::Pixels>| {
            rig.pixel(gpui::point(row.origin.x + px(6.0), row.center().y))
        };
        let panel = rig.pixel(gpui::point(
            attach.origin.x + px(6.0),
            attach.origin.y - px(2.0),
        ));
        let lit = |rig: &mut Rig| {
            let (attach, slash) = rows(rig);
            (fill(rig, attach) != panel, fill(rig, slash) != panel)
        };
        let move_to = |rig: &mut Rig, at: gpui::Point<gpui::Pixels>| {
            rig.input(PlatformInput::MouseMove(gpui::MouseMoveEvent {
                position: at,
                pressed_button: None,
                modifiers: Modifiers::default(),
            }));
        };
        let (button, modifiers) = (MouseButton::Left, Modifiers::default());
        assert_eq!(
            lit(rig),
            (false, false),
            "{theme}: an opened menu marks no row until the pointer or a key does"
        );

        // The pointer over a row lights that row alone.
        move_to(rig, slash.center());
        rig.shot(&format!("chat-add-menu-hover-{theme}"));
        assert_eq!(
            lit(rig),
            (false, true),
            "{theme}: hover lights the row under the pointer alone"
        );

        // An arrow key does not add a second row: the keys belong to the composer, as in the web, and the pointer's mark
        // goes quiet until it moves again (the keyboard was the last input).
        rig.press("down");
        let (first, second) = lit(rig);
        assert!(
            !(first && second),
            "{theme}: after an arrow key at most one row is lit: first {first}, second {second}"
        );
        move_to(rig, attach.center());

        // A row pressed and then left by the pointer goes dark when the pointer is over another.
        rig.input(PlatformInput::MouseDown(MouseDownEvent {
            button,
            position: attach.center(),
            modifiers,
            click_count: 1,
            first_mouse: false,
        }));
        move_to(rig, slash.center());
        rig.shot(&format!("chat-add-menu-pressed-{theme}"));
        assert_eq!(
            lit(rig),
            (false, true),
            "{theme}: a pressed row the pointer left is not lit beside the row under it"
        );
        rig.input(PlatformInput::MouseUp(MouseUpEvent {
            button,
            position: slash.center(),
            modifiers,
            click_count: 1,
        }));
        rig.press("escape");
    }
    rig.cx.update(|cx| {
        let perch = cx.global::<WindowMods>().perch.clone();
        perch.set_theme("perch");
        perch.flush(cx);
    });
    println!("chat add menu: ok");
}
