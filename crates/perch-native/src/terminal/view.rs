//! [`TerminalView`]: one session's terminal in a GPUI pane.
//!
//! The screen is libghostty-vt run here ([`super::vt`]), fed the bytes the core relays: the
//! repaint of the screen and history first, then live output. Drawing, sizing and input follow
//! the web terminal's rules, which are the core's:
//!
//! - The size of the shell's terminal is the core's. A view that holds the resize lease fits
//!   itself to its pane and says so, once the fit has held still for [`RESIZE_QUIET`]; every
//!   other view takes the size the core announces in the stream and never sends one. Either way
//!   this view's grid is the size the stream last gave it, so it always matches what the program
//!   draws for. The lease comes to a view when a person types into it (or takes control), never
//!   because its window is focused: every resize makes an agent repaint over its history.
//! - Typing, and anything else the program is told (the mouse, answers to its queries, focus),
//!   needs the input lease.
//! - A phone can hold the size. Where typing is shared the window draws the web's phone-size
//!   notice over the pane ([`TerminalView::offers_take_back`]), with its two choices, "Take back
//!   this tab" (the input and the size) and "Take back all tabs" (the window takes the size alone
//!   of each terminal a phone holds); without shared typing the agent's chip offers Take control.
//! - What the pane says about the agent (the chip: "Viewing agent", "Reconnecting…"; Take control,
//!   Retry CLI; the error line; the sleeping banner with Resume agent) is the window's
//!   `agent-control` screen over the pane, drawn from [`TerminalView::agent_control`]. Starting
//!   the agent again is only ever a person's click ([`TerminalView::restart`]), after the core
//!   said the attach failed or the agent was put to sleep. An exited shell has no banner: once the
//!   core says the agent exited, the view says [`TerminalEvent::Finished`] and the window closes
//!   the tab, as any terminal emulator does.
//! - Find is the view's (the query, the matches, the highlights); its bar is the window's
//!   `terminal-search` screen over the pane, which [`TerminalEvent::Chrome`] says to draw.
//! - A dropped connection leaves the screen as it was and says so. It is never taken for the end
//!   of the shell, and nothing here reattaches, which would start the session again.
//! - A session the core lists as blank (no provider, nothing ever started in it) has no shell to
//!   attach yet: the pane lists the launch choices, and the one picked is attached for this
//!   session once the window agrees (see [`TerminalEvent::Chose`]). The core records the provider
//!   an attach names as the session's own, so nothing else ever picks one.
//!

use serde_json::{json, Value};

use super::actions::{Action, Scroll};
use super::attach::{self, AgentInfo, FromCore, Piece, ToCore};
use super::clipboard::{self, Clipboard, MemoryClipboard};
use super::context::{self, Capture};
use super::fallback;
use super::graphics::Layer;
use super::keys::{expects_real_chords, key_bytes_with, option_side_for, types_only_its_text};
use super::layout::{self, Fit, Metrics};
use super::links::{self, Target};
use super::scroll;
use super::scrollbar;
use super::select::{Pointer, Step};
use super::settings::Settings;
use super::sprites;
use super::vt::{
    Cell, Event, Frame, KeyInput, MouseAction, MouseButton, MouseInput, Rgb, Underline, Vt,
};
use crate::client::Core;
use crate::sidebar::Provider;
use crate::ui::{OpenSession, SELECTED_BG, TITLE_COLOR};
use futures::channel::mpsc::{UnboundedReceiver, UnboundedSender};
use futures::StreamExt;
use ghostty_sys as g;
use gpui::{
    canvas, div, fill, outline, point, prelude::*, px, rgb, size, App, BorderStyle, Bounds,
    Context, Corners, ElementInputHandler, EntityInputHandler, EventEmitter, FocusHandle,
    Focusable, Hsla, KeyDownEvent, Keystroke, Modifiers, MouseButton as GpuiButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, Pixels, Point, RenderImage, ScrollEvent, SharedString, Size,
    Task, TextAlign, TextRun, UTF16Selection, Window, WindowAppearance,
};
use perch_core::agent_fleet::AgentState;
use perch_core::iterm_profile::TerminalProfile;
use perch_core::protocol::SettingsData;
use std::collections::{HashMap, VecDeque};
use std::ops::Range;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Instant;

/// How often a held drag past the grid's edge scrolls.
const AUTOSCROLL_TICK: std::time::Duration = std::time::Duration::from_millis(50);

/// How long the pane's size must hold still before the core is told it, as Ghostty coalesces
/// resizes: a drag or an animation is one resize, and the agent repaints once.
pub const RESIZE_QUIET: std::time::Duration = std::time::Duration::from_millis(25);

/// How long a blinking cursor stays on, and then off.
const BLINK_HALF_PERIOD: std::time::Duration = std::time::Duration::from_millis(530);

/// The tint of a search match.
const MATCH_COLOR: Rgb = Rgb(0xff, 0xd3, 0x3d);

/// Dim text for what the terminal says about itself.
const NOTE_COLOR: u32 = 0x8a8a90;
/// A file drop that was refused or failed (the web's `terminal__cli-error`).
const ERROR_COLOR: u32 = 0xf38ba8;

/// Where the terminal is with its session.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Status {
    /// Not attached to anything.
    Detached,
    /// Attaching.
    Connecting,
    /// Attached; the screen follows the shell.
    Live,
    /// The connection dropped. The screen is as it was; the shell is not known to have ended.
    Disconnected(String),
    /// Could not attach.
    Failed(String),
    /// The core said the shell ended.
    Exited(i32),
}

/// What the terminal tells whoever shows it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TerminalEvent {
    Title(String),
    /// The program asks to set the system clipboard. Nothing has been written.
    ClipboardWrite(String),
    Status(Status),
    /// The shell ended and the core says the agent exited (never asleep, never merely unknown):
    /// the session is done and its tab closes. Said once per attach.
    Finished,
    /// The core deleted the session this terminal shows, when asked to (see [`TerminalView::end`])
    /// or by anyone else, and however long after.
    Ended,
    /// The core would not end the session; it keeps running. The reason is the core's.
    EndRefused(String),
    /// A person clicked a link: a plain click that did not drag (the program does not take the mouse), or Cmd-click
    /// (always). The booleans are Shift held (a web link opens where Settings do not say) and Cmd held (the system's
    /// browser). Opening it is the window's: the terminal never runs a handler itself.
    OpenLink(Target, bool, bool),
    /// A person right-clicked a selection where the Context Bridge is available: the window may
    /// offer "Ask agent about selection…" at this point. Nothing is captured or sent.
    AskAgentOffered(Point<Pixels>),
    /// A person right-clicked where the pane's program did not take the click (Shift always gets
    /// here): the window may open its pane menu at this point.
    MenuAsked(Point<Pixels>),
    /// A person picked the provider a blank session starts with. Nothing is attached until the
    /// window, which sees the session's row, says it is still blank ([`TerminalView::start_with`])
    /// or not ([`TerminalView::refuse_choice`]).
    Chose(String),
    /// What the window draws over the pane changed: find opened or closed, or a phone began or
    /// stopped holding the size ([`TerminalView::find_open`], [`TerminalView::offers_take_back`]).
    Chrome,
    /// The core sent the agent's transcript (`agent.ui.snapshot` on this terminal's connection):
    /// the session's chat shows it.
    NativeUi {
        session_id: String,
        provider_id: String,
        snapshot: Box<serde_json::Value>,
    },
    /// Who holds this terminal's input changed, or whether it is attached ([`TerminalView::chat_view`]).
    Lease,
}

impl EventEmitter<TerminalEvent> for TerminalView {}

/// The find bar: its query, and whether typing replaces it (a reopened bar starts with the last
/// query selected).
#[derive(Default)]
struct Find {
    open: bool,
    query: String,
    replace_on_type: bool,
}

/// What the screen is to take, in the order the core sent it.
enum Work {
    Text(String),
    /// The shell's terminal was resized.
    Size(u16, u16),
    /// What follows is a replay of the past (the attach repaint), or no longer is.
    Replay(bool),
}

/// The time one turn of parsing may take before the window gets the thread back: live output
/// gets a short one, so typing and drawing stay quick; the repaint on attaching gets a long one,
/// because nothing is worth drawing until it is in.
const LIVE_BUDGET: std::time::Duration = std::time::Duration::from_millis(6);
const REPLAY_BUDGET: std::time::Duration = std::time::Duration::from_millis(250);
/// The most live text one turn parses, whatever the clock says.
const TURN_BYTES: usize = 512 * 1024;
/// Output this far behind is not parsed: it is dropped and the terminal is attached again, which
/// repaints the screen as the core has it (the web's `recoverTerminalStream`).
pub const MAX_BACKLOG: usize = 16 * 1024 * 1024;

/// Give the thread back once, and come back at the next turn of the executor.
async fn yield_now() {
    let mut yielded = false;
    std::future::poll_fn(|cx| {
        if yielded {
            std::task::Poll::Ready(())
        } else {
            yielded = true;
            cx.waker().wake_by_ref();
            std::task::Poll::Pending
        }
    })
    .await
}

/// How often the search indexes while it has more to do, and while it has not.
const SEARCH_BUSY: std::time::Duration = std::time::Duration::from_millis(33);
const SEARCH_IDLE: std::time::Duration = std::time::Duration::from_millis(200);

/// What a blank session's pane offers instead of a shell.
struct Choice {
    core: Core,
    session_id: String,
    options: Vec<Provider>,
    selected: usize,
}

/// Where to attach once the pane has a size to attach at.
struct Pending {
    core: Core,
    session_id: String,
    provider: String,
}

/// A frame as painted: read in prepaint, drawn in paint.
struct Painted {
    frame: Frame,
    metrics: Metrics,
    origin: Point<Pixels>,
    scale: f32,
    focused: bool,
    family: String,
    opacity: f32,
    blink_on: bool,
    link: Vec<(u16, u16, u16)>,
    /// The composition: its text, the cell it starts at, and the cells it covers.
    marked: Option<(String, u16, u16, usize)>,
    /// The scrollbar's rail and thumb, and a tick for each command that failed.
    bar: Option<Bar>,
    /// Kitty graphics images, where they go and in which layer.
    images: Vec<(Layer, Bounds<Pixels>, Arc<RenderImage>)>,
}

/// What the scrollbar draws: its rail and thumb, and the marks of failed commands in the red of
/// the terminal's own palette.
struct Bar {
    rail: Bounds<Pixels>,
    thumb: Bounds<Pixels>,
    ticks: Vec<Bounds<Pixels>>,
    failure: Rgb,
}

/// An image as uploaded: the image, the version of its pixels, and the part of it drawn.
type ImageKey = (u32, u64, [u32; 4]);

/// Where the scrollbar is, for clicks: its strip and the thumb in it.
#[derive(Clone, Copy)]
struct BarHit {
    lane: Bounds<Pixels>,
    thumb: Bounds<Pixels>,
}

pub struct TerminalView {
    vt: Vt,
    focus: FocusHandle,
    settings: Settings,
    /// What the core last sent; the settings are made from these, the window's appearance and
    /// the fonts the machine has.
    profile: Option<TerminalProfile>,
    core_settings: Option<SettingsData>,
    /// Set by tests: the appearance the window is taken to have.
    dark_override: Option<bool>,
    applied_dark: Option<bool>,
    agent: Option<AgentInfo>,
    /// [`TerminalEvent::Finished`] was said for this attach.
    finished: bool,
    status: Status,
    title: String,
    pending: Option<Pending>,
    /// The launch choices of a blank session, until one is started.
    choice: Option<Choice>,
    to_core: Option<UnboundedSender<ToCore>>,
    _reader: Option<Task<()>>,
    /// Output the core sent that the screen has not taken yet, in order, and how many bytes of
    /// text it holds. A turn parses what fits its budget; a task parses the rest between turns
    /// of the window's own work.
    backlog: VecDeque<Work>,
    backlog_bytes: usize,
    draining: Option<Task<()>>,
    /// How many turns of parsing have run.
    parse_turns: u64,
    /// The leases this connection holds.
    input_lease: bool,
    resize_lease: bool,
    /// The grid last fitted to the pane, and its cell.
    fitted: Option<Fit>,
    origin: Point<Pixels>,
    scale: f32,
    /// The size last asked of the core, or waiting to be ([`RESIZE_QUIET`]). `None`: ask at the
    /// next layout.
    requested: Option<(u16, u16)>,
    /// Tells the core `requested` once the size has held still.
    _resize_wait: Option<Task<()>>,
    scrolled: Point<f32>,
    /// The link under the pointer when a click would open it (Cmd held, or the program does not take the mouse), and
    /// where the pointer is.
    hover_link: Option<links::Hit>,
    /// A plain press that landed on a link: the link, its cell and whether the pointer left that cell. The click
    /// opens the link on release unless it did (a drag selects).
    link_press: Option<(links::Hit, (u16, u16), bool)>,
    last_pointer: Option<Point<Pixels>>,
    /// The terminal's folder when the shell has not said (OSC 7), for relative file links.
    cwd: Option<std::path::PathBuf>,
    /// Where the terminal is, for deciding to offer the Context Bridge, and the core that would
    /// prepare and send a packet.
    place: context::Place,
    session_id: String,
    core: Option<Core>,
    /// Uploaded images, kept while some placement on the screen still draws them.
    images: HashMap<ImageKey, Arc<RenderImage>>,
    /// The scrollbar as last drawn, and where in its thumb a drag holds it.
    bar: Option<BarHit>,
    bar_grab: Option<f32>,
    /// Text an input method is composing, drawn at the cursor and not yet sent.
    marked: Option<String>,
    /// The pane is not on screen: it holds no focus and draws nothing.
    hidden: bool,
    find: Find,
    /// See [`Self::phone_holds`].
    phone_holds: u64,
    _find_timer: Option<Task<()>>,
    clipboard: Rc<dyn Clipboard>,
    /// A left-button drag is selecting text.
    selecting: bool,
    /// Where the pointer last was in that drag, for scrolling under a held pointer.
    drag_at: Option<Point<Pixels>>,
    _autoscroll: Option<Task<()>>,
    /// What the last file drop or image paste said (the web's `fileDrop` notice), until the next
    /// one says something else; `drop_error` when it is a refusal or a failure.
    drop_notice: Option<String>,
    drop_error: bool,
    /// Files or an image on their way to the core; a drop while one is running is ignored.
    upload: Option<Upload>,
    /// The session's computer takes files over SCP: an enabled SSH host reached through a tunnel
    /// (the window says so from the host list, [`Self::set_scp_host`]).
    scp_host: bool,
    /// Wakes the view when a synchronised-output block the program never ends must be shown.
    _hold_wake: Option<Task<()>>,
    epoch: Instant,
    /// The blinking cursor is in its visible half.
    blink_on: bool,
    cursor_blinks: bool,
    /// Flips `blink_on`, only while the cursor blinks in a focused pane on screen.
    blink: Option<Task<()>>,
    /// Lay the pane out afresh once, whatever holds the size: the font changed.
    refit: bool,
    /// The window's zoom: what the font and the padding are multiplied by.
    zoom: f32,
    /// Where the cursor was at the last frame, hidden or not.
    cursor_cell: Option<(u16, u16)>,
    buttons_down: Vec<GpuiButton>,
    was_focused: bool,
    take_focus: bool,
    /// A window's keymap runs the terminal's commands (find, clear, copy, paste, select all,
    /// scroll to an end); the view then leaves those Command chords to it, so a key the person
    /// moved is not still taken here.
    hosted: bool,
    /// The session and provider this view attaches, kept to attach to again.
    target: Option<(String, String)>,
    /// A window will attach again after a drop, so the agent's chip says it is waiting for the
    /// core.
    reconnects: bool,
    /// The connection dropped after this view attached and has not attached again: the chat says it is
    /// reconnecting, through the attach's `Connecting` too.
    lost: bool,
    /// A take-over this view asked for, until the core answers (the leases change) or the
    /// connection changes: the web's `pending`.
    taking: bool,
    /// A person typed here and the view asked the core for the size, with no answer yet.
    claiming: bool,
    /// The agent-control props last drawn: a change tells the window ([`TerminalEvent::Chrome`]).
    drawn_control: Value,
}

