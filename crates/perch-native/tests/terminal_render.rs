//! Renders the terminal view offscreen from the messages a core sends and checks what is drawn
//! and what the view asks of the core.
//!
//! GPUI's test platform draws through the real Metal renderer into a texture
//! (`Window::render_to_image`); no window is created, shown or focused. The core is a pair of
//! channels the test holds the far ends of. This is its own binary with a custom `main`, as Zed's
//! headless tests are, so AppKit runs on the main thread.

use futures::channel::mpsc::{unbounded, UnboundedReceiver, UnboundedSender};
use gpui::{
    point, px, size, AppContext, Bounds, EntityInputHandler, HeadlessAppContext, KeyDownEvent,
    Keystroke, Modifiers, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, ScrollDelta,
    ScrollEvent, TouchPhase, Window, WindowHandle,
};
use perch_native::terminal::attach::{FromCore, ToCore};
use perch_native::terminal::clipboard::MemoryClipboard;
use perch_native::terminal::keys::key_bytes;
use perch_native::terminal::layout::{MIN_COLS, MIN_FONT_PX};

/// The web terminal's default padding: none.
const PAD_X: f32 = 0.0;
const PAD_Y: f32 = 0.0;
use perch_native::terminal::vt::Theme;
use perch_native::terminal::{Status, TerminalEvent, TerminalView};
use std::sync::Arc;

/// Default colours of the terminal, as pixels.
fn rgb(hex: u32) -> [u8; 3] {
    [(hex >> 16) as u8, (hex >> 8) as u8, hex as u8]
}

thread_local! {
    /// The test being run, which names its frame in `PERCH_NATIVE_SHOT_DIR`.
    static SHOT_NAME: std::cell::Cell<&'static str> = const { std::cell::Cell::new("frame") };
}

/// Run one test, naming the frames it dumps.
fn run(name: &'static str, test: impl FnOnce()) {
    SHOT_NAME.with(|n| n.set(name));
    test();
}

struct Shot {
    raw: Vec<u8>,
    width: usize,
    scale: f32,
    cell: (f32, f32),
    /// Where the first row starts: the padding and half of the height the rows leave over.
    top: f32,
}

impl Shot {
    /// The pixel at a logical position.
    fn at(&self, x: f32, y: f32) -> [u8; 3] {
        let (px, py) = ((x * self.scale) as usize, (y * self.scale) as usize);
        let i = (py * self.width + px) * 4;
        [self.raw[i], self.raw[i + 1], self.raw[i + 2]]
    }

    /// The middle of a cell.
    fn center(&self, col: usize, row: usize) -> [u8; 3] {
        let (x, y) = self.cell_origin(col, row);
        self.at(x + self.cell.0 / 2.0, y + self.cell.1 / 2.0)
    }

    fn cell_origin(&self, col: usize, row: usize) -> (f32, f32) {
        (
            PAD_X + col as f32 * self.cell.0,
            self.top + row as f32 * self.cell.1,
        )
    }

    /// Pixels in the `cols` x 1 cells at (`col`, `row`) that are not `background`.
    fn ink(&self, col: usize, row: usize, cols: usize, background: [u8; 3]) -> usize {
        self.count(col, row, cols, |p| differs(p, background))
    }

    fn count(
        &self,
        col: usize,
        row: usize,
        cols: usize,
        matches: impl Fn([u8; 3]) -> bool,
    ) -> usize {
        let (x0, y0) = self.cell_origin(col, row);
        let (x1, y1) = (x0 + self.cell.0 * cols as f32, y0 + self.cell.1);
        let mut n = 0;
        let mut y = y0;
        while y < y1 - 0.5 {
            let mut x = x0;
            while x < x1 - 0.5 {
                if matches(self.at(x, y)) {
                    n += 1;
                }
                x += 1.0 / self.scale;
            }
            y += 1.0 / self.scale;
        }
        n
    }
}

fn near(a: [u8; 3], b: [u8; 3]) -> bool {
    a.iter().zip(b).all(|(x, y)| x.abs_diff(y) <= 3)
}

fn differs(a: [u8; 3], b: [u8; 3]) -> bool {
    !near(a, b)
}

struct Harness {
    height: f32,
    cx: HeadlessAppContext,
    window: WindowHandle<TerminalView>,
    to_core: UnboundedReceiver<ToCore>,
    from_core: UnboundedSender<FromCore>,
}

impl Harness {
    /// A terminal view of `width` x `height` logical pixels, linked to a core this test plays.
    fn open(width: f32, height: f32) -> Self {
        let mut cx = HeadlessAppContext::with_platform(
            gpui_platform::current_platform(true).text_system(),
            Arc::new(()),
            gpui_platform::current_headless_renderer,
        );
        let window = cx
            .open_window(size(px(width), px(height)), |_, cx| {
                cx.new(TerminalView::new)
            })
            .unwrap();
        let (to_core_tx, to_core) = unbounded();
        let (from_core, from_core_rx) = unbounded();
        window
            .update(&mut cx, |view, _, cx| {
                view.link(to_core_tx, from_core_rx, cx)
            })
            .unwrap();
        Self {
            height,
            cx,
            window,
            to_core,
            from_core,
        }
    }

    fn say(&mut self, event: FromCore) {
        self.from_core.unbounded_send(event).unwrap();
        self.cx.run_until_parked();
    }

    /// The core attaches the view as the owner of everything and repaints it at `cols` x `rows`.
    fn attach(&mut self, cols: u16, rows: u16, screen: &str) {
        self.attach_as(true, true, cols, rows, screen);
    }

    fn attach_as(&mut self, input: bool, resize: bool, cols: u16, rows: u16, screen: &str) {
        self.say(FromCore::Attached {
            replay: format!("\x1b[8;{rows};{cols}t{screen}"),
            input,
            resize,
            agent: None,
        });
    }

    fn output(&mut self, text: &str) {
        self.say(FromCore::Output(text.into()));
    }

    /// Everything the view has sent the core so far, a size included once it held still.
    fn sent(&mut self) -> Vec<ToCore> {
        self.cx
            .advance_clock(perch_native::terminal::view::RESIZE_QUIET);
        self.cx.run_until_parked();
        let mut sent = Vec::new();
        while let Ok(message) = self.to_core.try_recv() {
            sent.push(message);
        }
        sent
    }

    fn view<R>(
        &mut self,
        f: impl FnOnce(&mut TerminalView, &mut gpui::Context<TerminalView>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |view, _, cx| f(view, cx))
            .unwrap()
    }

    /// Where the first row starts: the padding and, as the terminal is centred vertically, half
    /// of the height the whole rows leave over, in whole device pixels.
    fn top(&mut self) -> f32 {
        let scale = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, _| {
                window.scale_factor()
            })
            .unwrap();
        let ch = self
            .view(|v, _| v.cell_size())
            .map_or(0.0, |c| f32::from(c.height));
        let rows = self.view(|v, _| v.grid_size().1);
        let pad = self.view(|v, _| v.settings().padding.1);
        let spare = (self.height - 2.0 * pad - ch * f32::from(rows)).max(0.0);
        pad + (spare * scale / 2.0).floor() / scale
    }

    fn cell_width(&mut self) -> f32 {
        self.view(|v, _| v.cell_size())
            .map_or(8.0, |c| f32::from(c.width))
    }

    fn focus(&mut self) {
        self.window
            .update(&mut self.cx, |view, window, cx| view.focus(window, cx))
            .unwrap();
    }

    fn draw(&mut self) -> Shot {
        let (image, scale) = self
            .cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                let _ = window.draw(cx);
                (
                    window.render_to_image().expect("offscreen render"),
                    window.scale_factor(),
                )
            })
            .unwrap();
        // Off unless asked: the last frame of each test, to look at.
        if let Some(dir) = std::env::var_os("PERCH_NATIVE_SHOT_DIR") {
            let name = SHOT_NAME.with(|n| n.get());
            std::fs::create_dir_all(&dir).expect("shot dir");
            image
                .save(std::path::Path::new(&dir).join(format!("{name}.png")))
                .expect("write the frame");
        }
        let cell = self.view(|view, _| view.cell_size()).expect("laid out");
        let top = self.top();
        Shot {
            top,
            width: image.width() as usize,
            raw: image.into_raw(),
            scale,
            cell: (f32::from(cell.width), f32::from(cell.height)),
        }
    }

    /// Press, drag and release the left button from one cell to another, as the pointer would.
    /// `(col, row)` is a cell; `frac` where in it (0 left edge, 1 right edge).
    fn drag(&mut self, from: (usize, usize, f32), to: (usize, usize, f32)) {
        let (x0, y0) = self.pos(from);
        let (x1, y1) = self.pos(to);
        self.press(MouseButton::Left, x0, y0, Modifiers::default());
        self.view(|v, cx| {
            v.mouse_moved(
                &MouseMoveEvent {
                    position: point(px(x1), px(y1)),
                    pressed_button: Some(MouseButton::Left),
                    modifiers: Modifiers::default(),
                },
                cx,
            )
        });
        self.release(MouseButton::Left, x1, y1, Modifiers::default());
    }

    fn pos(&mut self, (col, row, frac): (usize, usize, f32)) -> (f32, f32) {
        let cell = self.view(|v, _| v.cell_size()).expect("laid out");
        let top = self.top();
        (
            PAD_X + (col as f32 + frac) * f32::from(cell.width),
            top + (row as f32 + 0.5) * f32::from(cell.height),
        )
    }

    fn press(&mut self, button: MouseButton, x: f32, y: f32, modifiers: Modifiers) {
        self.view(|v, cx| {
            v.mouse_down(
                &MouseDownEvent {
                    button,
                    position: point(px(x), px(y)),
                    modifiers,
                    click_count: 1,
                    first_mouse: false,
                },
                cx,
            )
        });
    }

    fn release(&mut self, button: MouseButton, x: f32, y: f32, modifiers: Modifiers) {
        self.view(|v, cx| {
            v.mouse_up(
                &MouseUpEvent {
                    button,
                    position: point(px(x), px(y)),
                    modifiers,
                    click_count: 1,
                },
                cx,
            )
        });
    }

    fn click(&mut self, cell: (usize, usize, f32)) {
        let (x, y) = self.pos(cell);
        self.press(MouseButton::Left, x, y, Modifiers::default());
        self.release(MouseButton::Left, x, y, Modifiers::default());
    }

    fn resize(&mut self, width: f32, height: f32) {
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                window.resize(size(px(width), px(height)));
                window.bounds_changed(cx);
            })
            .unwrap();
    }
}

fn key(text: &str, key_char: Option<&str>) -> KeyDownEvent {
    let mut keystroke = Keystroke::parse_with_os(text, gpui::OperatingSystem::Mac).unwrap();
    keystroke.key_char = key_char.map(Into::into);
    KeyDownEvent {
        keystroke,
        is_held: false,
        prefer_character_input: false,
    }
}

fn wheel(lines: f32) -> ScrollEvent {
    ScrollEvent {
        source: gpui::ScrollSource::Pointer,
        position: point(px(100.), px(100.)),
        delta: ScrollDelta::Lines(point(0., lines)),
        modifiers: Modifiers::default(),
        touch_phase: TouchPhase::Moved,
    }
}

fn main() {
    let theme = Theme::default();
    let (bg, fg) = (
        rgb(u32::from(theme.bg.0) << 16 | u32::from(theme.bg.1) << 8 | u32::from(theme.bg.2)),
        rgb(0xffffff),
    );

    run("colours_and_cursor", || colours_and_cursor(bg, fg));
    run(
        "blink_timer_only_while_blinking",
        blink_timer_only_while_blinking,
    );
    run("attributes", || attributes(bg, fg));
    run("wide_and_emoji", || wide_and_emoji(bg));
    run("background_bands_match_their_rows", || {
        background_bands_match_their_rows(bg)
    });
    run("resize_authority", resize_authority);
    run("narrow_panes_shrink_the_font", narrow_panes_shrink_the_font);
    run("input_and_scrolling", input_and_scrolling);
    run("disconnect_keeps_the_screen", disconnect_keeps_the_screen);
    run(
        "workspace_attaches_the_open_session",
        workspace_attaches_the_open_session,
    );
    run("profile_and_settings", profile_and_settings);
    run("selection_and_clipboard", selection_and_clipboard);
    run("find_in_the_pane", find_in_the_pane);
    run("links_in_the_pane", links_in_the_pane);
    run("input_method_composition", input_method_composition);
    run("stress_screen", || stress_screen(bg, fg));
    run("scrollbar_in_the_pane", scrollbar_in_the_pane);
    run("kitty_images", kitty_images);
    run("context_bridge_offer", context_bridge_offer);
    run(
        "output_wakes_only_what_is_shown",
        output_wakes_only_what_is_shown,
    );
    run(
        "output_that_changes_nothing_does_not_redraw",
        output_that_changes_nothing_does_not_redraw,
    );
    run("a_flood_is_parsed_in_turns", a_flood_is_parsed_in_turns);
    run(
        "output_far_behind_is_dropped_and_the_terminal_detaches",
        output_far_behind_is_dropped_and_the_terminal_detaches,
    );
    run(
        "dropped_files_type_their_paths",
        dropped_files_type_their_paths,
    );
    run(
        "send_text_types_what_it_is_given",
        send_text_types_what_it_is_given,
    );
    run(
        "editing_keys_step_aside_for_the_real_chord",
        editing_keys_step_aside_for_the_real_chord,
    );
    run(
        "files_and_images_are_sent_before_their_paths_are_typed",
        files_and_images_are_sent_before_their_paths_are_typed,
    );
    run(
        "failed_commands_are_ticked_and_prompts_jumped_to",
        failed_commands_are_ticked_and_prompts_jumped_to,
    );
    run(
        "a_pane_with_no_room_tells_nobody_its_size",
        a_pane_with_no_room_tells_nobody_its_size,
    );
    run("ownership_and_named_actions", ownership_and_named_actions);
    run(
        "the_grid_is_centred_in_its_pane",
        the_grid_is_centred_in_its_pane,
    );
    run(
        "x10_mouse_reports_past_the_text_range",
        x10_mouse_reports_past_the_text_range,
    );
    run(
        "a_claude_like_stream_draws_as_libghostty_does",
        a_claude_like_stream_draws_as_libghostty_does,
    );
    println!("terminal_render: ok");
}

/// The user's terminal profile and the settings change what is drawn: colours, cursor, padding,
/// opacity and Option as Alt, live, and the dark and light palettes follow the window.
fn profile_and_settings() {
    use perch_core::iterm_profile::TerminalProfile;
    use perch_core::protocol::SettingsData;
    use std::collections::BTreeMap;
    let palette = |bg: &str, fg: &str| {
        BTreeMap::from([
            ("background".to_owned(), bg.to_owned()),
            ("foreground".to_owned(), fg.to_owned()),
            ("red".to_owned(), "#cc3333".to_owned()),
            ("cursor".to_owned(), "#00ff00".to_owned()),
        ])
    };
    let profile = TerminalProfile {
        font_family: Some("Monaco".into()),
        font_size: Some(15.0),
        theme: BTreeMap::new(),
        theme_light: palette("#f0f0e0", "#202020"),
        theme_dark: palette("#102030", "#d0d0d0"),
        cursor_style: Some("bar".into()),
        cursor_blink: None,
    };
    let mut h = Harness::open(900., 420.);
    h.view(|v, cx| {
        v.set_dark(Some(true), cx);
        v.apply_core(Some(Some(profile.clone())), None, cx);
    });
    h.attach(100, 24, "\x1b[41m  \x1b[0mhi");
    h.focus();
    let shot = h.draw();
    assert!(
        near(shot.at(450., 300.), rgb(0x102030)),
        "the dark palette's background"
    );
    assert!(near(shot.center(0, 0), rgb(0xcc3333)), "the profile's red");
    assert_eq!(h.view(|v, _| v.font_px()), Some(15.0), "the profile's size");
    // The profile's cursor: a bar, in its colour, after "hi" at column 4.
    let (x, y) = shot.cell_origin(4, 0);
    assert!(
        near(shot.at(x + 0.5, y + shot.cell.1 / 2.0), rgb(0x00ff00)),
        "profile cursor colour and bar shape"
    );
    h.view(|v, cx| v.set_dark(Some(false), cx));
    let shot = h.draw();
    assert!(
        near(shot.at(450., 300.), rgb(0xf0f0e0)),
        "the light palette follows the window"
    );

    // Settings: padding moves the grid, opacity lets the window show through.
    let mut data: SettingsData = serde_json::from_str(r#"{"theme":"x"}"#).unwrap();
    data.terminal_padding = [20.0, 10.0];
    data.terminal_opacity = 0.5;
    h.view(|v, cx| v.apply_core(None, Some(data), cx));
    let shot = h.draw();
    let (x, y) = (20.0 + 0.5 * shot.cell.0, shot.top + 0.5 * shot.cell.1);
    // The red cells now start at the padding; opacity blends them with the window behind.
    let p = shot.at(x, y);
    assert!(p[0] > p[1] && p[0] < 0xcc, "half-transparent red {p:?}");
    assert!(
        shot.at(5., 5.) != shot.at(x, y),
        "the padding is outside the grid"
    );
    assert_eq!(
        h.view(|v, _| v.fitted_size()).map(|s| s.0),
        Some(((900.0f32 - 40.0) / shot.cell.0 + 0.01).floor() as u16)
    );
}

/// Selecting with the pointer and the keyboard, copying, pasting, and a program's OSC 52 write,
/// all against a clipboard of the test's own.
fn selection_and_clipboard() {
    let mut h = Harness::open(900., 420.);
    let clip = std::rc::Rc::new(MemoryClipboard::new(Some("pasted\ntext")));
    h.view(|v, _| v.set_clipboard(clip.clone()));
    h.attach(100, 24, "ab   cd\r\nhello world\r\nsecond   line");
    h.focus();
    h.draw();

    // A drag selects, shows it, and copies on release; the highlight stays.
    h.drag((0, 1, 0.1), (4, 1, 0.9));
    assert_eq!(h.view(|v, _| v.selection_text()).as_deref(), Some("hello"));
    assert_eq!(clip.text().as_deref(), Some("hello"), "copied on release");
    // Cells 2-4 of row 0 are blank: select across them and look at the pixels.
    h.drag((0, 0, 0.1), (6, 0, 0.9));
    let shot = h.draw();
    let fg = rgb(0xffffff);
    let selected = rgb(0x4d4d4d);
    assert!(
        near(shot.center(3, 0), selected),
        "selection colour {:?}",
        shot.center(3, 0)
    );
    assert!(
        near(shot.center(20, 1), rgb(0)),
        "other rows are not selected"
    );
    assert!(shot.ink(0, 0, 1, selected) > 4, "the text shows over it");
    let _ = fg;

    // Double click: a word. Triple click: the line. A click elsewhere: nothing.
    h.click((7, 1, 0.5));
    h.click((7, 1, 0.5));
    assert_eq!(h.view(|v, _| v.selection_text()).as_deref(), Some("world"));
    h.click((7, 1, 0.5));
    assert_eq!(
        h.view(|v, _| v.selection_text()).as_deref(),
        Some("hello world")
    );
    std::thread::sleep(std::time::Duration::from_millis(600));
    h.click((30, 5, 0.5));
    assert_eq!(h.view(|v, _| v.selection_text()), None);

    // Shift-click moves the end of the selection.
    h.drag((0, 1, 0.1), (1, 1, 0.9));
    let (x, y) = h.pos((4, 1, 0.9));
    h.press(
        MouseButton::Left,
        x,
        y,
        Modifiers {
            shift: true,
            ..Default::default()
        },
    );
    h.release(
        MouseButton::Left,
        x,
        y,
        Modifiers {
            shift: true,
            ..Default::default()
        },
    );
    assert_eq!(h.view(|v, _| v.selection_text()).as_deref(), Some("hello"));

    // The selection survives scrolling through history.
    let many: String = (0..60).map(|n| format!("row {n}\r\n")).collect();
    h.output(&many);
    h.drag((0, 3, 0.1), (3, 3, 0.9));
    let picked = h.view(|v, _| v.selection_text()).expect("selected");
    h.view(|v, cx| v.scroll_wheel(&wheel(5.), cx));
    assert_eq!(h.view(|v, _| v.selection_text()), Some(picked));

    // Select all waits for copy; copy writes the clipboard and ends the selection; typing
    // clears it.
    clip.write_text_for_test("old");
    h.view(|v, cx| v.select_all(cx));
    assert_eq!(
        clip.text().as_deref(),
        Some("old"),
        "select all copies nothing"
    );
    let all = h.view(|v, _| v.selection_text()).unwrap();
    assert!(
        all.contains("hello world") && all.contains("row 59"),
        "history included"
    );
    assert!(h.view(|v, cx| v.key_down(&key("cmd-c", None), cx)));
    assert_eq!(clip.text(), Some(all));
    assert_eq!(
        h.view(|v, _| v.selection_text()),
        None,
        "copy ends the selection"
    );
    assert!(
        !h.view(|v, cx| v.key_down(&key("cmd-c", None), cx)),
        "with nothing selected the chord is left to the app"
    );
    assert!(h.view(|v, cx| v.key_down(&key("cmd-a", None), cx)));
    h.sent();
    assert!(h.view(|v, cx| v.key_down(&key("a", Some("a")), cx)));
    assert_eq!(h.view(|v, _| v.selection_text()), None, "typing clears it");
    h.sent();

    // Paste: the command key, and a middle click.
    clip.write_text_for_test("old");
    assert!(h.view(|v, cx| v.key_down(&key("cmd-v", None), cx)));
    let (x, y) = h.pos((2, 2, 0.5));
    h.press(MouseButton::Middle, x, y, Modifiers::default());
    let pasted: Vec<_> = h
        .sent()
        .into_iter()
        .filter_map(|m| match m {
            ToCore::Input(bytes) => Some(bytes),
            _ => None,
        })
        .collect();
    assert_eq!(pasted, vec![b"old".to_vec(), b"old".to_vec()]);

    // A program that takes the mouse gets the click, and our selection ends.
    h.drag((0, 1, 0.1), (3, 1, 0.9));
    assert!(h.view(|v, _| v.selection_text()).is_some());
    h.output("\x1b[?1000h\x1b[?1006h");
    h.click((0, 1, 0.5));
    assert_eq!(h.view(|v, _| v.selection_text()), None);
    assert!(h
        .sent()
        .iter()
        .any(|m| matches!(m, ToCore::Input(b) if b.starts_with(b"\x1b[<0;"))));
    h.output("\x1b[?1000l");

    // OSC 52: a program sets the clipboard, unless the setting is off. A `?` read gets nothing.
    h.output("\x1b]52;c;aGk=\x07");
    assert_eq!(clip.text().as_deref(), Some("hi"));
    h.output("\x1b]52;c;?\x07");
    assert!(h.sent().is_empty(), "a program cannot read the clipboard");
    let mut data: perch_core::protocol::SettingsData =
        serde_json::from_str(r#"{"theme":"x"}"#).unwrap();
    data.clipboard_write = false;
    h.view(|v, cx| v.apply_core(None, Some(data), cx));
    h.output("\x1b]52;c;bm8=\x07");
    assert_eq!(clip.text().as_deref(), Some("hi"), "clipboardWrite off");
}

/// Links: found in the text and in OSC 8, underlined where a click would open them, and a click on one (plain, or
/// Cmd-click) is an event for the window to act on, never an action of the view's own.
fn links_in_the_pane() {
    use perch_native::terminal::links::Target;
    let dir = std::env::temp_dir().join(format!("perch-render-links-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("notes.txt"), "").unwrap();
    let mut h = Harness::open(900., 420.);
    let events = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    let seen = events.clone();
    let _subscription = h
        .window
        .update(&mut h.cx, |_, _, cx| {
            let view = cx.entity();
            cx.subscribe(&view, move |_, _, event: &TerminalEvent, _| {
                seen.borrow_mut().push(event.clone())
            })
        })
        .unwrap();
    h.view(|v, _| v.set_cwd(Some(dir.clone())));
    // A path names a file here only when the terminal runs here.
    h.view(|v, _| v.set_host("local"));
    h.attach(
        100,
        24,
        "visit https://example.com/docs now\r\n\
         \x1b]8;;https://marked.example/target\x07click me\x1b]8;;\x07\r\n\
         open ./notes.txt:7 and ./missing.txt\r\n",
    );
    h.focus();
    h.draw();
    h.sent();
    let cmd = Modifiers {
        platform: true,
        ..Default::default()
    };
    let at = |h: &mut Harness, cell: (usize, usize, f32)| h.pos(cell);
    let mv = |h: &mut Harness, cell: (usize, usize, f32), modifiers: Modifiers| {
        let (x, y) = at(h, cell);
        h.view(|v, cx| {
            v.mouse_moved(
                &MouseMoveEvent {
                    position: point(px(x), px(y)),
                    pressed_button: None,
                    modifiers,
                },
                cx,
            )
        });
    };

    // A link under the pointer is underlined when a click would open it: always, while the program does not take the
    // mouse; only with Cmd held while it does.
    mv(&mut h, (10, 0, 0.5), Modifiers::default());
    let hit = h
        .view(|v, _| v.hovered_link().cloned())
        .expect("a link under the pointer");
    assert_eq!(hit.target, "https://example.com/docs");
    let shot = h.draw();
    let base = shot.cell_origin(6, 0);
    let underline = (0..shot.cell.1 as usize * shot.scale as usize)
        .map(|i| shot.at(base.0 + 2.0, base.1 + i as f32 / shot.scale))
        .filter(|p| near(*p, rgb(0xffffff)))
        .count();
    assert!(underline >= 1, "the underline under the link");
    h.output("\x1b[?1000h\x1b[?1006h");
    h.view(|v, cx| v.modifiers_changed(Modifiers::default(), cx));
    assert!(
        h.view(|v, _| v.hovered_link().is_none()),
        "a program that takes the mouse keeps a plain click"
    );
    mv(&mut h, (10, 0, 0.5), cmd);
    assert!(
        h.view(|v, _| v.hovered_link().is_some()),
        "Cmd still opens it"
    );
    h.output("\x1b[?1000l");
    h.view(|v, cx| v.modifiers_changed(Modifiers::default(), cx));

    // A plain click that does not drag opens the link on release and selects nothing; the press alone opens nothing.
    let opened = |events: &std::rc::Rc<std::cell::RefCell<Vec<TerminalEvent>>>| {
        events
            .borrow()
            .iter()
            .filter(|e| matches!(e, TerminalEvent::OpenLink(..)))
            .count()
    };
    let (x, y) = at(&mut h, (10, 0, 0.5));
    let (x2, y2) = at(&mut h, (14, 0, 0.5));
    let docs = Target::Url("https://example.com/docs".into());
    h.press(MouseButton::Left, x, y, Modifiers::default());
    assert_eq!(opened(&events), 0, "the press opens nothing");
    h.release(MouseButton::Left, x, y, Modifiers::default());
    assert_eq!(
        events.borrow().last(),
        Some(&TerminalEvent::OpenLink(docs.clone(), false, false))
    );
    assert_eq!(h.view(|v, _| v.selection_text()), None);
    // A drag from the link selects its text and opens nothing.
    events.borrow_mut().clear();
    h.press(MouseButton::Left, x, y, Modifiers::default());
    h.view(|v, cx| {
        v.mouse_moved(
            &MouseMoveEvent {
                position: point(px(x2), px(y2)),
                pressed_button: Some(MouseButton::Left),
                modifiers: Modifiers::default(),
            },
            cx,
        )
    });
    h.release(MouseButton::Left, x2, y2, Modifiers::default());
    assert_eq!(opened(&events), 0, "a drag is not a click");
    assert!(h.view(|v, _| v.selection_text()).is_some(), "it selected");
    h.view(|v, cx| v.clear_selection(cx));

    // A program that takes the mouse gets the plain click; Cmd-click opens the link in the system's browser, does not
    // select, and is not reported.
    h.output("\x1b[?1000h\x1b[?1006h");
    h.sent();
    h.press(MouseButton::Left, x, y, Modifiers::default());
    h.release(MouseButton::Left, x, y, Modifiers::default());
    assert_eq!(opened(&events), 0, "the program's click");
    assert!(!h.sent().is_empty(), "reported to the program");
    h.press(MouseButton::Left, x, y, cmd);
    h.release(MouseButton::Left, x, y, cmd);
    assert_eq!(
        events.borrow().last(),
        Some(&TerminalEvent::OpenLink(docs.clone(), false, true))
    );
    // Shift with Cmd: the same link, to be opened where Settings do not say.
    let shift_cmd = Modifiers { shift: true, ..cmd };
    h.press(MouseButton::Left, x, y, shift_cmd);
    h.release(MouseButton::Left, x, y, shift_cmd);
    assert_eq!(
        events.borrow().last(),
        Some(&TerminalEvent::OpenLink(docs, true, true))
    );
    assert!(
        h.sent().is_empty(),
        "the Cmd-click was not reported to the program"
    );
    h.output("\x1b[?1000l");
    assert_eq!(h.view(|v, _| v.selection_text()), None);

    // OSC 8 opens its own URI; a file opens only if it exists, ':7' dropped.
    let (x, y) = at(&mut h, (3, 1, 0.5));
    h.press(MouseButton::Left, x, y, cmd);
    assert_eq!(
        events.borrow().last(),
        Some(&TerminalEvent::OpenLink(
            Target::Url("https://marked.example/target".into()),
            false,
            true
        ))
    );
    let (x, y) = at(&mut h, (7, 2, 0.5));
    h.press(MouseButton::Left, x, y, cmd);
    assert_eq!(
        events.borrow().last(),
        Some(&TerminalEvent::OpenLink(
            Target::File(dir.join("notes.txt")),
            false,
            true
        )),
        "the file next to the terminal"
    );
    let count = events.borrow().len();
    let (x, y) = at(&mut h, (26, 2, 0.5));
    h.press(MouseButton::Left, x, y, cmd);
    assert_eq!(
        events.borrow().len(),
        count,
        "a file that does not exist is not a link"
    );
    std::fs::remove_dir_all(&dir).unwrap();
}

/// Typing into the pane as the keyboard does.
fn type_keys(h: &mut Harness, text: &str) {
    for c in text.chars() {
        let s = c.to_string();
        assert!(h.view(|v, cx| v.key_down(&key(&s, Some(&s)), cx)), "{c:?}");
    }
}

/// Finding text: the bar, the counter, the highlights, navigation into history, and that the
/// shell hears none of it.
fn find_in_the_pane() {
    let mut h = Harness::open(900., 420.);
    let clip = std::rc::Rc::new(MemoryClipboard::new(None));
    h.view(|v, _| v.set_clipboard(clip.clone()));
    let mut screen = String::from("Needle in history\r\n");
    for n in 0..60 {
        screen += &format!("filler {n}\r\n");
    }
    screen += "a needle here\r\nnothing\r\nNEEDLE again";
    h.attach(100, 24, &screen);
    h.focus();
    h.draw();
    h.sent();

    assert!(
        h.view(|v, cx| v.key_down(&key("cmd-f", None), cx)),
        "cmd-f opens the bar"
    );
    assert!(h.view(|v, _| v.find_open()));
    assert_eq!(h.view(|v, _| v.find_label()), "");
    type_keys(&mut h, "needle");
    // Indexing runs in steps; the label says so until it is done.
    let mut ticks = 0;
    while h.view(|v, cx| v.search_tick(cx)) == std::time::Duration::from_millis(33) {
        ticks += 1;
        assert!(ticks < 1000, "the search never finished");
    }
    assert_eq!(h.view(|v, _| v.find_label()), "3 matches");
    // Matches are tinted: a live one at the low opacity, over the default background.
    let shot = h.draw();
    let spans = h.view(|v, _| v.frame().search);
    assert_eq!(spans.len(), 2, "two matches are on screen: {spans:?}");
    let span = spans[0];
    let (x, y) = shot.cell_origin(usize::from(span.start), usize::from(span.row));
    let tinted = shot.at(x + 0.5 / shot.scale, y + 0.5 / shot.scale);
    assert!(
        near(tinted, [71, 59, 17]),
        "28 percent of the tint {tinted:?}"
    );

    // Enter selects the next match and scrolls it into view; the oldest is in history.
    for _ in 0..3 {
        assert!(h.view(|v, cx| v.key_down(&key("enter", None), cx)));
    }
    assert!(h.view(|v, _| v.frame().row_text(0) == "Needle in history"
        || (0..24).any(|r| v.frame().row_text(r) == "Needle in history")));
    let label = h.view(|v, _| v.find_label());
    assert!(label.ends_with("/ 3"), "{label}");
    let shot = h.draw();
    let spans = h.view(|v, _| v.frame().search);
    let selected = spans
        .iter()
        .find(|s| s.selected)
        .expect("the selected match is in view");
    let (x, y) = shot.cell_origin(usize::from(selected.start), usize::from(selected.row));
    let bright = shot.at(x + 0.5 / shot.scale, y + 0.5 / shot.scale);
    assert!(
        near(bright, [140, 116, 34]),
        "55 percent of the tint {bright:?}"
    );
    assert!(h.view(|v, cx| v.key_down(&key("shift-enter", None), cx)));
    let after = h.view(|v, _| v.find_label());
    assert_ne!(after, label, "shift-enter went the other way");

    // Nothing typed, navigated or composed reached the shell.
    assert!(h.view(|v, cx| v.key_down(&key("backspace", None), cx)));
    let composed = h.window.update(&mut h.cx, |view, window, cx| {
        gpui::EntityInputHandler::replace_text_in_range(view, None, "é", window, cx)
    });
    composed.unwrap();
    assert_eq!(h.view(|v, _| v.find_query().to_string()), "needlé");
    assert!(
        h.sent().iter().all(|m| !matches!(m, ToCore::Input(_))),
        "the shell heard nothing"
    );
    // Paste goes into the field too.
    clip.write_text_for_test("needle\nsecond line");
    assert!(h.view(|v, cx| v.key_down(&key("cmd-v", None), cx)));
    assert_eq!(h.view(|v, _| v.find_query().to_string()), "needléneedle");

    // No match, then escape: highlights gone, query kept, the next open starts selected.
    h.view(|v, cx| v.set_find_query("zzz", cx));
    while h.view(|v, cx| v.search_tick(cx)) == std::time::Duration::from_millis(33) {}
    assert_eq!(h.view(|v, _| v.find_label()), "No matches");
    assert!(h.view(|v, cx| v.key_down(&key("escape", None), cx)));
    assert!(!h.view(|v, _| v.find_open()));
    assert!(h.view(|v, _| v.frame().search).is_empty());
    assert!(h.sent().is_empty());
    h.view(|v, cx| v.open_find(cx));
    assert_eq!(h.view(|v, _| v.find_query().to_string()), "zzz");
    type_keys(&mut h, "x");
    assert_eq!(
        h.view(|v, _| v.find_query().to_string()),
        "x",
        "typing replaced the old query"
    );
    // The bar itself is the terminal-search stock screen over the pane, covered by the chrome
    // window test; the view draws nothing of its own for it.
    h.draw();
}

/// A blinking cursor wakes the view only while its pane is focused and on screen.
fn blink_timer_only_while_blinking() {
    let mut h = Harness::open(400.0, 120.0);
    h.attach(20, 4, "\x1b[1 qHello");
    h.draw();
    assert!(
        !h.view(|v, _| v.blinking()),
        "an unfocused pane wakes nothing"
    );
    h.focus();
    h.draw();
    assert!(
        h.view(|v, _| v.blinking()),
        "a focused blinking cursor blinks"
    );
    h.view(|v, cx| v.set_visible(false, cx));
    assert!(
        !h.view(|v, _| v.blinking()),
        "a pane off screen wakes nothing"
    );
    h.view(|v, cx| v.set_visible(true, cx));
    h.focus();
    h.output("\x1b[2 q");
    h.draw();
    assert!(
        !h.view(|v, _| v.blinking()),
        "a steady cursor wakes nothing"
    );
}

/// Backgrounds, foregrounds, inverse and the cursor in each shape and focus.
fn colours_and_cursor(bg: [u8; 3], fg: [u8; 3]) {
    let mut h = Harness::open(900., 420.);
    // Row 0: ANSI backgrounds red, green, blue (two cells each) then a truecolour one.
    // Row 1: a truecolour foreground full block, an inverse blank, then plain text.
    h.attach(
        100,
        24,
        "\x1b[41m  \x1b[42m  \x1b[44m  \x1b[48;2;10;200;30m  \x1b[0m\r\n\
         \x1b[38;2;255;128;0m\u{2588}\u{2588}\x1b[0m\x1b[7m  \x1b[0mHello",
    );
    let shot = h.draw();
    let t = Theme::default();
    let hex = |c: perch_native::terminal::vt::Rgb| {
        rgb(u32::from(c.0) << 16 | u32::from(c.1) << 8 | u32::from(c.2))
    };
    assert!(
        near(shot.center(0, 0), hex(t.ansi[1])),
        "red background {:?}",
        shot.center(0, 0)
    );
    assert!(near(shot.center(1, 0), hex(t.ansi[1])));
    assert!(near(shot.center(2, 0), hex(t.ansi[2])), "green background");
    assert!(near(shot.center(4, 0), hex(t.ansi[4])), "blue background");
    assert!(
        near(shot.center(6, 0), [10, 200, 30]),
        "truecolour background"
    );
    assert!(
        near(shot.center(8, 0), bg),
        "default background past the runs"
    );
    // A full block is the foreground colour at its middle, over the default background.
    assert!(
        near(shot.center(0, 1), [255, 128, 0]),
        "truecolour foreground {:?}",
        shot.center(0, 1)
    );
    assert!(near(shot.center(1, 1), [255, 128, 0]));
    // Inverse paints the foreground colour as background.
    assert!(
        near(shot.center(2, 1), fg),
        "inverse blank {:?}",
        shot.center(2, 1)
    );
    // Text is ink in its own cells only.
    for (col, ch) in "Hello".chars().enumerate() {
        assert!(shot.ink(4 + col, 1, 1, bg) > 4, "ink for {ch:?}");
    }
    assert_eq!(
        shot.ink(10, 1, 1, bg),
        0,
        "nothing after the text and the cursor"
    );
    // The cursor sits after "Hello" at column 9; the pane is not focused, so it is an outline:
    // its edge is the cursor colour and its middle is not.
    let (x, y) = shot.cell_origin(9, 1);
    assert!(
        near(shot.at(x + 1.0 / shot.scale, y + shot.cell.1 / 2.0), fg),
        "hollow cursor edge"
    );
    assert!(near(shot.center(9, 1), bg), "hollow cursor is empty");

    // Focused, the cursor is a filled block over its cell.
    h.focus();
    let shot = h.draw();
    assert!(near(shot.center(9, 1), fg), "block cursor fills its cell");
    // The cell under a block cursor shows its glyph in the background colour: the 'H' of
    // "Hello" is the cell at column 4 of row 1.
    h.output("\x1b[2;5H");
    let shot = h.draw();
    assert!(
        shot.count(4, 1, 1, |p| near(p, fg)) > 20,
        "the block covers the cell"
    );
    assert!(
        shot.ink(4, 1, 1, fg) > 10,
        "the glyph under it is drawn in the background colour"
    );

    // Bar and underline shapes (focused), and a hidden cursor.
    h.output("\x1b[1;1H\x1b[6 q");
    let shot = h.draw();
    let (x, y) = shot.cell_origin(0, 0);
    assert!(
        near(shot.at(x + 0.5, y + shot.cell.1 / 2.0), fg),
        "bar at the left edge"
    );
    h.output("\x1b[4 q");
    let shot = h.draw();
    assert!(
        near(shot.at(x + shot.cell.0 / 2.0, y + shot.cell.1 - 0.75), fg),
        "underline cursor at the bottom"
    );
    h.output("\x1b[?25l");
    let shot = h.draw();
    assert!(
        differs(shot.at(x + shot.cell.0 / 2.0, y + shot.cell.1 - 0.75), fg),
        "hidden cursor is not drawn"
    );
}

/// Output to a pane that is not on screen redraws nothing, and a synchronised-output block the
/// program never ends is shown at its deadline although no more bytes arrive.
fn output_wakes_only_what_is_shown() {
    use std::cell::Cell;
    use std::rc::Rc;
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "");
    h.draw();
    let redraws = Rc::new(Cell::new(0u32));
    let _watch = h.view(|_, cx| {
        let counter = redraws.clone();
        let me = cx.entity();
        cx.observe(&me, move |_, _, _| counter.set(counter.get() + 1))
    });
    h.view(|v, cx| v.set_visible(false, cx));
    h.cx.run_until_parked();
    let before = redraws.get();
    h.output("quiet");
    assert_eq!(redraws.get(), before, "a hidden pane is not redrawn");
    h.view(|v, cx| v.set_visible(true, cx));
    h.cx.run_until_parked();
    assert!(redraws.get() > before, "it is drawn when it comes back");

    h.output("\x1b[?2026hheld");
    let before = redraws.get();
    // The executor's clock is the test's own; the hold is measured on the real one.
    std::thread::sleep(std::time::Duration::from_millis(1100));
    h.cx.advance_clock(std::time::Duration::from_millis(1100));
    h.cx.run_until_parked();
    assert!(redraws.get() > before, "the held frame wakes the view");
    assert!(
        h.view(|v, _| v.frame().row_text(0)).contains("held"),
        "and shows what the program held back"
    );
}

/// Output that leaves the screen as it was (a title, a cursor that stays) wakes nobody; output
/// that changes a letter or the cursor does.
fn output_that_changes_nothing_does_not_redraw() {
    use std::cell::Cell;
    use std::rc::Rc;
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "hello");
    h.draw();
    let redraws = Rc::new(Cell::new(0u32));
    let _watch = h.view(|_, cx| {
        let counter = redraws.clone();
        let me = cx.entity();
        cx.observe(&me, move |_, _, _| counter.set(counter.get() + 1))
    });
    let changes = |h: &mut Harness, text: &str| {
        h.draw();
        let before = redraws.get();
        h.output(text);
        redraws.get() - before
    };
    assert_eq!(
        changes(&mut h, "\x1b]0;a title\x07"),
        0,
        "a title is not on the screen"
    );
    assert_eq!(changes(&mut h, "\x1b]0;another\x07"), 0);
    assert!(changes(&mut h, "!") > 0, "a letter is");
    assert!(changes(&mut h, "\x1b[?25l") > 0, "a cursor that goes is");
    assert_eq!(
        changes(&mut h, "\x1b[?25l"),
        0,
        "a cursor that stays hidden is not"
    );
    assert!(
        changes(&mut h, "\x1b_Ga=q,i=1;\x1b\\") > 0,
        "graphics always draw"
    );
}

/// A flood is parsed a turn at a time with the window's other work between the turns, and what
/// the shell wrote last is on the screen when it has all been parsed.
fn a_flood_is_parsed_in_turns() {
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "");
    h.draw();
    // The window's other work: a task that does one tick each time it is given the thread.
    let ticks = Rc::new(Cell::new(0u32));
    let working = ticks.clone();
    h.cx.update(|cx| {
        cx.spawn(async move |_| {
            for _ in 0..100_000 {
                working.set(working.get() + 1);
                let mut yielded = false;
                std::future::poll_fn(|task| {
                    if std::mem::replace(&mut yielded, true) {
                        std::task::Poll::Ready(())
                    } else {
                        task.waker().wake_by_ref();
                        std::task::Poll::Pending
                    }
                })
                .await;
            }
        })
        .detach();
    });
    // What the tick counter said each time the view asked to be drawn.
    let seen = Rc::new(RefCell::new(Vec::new()));
    let _watch = h.view(|_, cx| {
        let (ticks, seen) = (ticks.clone(), seen.clone());
        let me = cx.entity();
        cx.observe(&me, move |_, _, _| seen.borrow_mut().push(ticks.get()))
    });

    let flood: String = (0..400_000).map(|n| format!("line {n}\r\n")).collect();
    assert!(flood.len() > 4 * 1024 * 1024);
    h.view(|v, cx| v.output(&flood, cx));
    assert!(
        h.view(|v, _| v.backlog_bytes()) > flood.len() / 2,
        "a turn does not take all of it"
    );
    h.cx.run_until_parked();
    assert_eq!(h.view(|v, _| v.backlog_bytes()), 0, "all of it was parsed");
    let turns = h.view(|v, _| v.turns());
    assert!(turns >= 8, "{turns} turns for {} bytes", flood.len());
    let mut distinct = seen.borrow().clone();
    distinct.dedup();
    assert!(
        distinct.len() >= 5,
        "the window's other work ran between the turns: {distinct:?}"
    );
    let rows = h.view(|v, _| (0..24).map(|y| v.frame().row_text(y)).collect::<Vec<_>>());
    assert!(rows.iter().any(|r| r == "line 399999"), "{rows:?}");
    assert!(
        !rows.iter().any(|r| r == "line 0"),
        "the oldest lines scrolled away"
    );
}

/// Output so far behind that it could not be caught up is dropped, with the connection, and the
/// terminal says it is waiting to attach again; the screen it had stays.
fn output_far_behind_is_dropped_and_the_terminal_detaches() {
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "kept");
    h.draw();
    h.sent();
    let huge = "x".repeat(perch_native::terminal::view::MAX_BACKLOG + 1);
    h.output(&huge);
    assert!(matches!(
        h.view(|v, _| v.status().clone()),
        Status::Disconnected(_)
    ));
    assert_eq!(h.view(|v, _| v.backlog_bytes()), 0, "nothing is kept of it");
    assert!(!h.view(|v, _| v.can_type()));
    assert!(h.view(|v, _| v.frame().row_text(0)).contains("kept"));
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].clone()),
        "Disconnected",
        "the agent's chip says it"
    );
}