impl TerminalView {
    /// A view attached to nothing: a quiet pane that draws what is fed to it.
    pub fn new(cx: &mut Context<Self>) -> Self {
        fallback::install(cx);
        Self {
            vt: Vt::new(80, 24),
            focus: cx.focus_handle(),
            settings: Settings::default(),
            profile: None,
            core_settings: None,
            dark_override: None,
            applied_dark: None,
            agent: None,
            finished: false,
            status: Status::Detached,
            title: String::new(),
            pending: None,
            choice: None,
            to_core: None,
            _reader: None,
            backlog: VecDeque::new(),
            backlog_bytes: 0,
            draining: None,
            parse_turns: 0,
            input_lease: false,
            resize_lease: false,
            fitted: None,
            origin: point(px(0.), px(0.)),
            scale: 1.0,
            requested: None,
            _resize_wait: None,
            scrolled: Point::default(),
            refit: false,
            zoom: 1.0,
            hover_link: None,
            link_press: None,
            last_pointer: None,
            cwd: None,
            place: context::Place::default(),
            session_id: String::new(),
            core: None,
            images: HashMap::new(),
            bar: None,
            bar_grab: None,
            marked: None,
            hidden: false,
            find: Find::default(),
            phone_holds: 0,
            _find_timer: None,
            clipboard: Rc::new(MemoryClipboard::default()),
            selecting: false,
            drag_at: None,
            _autoscroll: None,
            _hold_wake: None,
            drop_notice: None,
            drop_error: false,
            upload: None,
            scp_host: false,
            epoch: Instant::now(),
            blink_on: true,
            cursor_blinks: false,
            blink: None,
            cursor_cell: None,
            buttons_down: Vec::new(),
            was_focused: false,
            take_focus: false,
            hosted: false,
            target: None,
            reconnects: false,
            lost: false,
            taking: false,
            claiming: false,
            drawn_control: Value::Null,
        }
    }

    /// Let a window's keymap decide what the Command chords do (see `hosted`). A view on its own
    /// keeps its fixed chords.
    pub fn set_hosted(&mut self, hosted: bool) {
        self.hosted = hosted;
    }

    /// Type `text` into the program exactly as given: no paste wrapping and no newline change,
    /// under the same lease as typing. For a window's explicit sends (`send:` in `keys.json`); it
    /// is not a paste and never goes to the find field. The error says why nothing was typed.
    pub fn send_text(&mut self, text: &str, cx: &mut Context<Self>) -> Result<(), String> {
        if !self.can_type() {
            return Err("This terminal is view only: another view controls it.".into());
        }
        self.type_bytes(text.as_bytes().to_vec(), cx);
        Ok(())
    }

    /// Type a default editing key's `text` (the keymap's line start, line end, delete to line
    /// start). False, typing nothing, when the program asked for the real chord (the kitty
    /// keyboard protocol or modifyOtherKeys), when the find field has the keys, or when this view
    /// cannot type.
    pub fn send_edit(&mut self, text: &str, cx: &mut Context<Self>) -> bool {
        let typed = !self.find.open && self.can_type() && !expects_real_chords(&mut self.vt);
        if typed {
            self.type_bytes(text.as_bytes().to_vec(), cx);
        }
        typed
    }

    /// A view that attaches `open`'s session in `core` when its pane first has a size, and takes
    /// the keyboard focus then. The core records the provider an attach names as the session's
    /// own, so a session whose launch provider is not known is not attached: the view says so
    /// and nothing is sent. A blank session (`open.blank`) is not attached either, but lists the
    /// choices the window gives it ([`Self::set_choices`]) for the person to pick from.
    pub fn attach(core: Core, open: &OpenSession, cx: &mut Context<Self>) -> Self {
        let mut view = Self::new(cx);
        view.place.local = open.host_id == "local";
        view.place.host_id = open.host_id.clone();
        if open.blank {
            view.choice = Some(Choice {
                core,
                session_id: open.session_id.clone(),
                options: Vec::new(),
                selected: 0,
            });
            return view;
        }
        let Some(provider) = open.provider_id.clone() else {
            view.core_said(
                FromCore::Failed(
                    "The core records no agent for this session, so Perch will not guess one to attach with."
                        .into(),
                ),
                cx,
            );
            return view;
        };
        view.core = Some(core.clone());
        view.status = Status::Connecting;
        view.take_focus = true;
        view.target = Some((open.session_id.clone(), provider.clone()));
        view.pending = Some(Pending {
            core,
            session_id: open.session_id.clone(),
            provider,
        });
        view
    }

    /// Whether the pane is offering the choices of a blank session.
    pub fn choosing(&self) -> bool {
        self.choice.is_some()
    }

    /// The providers a blank session can start with (the window's launch list). Nothing while the
    /// pane is not choosing.
    pub fn set_choices(&mut self, options: Vec<Provider>, cx: &mut Context<Self>) {
        let Some(choice) = self.choice.as_mut().filter(|c| c.options != options) else {
            return;
        };
        choice.selected = choice.selected.min(options.len().saturating_sub(1));
        choice.options = options;
        cx.notify();
    }

    /// Attach this view's session under `provider`, at the pane's size once it has one. False,
    /// doing nothing, unless the pane is choosing.
    pub fn start_with(&mut self, provider: &str, cx: &mut Context<Self>) -> bool {
        let Some(choice) = self.choice.take() else {
            return false;
        };
        self.core = Some(choice.core.clone());
        self.target = Some((choice.session_id.clone(), provider.to_string()));
        self.pending = Some(Pending {
            core: choice.core,
            session_id: choice.session_id,
            provider: provider.to_string(),
        });
        self.take_focus = true;
        self.set_status(Status::Connecting, cx);
        true
    }

    /// Drop the choices and say why nothing was started, as a failure to attach.
    pub fn refuse_choice(&mut self, reason: &str, cx: &mut Context<Self>) {
        if self.choice.take().is_some() {
            self.core_said(FromCore::Failed(reason.into()), cx);
        }
    }

    /// Up and Down move through the choices and Enter picks.
    fn choice_key(&mut self, keystroke: &Keystroke, cx: &mut Context<Self>) -> bool {
        let m = keystroke.modifiers;
        if m.platform || m.control || m.alt || m.shift {
            return false;
        }
        let Some(choice) = self.choice.as_mut() else {
            return false;
        };
        let last = choice.options.len().saturating_sub(1);
        match keystroke.key.as_str() {
            "up" => choice.selected = choice.selected.saturating_sub(1),
            "down" => choice.selected = (choice.selected + 1).min(last),
            "enter" => {
                if let Some(option) = choice.options.get(choice.selected) {
                    cx.emit(TerminalEvent::Chose(option.id.clone()));
                }
            }
            _ => return false,
        }
        cx.notify();
        true
    }

    /// Say that a window attaches this view again after the connection drops, so the note says
    /// it is waiting for the core.
    pub fn expect_reconnect(&mut self, reconnects: bool) {
        self.reconnects = reconnects;
    }

    /// Attach to the same session again through `core`, after the connection dropped. The screen
    /// stays as it was until the core's repaint replaces it, a search keeps its query, and
    /// nothing is started over: the core attaches to the shell it still has, or refuses, and a
    /// refusal is a failure to attach, never an exit. False, doing nothing, unless the view is
    /// disconnected from a session it attached.
    pub fn reattach(&mut self, core: Core, cx: &mut Context<Self>) -> bool {
        if !matches!(self.status, Status::Disconnected(_)) {
            return false;
        }
        self.attach_again(core, cx)
    }

    /// Starts the agent again at a person's request, as the web's Retry CLI and Resume agent do:
    /// only once the core said it could not attach or the agent was put to sleep (its shell
    /// ended), never on a drop, whose shell is not known to have ended. False otherwise.
    pub fn restart(&mut self, core: Core, cx: &mut Context<Self>) -> bool {
        if !matches!(self.status, Status::Failed(_) | Status::Exited(_)) {
            return false;
        }
        self.attach_again(core, cx)
    }

    fn attach_again(&mut self, core: Core, cx: &mut Context<Self>) -> bool {
        let Some((session_id, provider)) = self.target.clone() else {
            return false;
        };
        let (cols, rows) = self.fitted.map_or(self.vt.size(), |f| (f.cols, f.rows));
        self.core = Some(core.clone());
        let (to_core, from_core) = attach::reattach(core, session_id, provider, cols, rows);
        self.link(to_core, from_core, cx);
        true
    }

    /// Join the core's end of a terminal: what the view asks goes to `to_core`, what the core
    /// says arrives on `from_core`.
    pub fn link(
        &mut self,
        to_core: UnboundedSender<ToCore>,
        mut from_core: UnboundedReceiver<FromCore>,
        cx: &mut Context<Self>,
    ) {
        self.to_core = Some(to_core);
        self.finished = false;
        self.set_status(Status::Connecting, cx);
        self._reader = Some(cx.spawn(async move |this, cx| {
            while let Some(event) = from_core.next().await {
                if this
                    .update(cx, |this, cx| this.core_said(event, cx))
                    .is_err()
                {
                    return;
                }
            }
        }));
    }

    pub fn status(&self) -> &Status {
        &self.status
    }

    pub fn title(&self) -> &str {
        &self.title
    }

    pub fn settings(&self) -> &Settings {
        &self.settings
    }

    /// Use `profile` and `settings` (what the core sent) from now on.
    pub fn apply_core(
        &mut self,
        profile: Option<Option<TerminalProfile>>,
        settings: Option<SettingsData>,
        cx: &mut Context<Self>,
    ) {
        if let Some(profile) = profile {
            self.profile = profile;
        }
        if let Some(settings) = settings {
            self.core_settings = Some(settings);
        }
        self.apply_settings(cx);
    }

    /// Take the window to be dark or light whatever the system says (tests).
    pub fn set_dark(&mut self, dark: Option<bool>, cx: &mut Context<Self>) {
        self.dark_override = dark;
        self.apply_settings(cx);
    }

    fn apply_settings(&mut self, cx: &mut Context<Self>) {
        let dark = self.dark_override.unwrap_or_else(|| {
            matches!(
                cx.window_appearance(),
                WindowAppearance::Dark | WindowAppearance::VibrantDark
            )
        });
        self.applied_dark = Some(dark);
        let installed = cx.text_system().all_font_names();
        let settings = Settings::from_core(
            self.profile.as_ref(),
            self.core_settings.as_ref(),
            dark,
            &installed,
        );
        if settings == self.settings {
            return;
        }
        self.vt.set_theme(settings.theme.clone());
        self.vt.set_scrollback_lines(settings.scrollback);
        self.vt
            .set_default_cursor(settings.cursor_shape, settings.cursor_blink);
        self.settings = settings;
        self.refit = true;
        cx.notify();
    }

    /// Flip a blinking cursor to its other half. A cursor that does not blink stays on.
    pub fn blink_tick(&mut self, cx: &mut Context<Self>) {
        if self.cursor_blinks && self.was_focused && !self.hidden {
            self.blink_on = !self.blink_on;
            cx.notify();
        } else if !self.blink_on {
            self.blink_on = true;
            cx.notify();
        }
    }

    /// Runs the blink timer while the cursor blinks in a focused pane on screen, and stops it
    /// (the cursor stays on) otherwise, so an idle terminal wakes nothing.
    fn sync_blink(&mut self, cx: &mut Context<Self>) {
        if !(self.cursor_blinks && self.was_focused && !self.hidden) {
            self.blink = None;
            self.blink_on = true;
            return;
        }
        if self.blink.is_none() {
            self.blink = Some(cx.spawn(async move |this, cx| loop {
                cx.background_executor().timer(BLINK_HALF_PERIOD).await;
                if this.update(cx, |this, cx| this.blink_tick(cx)).is_err() {
                    return;
                }
            }));
        }
    }

    /// Whether the blink timer runs (for tests that check an idle pane wakes nothing).
    pub fn blinking(&self) -> bool {
        self.blink.is_some()
    }

    /// The grid the screen is at: the size the core last gave it.
    pub fn grid_size(&self) -> (u16, u16) {
        self.vt.size()
    }

    /// The grid that fits the pane, as of the last layout.
    pub fn fitted_size(&self) -> Option<(u16, u16)> {
        self.fitted.map(|f| (f.cols, f.rows))
    }

    /// One cell, as of the last layout.
    pub fn cell_size(&self) -> Option<Size<Pixels>> {
        self.fitted.map(|f| size(f.metrics.width, f.metrics.height))
    }

    /// The font size the last layout chose, which is below the appearance's when the pane is
    /// too narrow for [`layout::MIN_COLS`] columns.
    pub fn font_px(&self) -> Option<f32> {
        self.fitted.map(|f| f.metrics.font_px)
    }

    /// Whether this view can ask the core to end its session: it is attached and holds the input
    /// lease, even if the shell has already exited. The core refuses otherwise.
    pub fn can_end(&self) -> bool {
        self.to_core.is_some()
            && matches!(self.status, Status::Live | Status::Exited(_))
            && self.input_lease
    }

    /// Whether this view is attached to a session another view controls: it holds no input
    /// lease, so closing it must leave the session running (the web's `isWatchingAgent`).
    pub fn watching(&self) -> bool {
        self.to_core.is_some() && self.status == Status::Live && !self.input_lease
    }

    /// Whether another view holds the input lease of this view's session.
    pub fn input_elsewhere(&self) -> bool {
        !self.input_lease && self.agent.is_some_and(|a| a.input_elsewhere)
    }