/// Files dropped on the pane, or copied in the file manager and pasted, are uploaded by the core
/// one at a time, in order, and the quoted paths of the copies (never the originals) are pasted
/// once, without Enter, as the web's `agentFileDrop`. A folder, an unsafe copy path and a
/// terminal on another machine without SCP paste nothing and say why in the web's words.
fn dropped_files_type_their_paths() {
    use perch_native::terminal::drop;
    use std::path::PathBuf;
    let sent = |h: &mut Harness| -> (Vec<u8>, Vec<ToCore>) {
        let mut bytes = Vec::new();
        let mut rest = Vec::new();
        for message in h.sent() {
            match message {
                ToCore::Input(b) => bytes.extend(b),
                other => rest.push(other),
            }
        }
        (bytes, rest)
    };
    let upload = |file: &PathBuf| ToCore::Upload {
        host_id: None,
        files: vec![file.clone()],
    };
    let arrived = |h: &mut Harness, path: &str| {
        h.say(FromCore::Uploaded {
            paths: vec![path.into()],
            errors: vec![],
        })
    };
    let note =
        |h: &mut Harness| h.view(|v, _| (v.drop_notice().map(str::to_string), v.drop_error()));
    let mut h = Harness::open(900., 420.);
    let clip = std::rc::Rc::new(MemoryClipboard::new(None));
    h.view(|v, _| {
        v.set_clipboard(clip.clone());
        v.set_local(true);
    });
    h.attach(80, 24, "$ ");
    h.focus();
    h.draw();
    h.sent();

    // Two files: the first goes, then the second once the first is in; one paste, in order.
    let files = vec![PathBuf::from("/tmp/a b"), PathBuf::from("/tmp/it's")];
    assert!(h.view(|v, cx| v.drop_paths(&files, cx)));
    assert_eq!(sent(&mut h), (Vec::new(), vec![upload(&files[0])]));
    assert_eq!(note(&mut h), (Some(drop::uploading(2, false)), false));
    // A drop while one is running is ignored, as on the web.
    assert!(!h.view(|v, cx| v.drop_paths(&files, cx)));
    assert_eq!(sent(&mut h), (Vec::new(), Vec::new()));
    arrived(&mut h, "/up/a b");
    assert_eq!(sent(&mut h), (Vec::new(), vec![upload(&files[1])]));
    arrived(&mut h, "/up/it's");
    assert_eq!(
        sent(&mut h),
        (b"'/up/a b' '/up/it'\\''s' ".to_vec(), Vec::new())
    );
    assert_eq!(note(&mut h), (None, false));

    // Pasted from the file manager: the same, and bracketed when the program asked.
    h.output("\x1b[?2004h");
    clip.write_paths_for_test(files.clone());
    assert!(h.view(|v, cx| v.key_down(&key("cmd-v", None), cx)));
    assert_eq!(sent(&mut h), (Vec::new(), vec![upload(&files[0])]));
    arrived(&mut h, "/up/a b");
    sent(&mut h);
    arrived(&mut h, "/up/it's");
    assert_eq!(
        sent(&mut h).0,
        b"\x1b[200~'/up/a b' '/up/it'\\''s' \x1b[201~".to_vec()
    );

    // The setting picks double quotes.
    let mut data: perch_core::protocol::SettingsData =
        serde_json::from_str(r#"{"theme":"x"}"#).unwrap();
    data.dropped_path_double_quotes = true;
    h.view(|v, cx| v.apply_core(None, Some(data), cx));
    assert!(h.view(|v, cx| v.drop_paths(&[PathBuf::from("/tmp/x")], cx)));
    sent(&mut h);
    arrived(&mut h, "/up/$x");
    assert_eq!(sent(&mut h).0, b"\x1b[200~\"/up/\\$x\" \x1b[201~".to_vec());

    // A copy path with a control character pastes nothing and says why.
    assert!(h.view(|v, cx| v.drop_paths(&[PathBuf::from("/tmp/x")], cx)));
    sent(&mut h);
    arrived(&mut h, "/up/a\nb");
    assert_eq!(sent(&mut h), (Vec::new(), Vec::new()));
    assert_eq!(
        note(&mut h),
        (Some("x: Upload returned an unsafe path".into()), true)
    );
    // The notice stays while the person types, as the web's does.
    assert!(h.view(|v, cx| v.key_down(&key("a", Some("a")), cx)));
    assert!(note(&mut h).0.is_some());
    sent(&mut h);

    // A folder is refused before anything is sent.
    let folder = std::env::temp_dir();
    assert!(!h.view(|v, cx| v.drop_paths(&[folder], cx)));
    assert_eq!(sent(&mut h), (Vec::new(), Vec::new()));
    assert_eq!(note(&mut h), (Some(drop::NOT_FOLDERS.into()), true));

    // Another machine's terminal needs a core that sends files there: nothing is sent.
    h.view(|v, _| v.set_local(false));
    assert!(!h.view(|v, cx| v.drop_paths(&files, cx)));
    assert_eq!(sent(&mut h), (Vec::new(), Vec::new()));
    assert_eq!(note(&mut h), (Some(drop::UNAVAILABLE.into()), true));
}

/// A key bound to `send:<text>` types exactly that text: not wrapped as a paste, and refused with
/// the reason by a view that may not type.
fn send_text_types_what_it_is_given() {
    let typed = |h: &mut Harness| -> Vec<u8> {
        h.sent()
            .into_iter()
            .filter_map(|m| match m {
                ToCore::Input(bytes) => Some(bytes),
                _ => None,
            })
            .flatten()
            .collect()
    };
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "$ ");
    h.output("\x1b[?2004h");
    h.focus();
    h.draw();
    h.sent();
    assert_eq!(h.view(|v, cx| v.send_text("ls\r", cx)), Ok(()));
    assert_eq!(typed(&mut h), b"ls\r".to_vec(), "no paste brackets");
    h.attach_as(false, true, 80, 24, "$ ");
    typed(&mut h);
    let refused = h.view(|v, cx| v.send_text("ls\r", cx));
    assert!(refused.unwrap_err().contains("view only"));
    assert_eq!(typed(&mut h), Vec::<u8>::new());
}