    /// Ask the core to end the session and delete it, over this view's own connection, which
    /// holds the keyboard. Nothing happens here until the core answers with
    /// [`TerminalEvent::Ended`] or [`TerminalEvent::EndRefused`]. False, asking nothing, when the
    /// view cannot ask ([`Self::can_end`]).
    /// Stop the shell, as [`Action::Kill`], saying whether a lead's sub-sessions stop too.
    pub fn kill(&self, stop_sub_sessions: bool) -> bool {
        let can = self.can_stop();
        if can {
            self.send(ToCore::Kill { stop_sub_sessions });
        }
        can
    }

    pub fn end(&self, stop_sub_sessions: bool) -> bool {
        let can = self.can_end();
        if can {
            self.send(ToCore::End { stop_sub_sessions });
        }
        can
    }

    /// What the core advertised on connecting.
    pub fn capabilities(&self) -> &[String] {
        &self.place.capabilities
    }

    /// Whether the core lets a view type without the input lease, as the web's shared typing does.
    fn shared_input(&self) -> bool {
        self.place
            .capabilities
            .iter()
            .any(|c| c == attach::SHARED_INPUT)
    }

    /// Whether this connection may stop the shell: attached, holding the input lease. Typing may
    /// be shared (see [`Self::can_type`]); ending the shell never is.
    pub fn can_stop(&self) -> bool {
        self.to_core.is_some() && self.status == Status::Live && self.input_lease
    }

    /// Whether this connection may type: attached, holding the input lease or, when the core
    /// allows it, watching the terminal and typing alongside the view that holds it.
    pub fn can_type(&self) -> bool {
        self.to_core.is_some()
            && self.status == Status::Live
            && (self.input_lease || self.shared_input())
    }

    /// The rows as they are drawn.
    pub fn frame(&mut self) -> Frame {
        self.vt.frame()
    }

    fn set_status(&mut self, status: Status, cx: &mut Context<Self>) {
        if self.status != status {
            self.taking = false;
            match status {
                Status::Disconnected(_) => self.lost = true,
                Status::Connecting => {}
                _ => self.lost = false,
            }
            self.status = status.clone();
            cx.emit(TerminalEvent::Status(status));
            cx.notify();
        }
    }

    /// The device size of a cell, for the program's size reports.
    fn cell_px(&self) -> (u32, u32) {
        self.fitted.map_or((8, 16), |f| {
            (
                (f32::from(f.metrics.width) * self.scale).round() as u32,
                (f32::from(f.metrics.height) * self.scale).round() as u32,
            )
        })
    }

    /// What the core said.
    pub fn core_said(&mut self, event: FromCore, cx: &mut Context<Self>) {
        match event {
            FromCore::Attached {
                replay,
                input,
                resize,
                agent,
            } => {
                let offered = self.offers_take_back();
                let was_typing = self.can_type();
                self.input_lease = input;
                self.resize_lease = resize;
                self.agent = agent;
                // A take asked on the connection before this one has no answer coming: the window
                // asks again on this one.
                self.claiming = false;
                // The size is told once after attaching, as the web terminal does, whatever
                // the fit looks like.
                self.requested = None;
                // A new attach repaints from a reset: what was waiting from before is moot.
                self.backlog.clear();
                self.backlog_bytes = 0;
                self.draining = None;
                self.backlog.push_back(Work::Replay(true));
                self.enqueue(&replay);
                self.backlog.push_back(Work::Replay(false));
                self.flush(cx);
                self.set_status(Status::Live, cx);
                self.upload_outdated_if(was_typing && !self.can_type());
                self.holds_changed(offered, cx);
                cx.emit(TerminalEvent::Lease);
            }
            FromCore::Output(data) => self.output(&data, cx),
            FromCore::NativeUi {
                provider_id,
                snapshot,
            } => cx.emit(TerminalEvent::NativeUi {
                session_id: self.session_id.clone(),
                provider_id,
                snapshot,
            }),
            FromCore::Profile(profile) => self.apply_core(Some(profile), None, cx),
            FromCore::Capabilities(capabilities) => self.place.capabilities = capabilities,
            FromCore::Place {
                session_id,
                workspace_id,
            } => {
                // An upload is for the session it was dropped on.
                self.upload_outdated_if(self.session_id != session_id);
                self.session_id = session_id;
                self.place.workspace_id = Some(workspace_id).filter(|w| !w.is_empty());
            }
            FromCore::Settings(settings) => self.apply_core(None, Some(*settings), cx),
            FromCore::Uploaded { paths, errors } => self.arrived(paths, errors, cx),
            FromCore::Agent(agent) => {
                // A lease taken from this view ends its typing; one it took starts it, and the
                // size is told again.
                if agent.resize && !self.resize_lease {
                    self.requested = None;
                    // A pane that is off screen is not laid out, so it tells the grid it last
                    // fitted now, as the web's kept terminal does, rather than when its tab
                    // comes back.
                    if let (true, Some(fit)) =
                        (self.hidden && self.status == Status::Live, self.fitted)
                    {
                        self.tell_size(fit.cols, fit.rows, cx);
                    }
                }
                let offered = self.offers_take_back();
                let was_typing = self.can_type();
                self.taking = false;
                self.claiming = false;
                self.input_lease = agent.input;
                self.resize_lease = agent.resize;
                self.agent = Some(agent);
                self.upload_outdated_if(was_typing && !self.can_type());
                self.holds_changed(offered, cx);
                self.settle_finished(cx);
                cx.emit(TerminalEvent::Lease);
                cx.notify();
            }
            FromCore::Exited(code) => {
                self.set_status(Status::Exited(code), cx);
                self.settle_finished(cx);
            }
            FromCore::Ended => cx.emit(TerminalEvent::Ended),
            FromCore::EndRefused(reason) => cx.emit(TerminalEvent::EndRefused(reason)),
            FromCore::Failed(reason) => {
                self.upload_lost();
                self.set_status(Status::Failed(reason), cx)
            }
            FromCore::Disconnected(reason) => {
                // What was on its way was dropped with the connection.
                self.upload_lost();
                // The screen stays; the shell is not known to have ended.
                self.input_lease = false;
                self.resize_lease = false;
                self.claiming = false;
                self.agent = None;
                self.set_status(Status::Disconnected(reason), cx);
            }
        }
    }

    /// Says [`TerminalEvent::Finished`] once the shell has ended and the core's own word is that
    /// the agent exited. A hibernated agent's pty closes the same way but the core calls it
    /// sleeping, and the exit may reach this view before that word does, so the exit alone never
    /// finishes a session.
    fn settle_finished(&mut self, cx: &mut Context<Self>) {
        let exited = self.agent.is_some_and(|a| a.state == AgentState::Exited);
        if !self.finished && exited && matches!(self.status, Status::Exited(_)) {
            self.finished = true;
            cx.emit(TerminalEvent::Finished);
        }
    }

    /// Feed output to the screen, taking the sizes in it as they come: the core announces every
    /// resize in the stream, in order with the bytes it applies to. What does not fit the turn's
    /// budget is parsed between the window's other work ([`Self::backlog_bytes`] says how much
    /// waits).
    pub fn output(&mut self, data: &str, cx: &mut Context<Self>) {
        self.enqueue(data);
        self.flush(cx);
    }

    /// How many turns of parsing have run: one per call that parsed anything, more for a flood.
    pub fn turns(&self) -> u64 {
        self.parse_turns
    }

    /// How many bytes of output wait to be parsed.
    pub fn backlog_bytes(&self) -> usize {
        self.backlog_bytes
    }

    fn enqueue(&mut self, data: &str) {
        for piece in attach::split_size_markers(data) {
            match piece {
                Piece::Text(text) => {
                    self.backlog_bytes += text.len();
                    match self.backlog.back_mut() {
                        Some(Work::Text(last)) => last.push_str(text),
                        _ => self.backlog.push_back(Work::Text(text.to_owned())),
                    }
                }
                Piece::Size { cols, rows } => self.backlog.push_back(Work::Size(cols, rows)),
            }
        }
    }

    /// Parse what fits a turn now and see that the rest follows, or give up on a stream that is
    /// further behind than the window can catch up.
    fn flush(&mut self, cx: &mut Context<Self>) {
        if self.backlog_bytes > MAX_BACKLOG {
            self.overloaded(cx);
            return;
        }
        // A task is already working through it, in order.
        if self.draining.is_some() {
            return;
        }
        if self.turn(cx) {
            self.draining = Some(cx.spawn(async move |this, cx| loop {
                yield_now().await;
                match this.update(cx, |this, cx| this.turn(cx)) {
                    Ok(true) => {}
                    Ok(false) => {
                        let _ = this.update(cx, |this, _| this.draining = None);
                        return;
                    }
                    Err(_) => return,
                }
            }));
        }
    }

    /// The core sent more than [`MAX_BACKLOG`] bytes the window had not parsed. Nothing is lost
    /// that attaching again does not repaint, so the queue is dropped, the connection let go
    /// (the shell keeps running), and the window attaches again as it does after any drop.
    fn overloaded(&mut self, cx: &mut Context<Self>) {
        self.backlog.clear();
        self.backlog_bytes = 0;
        self.draining = None;
        self._reader = None;
        self.to_core = None;
        self.core_said(
            FromCore::Disconnected("the terminal sent output faster than it could be shown".into()),
            cx,
        );
    }

    /// One turn of parsing: until the budget or the byte limit is spent. True when output is left.
    fn turn(&mut self, cx: &mut Context<Self>) -> bool {
        self.parse_turns += 1;
        let started = std::time::Instant::now();
        let mut bytes = 0;
        let mut images = false;
        while let Some(work) = self.backlog.pop_front() {
            match work {
                Work::Replay(on) => self.vt.set_replaying(on),
                Work::Size(cols, rows) => {
                    let cell = self.cell_px();
                    self.vt.resize(cols, rows, cell);
                }
                Work::Text(mut text) => {
                    // Live text is cut to the room left in the turn, on a character boundary.
                    if !self.vt.replaying() && text.len() > TURN_BYTES - bytes {
                        let mut cut = TURN_BYTES - bytes;
                        while cut > 0 && !text.is_char_boundary(cut) {
                            cut -= 1;
                        }
                        if cut == 0 {
                            cut = text.chars().next().map_or(0, char::len_utf8);
                        }
                        let rest = text.split_off(cut);
                        self.backlog.push_front(Work::Text(rest));
                    }
                    bytes += text.len();
                    self.backlog_bytes -= text.len();
                    images |= text.contains("\x1b_G");
                    self.vt.write(text.as_bytes());
                }
            }
            let budget = if self.vt.replaying() {
                REPLAY_BUDGET
            } else {
                LIVE_BUDGET
            };
            if started.elapsed() >= budget || (!self.vt.replaying() && bytes >= TURN_BYTES) {
                break;
            }
        }
        self.after_parsing(images, cx);
        !self.backlog.is_empty()
    }

    /// What follows from the bytes just parsed: the answers to the program's queries, what it
    /// asked of the window, and a redraw if anything on screen changed.
    fn after_parsing(&mut self, images: bool, cx: &mut Context<Self>) {
        // Answers to the program's queries go back only from the view that types for it: the
        // others would answer twice.
        let replies = self.vt.take_replies();
        // With shared typing the holder of the size answers, as the web does.
        let answers = if self.shared_input() {
            self.resize_lease
        } else {
            self.input_lease && self.resize_lease
        };
        if !replies.is_empty() && answers {
            self.send(ToCore::Input(replies));
        }
        for event in self.vt.take_events() {
            match event {
                // The spinner an agent puts in front of its title is not part of it; a title that
                // only spins is not a change.
                Event::Title(title) => {
                    let shown = super::title::shown_title(&title).into_owned();
                    if shown != self.title {
                        self.title = shown.clone();
                        cx.emit(TerminalEvent::Title(shown));
                    }
                }
                // The same switch the web reads: a program may set the clipboard unless the
                // `clipboardWrite` setting is off.
                Event::ClipboardWrite(text) if self.settings.clipboard_write => {
                    self.clipboard.write_text(&text, cx);
                    cx.emit(TerminalEvent::ClipboardWrite(text));
                }
                Event::ClipboardWrite(_) => {}
            }
        }
        // A pane that is not on screen draws nothing, so output to it redraws nothing; it is
        // drawn afresh when it comes back. Output that changes nothing visible (a title that
        // spins, a cursor that stays) redraws nothing either.
        if !self.hidden && (self.vt.needs_draw() || images) {
            cx.notify();
        }
        // A block the program began and never ended is shown at its deadline even if no more
        // bytes arrive to prompt a redraw.
        self._hold_wake = self.vt.render_hold_deadline().map(|deadline| {
            cx.spawn(async move |this, cx| {
                cx.background_executor()
                    .timer(deadline.saturating_duration_since(std::time::Instant::now()))
                    .await;
                let _ = this.update(cx, |_, cx| cx.notify());
            })
        });
    }

    fn send(&self, message: ToCore) {
        if let Some(to_core) = &self.to_core {
            let _ = to_core.unbounded_send(message);
        }
    }

    /// Type bytes the program asked to be told: ends a scroll back in history.
    fn type_bytes(&mut self, bytes: Vec<u8>, cx: &mut Context<Self>) {
        if bytes.is_empty() {
            return;
        }
        self.vt.scroll_to_bottom();
        self.vt.clear_selection();
        self.blink_on = true;
        self.send(ToCore::Input(bytes));
        // The size goes where a person types, from another window or a phone, never where a
        // window is merely looked at: two windows of different widths would resize the agent
        // on every switch, and each resize makes it repaint over its own history.
        if !self.resize_lease && !self.claiming && self.status == Status::Live {
            self.claiming = true;
            self.send(ToCore::TakeSize);
        }
        cx.notify();
    }