/// The keymap's editing keys are typed in the legacy keyboard mode and step aside once the program
/// asks for the real chords (the kitty protocol, modifyOtherKeys), while the find field has the
/// keys, and in a view that cannot type.
fn editing_keys_step_aside_for_the_real_chord() {
    let typed = |h: &mut Harness| -> Vec<Vec<u8>> {
        h.sent()
            .into_iter()
            .filter_map(|m| match m {
                ToCore::Input(bytes) => Some(bytes),
                _ => None,
            })
            .collect()
    };
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "$ ");
    h.focus();
    h.draw();
    h.sent();
    for text in ["\u{1}", "\u{5}", "\u{15}"] {
        assert!(h.view(|v, cx| v.send_edit(text, cx)));
        assert_eq!(typed(&mut h), vec![text.as_bytes().to_vec()]);
    }
    for (ask, leave) in [("\x1b[>1u", "\x1b[<u"), ("\x1b[>4;2m", "\x1b[>4;0m")] {
        h.output(ask);
        assert!(!h.view(|v, cx| v.send_edit("\u{1}", cx)), "{ask:?}");
        assert_eq!(typed(&mut h), Vec::<Vec<u8>>::new());
        h.output(leave);
        assert!(h.view(|v, cx| v.send_edit("\u{1}", cx)), "{leave:?}");
        typed(&mut h);
    }
    h.view(|v, cx| v.perform(perch_native::terminal::actions::Action::Find, cx));
    assert!(!h.view(|v, cx| v.send_edit("\u{1}", cx)));
    h.view(|v, cx| v.key_down(&key("escape", None), cx));
    h.attach_as(false, true, 80, 24, "$ ");
    h.sent();
    assert!(!h.view(|v, cx| v.send_edit("\u{1}", cx)));
    assert_eq!(typed(&mut h), Vec::<Vec<u8>>::new());
}

/// On a terminal on another computer, a file dropped with Option held is sent to the core first,
/// and the path it made there is what gets typed, once the core says it arrived and only if the
/// view can still type. A clipboard image is staged by the core and its path typed, on a terminal
/// on this computer; text on the clipboard wins over a picture of it.
fn files_and_images_are_sent_before_their_paths_are_typed() {
    use gpui::ImageFormat;
    use perch_native::terminal::attach::UPLOAD_SCP;
    use perch_native::terminal::drop;
    use std::path::PathBuf;
    let typed = |h: &mut Harness| -> (Vec<u8>, Vec<ToCore>) {
        let mut bytes = Vec::new();
        let mut rest = Vec::new();
        for message in h.sent() {
            match message {
                ToCore::Input(b) => bytes.extend(b),
                other => rest.push(other),
            }
        }
        (bytes, rest)
    };
    let upload = |file: &PathBuf| ToCore::Upload {
        host_id: Some("work".into()),
        files: vec![file.clone()],
    };
    let mut h = Harness::open(900., 420.);
    let clip = std::rc::Rc::new(MemoryClipboard::new(None));
    h.view(|v, _| {
        v.set_clipboard(clip.clone());
        v.set_host("work");
    });
    h.attach(80, 24, "$ ");
    h.focus();
    h.draw();
    h.sent();
    let files = vec![PathBuf::from("/tmp/a b.txt"), PathBuf::from("/tmp/c.png")];
    let note = |h: &mut Harness| {
        h.view(|v, _| v.drop_notice().map(str::to_string))
            .unwrap_or_default()
    };

    // A core that does not send files elsewhere: refused, and nothing leaves the view.
    h.view(|v, _| v.set_scp_host(true));
    assert!(!h.view(|v, cx| v.drop_files(&files, true, cx)));
    assert_eq!(note(&mut h), drop::UNAVAILABLE);
    assert_eq!(typed(&mut h), (Vec::new(), Vec::new()));
    h.say(FromCore::Capabilities(vec![UPLOAD_SCP.into()]));
    // Nor to a computer the window does not know as an SSH host it tunnels to.
    h.view(|v, _| v.set_scp_host(false));
    assert!(!h.view(|v, cx| v.drop_files(&files, true, cx)));
    assert_eq!(note(&mut h), drop::UNAVAILABLE);
    h.view(|v, _| v.set_scp_host(true));

    // Without Option it is the same gesture as a local drop and is refused, saying how.
    assert!(!h.view(|v, cx| v.drop_files(&files, false, cx)));
    assert_eq!(note(&mut h), drop::HOLD_OPTION);
    assert_eq!(typed(&mut h), (Vec::new(), Vec::new()));

    // With Option: one file at a time, in order, naming the computer; the paths are not typed
    // until the core has answered for all of them, and a second drop is ignored meanwhile.
    assert!(h.view(|v, cx| v.drop_files(&files, true, cx)));
    assert_eq!(note(&mut h), drop::uploading(2, true));
    assert_eq!(typed(&mut h), (Vec::new(), vec![upload(&files[0])]));
    assert!(!h.view(|v, cx| v.drop_files(&files, true, cx)));
    h.say(FromCore::Uploaded {
        paths: vec!["/home/me/.perch/a b.txt".into()],
        errors: vec![],
    });
    assert_eq!(typed(&mut h), (Vec::new(), vec![upload(&files[1])]));
    h.say(FromCore::Uploaded {
        paths: vec!["/home/me/it's.png".into()],
        errors: vec![],
    });
    assert_eq!(
        typed(&mut h).0,
        b"'/home/me/.perch/a b.txt' '/home/me/it'\\''s.png' ".to_vec()
    );
    assert_eq!(h.view(|v, _| v.drop_notice().map(str::to_string)), None);

    // One file failed: the other is typed, and the reason stays on the pane.
    assert!(h.view(|v, cx| v.drop_files(&files, true, cx)));
    typed(&mut h);
    h.say(FromCore::Uploaded {
        paths: vec!["/r/ok".into()],
        errors: vec![],
    });
    typed(&mut h);
    h.say(FromCore::Uploaded {
        paths: vec![],
        errors: vec!["c.png: the core refused the upload (502): scp failed".into()],
    });
    assert_eq!(typed(&mut h).0, b"'/r/ok' ".to_vec());
    assert!(note(&mut h).contains("scp failed"));

    // The keyboard went to another view while the files were on their way: the rest is not
    // sent and nothing is typed.
    assert!(h.view(|v, cx| v.drop_files(&files, true, cx)));
    typed(&mut h);
    h.attach_as(false, true, 80, 24, "$ ");
    h.say(FromCore::Uploaded {
        paths: vec!["/r/late".into()],
        errors: vec![],
    });
    let (bytes, asked) = typed(&mut h);
    assert!(bytes.is_empty() && !asked.iter().any(|m| matches!(m, ToCore::Upload { .. })));
    assert_eq!(note(&mut h), drop::INPUT_CHANGED);
    h.attach(80, 24, "$ ");
    typed(&mut h);

    // Typing was lost and regained before the reply: the drop was made under the old grant, so
    // its reply pastes nothing, sends nothing more, and keeps a new drop out until it is spent.
    assert!(h.view(|v, cx| v.drop_files(&files, true, cx)));
    typed(&mut h);
    h.attach_as(false, true, 80, 24, "$ ");
    h.attach(80, 24, "$ ");
    typed(&mut h);
    assert_eq!(note(&mut h), drop::INPUT_CHANGED);
    assert!(!h.view(|v, cx| v.drop_files(&files, true, cx)));
    h.say(FromCore::Uploaded {
        paths: vec!["/r/stale".into()],
        errors: vec![],
    });
    let (bytes, asked) = typed(&mut h);
    assert!(bytes.is_empty() && !asked.iter().any(|m| matches!(m, ToCore::Upload { .. })));
    assert!(
        h.view(|v, cx| v.drop_files(&files, true, cx)),
        "a fresh drop works once it is spent"
    );
    typed(&mut h);
    h.say(FromCore::Disconnected("done".into()));
    h.attach(80, 24, "$ ");
    typed(&mut h);

    // The connection went with files on their way: nothing will come, and the pane says so.
    assert!(h.view(|v, cx| v.drop_files(&files, true, cx)));
    typed(&mut h);
    h.say(FromCore::Disconnected("gone".into()));
    assert_eq!(note(&mut h), drop::INPUT_CHANGED);
    h.attach(80, 24, "$ ");
    typed(&mut h);

    // A clipboard image on a terminal on another computer is not sent anywhere.
    clip.write_image_for_test(ImageFormat::Png, vec![1, 2, 3]);
    assert!(!h.view(|v, cx| v.paste_clipboard(cx)));
    assert!(note(&mut h).contains("terminals on this computer"));
    assert_eq!(typed(&mut h), (Vec::new(), Vec::new()));

    // On this computer the core stages it; text beside it wins.
    h.view(|v, _| v.set_host("local"));
    clip.write_text_for_test("words");
    assert!(h.view(|v, cx| v.paste_clipboard(cx)));
    assert_eq!(typed(&mut h), (b"words".to_vec(), Vec::new()));
    let image = {
        let picture = image::RgbImage::from_pixel(2, 2, image::Rgb([9, 9, 9]));
        let mut tiff = std::io::Cursor::new(Vec::new());
        picture
            .write_to(&mut tiff, image::ImageFormat::Tiff)
            .unwrap();
        tiff.into_inner()
    };
    let clip = std::rc::Rc::new(MemoryClipboard::new(None));
    h.view(|v, _| v.set_clipboard(clip.clone()));
    clip.write_image_for_test(ImageFormat::Tiff, image);
    assert!(h.view(|v, cx| v.paste_clipboard(cx)));
    let (_, asked) = typed(&mut h);
    let [ToCore::StageImage { extension, bytes }] = asked.as_slice() else {
        panic!("one image staged: {asked:?}");
    };
    assert_eq!(*extension, "png");
    assert_eq!(&bytes[1..4], b"PNG", "the TIFF went as a PNG");
    h.say(FromCore::Uploaded {
        paths: vec!["/home/me/.perch/clipboard-images/x.png".into()],
        errors: vec![],
    });
    assert_eq!(
        typed(&mut h).0,
        b"'/home/me/.perch/clipboard-images/x.png' ".to_vec()
    );

    // An image no terminal program is expected to read is refused, saying so.
    clip.write_image_for_test(ImageFormat::Svg, b"<svg/>".to_vec());
    assert!(!h.view(|v, cx| v.paste_clipboard(cx)));
    assert!(note(&mut h).contains("cannot be pasted"));
}

/// A pane squeezed to nothing by its padding is not a size: the shell is not resized to one cell.
fn a_pane_with_no_room_tells_nobody_its_size() {
    let resizes = |h: &mut Harness| {
        h.sent()
            .into_iter()
            .filter(|m| matches!(m, ToCore::Resize(..)))
            .count()
    };
    let mut h = Harness::open(100., 100.);
    let mut data: perch_core::protocol::SettingsData =
        serde_json::from_str(r#"{"theme":"x"}"#).unwrap();
    data.terminal_padding = [64.0, 64.0];
    h.view(|v, cx| v.apply_core(None, Some(data.clone()), cx));
    h.attach(80, 24, "");
    h.draw();
    assert_eq!(resizes(&mut h), 0, "no room, no size");
    assert_eq!(
        h.view(|v, _| v.grid_size()),
        (80, 24),
        "the screen is the core's"
    );
    // Given room, the owner tells the core.
    data.terminal_padding = [0.0, 0.0];
    h.view(|v, cx| v.apply_core(None, Some(data), cx));
    h.draw();
    assert_eq!(resizes(&mut h), 1, "with room it asks once");
}

/// Bold, italic, faint, underline and strikethrough.
fn attributes(bg: [u8; 3], fg: [u8; 3]) {
    let mut h = Harness::open(900., 420.);
    h.attach(
        100,
        24,
        "M\x1b[1mM\x1b[0m\x1b[3mM\x1b[0m\x1b[2mM\x1b[0m\r\n\
         \x1b[4m   \x1b[0m\r\n\x1b[9m   \x1b[0m\r\n   ",
    );
    let shot = h.draw();
    let plain = shot.ink(0, 0, 1, bg);
    let bold = shot.ink(1, 0, 1, bg);
    let italic = shot.ink(2, 0, 1, bg);
    assert!(plain > 10, "plain M has ink");
    assert!(bold > plain, "bold M has more ink ({bold} vs {plain})");
    assert_ne!(italic, plain, "italic M differs from upright");
    // Faint text is the foreground at 60 percent over the background: no pixel reaches full.
    let brightest = shot.count(3, 0, 1, |p| p[0] > 250);
    assert_eq!(brightest, 0, "faint text never reaches full brightness");
    assert!(shot.ink(3, 0, 1, bg) > 10);
    // An underline is a rule of the foreground colour, a cell wide, below the baseline.
    let rule = |row: usize| shot.count(0, row, 3, |p| near(p, fg));
    let (cell_pixels, _) = (shot.cell.0 * shot.scale, 0);
    assert!(
        rule(1) as f32 >= cell_pixels * 3.0 * 0.9,
        "underline spans three cells ({})",
        rule(1)
    );
    assert!(
        rule(2) as f32 >= cell_pixels * 3.0 * 0.9,
        "strikethrough spans three cells ({})",
        rule(2)
    );
    assert_eq!(rule(3), 0, "plain blanks draw nothing");
    // The strike is higher in the cell than the underline.
    let first_rule_row = |row: usize| {
        let (x, y) = shot.cell_origin(1, row);
        let mut dy = 0.0;
        while dy < shot.cell.1 {
            if near(shot.at(x + 2.0, y + dy), fg) {
                return dy;
            }
            dy += 1.0 / shot.scale;
        }
        panic!("no rule in row {row}");
    };
    assert!(
        first_rule_row(2) < first_rule_row(1),
        "strike above underline"
    );
}

/// CJK, emoji and a combining mark take their cells and are drawn, with fallback fonts.
/// A row's background fills exactly its cells, top to bottom edge, over the same rows as its
/// glyphs: padded SGR rows, an erase to the end of the line, and a wide character. Narrowing the
/// terminal reflows as xterm.js does: written cells past the new width wrap onto a row of their
/// own, while the background an erase left is cut at the new width instead of wrapping (Ghostty
/// alone wrapped it, which drew a diff as text rows between partly coloured ones).
fn background_bands_match_their_rows(bg: [u8; 3]) {
    let green = rgb(u32::from(Theme::default().ansi[2].0) << 16
        | u32::from(Theme::default().ansi[2].1) << 8
        | u32::from(Theme::default().ansi[2].2));
    let mut h = Harness::open(900., 420.);
    h.attach(
        40,
        8,
        &format!(
            "\x1b[42m{:<30}\x1b[0m\r\n\x1b[42m{:<30}\x1b[0m\r\n\
             \x1b[42m 3 erased\x1b[K\x1b[0m\r\n\x1b[42m\u{4e16}\x1b[0mz",
            " 1 +fn x", " 2 +    y"
        ),
    );
    let shot = h.draw();
    let inset = 1.5 / shot.scale;
    let edges = |col: usize, row: usize| {
        let (x, y) = shot.cell_origin(col, row);
        let x = x + shot.cell.0 / 2.0;
        [shot.at(x, y + inset), shot.at(x, y + shot.cell.1 - inset)]
    };
    for row in 0..3 {
        // The band covers the row's whole height at its first, middle and last column (the
        // erase runs to the edge of the grid), and stops there: the next row starts clean.
        for col in [0, 15, 29] {
            for edge in edges(col, row) {
                assert!(near(edge, green), "row {row} col {col} band edge {edge:?}");
            }
        }
        if row < 2 {
            assert!(
                near(shot.center(30, row), bg),
                "row {row} stops at its 30 cells"
            );
        } else {
            assert!(
                near(shot.center(39, row), green),
                "the erase reaches the last column"
            );
        }
        // The row's glyphs sit inside its band.
        assert!(
            shot.count(1, row, 1, |p| differs(p, green)) > 4,
            "ink on row {row}"
        );
    }
    // A wide character's background covers both of its cells, and only those.
    for col in [0, 1] {
        for edge in edges(col, 3) {
            assert!(near(edge, green), "wide cell {col} band {edge:?}");
        }
    }
    assert!(
        !near(shot.center(2, 3), green),
        "the cell after the wide one"
    );

    // At 60 columns, an erased green row then a padded one, narrowed to 40.
    let mut h = Harness::open(900., 420.);
    h.attach(
        60,
        8,
        &format!(
            "\x1b[42m 1 erased\x1b[K\x1b[0m\r\n\x1b[42m{:<60}\x1b[0m\r\nend",
            " 2 padded"
        ),
    );
    h.output("\x1b[8;8;40t");
    let shot = h.draw();
    // The erased row is green to the new edge and nothing of it wraps: the padded row follows.
    assert!(
        near(shot.center(39, 0), green),
        "the erase keeps the new width"
    );
    assert!(
        shot.count(1, 1, 1, |p| differs(p, green)) > 4,
        "the padded row's text is on the next row, not a wrapped band"
    );
    // The padded row's last 20 written cells wrap onto a row of their own.
    assert!(near(shot.center(10, 2), green) && near(shot.center(25, 2), bg));
    assert!(shot.ink(0, 3, 3, bg) > 4, "then the text after it");

    // Widened back (the wider window takes the size again), the wrapped band rejoins its row.
    h.output("\x1b[8;8;60t");
    let shot = h.draw();
    assert!(
        near(shot.center(50, 1), green),
        "the padded row is whole again"
    );
    assert!(
        shot.ink(0, 2, 3, bg) > 4,
        "and the text after it moves back up"
    );
}

fn wide_and_emoji(bg: [u8; 3]) {
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "\u{4e16}\u{754c}ab\r\n\u{1f600}x\r\ne\u{301}z");
    let shot = h.draw();
    // Each CJK character is ink across its two cells; the next cell starts the next glyph.
    assert!(
        shot.ink(0, 0, 1, bg) > 10 && shot.ink(1, 0, 1, bg) > 10,
        "first wide character spans two cells"
    );
    assert!(
        shot.ink(2, 0, 1, bg) > 10 && shot.ink(3, 0, 1, bg) > 10,
        "second wide character spans two cells"
    );
    assert!(shot.ink(4, 0, 1, bg) > 4, "'a' follows in the fifth cell");
    // The emoji is coloured: it has pixels that are not grey, in its two cells.
    let coloured = shot.count(0, 1, 2, |p| {
        let (hi, lo) = (p.iter().max().unwrap(), p.iter().min().unwrap());
        hi - lo > 60
    });
    assert!(coloured > 20, "emoji is drawn in colour ({coloured})");
    assert!(
        shot.ink(2, 1, 1, bg) > 4,
        "'x' follows the emoji in the third cell"
    );
    // The accent shares the cell of its base letter, and 'z' keeps the second cell.
    assert!(shot.ink(0, 2, 1, bg) > 4);
    assert!(shot.ink(1, 2, 1, bg) > 4);

    // A block cursor on a wide character covers both of its cells, edge to edge.
    h.focus();
    h.output("\x1b[1;1H");
    let shot = h.draw();
    let inset = 1.0 / shot.scale;
    for col in [0, 1] {
        let (x, y) = shot.cell_origin(col, 0);
        let corner = shot.at(x + shot.cell.0 - inset, y + inset);
        assert!(
            near(corner, rgb(0xffffff)),
            "cursor covers column {col}: {corner:?}"
        );
    }
    let (x, y) = shot.cell_origin(2, 0);
    assert!(
        near(shot.at(x + shot.cell.0 - inset, y + inset), bg),
        "and stops at the character's second cell"
    );
}

/// The owner fits the pane and asks for it once; a view that doesn't own the size takes the
/// core's and never asks.
fn resize_authority() {
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "prompt$ ");
    // The replay's size marker set the grid; nothing has been laid out yet.
    assert_eq!(h.view(|v, _| v.grid_size()), (80, 24));
    let shot = h.draw();
    let fitted = h.view(|v, _| v.fitted_size()).unwrap();
    assert!(fitted.0 >= MIN_COLS && fitted.1 > 1);
    // The owner tells the core the size it fits, once, right after attaching.
    assert_eq!(h.sent(), vec![ToCore::Resize(fitted.0, fitted.1)]);
    h.draw();
    assert_eq!(h.sent(), vec![], "an unchanged pane asks nothing more");
    // The core applies it and announces it in the stream; the grid follows.
    h.output(&format!("\x1b[8;{};{}t", fitted.1, fitted.0));
    assert_eq!(h.view(|v, _| v.grid_size()), fitted);
    let _ = shot;
    // A smaller pane asks again, with a size the cell and pane explain.
    h.resize(700., 300.);
    h.draw();
    let smaller = h.view(|v, _| v.fitted_size()).unwrap();
    assert!(
        smaller.0 < fitted.0 && smaller.1 < fitted.1,
        "{smaller:?} vs {fitted:?}"
    );
    assert_eq!(h.sent(), vec![ToCore::Resize(smaller.0, smaller.1)]);
    // The pane's cells: width and height divide the padded pane exactly.
    let cell = h.view(|v, _| v.cell_size()).unwrap();
    let (cw, ch) = (f32::from(cell.width), f32::from(cell.height));
    assert_eq!(smaller.0, ((700. - 2. * PAD_X) / cw + 0.01).floor() as u16);
    assert_eq!(smaller.1, ((300. - 2. * PAD_Y) / ch + 0.01).floor() as u16);

    // A view that doesn't hold the resize lease never sends a size and takes the core's.
    let mut other = Harness::open(900., 420.);
    other.attach_as(true, false, 120, 40, "");
    other.draw();
    other.resize(700., 300.);
    other.draw();
    assert_eq!(
        other.sent(),
        vec![],
        "a view without the resize lease sends no size"
    );
    assert_eq!(other.view(|v, _| v.grid_size()), (120, 40));
    other.output("\x1b[8;50;90t");
    assert_eq!(other.view(|v, _| v.grid_size()), (90, 50));
    // It still draws what the program draws at that size.
    other.output("\x1b[1;1Hfar");
    let shot = other.draw();
    assert!(shot.ink(0, 0, 3, rgb(0x000000)) > 10);
}

/// Below 80 columns the font shrinks, down to a floor, instead of the grid.
fn narrow_panes_shrink_the_font() {
    let mut h = Harness::open(900., 420.);
    h.attach(80, 24, "");
    h.draw();
    let normal = h.view(|v, _| v.font_px()).unwrap();
    assert!(
        (normal - 13.0).abs() < 0.01,
        "a wide pane keeps the base size"
    );

    h.resize(560., 420.);
    h.draw();
    let (cols, _) = h.view(|v, _| v.fitted_size()).unwrap();
    let shrunk = h.view(|v, _| v.font_px()).unwrap();
    assert!(cols >= MIN_COLS, "{cols} columns in a narrow pane");
    assert!(
        shrunk < normal && shrunk >= MIN_FONT_PX,
        "font shrank to {shrunk}"
    );

    // Past the floor the grid gives way.
    h.resize(300., 420.);
    h.draw();
    let (cols, _) = h.view(|v, _| v.fitted_size()).unwrap();
    assert!(cols < MIN_COLS, "{cols} columns in a very narrow pane");
    assert!((h.view(|v, _| v.font_px()).unwrap() - MIN_FONT_PX).abs() < 0.01);
}

/// Keys, paste, the wheel and the mouse go to the program as the program asked.
fn input_and_scrolling() {
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "");
    h.draw();
    h.sent();

    let typed =
        |h: &mut Harness, event: KeyDownEvent| -> bool { h.view(|v, cx| v.key_down(&event, cx)) };
    assert!(typed(&mut h, key("a", Some("a"))));
    assert!(typed(&mut h, key("enter", None)));
    assert!(typed(&mut h, key("ctrl-c", None)));
    assert!(typed(&mut h, key("up", None)));
    assert!(
        !typed(&mut h, key("cmd-c", None)),
        "command chords belong to the app"
    );
    assert!(
        !typed(&mut h, key("shift", None)),
        "a modifier alone sends nothing"
    );
    let sent: Vec<u8> = h
        .sent()
        .into_iter()
        .flat_map(|m| match m {
            ToCore::Input(b) => b,
            other => panic!("{other:?}"),
        })
        .collect();
    assert_eq!(sent, b"a\r\x03\x1b[A");

    // Bracketed paste only when the program asked.
    h.view(|v, cx| v.paste("one\ntwo", cx));
    assert_eq!(h.sent(), vec![ToCore::Input(b"one\rtwo".to_vec())]);
    h.output("\x1b[?2004h");
    h.view(|v, cx| v.paste("one\ntwo", cx));
    assert_eq!(
        h.sent(),
        vec![ToCore::Input(b"\x1b[200~one\ntwo\x1b[201~".to_vec())]
    );

    // Kitty keyboard flags the program set.
    h.output("\x1b[>1u");
    typed(&mut h, key("escape", None));
    assert_eq!(h.sent(), vec![ToCore::Input(b"\x1b[27u".to_vec())]);
    h.output("\x1b[<u");

    // The wheel scrolls history on the primary screen; typing returns to the bottom.
    for line in 0..80 {
        h.output(&format!("history {line}\r\n"));
    }
    h.draw();
    let bottom = h.view(|v, _| v.frame().row_text(0));
    h.view(|v, cx| v.scroll_wheel(&wheel(2.0), cx));
    let scrolled = h.view(|v, _| v.frame().row_text(0));
    assert_ne!(scrolled, bottom);
    let old: usize = scrolled.trim_start_matches("history ").parse().unwrap();
    let live: usize = bottom.trim_start_matches("history ").parse().unwrap();
    assert!(old < live, "scrolled back from {live} to {old}");
    assert_eq!(h.sent(), vec![], "scrolling history sends nothing");
    h.view(|v, cx| v.scroll_wheel(&wheel(-1.0), cx));
    assert!(
        h.view(|v, _| v.frame().row_text(0)) != scrolled,
        "the wheel turns both ways"
    );
    assert!(typed(&mut h, key("a", Some("a"))));
    assert_eq!(
        h.view(|v, _| v.frame().row_text(0)),
        bottom,
        "typing returns to the live screen"
    );
    h.sent();

    // On the alternate screen without the mouse the wheel types arrow keys.
    h.output("\x1b[?1049h");
    h.view(|v, cx| v.scroll_wheel(&wheel(1.0), cx));
    let arrows = h.sent();
    assert_eq!(arrows.len(), 1);
    assert!(matches!(&arrows[0], ToCore::Input(b) if b.starts_with(b"\x1b[A") && b.len() % 3 == 0));
    // With the mouse on, the program gets wheel buttons at the pointer.
    h.output("\x1b[?1000h\x1b[?1006h");
    h.draw();
    h.view(|v, cx| v.scroll_wheel(&wheel(1.0), cx));
    let reports = h.sent();
    assert!(
        matches!(&reports[0], ToCore::Input(b) if b.starts_with(b"\x1b[<64;")),
        "{reports:?}"
    );

    // Clicks reach a program that takes the mouse; shift keeps them.
    let top = h.top();
    let down = h.view(|v, _| {
        v.mouse(
            perch_native::terminal::vt::MouseAction::Press,
            Some(gpui::MouseButton::Left),
            point(px(PAD_X + 20.), px(top + 20.)),
            Modifiers::default(),
        )
    });
    assert!(down);
    let sent = h.sent();
    assert!(
        matches!(&sent[0], ToCore::Input(b) if b.starts_with(b"\x1b[<0;") && b.ends_with(b"M")),
        "{sent:?}"
    );
    let up = h.view(|v, _| {
        v.mouse(
            perch_native::terminal::vt::MouseAction::Release,
            Some(gpui::MouseButton::Left),
            point(px(PAD_X + 20.), px(top + 20.)),
            Modifiers::default(),
        )
    });
    assert!(up);
    assert!(matches!(&h.sent()[0], ToCore::Input(b) if b.ends_with(b"m")));
    let shifted = h.view(|v, _| {
        v.mouse(
            perch_native::terminal::vt::MouseAction::Press,
            Some(gpui::MouseButton::Left),
            point(px(30.), px(30.)),
            Modifiers::shift(),
        )
    });
    assert!(!shifted, "shift keeps the mouse for the terminal");
    assert_eq!(h.sent(), vec![]);
    // The release of a press the program never saw is not reported to it either.
    let unseen = h.view(|v, _| {
        v.mouse(
            perch_native::terminal::vt::MouseAction::Release,
            Some(gpui::MouseButton::Left),
            point(px(30.), px(30.)),
            Modifiers::default(),
        )
    });
    assert!(!unseen, "the release is the terminal's own too");
    assert_eq!(h.sent(), vec![]);

    // Without the input lease nothing is typed.
    let mut watcher = Harness::open(900., 420.);
    watcher.attach_as(false, false, 80, 24, "watching");
    watcher.draw();
    assert!(!watcher.view(|v, cx| v.key_down(&key("a", Some("a")), cx)));
    watcher.view(|v, cx| v.paste("x", cx));
    assert_eq!(watcher.sent(), vec![]);
    // Only the view that owns the input and the size answers the program's queries.
    watcher.output("\x1b[5n");
    assert_eq!(watcher.sent(), vec![], "a watching view does not answer");
    h.output("\x1b[5n");
    assert_eq!(h.sent(), vec![ToCore::Input(b"\x1b[0n".to_vec())]);
    // The key encoder is not involved at all for a key that types nothing.
    let mut vt = perch_native::terminal::vt::Vt::new(80, 24);
    assert_eq!(
        key_bytes(&mut vt, &Keystroke::parse("cmd-q").unwrap(), false),
        None
    );
}