    /// Ask the core for this size once the pane has held still for [`RESIZE_QUIET`]; a newer
    /// size before then replaces it.
    fn tell_size(&mut self, cols: u16, rows: u16, cx: &mut Context<Self>) {
        self.requested = Some((cols, rows));
        self._resize_wait = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(RESIZE_QUIET).await;
            let _ = this.update(cx, |this, _| {
                if let (Some((cols, rows)), true) = (this.requested, this.resize_lease) {
                    this.send(ToCore::Resize(cols, rows));
                }
            });
        }));
    }

    /// Whether the window leaves `event` to the system's text input ([`EntityInputHandler`]),
    /// which types the characters the key event carries: a plain key that only types its text
    /// ([`types_only_its_text`]), while nothing else here (the launch choices, the find field)
    /// holds the keys.
    pub fn leaves_to_text_input(&mut self, event: &KeyDownEvent) -> bool {
        self.choice.is_none()
            && !self.find.open
            && types_only_its_text(&mut self.vt, &event.keystroke, event.is_held)
    }

    /// A key press, as the terminal encodes it. Returns whether the terminal took it. The window
    /// asks [`Self::leaves_to_text_input`] first and calls this for every other key; tests call
    /// it directly.
    pub fn key_down(&mut self, event: &KeyDownEvent, cx: &mut Context<Self>) -> bool {
        self.keystroke(&event.keystroke, event.is_held, cx)
    }

    pub fn keystroke(
        &mut self,
        keystroke: &Keystroke,
        repeat: bool,
        cx: &mut Context<Self>,
    ) -> bool {
        if self.choice.is_some() {
            return self.choice_key(keystroke, cx);
        }
        if self.find.open {
            return self.find_key(keystroke, cx);
        }
        let m = keystroke.modifiers;
        if !self.hosted && m.platform && !m.control && !m.alt && !m.shift {
            match keystroke.key.as_str() {
                "f" => {
                    self.open_find(cx);
                    return true;
                }
                "v" => return self.paste_clipboard(cx),
                // With nothing selected the chord is left to the app, as every Command chord is.
                "c" => return self.copy(cx),
                "a" => {
                    self.select_all(cx);
                    return true;
                }
                // The web terminal's own chords: clear the history, jump to its ends.
                "k" => return self.perform(Action::Clear, cx),
                "up" => return self.perform(Action::Scroll(Scroll::Top), cx),
                "down" => return self.perform(Action::Scroll(Scroll::Bottom), cx),
                _ => {}
            }
        }
        if !self.can_type() {
            return false;
        }
        match key_bytes_with(
            &mut self.vt,
            keystroke,
            repeat,
            self.settings.option_as_alt,
            option_side_for(self.settings.option_as_alt, keystroke),
        ) {
            Some(bytes) => {
                self.type_bytes(bytes, cx);
                true
            }
            None => false,
        }
    }

    /// Copy the selection to the clipboard and end it. False, and nothing copied, when there is
    /// none.
    pub fn copy(&mut self, cx: &mut Context<Self>) -> bool {
        let Some(text) = self.vt.selection_text() else {
            return false;
        };
        self.clipboard.write_text(&text, cx);
        self.vt.clear_selection();
        cx.notify();
        true
    }

    /// The selected output as a Context Bridge capture, when the bridge is available here.
    /// Nothing is sent: the capture is plain data for the window's dialog, which previews it with
    /// [`Self::core`] and sends only when the person says so.
    pub fn context_capture(&self) -> Result<Capture, String> {
        let text = self
            .vt
            .selection_text()
            .ok_or_else(|| "Select some text to ask about".to_string())?;
        // One operation per capture: the core refuses a replayed id.
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let operation = format!("native-{}-{stamp}-{n}", std::process::id());
        Capture::new(&self.place, &self.session_id, &text, operation)
    }

    /// A view joined with [`Self::link`] says whether its session is on this computer; one made
    /// with [`Self::attach`] knows from the session it opens.
    pub fn set_local(&mut self, local: bool) {
        self.place.local = local;
    }

    /// [`Self::set_local`] for a session on the computer `host_id`.
    pub fn set_host(&mut self, host_id: &str) {
        self.place.local = host_id == "local";
        self.place.host_id = host_id.to_owned();
    }

    /// Whether the Context Bridge is offered for this terminal's selection.
    pub fn can_ask_agent(&self) -> bool {
        self.place.available() && self.vt.has_selection()
    }

    /// Puts `frame` (a Context Bridge send) to the core on this terminal's own connection, the
    /// one that holds the agent's input lease. None when it holds none (or is not live): another
    /// connection's request is then the core's to refuse or allow.
    pub fn request(
        &self,
        frame: serde_json::Value,
    ) -> Option<futures::channel::oneshot::Receiver<Result<serde_json::Value, String>>> {
        if !self.can_stop() {
            return None;
        }
        let (reply, answer) = attach::Reply::new();
        self.send(ToCore::Request { frame, reply });
        Some(answer)
    }

    /// Puts a chat's message (`client::exchange_frame` with `terminal`) to the core on this
    /// terminal's connection, whose input lease fills its `"generation": null`; the answer is the
    /// core's whole reply. None while not attached: nothing was sent.
    pub fn exchange(
        &self,
        frame: serde_json::Value,
    ) -> Option<futures::channel::oneshot::Receiver<Result<serde_json::Value, String>>> {
        if self.to_core.is_none() || self.status != Status::Live {
            return None;
        }
        let (reply, answer) = attach::Reply::new();
        self.send(ToCore::Exchange { frame, reply });
        Some(answer)
    }

    /// What the session's chat needs of this terminal (the web's `openAgentTerminal` binding):
    /// whether it is attached, holds the input (`controlling`), another view does, a take is
    /// under way or offered, whether the shell exited, and whether its own connection `down` (dropped and not
    /// attached again; the window's connection may be fine).
    pub fn chat_view(&self) -> serde_json::Value {
        let live = self.status == Status::Live;
        serde_json::json!({
            "live": live,
            "controlling": live && self.input_lease,
            "inputElsewhere": self.agent.is_some_and(|a| a.input_elsewhere) && !self.input_lease,
            "canTakeControl": self.can_take_control(),
            "taking": self.taking,
            "exited": matches!(self.status, Status::Exited(_)),
            "down": matches!(self.status, Status::Disconnected(_)) || (self.status == Status::Connecting && self.lost),
            "lifecycle": self.agent.map(|a| a.state),
        })
    }

    /// The core this terminal is attached to, for preparing and sending a context packet.
    pub fn core(&self) -> Option<&Core> {
        self.core.as_ref()
    }

    /// The text selected, if any.
    pub fn selection_text(&self) -> Option<String> {
        self.vt.selection_text()
    }

    /// Select the whole screen and its history. Copies nothing; [`Self::copy`] does that.
    pub fn select_all(&mut self, cx: &mut Context<Self>) {
        self.vt.select_all();
        cx.notify();
    }

    pub fn clear_selection(&mut self, cx: &mut Context<Self>) {
        self.vt.clear_selection();
        cx.notify();
    }

    /// Paste the clipboard's text. False when this view cannot type or the clipboard has none.
    pub fn paste_clipboard(&mut self, cx: &mut Context<Self>) -> bool {
        if !self.can_type() {
            return false;
        }
        // Files copied in the file manager paste as paths, as if dropped.
        if let Some(paths) = self.clipboard.read_paths(cx) {
            return self.drop_paths(&paths, cx);
        }
        if let Some(text) = self.clipboard.read_text(cx) {
            self.paste(&text, cx);
            return true;
        }
        // Text first: an application that puts a picture of what it copied beside the text means
        // the text.
        match self.clipboard.read_image(cx) {
            Some((format, bytes)) => self.paste_image(format, bytes, cx),
            None => false,
        }
    }

    /// Files dropped on the pane, or pasted from the file manager, as the web's `agentFileDrop`:
    /// each is copied by the core (`POST upload`, its staging folder; over SCP for a terminal on
    /// another computer) and the quoted paths of the copies, never the originals, are pasted once,
    /// in order, with no Enter. False, with the reason in [`Self::drop_notice`], when nothing was
    /// sent; a drop while an upload runs is ignored, as on the web.
    pub fn drop_paths(&mut self, paths: &[std::path::PathBuf], cx: &mut Context<Self>) -> bool {
        self.drop_files(paths, false, cx)
    }

    /// [`Self::drop_paths`] with whether Option was held: a terminal on another computer takes
    /// files only on that explicit gesture, from a core that sends them (`upload.scp.v1`) to an
    /// SSH host it reaches through a tunnel.
    pub fn drop_files(
        &mut self,
        paths: &[std::path::PathBuf],
        option_held: bool,
        cx: &mut Context<Self>,
    ) -> bool {
        if self.upload.is_some() {
            return false;
        }
        let remote = !self.place.local;
        let refusal = if !self.can_type() || (remote && !self.can_send_elsewhere()) {
            super::drop::UNAVAILABLE
        } else if remote && !option_held {
            super::drop::HOLD_OPTION
        } else if paths.iter().all(|path| path.is_dir()) {
            super::drop::NOT_FOLDERS
        } else {
            let files: std::collections::VecDeque<_> = paths.iter().cloned().collect();
            let host_id = remote.then(|| self.place.host_id.clone());
            self.say_drop(Some(super::drop::uploading(files.len(), remote)), false, cx);
            self.send(ToCore::Upload {
                host_id: host_id.clone(),
                files: vec![files[0].clone()],
            });
            self.upload = Some(Upload {
                host_id,
                files,
                double_quotes: self.settings.dropped_path_double_quotes,
                words: Vec::new(),
                errors: Vec::new(),
                outdated: false,
            });
            return true;
        };
        self.say_drop(Some(refusal.into()), true, cx);
        false
    }

    fn say_drop(&mut self, notice: Option<String>, error: bool, cx: &mut Context<Self>) {
        self.drop_notice = notice;
        self.drop_error = error;
        cx.notify();
    }

    /// Whether this core copies files to the session's computer: it does SCP, and the window
    /// knows that computer as an enabled SSH host.
    fn can_send_elsewhere(&self) -> bool {
        self.scp_host
            && self
                .place
                .capabilities
                .iter()
                .any(|c| c == attach::UPLOAD_SCP)
    }

    /// Whether the session's computer is an enabled SSH host reached through a tunnel, from the
    /// window's host list: only such a host takes dropped files over SCP.
    pub fn set_scp_host(&mut self, scp_host: bool) {
        self.scp_host = scp_host;
    }

    /// The computer the session runs on (`local` for this one).
    pub fn host_id(&self) -> &str {
        &self.place.host_id
    }

    /// The grant a dropped upload was made under ended (typing was lost, or the session changed): its
    /// reply is still owed, so it stays to take that reply (a drop meanwhile is ignored, and regaining
    /// input does not revive it), but nothing more is sent and nothing is pasted for it.
    fn upload_outdated_if(&mut self, ended: bool) {
        if let (true, Some(upload)) = (ended, self.upload.as_mut()) {
            upload.outdated = true;
            self.drop_notice = Some(super::drop::INPUT_CHANGED.into());
            self.drop_error = true;
        }
    }

    /// The connection went with an upload on its way: nothing will be pasted, and the pane says so.
    fn upload_lost(&mut self) {
        if self.upload.take().is_some() {
            self.drop_notice = Some(super::drop::INPUT_CHANGED.into());
            self.drop_error = true;
        }
    }

    /// The clipboard's image, put in a file by the core and its path typed. Only for a terminal on
    /// this computer, as on the web: another computer's files are sent by dropping them with
    /// Option held.
    fn paste_image(
        &mut self,
        format: gpui::ImageFormat,
        bytes: Vec<u8>,
        cx: &mut Context<Self>,
    ) -> bool {
        let refusal = if !self.place.local {
            "A clipboard image pastes into terminals on this computer; save it and drop the file with Option held to send it to another"
        } else if self.upload.is_some() {
            "Still sending the earlier files"
        } else {
            match clipboard::staged_image(format, bytes) {
                Some(image) => {
                    self.upload = Some(Upload {
                        host_id: None,
                        files: Default::default(),
                        double_quotes: self.settings.dropped_path_double_quotes,
                        words: Vec::new(),
                        errors: Vec::new(),
                        outdated: false,
                    });
                    self.send(ToCore::StageImage {
                        extension: image.extension,
                        bytes: image.bytes,
                    });
                    self.say_drop(
                        Some("Pasting the clipboard image\u{2026}".into()),
                        false,
                        cx,
                    );
                    return true;
                }
                None => "The clipboard image is in a format that cannot be pasted",
            }
        };
        self.say_drop(Some(refusal.into()), true, cx);
        false
    }

    /// The core answered for the file on its way (or the clipboard image): keep its quoted path,
    /// send the next while this view can still type, and once all are in paste them as one. If
    /// the view can no longer type, nothing is pasted and the pane says so, as the web does.
    fn arrived(&mut self, paths: Vec<String>, errors: Vec<String>, cx: &mut Context<Self>) {
        let Some(mut upload) = self.upload.take() else {
            return;
        };
        if upload.outdated {
            return;
        }
        let name = upload.files.pop_front().map_or_else(
            || "clipboard image".to_string(),
            |file| {
                file.file_name()
                    .map_or_else(String::new, |n| n.to_string_lossy().into_owned())
            },
        );
        for path in paths {
            match super::drop::quote_path(&path, upload.double_quotes) {
                Ok(word) => upload.words.push(word),
                Err(reason) => upload.errors.push(format!("{name}: {reason}")),
            }
        }
        upload.errors.extend(errors);
        if !self.can_type() {
            self.say_drop(Some(super::drop::INPUT_CHANGED.into()), true, cx);
            return;
        }
        if let Some(next) = upload.files.front() {
            self.send(ToCore::Upload {
                host_id: upload.host_id.clone(),
                files: vec![next.clone()],
            });
            self.upload = Some(upload);
            return;
        }
        if !upload.words.is_empty() {
            self.paste(&format!("{} ", upload.words.join(" ")), cx);
        }
        let failed = !upload.errors.is_empty();
        self.say_drop(failed.then(|| upload.errors.join("; ")), failed, cx);
    }

    /// Where copied and pasted text goes. A view starts with a clipboard of its own, in memory;
    /// the window gives it the system's.
    pub fn set_clipboard(&mut self, clipboard: Rc<dyn Clipboard>) {
        self.clipboard = clipboard;
    }

    /// Where `position` is in the grid, in the terms the selection gesture takes. Positions
    /// outside the grid are held to its edge cell.
    fn pointer(&self, position: Point<Pixels>) -> Option<Pointer> {
        let fit = self.fitted?;
        let (cols, rows) = self.vt.size();
        let local = position - self.origin;
        let (cw, ch) = (f32::from(fit.metrics.width), f32::from(fit.metrics.height));
        let cell = |v: f32, size: f32, count: u16| {
            ((v / size).floor().max(0.0) as u16).min(count.saturating_sub(1))
        };
        Some(Pointer {
            col: cell(f32::from(local.x), cw, cols),
            row: cell(f32::from(local.y), ch, rows),
            x: f32::from(local.x).max(0.0) * self.scale,
            y: f32::from(local.y).max(0.0) * self.scale,
            cell_width: cw * self.scale,
            height: ch * f32::from(rows) * self.scale,
            now_ns: self.epoch.elapsed().as_nanos() as u64 + 1,
        })
    }

    /// A mouse button went down in the pane. The program gets it when it takes the mouse
    /// (ending any selection of ours); otherwise the left button selects, shift extends, and
    /// the middle button pastes.
    pub fn mouse_down(&mut self, event: &MouseDownEvent, cx: &mut Context<Self>) {
        if event.button == GpuiButton::Left && self.bar_press(event.position, cx) {
            return;
        }
        self.link_press = None;
        // The link key and a click on a link opens it in the system's browser (Shift: the other place), always, even
        // for a program that takes the mouse: no selection, no report to the program.
        if event.button == GpuiButton::Left
            && Self::link_key(event.modifiers)
            && self.open_link_at(event.position, event.modifiers.shift, true, cx)
        {
            return;
        }
        let taken = self.mouse(
            MouseAction::Press,
            Some(event.button),
            event.position,
            event.modifiers,
        );
        if taken {
            self.selecting = false;
            self.vt.clear_selection();
            cx.notify();
            return;
        }
        match event.button {
            GpuiButton::Left => {
                let Some(at) = self.pointer(event.position) else {
                    return;
                };
                if event.modifiers.shift && self.vt.extend_selection(at.col, at.row) {
                    self.selecting = false;
                } else {
                    self.vt.select(Step::Press, at);
                    self.selecting = true;
                    // A plain click opens a link on release, if the pointer stays in this cell.
                    if Self::plain(event.modifiers) && event.click_count == 1 {
                        self.link_press = self
                            .link_under(event.position)
                            .map(|hit| (hit, (at.col, at.row), false));
                    }
                }
                cx.notify();
            }
            GpuiButton::Middle => {
                self.paste_clipboard(cx);
            }
            // The program has not taken the click (a mouse-reporting program is given the
            // Shift gesture instead): offer the bridge for what is selected.
            GpuiButton::Right => {
                if self.can_ask_agent() {
                    cx.emit(TerminalEvent::AskAgentOffered(event.position));
                }
                cx.emit(TerminalEvent::MenuAsked(event.position));
            }
            _ => {}
        }
    }

    /// The pointer moved over the pane: motion for a program that takes the mouse, a drag for
    /// the selection otherwise.
    pub fn mouse_moved(&mut self, event: &MouseMoveEvent, cx: &mut Context<Self>) {
        if self.bar_grab.is_some() {
            if event.pressed_button == Some(GpuiButton::Left) {
                self.bar_drag(event.position.y, cx);
            } else {
                self.bar_grab = None;
            }
            return;
        }
        self.update_hover(Some(event.position), event.modifiers, cx);
        let held = event.pressed_button;
        if (held.is_some() && !self.buttons_down.is_empty() || held.is_none())
            && self.mouse(MouseAction::Motion, held, event.position, event.modifiers)
        {
            return;
        }
        if self.selecting && held == Some(GpuiButton::Left) {
            self.drag_to(event.position, cx);
        }
    }

    fn drag_to(&mut self, position: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(at) = self.pointer(position) else {
            return;
        };
        if let Some((_, cell, dragged)) = &mut self.link_press {
            *dragged |= *cell != (at.col, at.row);
        }
        self.drag_at = Some(position);
        self.vt.select(Step::Drag, at);
        // Past the top or bottom edge the viewport scrolls under the held pointer.
        if self.vt.drag_autoscroll() != 0 && self._autoscroll.is_none() {
            self._autoscroll = Some(cx.spawn(async move |this, cx| loop {
                cx.background_executor().timer(AUTOSCROLL_TICK).await;
                if this
                    .update(cx, |this, cx| this.autoscroll_step(cx))
                    .is_err()
                {
                    return;
                }
            }));
        }
        cx.notify();
    }

    /// Scroll one to five lines toward where a held drag points, and extend the selection to
    /// the edge. Stops by itself when the drag no longer asks for it.
    pub fn autoscroll_step(&mut self, cx: &mut Context<Self>) {
        let direction = self.vt.drag_autoscroll();
        let (Some(position), true) = (self.drag_at, self.selecting && direction != 0) else {
            self._autoscroll = None;
            return;
        };
        let Some(fit) = self.fitted else { return };
        // The farther past the edge, the faster: a line per cell, up to five.
        let ch = f32::from(fit.metrics.height);
        let local = f32::from((position - self.origin).y);
        let past = if direction < 0 {
            -local
        } else {
            local - ch * f32::from(self.vt.size().1)
        };
        let lines = ((past / ch).ceil() as isize).clamp(1, 5);
        self.vt.scroll_viewport(direction as isize * lines);
        if let Some(at) = self.pointer(position) {
            self.vt.autoscroll_tick(at);
        }
        cx.notify();
    }

    /// A mouse button came up: the report for a program that took the press, the end of a
    /// selection otherwise, which copies it when the user's terminal does.
    pub fn mouse_up(&mut self, event: &MouseUpEvent, cx: &mut Context<Self>) {
        if self.bar_grab.take().is_some() {
            return;
        }
        if self.mouse(
            MouseAction::Release,
            Some(event.button),
            event.position,
            event.modifiers,
        ) {
            return;
        }
        // A plain click that did not drag, released on the link it pressed: the link opens, nothing stays selected.
        if let (GpuiButton::Left, Some((hit, _, false))) = (event.button, self.link_press.take()) {
            if self.link_under(event.position).as_ref() == Some(&hit)
                && self.open_link_at(event.position, false, false, cx)
            {
                self.selecting = false;
                self._autoscroll = None;
                self.drag_at = None;
                self.vt.clear_selection();
                cx.notify();
                return;
            }
        }
        if event.button == GpuiButton::Left && std::mem::take(&mut self.selecting) {
            self._autoscroll = None;
            self.drag_at = None;
            if let Some(at) = self.pointer(event.position) {
                self.vt.select(Step::Release, at);
            }
            // The highlight stays; the text is copied as soon as the button is released.
            if self.settings.copy_on_select {
                if let Some(text) = self.vt.selection_text() {
                    self.clipboard.write_text(&text, cx);
                }
            }
            cx.notify();
        }
    }

    /// The folder relative file links are read against, until the shell reports its own.
    pub fn set_cwd(&mut self, cwd: Option<std::path::PathBuf>) {
        self.cwd = cwd;
    }

    /// Whether the key that sends a click on a link to the system's browser is held: Command, with or without Shift.
    fn link_key(modifiers: Modifiers) -> bool {
        modifiers.platform && !modifiers.alt && !modifiers.control
    }

    /// A click with no key held.
    fn plain(modifiers: Modifiers) -> bool {
        !(modifiers.platform || modifiers.control || modifiers.alt || modifiers.shift)
    }

    /// Whether the program takes the mouse (reporting on), so that a plain click is its own, not ours. Shift keeps the
    /// click for the terminal.
    fn takes_mouse(&self, modifiers: Modifiers) -> bool {
        self.can_type() && self.vt.mouse_tracking() && !modifiers.shift
    }

    /// The link under the pointer, for the underline and the pointing hand.
    pub fn hovered_link(&self) -> Option<&links::Hit> {
        self.hover_link.as_ref()
    }

    fn link_under(&self, position: Point<Pixels>) -> Option<links::Hit> {
        let at = self.pointer(position)?;
        self.vt.link_at(at.col, at.row)
    }

    fn update_hover(
        &mut self,
        position: Option<Point<Pixels>>,
        modifiers: Modifiers,
        cx: &mut Context<Self>,
    ) {
        self.last_pointer = position;
        let hit = position
            .filter(|_| {
                Self::link_key(modifiers)
                    || (Self::plain(modifiers) && !self.takes_mouse(modifiers))
            })
            .and_then(|p| self.link_under(p));
        if hit != self.hover_link {
            self.hover_link = hit;
            cx.notify();
        }
    }

    /// The link key was pressed or let go with the pointer at rest.
    pub fn modifiers_changed(&mut self, modifiers: Modifiers, cx: &mut Context<Self>) {
        self.update_hover(self.last_pointer, modifiers, cx);
    }

    /// Open the link at `position`, if there is one that leads somewhere: say so, and do
    /// nothing more. A file counts only when it exists here.
    fn open_link_at(
        &mut self,
        position: Point<Pixels>,
        shift: bool,
        command: bool,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(hit) = self.link_under(position) else {
            return false;
        };
        let cwd = self.cwd.clone().or_else(|| self.vt.pwd());
        match links::resolve(&hit.target, cwd.as_deref(), self.host_id() == "local") {
            Some(target) => {
                cx.emit(TerminalEvent::OpenLink(target, shift, command));
                true
            }
            None => false,
        }
    }

    pub fn find_open(&self) -> bool {
        self.find.open
    }

    pub fn find_query(&self) -> &str {
        &self.find.query
    }

    /// Open the find bar. It keeps the last query, selected, so typing replaces it.
    pub fn open_find(&mut self, cx: &mut Context<Self>) {
        self.find.open = true;
        self.find.replace_on_type = !self.find.query.is_empty();
        let query = self.find.query.clone();
        self.vt.search(&query);
        self._find_timer = Some(cx.spawn(async move |this, cx| {
            let mut wait = SEARCH_BUSY;
            loop {
                cx.background_executor().timer(wait).await;
                match this.update(cx, |this, cx| this.search_tick(cx)) {
                    Ok(next) => wait = next,
                    Err(_) => return,
                }
            }
        }));
        cx.emit(TerminalEvent::Chrome);
        cx.notify();
    }

    /// Close the bar and clear the highlights; the query is kept for next time.
    pub fn close_find(&mut self, cx: &mut Context<Self>) {
        self.find.open = false;
        self._find_timer = None;
        self.vt.search("");
        cx.emit(TerminalEvent::Chrome);
        cx.notify();
    }

    /// How many times a phone began holding this terminal's size where it can be taken back: a
    /// new hold shows the phone-size notice again after it was folded (the web's `generation`).
    pub fn phone_holds(&self) -> u64 {
        self.phone_holds
    }

    /// Counts a phone's new hold on the size and tells the window when the notice comes or goes.
    fn holds_changed(&mut self, offered: bool, cx: &mut Context<Self>) {
        let now = self.offers_take_back();
        if now != offered {
            if now {
                self.phone_holds += 1;
            }
            cx.emit(TerminalEvent::Chrome);
        }
    }

    /// Replace the query.
    pub fn set_find_query(&mut self, query: &str, cx: &mut Context<Self>) {
        self.find.query = query.to_owned();
        self.find.replace_on_type = false;
        if self.find.open {
            self.vt.search(query);
        }
        cx.notify();
    }

    /// Type into the find field.
    fn find_type(&mut self, text: &str, cx: &mut Context<Self>) {
        let mut query = if std::mem::take(&mut self.find.replace_on_type) {
            String::new()
        } else {
            self.find.query.clone()
        };
        query.push_str(text);
        self.set_find_query(&query, cx);
    }

    pub fn find_next(&mut self, cx: &mut Context<Self>) -> bool {
        let moved = self.vt.search_navigate(false);
        cx.notify();
        moved
    }

    pub fn find_previous(&mut self, cx: &mut Context<Self>) -> bool {
        let moved = self.vt.search_navigate(true);
        cx.notify();
        moved
    }

    /// One bounded step of indexing. Returns how long to wait before the next: soon while there
    /// is more to index, rarely once done.
    pub fn search_tick(&mut self, cx: &mut Context<Self>) -> std::time::Duration {
        if self.vt.search_step() {
            cx.notify();
        }
        if self.vt.search_progress().complete {
            SEARCH_IDLE
        } else {
            SEARCH_BUSY
        }
    }

    /// What the find bar says of the search: `n / total`, `total matches`, `total+` while it
    /// still indexes, `Searching…` before anything is known, `No matches`.
    pub fn find_label(&self) -> String {
        if self.find.query.is_empty() {
            return String::new();
        }
        let p = self.vt.search_progress();
        match (p.total, p.selected, p.complete) {
            (0, _, true) => "No matches".into(),
            (0, _, false) => "Searching…".into(),
            (total, Some(n), true) => format!("{} / {total}", n + 1),
            (total, _, true) => format!("{total} matches"),
            (total, _, false) => format!("{total}+"),
        }
    }

    /// A key while the find bar is open. Nothing reaches the program.
    fn find_key(&mut self, keystroke: &Keystroke, cx: &mut Context<Self>) -> bool {
        let m = keystroke.modifiers;
        match keystroke.key.as_str() {
            "escape" => self.close_find(cx),
            "enter" if m.shift => {
                self.find_previous(cx);
            }
            "enter" => {
                self.find_next(cx);
            }
            "backspace" => {
                let mut query = std::mem::take(&mut self.find.query);
                if std::mem::take(&mut self.find.replace_on_type) {
                    query.clear();
                } else {
                    query.pop();
                }
                self.set_find_query(&query, cx);
            }
            // The copy and paste keys act on the field.
            "v" if m.platform => {
                if let Some(text) = self.clipboard.read_text(cx) {
                    let line = text.lines().next().unwrap_or_default().to_owned();
                    self.find_type(&line, cx);
                }
            }
            "c" if m.platform => {
                let query = self.find.query.clone();
                self.clipboard.write_text(&query, cx);
            }
            _ if m.platform => return false,
            _ => {
                if let Some(text) = keystroke
                    .key_char
                    .as_deref()
                    .filter(|t| !m.control && !t.chars().any(char::is_control))
                {
                    self.find_type(text, cx);
                }
            }
        }
        true
    }

    /// Paste text: bracketed when the program asked for it, newlines as Enter otherwise.
    pub fn paste(&mut self, text: &str, cx: &mut Context<Self>) {
        if self.can_type() {
            let bytes = self.vt.paste_bytes(text);
            self.type_bytes(bytes, cx);
        }
    }

    /// A wheel or trackpad event. The program gets it when it takes the mouse; on the alternate
    /// screen without the mouse it gets arrow keys; otherwise the scrollback moves.
    pub fn scroll_wheel(&mut self, event: &ScrollEvent, cx: &mut Context<Self>) {
        let Some(fit) = self.fitted else { return };
        let (cols, rows) = self.vt.size();
        let steps = scroll::steps(
            &mut self.scrolled,
            event.delta,
            event.touch_phase,
            size(fit.metrics.width, fit.metrics.height),
            cols,
            rows,
        );
        if steps.x == 0 && steps.y == 0 {
            return;
        }
        if self.vt.mouse_tracking() {
            if self.can_type() {
                let mut out = Vec::new();
                for (count, positive, negative) in [
                    (steps.y, MouseButton::WheelUp, MouseButton::WheelDown),
                    (steps.x, MouseButton::WheelRight, MouseButton::WheelLeft),
                ] {
                    let button = if count > 0 { positive } else { negative };
                    for _ in 0..count.unsigned_abs() {
                        out.extend(self.mouse_bytes(
                            MouseAction::Press,
                            Some(button),
                            event.position,
                            event.modifiers,
                            false,
                        ));
                    }
                }
                self.send_unscrolled(out);
            }
        } else if steps.y == 0 {
        } else if self.vt.alt_screen() {
            if self.can_type() {
                let key = if steps.y > 0 {
                    g::GHOSTTY_KEY_ARROW_UP
                } else {
                    g::GHOSTTY_KEY_ARROW_DOWN
                };
                let mut out = Vec::new();
                for _ in 0..steps.y.unsigned_abs() {
                    out.extend(self.vt.encode_key(KeyInput {
                        key,
                        mods: 0,
                        consumed: 0,
                        text: None,
                        unshifted: None,
                        repeat: false,
                    }));
                }
                self.send_unscrolled(out);
            }
        } else {
            self.vt.scroll_viewport(-(steps.y as isize));
        }
        cx.notify();
    }

    /// Bytes for the program that don't end a scroll back in history. The core takes input as
    /// text, so a report that is not valid UTF-8 (an X10 mouse report past column 95, whose
    /// coordinate bytes are 0x80 and up) is dropped: sending U+FFFD instead would put a wrong
    /// position in the program's input. Programs that take the mouse nearly always ask for the
    /// SGR format, which is plain text.
    fn send_unscrolled(&self, bytes: Vec<u8>) {
        if !bytes.is_empty() && std::str::from_utf8(&bytes).is_ok() {
            self.send(ToCore::Input(bytes));
        }
    }

    fn mouse_bytes(
        &mut self,
        action: MouseAction,
        button: Option<MouseButton>,
        position: Point<Pixels>,
        modifiers: Modifiers,
        any_pressed: bool,
    ) -> Vec<u8> {
        let Some(fit) = self.fitted else {
            return Vec::new();
        };
        let local = position - self.origin;
        let scale = self.scale;
        let mut mods = 0;
        for (held, bit) in [
            (modifiers.shift, g::GHOSTTY_MODS_SHIFT),
            (modifiers.alt, g::GHOSTTY_MODS_ALT),
            (modifiers.control, g::GHOSTTY_MODS_CTRL),
        ] {
            if held {
                mods |= bit as g::GhosttyMods;
            }
        }
        self.vt.encode_mouse(MouseInput {
            action,
            button,
            mods,
            x: f32::from(local.x).max(0.0) * scale,
            y: f32::from(local.y).max(0.0) * scale,
            any_pressed,
            cell: (
                f32::from(fit.metrics.width) * scale,
                f32::from(fit.metrics.height) * scale,
            ),
        })
    }

    /// Report a button press, release or motion to a program that takes the mouse. False when
    /// the event is the terminal's own (the program doesn't take the mouse, or Shift keeps it).
    pub fn mouse(
        &mut self,
        action: MouseAction,
        button: Option<GpuiButton>,
        position: Point<Pixels>,
        modifiers: Modifiers,
    ) -> bool {
        let takes = self.takes_mouse(modifiers);
        match (action, button) {
            // Only a press the program was told of is remembered, so only its release is
            // reported: the program never sees the end of a click it did not see begin.
            (MouseAction::Press, Some(b)) if takes => {
                if !self.buttons_down.contains(&b) {
                    self.buttons_down.push(b);
                }
            }
            (MouseAction::Release, Some(b)) => {
                let Some(at) = self.buttons_down.iter().position(|d| *d == b) else {
                    return false;
                };
                self.buttons_down.remove(at);
            }
            _ => {}
        }
        if !takes && !matches!(action, MouseAction::Release) {
            return false;
        }
        if !self.can_type() {
            return true;
        }
        let raw = button.map(|b| match b {
            GpuiButton::Left => MouseButton::Left,
            GpuiButton::Right => MouseButton::Right,
            _ => MouseButton::Middle,
        });
        let any = !self.buttons_down.is_empty();
        let bytes = self.mouse_bytes(action, raw, position, modifiers, any);
        self.send_unscrolled(bytes);
        true
    }

    /// Tell the view whether its pane is on screen. A pane taken off screen is no longer
    /// focused (the program is told, if it asked), drops any composition, and stops blinking.
    pub fn set_visible(&mut self, visible: bool, cx: &mut Context<Self>) {
        if self.hidden == !visible {
            return;
        }
        self.hidden = !visible;
        if self.hidden {
            self.marked = None;
            if std::mem::take(&mut self.was_focused) && self.can_type() && self.vt.dec_mode(1004) {
                self.send(ToCore::Input(b"\x1b[O".to_vec()));
            }
        }
        self.sync_blink(cx);
        cx.notify();
    }

    /// Scale the text and the padding by `factor` (the window's zoom), refitting the grid.
    pub fn set_zoom(&mut self, factor: f32, cx: &mut Context<Self>) {
        if (self.zoom - factor).abs() > f32::EPSILON {
            self.zoom = factor;
            self.refit = true;
            cx.notify();
        }
    }

    fn font_px_zoomed(&self) -> f32 {
        self.settings.font_px * self.zoom
    }

    fn padding_zoomed(&self) -> (f32, f32) {
        let (x, y) = self.settings.padding;
        (x * self.zoom, y * self.zoom)
    }

    /// The pane is not on screen (see [`Self::set_visible`]).
    pub fn is_hidden(&self) -> bool {
        self.hidden
    }

    /// Size the shell of a pane that is off screen as a pane of `bounds` would, so a program
    /// redraws for the size it will have when its tab comes back. Does nothing for a pane that
    /// is shown (it sizes itself as it is laid out) or that does not hold the resize lease.
    pub fn size_while_hidden(
        &mut self,
        bounds: Size<Pixels>,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        if !self.hidden || self.status != Status::Live || !self.resize_lease {
            return;
        }
        let (pad_x, pad_y) = self.padding_zoomed();
        let available = size(
            (bounds.width - px(2. * pad_x)).max(px(0.)),
            (bounds.height - px(2. * pad_y)).max(px(0.)),
        );
        if available.width <= px(0.) || available.height <= px(0.) {
            return;
        }
        let fit = layout::fit(
            window,
            available,
            &self.settings.font_family,
            self.font_px_zoomed(),
        );
        self.fitted = Some(fit);
        if self.requested != Some((fit.cols, fit.rows)) {
            self.tell_size(fit.cols, fit.rows, cx);
        }
    }

    /// What decides the cell a hidden pane is sized with: the face, its size and the screen.
    pub fn cell_key(&self, window: &Window) -> (String, u32, u32) {
        (
            self.settings.font_family.clone(),
            self.font_px_zoomed().to_bits(),
            window.scale_factor().to_bits(),
        )
    }

    /// Hand the keyboard to the terminal.
    pub fn focus(&self, window: &mut Window, cx: &mut App) {
        self.focus.focus(window, cx);
    }

    /// Fit the pane, attach if that was waiting for a size, ask the core for the size, and read
    /// the frame.
    fn prepare(
        &mut self,
        bounds: Bounds<Pixels>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Painted {
        self.scale = window.scale_factor();
        let dark = self.dark_override.unwrap_or(matches!(
            window.appearance(),
            WindowAppearance::Dark | WindowAppearance::VibrantDark
        ));
        if self.applied_dark != Some(dark) {
            self.apply_settings(cx);
        }
        let (pad_x, pad_y) = self.padding_zoomed();
        let family = self.settings.font_family.clone();
        let available = size(
            (bounds.size.width - px(2. * pad_x)).max(px(0.)),
            (bounds.size.height - px(2. * pad_y)).max(px(0.)),
        );
        // A view that doesn't hold the resize lease takes the core's size and draws it at the
        // size it was last laid out at.
        let sizes_itself = self.to_core.is_none()
            || self.resize_lease
            || self.pending.is_some()
            || std::mem::take(&mut self.refit);
        let fit = match self.fitted {
            Some(fit) if !sizes_itself => Fit {
                metrics: layout::metrics(window, &family, fit.metrics.font_px),
                ..fit
            },
            _ => layout::fit(window, available, &family, self.font_px_zoomed()),
        };
        self.fitted = Some(fit);
        // A pane with no room (hidden, or not laid out yet) has no size to tell anyone: the shell
        // would be squeezed to one cell and the attach would start at that.
        let sized = available.width > px(0.) && available.height > px(0.);
        if !sized {
            // Nothing to attach at or to resize to yet.
        } else if let Some(pending) = self.pending.take() {
            // The shell starts at the size of the pane it opens in.
            self.vt.resize(fit.cols, fit.rows, self.cell_px());
            let (to_core, from_core) = attach::attach(
                pending.core,
                pending.session_id,
                pending.provider,
                fit.cols,
                fit.rows,
            );
            self.link(to_core, from_core, cx);
        } else if self.to_core.is_none() {
            // Nothing sizes this terminal but its pane.
            if self.vt.size() != (fit.cols, fit.rows) {
                self.vt.resize(fit.cols, fit.rows, self.cell_px());
            }
        } else if self.resize_lease
            && self.status == Status::Live
            && self.requested != Some((fit.cols, fit.rows))
        {
            self.tell_size(fit.cols, fit.rows, cx);
        }
        self.origin = layout::grid_origin(
            bounds,
            (pad_x, pad_y),
            fit.metrics.height,
            self.vt.size().1,
            self.scale,
        );
        if std::mem::take(&mut self.take_focus) {
            self.focus.focus(window, cx);
        }
        let focused = self.focus.is_focused(window);
        if focused != self.was_focused {
            self.was_focused = focused;
            // Focus reporting, if the program asked for it (mode 1004).
            if self.can_type() && self.vt.dec_mode(1004) {
                self.send(ToCore::Input(
                    if focused { b"\x1b[I" } else { b"\x1b[O" }.to_vec(),
                ));
            }
        }
        let images = self.image_layers(fit.metrics);
        let bar = self.scrollbar_geometry(bounds, fit.metrics);
        let (hit, bar) = bar.unzip();
        self.bar = hit;
        let frame = self.vt.frame();
        let frame_cursor_cell = frame.cursor_cell;
        self.cursor_cell = frame.cursor_cell;
        self.cursor_blinks = frame.cursor.is_some_and(|c| c.blink);
        self.sync_blink(cx);
        Painted {
            frame,
            metrics: fit.metrics,
            origin: self.origin,
            scale: self.scale,
            focused,
            family,
            opacity: self.settings.opacity,
            blink_on: self.blink_on,
            link: self
                .hover_link
                .as_ref()
                .map(|h| h.spans.clone())
                .unwrap_or_default(),
            marked: self
                .marked
                .clone()
                .zip(frame_cursor_cell)
                .map(|(text, (x, y))| {
                    let cells = text_width(&text);
                    (text, x, y, cells)
                }),
            bar,
            images,
        }
    }

    /// How many image versions are uploaded: those some placement on the screen draws.
    pub fn uploaded_images(&self) -> usize {
        self.images.len()
    }

    /// The images on the screen as uploaded and placed: each is uploaded once per version of its
    /// pixels and part drawn, and dropped when no placement draws it.
    fn image_layers(&mut self, metrics: Metrics) -> Vec<(Layer, Bounds<Pixels>, Arc<RenderImage>)> {
        let mut layers = Vec::new();
        let mut keep = std::collections::HashSet::new();
        for placement in self.vt.placements() {
            let key = (placement.image, placement.generation, placement.source);
            keep.insert(key);
            if !self.images.contains_key(&key) {
                let upload = self
                    .vt
                    .image_bgra(placement.image, placement.source)
                    .and_then(|(w, h, bgra)| image::RgbaImage::from_raw(w, h, bgra));
                if let Some(buffer) = upload {
                    self.images.insert(
                        key,
                        Arc::new(RenderImage::new(vec![image::Frame::new(buffer)])),
                    );
                }
            }
            let Some(data) = self.images.get(&key) else {
                continue;
            };
            let [x, y, mut width, mut height] =
                placement.pixel_geometry(f32::from(metrics.width), f32::from(metrics.height));
            if placement.cell_pixels.is_none() {
                // A direct placement is measured in device pixels.
                width /= self.scale;
                height /= self.scale;
            }
            let at = self.origin + point(px(x), px(y));
            layers.push((
                placement.layer(),
                Bounds::new(at, size(px(width), px(height))),
                data.clone(),
            ));
        }
        self.images.retain(|k, _| keep.contains(k));
        layers
    }

    /// The scrollbar, when there is history to scroll on the primary screen of a pane wide
    /// enough for it, and the setting is on: its strip and thumb for clicks, and the rail and
    /// thumb as drawn.
    fn scrollbar_geometry(
        &self,
        bounds: Bounds<Pixels>,
        metrics: Metrics,
    ) -> Option<(BarHit, Bar)> {
        let (cols, rows) = self.vt.size();
        if !self.settings.scrollbar || self.vt.alt_screen() || cols < scrollbar::MIN_COLS {
            return None;
        }
        let bar = self.vt.scrollbar();
        let track = f32::from(metrics.height) * f32::from(rows);
        let min = f32::from(metrics.height);
        let (top, len) = scrollbar::thumb(bar.total, bar.offset, bar.len, track, min)?;
        let lane = scrollbar::lane(
            bounds,
            self.origin,
            metrics.width * f32::from(cols),
            px(track),
        );
        let width = px(4.0);
        let x = lane.origin.x + lane.size.width - width - px(2.0);
        let rail = Bounds::new(
            point(x + width / 2.0 - px(0.5), self.origin.y),
            size(px(1.0), px(track)),
        );
        let thumb = Bounds::new(point(x, self.origin.y + px(top)), size(width, px(len)));
        let hit = Bounds::new(
            point(lane.origin.x, thumb.origin.y),
            size(lane.size.width, thumb.size.height),
        );
        // A tick sits where its row is in the whole scrollback, two pixels tall and the rail's
        // own width across the thumb's lane.
        let ticks = self
            .vt
            .failed_rows()
            .into_iter()
            .filter(|&row| row < bar.total)
            .map(|row| {
                let y = self.origin.y + px(track * row as f32 / bar.total as f32);
                Bounds::new(point(x - px(2.0), y), size(width + px(4.0), px(2.0)))
            })
            .collect();
        let failure = self.vt.failure_color();
        Some((
            BarHit { lane, thumb: hit },
            Bar {
                rail,
                thumb,
                ticks,
                failure,
            },
        ))
    }

    /// The row the thumb lands the view on when it is held `grab` px from its top and the
    /// pointer is at `y`.
    fn bar_row(&self, lane: Bounds<Pixels>, grab: f32, y: Pixels) -> usize {
        let bar = self.vt.scrollbar();
        let track = f32::from(lane.size.height);
        let min = track / f32::from(self.vt.size().1.max(1));
        let top = f32::from(y - lane.origin.y) - grab;
        scrollbar::row_at(bar.total, bar.len, track, min, top)
    }

    /// A press on the scrollbar: grab the thumb where it was pressed, or centre it on the
    /// pointer when the press was on the track beside it. True when the press was on the bar.
    fn bar_press(&mut self, position: Point<Pixels>, cx: &mut Context<Self>) -> bool {
        let Some(hit) = self.bar else { return false };
        if !hit.lane.contains(&position) {
            return false;
        }
        let grab = scrollbar::grab_at(
            f32::from(hit.thumb.origin.y),
            f32::from(hit.thumb.size.height),
            f32::from(position.y),
        );
        self.bar_grab = Some(grab);
        if !hit.thumb.contains(&position) {
            let row = self.bar_row(hit.lane, grab, position.y);
            self.vt.scroll_to_row(row);
        }
        cx.notify();
        true
    }

    /// A drag of the thumb.
    fn bar_drag(&mut self, y: Pixels, cx: &mut Context<Self>) {
        let (Some(hit), Some(grab)) = (self.bar, self.bar_grab) else {
            return;
        };
        let row = self.bar_row(hit.lane, grab, y);
        self.vt.scroll_to_row(row);
        cx.notify();
    }

    /// What the file drop or paste last said on the pane: what is being uploaded, or why
    /// something was not (the web's `fileDrop` notice).
    pub fn drop_error(&self) -> bool {
        self.drop_error
    }

    /// The notice itself; [`Self::drop_error`] says whether it is a refusal or a failure.
    pub fn drop_notice(&self) -> Option<&str> {
        self.drop_notice.as_deref()
    }

    /// A take-over this view asked for that the core has not answered yet.
    pub fn taking(&self) -> bool {
        self.taking
    }

    /// The props of the web's `agent-control` screen over this terminal, as
    /// `PersistentAgentTerminal` works them out on a desktop, with the actions as flags (`retry`,
    /// `control`, `sleeping`) that the screen's mod turns into the window's commands. Empty
    /// (no `label`, `error` or `sleeping`) when there is nothing to draw. Where the native view
    /// knows more than the web, it says only what is known: a drop the window will not
    /// reattach is "Disconnected", not "Reconnecting…".
    pub fn agent_control(&self) -> Value {
        let sleeping = self.agent.is_some_and(|a| a.state == AgentState::Sleeping);
        let reconnecting = self
            .agent
            .is_some_and(|a| a.state == AgentState::Reconnecting);
        let dropped = matches!(self.status, Status::Disconnected(_));
        let connected = !dropped && !reconnecting;
        let shared = self.shared_input();
        let label: Option<&str> = match &self.status {
            // A blank session lists its launch choices instead.
            Status::Detached if self.choice.is_some() => None,
            Status::Detached | Status::Connecting => Some("Opening agent\u{2026}"),
            Status::Disconnected(_) if self.reconnects => Some("Reconnecting\u{2026}"),
            Status::Disconnected(_) => Some("Disconnected"),
            Status::Failed(_) => Some("Agent unavailable"),
            Status::Exited(_) => None,
            Status::Live if reconnecting => Some("Reconnecting\u{2026}"),
            // The phone-size notice says it.
            Status::Live if self.offers_take_back() => None,
            Status::Live if self.input_lease || shared => None,
            Status::Live if self.agent.is_some_and(|a| a.input_elsewhere) => {
                Some("Another view is typing in this agent")
            }
            Status::Live => Some("Viewing agent"),
        };
        let attached = matches!(self.status, Status::Live) || dropped;
        let control = (attached && !self.input_lease && !shared).then(|| {
            json!({
                "label": if self.taking { "Taking control\u{2026}" } else { "Take control" },
                "disabled": self.taking || !connected || self.to_core.is_none(),
            })
        });
        let error = match &self.status {
            Status::Failed(reason) => Some(reason.as_str()),
            _ => None,
        };
        // Only a hibernated agent leaves its pane with something to say: an exit closes the tab.
        let asleep = sleeping && matches!(self.status, Status::Exited(_));
        json!({
            "agent": self.target.as_ref().map_or("", |t| t.1.as_str()),
            "label": label,
            "connected": connected,
            "pending": self.taking,
            "retry": matches!(self.status, Status::Failed(_)) && self.target.is_some(),
            "control": control,
            "error": error,
            "sleeping": asleep,
            "state": {
                "controlling": self.input_lease,
                "shared": shared,
                "writable": self.can_type(),
                "phone": false,
            },
        })
    }

    /// Whether this view holds the lease that sizes the shell.
    pub fn holds_size(&self) -> bool {
        self.resize_lease
    }

    /// Whether a paired device (a phone) holds this terminal's size, and this view is attached to
    /// take it back: the web's `sizedByOtherDevice` with no lease of this view's own.
    pub fn size_held_by_phone(&self) -> bool {
        self.to_core.is_some()
            && self.status == Status::Live
            && !self.resize_lease
            && self.agent.is_some_and(|a| a.resize_on_device)
    }

    /// Whether the pane offers to take the size back from a phone, for this tab or for all: as
    /// the web's phone-size notice, when the core lets typing be shared, so the phone sizing the
    /// terminal costs this window nothing but its size. Without shared typing, Take control it is.
    pub fn offers_take_back(&self) -> bool {
        self.size_held_by_phone() && self.shared_input()
    }

    /// Whether this view may take the input and the size from another view or a phone.
    pub fn can_take_control(&self) -> bool {
        self.to_core.is_some()
            && self.status == Status::Live
            && (!self.input_lease || !self.resize_lease)
    }

    /// Do one of the named actions. False when it did nothing: no selection to copy, nothing to
    /// paste, a view that cannot type, or no terminal to act on.
    pub fn perform(&mut self, action: Action, cx: &mut Context<Self>) -> bool {
        match action {
            Action::Scroll(scroll) => {
                let (_, rows) = self.vt.size();
                match scroll {
                    Scroll::Top => self.vt.scroll_to_top(),
                    Scroll::Bottom => self.vt.scroll_to_bottom(),
                    _ => self
                        .vt
                        .scroll_viewport(scroll.lines(rows).unwrap_or_default()),
                }
                cx.notify();
                true
            }
            Action::Command(by) => {
                let mut moved = self.vt.scroll_prompt(by);
                // Past the newest command is the live screen.
                if !moved && by > 0 && !self.vt.scrollbar().at_bottom() {
                    self.vt.scroll_to_bottom();
                    moved = true;
                }
                cx.notify();
                moved
            }
            Action::Copy => self.copy(cx),
            Action::Paste => self.paste_clipboard(cx),
            Action::SelectAll => {
                self.select_all(cx);
                true
            }
            Action::Clear => {
                // Only this view's history: the program is never told.
                self.vt.write(b"\x1b[3J");
                cx.notify();
                true
            }
            Action::Find => {
                self.open_find(cx);
                true
            }
            // One take-over at a time, as the web's: a second waits for the core's answer.
            Action::TakeControl => {
                if self.taking || !self.can_take_control() {
                    return false;
                }
                self.send(ToCore::TakeControl);
                self.taking = true;
                cx.notify();
                true
            }
            Action::TakeBack => {
                if self.taking || !self.size_held_by_phone() {
                    return false;
                }
                self.send(ToCore::TakeControl);
                self.taking = true;
                cx.notify();
                true
            }
            Action::TakeSize => {
                if !self.size_held_by_phone() {
                    return false;
                }
                self.send(ToCore::TakeSize);
                true
            }
            Action::Kill => self.kill(false),
        }
    }
}