/// Picking a session gives the main area a terminal for it, only when there is a core to
/// find; picking the same one again keeps it, another replaces it.
fn workspace_attaches_the_open_session() {
    use perch_native::sidebar::Model;
    use perch_native::ui::Workspace;

    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let pick = |cx: &mut HeadlessAppContext, window: WindowHandle<Workspace>, id: &str| {
        window
            .update(cx, |workspace, _, cx| {
                workspace.sidebar().update(cx, |sidebar, cx| {
                    sidebar.open("local".into(), id.into(), Some("terminal".into()), cx)
                })
            })
            .unwrap();
        cx.run_until_parked();
        window
            .update(cx, |workspace, _, _| workspace.terminal().cloned())
            .unwrap()
    };

    // No core to attach to: the main area keeps its quiet title and makes no terminal.
    let bare = cx
        .open_window(size(px(640.), px(360.)), |_, cx| {
            cx.new(|cx| Workspace::new(Model::default(), None, cx))
        })
        .unwrap();
    assert!(pick(&mut cx, bare, "alpha").is_none());

    // A core that cannot be found shows as a failed terminal, not as nothing.
    let lost = cx
        .open_window(size(px(640.), px(360.)), |_, cx| {
            cx.new(|cx| {
                Workspace::new(Model::default(), None, cx)
                    .with_core(|| Err(anyhow::anyhow!("no core is running")))
            })
        })
        .unwrap();
    let first = pick(&mut cx, lost, "alpha").expect("a terminal for the session");
    let status = first.read_with(&cx, |view, _| view.status().clone());
    assert!(
        matches!(&status, Status::Failed(reason) if reason.contains("no core is running")),
        "{status:?}"
    );
    assert_eq!(pick(&mut cx, lost, "alpha").unwrap(), first, "same session");
    assert_ne!(
        pick(&mut cx, lost, "beta").unwrap(),
        first,
        "another session"
    );
}

/// A dropped connection leaves the screen as it was and says so; it is not an exit.
fn disconnect_keeps_the_screen() {
    let mut h = Harness::open(900., 420.);
    let events = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    let seen = events.clone();
    let subscription = h
        .window
        .update(&mut h.cx, |_, _, cx| {
            let view = cx.entity();
            cx.subscribe(&view, move |_, _, event: &TerminalEvent, _| {
                seen.borrow_mut().push(event.clone())
            })
        })
        .unwrap();
    h.attach(80, 24, "\x1b]2;the title\x07still here\r\n");
    h.draw();
    let before = h.view(|v, _| v.frame().row_text(0));
    assert_eq!(before, "still here");
    assert_eq!(h.view(|v, _| v.title().to_string()), "the title");
    h.say(FromCore::Disconnected(
        "the core closed the connection".into(),
    ));
    assert!(matches!(
        h.view(|v, _| v.status().clone()),
        Status::Disconnected(_)
    ));
    assert_eq!(
        h.view(|v, _| v.frame().row_text(0)),
        before,
        "the screen is kept"
    );
    let shot = h.draw();
    assert!(shot.ink(0, 0, 10, rgb(0x000000)) > 20, "and still drawn");
    assert!(
        !h.view(|v, cx| v.key_down(&key("a", Some("a")), cx)),
        "nothing is typed into a dropped terminal"
    );
    assert_eq!(
        h.sent()
            .iter()
            .filter(|m| matches!(m, ToCore::Input(_)))
            .count(),
        0
    );
    // Only the core saying so marks the shell as ended.
    h.say(FromCore::Exited(3));
    assert_eq!(h.view(|v, _| v.status().clone()), Status::Exited(3));
    // An exit has no banner, and alone it does not finish the session: the core's word that the
    // agent exited does, once.
    assert_eq!(
        h.view(|v, _| v.agent_control()["sleeping"].clone()),
        serde_json::json!(false)
    );
    assert!(!events.borrow().contains(&TerminalEvent::Finished));
    use perch_core::agent_fleet::AgentState;
    use perch_native::terminal::attach::AgentInfo;
    let exited = AgentInfo {
        state: AgentState::Exited,
        input: true,
        resize: true,
        input_elsewhere: false,
        resize_on_device: false,
    };
    h.say(FromCore::Agent(exited));
    h.say(FromCore::Agent(exited));
    assert_eq!(
        events
            .borrow()
            .iter()
            .filter(|e| **e == TerminalEvent::Finished)
            .count(),
        1,
        "the tab is told once that its session is done"
    );
    let events = events.borrow();
    assert!(events.contains(&TerminalEvent::Title("the title".into())));
    assert!(events
        .iter()
        .any(|e| matches!(e, TerminalEvent::Status(Status::Disconnected(_)))));
    drop(subscription);
}

/// Text an input method is composing shows at the cursor, underlined, and reaches the shell
/// only once committed. A pane taken off screen drops it and tells the program it lost focus.
fn input_method_composition() {
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "hi\x1b[?1004h");
    h.focus();
    let before = h.draw();
    let bg = before.at(450., 300.);
    assert!(
        h.sent()
            .iter()
            .any(|m| matches!(m, ToCore::Input(b) if b == b"\x1b[I")),
        "focus-in reaches a program that asked"
    );
    fn ime<R>(
        h: &mut Harness,
        f: impl FnOnce(&mut TerminalView, &mut Window, &mut gpui::Context<TerminalView>) -> R,
    ) -> R {
        h.window
            .update(&mut h.cx, |view, window, cx| f(view, window, cx))
            .unwrap()
    }
    ime(&mut h, |v, w, cx| {
        v.replace_and_mark_text_in_range(None, "\u{3042}", None, w, cx)
    });
    assert_eq!(
        ime(&mut h, |v, w, cx| v.marked_text_range(w, cx)),
        Some(0..1),
        "the composition is marked"
    );
    let shot = h.draw();
    // "hi" holds columns 0..2: the wide character covers two cells from the cursor, underlined.
    assert_eq!(
        before.ink(3, 0, 1, bg),
        0,
        "the cell after the cursor is empty"
    );
    assert!(
        shot.ink(3, 0, 1, bg) > 0,
        "the preview covers two cells from the cursor"
    );
    let rule = shot.count(2, 0, 2, |p| near(p, rgb(0xffffff)));
    assert!(rule > 0, "and underlined in the text colour");
    assert!(
        h.sent().iter().all(|m| !matches!(m, ToCore::Input(_))),
        "nothing is sent while composing"
    );
    ime(&mut h, |v, w, cx| {
        assert!(v
            .bounds_for_range(
                1..1,
                Bounds::from_corners(point(px(0.), px(0.)), point(px(900.), px(420.))),
                w,
                cx
            )
            .is_some());
    });
    ime(&mut h, |v, w, cx| {
        v.replace_text_in_range(None, "\u{3042}", w, cx)
    });
    assert_eq!(ime(&mut h, |v, w, cx| v.marked_text_range(w, cx)), None);
    assert_eq!(
        h.sent()
            .into_iter()
            .filter_map(|m| match m {
                ToCore::Input(b) => Some(b),
                _ => None,
            })
            .collect::<Vec<_>>(),
        vec!["\u{3042}".as_bytes().to_vec()],
        "the commit is typed once"
    );
    // Off screen: composition is dropped and the program hears focus leave.
    ime(&mut h, |v, w, cx| {
        v.replace_and_mark_text_in_range(None, "x", None, w, cx)
    });
    h.view(|v, cx| v.set_visible(false, cx));
    assert_eq!(ime(&mut h, |v, w, cx| v.marked_text_range(w, cx)), None);
    assert!(
        h.sent()
            .iter()
            .any(|m| matches!(m, ToCore::Input(b) if b == b"\x1b[O")),
        "focus-out reaches the program"
    );
}

/// Who owns the terminal shows in the pane's note, the named actions do their one thing, and
/// the ones that need a lease refuse without it.
fn ownership_and_named_actions() {
    use perch_core::agent_fleet::AgentState;
    use perch_native::terminal::actions::{Action, Scroll};
    use perch_native::terminal::attach::AgentInfo;
    let info = |state, input, resize, input_elsewhere, resize_on_device| AgentInfo {
        state,
        input,
        resize,
        input_elsewhere,
        resize_on_device,
    };
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "");
    h.focus();
    h.draw();
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string)),
        None,
        "the owner is told nothing"
    );
    assert!(h.view(|v, _| v.agent_control()["control"].is_null()));
    assert!(
        !h.view(|v, cx| v.perform(Action::TakeControl, cx)),
        "nothing to take"
    );

    // Another view takes the leases after attaching: this one is read-only and says who.
    h.say(FromCore::Agent(info(
        AgentState::Idle,
        false,
        false,
        true,
        false,
    )));
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string))
            .as_deref(),
        Some("Another view is typing in this agent")
    );
    assert_eq!(
        h.view(|v, _| v.agent_control()["control"].clone()),
        serde_json::json!({"label": "Take control", "disabled": false})
    );
    assert!(!h.view(|v, _| v.can_type()));
    h.sent();
    h.view(|v, cx| v.key_down(&key("x", Some("x")), cx));
    assert_eq!(h.sent(), vec![], "a view without the lease types nothing");
    assert!(
        !h.view(|v, cx| v.perform(Action::Kill, cx)),
        "kill needs the input lease"
    );
    assert!(
        !h.view(|v, cx| v.perform(Action::Paste, cx)),
        "paste needs the input lease"
    );
    assert!(h.view(|v, cx| v.perform(Action::TakeControl, cx)));
    assert_eq!(h.sent(), vec![ToCore::TakeControl]);
    // Until the core answers, the button says it is taking control and does nothing more.
    assert_eq!(
        h.view(|v, _| v.agent_control()["control"].clone()),
        serde_json::json!({"label": "Taking control\u{2026}", "disabled": true})
    );

    h.say(FromCore::Agent(info(
        AgentState::Idle,
        false,
        false,
        false,
        false,
    )));
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string))
            .as_deref(),
        Some("Viewing agent")
    );
    assert_eq!(
        h.view(|v, _| v.agent_control()["pending"].clone()),
        false,
        "the core's answer ends the take-over"
    );
    h.say(FromCore::Agent(info(
        AgentState::Idle,
        true,
        false,
        false,
        true,
    )));
    // Typing here and a phone sizing it, without shared typing: as the web's, nothing to say.
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string)),
        None
    );
    h.say(FromCore::Agent(info(
        AgentState::Reconnecting,
        true,
        true,
        false,
        false,
    )));
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string))
            .as_deref(),
        Some("Reconnecting\u{2026}")
    );

    // The lease comes back: typing works and the size is told again.
    h.say(FromCore::Agent(info(
        AgentState::Idle,
        true,
        true,
        false,
        false,
    )));
    assert_eq!(
        h.view(|v, _| v.agent_control()["label"].as_str().map(str::to_string)),
        None
    );
    h.draw();
    assert!(
        h.sent().iter().any(|m| matches!(m, ToCore::Resize(..))),
        "size told again"
    );
    type_keys(&mut h, "x");
    assert_eq!(h.sent(), vec![ToCore::Input(b"x".to_vec())]);

    // Scrolling moves the view and tells nobody; clear empties the history and tells nobody.
    for line in 0..80 {
        h.output(&format!("history {line}\r\n"));
    }
    h.draw();
    h.sent();
    let live = h.view(|v, _| v.frame().row_text(0));
    let top = |h: &mut Harness| h.view(|v, _| v.frame().row_text(0));
    let n = |text: String| -> usize { text.trim_start_matches("history ").parse().unwrap() };
    assert!(h.view(|v, cx| v.perform(Action::Scroll(Scroll::Pages(-1.0)), cx)));
    assert_eq!(
        n(top(&mut h)),
        n(live.clone()) - 24,
        "a page is the row count"
    );
    h.view(|v, cx| v.perform(Action::Scroll(Scroll::Lines(5)), cx));
    assert_eq!(n(top(&mut h)), n(live.clone()) - 19);
    // The web terminal's chords do the same: Command-Up and Command-Down, Command-K.
    assert!(h.view(|v, cx| v.key_down(&key("cmd-up", None), cx)));
    assert_eq!(top(&mut h), "history 0", "the oldest line");
    assert!(h.view(|v, cx| v.key_down(&key("cmd-down", None), cx)));
    assert_eq!(top(&mut h), live, "back at the live screen");
    assert_eq!(
        h.sent(),
        vec![],
        "moving the view tells the program nothing"
    );
    assert!(h.view(|v, cx| v.key_down(&key("cmd-k", None), cx)));
    h.view(|v, cx| v.perform(Action::Scroll(Scroll::Top), cx));
    assert_eq!(top(&mut h), live, "no history is left above the screen");
    assert_eq!(h.sent(), vec![], "clearing tells the program nothing");

    // Select all, copy and paste through the named actions, and find.
    let clipboard = std::rc::Rc::new(MemoryClipboard::new(None));
    h.view(|v, _| v.set_clipboard(clipboard.clone()));
    assert!(
        !h.view(|v, cx| v.perform(Action::Copy, cx)),
        "nothing selected"
    );
    h.view(|v, cx| v.perform(Action::SelectAll, cx));
    assert!(h.view(|v, cx| v.perform(Action::Copy, cx)));
    assert!(clipboard.text().is_some_and(|t| t.contains("history 79")));
    clipboard.write_text_for_test("pasted");
    assert!(h.view(|v, cx| v.perform(Action::Paste, cx)));
    assert!(h
        .sent()
        .iter()
        .any(|m| matches!(m, ToCore::Input(b) if b == b"pasted")));
    h.view(|v, cx| v.perform(Action::Find, cx));
    assert!(h.view(|v, _| v.find_open()));

    // Kill with the lease asks the core to end the shell.
    assert!(h.view(|v, cx| v.perform(Action::Kill, cx)));
    assert_eq!(
        h.sent(),
        vec![ToCore::Kill {
            stop_sub_sessions: false
        }]
    );

    // A hibernated agent exits its terminal but is not lost.
    h.say(FromCore::Agent(info(
        AgentState::Sleeping,
        true,
        true,
        false,
        false,
    )));
    h.say(FromCore::Exited(0));
    assert_eq!(
        h.view(|v, _| v.agent_control()["sleeping"].clone()),
        serde_json::json!(true),
        "Resume agent, not an exit"
    );
}

/// Rows rarely fill the pane: what is left is split above and below the grid, and a pointer on
/// the grid reaches the cell drawn under it (the first cell, at the top of the pane's slack, is
/// not row 0 of the pane).
fn the_grid_is_centred_in_its_pane() {
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "\x1b[?1000h\x1b[?1006h\x1b[41m ");
    h.focus();
    let shot = h.draw();
    h.sent();
    let (cw, ch) = shot.cell;
    assert!(shot.top > 0.0, "the pane has height to spare");
    let red = Theme::default().ansi[1];
    assert!(
        near(
            shot.center(0, 0),
            rgb(u32::from(red.0) << 16 | u32::from(red.1) << 8 | u32::from(red.2))
        ),
        "the first cell is drawn at the centred origin"
    );
    assert!(
        differs(shot.at(cw / 2.0, shot.top - 1.0), shot.center(0, 0)),
        "nothing is drawn in the slack above the grid"
    );
    // SGR reports are 1-based: the cell under the pointer, and the first row for the slack above.
    for (x, y, want) in [
        (2.5 * cw, shot.top + 2.5 * ch, "\x1b[<0;3;3M"),
        (0.5 * cw, shot.top + 0.5 * ch, "\x1b[<0;1;1M"),
        (0.5 * cw, shot.top - 1.0, "\x1b[<0;1;1M"),
        (0.5 * cw, shot.top + 23.5 * ch, "\x1b[<0;1;24M"),
    ] {
        h.press(MouseButton::Left, x, y, Modifiers::default());
        assert_eq!(
            h.sent(),
            vec![ToCore::Input(want.as_bytes().to_vec())],
            "a click at y {y}"
        );
        h.release(MouseButton::Left, x, y, Modifiers::default());
        h.sent();
    }
}

/// A mouse report in the old X10 format whose coordinate is past column 95 is not text, which is
/// all the core takes, so it is dropped rather than sent with the wrong position.
fn x10_mouse_reports_past_the_text_range() {
    let mut h = Harness::open(1900., 420.);
    h.attach(200, 24, "\x1b[?1000h");
    h.focus();
    h.draw();
    h.sent();
    let cw = h.cell_width();
    let top = h.top();
    h.press(
        MouseButton::Left,
        1.0 + 10.0 * cw,
        top + 5.0,
        Modifiers::default(),
    );
    let near_origin = h.sent();
    assert!(
        matches!(&near_origin[..], [ToCore::Input(b)] if b.starts_with(b"\x1b[M") && b.len() == 6),
        "{near_origin:?}"
    );
    h.press(
        MouseButton::Left,
        1.0 + 150.0 * cw,
        top + 5.0,
        Modifiers::default(),
    );
    assert_eq!(h.sent(), vec![], "a report that is not text is not sent");
}

/// One screen with everything the terminal draws: the colour cube and a truecolour ramp, text
/// styles, box drawing, blocks, braille and powerline shapes that fill their cells, wide text,
/// and the cursor. Pixels are checked; set `PERCH_NATIVE_SHOT_DIR` to look at the frame.
fn stress_screen(bg: [u8; 3], fg: [u8; 3]) {
    let mut h = Harness::open(900., 520.);
    let mut screen = String::new();
    // Rows 0..6: the 6x6x6 colour cube, 36 colours a row.
    for row in 0..6 {
        for n in 0..36 {
            screen.push_str(&format!("\x1b[48;5;{}m ", 16 + row * 36 + n));
        }
        screen.push_str("\x1b[0m\r\n");
    }
    // Row 6: the grayscale ramp. Row 7: a truecolour ramp.
    for n in 232..256 {
        screen.push_str(&format!("\x1b[48;5;{n}m "));
    }
    screen.push_str("\x1b[0m\r\n");
    for n in 0..64 {
        screen.push_str(&format!("\x1b[48;2;{};{};{}m ", n * 4, 255 - n * 4, 128));
    }
    screen.push_str("\x1b[0m\r\n");
    // Row 8: styles. Rows 9..12: a box. Row 12: blocks and braille. Row 13: powerline.
    // Row 14: wide text.
    screen.push_str("\x1b[1mbold\x1b[0m \x1b[3mital\x1b[0m \x1b[4mline\x1b[0m \x1b[9mstrk\x1b[0m \x1b[2mfaint\x1b[0m \x1b[31;1mred\x1b[0m\r\n");
    screen.push_str("\u{250c}\u{2500}\u{2500}\u{252c}\u{2500}\u{2500}\u{2510}\r\n");
    screen.push_str("\u{2502}  \u{2502}  \u{2502}\r\n");
    screen.push_str("\u{2514}\u{2500}\u{2500}\u{2534}\u{2500}\u{2500}\u{2518}\r\n");
    screen.push_str("\u{2588}\u{2593}\u{2592}\u{2591}\u{2580}\u{2584}\u{28ff}\u{2801}\r\n");
    screen.push_str("\x1b[44;37m\u{e0b0}\x1b[0m\r\n");
    // A kitty image (raw pixels: red, green, blue, white) over 4x2 cells two rows below.
    screen.push_str(
        "\x1b[17;1H\x1b_Ga=T,f=32,s=2,v=2,i=1,c=4,r=2,C=1,q=2;/wAA/wD/AP8AAP///////w==\x1b\\\x1b[15;1H",
    );
    // Icons the font does not have (a branch and a folder, as a prompt draws them) come from the
    // bundled symbols font, and a lone one has room for two cells.
    screen.push_str("\x1b[19;1H\u{e0a0} \u{f07b}x\u{f07b}\x1b[15;1H");
    screen.push_str("\u{65e5}\u{672c}\u{8a9e} \u{1f600}x");
    h.attach(100, 30, &screen);
    h.focus();
    let shot = h.draw();

    // The colour cube, the grayscale ramp and the truecolour ramp are the palette's colours.
    let level = |v: usize| if v == 0 { 0 } else { (55 + 40 * v) as u8 };
    for n in [16usize, 21, 46, 51, 196, 201, 226, 231, 100, 150] {
        let i = n - 16;
        let want = [level(i / 36), level(i / 6 % 6), level(i % 6)];
        let (row, col) = (i / 36, i % 36);
        assert!(
            near(shot.center(col, row), want),
            "256-colour {n}: {:?} vs {want:?}",
            shot.center(col, row)
        );
    }
    for (col, n) in [(0usize, 232usize), (11, 243), (23, 255)] {
        let v = (8 + 10 * (n - 232)) as u8;
        assert!(near(shot.center(col, 6), [v, v, v]), "gray {n}");
    }
    for col in [0usize, 20, 63] {
        let n = col as u8;
        assert!(
            near(shot.center(col, 7), [n * 4, 255 - n * 4, 128]),
            "truecolour {col}"
        );
    }

    // Styles: each draws ink the plain text does not, and the faint text is dimmer.
    assert!(shot.ink(0, 8, 4, bg) > 0 && shot.ink(5, 8, 4, bg) > 0);
    let underline_row = shot.count(10, 8, 4, |p| near(p, fg));
    assert!(
        underline_row > 0,
        "underline and text are in the foreground colour"
    );
    let (red_x, _) = shot.cell_origin(28, 8);
    assert!(
        (0..shot.cell.0 as usize * 3).any(|dx| {
            let p = shot.at(
                red_x + dx as f32,
                shot.cell_origin(0, 8).1 + shot.cell.1 / 2.0,
            );
            p[0] > 150 && p[1] < 90 && p[2] < 90
        }),
        "bold red text"
    );

    // Box drawing fits the cell exactly: lines meet at cell edges without gaps, corners reach
    // the middle of their cell and nothing is drawn in the empty quarter.
    let (cw, ch) = shot.cell;
    let mid = |col: usize, row: usize| {
        let (x, y) = shot.cell_origin(col, row);
        (x + cw / 2.0, y + ch / 2.0)
    };
    let edge = |col: usize, row: usize| {
        let (x, y) = shot.cell_origin(col, row);
        (x, y + ch / 2.0)
    };
    for col in [1usize, 2, 4, 5] {
        let (x, y) = mid(col, 9);
        assert!(near(shot.at(x, y), fg), "horizontal line in cell {col}");
        let (x, y) = edge(col, 9);
        assert!(
            near(shot.at(x, y), fg),
            "no seam between cells at column {col}"
        );
    }
    let (x, y) = mid(0, 9);
    assert!(near(shot.at(x, y), fg), "the corner reaches the middle");
    let (x0, y0) = shot.cell_origin(0, 9);
    assert!(
        near(shot.at(x0 + 1.0, y0 + 1.0), bg),
        "the corner leaves its empty quarter bare"
    );
    let (x, y) = mid(3, 10);
    assert!(
        near(shot.at(x, y), fg),
        "the vertical line of the tee below"
    );
    let (x, y) = mid(1, 10);
    assert!(near(shot.at(x, y), bg), "inside the box is empty");
    let (x, y) = (
        shot.cell_origin(3, 10).0 + cw / 2.0,
        shot.cell_origin(3, 10).1 + 0.5,
    );
    assert!(
        near(shot.at(x, y), fg)
            && near(shot.at(x, shot.cell_origin(3, 11).1 - 0.5 / shot.scale), fg),
        "verticals reach both edges"
    );

    // Blocks fill the cell exactly; shades are a blend; halves cover half; braille is dots.
    let full = shot.count(0, 12, 1, |p| near(p, fg));
    let all = shot.count(0, 12, 1, |_| true);
    assert_eq!(full, all, "a full block has no gaps");
    let shade = shot.center(3, 12);
    assert!(
        differs(shade, bg) && differs(shade, fg),
        "a light shade is a blend: {shade:?}"
    );
    let upper = shot.count(4, 12, 1, |p| near(p, fg));
    assert!(
        upper.abs_diff(all / 2) <= all / 20,
        "an upper half block covers half the cell"
    );
    let lower_top = shot.at(
        shot.cell_origin(5, 12).0 + cw / 2.0,
        shot.cell_origin(5, 12).1 + 1.0,
    );
    assert!(
        near(lower_top, bg),
        "a lower half block leaves the top empty"
    );
    let dots = shot.count(6, 12, 1, |p| near(p, fg));
    assert!(
        dots > 0 && dots < all,
        "a braille cell has dots, not a fill: {dots}/{all}"
    );

    // A powerline arrow fills the cell on its flat side and points to the other.
    let (x0, y0) = shot.cell_origin(0, 13);
    assert!(
        near(shot.at(x0 + cw * 0.05, y0 + ch * 0.5), rgb(0xc0c0c0))
            || differs(
                shot.at(x0 + cw * 0.05, y0 + ch * 0.5),
                shot.at(x0 + cw * 0.95, y0 + ch * 0.02)
            ),
        "the arrow is solid at its base"
    );
    assert!(shot.ink(0, 13, 1, bg) > 0);

    // Wide characters take two cells; the emoji is coloured.
    assert!(shot.ink(0, 14, 2, bg) > 0 && shot.ink(2, 14, 2, bg) > 0 && shot.ink(4, 14, 2, bg) > 0);
    assert!(
        shot.count(7, 14, 2, |p| {
            let (hi, lo) = (p.iter().max().unwrap(), p.iter().min().unwrap());
            hi - lo > 60
        }) > 0,
        "the emoji has colour"
    );
    // Icons: the branch has room for the cell after it, the folder before the x sits in its own,
    // and a last one has room again.
    assert!(shot.ink(0, 18, 2, bg) > 0, "the branch icon is drawn");
    assert!(shot.ink(2, 18, 1, bg) > 0, "the folder icon is drawn");
    assert!(shot.ink(3, 18, 1, bg) > 0, "the text after it is drawn");
    assert!(shot.ink(4, 18, 2, bg) > 0, "the icon at the end is drawn");
    let (x, y) = shot.cell_origin(0, 19);
    assert_eq!(
        shot.ink(0, 19, 6, bg),
        0,
        "the icons do not spill into the row below"
    );
    let _ = (x, y);
    // The image sits over its cells, its quadrants in their own colours.
    let (r, g, b, w) = (
        shot.center(0, 16),
        shot.center(3, 16),
        shot.center(0, 17),
        shot.center(3, 17),
    );
    assert!(r[0] > 100 && r[1] < 70 && r[2] < 70, "image red {r:?}");
    assert!(g[1] > 100 && g[0] < 70 && g[2] < 70, "image green {g:?}");
    assert!(b[2] > 100 && b[0] < 70 && b[1] < 70, "image blue {b:?}");
    assert!(w.iter().all(|c| *c > 100), "image white {w:?}");
    // The cursor sits after the last character, drawn as the focused block.
    let (x, y) = mid(10, 14);
    assert!(differs(shot.at(x, y), bg), "the cursor block");
}

/// The scrollbar: a thumb at the right edge that shows where the view is in the history, can be
/// grabbed and dragged or jumped by clicking the track, and is hidden when it cannot help.
/// A shell that reports its prompts (OSC 133) can be jumped through command by command, and a
/// command that failed leaves a red tick on the scrollbar where it ended.
fn failed_commands_are_ticked_and_prompts_jumped_to() {
    use perch_native::terminal::actions::Action;
    let mark = |rest: &str| format!("\x1b]133;{rest}\x1b\\");
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "");
    h.focus();
    h.draw();
    let mut stream = String::new();
    for n in 0..60 {
        let code = if n == 2 { 1 } else { 0 };
        stream += &format!(
            "{}$ cmd{n}\r\n{}out\r\nout\r\nout\r\n",
            mark("A"),
            mark("C")
        );
        stream += &mark(&format!("D;{code}"));
    }
    stream += &mark("A");
    h.output(&stream);
    let x = 900. - 4.;
    let shot = h.draw();
    // 241 rows in all; the failed command ended on row 12 (three commands of four rows).
    let track = shot.cell.1 * 24.0;
    let y = shot.top + track * 12.0 / 241.0 + 1.0;
    let tick = shot.at(x, y);
    assert!(
        tick[0] > tick[1] + 60,
        "a red tick where it ended: {tick:?}"
    );
    let elsewhere = shot.at(x, shot.top + track * 100.0 / 241.0);
    assert!(
        elsewhere[0] <= elsewhere[1] + 60,
        "and none where nothing failed: {elsewhere:?}"
    );

    let first = |h: &mut Harness| h.view(|v, _| v.frame().row_text(0));
    let live = first(&mut h);
    let mut seen = vec![live.clone()];
    while h.view(|v, cx| v.perform(Action::Command(-1), cx)) {
        seen.push(first(&mut h));
        assert!(seen.len() < 400, "the jumps end at the first prompt");
    }
    assert!(seen.len() > 10, "each jump moved the view: {}", seen.len());
    assert_eq!(first(&mut h), "$ cmd0", "the first prompt is at the top");
    assert!(h.view(|v, cx| v.perform(Action::Command(1), cx)));
    assert_ne!(first(&mut h), "$ cmd0", "and forward goes on");
    // Past the newest command is the live screen.
    while h.view(|v, cx| v.perform(Action::Command(1), cx)) {}
    assert_eq!(first(&mut h), live, "back at the bottom");
    assert!(!h.view(|v, cx| v.perform(Action::Command(1), cx)));
}