impl Focusable for TerminalView {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

/// How many cells `text` takes on the screen, by the terminal's own rules for clusters.
fn text_width(text: &str) -> usize {
    let codepoints: Vec<u32> = text.chars().map(u32::from).collect();
    let (mut at, mut total) = (0, 0);
    while at < codepoints.len() {
        let mut width = 0u8;
        // SAFETY: the pointer and length describe the rest of `codepoints`.
        let used = unsafe {
            g::ghostty_unicode_grapheme_width(
                codepoints[at..].as_ptr(),
                codepoints.len() - at,
                &mut width,
            )
        };
        total += usize::from(width);
        at += used.max(1);
    }
    total
}

fn color(c: Rgb) -> Hsla {
    rgb(u32::from(c.0) << 16 | u32::from(c.1) << 8 | u32::from(c.2)).into()
}

/// Cells that draw as one shaped line: the same look, one character each.
fn same_run(a: &Cell, b: &Cell) -> bool {
    !b.wide
        && b.text.chars().count() <= 1
        && b.text.is_ascii()
        && !sprites::is_sprite(&b.text)
        && a.fg == b.fg
        && a.bold == b.bold
        && a.italic == b.italic
        && a.faint == b.faint
        && a.underline == b.underline
        && a.underline_style == b.underline_style
        && a.underline_color == b.underline_color
        && a.strike == b.strike
}

/// An underline of `style` from `from` for `width`, `cell` being one cell's width: straight,
/// two lines, a wave, dots or dashes. A run shares one colour, so the pattern restarts with it.
#[allow(clippy::too_many_arguments)]
fn paint_underline(
    window: &mut Window,
    style: Underline,
    color: Hsla,
    from: Point<Pixels>,
    width: Pixels,
    cell: Pixels,
    thickness: Pixels,
    snap_box: &dyn Fn(Bounds<Pixels>) -> Bounds<Pixels>,
) {
    let mut quad = |x: Pixels, y: Pixels, w: Pixels| {
        let b = Bounds::new(from + point(x, y), size(w, thickness));
        window.paint_quad(fill(snap_box(b), color));
    };
    match style {
        Underline::Double => {
            quad(px(0.), -thickness * 1.5, width);
            quad(px(0.), thickness * 0.5, width);
        }
        Underline::Curly => {
            // A stair-step wave, four steps to the cell.
            let step = cell / 4.0;
            let mut x = px(0.);
            let mut n = 0;
            while x < width {
                let up = [1.0, 0.0, -1.0, 0.0][n % 4];
                quad(x, thickness * up, step.min(width - x));
                x += step;
                n += 1;
            }
        }
        Underline::Dotted | Underline::Dashed => {
            let (on, off) = if style == Underline::Dotted {
                (cell / 4.0, cell / 4.0)
            } else {
                (cell * 0.6, cell * 0.4)
            };
            let mut x = px(0.);
            while x < width {
                quad(x, px(0.), on.min(width - x));
                x += on + off;
            }
        }
        _ => quad(px(0.), px(0.), width),
    }
}

fn paint_frame(bounds: Bounds<Pixels>, painted: Painted, window: &mut Window, cx: &mut App) {
    let Painted {
        frame,
        metrics,
        origin,
        scale,
        focused,
        family,
        opacity,
        blink_on,
        link,
        marked,
        bar,
        images,
    } = painted;
    // ponytail: opacity is applied per colour, not to the pane as a group like the web's CSS
    // opacity, so text over a cell background shows the background through it twice.
    let col = |c: Rgb| {
        let mut h = color(c);
        h.a *= opacity;
        h
    };
    let snap = |v: Pixels| px((f32::from(v) * scale).round() / scale);
    let snap_box = |b: Bounds<Pixels>| {
        let (x0, x1) = (snap(b.origin.x), snap(b.origin.x + b.size.width));
        let (y0, y1) = (snap(b.origin.y), snap(b.origin.y + b.size.height));
        Bounds::new(point(x0, y0), size(x1 - x0, y1 - y0))
    };
    let (cw, ch) = (metrics.width, metrics.height);
    let at = |x: usize, y: usize| origin + point(cw * x as f32, ch * y as f32);
    let thickness = px((metrics.font_px / 14.0 * scale).round().max(1.0) / scale);
    // Where the baseline sits in a cell, and the rules that hang off it.
    let baseline = (ch - (metrics.ascent + metrics.descent)) / 2.0 + metrics.ascent;
    let underline = baseline + thickness;
    let strike = baseline - metrics.ascent * 0.35;

    window.paint_quad(fill(bounds, col(frame.bg)));
    let paint_images = |layer: Layer, window: &mut Window| {
        for (_, area, data) in images.iter().filter(|(l, ..)| *l == layer) {
            let _ = window.paint_image(*area, *area, Corners::default(), data.clone(), 0, false);
        }
    };
    paint_images(Layer::UnderBackground, window);

    // Backgrounds first, a run of one colour as one quad so neighbours meet without a seam.
    for (y, row) in frame.rows.iter().enumerate() {
        let mut x = 0;
        while x < row.len() {
            let Some(bg) = row[x].bg else {
                x += 1;
                continue;
            };
            let start = x;
            while x < row.len() && row[x].bg == Some(bg) {
                x += 1;
            }
            let run = Bounds::new(at(start, y), size(cw * (x - start) as f32, ch));
            window.paint_quad(fill(snap_box(run), col(bg)));
        }
    }

    // Matches of the search: a tint over the cells, brighter on the one navigation is on.
    for span in &frame.search {
        let amount = if span.selected { 0.55 } else { 0.28 };
        let mut tint = color(MATCH_COLOR);
        tint.a = amount * opacity;
        let run = Bounds::new(
            at(usize::from(span.start), usize::from(span.row)),
            size(cw * f32::from(span.end - span.start + 1), ch),
        );
        window.paint_quad(fill(snap_box(run), tint));
    }

    paint_images(Layer::UnderText, window);

    // Glyphs: a run of cells with one look is one line, placed a cell apart; a wide character
    // or a cluster is a run of its own.
    for (y, row) in frame.rows.iter().enumerate() {
        let mut x = 0;
        while x < row.len() {
            let first = &row[x];
            let start = x;
            let ruled = first.underline || first.strike;
            if first.text.is_empty() && !ruled {
                x += 1;
                continue;
            }
            let mut text = String::new();
            let mut glyphs = 0;
            let push = |cell: &Cell, text: &mut String| {
                text.push_str(if cell.text.is_empty() {
                    " "
                } else {
                    &cell.text
                });
            };
            let sprite = sprites::is_sprite(&first.text);
            let first_font = layout::cell_font(&family, first.bold, first.italic);
            let font_px = px(metrics.font_px);
            // An icon the font lacks comes from the bundled symbols font, fitted to its cell.
            let icon = (!sprite && !first.wide)
                .then(|| {
                    fallback::fallback_icon(&first.text, &first_font, window.text_system(), font_px)
                })
                .flatten();
            let mut fitted = font_px;
            if sprite || icon.is_some() {
                // Shapes and icons that fit the cell, not glyphs from the font.
                x += 1;
            } else if first.wide || first.text.chars().count() > 1 || !first.text.is_ascii() {
                push(first, &mut text);
                glyphs = 1;
                x += 1 + usize::from(first.wide);
                // A fallback glyph wider than its cell is scaled to it.
                fitted = fallback::fallback_size(
                    &first.text,
                    first.wide,
                    &first_font,
                    cw,
                    font_px,
                    window.text_system(),
                )
                .unwrap_or(font_px);
            } else {
                push(first, &mut text);
                x += 1;
                while x < row.len() && same_run(first, &row[x]) {
                    if !row[x].text.is_empty() {
                        glyphs = x - start + 1;
                    }
                    push(&row[x], &mut text);
                    x += 1;
                }
                if first.text.chars().count() == 1 {
                    glyphs = glyphs.max(1);
                }
            }
            let end = x.min(row.len());
            let mut fg = col(first.fg);
            if first.faint {
                fg.a = 0.6;
            }
            if sprite {
                sprites::paint(
                    &first.text,
                    Bounds::new(at(start, y), size(cw, ch)),
                    fg,
                    window,
                );
            }
            if let Some(icon) = icon {
                // Two cells of room when a blank follows (a prompt, a file tree), else one.
                let room = if row.get(start + 1).is_none_or(|d| d.text.trim().is_empty()) {
                    2.0
                } else {
                    1.0
                };
                let (offset, icon_px) =
                    fallback::fit_icon(icon, (f32::from(cw), f32::from(ch)), room);
                let symbols = window
                    .text_system()
                    .resolve_font(&gpui::font(fallback::SYMBOLS_FONT));
                let _ = window.paint_glyph(
                    at(start, y) + offset,
                    symbols,
                    gpui::GlyphId(icon.id),
                    icon_px,
                    fg,
                );
            }
            if glyphs > 0 {
                // Trailing blanks carry no ink.
                let kept = text.trim_end_matches(' ').len();
                text.truncate(kept);
                if !text.is_empty() {
                    let run = TextRun {
                        len: text.len(),
                        font: layout::cell_font(&family, first.bold, first.italic),
                        color: fg,
                        background_color: None,
                        underline: None,
                        strikethrough: None,
                    };
                    let line = window.text_system().shape_line(
                        SharedString::from(text),
                        fitted,
                        &[run],
                        Some(cw),
                    );
                    let _ = line.paint(
                        at(start, y) + point(metrics.glyph_x, px(0.)),
                        ch,
                        TextAlign::Left,
                        None,
                        window,
                        cx,
                    );
                }
            }
            if first.underline {
                let line = first.underline_color.map_or(fg, color);
                paint_underline(
                    window,
                    first.underline_style,
                    line,
                    at(start, y) + point(px(0.), underline),
                    cw * (end - start) as f32,
                    cw,
                    thickness,
                    &snap_box,
                );
            }
            if first.strike {
                let rule = Bounds::new(
                    at(start, y) + point(px(0.), strike),
                    size(cw * (end - start) as f32, thickness),
                );
                window.paint_quad(fill(snap_box(rule), fg));
            }
        }
    }

    // The link under the pointer is underlined.
    for (row, first, last) in link {
        let rule = Bounds::new(
            at(usize::from(first), usize::from(row)) + point(px(0.), underline),
            size(cw * f32::from(last - first + 1), thickness),
        );
        window.paint_quad(fill(snap_box(rule), col(frame.fg)));
    }

    paint_images(Layer::OverText, window);

    // The cursor, over the glyph it covers. A blinking one is off half the time while focused.
    if let Some(cursor) = frame.cursor.filter(|c| blink_on || !focused || !c.blink) {
        let (x, y) = (cursor.x as usize, cursor.y as usize);
        let under = frame.rows.get(y).and_then(|r| r.get(x));
        let width = cw * if cursor.wide { 2.0 } else { 1.0 };
        let cell = Bounds::new(at(x, y), size(width, ch));
        let c = col(cursor.color);
        use super::vt::CursorShape::*;
        match (focused, cursor.shape) {
            (true, Block) => {
                window.paint_quad(fill(snap_box(cell), c));
                if let Some(glyph) = under.filter(|c| sprites::is_sprite(&c.text)) {
                    sprites::paint(&glyph.text, cell, col(cursor.text), window);
                } else if let Some(glyph) = under.filter(|c| !c.text.is_empty()) {
                    let run = TextRun {
                        len: glyph.text.len(),
                        font: layout::cell_font(&family, glyph.bold, glyph.italic),
                        color: col(cursor.text),
                        background_color: None,
                        underline: None,
                        strikethrough: None,
                    };
                    let line = window.text_system().shape_line(
                        SharedString::from(glyph.text.clone()),
                        px(metrics.font_px),
                        &[run],
                        Some(cw),
                    );
                    let _ = line.paint(
                        at(x, y) + point(metrics.glyph_x, px(0.)),
                        ch,
                        TextAlign::Left,
                        None,
                        window,
                        cx,
                    );
                }
            }
            (true, Bar) => {
                let bar = Bounds::new(at(x, y), size(px(2.0), ch));
                window.paint_quad(fill(snap_box(bar), c));
            }
            (true, Underline) => {
                let rule =
                    Bounds::new(at(x, y) + point(px(0.), ch - px(2.0)), size(width, px(2.0)));
                window.paint_quad(fill(snap_box(rule), c));
            }
            _ => window.paint_quad(outline(snap_box(cell), c, BorderStyle::Solid)),
        }
    }

    // What an input method is composing: over the cells at the cursor, underlined.
    if let Some((text, x, y, cells)) = marked {
        let (x, y) = (usize::from(x), usize::from(y));
        let run = Bounds::new(at(x, y), size(cw * cells as f32, ch));
        window.paint_quad(fill(snap_box(run), col(frame.bg)));
        // Each cell is placed on its own, so a wide character is followed by its spacer.
        let text: String = text
            .chars()
            .flat_map(|c| {
                let wide = text_width(c.encode_utf8(&mut [0; 4])) == 2;
                [Some(c), wide.then_some(' ')]
            })
            .flatten()
            .collect();
        let run_style = TextRun {
            len: text.len(),
            font: layout::cell_font(&family, false, false),
            color: col(frame.fg),
            background_color: None,
            underline: None,
            strikethrough: None,
        };
        let line = window.text_system().shape_line(
            SharedString::from(text),
            px(metrics.font_px),
            &[run_style],
            Some(cw),
        );
        let _ = line.paint(
            at(x, y) + point(metrics.glyph_x, px(0.)),
            ch,
            TextAlign::Left,
            None,
            window,
            cx,
        );
        let rule = Bounds::new(
            at(x, y) + point(px(0.), underline),
            size(cw * cells as f32, thickness),
        );
        window.paint_quad(fill(snap_box(rule), col(frame.fg)));
    }

    // The scrollbar: a thin rail and a thumb, over the padding.
    if let Some(Bar {
        rail,
        thumb,
        ticks,
        failure,
    }) = bar
    {
        let mut rail_color = color(frame.fg);
        rail_color.a = 0.2 * opacity;
        window.paint_quad(fill(snap_box(rail), rail_color));
        let mut thumb_color = color(frame.fg);
        thumb_color.a = 0.45 * opacity;
        window.paint_quad(fill(snap_box(thumb), thumb_color).corner_radii(px(2.0)));
        for tick in ticks {
            let mut tick_color = color(failure);
            tick_color.a = 0.9 * opacity;
            window.paint_quad(fill(snap_box(tick), tick_color));
        }
    }
}

/// A file drop (or a clipboard image) on its way to the core, one file at a time, as the web's
/// `uploadFiles`.
struct Upload {
    /// The computer to copy to over SCP; None for this one.
    host_id: Option<String>,
    /// The files still to answer for, in drop order; the first is on its way.
    files: std::collections::VecDeque<std::path::PathBuf>,
    /// The quoting the setting asked for when the files were dropped.
    double_quotes: bool,
    /// The quoted paths of the copies so far, and a line for each file that did not arrive.
    words: Vec<String>,
    errors: Vec<String>,
    /// The input grant it was dropped under ended: its reply is dropped, never pasted.
    outdated: bool,
}

impl gpui::Render for TerminalView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let view = cx.entity();
        let paint_view = view.clone();
        let focused = self.focus.is_focused(window);
        let mut bg = color(self.vt.background());
        bg.a = self.settings.opacity;
        // The agent's chip, error line and sleeping banner are the window's `agent-control`
        // screen over the pane; only what a file drop or paste said is drawn here.
        let notice = self.drop_notice.clone();
        let notice_color = if self.drop_error {
            ERROR_COLOR
        } else {
            NOTE_COLOR
        };
        let control = self.agent_control();
        if control != self.drawn_control {
            self.drawn_control = control;
            cx.emit(TerminalEvent::Chrome);
        }
        let mut pane = div()
            .id("terminal")
            .track_focus(&self.focus)
            .key_context("Terminal")
            .relative()
            .size_full()
            .overflow_hidden()
            .bg(bg)
            .on_key_down(cx.listener(|this, event: &KeyDownEvent, _, cx| {
                // Left unhandled, a plain text key reaches the text input below.
                if !this.leaves_to_text_input(event) && this.key_down(event, cx) {
                    cx.stop_propagation();
                }
            }))
            .when(self.hover_link.is_some(), |pane| pane.cursor_pointer())
            .on_modifiers_changed(cx.listener(
                |this, event: &gpui::ModifiersChangedEvent, _, cx| {
                    this.modifiers_changed(event.modifiers, cx);
                },
            ))
            .on_drop(
                cx.listener(|this, dropped: &gpui::ExternalPaths, window, cx| {
                    this.drop_files(dropped.paths(), window.modifiers().alt, cx);
                }),
            )
            .on_scroll(cx.listener(|this, event: &ScrollEvent, _, cx| {
                this.scroll_wheel(event, cx);
                cx.stop_propagation();
            }))
            .on_mouse_move(cx.listener(|this, event: &MouseMoveEvent, _, cx| {
                this.mouse_moved(event, cx);
            }));
        for button in [GpuiButton::Left, GpuiButton::Middle, GpuiButton::Right] {
            pane = pane
                .on_mouse_down(
                    button,
                    cx.listener(|this, event: &MouseDownEvent, window, cx| {
                        this.focus.focus(window, cx);
                        this.mouse_down(event, cx);
                    }),
                )
                .on_mouse_up(
                    button,
                    cx.listener(|this, event: &MouseUpEvent, _, cx| this.mouse_up(event, cx)),
                )
                .on_mouse_up_out(
                    button,
                    cx.listener(|this, event: &MouseUpEvent, _, cx| this.mouse_up(event, cx)),
                );
        }
        pane.child(
            canvas(
                move |bounds, window, cx| {
                    view.update(cx, |this, cx| this.prepare(bounds, window, cx))
                },
                move |bounds, painted, window, cx| {
                    paint_frame(bounds, painted, window, cx);
                    // While focused, the system's text input (dead keys, input methods) types
                    // into this terminal.
                    if focused {
                        let focus = paint_view.read(cx).focus.clone();
                        window.handle_input(
                            &focus,
                            ElementInputHandler::new(bounds, paint_view.clone()),
                            cx,
                        );
                    }
                },
            )
            .size_full(),
        )
        .when_some(self.choice.as_ref(), |pane, choice| {
            pane.child(
                div()
                    .absolute()
                    .size_full()
                    .flex()
                    .flex_col()
                    .items_center()
                    .justify_center()
                    .children(choice.options.iter().enumerate().map(|(i, option)| {
                        let (picked, id) = (i == choice.selected, option.id.clone());
                        div()
                            .id(format!("choice-{}", option.id))
                            .cursor_pointer()
                            .w(px(240.))
                            .px_3()
                            .py_1()
                            .text_sm()
                            .text_color(rgb(if picked { TITLE_COLOR } else { NOTE_COLOR }))
                            .when(picked, |row| row.bg(rgb(SELECTED_BG)))
                            .child(format!("Start {}", option.name))
                            .on_mouse_down(GpuiButton::Left, |_, _, cx| cx.stop_propagation())
                            .on_click(cx.listener(move |_, _, _, cx| {
                                cx.emit(TerminalEvent::Chose(id.clone()));
                            }))
                    })),
            )
        })
        .when_some(notice, |pane, notice| {
            pane.child(
                div()
                    .absolute()
                    .bottom_2()
                    .right_3()
                    .text_xs()
                    .text_color(rgb(notice_color))
                    .child(notice),
            )
        })
    }
}