fn scrollbar_in_the_pane() {
    use perch_core::protocol::SettingsData;
    use perch_native::terminal::actions::{Action, Scroll};
    let mut h = Harness::open(900., 420.);
    h.attach(100, 24, "");
    h.focus();
    h.draw();
    let bg = h.draw().at(450., 300.);
    // Nothing to scroll: no bar.
    assert_eq!(h.draw().at(896., 200.), bg, "no history, no scrollbar");
    for line in 0..80 {
        h.output(&format!("history {line}\r\n"));
    }
    let x = 900. - 4.;
    let thumb = |shot: &Shot, y: f32| shot.at(x, y)[0] > 90;
    let shot = h.draw();
    let track = shot.cell.1 * 24.0;
    assert!(
        thumb(&shot, track - 20.),
        "the thumb is at the bottom on the live screen"
    );
    assert!(!thumb(&shot, 100.), "and not at the top");
    assert!(
        differs(shot.at(x, 100.), bg),
        "the rail runs the whole height"
    );
    h.sent();
    let first = |h: &mut Harness| h.view(|v, _| v.frame().row_text(0));
    let live = first(&mut h);

    // A click on the track jumps there; the program (no mouse mode here) hears nothing.
    h.press(MouseButton::Left, x, 100., Modifiers::default());
    h.release(MouseButton::Left, x, 100., Modifiers::default());
    let jumped = first(&mut h);
    assert_ne!(jumped, live, "the click scrolled");
    let shot = h.draw();
    assert!(thumb(&shot, 100.), "the thumb is under the pointer");
    assert!(
        h.view(|v, _| v.selection_text()).is_none(),
        "a click on the bar selects nothing"
    );
    assert_eq!(h.sent(), vec![]);

    // A drag of the thumb follows the pointer to the ends.
    h.press(MouseButton::Left, x, 100., Modifiers::default());
    for y in [60., 20., 0.] {
        h.view(|v, cx| {
            v.mouse_moved(
                &MouseMoveEvent {
                    position: point(px(x), px(y)),
                    pressed_button: Some(MouseButton::Left),
                    modifiers: Modifiers::default(),
                },
                cx,
            )
        });
    }
    h.release(MouseButton::Left, x, 0., Modifiers::default());
    assert_eq!(
        first(&mut h),
        "history 0",
        "dragged to the top of the history"
    );
    h.press(MouseButton::Left, x, 100., Modifiers::default());
    h.view(|v, cx| {
        v.mouse_moved(
            &MouseMoveEvent {
                position: point(px(x), px(track - 1.)),
                pressed_button: Some(MouseButton::Left),
                modifiers: Modifiers::default(),
            },
            cx,
        )
    });
    h.release(MouseButton::Left, x, track - 1., Modifiers::default());
    assert_eq!(first(&mut h), live, "dragged to the bottom");

    // Hidden on the alternate screen, with the setting off, and where the pane is too narrow.
    h.output("\x1b[?1049h");
    assert!(
        !thumb(&h.draw(), track - 20.),
        "no bar on the alternate screen"
    );
    h.output("\x1b[?1049l");
    assert!(thumb(&h.draw(), track - 20.));
    h.attach(4, 24, &"x\r\n".repeat(60));
    assert!(
        !thumb(&h.draw(), track - 20.),
        "no room for a bar in a pane of four columns"
    );
    h.attach(100, 24, &"y\r\n".repeat(60));
    assert!(thumb(&h.draw(), track - 20.));
    let live = first(&mut h);
    let mut data: SettingsData = serde_json::from_str(r#"{"theme":"x"}"#).unwrap();
    data.pane_scrollbars = false;
    h.view(|v, cx| v.apply_core(None, Some(data), cx));
    assert!(!thumb(&h.draw(), track - 20.), "the setting turns it off");
    h.press(MouseButton::Left, x, 100., Modifiers::default());
    h.release(MouseButton::Left, x, 100., Modifiers::default());
    assert_eq!(
        first(&mut h),
        live,
        "a click where the bar was does not scroll"
    );
    h.view(|v, cx| v.perform(Action::Scroll(Scroll::Top), cx));
    assert_eq!(first(&mut h), "history 0");
}

/// Kitty graphics: images a program sends are drawn where it put them, in pixels, whether sent
/// as raw pixels or a PNG and whether placed directly or by Unicode placeholders; the program
/// gets its acknowledgements; and an image that scrolls away is let go.
fn kitty_images() {
    const RGBA: &str = "/wAA/wD/AP8AAP///////w==";
    const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAAMIM/4EAAB/uBfsL2WiLAAAAAElFTkSuQmCC";
    let (red, green, blue, white) = ([255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]);
    let mut h = Harness::open(900., 520.);
    h.attach(100, 30, "");
    h.focus();
    h.draw();
    h.sent();
    // Raw RGBA, shown where the cursor is over 4x2 cells; the cursor stays. It asks for its
    // reply, which the program must get.
    h.output(&format!(
        "\x1b_Ga=T,f=32,s=2,v=2,i=1,c=4,r=2,C=1;{RGBA}\x1b\\"
    ));
    // A PNG, three rows down.
    h.output(&format!(
        "\x1b[4;1H\x1b_Ga=T,f=100,i=2,c=4,r=2,C=1,q=2;{PNG}\x1b\\"
    ));
    // A virtual placement: the image is shown by the placeholder cells, whose foreground
    // colour names it. Row 0 of the image first, then row 1 (U+0305 and U+030D are rows 0, 1).
    h.output(&format!(
        "\x1b[7;1H\x1b_Ga=T,U=1,f=32,s=2,v=2,i=9,c=4,r=2,q=2;{RGBA}\x1b\\"
    ));
    h.output("\x1b[38;5;9m\x1b[7;1H\u{10eeee}\u{305}\u{305}\u{10eeee}\u{10eeee}\u{10eeee}");
    h.output("\x1b[8;1H\u{10eeee}\u{30d}\u{305}\u{10eeee}\u{10eeee}\u{10eeee}\x1b[0m");
    let shot = h.draw();
    let sent = h.sent();
    assert!(
        sent.iter()
            .any(|m| matches!(m, ToCore::Input(b) if b.windows(8).any(|w| w == b"\x1b_Gi=1;O"))),
        "the program is told the image arrived: {sent:?}"
    );
    for (top, name) in [(0usize, "direct"), (3, "png"), (6, "placeholder")] {
        for (col, row, want) in [(0, 0, red), (3, 0, green), (0, 1, blue), (3, 1, white)] {
            // The image is scaled smoothly, so a cell's colour is its quadrant's, not exact.
            let got = shot.center(col, top + row);
            let hit = (0..3).all(|c| {
                if want[c] == 255 {
                    got[c] > 100
                } else {
                    got[c] < 70
                }
            });
            assert!(
                hit,
                "{name} image, cell ({col}, {row}): {got:?} vs {want:?}"
            );
        }
    }
    // One upload for each direct image, and one for each row of the placeholder image.
    assert_eq!(h.view(|v, _| v.uploaded_images()), 4, "uploaded");
    // An image scrolls with the text and is let go once it is off the screen.
    h.output(&"\r\n".repeat(60));
    let shot = h.draw();
    assert!(
        near(shot.center(0, 0), shot.at(450., 500.)),
        "the image scrolled away"
    );
    assert_eq!(h.view(|v, _| v.uploaded_images()), 0, "and was let go");
}

/// The Context Bridge is offered for a selection only where the core can do it and the
/// workspace is a local one; offering and capturing send nothing.
fn context_bridge_offer() {
    use perch_native::terminal::context::CAPABILITY;
    let mut h = Harness::open(900., 420.);
    let events = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
    let seen = events.clone();
    let _subscription = h
        .window
        .update(&mut h.cx, |_, _, cx| {
            let view = cx.entity();
            cx.subscribe(&view, move |_, _, event: &TerminalEvent, _| {
                seen.borrow_mut().push(event.clone())
            })
        })
        .unwrap();
    h.attach(100, 24, "error: the build failed\r\nsecond line\r\n");
    h.focus();
    h.draw();
    h.sent();
    let offers = |events: &std::rc::Rc<std::cell::RefCell<Vec<TerminalEvent>>>| {
        events
            .borrow()
            .iter()
            .filter(|e| matches!(e, TerminalEvent::AskAgentOffered(_)))
            .count()
    };
    let right_click = |h: &mut Harness, modifiers: Modifiers| {
        let (x, y) = h.pos((3, 0, 0.5));
        h.press(MouseButton::Right, x, y, modifiers);
        h.release(MouseButton::Right, x, y, modifiers);
    };
    let menus = |events: &std::rc::Rc<std::cell::RefCell<Vec<TerminalEvent>>>| {
        events
            .borrow()
            .iter()
            .filter(|e| matches!(e, TerminalEvent::MenuAsked(_)))
            .count()
    };
    // A selection, but the core has said nothing about the bridge: nothing is offered, and the
    // window is still asked for its pane menu.
    h.view(|v, cx| v.select_all(cx));
    right_click(&mut h, Modifiers::default());
    assert_eq!(offers(&events), 0, "no capability, no offer");
    assert_eq!(
        menus(&events),
        1,
        "a right-click the program did not take asks for the menu"
    );
    assert!(h.view(|v, _| v.context_capture()).is_err());

    h.say(FromCore::Capabilities(vec![CAPABILITY.into()]));
    h.say(FromCore::Place {
        session_id: "s1".into(),
        workspace_id: "w1".into(),
    });
    right_click(&mut h, Modifiers::default());
    assert_eq!(
        offers(&events),
        0,
        "a workspace that is not known to be local is not offered"
    );
    h.view(|v, _| v.set_local(true));
    right_click(&mut h, Modifiers::default());
    assert_eq!(
        offers(&events),
        1,
        "a selection in a local workspace is offered"
    );
    let capture = h.view(|v, _| v.context_capture()).unwrap();
    assert_eq!(
        (capture.workspace_id.as_str(), capture.session_id.as_str()),
        ("w1", "s1")
    );
    assert!(capture.text.starts_with("error: the build failed"));
    // Another capture has an operation of its own.
    let mut one = h.view(|v, _| v.context_capture()).unwrap();
    let mut two = h.view(|v, _| v.context_capture()).unwrap();
    let id = |c: &mut perch_native::terminal::context::Capture| {
        c.send_request("r", "", "d", "a").unwrap()["operationId"].clone()
    };
    assert_ne!(id(&mut one), id(&mut two));

    // No selection: no offer. A program that takes the mouse gets the click; the Shift gesture
    // is the way past it.
    h.view(|v, cx| v.clear_selection(cx));
    right_click(&mut h, Modifiers::default());
    assert_eq!(offers(&events), 1);
    assert!(h.view(|v, _| v.context_capture()).is_err());
    h.view(|v, cx| v.select_all(cx));
    h.output("\x1b[?1000h\x1b[?1006h");
    h.sent();
    right_click(&mut h, Modifiers::default());
    assert_eq!(offers(&events), 1, "the program took the right click");
    assert_eq!(menus(&events), 4, "and no menu is asked for");
    assert!(!h.sent().is_empty());
    // The click the program took ended the selection, as it does for any click it takes.
    assert!(h.view(|v, _| v.context_capture()).is_err());
    h.view(|v, cx| v.select_all(cx));
    let shift = Modifiers {
        shift: true,
        ..Default::default()
    };
    right_click(&mut h, shift);
    assert_eq!(
        offers(&events),
        2,
        "Shift-right-click reaches the terminal's own menu"
    );
    assert_eq!(
        menus(&events),
        5,
        "Shift-right-click always asks for the pane menu"
    );
    assert_eq!(h.sent(), vec![], "offering and capturing sent nothing");
}

/// A stream shaped like Claude Code's: a live region redrawn in place (cursor up, erase line), in
/// and out of synchronised updates, a highlighted block erased in its background colour, lines
/// committed above it, and resizes in the middle, each followed by the repaint Claude Code 2.1
/// makes on SIGWINCH (home, every row erased, the screen drawn again). `\x1b[8;rows;colst` is the
/// core's size marker, where the PTY was resized.
fn claude_like_stream() -> Vec<String> {
    let sizes = [(100u16, 30u16), (64, 30), (100, 24), (80, 30)];
    let mut parts = vec!["\x1b[8;30;100t\x1b[?2004h\x1b[?1004h".to_string()];
    let mut committed = 0;
    let live = |n: usize, cols: u16| {
        let mut s = String::new();
        s.push_str(&format!(
            "\x1b[48;2;55;55;55m\x1b[38;2;153;153;153m> \x1b[38;2;255;255;255mreport {n}: "
        ));
        s.push_str(&"word ".repeat(usize::from(cols) / 4));
        s.push_str("\x1b[39m\x1b[K\x1b[49m\r\n");
        s.push_str(&format!(
            "\x1b[38;2;215;119;87m* Cooking... {n}s\x1b[39m\x1b[K\r\n"
        ));
        s.push_str(&format!(
            "\x1b[38;2;136;136;136m{}\x1b[39m\r\n",
            "-".repeat(usize::from(cols))
        ));
        s.push_str("\x1b[K> \r\n\x1b[2m  ? for shortcuts (ctrl+o to expand)\x1b[22m\x1b[K");
        s
    };
    // The live region is 5 rows; the cursor ends on its last row.
    let mut cols = 100;
    parts.push(live(0, cols));
    for step in 1..60 {
        let mut s = String::new();
        let sync = step % 3 == 0;
        if sync {
            s.push_str("\x1b[?2026h");
        }
        // Back to the top of the live region, the way Ink erases its last frame.
        s.push_str("\r\x1b[2K");
        for _ in 0..4 {
            s.push_str("\x1b[1A\x1b[2K");
        }
        if step % 4 == 0 {
            committed += 1;
            s.push_str(&format!(
                "\x1b[38;2;78;186;101m*\x1b[39m \x1b[1mBash\x1b[22m(git status --short | grep -v {committed})\r\n  L  crates/perch-core/src/server/native_ui.rs +{committed} more\r\n\r\n"
            ));
        }
        s.push_str(&live(step, cols));
        if sync {
            s.push_str("\x1b[?2026l");
        }
        parts.push(s);
        if step % 15 == 7 {
            let (c, r) = sizes[(step / 15) % sizes.len()];
            cols = c;
            parts.push(format!("\x1b[8;{r};{c}t"));
            let mut repaint = String::from("\x1b[?25l\x1b[H");
            for _ in 0..r {
                repaint.push_str("\x1b[2K\x1b[1B");
            }
            repaint.push_str("\x1b[H");
            repaint.push_str(&live(step, cols));
            parts.push(repaint);
        }
    }
    parts
}

/// What a terminal shows, cell by cell: text, colours and the row's text, for comparing.
fn screen_of(frame: &perch_native::terminal::vt::Frame) -> Vec<String> {
    (0..frame.rows.len())
        .map(|y| {
            let colours: Vec<_> = frame.rows[y].iter().map(|c| (c.fg, c.bg)).collect();
            format!("{:?} {colours:?}", frame.row_text(y))
        })
        .collect()
}

/// The reference: plain libghostty fed the same bytes in one go, resized where the core's
/// markers say, as Ghostty's own app applies a resize between reads.
fn reference_screen(stream: &str) -> (Vec<String>, (u16, u16)) {
    use perch_native::terminal::attach::{split_size_markers, Piece};
    use perch_native::terminal::vt::Vt;
    let mut vt = Vt::new(100, 30);
    for piece in split_size_markers(stream) {
        match piece {
            Piece::Text(text) => vt.write(text.as_bytes()),
            Piece::Size { cols, rows } => vt.resize(cols, rows, (8, 16)),
        }
    }
    vt.reread_all_rows = true;
    (screen_of(&vt.frame()), vt.size())
}

/// The view draws a redrawing agent's output exactly as libghostty does for the same bytes and
/// sizes: when output arrives in pieces between frames (rows reused), across resizes, and when it
/// attaches in the middle of the stream from the daemon's repaint and carries on live.
fn a_claude_like_stream_draws_as_libghostty_does() {
    use perch_native::terminal::attach::{split_size_markers, Piece};
    let parts = claude_like_stream();
    let whole: String = parts.concat();
    let (want, size) = reference_screen(&whole);

    // Live from the start, a frame drawn after every piece the core sends.
    let mut h = Harness::open(900., 420.);
    h.attach_as(true, false, 100, 30, "");
    for part in &parts {
        h.output(part);
        h.draw();
    }
    assert_eq!(h.view(|v, _| v.grid_size()), size);
    let got = h.view(|v, _| screen_of(&v.frame()));
    assert_eq!(got, want, "the live view differs from libghostty");

    // Attached part-way: the daemon's screen repaints what came before, as the core sends it
    // (its size marker first), and the rest arrives live.
    for cut in [parts.len() / 3, parts.len() / 2, parts.len() * 4 / 5] {
        let mut screen = perchd::screen::Screen::new(100, 30).unwrap();
        let mut marker = String::new();
        for piece in split_size_markers(&parts[..cut].concat()) {
            match piece {
                Piece::Text(text) => screen.process(text.as_bytes()),
                Piece::Size { cols, rows } => {
                    screen.set_size(cols, rows);
                    marker = format!("\x1b[8;{rows};{cols}t");
                }
            }
        }
        let repaint = String::from_utf8_lossy(&screen.restore_bytes()).into_owned();
        let mut h = Harness::open(900., 420.);
        h.say(FromCore::Attached {
            replay: marker + &repaint,
            input: true,
            resize: false,
            agent: None,
        });
        h.draw();
        for part in &parts[cut..] {
            h.output(part);
            h.draw();
        }
        let got = h.view(|v, _| screen_of(&v.frame()));
        assert_eq!(got, want, "attached after part {cut}, the view differs");
    }
}