/// Text from the system's input: dead keys, AltGr, input methods, and every plain key that only
/// types its text ([`TerminalView::leaves_to_text_input`]), with the characters its event carries.
/// Composition is drawn at the cursor; what is committed goes to the program as typed.
impl EntityInputHandler for TerminalView {
    fn text_for_range(
        &mut self,
        range: Range<usize>,
        adjusted: &mut Option<Range<usize>>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<String> {
        // The only text the input method can ask about is its own composition.
        let marked = self.marked.as_deref().unwrap_or_default();
        let units: Vec<u16> = marked.encode_utf16().collect();
        let end = range.end.min(units.len());
        let start = range.start.min(end);
        *adjusted = Some(start..end);
        Some(String::from_utf16_lossy(&units[start..end]))
    }

    fn selected_text_range(
        &mut self,
        _: bool,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<UTF16Selection> {
        let end = self
            .marked
            .as_deref()
            .map_or(0, |m| m.encode_utf16().count());
        Some(UTF16Selection {
            range: end..end,
            reversed: false,
        })
    }

    fn marked_text_range(&self, _: &mut Window, _: &mut Context<Self>) -> Option<Range<usize>> {
        self.marked.as_deref().map(|m| 0..m.encode_utf16().count())
    }

    fn unmark_text(&mut self, _: &mut Window, cx: &mut Context<Self>) {
        if self.marked.take().is_some() {
            cx.notify();
        }
    }

    fn replace_text_in_range(
        &mut self,
        _range: Option<Range<usize>>,
        text: &str,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.marked = None;
        if self.find.open {
            // The find field holds the keys, composed text included.
            self.find_type(text, cx);
        } else if self.can_type() {
            self.type_bytes(text.as_bytes().to_vec(), cx);
        }
    }

    fn replace_and_mark_text_in_range(
        &mut self,
        _range: Option<Range<usize>>,
        text: &str,
        _selected: Option<Range<usize>>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        // Composition is shown at the cursor and sent only once committed. While the find field
        // holds the keys, or this view cannot type, nothing is shown.
        let shown = (!text.is_empty() && !self.find.open && self.can_type() && !self.hidden)
            .then(|| text.to_owned());
        if self.marked != shown {
            self.marked = shown;
            cx.notify();
        }
    }

    fn bounds_for_range(
        &mut self,
        range: Range<usize>,
        element: Bounds<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        // The candidate window goes at the cursor, after the text being composed.
        let fit = self.fitted?;
        let (x, y) = self.cursor_cell?;
        let cell = size(fit.metrics.width, fit.metrics.height);
        let before: String = self
            .marked
            .as_deref()
            .map(|m| m.chars().take(range.end).collect())
            .unwrap_or_default();
        let offset = text_width(&before) as f32;
        (element.size.width > px(0.)).then(|| {
            Bounds::new(
                self.origin
                    + point(
                        cell.width * (f32::from(x) + offset),
                        cell.height * f32::from(y),
                    ),
                cell,
            )
        })
    }

    fn character_index_for_point(
        &mut self,
        _: Point<Pixels>,
        _: &mut Window,
        _: &mut Context<Self>,
    ) -> Option<usize> {
        None
    }
}
