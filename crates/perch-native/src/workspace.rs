//! The window: the [`Sidebar`] beside the main area, which holds the tab strip, the terminals of
//! the tabs and their splits and the terminal settings; the Navigator and the other floating
//! screens are mods'.
//!
//! What a tab, a split and a key mean is decided elsewhere (`tabs`, `keymap`,
//! `settings`); this draws it and runs the commands. A tab is a session shown as a
//! [`TerminalView`]. Only the tabs on screen are drawn: a terminal that is not drawn is not laid
//! out, so it never asks the core for a size, and it keeps the size it last had and keeps
//! following its shell, ready for when its tab is shown again.
//!
//! Each workspace has its own strip. Its sessions come from the core's list, as the web derives
//! them (`workspaceTabs`): every session of the workspace has a tab, in the core's order, and a
//! terminal is attached only when its tab is shown. Its other tabs (files, review, pages), their
//! places among the sessions and its splits are shared with every device through the core
//! (`workspace.tabs`, merged by `tabs::merge`); which tab is active stays this window's. The
//! window's state file keeps them all as a cache, so they come back after a relaunch and offline. The drawer's Files and Git follow the
//! focused terminal's folder once its shell leaves the workspace's (`terminal_scope_id`).
//! Splitting starts a new terminal session on this computer and shows it beside the focused one.
//! Closing a tab ends its session, as the web does (`closeGuard.ts`): the core is asked to delete
//! it over the terminal's own connection, and the tab goes only when the core says it is deleted.
//! An agent's tab asks first when Settings > Warn before closing an agent is on: the first close
//! arms, the second ends. A tab that only watches a session another view controls just closes:
//! the session keeps running. One this window is not attached to (a session left over after the
//! terminal daemon restarted, or whose shell exited) asks the core to delete it over the main
//! connection, as the web does, and goes when the core says it is deleted.
//!
//! `terminal.takeBack` and `terminal.takeBackAll` take the size back from a phone for the terminal on
//! screen or for every terminal this window is attached to whose size a phone holds; none is
//! attached for it.
//!
//! A tab for a blank session (listed, nothing ever launched in it) lists the launch choices of its
//! computer; the one picked attaches that session, after the row is checked to be still blank.
//!
//! A mod may draw a screen in place of its Rust view (`mods::screens`): when one exists for a
//! screen's id, the window places it there, hands it its props and runs what its result asks.
//! With no screen mods, every Rust view is drawn as before.

use crate::client::{Command, Core};
use crate::keymap::{Context as KeyContext, Hit, Keymap};
use crate::mods::screens::{self, OnResult, Screens, PANE_HEADER_HEIGHT};
use crate::mods::theme;
use crate::mods::WindowMods;
use crate::settings::Change;
use crate::shell::{self, Chrome, Tokens, GUTTER, TOGGLE_AFTER, TOGGLE_INSET, TOGGLE_INSET_MAC};
use crate::sidebar::{navigation, Alert, Heard, Provider, LOCAL};
use crate::tab_drag::{self, Drop, TabDrag};
use crate::tabs::{Dir, History, Node, Side, Tabs};
use crate::terminal::actions::{Action, Scroll};
use crate::terminal::attach::FromCore;
use crate::terminal::clipboard::{Clipboard, SystemClipboard};
use crate::terminal::links::{open_in_system, Target};
use crate::terminal::{Status, TerminalEvent, TerminalView};
use crate::ui::{hint, LaunchFailed, OpenSession, Sidebar, DIM_COLOR, SIDEBAR_BG, TITLE_COLOR};
use crate::zoom::Zoom;
use futures::channel::mpsc::UnboundedSender;
use gpui::{
    canvas, div, point, prelude::*, px, relative, rgb, size, Animation, AnimationExt, AnyElement,
    App, Bounds, Context, DispatchPhase, Entity, Focusable, KeyDownEvent, Keystroke, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, Pixels, Point, SharedString, Size, Subscription,
    Task, Window,
};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use std::time::{Duration, Instant};

mod browser_consent;
mod browser_everyday;
mod browser_notes;
mod browsing;
mod chat;
mod context_bridge;
mod links;
mod regions;
mod review;
mod run_ask;
mod suggestions;
mod visual_tabs;
pub use browser_notes::DesignInput;
pub use browsing::is_browser_tab;
pub use context_bridge::bridge_available;
pub use review::{review_tab, review_tab_id};

/// How long a follow-up key after the leader chord is awaited.
const LEADER_TIMEOUT: Duration = Duration::from_millis(1500);
/// Pixels one resize key grows or shrinks the focused pane by, as the web's.
const RESIZE_STEP: f32 = 60.;
/// The pause in typing after which the files screen is shown what was typed in a file's editor
/// (its caret, its text for a preview): the editor shows the keys at once and the store has them
/// at once, and redrawing the screen on every key would cost each key a frame.
const TYPING_SHOWN: Duration = Duration::from_millis(300);
/// How many tabs out of sight keep their terminal attached. A tab beyond them is parked: its
/// terminal lets go of the shell (which keeps running) and attaches again, with the core's
/// repaint, when the tab is shown.
const MAX_PARKED: usize = 12;
/// How long the core has to confirm that a session ended before the tab says it is still running.
const END_WAIT: Duration = Duration::from_secs(5);
/// How long to wait before attaching a dropped terminal to the core again: it doubles from the
/// first wait to the last, and stays there for as long as the core is away.
const REATTACH_FIRST: Duration = Duration::from_millis(250);
const REATTACH_LAST: Duration = Duration::from_secs(5);

/// Where an older build kept each workspace's last shown session, beside `native-mods/`: read once,
/// when the window's state has no strips yet, as their active tabs.
fn old_last_tabs(state_file: &std::path::Path) -> HashMap<String, String> {
    let file = state_file
        .parent()
        .unwrap_or(state_file)
        .with_file_name("native-last-tabs.json");
    std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// Why a bot's session is not closed.
const BOT_STAYS: &str =
    "A bot keeps its session: it cannot be closed. Stop in Settings > Bots ends its agent.";

/// Whether a tab is a plain terminal: its session was launched as one (or, for a blank session,
/// was started as one from the tab's choices). A session whose launch provider is not known is
/// never taken for one.
fn is_plain(open: &OpenSession) -> bool {
    open.provider_id.as_deref() == Some(perch_core::agent_fleet::TERMINAL_PROVIDER)
}

fn reattach_delay(attempt: u32) -> Duration {
    REATTACH_FIRST
        .saturating_mul(2u32.saturating_pow(attempt.min(8)))
        .min(REATTACH_LAST)
}

/// How long a started split waits for its new session.
const SPLIT_WAIT: Duration = Duration::from_secs(20);
pub const TAB_BAR_HEIGHT: f32 = 30.;
const OVERLAY_BORDER: u32 = 0x3a3a42;
const PANE_GAP: f32 = 6.;

/// Finds the core to attach a terminal to, each time one is opened: the core may have
/// restarted, and a restart changes its address and credential.
type Locate = Box<dyn Fn() -> anyhow::Result<Core>>;

/// An open tab: the session, and its terminal while there is a core to attach to.
struct Pane {
    open: OpenSession,
    view: Option<Entity<TerminalView>>,
    /// Gates the size a hidden pane is given.
    settle: Settle,
    /// Attaches the terminal again after its connection dropped, and how many tries in a row.
    retry: Option<Task<()>>,
    attempts: u32,
    /// The tab was asked to close and the core has not yet said the session ended; the task
    /// gives up waiting.
    closing: Option<Task<()>>,
    /// When the tab was last on screen, to park the one longest out of sight.
    seen: u64,
    /// The terminal was let go of to stay within [`MAX_PARKED`]; showing the tab attaches it.
    parked: bool,
}

/// Waits for a size to hold still before a hidden pane is given it: a window being dragged or a
/// font being changed passes through many sizes, and each would be sent to a shell that nobody is
/// looking at. The value must repeat on two draws in a row.
struct Settle<T = (Size<Pixels>, (String, u32, u32))> {
    last: Option<T>,
    applied: Option<T>,
}

impl<T> Default for Settle<T> {
    fn default() -> Self {
        Self {
            last: None,
            applied: None,
        }
    }
}

impl<T: Clone + PartialEq> Settle<T> {
    /// The value to apply now, if it has held for two draws and was not applied already.
    fn tick(&mut self, now: T) -> Option<T> {
        let held = self.last.as_ref() == Some(&now);
        self.last = Some(now.clone());
        (held && self.applied.as_ref() != Some(&now)).then(|| {
            self.applied = Some(now.clone());
            now
        })
    }

    /// Forget what was applied: the pane was on screen and sized itself.
    fn reset(&mut self) {
        self.applied = None;
    }
}

/// The session id the terminal host's health notification carries (the web's `daemon:health`).
const DAEMON_HEALTH: &str = "daemon:health";

/// The most notifications kept for a screen to show; the oldest go first.
const MAX_NOTIFICATIONS: usize = 20;

/// A session finished or needs the person, a usage alert, or a mod's `notify`: what the
/// notifications screen lists until it is dismissed or opened (`useNotifications`).
#[derive(Clone, Debug, PartialEq)]
pub struct Notification {
    pub id: String,
    pub heard: Heard,
    /// What a mod's `notify` adds, as the web's toast: none for the window's own.
    pub notice: Option<Notice>,
}

/// A mod's notification beyond its title and body (`perch.notify`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Notice {
    /// `info`, `warning` or `error`: the ring's colour.
    pub level: Option<String>,
    /// A short mark drawn in place of the ring.
    pub icon: Option<String>,
    /// The command opening it runs, with its arguments.
    pub action: Option<(String, Option<Value>)>,
    /// How long it stays, in milliseconds.
    pub timeout: Option<u64>,
}

/// A peek of the hidden sidebar (⌘B): the pointer rests [`PEEK_REST`] within [`PEEK_EDGE`] of the
/// window's start edge, and the sidebar slides over the content until the pointer leaves it, Escape
/// or a choice in it. The rest is timed by the window, never by a script: moving along the edge
/// draws nothing.
enum SidebarPeek {
    Off,
    /// The pointer is at the edge; the task opens it once the pointer has rested there.
    Waiting(#[allow(dead_code)] Task<()>),
    Open,
    /// Sliding out; the task ends it.
    Leaving(#[allow(dead_code)] Task<()>),
}

const PEEK_EDGE: f32 = 6.;
const PEEK_REST: Duration = Duration::from_millis(80);
const PEEK_IN: Duration = Duration::from_millis(180);
const PEEK_OUT: Duration = Duration::from_millis(130);

pub struct Workspace {
    sidebar: Entity<Sidebar>,
    locate: Option<Locate>,
    /// The strip of the workspace on screen (`tabs_of`): the tabs, splits and active tab of that
    /// workspace only, as the web's strip lists a workspace's own sessions and files.
    tabs: Tabs,
    /// The workspace `tabs` and `history` belong to; empty before any is shown.
    tabs_of: String,
    /// The strips and histories of the other workspaces, each as it was left.
    parked: HashMap<String, (Tabs, History)>,
    panes: HashMap<String, Pane>,
    /// A split that was asked for and waits for its new terminal to be opened.
    pending_split: Option<(Side, Instant)>,
    /// A `perch://` link whose session the core has not listed yet, waiting for it (`links.rs`).
    link_wait: Option<Task<()>>,
    /// Sessions whose tab the person closed here without ending them: not opened again with their
    /// lead until they are picked.
    put_away: HashSet<String>,
    /// Sessions the core said ended whose tab went: not opened again while the core's list still
    /// holds them (it drops them a moment later, or keeps one whose shell exited).
    ended: HashSet<String>,
    /// The sessions of the bots the sidebar says run, and whether their tab has attached or tried to since
    /// ([`Self::attach_started_bots`]).
    running_bots: HashMap<String, bool>,
    /// Per workspace, the core's shared tabs as last merged into its strip (`tabs::merge`).
    shared_base: HashMap<String, perch_core::shared_tabs::SharedTabs>,
    /// Per workspace, the last shared tabs written, so a repeat waits for the core's answer.
    shared_sent: HashMap<String, String>,
    /// `Store::tabs_heard` when `shared_sent` was last emptied.
    shared_heard: u64,
    /// Counts the shared-tab writes, for their request ids.
    shared_writes: u64,
    /// The zoom every terminal in the window is at.
    zoom: Zoom,
    /// Counts the changes of what is on screen, for [`Pane::seen`].
    tick: u64,
    /// The window's height as last drawn, which keeps an overlay inside it.
    viewport_height: f32,
    /// The session whose terminal is over the window for a moment (`terminal.peek`), with no tab
    /// of its own unless it is kept.
    peek: Option<String>,
    /// The hidden sidebar shown over the content while the pointer rests at the window's start edge.
    sidebar_peek: SidebarPeek,
    /// The peeked tab's terminal was attached before the peek (a warm tab out of sight), so
    /// putting the peek away keeps it.
    peek_was_warm: bool,
    /// The leader chord was pressed; dropped when its time is up.
    leader: Option<Task<()>>,
    /// Resize mode is armed (the leader's `r`); each of its keys arms it afresh, and it is
    /// dropped when its time is up.
    resizing: Option<Task<()>>,
    /// Back and Forward over the tabs shown.
    history: History,
    /// What the last command could not do, or did instead.
    notice: Option<String>,
    /// The tab whose close the close guard confirmed: the next close of it ends it, stopping its
    /// sub-sessions too if the guard said so.
    armed_close: Option<(String, bool)>,
    /// The Run questions waiting for the person, the one shown first (`run_ask`).
    run_asks: run_ask::RunAsks,
    /// Agents' consent cards, grants and pages (`browser_consent.rs`).
    consent: browser_consent::Consent,
    /// The room a lone pane has in the main area, as of the last draw: what a hidden pane is
    /// sized for.
    room: Rc<Cell<Option<Size<Pixels>>>>,
    /// Where the terminals copy to and paste from: the system's, unless a test says otherwise.
    clipboard: Rc<dyn Clipboard>,
    /// What runs when a link is clicked: the system's handler, unless a test says otherwise.
    opener: Rc<dyn Fn(&Target)>,
    /// The screens mods draw in place of Rust views.
    screens: Screens,
    /// What has the keyboard while a modal screen is up, unless the mod gives it to a field of its
    /// own: its layer, so keys pass the window on their way to the mod.
    screen_focus: gpui::FocusHandle,
    /// The window's own keyboard focus, held while nothing in it has the keyboard (nothing open),
    /// so its keys still reach the window, as a page's reach the document.
    root_focus: gpui::FocusHandle,
    /// The terminal the window last gave the keyboard to. When it is no longer on screen (its tab
    /// closed, the last one too) and still has the keyboard, the window takes it back.
    given_keyboard: Option<gpui::WeakFocusHandle>,
    notifications: Vec<Notification>,
    next_notification: u64,
    /// Cmd+T asks the tab strip mod for a new tab this many times (`perch.requests()`).
    new_tab_asks: u64,
    /// The modifiers held now: while they are a jump key's, its targets show that key
    /// ([`Self::shortcut_hints`]).
    held: gpui::Modifiers,
    /// The place the start page's picker chose, for the workspace it was chosen in.
    start_place: Option<(String, String)>,
    /// New quickchat was asked for before the core made the Quickchat project: the start page is
    /// Quickchat's, starting in the home folder (which makes the project), until anything else is
    /// shown.
    quickchat_start: bool,
    /// `project.home` showed this project's home (`project-home`, with `{projectId, name}`) where the start page
    /// would be, until anything else is shown.
    project_home: Option<Value>,
    /// The last Add project request (`useAddProject`): `{status, error?, hostId?}`.
    add_project: Value,
    /// How many times the sidebar was asked to open its Add project form, and when last.
    add_project_asks: (u64, Option<Instant>),
    /// The last request for a project's worktree menu (the web's `worktreeMenuRequest`):
    /// `{projectKey, nonce, remove?, create?}`, null once the menu took it.
    worktree_request: Value,
    /// How many worktree menu requests were made, each one's `nonce`.
    worktree_requests: u64,
    /// The in-flow mod whose own field has the keyboard (the sidebar's Add project form): the
    /// window leaves the keyboard there and types into it rather than running plain keys.
    keyboard_held: Option<(String, u64)>,
    /// What had the window's focus when the hold was last looked at (`None`: nothing, or no hold).
    held_focus: Option<gpui::WeakFocusHandle>,
    /// The in-flow screen that held the keyboard when the modal screens now open came up (`regions.rs`): it takes the
    /// keyboard back, at the control it left, once the last of them closes.
    holder_before_modal: Option<(String, u64)>,
    /// A press on a tab of the strip, which may become a drag (`tab.beginDrag`).
    drag: Option<TabDrag>,
    /// A press a mod follows (`pointer.follow`) while it lasts, and the pointer last forwarded
    /// for it (`pointerFollow()`), which stays after the press ends.
    follow: Option<Follow>,
    pointer: Value,
    /// Where the strip and each pane on screen were last drawn, for where a drag would drop.
    drop_boxes: Rc<RefCell<DropBoxes>>,
    /// Tells the core whether this window is the one being looked at.
    activation: Option<Subscription>,
    /// The window's frame: the drawer's tab and the two column widths.
    chrome: Chrome,
    /// A column's resize handle is held.
    column_drag: Option<ColumnDrag>,
    /// The window's width as last drawn.
    viewport_width: f32,
    /// Browser pages: browser tabs and the drawer's (`browsing`).
    browsing: browsing::Browsing,
    /// The workspace files this window has open: listings, documents and their drafts.
    files: crate::files::Files,
    /// The workspace the drawer's Files or Git tab was opened on, for when no tab on screen names one.
    explorer_workspace: Option<String>,
    /// The changed file `perch open --diff <path>` asked each workspace's review to show, and the request's
    /// number, while that review tab is on screen.
    review_focus: HashMap<String, (String, u64)>,
    review_seq: u64,
    /// Context Bridge: the terminal's Ask agent menu, the capture being asked about and its send.
    bridge: context_bridge::Bridge,
    /// Design mode's notes (`browser_notes.rs`).
    notes: browser_notes::Notes,
    suggestions: suggestions::Suggestions,
    _subscriptions: Vec<Subscription>,
}

/// Which column a resize handle moves.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Column {
    Sidebar,
    Drawer,
}

/// A resize handle held: where the pointer was and how wide the column was.
/// How far a followed press moves before it is forwarded: the web's `DRAG_START_PX`
/// (`slideDrag.ts`), under which its drag ignores the pointer.
const FOLLOW_SLOP: f32 = 5.;

/// A press a mod follows (`pointer.follow`).
struct Follow {
    token: String,
    /// Where it was pressed, and where the pointer is now.
    from: Point<Pixels>,
    at: Point<Pixels>,
    /// Whether it has moved past [`FOLLOW_SLOP`], after which every move is forwarded.
    moved: bool,
}

struct ColumnDrag {
    column: Column,
    from: f32,
    start: f32,
}

/// The strip's box and each shown pane's, as last drawn.
#[derive(Default)]
struct DropBoxes {
    strip: Option<Bounds<Pixels>>,
    panes: HashMap<String, Bounds<Pixels>>,
}

impl Workspace {
    pub fn new(
        model: crate::sidebar::Model,
        commands: Option<UnboundedSender<Command>>,
        cx: &mut Context<Self>,
    ) -> Self {
        let sidebar = cx.new(|_| Sidebar::new(model, commands));
        let opened = cx.subscribe(&sidebar, |this, _, event: &OpenSession, cx| {
            this.on_open(event, cx);
        });
        let failed = cx.subscribe(&sidebar, |this, _, _: &LaunchFailed, cx| {
            this.pending_split = None;
            cx.notify();
        });
        // The sidebar's own changes (hiding it, a count, a session's state) redraw the window.
        let observed = cx.observe(&sidebar, |this, sidebar, cx| {
            this.close_deleted(cx);
            // A strip change that moves the keyboard (the core listed the active session under
            // another workspace) shows the next tab as a click would: its terminal attaches.
            let was = this.tabs.active().map(str::to_string);
            this.sync_strips(cx);
            if was.is_some() && this.tabs.active() != was.as_deref() {
                this.after_change(cx);
            }
            this.keep_agent_pages(cx);
            this.attach_started_bots(cx);
            let connected = sidebar.read(cx).model().connected;
            this.files_connected(connected, cx);
            this.refresh_bridge(cx);
            this.refresh_navigator(cx);
            let scp = this.scp_hosts(cx);
            for view in this.panes.values().filter_map(|pane| pane.view.as_ref()) {
                view.update(cx, |view, _| {
                    view.set_scp_host(scp.contains(view.host_id()))
                });
            }
            cx.notify()
        });
        // A window opened on a live connection: the store starts connected.
        let files_live = sidebar.read(cx).model().connected;
        Self {
            sidebar,
            locate: None,
            tabs: Tabs::default(),
            tabs_of: String::new(),
            parked: HashMap::new(),
            panes: HashMap::new(),
            pending_split: None,
            link_wait: None,
            put_away: HashSet::new(),
            ended: HashSet::new(),
            running_bots: HashMap::new(),
            shared_base: HashMap::new(),
            shared_sent: HashMap::new(),
            shared_heard: 0,
            shared_writes: 0,
            zoom: Zoom::default(),
            tick: 0,
            viewport_height: 0.0,
            peek: None,
            sidebar_peek: SidebarPeek::Off,
            peek_was_warm: false,
            leader: None,
            resizing: None,
            history: History::default(),
            notice: None,
            armed_close: None,
            run_asks: Default::default(),
            consent: Default::default(),
            room: Rc::new(Cell::new(None)),
            clipboard: Rc::new(SystemClipboard),
            opener: Rc::new(open_in_system),
            screens: Screens::default(),
            screen_focus: cx.focus_handle(),
            root_focus: cx.focus_handle(),
            given_keyboard: None,
            notifications: Vec::new(),
            next_notification: 0,
            new_tab_asks: 0,
            held: gpui::Modifiers::default(),
            start_place: None,
            quickchat_start: false,
            project_home: None,
            add_project: json!({ "status": "idle" }),
            add_project_asks: (0, None),
            worktree_request: Value::Null,
            worktree_requests: 0,
            keyboard_held: None,
            held_focus: None,
            holder_before_modal: None,
            drag: None,
            follow: None,
            pointer: Value::Null,
            drop_boxes: Rc::default(),
            activation: None,
            chrome: Chrome::default(),
            column_drag: None,
            viewport_width: 0.0,
            browsing: Default::default(),
            files: crate::files::Files::new(files_live),
            explorer_workspace: None,
            review_focus: HashMap::new(),
            review_seq: 0,
            bridge: Default::default(),
            notes: Default::default(),
            suggestions: Default::default(),
            _subscriptions: vec![opened, failed, observed],
        }
    }

    /// The core `locate` finds now, if it can.
    pub fn core(&self) -> Option<Core> {
        self.locate.as_ref()?().ok()
    }

    /// Attach the terminals of opened sessions to the core `locate` finds. Without it the main
    /// area never touches the network.
    pub fn with_core(mut self, locate: impl Fn() -> anyhow::Result<Core> + 'static) -> Self {
        self.locate = Some(Box::new(locate));
        self
    }

    /// Keeps the drawer's tab, the column widths and every workspace's strip in `file`, on this
    /// device. A file from before strips were kept gives its regular file tabs and each
    /// workspace's last shown session instead.
    pub fn with_window_state(mut self, file: std::path::PathBuf) -> Self {
        self.chrome = Chrome::kept_in(file.clone());
        self.files.store.set_recent(self.chrome.recent_files());
        let kept = self.chrome.tabs().clone();
        if let Some(strips) = kept["strips"].as_object() {
            for (workspace, tabs) in strips {
                let Ok(tabs) = serde_json::from_value::<Tabs>(tabs.clone()) else {
                    continue;
                };
                if !workspace.is_empty() {
                    self.parked
                        .insert(workspace.clone(), (tabs.restored(), History::default()));
                }
            }
            self.put_away = kept["putAway"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|id| id.as_str().map(str::to_string))
                .collect();
            self.browsing.kept_visual_titles = kept["visualTitles"]
                .as_object()
                .into_iter()
                .flatten()
                .filter_map(|(id, title)| Some((id.clone(), title.as_str()?.to_string())))
                .collect();
            return self;
        }
        for id in self.chrome.files().to_vec() {
            let workspace = id.split_once('\n').map_or("", |(w, _)| w).to_string();
            self.parked.entry(workspace).or_default().0.append(&id);
        }
        for (workspace, id) in old_last_tabs(&file) {
            let tabs = &mut self.parked.entry(workspace).or_default().0;
            tabs.append(&id);
            tabs.show(&id);
        }
        self
    }

    /// Show workspace `key`'s strip and history: the one on screen is put aside as it is (its
    /// active tab too) and the workspace's own comes back, with every session the core lists for
    /// it.
    fn enter_workspace(&mut self, key: &str, cx: &mut Context<Self>) {
        if self.tabs_of == key {
            return;
        }
        let left = (
            std::mem::take(&mut self.tabs),
            std::mem::take(&mut self.history),
        );
        let away = std::mem::replace(&mut self.tabs_of, key.to_string());
        if left.0 != Tabs::default() {
            self.parked.insert(away, left);
        }
        (self.tabs, self.history) = self.parked.remove(key).unwrap_or_default();
        self.sync_strips(cx);
    }

    /// The workspace tab `id` belongs to: the strip it is in, or the strip holding another tab of
    /// its scope; else a file, review or browser tab names its workspace, or a Files scope filed
    /// under one (a terminal's folder), in its id. A terminal's folder whose terminal has ended
    /// and has no tab left stays on the strip on screen: a scope is never a strip of its own. A
    /// session is in the one the core records (an older record, the one at its folder). Empty when
    /// the session is unknown.
    fn tab_workspace(&self, id: &str, cx: &App) -> String {
        let store = &self.sidebar.read(cx).model().store;
        if let Some((scope, _)) = id.split_once('\n') {
            let prefix = format!("{scope}\n");
            let holds = |tabs: &Tabs, exact: bool| {
                tabs.contains(id) || !exact && tabs.strip().iter().any(|t| t.starts_with(&prefix))
            };
            for exact in [true, false] {
                if holds(&self.tabs, exact) && !self.tabs_of.is_empty() {
                    return self.tabs_of.clone();
                }
                if let Some((home, _)) = self.parked.iter().find(|(_, (t, _))| holds(t, exact)) {
                    return home.clone();
                }
            }
            return navigation::scope_workspace(store, scope).unwrap_or_else(|| {
                if scope.starts_with("term:") {
                    self.tabs_of.clone()
                } else {
                    scope.to_string()
                }
            });
        }
        store
            .sessions
            .iter()
            .find(|s| s.id == id)
            .map(|s| navigation::workspace_key(store, s))
            .unwrap_or_default()
    }

    /// Put the strip of tab `id`'s workspace on screen before the tab is opened or shown.
    fn enter_for(&mut self, id: &str, cx: &mut Context<Self>) {
        let workspace = self.tab_workspace(id, cx);
        if !workspace.is_empty() {
            self.enter_workspace(&workspace, cx);
        }
    }

    /// Every workspace's strip, the one on screen first.
    fn every_tabs(&self) -> impl Iterator<Item = &Tabs> {
        std::iter::once(&self.tabs).chain(self.parked.values().map(|(tabs, _)| tabs))
    }

    /// Take tab `id` out of every workspace's strip: a session the core deleted goes from
    /// wherever it was open.
    fn close_everywhere(&mut self, id: &str, cx: &App) {
        self.ended.insert(id.to_string());
        self.close_tab(id, cx);
        for (tabs, _) in self.parked.values_mut() {
            tabs.close(id);
        }
    }

    /// Close tab `id` of the strip on screen: the keyboard goes to the tab used before it, and only
    /// to one the strip draws (see [`Tabs::close_to`]).
    pub(super) fn close_tab(&mut self, id: &str, cx: &App) {
        let drawn = self.drawn_strip(cx);
        self.tabs.close_to(id, |tab| drawn.iter().any(|d| d == tab));
    }

    /// Copy and paste through `clipboard` instead of the system's.
    pub fn with_clipboard(mut self, clipboard: Rc<dyn Clipboard>) -> Self {
        self.clipboard = clipboard;
        self
    }

    /// Open clicked links with `opener` instead of the system's handler.
    pub fn with_opener(mut self, opener: Rc<dyn Fn(&Target)>) -> Self {
        self.opener = opener;
        self
    }

    /// The drawer's tab, or `None` while it is closed.
    pub fn drawer(&self) -> Option<crate::shell::Tools> {
        self.chrome.tools()
    }

    pub fn sidebar(&self) -> &Entity<Sidebar> {
        &self.sidebar
    }

    pub fn tabs(&self) -> &Tabs {
        &self.tabs
    }

    /// The strip's tabs as drawn, the web's rule (`workspaceTabs`): a file of a terminal's folder
    /// (its tab keyed by that terminal's `term:` scope) is left out while another session of the
    /// workspace is on screen and its terminal is still open. A session id this window cannot
    /// resolve (the core does not list it, as a stopped sub-session, and no terminal of it is
    /// open here) keeps its place in the strip, as it may resolve later, but draws nothing.
    pub fn drawn_strip(&self, cx: &App) -> Vec<String> {
        let store = &self.sidebar.read(cx).model().store;
        let active = self.tabs.active().filter(|id| Tabs::is_session(id));
        let unknown = |id: &str| {
            Tabs::is_session(id)
                && !self.panes.contains_key(id)
                && !store.sessions.iter().any(|s| s.id == id)
        };
        let hidden = |id: &str| {
            if unknown(id) {
                return true;
            }
            let Some(terminal) = id
                .strip_prefix("term:")
                .and_then(|rest| rest.split(':').next())
            else {
                return false;
            };
            active.is_some_and(|a| a != terminal) && store.sessions.iter().any(|s| s.id == terminal)
        };
        self.tabs
            .strip()
            .iter()
            .filter(|id| !hidden(id))
            .cloned()
            .collect()
    }

    /// What each jump key would land on while its modifiers are held, as the web's
    /// `nestShortcutHints`: the Nth workspace stop gets `nests.jumpN`'s key, the Nth tab of the
    /// strip as drawn `tabs.jumpN`'s, and the last tab of a longer strip `tabs.last`'s. Empty while
    /// nothing that jumps is held.
    pub fn shortcut_hints(&self, cx: &App) -> crate::mods::perch::Hints {
        let mut hints = crate::mods::perch::Hints::default();
        if self.held == gpui::Modifiers::default() {
            return hints;
        }
        let keymap = self.keymap(cx);
        let sidebar = self.sidebar.read(cx);
        let store = &sidebar.model().store;
        for (at, stop) in sidebar.workspace_stops().into_iter().take(9).enumerate() {
            let Some(key) = keymap.held_label(&format!("nests.jump{}", at + 1), self.held) else {
                continue;
            };
            // A project shown as one place is hinted on its checkout, as the sidebar draws it.
            let id = if store.workspaces.iter().any(|w| w.id == stop) {
                Some(stop)
            } else {
                navigation::landing_workspace(store, &stop, None).map(|(id, _)| id)
            };
            if let Some(id) = id {
                hints.workspaces.insert(id, key);
            }
        }
        let strip = self.drawn_strip(cx);
        for (at, tab) in strip.iter().take(8).enumerate() {
            if let Some(key) = keymap.held_label(&format!("tabs.jump{}", at + 1), self.held) {
                hints.tabs.insert(tab.clone(), key);
            }
        }
        if let (true, Some(last)) = (strip.len() > 8, strip.last()) {
            if let Some(key) = keymap.held_label("tabs.last", self.held) {
                hints.tabs.insert(last.clone(), key);
            }
        }
        hints
    }

    /// The terminal of the tab with the keyboard, if one was attached.
    pub fn terminal(&self) -> Option<&Entity<TerminalView>> {
        self.panes.get(self.tabs.active()?)?.view.as_ref()
    }

    /// The terminal of any open tab, on screen or not: it stays attached while its tab is kept.
    pub fn view(&self, id: &str) -> Option<&Entity<TerminalView>> {
        self.panes.get(id)?.view.as_ref()
    }

    /// The terminals on screen, in layout order, with their sessions.
    pub fn terminals(&self) -> Vec<(String, Entity<TerminalView>)> {
        self.tabs
            .shown()
            .into_iter()
            .filter_map(|id| {
                let view = self.panes.get(&id)?.view.clone()?;
                Some((id, view))
            })
            .collect()
    }

    /// What is known of each open tab's terminal (`perch.terminals()`' `state`): `running` while
    /// it is attached, `exited` once the core said its shell ended. A tab missing here is unknown:
    /// attaching, reattaching, parked or never attached.
    pub fn terminal_states(&self, cx: &App) -> HashMap<String, &'static str> {
        self.panes
            .iter()
            .filter_map(|(id, pane)| {
                let state = match pane.view.as_ref()?.read(cx).status() {
                    Status::Live => "running",
                    Status::Exited(_) => "exited",
                    _ => return None,
                };
                Some((id.clone(), state))
            })
            .collect()
    }

    /// The session of the tab with the keyboard.
    pub fn open(&self) -> Option<&OpenSession> {
        Some(&self.panes.get(self.tabs.active()?)?.open)
    }

    /// The session peeked at, when there is one.
    pub fn peeked(&self) -> Option<&str> {
        self.peek.as_deref()
    }

    pub fn leader_armed(&self) -> bool {
        self.leader.is_some()
    }

    pub fn resize_armed(&self) -> bool {
        self.resizing.is_some()
    }

    /// What the last command could not do, or did instead.
    pub fn notice(&self) -> Option<&str> {
        self.notice.as_deref()
    }

    /// The terminals' zoom factor (1 is 100%).
    pub fn zoom_factor(&self) -> f32 {
        self.zoom.factor()
    }

    /// How many times the tab strip was asked for a new tab.
    pub fn new_tab_asks(&self) -> u64 {
        self.new_tab_asks
    }

    /// How many times the sidebar was asked for its Add project form, and when last.
    pub fn add_project_asks(&self) -> (u64, Option<Instant>) {
        self.add_project_asks
    }

    /// The last Add project request, as `useAddProject` reads it.
    pub fn add_project_state(&self) -> &Value {
        &self.add_project
    }

    /// Asks the sidebar to open its Add project form (the web's `ADD_PROJECT_EVENT`), showing a
    /// hidden sidebar first. With no sidebar mod there is no form to open.
    fn ask_add_project(&mut self, cx: &mut Context<Self>) -> Result<(), String> {
        if !self.screens.has("sidebar", cx) {
            return Err("No mod draws the sidebar, whose form adds a project.".into());
        }
        if !self.sidebar.read(cx).visible() {
            self.sidebar
                .update(cx, |sidebar, cx| sidebar.run_action("global.sidebar", cx));
        }
        self.add_project_asks = (self.add_project_asks.0 + 1, Some(Instant::now()));
        cx.notify();
        Ok(())
    }

    /// The last request for a project's worktree menu, null once taken.
    pub fn worktree_request(&self) -> &Value {
        &self.worktree_request
    }

    /// The worktree menu took its request.
    pub fn take_worktree_request(&mut self, cx: &mut Context<Self>) {
        if !self.worktree_request.is_null() {
            self.worktree_request = Value::Null;
            cx.notify();
        }
    }

    /// Asks the worktree menu of `project_key` (`host:repoPath`) to open (on its create form with
    /// `create`), or to ask before removing `remove`, showing a hidden sidebar first.
    fn request_worktree_menu(
        &mut self,
        project_key: String,
        remove: Option<Value>,
        create: bool,
        cx: &mut Context<Self>,
    ) {
        if !self.sidebar.read(cx).visible() {
            self.sidebar
                .update(cx, |sidebar, cx| sidebar.run_action("global.sidebar", cx));
        }
        self.worktree_requests += 1;
        let mut request = json!({ "projectKey": project_key, "nonce": self.worktree_requests });
        if let Some(remove) = remove {
            request["remove"] = remove;
        }
        if create {
            request["create"] = json!(true);
        }
        self.worktree_request = request;
        cx.notify();
    }

    /// The git checkout on screen as its worktree menu is keyed (`host:repoPath`): the shown
    /// workspace's project, else the shown session's folder (the web's `activeRepoKey`).
    fn active_repo_key(&self, cx: &App) -> Option<String> {
        let model = self.sidebar.read(cx).model();
        let store = &model.store;
        let session = self
            .tabs
            .active()
            .and_then(|id| store.sessions.iter().find(|s| s.id == id));
        let workspace = screens::mods(cx)
            .and_then(|(_, perch)| perch.shown_place().1)
            .or_else(|| session.and_then(|s| s.workspace_id.clone()))
            .and_then(|id| store.workspaces.iter().find(|w| w.id == id));
        let owner = workspace.and_then(|w| store.projects.iter().find(|p| p.id == w.project_id));
        if let Some(project) = owner {
            if let Some(repo) = project.repo_path.as_deref().filter(|r| !r.is_empty()) {
                return Some(format!("{}:{repo}", project.host_id));
            }
        }
        session
            .filter(|s| !s.cwd.is_empty())
            .map(|s| format!("{}:{}", s.host_id, s.cwd))
    }

    /// Puts a screen's question `frame` ([`crate::client::ask_frame`]) to the core: a folder
    /// listing, Instructions, Project memory. The receiver is dropped unanswered when no core is
    /// followed.
    pub fn ask(
        &self,
        frame: Value,
        cx: &App,
    ) -> futures::channel::oneshot::Receiver<Result<Value, String>> {
        let (reply, answer) = futures::channel::oneshot::channel();
        self.sidebar.read(cx).send(Command::Ask { frame, reply });
        answer
    }

    /// Sends the core a change a screen made (`client::send_frame`'s kinds): a setting or a
    /// computer. The sidebar follows the core's broadcast, not this request.
    pub fn send_to_core(&self, frame: Value, cx: &App) {
        self.sidebar.read(cx).send(Command::Send(frame));
    }

    /// The window's file store.
    pub fn files(&self) -> &crate::files::store::FileStore {
        &self.files.store
    }

    /// Runs `change` on the file store, then sends what it asked of the core and redraws.
    pub fn with_files<R>(
        &mut self,
        change: impl FnOnce(&mut crate::files::store::FileStore, Instant) -> R,
        cx: &mut Context<Self>,
    ) -> R {
        let result = change(&mut self.files.store, Instant::now());
        self.pump_files(cx);
        result
    }

    /// Opens `path` of workspace `workspace_id` in a file tab: as the workspace's preview tab
    /// (replacing its previous preview in place) when `preview`, else as a regular tab.
    pub fn open_file(
        &mut self,
        workspace_id: &str,
        path: &str,
        preview: bool,
        cx: &mut Context<Self>,
    ) {
        let id = format!("{workspace_id}\n{path}");
        self.files.store.record_recent(workspace_id, path);
        self.chrome.set_recent_files(self.files.store.recent());
        let home = self.tab_workspace(&id, cx);
        self.enter_workspace(&home, cx);
        if preview {
            self.tabs.open_preview(&id, |other| {
                file_tab(other).is_some_and(|(w, _)| w == workspace_id)
            });
        } else {
            self.tabs.open(&id);
            self.tabs.pin(&id);
        }
        self.after_change(cx);
    }

    /// Opens the drawer's Files tab on workspace `workspace_id` (while no tab on screen names
    /// one).
    pub fn show_files(&mut self, workspace_id: &str, cx: &mut Context<Self>) {
        self.explorer_workspace = Some(workspace_id.to_string());
        self.chrome.set_tools(Some(shell::Tools::Files));
        cx.notify();
    }

    /// The files screens the window places: the explorer in the drawer's Files tab, a file's
    /// editor in each file tab on screen.
    fn files_wanted(&self, want: &mut impl FnMut(&'static str, String, Value), cx: &App) {
        if self.chrome.tools() == Some(shell::Tools::Files) {
            let shown = self.drawer_scope(cx);
            if let Some(workspace_id) = shown.or_else(|| self.explorer_workspace.clone()) {
                want(
                    "files",
                    "files#drawer".into(),
                    json!({ "workspaceId": workspace_id, "layout": "explorer" }),
                );
            }
        }
        for id in self.tabs.shown() {
            if let Some((workspace_id, path)) = file_tab(&id) {
                want(
                    "files",
                    format!("files#{id}"),
                    json!({ "workspaceId": workspace_id, "initialPath": path, "layout": "editor" }),
                );
            }
        }
    }

    /// An edited preview becomes a regular tab, as the web's.
    fn keep_edited_previews(&mut self) -> bool {
        let edited: Vec<String> = self
            .tabs
            .previews()
            .iter()
            .filter(|id| {
                file_tab(id).is_some_and(|(w, p)| {
                    self.files.store.document(w, p).is_some_and(|d| d.dirty())
                })
            })
            .cloned()
            .collect();
        for id in &edited {
            self.tabs.pin(id);
        }
        !edited.is_empty()
    }

    /// The drawer's body with no project in focus: Files, Git and Browser belong to a project.
    fn empty_tools_body(&self, tokens: Tokens) -> AnyElement {
        div()
            .flex_1()
            .min_h_0()
            .flex()
            .items_center()
            .justify_center()
            .px_6()
            .text_size(px(12.))
            .text_color(tokens.subtext)
            .text_center()
            .child("Open a project to see its files, changes and browser.")
            .into_any_element()
    }

    /// One of the core's `fs.*` messages.
    pub fn on_files_message(
        &mut self,
        message: &perch_core::protocol::ServerMessage,
        cx: &mut Context<Self>,
    ) {
        self.with_files(|store, now| store.handle(message, now), cx);
    }

    fn files_connected(&mut self, connected: bool, cx: &mut Context<Self>) {
        if self.files.store.is_connected() != connected {
            self.with_files(|store, _| store.set_connected(connected), cx);
        }
    }

    /// Sends the store's frames, wakes for its next draft deadline, and redraws when a
    /// workspace's files moved.
    /// An entry was created, moved, copied or deleted (or the core refused): a refusal is the
    /// window's notice; a new file opens in a tab; the tabs of a deleted entry close and those of a
    /// moved one follow it, as the web's file operations do.
    fn follow_mutation(&mut self, done: crate::files::store::Mutation, cx: &mut Context<Self>) {
        use perch_core::protocol::FsMutateOp as Op;
        if let Some(error) = done.error {
            self.notice = Some(error);
            cx.notify();
            return;
        }
        let w = done.workspace_id.as_str();
        if done.op == Op::CreateFile {
            self.open_file(w, &done.path, false, cx);
            return;
        }
        if !matches!(done.op, Op::Rename | Op::Delete) {
            return;
        }
        let within = |path: &str| {
            path == done.path
                || path
                    .strip_prefix(done.path.as_str())
                    .is_some_and(|r| r.starts_with('/'))
        };
        let affected: Vec<(String, String)> = self
            .tabs
            .strip()
            .iter()
            .filter_map(|id| {
                file_tab(id)
                    .map(|(tw, path)| (id.clone(), tw == w && within(path), path.to_string()))
            })
            .filter(|(_, hit, _)| *hit)
            .map(|(id, _, path)| (id, path))
            .collect();
        let active = self.tabs.active().map(str::to_string);
        for (id, _) in &affected {
            self.close_tab(id, cx);
        }
        // A renamed file that was on screen stays on screen under its new name.
        if let (Op::Rename, Some(to)) = (done.op, done.to.as_deref()) {
            if let Some((_, path)) = affected.iter().find(|(id, _)| Some(id) == active.as_ref()) {
                let moved = format!("{to}{}", &path[done.path.len()..]);
                self.open_file(w, &moved, false, cx);
                return;
            }
        }
        if !affected.is_empty() {
            self.after_change(cx);
        }
    }

    /// Sends the core every draft its buffer may lack (the window is closing or the app quitting),
    /// so no edit made in the last moments is lost.
    pub fn flush_drafts(&mut self, cx: &mut Context<Self>) {
        self.files.store.flush_pending_buffers();
        self.pump_files(cx);
    }

    fn pump_files(&mut self, cx: &mut Context<Self>) {
        self.pump(false, cx);
    }

    /// Sends the store's frames and arms its timers; with `quiet` (typing in an editor, which
    /// already shows it) the screen is shown the change once typing pauses ([`TYPING_SHOWN`]).
    fn pump(&mut self, quiet: bool, cx: &mut Context<Self>) {
        self.bind_editors(cx);
        let (sent, changed, arm) = self.files.drain();
        for frame in sent {
            self.send_to_core(frame, cx);
        }
        for mutation in self.files.store.take_mutated() {
            self.follow_mutation(mutation, cx);
        }
        if let Some(at) = arm {
            cx.spawn(async move |this, cx| {
                cx.background_executor()
                    .timer(at.saturating_duration_since(Instant::now()))
                    .await;
                let _ = this.update(cx, |this, cx| {
                    this.files.fired(Instant::now());
                    this.pump_files(cx);
                });
            })
            .detach();
        }
        self.files.held.extend(changed);
        if quiet {
            if !self.files.held.is_empty() {
                self.files.typed += 1;
                let typed = self.files.typed;
                cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(TYPING_SHOWN).await;
                    let _ = this.update(cx, |this, cx| {
                        if this.files.typed == typed {
                            this.pump_files(cx);
                        }
                    });
                })
                .detach();
            }
            return;
        }
        let changed = std::mem::take(&mut self.files.held);
        if !changed.is_empty() {
            self.keep_edited_previews();
            self.files.resync = true;
            if let Some((_, perch)) = screens::mods(cx) {
                for workspace_id in &changed {
                    perch.set_files(workspace_id, self.files.snapshot(workspace_id));
                }
                perch.flush(cx);
            }
            cx.notify();
        }
    }

    /// Has the window's editors hand this store the edits and caret moves of file documents.
    fn bind_editors(&mut self, cx: &mut Context<Self>) {
        if self.files.bound {
            return;
        }
        let Some(editors) = cx.try_global::<WindowMods>().map(|m| m.editors.clone()) else {
            return;
        };
        self.files.bound = true;
        let this = cx.weak_entity();
        editors.bind(move |key, kind, cx| {
            if crate::files::doc_key(key).is_none() {
                return false;
            }
            let (this, key, kind) = (this.clone(), key.to_string(), kind.to_string());
            cx.defer(move |cx| {
                let _ = this.update(cx, |this, cx| this.editor_heard(&key, &kind, cx));
            });
            true
        });
    }

    /// A file editor's text or caret moved: the draft goes to the store at once (the core's
    /// buffer after the store's pause), the screen hears of it shortly.
    fn editor_heard(&mut self, key: &str, kind: &str, cx: &mut Context<Self>) {
        let Some((workspace_id, path, epoch)) = crate::files::doc_key(key) else {
            return;
        };
        let Some(editors) = cx.try_global::<WindowMods>().map(|m| m.editors.clone()) else {
            return;
        };
        match kind {
            "change" => {
                let current = self
                    .files
                    .store
                    .document(workspace_id, path)
                    .is_some_and(|d| d.reload_epoch.unwrap_or(0) == epoch);
                let Some(state) = editors.state(key).filter(|_| current) else {
                    return;
                };
                let text = state.read(cx).value().to_string();
                let store = &mut self.files.store;
                let was_dirty = store
                    .document(workspace_id, path)
                    .is_some_and(|d| d.dirty());
                store.update_draft(workspace_id, path, text, Instant::now());
                // The first edit shows at once: the tab's dirty mark, the preview kept.
                if !was_dirty {
                    return self.pump(false, cx);
                }
            }
            _ => {
                let Some(caret) = editors.caret(key) else {
                    return;
                };
                self.files.carets.insert(key.to_string(), caret);
                self.files.held.insert(workspace_id.to_string());
            }
        }
        self.pump(true, cx);
    }

    /// Gives each open file editor the store's text where it differs (a load, a reload, a draft
    /// restored or overwritten): as an external change, with no undo entry.
    fn sync_editors(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !std::mem::take(&mut self.files.resync) {
            return;
        }
        let Some(editors) = cx.try_global::<WindowMods>().map(|m| m.editors.clone()) else {
            return;
        };
        for key in editors.keys() {
            let Some((workspace_id, path, epoch)) = crate::files::doc_key(&key) else {
                continue;
            };
            let Some(document) = self
                .files
                .store
                .document(workspace_id, path)
                .filter(|d| d.reload_epoch.unwrap_or(0) == epoch)
            else {
                continue;
            };
            let differs = editors
                .state(&key)
                .is_some_and(|state| state.read(cx).value() != document.content.as_str());
            if differs {
                let text = document.content.clone();
                editors.set_value(&key, &text, true, window, cx);
            }
        }
    }

    /// Registers `path` on `host_id` as a project, as the sidebar's Add project form does
    /// (`useAddProject().add`): pending until the core answers, then success or its error. Ignored
    /// while one is pending.
    pub fn add_project(
        &mut self,
        host_id: &str,
        path: &str,
        name: Option<String>,
        cx: &mut Context<Self>,
    ) {
        let path = path.trim().to_string();
        if path.is_empty() || self.add_project["status"] == "pending" {
            return;
        }
        let host_id = host_id.to_string();
        self.add_project = json!({ "status": "pending", "hostId": host_id });
        let (reply, answer) = futures::channel::oneshot::channel();
        self.sidebar.read(cx).send(Command::AddProject {
            host_id: host_id.clone(),
            path,
            name: name.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()),
            reply,
        });
        cx.spawn(async move |this, cx| {
            let state = match answer.await {
                Ok(Ok(_)) => json!({ "status": "success", "hostId": host_id }),
                Ok(Err(error)) => json!({ "status": "error", "hostId": host_id, "error": error }),
                Err(_) => json!({ "status": "error", "hostId": host_id,
                    "error": "Connection lost. Check the server and retry." }),
            };
            let _ = this.update(cx, |this, cx| {
                this.add_project = state;
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }

    /// Forgets the last Add project answer (`useAddProject().clear`).
    pub fn clear_add_project(&mut self, cx: &mut Context<Self>) {
        self.add_project = json!({ "status": "idle" });
        cx.notify();
    }

    /// The copy of an in-flow mod under key `id`, in its `load`th load, says whether one of its
    /// own fields has the keyboard. The hold goes with that copy: when it is no longer drawn or
    /// loads again, the window lets go of it (see [`Self::let_go_of_stale_hold`]).
    pub fn hold_keyboard(&mut self, id: &str, load: u64, held: bool, cx: &mut Context<Self>) {
        let now = if held {
            Some((id.to_string(), load))
        } else if self
            .keyboard_held
            .as_ref()
            .is_some_and(|(key, _)| key == id)
        {
            None
        } else {
            return;
        };
        // Another screen took the keyboard than the one it was on its way to: that hand-over is over.
        if held {
            if let Some((_, perch)) = screens::mods(cx) {
                if perch.transfer().is_some_and(|t| t.to != id) {
                    perch.end_transfer(None);
                }
            }
        }
        if self.keyboard_held != now {
            self.keyboard_held = now;
            cx.notify();
        }
    }

    /// While a field of an in-flow mod holds the keyboard, a move of the window's focus (a press
    /// on a terminal) makes that screen render again: nothing it reads changed, and only a render
    /// sees the keyboard gone, blurs its field and lets go (`screen.js`), so a rename ends.
    fn look_again_when_focus_moves(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some((key, _)) = &self.keyboard_held else {
            self.held_focus = None;
            return;
        };
        let focus = window.focused(cx);
        let same = match (&self.held_focus, &focus) {
            (Some(held), Some(focus)) => held == focus,
            (None, None) => true,
            _ => false,
        };
        if same {
            return;
        }
        self.held_focus = focus.map(|f| f.downgrade());
        if let Some(view) = self
            .screens
            .inflow(key)
            .and_then(|v| v.read(cx).script_view(cx))
        {
            window.defer(cx, move |_, cx| {
                view.update(cx, |view, cx| view.refresh(cx))
            });
        }
    }

    /// Whether a field of an in-flow mod holds the keyboard.
    pub fn keyboard_held(&self) -> bool {
        self.keyboard_held.is_some()
    }

    /// The key of the in-flow copy that holds the keyboard, if one does.
    pub fn keyboard_holder(&self) -> Option<&str> {
        self.keyboard_held.as_ref().map(|(key, _)| key.as_str())
    }

    /// A hold whose copy is no longer drawn (`wanted`), or has loaded again, holds nothing: the
    /// copy that asked for it cannot let go any more.
    fn let_go_of_stale_hold(&mut self, wanted: &[(&'static str, String, Value)], cx: &App) {
        let stale = self.keyboard_held.as_ref().is_some_and(|(key, load)| {
            !wanted.iter().any(|(_, k, _)| k == key)
                || screens::mods(cx).is_some_and(|(_, perch)| perch.loads(key) != *load)
        });
        if stale {
            self.keyboard_held = None;
        }
    }

    /// The notifications not yet dismissed, oldest first.
    pub fn notifications(&self) -> &[Notification] {
        &self.notifications
    }

    /// The floating screens open, bottom first.
    /// Which opening of floating screen `id` is open (`Screens::opening`), if it is.
    pub fn screen_opening(&self, id: &str) -> Option<u64> {
        self.screens.opening(id)
    }

    pub fn screens_open(&self) -> Vec<&'static str> {
        self.screens.floating.iter().map(|f| f.id).collect()
    }

    /// The in-flow screen `key` on screen (`sidebar`, `tabs`, `pane-header#<id>`), when a mod draws it.
    pub fn screen_view(&self, key: &str) -> Option<Entity<crate::mods::ModView>> {
        self.screens.inflow(key)
    }

    /// The props an open floating screen was given.
    pub fn screen_props(&self, id: &str) -> Option<&Value> {
        self.screens.props(id)
    }

    /// Opens floating screen `id` (`dialog`, `confirm`, ...) with `props`, at `at` for a menu;
    /// `on_result` gets what it closes with (`null` when dismissed). False when no mod draws it.
    pub fn open_screen(
        &mut self,
        id: &str,
        props: Value,
        at: Option<Point<Pixels>>,
        on_result: Option<OnResult>,
        cx: &mut Context<Self>,
    ) -> bool {
        let opened = self.screens.open(id, props, at, on_result, cx);
        if opened {
            cx.notify();
        }
        opened
    }

    /// Why open screen `id` is not drawn as its mod means (it would not load, or its render threw).
    pub fn screen_error(&self, id: &str, cx: &App) -> Option<String> {
        self.screens.error(id, cx)
    }

    /// Screen `id` keeps Escape for itself while `held`, or gives it back to the window.
    pub fn hold_escape(&mut self, id: &str, held: bool) {
        self.screens.set_takes_escape(id, held);
    }

    /// Gives an open floating screen new props; it re-renders. False when it is not open.
    pub fn update_screen(&mut self, id: &str, props: Value, cx: &mut Context<Self>) -> bool {
        self.screens.update(id, props, cx)
    }

    /// The copy of floating screen `id` loaded for `opening` closed itself with `result`: as
    /// [`Self::screen_closed`], unless the screen was opened again since (that copy was replaced and
    /// its result answers nothing). `None`: a copy loaded before any opening, as the start page.
    pub fn screen_closed_by(
        &mut self,
        id: &str,
        opening: Option<u64>,
        result: Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let open = self.screens.opening(id);
        if open.is_some() && open != opening {
            eprintln!("perch-native: dropped the result of a {id} screen that was replaced");
            return;
        }
        self.screen_closed(id, result, window, cx);
    }

    /// A floating screen closed itself with `result`, or was dismissed (`null`): the keyboard
    /// goes back to what had it, then what it was opened for runs.
    pub fn screen_closed(
        &mut self,
        id: &str,
        result: Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(open) = self.screens.take(id, cx) else {
            // The start page is in flow: what it closes with is an action, and it stays.
            if id == "start" {
                let outcome = self.start_result(&result, window, cx);
                self.finish(outcome, cx);
            }
            return;
        };
        if let Some(handle) = open.focus_back {
            handle.focus(window, cx);
        }
        // The modal beneath looks again: one whose source focuses nothing (Settings) takes the keyboard
        // now that nothing is over it (`screen.js`).
        if let Some(view) = self
            .screens
            .top_modal()
            .and_then(|top| self.screens.floating_view(top))
            .and_then(|v| v.read(cx).script_view(cx))
        {
            window.defer(cx, move |_, cx| {
                view.update(cx, |view, cx| view.refresh(cx))
            });
        }
        let (dismissed, shown) = (result.is_null(), self.tabs.active().map(str::to_string));
        if let Some(then) = open.on_result {
            then(self, result, window, cx);
        }
        // The last modal is gone and its result has run: the screen that held the keyboard before it takes it back, unless
        // the result went somewhere else (a session picked, a tab closed). Looked at once what the result did has taken
        // effect (a session opened through the sidebar shows a frame later).
        if self.screens.top_modal().is_none() {
            let this = cx.entity();
            window.defer(cx, move |window, cx| {
                this.update(cx, |this, cx| {
                    let same = dismissed || this.tabs.active().map(str::to_string) == shown;
                    if same && this.screens.top_modal().is_none() {
                        this.give_back_to_holder(window, cx);
                    } else {
                        this.holder_before_modal = None;
                    }
                })
            });
        }
        cx.notify();
    }

    // Screens a mod draws: their props, and what their results do.

    /// `NavigatorScreenProps`, as far as this window has its data. File search, recent files and
    /// Run are offered as the focused workspace's core advertises them; the screen reads the
    /// search itself (`useWorkspaceFiles`).
    pub fn navigator_props(&self, cx: &App) -> Value {
        let model = self.sidebar.read(cx).model();
        let store = &model.store;
        let current = self.tabs.active().map(str::to_string);
        let session = current
            .as_ref()
            .and_then(|id| store.sessions.iter().find(|s| s.id == *id));
        let record = session
            .and_then(|s| s.workspace_id.as_ref())
            .and_then(|id| store.workspaces.iter().find(|w| w.id == *id));
        let workspace =
            record.map(|w| json!({ "id": w.id, "projectId": w.project_id, "path": w.path }));
        let capable = |name: &str| {
            let Some(record) = record.filter(|_| model.connected) else {
                return false;
            };
            let capabilities = if record.host_id == LOCAL {
                Some(&store.local_capabilities)
            } else {
                store.host_capabilities.get(&record.host_id)
            };
            capabilities.is_some_and(|list| list.iter().any(|c| c == name))
        };
        let local = record.is_some_and(|w| w.host_id == LOCAL);
        let saved = record.map_or_else(Vec::new, |w| saved_commands(store, &w.project_id));
        let cwd = session.map(|s| s.current_cwd.clone().unwrap_or_else(|| s.cwd.clone()));
        let sessions: Vec<Value> = store
            .sessions
            .iter()
            .map(|s| {
                let mut row = json!({
                    "id": s.id, "title": s.title, "cwd": s.cwd, "hostId": s.host_id,
                    "createdAt": s.created_at, "state": crate::mods::perch::session_state(s),
                });
                if let Some(state) = s.run_state {
                    row["run"] = json!(state);
                }
                row
            })
            .collect();
        let agents: Vec<Value> = self
            .launch_choices(LOCAL, cx)
            .iter()
            .map(|p| json!({ "id": p.id, "label": p.name }))
            .collect();
        json!({
            "open": true,
            "sessions": sessions,
            "currentSessionId": current,
            "connected": model.connected,
            "workspace": workspace,
            "supportsSearch": capable("fs.search"),
            "supportsRecent": capable("fs.search.recent.v1"),
            "supportsRun": local && capable("workspace.run.v2"),
            "supportsSavedCommands": local && capable("project.commands.v1"),
            "savedCommands": saved,
            "agents": agents,
            "agentCwd": cwd,
            "terminalCwd": cwd,
        })
    }

    /// An open Navigator's saved commands follow the core's project: it stays open while it
    /// saves or forgets one.
    fn refresh_navigator(&mut self, cx: &mut Context<Self>) {
        let Some(mut props) = self.screens.props("navigator").cloned() else {
            return;
        };
        let Some(project) = props["workspace"]["projectId"].as_str() else {
            return;
        };
        let saved = json!(saved_commands(
            &self.sidebar.read(cx).model().store,
            project
        ));
        if props["savedCommands"] != saved {
            props["savedCommands"] = saved;
            self.update_screen("navigator", props, cx);
        }
    }

    /// What the Navigator closed with: one of its `actions`, or a command. `workspace` is the
    /// one it opened on: a file or a command is for that workspace, whatever has focus since.
    fn navigator_result(
        &mut self,
        result: &Value,
        workspace: Option<&str>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let (action, args) = action_of(result);
        match action.as_deref() {
            None => match result.get("command").and_then(Value::as_str) {
                Some(command) => {
                    let args = result.get("args").cloned();
                    self.run_command(command, args.as_ref(), window, cx)
                }
                None => Ok(()),
            },
            Some("switchTo") => {
                let id = word(&args, 0).ok_or("switchTo needs a session id.")?;
                self.show_session(&id, cx)
            }
            Some("newTerminal") => self.split(Side::Right, cx),
            Some("startAgent") => {
                let agent = word(&args, 0).ok_or("startAgent needs an agent id.")?;
                self.sidebar
                    .update(cx, |sidebar, cx| sidebar.launch(&agent, cx))
            }
            Some("openFile") => {
                let path = word(&args, 0).ok_or("openFile needs a path.")?;
                let workspace = workspace.ok_or("Select a workspace first.")?;
                self.open_file(workspace, &path, false, cx);
                Ok(())
            }
            Some("run") => {
                // The window asks the person (host, folder and command), never the screen; the
                // core checks the rest, and one request id is one run.
                let target = word(&args, 0).ok_or("run needs a workspace.")?;
                let command = word(&args, 1).ok_or("run needs a command.")?;
                if workspace != Some(target.as_str()) {
                    return Err("Run is for the workspace the Navigator opened on.".into());
                }
                self.run_refusal(LOCAL, cx)?;
                if !self
                    .sidebar
                    .read(cx)
                    .model()
                    .store
                    .workspaces
                    .iter()
                    .any(|w| w.id == target && w.host_id == LOCAL)
                {
                    return Err("Run needs a connected local workspace and an updated core.".into());
                }
                let program = json!({ "command": command });
                self.ask_run(
                    json!({ "workspaceId": target, "command": command }),
                    move |this, request_id, _, cx| {
                        this.run_confirmed(request_id, target, program, cx)
                    },
                    cx,
                );
                Ok(())
            }
            Some(other) => Err(format!("The native window cannot {other} yet.")),
        }
    }

    /// `PaneMenuScreenProps` for pane `id`.
    fn open_pane_menu(
        &mut self,
        id: &str,
        at: Point<Pixels>,
        can_stop: bool,
        cx: &mut Context<Self>,
    ) {
        let props = json!({
            "panelId": id,
            "title": self.title_of(id, cx),
            "x": f32::from(at.x),
            "y": f32::from(at.y),
            // Every native pane shows a session, so "Show beside an open tab" is offered.
            "sessionId": id,
            "canClose": true,
            "maximized": self.tabs.zoomed(),
            "canStopAgent": can_stop,
        });
        let target = id.to_string();
        self.open_screen(
            "pane-menu",
            props,
            Some(at),
            Some(Box::new(move |this, result, window, cx| {
                let outcome = this.menu_result(&target, at, &result, window, cx);
                this.finish(outcome, cx);
            })),
            cx,
        );
    }

    /// Tab `id`'s menu at `at`, the `tab-menu` screen (`TabSplitMenu`'s props): what may be done
    /// with the tab, and the open tabs a split can take.
    fn open_tab_menu(&mut self, id: &str, at: Point<Pixels>, cx: &mut Context<Self>) {
        if !self.screens.has("tab-menu", cx) {
            self.notice = Some(
                "No mod draws the tab menu. The stock one is restored when the app starts.".into(),
            );
            cx.notify();
            return;
        }
        let extra = crate::mods::perch::inbound_items(&self.sidebar.read(cx).model().store, id);
        let strip = self.tabs.strip().to_vec();
        let props = self.tab_menu_props(id, &strip, at, extra, cx);
        let target = id.to_string();
        self.open_screen(
            "tab-menu",
            props,
            Some(at),
            Some(Box::new(move |this, result, window, cx| {
                let outcome = this.menu_result(&target, at, &result, window, cx);
                this.finish(outcome, cx);
            })),
            cx,
        );
    }

    /// A sidebar row's menu (`SessionMenu`: `{id, x, y, extraItems}`), the tab menu for that
    /// session whether or not it has a tab here. The window runs the tab's actions and the
    /// session's inbound choices; `on_result` then gets the result, so a row of the caller's own
    /// (`{item}`) is the caller's. `false` when no mod draws it or the session is unknown.
    pub fn open_session_menu(
        &mut self,
        menu: &Value,
        on_result: OnResult,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(id) = menu["id"].as_str().map(str::to_string) else {
            return false;
        };
        let store = self.sidebar.read(cx).model().store.clone();
        if !store.sessions.iter().any(|s| s.id == id) {
            return false;
        }
        let coordinate = |key: &str| px(menu[key].as_f64().unwrap_or(0.) as f32);
        let at = point(coordinate("x"), coordinate("y"));
        let mut extra = menu["extraItems"].as_array().cloned().unwrap_or_default();
        extra.extend(crate::mods::perch::inbound_items(&store, &id));
        let mates = crate::mods::perch::workspace_mates(&store, self.tabs.strip(), &id);
        let props = self.tab_menu_props(&id, &mates, at, extra, cx);
        self.open_screen(
            "tab-menu",
            props,
            Some(at),
            Some(Box::new(move |this, result, window, cx| {
                let outcome = this.menu_result(&id, at, &result, window, cx);
                this.finish(outcome, cx);
                on_result(this, result, window, cx);
            })),
            cx,
        )
    }

    /// The tab menu's props for tab (or session) `id` at `at`, offering `among`, with `extra`
    /// rows.
    fn tab_menu_props(
        &self,
        id: &str,
        among: &[String],
        at: Point<Pixels>,
        extra: Vec<Value>,
        cx: &App,
    ) -> Value {
        let can_stop = self
            .panes
            .get(id)
            .and_then(|p| p.view.as_ref())
            .is_some_and(|view| view.read(cx).can_stop());
        crate::mods::perch::tab_menu_props(
            &self.tabs,
            among,
            id,
            (f32::from(at.x), f32::from(at.y)),
            &|tab| self.title_of(tab, cx),
            can_stop,
            extra,
        )
    }

    /// The Split with session picker (`SessionSplitProps`) at `at`, opened from pane `target`'s
    /// menu: every other session, those with a tab marked open. The one picked shows beside
    /// `target`, on its right.
    fn open_session_split(&mut self, target: &str, at: Point<Pixels>, cx: &mut Context<Self>) {
        let sessions: Vec<Value> = self
            .sidebar
            .read(cx)
            .model()
            .store
            .sessions
            .iter()
            .filter(|s| s.id != target)
            .map(|s| {
                json!({
                    "id": s.id,
                    "title": s.title,
                    "cwd": s.current_cwd.clone().unwrap_or_else(|| s.cwd.clone()),
                    "open": self.tabs.contains(&s.id),
                })
            })
            .collect();
        let props = json!({ "sessions": sessions, "x": f32::from(at.x), "y": f32::from(at.y) });
        let target = target.to_string();
        let opened = self.open_screen(
            "session-split",
            props,
            Some(at),
            Some(Box::new(move |this, result, _, cx| {
                let Some(pick) = result.get("pick").and_then(Value::as_str) else {
                    return;
                };
                let outcome = this.show_beside(&target, pick, Side::Right, cx);
                this.finish(outcome, cx);
            })),
            cx,
        );
        if !opened {
            self.notice = Some("No mod draws the Split with session picker.".into());
            cx.notify();
        }
    }

    /// Opens session `id`'s tab now, shown and active (`show_session` asks the sidebar, which
    /// opens it a turn later): for an action that goes on to arrange it.
    fn open_tab(&mut self, id: &str, cx: &mut Context<Self>) -> Result<(), String> {
        let open = self
            .sidebar
            .read(cx)
            .session_to_open(id)
            .ok_or("That session is gone.")?;
        self.ensure_pane(&open, cx);
        self.enter_for(id, cx);
        self.tabs.open(id);
        Ok(())
    }

    /// The session `id` names, when the core has it.
    fn known_session(&self, id: Option<&str>, cx: &App) -> Result<String, String> {
        let id = id.ok_or("This command needs {id}.")?;
        let model = self.sidebar.read(cx).model();
        model
            .store
            .sessions
            .iter()
            .any(|s| s.id == id)
            .then(|| id.to_string())
            .ok_or_else(|| format!("There is no session {id}."))
    }

    fn known_project(&self, id: &str, cx: &App) -> Result<(), String> {
        let model = self.sidebar.read(cx).model();
        model
            .store
            .projects
            .iter()
            .any(|p| p.id == id)
            .then_some(())
            .ok_or_else(|| format!("There is no project {id}."))
    }

    fn known_workspace(&self, id: Option<&str>, cx: &App) -> Result<String, String> {
        let id = id.ok_or("This command needs {id}.")?;
        let model = self.sidebar.read(cx).model();
        model
            .store
            .workspaces
            .iter()
            .any(|w| w.id == id)
            .then(|| id.to_string())
            .ok_or_else(|| format!("There is no workspace {id}."))
    }

    /// The pointer moved during a press on a tab: once it is a drag, where a drop would land,
    /// drawn by the `tab-drag` screen.
    /// The tab drag in flight as the strip slides its tabs for it (`TabDrag::slide`).
    pub fn tab_slide(&self) -> Value {
        self.drag.as_ref().map_or(Value::Null, TabDrag::slide)
    }

    /// The pointer as last forwarded for a press a mod follows (`pointerFollow()`).
    pub fn pointer_follow(&self) -> &Value {
        &self.pointer
    }

    /// Forwards the pointer to the mod following the press: `move` while it lasts, then `up`
    /// where it was let go or `cancel`, after which nothing more is forwarded. False when no
    /// press is followed.
    ///
    /// Each forward re-renders the following mod's whole screen (a sidebar is tens of ms), so a
    /// press is not forwarded until it moves [`FOLLOW_SLOP`] (the web's drag ignores less), and
    /// a press let go before that, a click, ends with the window's next flush: one re-render
    /// with what the click changed, not one before it.
    fn forward_pointer(&mut self, phase: &str, at: Point<Pixels>, cx: &mut Context<Self>) -> bool {
        let Some(follow) = self.follow.as_mut() else {
            return false;
        };
        follow.at = at;
        let still = !follow.moved;
        let token = follow.token.clone();
        if phase == "move" {
            let (dx, dy) = (
                f32::from(at.x - follow.from.x),
                f32::from(at.y - follow.from.y),
            );
            if still && dx.hypot(dy) < FOLLOW_SLOP {
                return true;
            }
            follow.moved = true;
        } else {
            self.follow = None;
        }
        let seq = self.pointer["seq"].as_u64().map_or(0, |n| n + 1);
        self.pointer = json!({
            "token": token,
            "seq": seq,
            "phase": phase,
            "x": f32::from(at.x),
            "y": f32::from(at.y),
        });
        // A move reaches only the mod following the press; its end also ends the window's
        // follow of the pointer, which it draws.
        if let Some((_, perch)) = screens::mods(cx) {
            perch.set_drag(self.tab_slide(), self.pointer.clone());
            if still {
                cx.defer(move |cx| perch.flush(cx));
            } else {
                perch.flush(cx);
            }
        }
        if phase != "move" {
            cx.notify();
        }
        true
    }

    /// A followed press ends with nothing changed (Escape, the window losing focus), where the
    /// pointer last was.
    fn cancel_follow(&mut self, cx: &mut Context<Self>) -> bool {
        let Some(at) = self.follow.as_ref().map(|f| f.at) else {
            return false;
        };
        self.forward_pointer("cancel", at, cx)
    }

    fn drag_moved(&mut self, at: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(drag) = self.drag.as_mut() else {
            return;
        };
        if !drag.moved(at) {
            return;
        }
        let was_on_strip = matches!(drag.drop, Drop::Strip(_));
        let boxes = self.drop_boxes.borrow();
        let on_strip = boxes.strip.is_some_and(|b| b.contains(&at))
            && drag.spans.iter().any(|s| s.id == drag.id);
        drag.drop = if on_strip {
            Drop::Strip(drag.slot(f32::from(at.x)))
        } else {
            let pane = boxes
                .panes
                .iter()
                .find(|(id, b)| **id != drag.id && b.contains(&at));
            match pane {
                Some((target, pane)) => match tab_drag::resolve_zone(*pane, at) {
                    Some(side) => Drop::Pane {
                        target: target.clone(),
                        pane: *pane,
                        side: self.tabs.can_drop(&drag.id, target).then_some(side),
                    },
                    None => Drop::None,
                },
                None => Drop::None,
            }
        };
        let props = drag.props();
        let crossed = was_on_strip != matches!(drag.drop, Drop::Strip(_));
        drop(boxes);
        // Each move re-renders only the strip (`tabSlide`) and the ghost (its props), in one
        // flush: the window's own part, which most screens read, moves only when the tab leaves
        // or comes back to the strip (`draggingId`), and the window itself draws nothing new.
        if let Some((_, perch)) = screens::mods(cx) {
            perch.set_drag(self.tab_slide(), self.pointer.clone());
        }
        if !self.screens.update("tab-drag", props.clone(), cx) {
            self.screens.open("tab-drag", props, None, None, cx);
            cx.notify();
        } else if crossed {
            cx.notify();
        }
    }

    /// The press on a tab ends: let go (`apply`), the drop it was over is made; Escape, the
    /// window losing focus or a lost release (`!apply`) changes nothing. A press that never
    /// became a drag is a click, which the strip handles.
    fn drag_ended(&mut self, apply: bool, cx: &mut Context<Self>) -> bool {
        let Some(drag) = self.drag.take() else {
            return false;
        };
        self.screens.take("tab-drag", cx);
        cx.notify();
        // The tab (or the pane it was over) may have closed during the drag.
        if !drag.started || !apply || !self.tabs.contains(&drag.id) {
            return drag.started;
        }
        match drag.drop {
            Drop::Strip(Some(slot)) => {
                // The neighbour the slot was beside is gone: nothing is moved, as `slot` counts
                // only the tabs the strip drew.
                if let Some(index) = drag.landing(slot, self.tabs.strip()) {
                    let before = self.strip_sessions(cx);
                    self.tabs.move_tab(&drag.id, index);
                    self.save_strip(before, cx);
                    // The sidebar's order and the stacks win over where it was let go: a tab
                    // dropped inside a stack goes beside it, a sub-session stays in its own.
                    self.sync_strips(cx);
                }
            }
            Drop::Pane {
                target,
                side: Some(side),
                ..
            } if self.tabs.contains(&target) && self.tabs.drop_beside(&drag.id, &target, side) => {
                self.after_change(cx);
            }
            _ => {}
        }
        true
    }

    /// Show session `id` on the `side` of tab `target`, its tab opened first when it has none;
    /// it leaves any other split. The keyboard goes to it.
    fn show_beside(
        &mut self,
        target: &str,
        id: &str,
        side: Side,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        if !self.tabs.contains(target) {
            return Err(format!("Tab {target} is gone."));
        }
        let full = || Err("A split holds at most four panes.".to_string());
        if self.tabs.contains(id) {
            if !self.tabs.drop_beside(id, target, side) {
                return full();
            }
        } else {
            if !self.tabs.room_beside(target) {
                return full();
            }
            self.open_tab(id, cx)?;
            self.tabs.drop_beside(id, target, side);
        }
        self.after_change(cx);
        Ok(())
    }

    /// What a pane or tab menu closed with, run on tab `id`: one of the web's `actions`
    /// (`{action, args}`), or a row of the tab menu's `extraItems` (`{item}`).
    fn menu_result(
        &mut self,
        id: &str,
        at: Point<Pixels>,
        result: &Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let (action, args) = action_of(result);
        // A row of the session's inbound choices (`extraItems`).
        if let Some(item) = result.get("item").and_then(Value::as_str) {
            let store = self.sidebar.read(cx).model().store.clone();
            if let Some(mode) = crate::mods::perch::inbound_choice(&store, id, item) {
                self.sidebar.read(cx).send(Command::InboundMode {
                    session_id: id.to_string(),
                    mode: mode.to_string(),
                });
            }
            return Ok(());
        }
        let Some(action) = action else {
            return Ok(());
        };
        // A session menu's session may have no tab: renaming and closing need none, a split opens
        // its tab first (the web shows it, then splits); the rest are only offered for a tab.
        if !self.tabs.contains(id) {
            match action.as_str() {
                "rename" | "close" => {}
                "splitNew" | "showBeside" => self.open_tab(id, cx)?,
                _ => return Err(format!("Tab {id} is gone.")),
            }
        }
        // As the web's menus: an action that works on the focused tab gives it the keyboard first;
        // the others (rename, close, the pickers) leave the keyboard where it is.
        let focused = matches!(action.as_str(), "splitNew" | "toggleZoom" | "stopAgent");
        if focused {
            self.focus_pane(id, cx);
        }
        let tab = json!({ "id": id });
        match action.as_str() {
            "splitNew" => match word(&args, 0).as_deref() {
                Some("right") => self.split(Side::Right, cx),
                Some("below") => self.split(Side::Down, cx),
                _ => Err(r#"splitNew takes "right" or "below"."#.into()),
            },
            "toggleZoom" => self.run_command("panes.zoom", None, window, cx),
            "rename" => {
                let name = word(&args, 0).ok_or("rename needs a name.")?;
                self.run_command(
                    "tab.rename",
                    Some(&json!({ "id": id, "name": name })),
                    window,
                    cx,
                )
            }
            // The menu's own tab, whichever has the keyboard by now.
            "stopAgent" => self.run_command("terminal.kill", Some(&tab), window, cx),
            "showFull" => self.run_command("pane.unsplit", Some(&tab), window, cx),
            "splitSession" => {
                self.open_session_split(id, at, cx);
                Ok(())
            }
            "showBesideTab" => {
                let coordinate =
                    |i: usize| args.get(i).and_then(Value::as_f64).map(|v| px(v as f32));
                let at = coordinate(0)
                    .zip(coordinate(1))
                    .map_or(at, |(x, y)| point(x, y));
                self.open_tab_menu(id, at, cx);
                Ok(())
            }
            "showBeside" => {
                let other = word(&args, 0).ok_or("showBeside needs a tab id.")?;
                // A session menu offers its workspace's sessions, with a tab or not.
                if !self.tabs.contains(&other) {
                    self.open_tab(&other, cx)?;
                }
                if !self.tabs.join(id, &other) {
                    return Err("Those tabs cannot be shown together.".into());
                }
                self.tabs.show(id);
                self.after_change(cx);
                Ok(())
            }
            "separateAll" => {
                self.tabs.untile(id);
                self.tabs.show(id);
                self.after_change(cx);
                Ok(())
            }
            "close" if self.tabs.contains(id) => {
                self.run_command("tabs.close", Some(&tab), window, cx)
            }
            "close" => self.run_command("session.request_close", Some(&tab), window, cx),
            other => Err(format!("The native window cannot {other} yet.")),
        }
    }

    /// `StartScreenProps`, as the web's `StartScreen` works them out: `connecting` while the core
    /// is away, the focused workspace's start picker when one is focused with no session of it on
    /// screen, else `home`. The place chosen in the picker is the window's (`start_place`).
    fn start_props(&self, cx: &App) -> Value {
        let model = self.sidebar.read(cx).model();
        let store = &model.store;
        let (host_id, focused) = screens::mods(cx)
            .map(|(_, perch)| perch.shown_place())
            .unwrap_or_else(|| (LOCAL.to_string(), None));
        let host = model.hosts.iter().find(|h| h.id == host_id);
        let choices: Vec<Value> = host
            .map(|h| {
                h.providers
                    .iter()
                    .map(|p| json!({ "id": p.id, "label": p.name }))
                    .collect()
            })
            .unwrap_or_default();
        // The app's logo, from the start mod's folder (written out with it).
        let logo = screens::mods(cx)
            .and_then(|(host, _)| host.file("start", "perch-logo.webp"))
            .map_or(String::new(), |p| p.to_string_lossy().into_owned());
        let base = |kind: &str| {
            json!({
                "kind": kind, "hostId": host_id, "logo": logo, "projectCwds": [],
                "targets": [], "targetKey": "", "choices": [], "discovery": null,
                "disabled": kind == "connecting", "canManageAgents": false,
            })
        };
        if !store.connected {
            return base("connecting");
        }
        let focused = focused.and_then(|id| store.workspaces.iter().find(|w| w.id == id));
        if focused.is_none() && self.quickchat_start {
            // Quickchat before its project exists: its start page, starting in the home folder.
            let mut props = base("workspace");
            props["targets"] = json!([{
                "key": "~", "label": "Quickchat (current folder)", "name": "Quickchat", "path": "~",
            }]);
            props["targetKey"] = json!("~");
            props["choices"] = json!(choices);
            return props;
        }
        let Some(workspace) = focused else {
            // New session offers the project a session would start in (the sidebar's target).
            let mut props = base("home");
            let project = host.and_then(|host| {
                host.projects
                    .iter()
                    .find(|p| crate::actions::startable(host, p) && !p.quickchat)
            });
            props["projectCwds"] = json!(project.map(|p| vec![p.path.clone()]).unwrap_or_default());
            return props;
        };
        let basename = |path: &str| {
            path.rsplit('/')
                .find(|part| !part.is_empty())
                .unwrap_or(path)
                .to_string()
        };
        let projects: Vec<_> = store
            .projects
            .iter()
            .filter(|p| p.host_id == workspace.host_id)
            .collect();
        let project = projects.iter().find(|p| p.id == workspace.project_id);
        let own = project
            .filter(|p| p.path == workspace.path)
            .map(|p| p.name.clone());
        let quickchat = project.is_some_and(|p| p.quickchat);
        let name = if quickchat {
            "Quickchat".to_string()
        } else {
            Some(workspace.name.clone())
                .filter(|n| !n.is_empty())
                .or(own.filter(|n| !n.is_empty()))
                .unwrap_or_else(|| basename(&workspace.path))
        };
        let path = if quickchat {
            "~"
        } else {
            workspace.path.as_str()
        };
        let mut targets = vec![json!({
            "key": workspace.path, "label": format!("{name} (current folder)"), "name": name, "path": path,
        })];
        // A Quickchat is no project: it is offered as "No project" below, never as a folder.
        for p in projects
            .iter()
            .filter(|p| p.path != workspace.path && !p.quickchat)
        {
            let label = Some(p.name.clone())
                .filter(|n| !n.is_empty())
                .unwrap_or_else(|| basename(&p.path));
            targets.push(json!({ "key": p.path, "label": label, "name": label, "path": p.path }));
        }
        if !quickchat {
            targets.push(json!({
                "key": "~", "label": "No project (Quickchat)", "name": "Quickchat", "path": "~",
            }));
        }
        let key = self
            .start_place
            .as_ref()
            .filter(|(id, key)| *id == workspace.id && targets.iter().any(|t| t["key"] == *key))
            .map_or_else(|| workspace.path.clone(), |(_, key)| key.clone());
        let mut props = base("workspace");
        props["hostId"] = json!(workspace.host_id);
        props["targets"] = json!(targets);
        props["targetKey"] = json!(key);
        props["choices"] = json!(choices);
        props
    }

    /// What the start page did (one of its `actions`).
    fn start_result(
        &mut self,
        result: &Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let (action, args) = action_of(result);
        let props = self.start_props(cx);
        let host = props["hostId"].as_str().unwrap_or(LOCAL).to_string();
        match action.as_deref() {
            None | Some("retry") => Ok(()),
            Some("choose") => {
                let key = word(&args, 0).ok_or("choose needs a place.")?;
                let workspace = screens::mods(cx).and_then(|(_, perch)| perch.shown_place().1);
                self.start_place = workspace.map(|id| (id, key));
                cx.notify();
                Ok(())
            }
            Some("start") => {
                let agent = word(&args, 0).ok_or("start needs an agent.")?;
                let cwd = props["targetKey"].as_str().map(str::to_string);
                self.start_session(&host, cwd, &agent, cx)
            }
            Some("startIn") => {
                let agent = word(&args, 1).ok_or("startIn needs an agent.")?;
                self.start_session(&host, word(&args, 0), &agent, cx)
            }
            Some("openSettings") => self.run_command("global.settings", None, window, cx),
            Some("manageAgents") => self.run_command("agents.manage", None, window, cx),
            Some("addProject") => self.ask_add_project(cx),
            Some(other) => Err(format!("The native window cannot {other} yet.")),
        }
    }

    /// The launcher (`LauncherProps`, as the web's `NewSessionDialog` builds them): `target`'s
    /// computer's projects but its Quickchat, each with the workspace a new tab lands in (the one on
    /// screen when it is the project's, else its first), the project of what is shown marked.
    fn open_launcher(&mut self, target: &crate::actions::NewSession, cx: &mut Context<Self>) {
        if self.screens.is_open("launcher") {
            return;
        }
        let shown = self.tabs.active().map(str::to_string);
        let model = self.sidebar.read(cx).model();
        let host = model.hosts.iter().find(|h| h.id == target.host_id);
        let projects: Vec<Value> = host
            .map(|host| {
                host.projects
                    .iter()
                    .filter(|p| !p.quickchat)
                    .map(|p| {
                        let workspace = crate::sidebar::navigation::landing_workspace(
                            &model.store,
                            &p.id,
                            shown.as_deref(),
                        )
                        .map(|(id, path)| json!({ "id": id, "path": path }));
                        json!({ "id": p.id, "name": p.name, "path": p.path, "workspace": workspace })
                    })
                    .collect()
            })
            .unwrap_or_default();
        let active = target
            .project_id
            .as_ref()
            .filter(|id| projects.iter().any(|p| p["id"] == json!(id)));
        let host_id = target.host_id.clone();
        self.open_screen(
            "launcher",
            json!({ "hostId": host_id, "projects": projects, "activeProjectId": active }),
            None,
            Some(Box::new(move |this, result, window, cx| {
                let outcome = this.launcher_result(&host_id, &result, window, cx);
                this.finish(outcome, cx);
            })),
            cx,
        );
    }

    /// What the launcher closed with (one of its `actions`), on computer `host_id`.
    fn launcher_result(
        &mut self,
        host_id: &str,
        result: &Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let (action, args) = action_of(result);
        match action.as_deref() {
            None => Ok(()),
            Some("start") => {
                let agent = word(&args, 1).ok_or("start needs an agent.")?;
                self.start_session(host_id, word(&args, 0), &agent, cx)
            }
            Some("openBrowser") => {
                let args = word(&args, 0).map(|id| json!({ "workspaceId": id }));
                self.run_command("browser.open", args.as_ref(), window, cx)
            }
            // The launcher's New file draws its own name prompt (`NewFilePrompt`); the workspace
            // it names is the one the file is made in.
            Some("focusWorkspace") => Ok(()),
            Some("addProject") => self.ask_add_project(cx),
            Some(other) => Err(format!("The native window cannot {other} yet.")),
        }
    }

    /// The web's `startSession`: `agent` in `cwd` on `host_id` (no folder: a Quickchat), over the
    /// launch the New session panel sends.
    fn start_session(
        &mut self,
        host_id: &str,
        cwd: Option<String>,
        agent: &str,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let sidebar = self.sidebar.read(cx);
        let host = sidebar
            .model()
            .hosts
            .iter()
            .find(|h| h.id == host_id)
            .ok_or_else(|| format!("No host {host_id}."))?;
        if !host.reachable {
            return Err(format!("{} cannot be reached now.", host.name));
        }
        if !host.providers.iter().any(|p| p.id == agent) {
            return Err(format!("{} cannot start {agent}.", host.name));
        }
        sidebar.send(Command::Launch {
            host_id: host_id.to_string(),
            cwd: cwd.filter(|c| !c.is_empty() && c != "~"),
            provider: agent.to_string(),
        });
        Ok(())
    }

    /// The in-flow copies a mod draws now: `(screen id, key, props)`.
    fn inflow_wanted(&self, cx: &App) -> Vec<(&'static str, String, Value)> {
        let mut wanted = Vec::new();
        let mut want = |id: &'static str, key: String, props: Value| {
            if self.screens.has(id, cx) {
                wanted.push((id, key, props));
            }
        };
        for (id, key, props) in self.browser_wanted(cx) {
            want(id, key, props);
        }
        if self.sidebar.read(cx).visible() || self.peeking() {
            want("sidebar", "sidebar".into(), json!({}));
        }
        // The strip heads the main card, with a session open or not.
        want("tabs", "tabs".into(), json!({}));
        want("status", "status".into(), json!({}));
        if self.tabs.visible().is_none() {
            match &self.project_home {
                Some(home) => want("project-home", "project-home".into(), home.clone()),
                None => want("start", "start".into(), self.start_props(cx)),
            }
        }
        self.files_wanted(&mut want, cx);
        self.review_wanted(&mut want, cx);
        let shown = self.tabs.shown();
        if shown.len() > 1 {
            for id in &shown {
                want(
                    "pane-header",
                    format!("pane-header#{id}"),
                    json!({ "id": id, "corner": false }),
                );
            }
        }
        // Over each terminal on screen: the agent's chip, error line and sleeping banner while it
        // has one, its find bar while find is open, and the phone-size notice while a phone
        // holds its size and this window may take it back.
        for id in shown {
            // A tab showing its chat keeps its terminal attached beneath, with no controls over it: the chat has its own.
            if let Some(props) = self.chat_props(&id, cx) {
                want("chat", format!("chat#{id}"), props);
                continue;
            }
            let Some(view) = self.panes.get(&id).and_then(|p| p.view.as_ref()) else {
                continue;
            };
            let view = view.read(cx);
            let mut control = view.agent_control();
            if ["label", "error"].iter().any(|key| !control[key].is_null())
                || control["sleeping"] == json!(true)
            {
                control["id"] = json!(id);
                want("agent-control", format!("agent-control#{id}"), control);
            }
            if let Some(props) = self.suggestions_wanted(&id) {
                want(
                    "terminal-suggestions",
                    format!("terminal-suggestions#{id}"),
                    props,
                );
            }
            if view.find_open() {
                want(
                    "terminal-search",
                    format!("terminal-search#{id}"),
                    json!({ "id": id, "query": view.find_query() }),
                );
            }
            if view.offers_take_back() {
                want(
                    "phone-size",
                    format!("phone-size#{id}"),
                    json!({ "id": id, "generation": view.phone_holds(), "pending": view.taking() }),
                );
            }
        }
        wanted
    }

    /// A floating screen over the whole window. A modal one is on a layer that keeps the mouse
    /// from what is beneath and holds the keyboard; the mod draws its own backdrop and closes
    /// itself on a press outside its panel. The toast's layer takes nothing: only what the mod
    /// draws, and stops, does.
    fn floating_view(&self, open: &screens::Floating) -> Option<AnyElement> {
        let view = open.view.clone()?;
        let layer = div().absolute().inset_0().child(view);
        if !open.modal() {
            return Some(layer.into_any_element());
        }
        Some(
            layer
                .id(SharedString::from(format!("screen-layer-{}", open.id)))
                .track_focus(&self.screen_focus)
                .occlude()
                .into_any_element(),
        )
    }

    /// The pane for session `event` names, made (its terminal attached) when there is none.
    fn ensure_pane(&mut self, event: &OpenSession, cx: &mut Context<Self>) {
        if let Some(pane) = self.panes.get_mut(&event.session_id) {
            // A pane the strip made before the session was opened takes how it is opened now.
            if pane.parked && pane.view.is_none() {
                pane.open = event.clone();
            }
            return;
        }
        let view = self.attach(event, cx);
        self.panes.insert(
            event.session_id.clone(),
            Pane {
                open: event.clone(),
                view,
                settle: Settle::default(),
                retry: None,
                attempts: 0,
                closing: None,
                seen: 0,
                parked: false,
            },
        );
    }

    /// A session was picked in the sidebar, launched, or a tab was chosen: show it.
    fn on_open(&mut self, event: &OpenSession, cx: &mut Context<Self>) {
        self.close_peek(cx);
        let id = event.session_id.clone();
        self.put_away.remove(&id);
        self.ended.remove(&id);
        self.enter_for(&id, cx);
        let side = self
            .pending_split
            .take()
            .filter(|(_, at)| at.elapsed() < SPLIT_WAIT)
            .filter(|_| self.sidebar.read(cx).launched() == Some(id.as_str()))
            // The new session may already have its tab (the core listed it first): it is placed by
            // the split all the same, once.
            .filter(|_| !self.tabs.in_split(&id))
            .map(|(side, _)| side);
        self.ensure_pane(event, cx);
        match side {
            Some(side) if self.tabs.split(&id, side) => {}
            Some(_) => {
                self.notice = Some("The split is full: it opened as a tab.".into());
                self.tabs.open(&id);
            }
            None => self.tabs.open(&id),
        }
        self.sync_strips(cx);
        self.keep_in_bounds(cx);
        self.note_shown();
        cx.notify();
    }

    /// A terminal for `open`: attached to the core `locate` finds, or showing why it cannot be.
    fn attach(&self, open: &OpenSession, cx: &mut Context<Self>) -> Option<Entity<TerminalView>> {
        let located = self.locate.as_ref()?();
        let clipboard = self.clipboard.clone();
        let view = cx.new(|cx| match located {
            Ok(core) => TerminalView::attach(core, open, cx),
            Err(error) => {
                let mut view = TerminalView::new(cx);
                view.core_said(FromCore::Failed(format!("{error:#}")), cx);
                view
            }
        });
        // Only a window that is on screen copies and pastes with the system's clipboard, and its
        // keymap, not the view, decides what the Command chords do.
        let zoom = self.zoom.factor();
        view.update(cx, |view, cx| {
            view.set_clipboard(clipboard);
            view.set_hosted(true);
            view.set_zoom(zoom, cx);
        });
        view.update(cx, |view, _| view.expect_reconnect(true));
        let scp = self.scp_hosts(cx).contains(&open.host_id);
        view.update(cx, |view, _| view.set_scp_host(scp));
        let choices = self.launch_choices(&open.host_id, cx);
        view.update(cx, |view, cx| view.set_choices(choices, cx));
        let id = open.session_id.clone();
        cx.subscribe(&view, move |this, _, event: &TerminalEvent, cx| {
            this.on_terminal(&id, event, cx)
        })
        .detach();
        Some(view)
    }

    /// The computers a dropped file can be copied to over SCP, as the web's `agentFileDrop` picks
    /// them: enabled SSH hosts reached through a tunnel (no direct URL).
    fn scp_hosts(&self, cx: &App) -> HashSet<String> {
        self.sidebar
            .read(cx)
            .model()
            .store
            .host_entries
            .iter()
            .filter(|h| {
                h.enabled
                    && !h.ssh_host.is_empty()
                    && h.direct_url.as_deref().is_none_or(str::is_empty)
            })
            .map(|h| h.id.clone())
            .collect()
    }

    /// The providers a session on `host_id` can start with: the list the Navigator and the New
    /// session menu offer for that computer.
    fn launch_choices(&self, host_id: &str, cx: &App) -> Vec<Provider> {
        self.sidebar
            .read(cx)
            .model()
            .hosts
            .iter()
            .find(|h| h.id == host_id)
            .map(|h| h.providers.clone())
            .unwrap_or_default()
    }

    /// A person picked `provider` for the blank session in tab `id`: attach that session under it,
    /// as the web's `startCli` does. The core records the provider an attach names as the
    /// session's own, so a session another view started while the person was choosing, which the
    /// row now says, is not given a second one.
    fn start_chosen(&mut self, id: &str, provider: &str, cx: &mut Context<Self>) {
        let blank = self
            .sidebar
            .read(cx)
            .find_session(id)
            .is_some_and(|s| s.provider_id.is_none() && !s.cli_started);
        let Some(pane) = self.panes.get_mut(id) else {
            return;
        };
        let Some(view) = pane.view.clone() else {
            return;
        };
        if blank {
            pane.open.provider_id = Some(provider.to_string());
            pane.open.blank = false;
            view.update(cx, |view, cx| view.start_with(provider, cx));
        } else {
            view.update(cx, |view, cx| {
                view.refuse_choice(
                    "This session was started elsewhere while you chose, so nothing was started.",
                    cx,
                )
            });
        }
        cx.notify();
    }

    /// What a terminal tells the window.
    fn on_terminal(&mut self, id: &str, event: &TerminalEvent, cx: &mut Context<Self>) {
        self.chat_heard(id, event, cx);
        match event {
            // A click on a link is a person's: a file opens inside Perch where it can, anything
            // else goes to the system (a URL's handler, Finder for a file).
            TerminalEvent::OpenLink(Target::File(path), ..) => self.open_link_file(path, cx),
            TerminalEvent::OpenLink(Target::Url(url), shift, command) => {
                self.open_web_link(url, *shift, *command, cx)
            }
            TerminalEvent::AskAgentOffered(at) => self.offer_ask_agent(id, *at, cx),
            // The bridge's menu took this right-click (the web's stops it there).
            TerminalEvent::MenuAsked(_) if self.bridge.took_click() => {}
            TerminalEvent::MenuAsked(at) => self.open_menu(id, *at, cx),
            TerminalEvent::Chose(provider) => self.start_chosen(id, provider, cx),
            // Its find bar or phone-size notice comes or goes (`inflow_wanted`).
            TerminalEvent::Chrome => cx.notify(),
            TerminalEvent::Status(Status::Live) => {
                if let Some(pane) = self.panes.get_mut(id) {
                    pane.attempts = 0;
                    pane.retry = None;
                }
            }
            TerminalEvent::Status(Status::Failed(_)) => self.attach_started_bots(cx),
            TerminalEvent::Status(Status::Disconnected(_)) => {
                if self.panes.get(id).is_some_and(|p| p.closing.is_some()) {
                    self.close_unconfirmed(
                        id,
                        "the connection to the core dropped before it answered",
                        cx,
                    );
                }
                self.schedule_reattach(id, cx);
            }
            // The shell ended and the core says the agent exited: the session is done, so the core
            // is asked to delete it (the tab goes when it says so, like the tab's ×) with no guard,
            // as nothing is left running. The core refuses a deletion from any connection but the
            // one holding the keyboard, so a tab holding it asks over its terminal's connection and
            // waits for the answer as a close does. A tab watching a session another view controls
            // asks nothing: that view settles it, and the deletion closes this tab too. With no
            // keyboard held anywhere the main connection asks. A tab already being closed waits.
            // A bot keeps its session: only the tab goes.
            TerminalEvent::Finished if self.leads_a_bot(id, cx) => self.put_away(id, None, cx),
            TerminalEvent::Finished => {
                let Some(pane) = self.panes.get(id).filter(|p| p.closing.is_none()) else {
                    return;
                };
                match pane.view.clone() {
                    Some(view) if view.read(cx).can_end() => {
                        self.end_over_terminal(id, view, false, cx)
                    }
                    Some(view) if view.read(cx).input_elsewhere() => {}
                    _ => self.sidebar.read(cx).send(Command::DeleteSession {
                        session_id: id.to_string(),
                        stop_sub_sessions: false,
                    }),
                }
            }
            // The core deleted the session: its tab goes, whether this window asked for it, or
            // asked too long ago to be waiting still.
            TerminalEvent::Ended => {
                if self.panes.contains_key(id) {
                    self.close_everywhere(id, cx);
                    self.panes.remove(id);
                    self.notice = None;
                    self.after_change(cx);
                }
            }
            TerminalEvent::EndRefused(reason) => {
                self.close_unconfirmed(id, &format!("the core refused: {reason}"), cx)
            }
            _ => {}
        }
        // `perch.terminals()` reports each terminal's state, read from the window on a change.
        if matches!(event, TerminalEvent::Status(_)) {
            cx.notify();
        }
    }

    /// Close the tabs of sessions the core deleted. A tab out of sight may have no terminal attached
    /// to hear it, so the sidebar's word is what closes it.
    fn close_deleted(&mut self, cx: &mut Context<Self>) {
        let store = &self.sidebar.read(cx).model().store;
        let gone: Vec<String> = self
            .panes
            .keys()
            .filter(|id| store.deleted.contains(id))
            .cloned()
            .collect();
        if gone.is_empty() {
            return;
        }
        for id in &gone {
            self.close_everywhere(id, cx);
            self.panes.remove(id);
        }
        self.notice = None;
        self.after_change(cx);
    }

    /// A tab opened while its bot was stopped was refused, since only Start starts a bot: once the bot runs, its tab
    /// attaches, once for each start. The refusal can come after the sidebar heard of the start. It starts nothing: the
    /// core refuses a bot's agent, or any, that has ended by then.
    fn attach_started_bots(&mut self, cx: &mut Context<Self>) {
        let bots = self.sidebar.read(cx).model().store.saved_bots.iter();
        let running: HashSet<String> = bots
            .flatten()
            .filter(|bot| bot.state.as_deref() == Some("running"))
            .filter_map(|bot| bot.session_id.clone())
            .collect();
        self.running_bots.retain(|id, _| running.contains(id));
        for id in running {
            let view = self.panes.get(&id).and_then(|pane| pane.view.clone());
            let settled = self.running_bots.entry(id).or_default();
            let Some(view) = view.filter(|_| !*settled) else {
                continue;
            };
            *settled = match view.read(cx).status() {
                Status::Live => true,
                Status::Failed(_) => match self.locate.as_ref().map(|at| at()) {
                    Some(Ok(core)) => view.update(cx, |view, cx| view.restart(core, cx)),
                    _ => false,
                },
                _ => false,
            };
        }
    }

    /// Every strip holds its workspace's sessions as the core lists them (`workspaceTabs`):
    /// oldest first, then the core's chat order, in their own slots; files keep theirs. A session
    /// closed here without ending it stays out, and one the core no longer lists leaves once its
    /// list has been read. A session gets a parked pane, which attaches only when its tab is shown.
    fn sync_strips(&mut self, cx: &mut Context<Self>) {
        let store = self.sidebar.read(cx).model().store.clone();
        self.take_shared_tabs(&store);
        let known = store.connected && store.listed;
        if known {
            let listed = |id: &String| store.sessions.iter().any(|s| s.id == *id);
            self.put_away.retain(listed);
            self.ended.retain(listed);
        }
        let (put_away, ended) = (&self.put_away, &self.ended);
        let away = |id: &str| {
            store.deleted.iter().any(|d| d == id) || put_away.contains(id) || ended.contains(id)
        };
        // A session the core lists elsewhere moved; one it does not list is gone, unless it has a
        // terminal here (a session just launched is opened before the core's list holds it) or
        // the core's shared tabs of this workspace hold it (one the core just placed, whose
        // session the list has not caught up with, keeps that place, as on the web).
        let panes = &self.panes;
        let left = |key: &str, id: &str| {
            let listed = store.sessions.iter().any(|s| s.id == id);
            let placed = !store.deleted.iter().any(|d| d == id)
                && store
                    .shared_tabs
                    .get(key)
                    .is_some_and(|t| t.strip.iter().any(|s| s == id));
            known && (listed || (!panes.contains_key(id) && !placed))
        };
        let mut gone = Vec::new();
        let strips = std::iter::once((&self.tabs_of, &mut self.tabs))
            .chain(self.parked.iter_mut().map(|(key, (tabs, _))| (key, tabs)));
        for (key, tabs) in strips {
            if key.is_empty() {
                continue;
            }
            let live = navigation::sessions_of_workspace(&store, key);
            // A sub-session whose lead is listed too is in that lead's stack.
            let in_stack = |id: &str| {
                store
                    .sessions
                    .iter()
                    .find(|s| s.id == id)
                    .and_then(|s| s.parent_session_id.as_ref())
                    .is_some_and(|lead| live.contains(lead))
            };
            gone.extend(tabs.sync_sessions(&live, in_stack, |id| left(key, id), away));
        }
        for id in gone {
            if !self.every_tabs().any(|tabs| tabs.contains(&id)) {
                self.panes.remove(&id);
            }
        }
        let missing: Vec<String> = self
            .every_tabs()
            .flat_map(|tabs| tabs.strip())
            .filter(|id| Tabs::is_session(id) && !self.panes.contains_key(*id))
            .cloned()
            .collect();
        for id in missing {
            if let Some(open) = self.open_for(&id, cx) {
                self.panes.insert(
                    id,
                    Pane {
                        open,
                        view: None,
                        settle: Settle::default(),
                        retry: None,
                        attempts: 0,
                        closing: None,
                        seen: 0,
                        parked: true,
                    },
                );
            }
        }
    }

    /// How session `id` opens: as the sidebar would open it, else (a session it does not list: a
    /// plain terminal, a hidden worktree's) as the core lists it.
    fn open_for(&self, id: &str, cx: &App) -> Option<OpenSession> {
        let sidebar = self.sidebar.read(cx);
        if let Some(open) = sidebar.session_to_open(id) {
            return Some(open);
        }
        let session = sidebar.model().store.sessions.iter().find(|s| s.id == id)?;
        Some(OpenSession {
            host_id: session.host_id.clone(),
            session_id: session.id.clone(),
            title: session.title.clone(),
            provider_id: session.cli_provider_id.clone(),
            blank: session.cli_provider_id.is_none() && !session.cli_started,
            core_url: sidebar.model().core_url.clone(),
        })
    }

    /// The strip's sessions, in its order.
    fn strip_sessions(&self, cx: &App) -> Vec<String> {
        let store = &self.sidebar.read(cx).model().store;
        self.tabs
            .strip()
            .iter()
            .filter(|id| store.sessions.iter().any(|s| s.id == **id))
            .cloned()
            .collect()
    }

    /// A drag in the strip moved a tab (`saveTabStrip`): when the sessions' order changed, that is
    /// the core's chat order too, so the sidebar and every other screen follow. Only this strip's
    /// sessions are written; the rest of the core's list keeps its place.
    fn save_strip(&mut self, before: Vec<String>, cx: &mut Context<Self>) {
        let after = self.strip_sessions(cx);
        if before == after || after.is_empty() {
            return;
        }
        self.sidebar.update(cx, |sidebar, cx| {
            let store = &sidebar.model().store;
            let host = store
                .sessions
                .iter()
                .find(|s| s.id == after[0])
                .map(|s| s.host_id.clone())
                .unwrap_or_else(|| LOCAL.into());
            let live: HashSet<String> = store
                .sessions
                .iter()
                .filter(|s| s.host_id == host)
                .map(|s| s.id.clone())
                .collect();
            let after: Vec<String> = after.into_iter().filter(|id| live.contains(id)).collect();
            let core = store
                .order
                .get(&host)
                .map(|o| o.1.clone())
                .unwrap_or_default();
            let sessions = navigation::write_scope(&core, &after, Some(&live));
            sidebar.set_order(host, None, Some(sessions), cx);
        });
    }

    /// The connection of a terminal dropped. The shell is not known to have ended, so the screen
    /// stays and the window tries to attach to it again, waiting longer between tries up to a
    /// limit for as long as the core is away. A core that is back and says the session is gone
    /// ends the tries with its own reason; nothing is ever started over.
    fn schedule_reattach(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(pane) = self.panes.get_mut(id) else {
            return;
        };
        let delay = reattach_delay(pane.attempts);
        pane.attempts = pane.attempts.saturating_add(1);
        let id = id.to_string();
        pane.retry = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(delay).await;
            let _ = this.update(cx, |this, cx| this.reattach(&id, cx));
        }));
    }

    fn reattach(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(view) = self.panes.get(id).and_then(|pane| pane.view.clone()) else {
            return;
        };
        if !matches!(view.read(cx).status(), Status::Disconnected(_)) {
            return;
        }
        // The core may have restarted at another address: look for it afresh each time.
        match self.locate.as_ref().map(|locate| locate()) {
            Some(Ok(core)) => {
                view.update(cx, |view, cx| view.reattach(core, cx));
            }
            _ => self.schedule_reattach(id, cx),
        }
    }

    fn keymap(&self, cx: &App) -> Keymap {
        let model = self.sidebar.read(cx).model();
        Keymap::new(model.keybindings.clone(), model.keys_file.clone())
    }

    /// The tab whose terminal has the keyboard.
    fn focused_terminal(
        &self,
        window: &Window,
        cx: &App,
    ) -> Option<(String, Entity<TerminalView>)> {
        self.terminals()
            .into_iter()
            .find(|(_, view)| view.focus_handle(cx).is_focused(window))
    }

    /// Tell the sidebar which tab is shown, so it is marked read and highlighted.
    fn after_change(&mut self, cx: &mut Context<Self>) {
        self.quickchat_start = false;
        self.project_home = None;
        self.keep_in_bounds(cx);
        self.note_shown();
        // A file asked of a review is shown once its tab is: a tab opened later starts at the top.
        let shown = self.tabs.shown();
        self.review_focus
            .retain(|workspace, _| shown.contains(&review::review_tab_id(workspace)));
        let target = self.tabs.active().and_then(|id| {
            let open = &self.panes.get(id)?.open;
            Some((
                open.host_id.clone(),
                id.to_string(),
                open.provider_id.clone(),
            ))
        });
        self.sidebar.update(cx, |sidebar, cx| match target {
            Some((host, id, provider)) => sidebar.open(host, id, provider, cx),
            None => sidebar.clear_selection(cx),
        });
        cx.notify();
    }

    /// The shown tab is a visit for Back and Forward.
    fn note_shown(&mut self) {
        if let Some(id) = self.tabs.active() {
            self.history.record(id);
        }
    }

    /// Give the keyboard to the pane the person clicked.
    fn focus_pane(&mut self, id: &str, cx: &mut Context<Self>) {
        // A press on a pane ends a hand-over of the keyboard to a screen that has not answered yet.
        self.cancel_transfer(cx);
        if self.tabs.active() != Some(id) && self.tabs.show(id) {
            self.after_change(cx);
        }
    }

    /// One key press, before the focused terminal sees it. True when it was handled here.
    fn key(&mut self, keystroke: &Keystroke, window: &mut Window, cx: &mut Context<Self>) -> bool {
        // Escape ends a tab drag, or a press a mod follows, with nothing changed.
        if keystroke.key == "escape" && self.drag.as_ref().is_some_and(|d| d.started) {
            self.drag_ended(false, cx);
            return true;
        }
        if keystroke.key == "escape" && self.cancel_follow(cx) {
            return true;
        }
        // A request a screen never answered ends, whether or not the window is drawing.
        self.watch_transfer(cx);
        let keymap = self.keymap(cx);
        // A modal screen has the keyboard. Escape dismisses it, here and not in each mod, and so
        // does the Navigator's own key while the Navigator is up; every other key is the mod's.
        if let Some(top) = self.screens.top_modal() {
            let toggles = top == "navigator"
                && matches!(
                    keymap.resolve(keystroke, KeyContext { typing: true, ..Default::default() }),
                    Some(Hit::Run { name, .. })
                        if matches!(name.as_str(), "global.navigator" | "global.navigatorAlt")
                );
            // A screen that keeps Escape for itself gets it as a key (the settings search clears first).
            if keystroke.key == "escape" && self.screens.takes_escape(top) {
                return false;
            }
            let busy = keystroke.key == "escape" && !self.screens.dismissable(top);
            if (keystroke.key == "escape" && !busy) || toggles {
                self.screen_closed(top, Value::Null, window, cx);
                return true;
            }
            if busy {
                return true;
            }
            return false;
        }
        if keystroke.key == "escape" && self.close_peek(cx) {
            return true;
        }
        // Escape puts a peek away, unless its terminal has the keyboard: then it is the program's.
        if keystroke.key == "escape" && self.peek.is_some() {
            let typing = self
                .peek
                .as_ref()
                .and_then(|id| self.panes.get(id))
                .and_then(|pane| pane.view.as_ref())
                .is_some_and(|view| view.focus_handle(cx).is_focused(window));
            if !typing {
                self.park_peek(cx);
                return true;
            }
        }
        let context = KeyContext {
            in_terminal: self.focused_terminal(window, cx).is_some(),
            typing: self.keyboard_held.is_some(),
            leader: self.leader.is_some(),
            resize: self.resizing.is_some(),
        };
        let Some(hit) = keymap.resolve(keystroke, context) else {
            return false;
        };
        // While the find field holds the keys, copy, paste and the rest act on the field, which
        // is the view's to handle; only reopening the find bar is the window's.
        if let Hit::Run { name, .. } = &hit {
            let finding = name.starts_with("terminal.")
                && name != "terminal.find"
                && self
                    .focused_terminal(window, cx)
                    .is_some_and(|(_, view)| view.read(cx).find_open());
            if finding {
                return false;
            }
        }
        self.notice = None;
        match hit {
            Hit::Run { name, args } => {
                if name == "leader.arm" {
                    self.arm_leader(cx);
                    return true;
                }
                self.leader = None;
                // A key of resize mode arms it afresh, for the next.
                let resizing = name.starts_with("resize.");
                if !resizing {
                    self.resizing = None;
                }
                if let Err(error) = self.run_key(&name, args.as_ref(), window, cx) {
                    self.notice = Some(error);
                    cx.notify();
                }
                if resizing {
                    self.arm_resize(cx);
                }
                true
            }
            Hit::Send(text) => {
                if let Err(error) = self.send(&text, window, cx) {
                    self.notice = Some(error);
                    cx.notify();
                }
                true
            }
            // Where the program wants the real chord, the key goes down to it as any other.
            Hit::Edit(text) => self
                .focused_terminal(window, cx)
                .is_some_and(|(_, view)| view.update(cx, |view, cx| view.send_edit(text, cx))),
            Hit::Terminal => false,
            Hit::Fault(error) => {
                self.notice = Some(format!("keys.json: {error}"));
                cx.notify();
                true
            }
            Hit::LeaderEnded => {
                self.leader = None;
                self.resizing = None;
                cx.notify();
                // Escape ends it quietly; any other key still reaches the program.
                keystroke.key == "escape"
            }
        }
    }

    /// Arm resize mode, or keep it armed for another [`LEADER_TIMEOUT`] (the web's, as its
    /// leader's).
    fn arm_resize(&mut self, cx: &mut Context<Self>) {
        self.resizing = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(LEADER_TIMEOUT).await;
            let _ = this.update(cx, |this, cx| {
                this.resizing = None;
                cx.notify();
            });
        }));
        cx.notify();
    }

    /// Grow (a positive `delta`) or shrink the focused pane by `delta` pixels, in the split as it
    /// was last drawn. Nothing happens before it is drawn, or with no split.
    fn resize_pane(&mut self, delta: f32, cx: &mut Context<Self>) {
        let area = {
            let boxes = self.drop_boxes.borrow();
            self.tabs
                .shown()
                .iter()
                .filter_map(|id| boxes.panes.get(id).copied())
                .reduce(|a, b| a.union(&b))
        };
        if let Some(area) = area {
            let (width, height) = (f32::from(area.size.width), f32::from(area.size.height));
            if self.tabs.resize(delta, width, height) {
                cx.notify();
            }
        }
    }

    /// The absolute path of `path` (relative, `""` for the root) in a workspace on this computer;
    /// refused for a remote workspace or a path that leaves the workspace.
    fn local_entry(
        &self,
        workspace: &str,
        path: &str,
        cx: &App,
    ) -> Result<std::path::PathBuf, String> {
        use std::path::Component;
        let store = &self.sidebar.read(cx).model().store;
        let ws = store
            .workspaces
            .iter()
            .find(|w| w.id == workspace)
            .ok_or_else(|| format!("No workspace {workspace}."))?;
        if ws.host_id != "local" {
            return Err("Only a workspace on this computer can be opened here.".into());
        }
        let relative = std::path::Path::new(path);
        if !relative
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
        {
            return Err("The path must stay inside the workspace.".into());
        }
        Ok(std::path::Path::new(&ws.path).join(relative))
    }

    /// Back (`-1`) or Forward (`1`) to a tab shown before: a session, or a tab still in the strip
    /// (a file, review, page or browser); tabs closed and sessions gone since are passed over.
    fn step_history(&mut self, by: isize, cx: &mut Context<Self>) -> Result<(), String> {
        let sidebar = self.sidebar.read(cx);
        let (panes, tabs) = (&self.panes, &self.tabs);
        let place = self.history.step(by, |id| {
            panes.contains_key(id) || tabs.contains(id) || sidebar.session_to_open(id).is_some()
        });
        match place {
            Some(id) if !self.panes.contains_key(&id) && self.tabs.contains(&id) => {
                if self.tabs.show(&id) {
                    self.after_change(cx);
                }
                Ok(())
            }
            Some(id) => self.show_session(&id, cx),
            None => Ok(()),
        }
    }

    /// The web's leader `w`: the newest session of the next folder, folders (computer and
    /// folder) ordered by their newest session, after the shown session's folder. Nothing with
    /// fewer than two folders.
    fn next_project(&mut self, cx: &mut Context<Self>) -> Result<(), String> {
        let store = &self.sidebar.read(cx).model().store;
        let mut folders: Vec<((&str, &str), &perch_core::protocol::SessionSummary)> = Vec::new();
        for session in &store.sessions {
            let key = (session.host_id.as_str(), session.cwd.as_str());
            match folders.iter_mut().find(|(k, _)| *k == key) {
                Some((_, newest)) if newest.created_at >= session.created_at => {}
                Some((_, newest)) => *newest = session,
                None => folders.push((key, session)),
            }
        }
        if folders.len() < 2 {
            return Ok(());
        }
        folders.sort_by_key(|(_, newest)| std::cmp::Reverse(newest.created_at));
        let shown = self
            .tabs
            .active()
            .and_then(|id| store.sessions.iter().find(|s| s.id == id));
        let at = shown.and_then(|s| {
            folders
                .iter()
                .position(|(k, _)| *k == (s.host_id.as_str(), s.cwd.as_str()))
        });
        let target = folders[at.map_or(0, |at| (at + 1) % folders.len())].1;
        if shown.is_some_and(|s| s.id == target.id) {
            return Ok(());
        }
        let (host, id, provider) = (
            target.host_id.clone(),
            target.id.clone(),
            target.cli_provider_id.clone(),
        );
        self.sidebar
            .update(cx, |sidebar, cx| sidebar.open(host, id, provider, cx));
        Ok(())
    }

    fn arm_leader(&mut self, cx: &mut Context<Self>) {
        self.leader = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(LEADER_TIMEOUT).await;
            let _ = this.update(cx, |this, cx| {
                this.leader = None;
                cx.notify();
            });
        }));
        cx.notify();
    }

    /// Type `text` into the focused terminal, as `send:` in `keys.json` asks. It goes through the
    /// terminal's text input, under the same lease as typing, and never as a paste.
    fn send(
        &mut self,
        text: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let (_, view) = self
            .focused_terminal(window, cx)
            .ok_or("send: types into a terminal, and none has focus.")?;
        view.update(cx, |view, cx| view.send_text(text, cx))
    }

    fn finish(&mut self, result: Result<(), String>, cx: &mut Context<Self>) {
        if let Err(error) = result {
            self.notice = Some(error);
        }
        cx.notify();
    }

    /// A tab's name: the session's title now (a plain terminal is not listed), else the title its
    /// program set, else what it was opened as.
    fn title_of(&self, id: &str, cx: &App) -> String {
        if let Some(title) = self.browser_title(id).or_else(|| self.visual_title(id)) {
            return title;
        }
        if let Some((_, path)) = file_tab(id) {
            return path.rsplit('/').next().unwrap_or(path).to_string();
        }
        if review_tab(id).is_some() {
            return "Changes".into();
        }
        let named = |title: String| Some(title).filter(|t| !t.trim().is_empty());
        let listed = self
            .sidebar
            .read(cx)
            .find_session(id)
            .and_then(|s| named(s.title.clone()));
        let pane = self.panes.get(id);
        let program = pane
            .and_then(|p| p.view.as_ref())
            .and_then(|v| named(v.read(cx).title().to_string()));
        let plain = pane.is_some_and(|p| is_plain(&p.open));
        listed
            .or(program)
            .or_else(|| plain.then(|| "Terminal".to_string()))
            .or_else(|| pane.map(|p| p.open.title.clone()))
            .unwrap_or_else(|| "New session".into())
    }

    /// The command of a key the person pressed: also Stop on agents' bars (`agent.consent.stop`), which nothing else
    /// gives. `run_command` is reached from mods' screens and notifications, so it refuses every `agent.consent.*`.
    pub fn run_key(
        &mut self,
        name: &str,
        args: Option<&Value>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        match self.consent_command(name, cx) {
            Some(done) => done,
            None => self.run_command(name, args, window, cx),
        }
    }

    /// Run a command by its id: a shortcut's (`tabs.next`) or a typed one's (`tab.next`).
    /// `args` is what a typed command takes (`{direction}`, `{index}`, `{name}`, `{id}`).
    pub fn run_command(
        &mut self,
        name: &str,
        args: Option<&Value>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let text = |key: &str| args.and_then(|a| a.get(key)).and_then(Value::as_str);
        let number = |key: &str| {
            args.and_then(|a| a.get(key))
                .and_then(Value::as_f64)
                .filter(|n| n.fract() == 0.0 && *n >= 0.0)
                .map(|n| n as usize)
        };
        let side = || {
            text("direction").and_then(Side::parse).ok_or_else(|| {
                r#"This command needs {direction: "left" | "right" | "up" | "down"}."#.to_string()
            })
        };
        if name.starts_with("agent.consent.") {
            return Err("Only your own key or the card's buttons answer an agent.".into());
        }
        if crate::mods::perch::is_bot_command(name) {
            return Err(crate::mods::perch::BOT_PRESS.into());
        }
        self.sidebar.read(cx).take_refused();
        // A choice made in a peeked sidebar puts it away.
        if matches!(
            name,
            "session.open"
                | "workspace.open"
                | "quickchat.new"
                | "sessions.new"
                | "app.palette"
                | "app.settings"
        ) {
            self.close_peek(cx);
        }
        if let Some(result) = self.browser_command(name, args, window, cx) {
            return result;
        }
        match name {
            "global.navigator" | "global.navigatorAlt" | "app.palette" => {
                self.toggle_palette(window, cx)
            }
            "global.help" | "global.helpPlain" | "app.help" => self.open_keybind_help(cx),
            "global.drawer" => {
                self.chrome.toggle_drawer();
                cx.notify();
            }
            // As the web's Cmd+Shift+T and the sidebar's New session: the launcher, for the
            // sidebar's target.
            // As the web's: set a command's key (`keys` null: back to its default, "": none), kept
            // in the core's settings, which every window follows.
            "key.bind" => {
                let command = text("command").filter(|c| !c.is_empty());
                let keys = args.and_then(|a| a.get("keys")).unwrap_or(&Value::Null);
                let (Some(command), true) = (command, keys.is_null() || keys.is_string()) else {
                    return Err(
                        "key.bind needs {command: <id>, keys: \"cmd+shift+y\" | \"\" | null}."
                            .into(),
                    );
                };
                let keys = keys.as_str();
                if let Some(combo) = keys.filter(|k| !k.is_empty()) {
                    if !crate::keymap::bindable(combo, cfg!(target_os = "macos")) {
                        return Err(format!(
                            "\"{combo}\" cannot be bound: it is reserved or has no modifier."
                        ));
                    }
                }
                let sidebar = self.sidebar.read(cx);
                let mut next = sidebar.model().keybindings.clone();
                match keys {
                    None => next.remove(command),
                    Some(combo) => next.insert(command.to_string(), combo.to_string()),
                };
                sidebar.send(Command::UpdateSettings(json!({ "keybindings": next })));
            }
            // The 9th tab, or the last when there are fewer, as the web's leader 9 (Cmd+9 is
            // always the last).
            "leader.jump9" => self.select(Some(9), cx)?,
            // As the web's leader c: a terminal in the project on screen, with no picker.
            "leader.newSession" => self.sidebar.update(cx, |sidebar, cx| {
                sidebar.launch(perch_core::agent_fleet::TERMINAL_PROVIDER, cx)
            })?,
            "sessions.new" => {
                if !self.screens.has("launcher", cx) {
                    return Err("No mod draws the launcher.".into());
                }
                let target = self.sidebar.update(cx, |sidebar, cx| {
                    sidebar.run_action("sessions.new", cx);
                    sidebar.take_new_session()
                });
                if let Some(target) = target {
                    self.open_launcher(&target, cx);
                }
            }
            "session.start" => {
                let host = text("hostId").unwrap_or(LOCAL).to_string();
                let agent = text("agent")
                    .ok_or("This command needs {agent}.")?
                    .to_string();
                self.start_session(&host, text("cwd").map(str::to_string), &agent, cx)?;
            }
            "session.rename" => {
                let id = text("id").ok_or("This command needs {id}.")?;
                let title = text("name").ok_or(r#"This command needs {name: "…"}."#)?;
                self.sidebar.update(cx, |sidebar, _| {
                    sidebar.send(Command::Rename {
                        session_id: id.to_string(),
                        title: title.trim().to_string(),
                    })
                });
            }
            "session.request_close" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                if self.tabs.contains(&id) {
                    self.close(&id, cx);
                } else {
                    self.close_untabbed(&id, cx)?;
                }
            }
            // The sidebar's actions on what the core keeps: each names its target, and one the
            // core does not know is refused, so a command never acts on another.
            "session.close" => {
                let id = self.known_session(text("id"), cx)?;
                if self.leads_a_bot(&id, cx) {
                    return Err(BOT_STAYS.into());
                }
                // The tab goes when the core says the session is deleted.
                self.sidebar.read(cx).send(Command::DeleteSession {
                    session_id: id,
                    stop_sub_sessions: false,
                });
            }
            "session.move" => {
                let id = self.known_session(text("id"), cx)?;
                let siblings: Vec<String> = args
                    .and_then(|a| a.get("siblings"))
                    .and_then(Value::as_array)
                    .and_then(|list| {
                        list.iter()
                            .map(|v| v.as_str().map(str::to_string))
                            .collect()
                    })
                    .ok_or("This command needs {siblings: [ids…]}.")?;
                let after = args.and_then(|a| a.get("after")) == Some(&Value::Bool(true));
                let store = self.sidebar.read(cx).model().store.clone();
                let host = store
                    .sessions
                    .iter()
                    .find(|s| s.id == id)
                    .map(|s| s.host_id.clone())
                    .unwrap_or_else(|| LOCAL.into());
                let live: HashSet<String> = store
                    .sessions
                    .iter()
                    .filter(|s| s.host_id == host)
                    .map(|s| s.id.clone())
                    .collect();
                let target = self.known_session(text("target"), cx)?;
                if !live.contains(&target) {
                    return Err(format!(
                        "{target} is on another computer, so {id} was not moved."
                    ));
                }
                // Only this computer's sessions go into its order: an unknown id is left out.
                let mut group: Vec<String> =
                    siblings.into_iter().filter(|s| live.contains(s)).collect();
                for extra in [&id, &target] {
                    if !group.contains(extra) {
                        group.push(extra.clone());
                    }
                }
                let core = store
                    .order
                    .get(&host)
                    .map(|o| o.1.clone())
                    .unwrap_or_default();
                let moved = navigation::move_row(&store, &group, &id, &target, after);
                let sessions = navigation::write_scope(&core, &moved, Some(&live));
                self.sidebar.update(cx, |sidebar, cx| {
                    sidebar.set_order(host, None, Some(sessions), cx)
                });
            }
            "project.move" => {
                let store = self.sidebar.read(cx).model().store.clone();
                let project = |key: &str| {
                    let id = text(key).ok_or(format!("This command needs {{{key}}}."))?;
                    store
                        .projects
                        .iter()
                        .find(|p| p.id == id)
                        .cloned()
                        .ok_or(format!("There is no project {id}."))
                };
                let (moved, target) = (project("id")?, project("target")?);
                let after = args.and_then(|a| a.get("after")) == Some(&Value::Bool(true));
                let view = navigation::View {
                    host_id: moved.host_id.clone(),
                    ..Default::default()
                };
                let shown: Vec<String> = navigation::navigation(&store, &view)
                    .projects
                    .into_iter()
                    .map(|p| p.id)
                    .collect();
                let core = store
                    .order
                    .get(&moved.host_id)
                    .map(|o| o.0.clone())
                    .unwrap_or_default();
                let order = navigation::move_beside(&shown, &moved.id, &target.id, after);
                let projects = navigation::write_scope(&core, &order, None);
                self.sidebar.update(cx, |sidebar, cx| {
                    sidebar.set_order(moved.host_id, Some(projects), None, cx)
                });
            }
            "project.close" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                // As the web's: the sidebar asks first, so the command itself needs the answer.
                if args.and_then(|a| a.get("confirmed")) != Some(&Value::Bool(true)) {
                    return Err("This ends the project's agents and shells: pass {confirmed: true} to go ahead.".into());
                }
                self.known_project(&id, cx)?;
                self.sidebar
                    .read(cx)
                    .send(Command::RemoveProject { project_id: id });
            }
            "project.rename" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                self.known_project(&id, cx)?;
                let name = text("name").unwrap_or_default().trim().to_string();
                self.sidebar.read(cx).send(Command::RenameProject {
                    project_id: id,
                    name,
                });
            }
            "project.new" => {
                let folder = text("folder")
                    .ok_or(r#"This command needs {folder: "/path"}."#)?
                    .to_string();
                let host = text("hostId").unwrap_or(LOCAL).to_string();
                let name = text("name").map(str::to_string);
                match args.and_then(|a| a.get("argv")) {
                    None => self.sidebar.read(cx).send(Command::CreateProject {
                        host_id: host,
                        path: folder,
                        name,
                    }),
                    Some(argv) => {
                        let argv = program_in(argv, text("task"))?;
                        self.confirm_project_run(host, folder, name, argv, cx)?;
                    }
                }
            }
            "workspace.open" => {
                let id = self.known_workspace(text("id"), cx)?;
                // Its strip comes back as it was left. What it showed last is shown again, else
                // its newest session, else the workspace's start page.
                let on_screen = self.tabs_of == id;
                self.enter_workspace(&id, cx);
                let store = self.sidebar.read(cx).model().store.clone();
                let is_session = |tab: &String| store.sessions.iter().any(|s| s.id == *tab);
                // The strip holds every session of the workspace; its last one the sidebar can
                // open stands in, as the web's `navigateToWorkspace` does.
                let sidebar = self.sidebar.read(cx);
                let newest = || {
                    self.tabs
                        .strip()
                        .iter()
                        .rev()
                        .find(|tab| is_session(tab) && sidebar.session_to_open(tab).is_some())
                        .cloned()
                };
                // A workspace already on screen shows its newest session; one switched to shows
                // what it showed when it was left.
                let last = if on_screen {
                    newest()
                } else {
                    // (A session the core no longer lists is not a place to go back to.)
                    self.tabs
                        .active()
                        .filter(|tab| tab.contains('\n') || is_session(&tab.to_string()))
                        .map(str::to_string)
                        .or_else(newest)
                };
                match last {
                    Some(tab) if is_session(&tab) => self.show_session(&tab, cx)?,
                    Some(tab) => {
                        self.tabs.show(&tab);
                        self.after_change(cx);
                    }
                    None => {
                        self.run_command(
                            "workspace.focus",
                            Some(&json!({ "id": id })),
                            window,
                            cx,
                        )?;
                        // Its start page: no tab of another workspace stays on screen, and the
                        // window takes the keyboard from the terminal that goes.
                        self.tabs.hide();
                        self.root_focus.focus(window, cx);
                        self.after_change(cx);
                    }
                }
            }
            "workspace.hide" => {
                let id = self.known_workspace(text("id"), cx)?;
                let hidden = args.and_then(|a| a.get("hidden")) != Some(&Value::Bool(false));
                self.sidebar.read(cx).send(Command::HideWorkspace {
                    workspace_id: id,
                    hidden,
                });
            }
            "workspace.restore" => {
                let id = self.known_workspace(text("id"), cx)?;
                self.sidebar
                    .read(cx)
                    .send(Command::RestoreWorkspace { workspace_id: id });
            }
            "workspace.rename" => {
                let id = self.known_workspace(text("id"), cx)?;
                let name = text("name").unwrap_or_default().trim().to_string();
                self.sidebar.read(cx).send(Command::RenameWorkspace {
                    workspace_id: id,
                    name,
                });
            }
            "host.refresh" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                let store = &self.sidebar.read(cx).model().store;
                if id != LOCAL && !store.host_entries.iter().any(|h| h.id == id) {
                    return Err(format!("No host {id}."));
                }
                self.sidebar.read(cx).send(Command::RefreshHost(id));
            }
            "agent.focus" => {
                let id = text("id")
                    .or_else(|| text("terminal"))
                    .ok_or("This command needs {id}.")?
                    .to_string();
                self.show_session(&id, cx)?;
            }
            "pane.unsplit" => {
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.tabs.active().map(str::to_string))
                    .ok_or("There is no tab to take out of a split.")?;
                if !self.tabs.contains(&id) {
                    return Err(format!("No tab {id}."));
                }
                self.tabs.unsplit(&id);
                self.after_change(cx);
            }
            // The SDK's `beginTabDrag`: a press on tab `id`, with where the strip's tabs are.
            "tab.beginDrag" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                if !self.tabs.contains(&id) {
                    return Err(format!("No tab {id}."));
                }
                let coordinate = |key: &str| {
                    args.and_then(|a| a.get(key))
                        .and_then(Value::as_f64)
                        .map(|v| px(v as f32))
                };
                let start = coordinate("x")
                    .zip(coordinate("y"))
                    .map(|(x, y)| point(x, y))
                    .ok_or("This command needs {x, y}.")?;
                // One drag at a time, as the web's.
                if self.drag.is_none() {
                    let spans =
                        tab_drag::spans_from(&args.map_or(Value::Null, |a| a["entries"].clone()));
                    let label = text("label").unwrap_or_default().to_string();
                    let mut drag = TabDrag::new(id, label, start, spans);
                    drag.look = tab_drag::look_from(args.map_or(&Value::Null, |a| &a["look"]));
                    self.drag = Some(drag);
                    cx.notify();
                }
            }
            // The SDK's `beginReorderDrag`: a press a mod's own code drags with, which needs the
            // pointer wherever it goes until the press ends. One at a time, and not beside a tab
            // drag.
            "pointer.follow" => {
                let token = text("token")
                    .ok_or("This command needs {token}.")?
                    .to_string();
                let coordinate = |key: &str| args.and_then(|a| a.get(key)).and_then(Value::as_f64);
                let (x, y) = coordinate("x")
                    .zip(coordinate("y"))
                    .ok_or("This command needs {x, y}.")?;
                if self.follow.is_some() || self.drag.is_some() {
                    return Err("The pointer is already followed for another press.".into());
                }
                // Nothing is forwarded for the press itself: the mod knows where it was.
                let at = point(px(x as f32), px(y as f32));
                self.follow = Some(Follow {
                    token,
                    from: at,
                    at,
                    moved: false,
                });
                // The window follows the pointer from its next draw.
                cx.notify();
            }
            "tab.menu" => {
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.tabs.active().map(str::to_string))
                    .ok_or("There is no tab to open a menu for.")?;
                if !self.tabs.contains(&id) {
                    return Err(format!("No tab {id}."));
                }
                let coordinate = |key: &str| {
                    args.and_then(|a| a.get(key))
                        .and_then(Value::as_f64)
                        .unwrap_or(0.) as f32
                };
                let at = gpui::point(px(coordinate("x")), px(coordinate("y")));
                self.open_tab_menu(&id, at, cx);
            }
            "host.enable" => {
                let id = text("id").ok_or("This command needs {id}.")?;
                let enabled = args
                    .and_then(|a| a.get("enabled"))
                    .and_then(Value::as_bool)
                    .ok_or("This command needs {enabled: true | false}.")?;
                if id == LOCAL {
                    return Err("This computer is always on.".into());
                }
                self.sidebar.update(cx, |sidebar, _| {
                    sidebar.send(Command::SetHostEnabled {
                        host_id: id.to_string(),
                        enabled,
                    })
                });
            }
            // As the web's `newQuickchat`: the Quickchat project's start page, which picks the agent.
            "quickchat.new" | "nests.scratchpad" => {
                let target = self.sidebar.update(cx, |sidebar, cx| {
                    sidebar.run_action("nests.scratchpad", cx);
                    sidebar.take_new_session()
                });
                let Some(chats) = target.and_then(|t| t.project_id) else {
                    // No Quickchat project yet: its start page all the same, as the web's.
                    if let Some((_, perch)) = screens::mods(cx) {
                        perch.unfocus_workspace();
                        perch.flush(cx);
                    }
                    self.enter_workspace("", cx);
                    self.tabs.hide();
                    self.root_focus.focus(window, cx);
                    self.after_change(cx);
                    self.quickchat_start = true;
                    return Ok(());
                };
                let focused = screens::mods(cx)
                    .and_then(|(_, perch)| {
                        let result = perch.run_own("project.focus", &json!({ "id": chats }))?;
                        perch.flush(cx);
                        Some(result)
                    })
                    .ok_or("No mod shows the navigation.")?;
                focused?;
                if let Some(workspace) =
                    screens::mods(cx).and_then(|(_, perch)| perch.shown_place().1)
                {
                    self.enter_workspace(&workspace, cx);
                }
                self.tabs.hide();
                // The terminal that had the keyboard is off screen: the window takes it, so keys
                // (Cmd+T) still reach the commands.
                self.root_focus.focus(window, cx);
                self.after_change(cx);
            }
            // The project's home: the project is shown, no tab stays on screen, and the main area
            // draws `project-home` (its threads by state) instead of the start page.
            "project.home" => {
                let project = text("projectId").ok_or("This command needs {projectId, name}.")?;
                let focused = screens::mods(cx)
                    .and_then(|(_, perch)| {
                        let result = perch.run_own("project.focus", &json!({ "id": project }))?;
                        perch.flush(cx);
                        Some(result)
                    })
                    .ok_or("No mod shows the navigation.")?;
                focused?;
                self.tabs.hide();
                self.root_focus.focus(window, cx);
                self.after_change(cx);
                let name = text("name").unwrap_or(project);
                self.project_home = Some(json!({ "projectId": project, "name": name }));
            }
            // As the web's: a previewed file's tab is kept (a tab that is not a preview stays as
            // it is), whichever tab is named.
            "tab.pin" => {
                let id = text("id").ok_or("This command needs {id}.")?;
                if !self.tabs.contains(id) {
                    return Err(format!("No tab {id}."));
                }
                if self.tabs.pin(id) {
                    cx.notify();
                }
            }
            "workspace.files" => {
                let id = self.known_workspace(text("id"), cx)?;
                self.show_files(&id, cx);
            }
            // The drawer's Git tab on that workspace (while no tab on screen names one).
            "workspace.git" => {
                let id = self.known_workspace(text("id"), cx)?;
                self.explorer_workspace = Some(id);
                self.chrome.set_tools(Some(shell::Tools::Git));
                cx.notify();
            }
            // New browser is `browsing`'s.
            "file.open" => {
                let workspace =
                    text("workspaceId").ok_or("This command needs {workspaceId, path}.")?;
                let path = text("path").ok_or("This command needs {workspaceId, path}.")?;
                let preview = args.and_then(|a| a["preview"].as_bool()).unwrap_or(false);
                self.open_file(workspace, path, preview, cx);
            }
            "visual.open" => {
                let (Some(workspace), Some(id)) = (text("workspaceId"), text("id")) else {
                    return Err("This command needs {workspaceId, id}.".into());
                };
                let (workspace, id) = (workspace.to_string(), id.to_string());
                let title = text("title").unwrap_or_default().to_string();
                let beside = text("sessionId").map(str::to_string);
                self.open_visual(&workspace, &id, &title, beside.as_deref(), cx);
            }
            "review.open" => {
                let workspace = text("workspaceId").ok_or("This command needs {workspaceId}.")?;
                let workspace = workspace.to_string();
                self.open_review(&workspace, cx);
            }
            "files.extract" => {
                let (Some(workspace), Some(path)) = (text("workspaceId"), text("path")) else {
                    return Err("This command needs {workspaceId, path}.".into());
                };
                let (workspace, path) = (workspace.to_string(), path.to_string());
                self.with_files(|store, _| store.extract_archive(&workspace, &path), cx);
            }
            "files.openDefault" | "files.reveal" => {
                let (Some(workspace), Some(path)) = (text("workspaceId"), text("path")) else {
                    return Err("This command needs {workspaceId, path}.".into());
                };
                let full = self.local_entry(workspace, path, cx)?;
                crate::handoff::open_path(&full, name == "files.reveal")
                    .map_err(|e| e.to_string())?;
            }
            "tabs.keepOpen" => {
                if let Some(id) = self.tabs.active().map(str::to_string) {
                    if self.tabs.pin(&id) {
                        cx.notify();
                    }
                }
            }
            "link.open" => {
                let url = text("url").ok_or("This command needs {url}.")?;
                if !crate::handoff::is_web_link(url) {
                    return Err("Only an http or https link can be opened.".into());
                }
                let flag = |name: &str| {
                    (args.and_then(|a| a.get(name)).and_then(Value::as_bool)).unwrap_or(false)
                };
                // `external`: a link that leaves Perch whatever Settings say (a Settings screen's own links).
                if flag("external") {
                    (self.opener)(&Target::Url(url.to_string()));
                } else {
                    self.open_web_link(url, flag("shift"), flag("meta") || flag("ctrl"), cx);
                }
            }
            "overlay.close" => {
                if let Some(top) = self.screens.top_modal() {
                    self.screen_closed(top, Value::Null, window, cx);
                } else {
                    return Err("Nothing is open to close.".into());
                }
            }
            "session.open" => {
                let session = text("id").ok_or("This command needs {id}.")?.to_string();
                let (host, provider) = self
                    .sidebar
                    .read(cx)
                    .model()
                    .store
                    .sessions
                    .iter()
                    .find(|s| s.id == session)
                    .map(|s| (s.host_id.clone(), s.cli_provider_id.clone()))
                    .ok_or_else(|| format!("No session {session}."))?;
                self.sidebar
                    .update(cx, |sidebar, cx| sidebar.open(host, session, provider, cx));
            }
            // The web's leader W and New workspace: the shown project's worktree menu. A folder
            // that is not a git repo has no menu, so the request is left for none to take.
            "leader.resize" => self.arm_resize(cx),
            "resize.left" | "resize.down" | "leader.shrink" => self.resize_pane(-RESIZE_STEP, cx),
            "resize.up" | "resize.right" | "leader.grow" => self.resize_pane(RESIZE_STEP, cx),
            "nav.back" => self.step_history(-1, cx)?,
            "nav.forward" => self.step_history(1, cx)?,
            "leader.nextProject" => self.next_project(cx)?,
            // The web's Cmd+O: the sidebar's Add project form, which picks the folder.
            "nests.addBirdhouse" => self.ask_add_project(cx)?,
            "leader.worktree" | "nests.new" => {
                if let Some(key) = self.active_repo_key(cx) {
                    self.request_worktree_menu(key, None, name == "nests.new", cx);
                }
            }
            // Only asks: the menu confirms and guards the removal, as the web's does.
            "worktree.remove" => {
                let id = text("id").ok_or("This command needs {id}.")?;
                let model = self.sidebar.read(cx).model();
                let store = &model.store;
                let workspace = store
                    .workspaces
                    .iter()
                    .find(|w| w.id == id)
                    .ok_or_else(|| format!("No workspace {id}."))?;
                let key = store
                    .projects
                    .iter()
                    .find(|p| p.id == workspace.project_id)
                    .and_then(|p| Some((p.host_id.clone(), p.repo_path.clone()?)))
                    .filter(|(_, repo)| !repo.is_empty() && workspace.parent_workspace_id.is_some())
                    .map(|(host, repo)| format!("{host}:{repo}"))
                    .ok_or("Only a linked worktree of a git project can be deleted.")?;
                let mut remove = json!({ "path": workspace.path });
                if let Some(branch) = workspace.branch.as_deref().filter(|b| !b.is_empty()) {
                    remove["branch"] = json!(branch);
                }
                self.request_worktree_menu(key, Some(remove), false, cx);
            }
            "worktree.cancel" | "worktree.retry" | "worktree.dismiss" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                let sidebar = self.sidebar.read(cx);
                if !sidebar
                    .model()
                    .store
                    .worktree_jobs
                    .iter()
                    .any(|j| j.job_id == id)
                {
                    return Err(format!("There is no worktree job {id}."));
                }
                let verb = match name {
                    "worktree.cancel" => "cancel",
                    "worktree.retry" => "retry",
                    _ => "dismiss",
                };
                sidebar.send(Command::WorktreeJob { verb, job_id: id });
            }
            // The web pins the folder as the active project and leaves the shown session; here
            // the active folder is the shown session's, so the folder's newest session is shown.
            "folder.select" => {
                let cwd = text("cwd")
                    .filter(|c| !c.is_empty())
                    .ok_or(r#"This command needs {cwd: "/path"}."#)?
                    .to_string();
                let host = match text("host") {
                    Some(host) => host.to_string(),
                    None => screens::mods(cx)
                        .map_or_else(|| LOCAL.to_string(), |(_, perch)| perch.shown_place().0),
                };
                let session = self
                    .sidebar
                    .read(cx)
                    .model()
                    .store
                    .sessions
                    .iter()
                    .filter(|s| s.host_id == host && s.cwd == cwd)
                    .max_by_key(|s| s.created_at)
                    .map(|s| (s.id.clone(), s.cli_provider_id.clone()))
                    .ok_or_else(|| format!("No sessions in {cwd} on {host}."))?;
                self.sidebar.update(cx, |sidebar, cx| {
                    sidebar.open(host, session.0, session.1, cx)
                });
            }
            "notification.open" | "notification.dismiss" => {
                let id = text("id").ok_or("This command needs {id}.")?;
                let at = self
                    .notifications
                    .iter()
                    .position(|n| n.id == id)
                    .ok_or_else(|| format!("No notification {id}."))?;
                let note = self.notifications.remove(at);
                cx.notify();
                // As the web: its action if it has one, else the session it is about.
                if name == "notification.open" {
                    match note.notice.and_then(|n| n.action) {
                        Some((command, args)) => {
                            self.run_command(&command, args.as_ref(), window, cx)?
                        }
                        None if note.heard.alert != Alert::Usage => {
                            self.show_session(&note.heard.session_id, cx)?
                        }
                        None => {}
                    }
                }
            }
            // The web's Settings page (`page` lands on a section); the same key closes it.
            "global.settings" | "app.settings" => {
                // Asked for a bot, it opens there also from Settings itself.
                let bot = text("bot").map(str::to_string);
                let open = self.screens.is_open("settings");
                if open {
                    self.screen_closed("settings", Value::Null, window, cx);
                }
                if !open || bot.is_some() {
                    let page = if bot.is_some() {
                        Some("bots")
                    } else {
                        text("page")
                    };
                    let props = json!({ "page": page, "bot": bot });
                    self.open_screen("settings", props, None, None, cx);
                }
            }
            "global.storage" => {
                if !self.screens.is_open("storage") {
                    if self.screens.is_open("settings") {
                        self.screen_closed("settings", Value::Null, window, cx);
                    }
                    self.open_screen("storage", json!({}), None, None, cx);
                }
            }
            "workspace.pin" => {
                // Bare, it flips the current workspace; with arguments it is the web's, which
                // pins unless `pinned` is false.
                let pinned = args.map(|a| a.get("pinned").and_then(Value::as_bool) != Some(false));
                self.sidebar.read(cx).pin_workspace(text("id"), pinned)?;
            }
            "terminal.show" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                self.show_session(&id, cx)?;
            }
            "terminal.peek" => {
                let id = text("id").ok_or("This command needs {id}.")?.to_string();
                self.toggle_peek(&id, cx)?;
            }
            "terminal.keep" => {
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.peek.clone())
                    .ok_or("This command needs {id}.")?;
                self.show_session(&id, cx)?;
            }
            "terminal.park" => {
                if !self.park_peek(cx) {
                    return Err(
                        "There is no peek to put away; a session's tab stays until it is closed."
                            .into(),
                    );
                }
            }
            "view.zoomIn" | "view.zoomInShift" | "app.zoom_in" => self.zoom_to(self.zoom.in_(), cx),
            "view.zoomOut" | "app.zoom_out" => self.zoom_to(self.zoom.out(), cx),
            "view.zoomReset" | "app.zoom_reset" => self.zoom_to(self.zoom.reset(), cx),
            "usage.get" => {
                let force = args.and_then(|a| a.get("force")).and_then(Value::as_bool);
                let force = force.unwrap_or(false);
                self.sidebar
                    .update(cx, |sidebar, _| sidebar.send(Command::UsageGet { force }));
            }
            "usage.redeemReset" => {
                let account_id = text("accountId").ok_or("This command needs {accountId}.")?;
                let account_id = account_id.to_string();
                self.sidebar.update(cx, |sidebar, _| {
                    sidebar.send(Command::UsageRedeemReset { account_id })
                });
            }
            // As the web's Cmd+T: the tab strip opens its New session menu at its "+", for the
            // shown workspace, with a session open or not.
            "tabs.new" | "tab.new" => {
                if !self.screens.has("tabs", cx) {
                    return Err("No mod draws the tab strip.".into());
                }
                self.new_tab_asks += 1;
                cx.notify();
            }
            "tabs.next" | "tab.next" => {
                let shown = self.drawn_strip(cx);
                self.tabs.step(1, &shown);
                self.after_change(cx);
            }
            "tabs.prev" | "tab.prev" => {
                let shown = self.drawn_strip(cx);
                self.tabs.step(-1, &shown);
                self.after_change(cx);
            }
            "tabs.last" => self.select(None, cx)?,
            "tab.select" => match (number("index"), text("id")) {
                (Some(index), _) => self.select(Some(index), cx)?,
                (None, Some(id)) => {
                    if !self.tabs.show(id) {
                        return Err(format!("No tab {id}."));
                    }
                    self.after_change(cx);
                }
                _ => return Err("This command needs {index} or {id}.".into()),
            },
            "tabs.close" | "tab.close" | "pane.close" => {
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.tabs.active().map(str::to_string))
                    .ok_or("There is no tab to close.")?;
                if !self.tabs.contains(&id) {
                    return Err(format!("No tab {id}."));
                }
                self.close(&id, cx);
            }
            "tab.rename" => {
                let title = text("name").ok_or(r#"This command needs {name: "…"}."#)?;
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.tabs.active().map(str::to_string))
                    .ok_or("There is no tab to rename.")?;
                self.sidebar.update(cx, |sidebar, _| {
                    sidebar.send(Command::Rename {
                        session_id: id,
                        title: title.trim().to_string(),
                    })
                });
            }
            "tab.move" => {
                let index = number("index").ok_or("This command needs {index}.")?;
                let id = text("id")
                    .map(str::to_string)
                    .or_else(|| self.tabs.active().map(str::to_string))
                    .ok_or("There is no tab to move.")?;
                let before = self.strip_sessions(cx);
                if !self.tabs.move_tab(&id, index) {
                    return Err(format!(
                        "This command needs {{index: 1-{}}}.",
                        self.tabs.strip().len()
                    ));
                }
                self.save_strip(before, cx);
            }
            "panes.splitRight" => self.split(Side::Right, cx)?,
            "panes.splitDown" => self.split(Side::Down, cx)?,
            "pane.split" => match side()? {
                s @ (Side::Right | Side::Down) => self.split(s, cx)?,
                _ => return Err(r#"{direction} is "right" or "down"."#.into()),
            },
            "focus.region.next" => self.move_region(true, window, cx),
            "focus.region.prev" => self.move_region(false, window, cx),
            // A screen's keyboard left it (its tab order ended, it has no stop, or Escape): where it goes next.
            "focus.region.leave" => {
                let from = text("from").ok_or("This command needs {from}.")?;
                let load = args.and_then(|a| a["load"].as_u64()).unwrap_or(0);
                self.leave_region(
                    from,
                    load,
                    text("dir").unwrap_or("next"),
                    number("hops").unwrap_or(0),
                    window,
                    cx,
                );
            }
            "panes.next" => {
                self.tabs.cycle(1);
                self.after_change(cx);
            }
            "panes.prev" => {
                self.tabs.cycle(-1);
                self.after_change(cx);
            }
            "panes.zoom" | "pane.zoom" => {
                self.tabs.zoom();
                cx.notify();
            }
            "panes.focus.left" => self.go(Side::Left, cx),
            "panes.focus.right" => self.go(Side::Right, cx),
            "panes.focus.up" => self.go(Side::Up, cx),
            "panes.focus.down" => self.go(Side::Down, cx),
            "pane.go" => self.go(side()?, cx),
            "pane.focus" => {
                let id = text("pane").ok_or("This command needs {pane}.")?;
                if !self.tabs.show(id) {
                    return Err(format!("No pane {id}."));
                }
                self.after_change(cx);
            }
            "pane.swap" => {
                self.tabs.swap_side(side()?);
                cx.notify();
            }
            "pane.swapNext" => {
                self.tabs.swap_next();
                cx.notify();
            }
            "terminal.takeBackAll" => self.take_back_all(cx)?,
            // The agent-control screen's Retry CLI and Resume agent: the agent of tab `id` starts
            // again, only after the core said its attach failed or it was put to sleep. A drop is
            // never started over (the window reattaches it instead).
            "terminal.restart" => {
                let view = self.terminal_named(text("id"))?;
                let core = self
                    .locate
                    .as_ref()
                    .ok_or("There is no core to start the agent on.")?()
                .map_err(|error| format!("The core is not reachable: {error:#}"))?;
                if !view.update(cx, |view, cx| view.restart(core, cx)) {
                    return Err("That terminal's agent has not ended or failed to start.".into());
                }
            }
            // The find bar's own (`terminal-search`): the query it holds, find again, close.
            "terminal.findQuery"
            | "terminal.findNext"
            | "terminal.findPrevious"
            | "terminal.findClose" => {
                let view = self.terminal_named(text("id"))?;
                view.update(cx, |view, cx| match name {
                    "terminal.findQuery" => {
                        view.set_find_query(text("query").unwrap_or_default(), cx);
                    }
                    "terminal.findNext" => {
                        view.find_next(cx);
                    }
                    "terminal.findPrevious" => {
                        view.find_previous(cx);
                    }
                    _ => view.close_find(cx),
                });
            }
            _ if name.starts_with("terminal.") => self.terminal_command(name, args, cx)?,
            _ if name.starts_with("tabs.jump") => {
                let n = name["tabs.jump".len()..].parse().ok();
                self.select(Some(n.ok_or_else(|| format!("No command {name}."))?), cx)?;
            }
            _ => {
                // The sidebar's view settings (`sidebar.organize`, `project.fold`, ...) are the
                // `perch` module's, which the sidebar mod reads.
                let own = screens::mods(cx).and_then(|(_, perch)| {
                    let result = perch.run_own(name, args.unwrap_or(&Value::Null))?;
                    perch.flush(cx);
                    Some(result)
                });
                match own {
                    Some(result) => {
                        result?;
                        // The core keeps the theme, for every screen.
                        if name == "app.theme" {
                            let theme = json!({ "theme": text("name") });
                            self.sidebar.read(cx).send(Command::UpdateSettings(theme));
                        }
                    }
                    None => {
                        let (handled, landing) = self.sidebar.update(cx, |sidebar, cx| {
                            (sidebar.run_action(name, cx), sidebar.take_workspace())
                        });
                        if !handled {
                            return Err(format!("No command {name}."));
                        }
                        // A workspace key lands where a click on its row does: `workspace.open`
                        // decides what it shows. A project shown as one place names its checkout.
                        if let Some(place) = landing {
                            let store = self.sidebar.read(cx).model().store.clone();
                            let id = if store.workspaces.iter().any(|w| w.id == place) {
                                Some(place)
                            } else {
                                crate::sidebar::navigation::landing_workspace(&store, &place, None)
                                    .map(|(id, _)| id)
                            };
                            if let Some(id) = id {
                                self.run_command(
                                    "workspace.open",
                                    Some(&json!({ "id": id })),
                                    window,
                                    cx,
                                )?;
                            }
                        }
                    }
                }
            }
        }
        let _ = window;
        // What it would have changed in the core was not sent: the core is away.
        if self.sidebar.read(cx).take_refused() {
            return Err(crate::client::NOT_CONNECTED.into());
        }
        Ok(())
    }

    /// The keybind help (`stock:keybind-help`), as the web opens it: once, until it is closed.
    fn open_keybind_help(&mut self, cx: &mut Context<Self>) {
        if self.screens.is_open("keybind-help") {
            return;
        }
        if self.screens.has("keybind-help", cx) {
            self.open_screen("keybind-help", json!({ "open": true }), None, None, cx);
            return;
        }
        self.notice = Some(
            "No mod draws the keybind help. The stock one is restored when the app starts.".into(),
        );
        cx.notify();
    }

    fn toggle_palette(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.screens.is_open("navigator") {
            self.screen_closed("navigator", Value::Null, window, cx);
            return;
        }
        if self.screens.has("navigator", cx) {
            let props = self.navigator_props(cx);
            let workspace = props["workspace"]["id"].as_str().map(str::to_string);
            self.open_screen(
                "navigator",
                props,
                None,
                Some(Box::new(move |this, result, window, cx| {
                    let outcome = this.navigator_result(&result, workspace.as_deref(), window, cx);
                    this.finish(outcome, cx);
                })),
                cx,
            );
            return;
        }
        self.notice = Some(
            "No mod draws the Navigator. The stock one is restored when the app starts.".into(),
        );
        cx.notify();
    }

    /// The tab at `index` (1 is first), or the last one.
    fn select(&mut self, index: Option<usize>, cx: &mut Context<Self>) -> Result<(), String> {
        let shown = self.drawn_strip(cx);
        if !self.tabs.jump(index, &shown) {
            return Err("There are no tabs.".into());
        }
        self.after_change(cx);
        Ok(())
    }

    fn go(&mut self, side: Side, cx: &mut Context<Self>) {
        if self.tabs.go(side) {
            self.after_change(cx);
        }
    }

    /// Split the focused tab: start a terminal on this computer and show it beside it once the
    /// core has opened it.
    fn split(&mut self, side: Side, cx: &mut Context<Self>) -> Result<(), String> {
        if self.tabs.active().is_none() {
            return Err("Open a session first.".into());
        }
        if !self.tabs.has_room() {
            return Err("A split holds at most four panes.".into());
        }
        if self
            .pending_split
            .is_some_and(|(_, at)| at.elapsed() < SPLIT_WAIT)
        {
            return Err("A split is already starting.".into());
        }
        let provider = perch_core::agent_fleet::TERMINAL_PROVIDER;
        self.sidebar
            .update(cx, |sidebar, cx| sidebar.launch_beside(provider, cx))?;
        self.pending_split = Some((side, Instant::now()));
        Ok(())
    }

    /// Close a tab, which ends its session as in the web (`requestCloseSession`). A tab that only
    /// watches a session another view controls just leaves the view. An agent's tab asks first
    /// while Settings > Warn before closing an agent is on (it is until the core says otherwise),
    /// with the web's close guard drawn by the `confirm` screen (`CloseGuardProps`): stop for
    /// everyone ends it (and may turn the warning off) and cancel keeps it. A lead with
    /// sub-sessions always asks, warning or not, whether they stop with it ("Close all
    /// sub-sessions") or keep running as ordinary sessions (the default).
    /// With no mod to ask through it is not ended. Everything else is ended at once. Ending asks the core to delete the session over the terminal's own
    /// connection, the one that holds the keyboard, because the core refuses to end a session
    /// another connection controls; the tab goes only when the core confirms it is deleted. If
    /// the core refuses, does not answer in time, or the connection drops, the tab stays and says
    /// the session is still running: an unconfirmed end is never taken for an end. The core
    /// deleting the session later still closes the tab, whatever the wait said. A bot's tab just goes: the
    /// bot keeps its session, and its Stop ends the agent. A tab with no
    /// attached terminal has no connection to ask over, so the main connection asks for it instead
    /// (as the web's `session.delete`), through the same guard; the tab goes when the core deletes.
    fn close(&mut self, id: &str, cx: &mut Context<Self>) {
        if is_browser_tab(id) {
            return self.close_browser_tab(id, cx);
        }
        if crate::browser::visual::is_visual_tab(id) {
            return self.close_visual_tab(id, cx);
        }
        // A file's tab just goes: its draft stays in the core's buffer, as the web's does. A review
        // tab keeps nothing of its own: its comments are the core's.
        if file_tab(id).is_some() || review_tab(id).is_some() {
            self.close_tab(id, cx);
            self.after_change(cx);
            return;
        }
        let Some(pane) = self.panes.get(id) else {
            return;
        };
        if pane.closing.is_some() {
            return;
        }
        if self.leads_a_bot(id, cx) {
            return self.put_away(id, Some("This does not stop the bot."), cx);
        }
        let open = pane.open.clone();
        let view = pane.view.clone();
        let watching = view.as_ref().is_some_and(|view| view.read(cx).watching());
        let can_end = view.as_ref().is_some_and(|view| view.read(cx).can_end());
        if watching {
            self.put_away(
                id,
                Some("Another view controls this session, so it keeps running."),
                cx,
            );
            return;
        }
        if !can_end {
            // This view has no connection that may end the session (it never attached, the core
            // went away, or the shell has exited): the web's `requestCloseSession` asks the core
            // to delete it over its own connection, so this does too, through the close guard
            // for an agent. A session the core no longer lists has nothing to delete.
            if self.close_untabbed(id, cx).is_err() {
                self.put_away(id, Some("The core no longer lists it."), cx);
            }
            return;
        }
        let armed = self.armed_close.take().filter(|(armed, _)| armed == id);
        let stop_sub_sessions = armed.as_ref().is_some_and(|(_, stop)| *stop);
        if armed.is_none() && self.warns_before_ending(&open, cx) {
            if !self.screens.has("confirm", cx) {
                self.notice = Some(
                    "No mod draws the confirmation, so the agent was not stopped. The stock one is \
                     restored when the app starts."
                        .into(),
                );
                cx.notify();
                return;
            }
            let target = id.to_string();
            let label = self.title_of(id, cx);
            let subs = self.sub_sessions_of(id, cx);
            self.open_screen(
                "confirm",
                guard_props(id, &label, subs),
                None,
                Some(Box::new(move |this, result, _, cx| {
                    if result.get("confirmed").and_then(Value::as_bool) == Some(true) {
                        if result.get("never").and_then(Value::as_bool) == Some(true) {
                            this.change(Change::WarnCloseAgent(false), cx);
                        }
                        let stop = result.get("stopSubSessions").and_then(Value::as_bool);
                        this.armed_close = Some((target.clone(), stop == Some(true)));
                        this.close(&target, cx);
                    }
                })),
                cx,
            );
            return;
        }
        if let Some(view) = view {
            self.end_over_terminal(id, view, stop_sub_sessions, cx);
        }
        self.notice = Some("Ending the session\u{2026}".into());
        cx.notify();
    }

    /// Ask the core to end session `id` over `view`'s own connection, which holds the keyboard,
    /// and wait for its answer: the tab goes on [`TerminalEvent::Ended`]; a refusal, a dropped
    /// connection or no answer in time leaves it open, saying the session is still running.
    fn end_over_terminal(
        &mut self,
        id: &str,
        view: Entity<TerminalView>,
        stop_sub_sessions: bool,
        cx: &mut Context<Self>,
    ) {
        let task = cx.spawn({
            let id = id.to_string();
            async move |this, cx| {
                cx.background_executor().timer(END_WAIT).await;
                let _ = this.update(cx, |this, cx| {
                    this.close_unconfirmed(&id, "the core did not answer in time", cx)
                });
            }
        });
        view.update(cx, |view, _| view.end(stop_sub_sessions));
        if let Some(pane) = self.panes.get_mut(id) {
            pane.closing = Some(task);
        }
    }

    /// `project.new` with `argv`, from a mod, a key or `perch mod do`: installing a mod is not a
    /// person's intent to run a program (DECISIONS 2026-11-28, as Orca's plugins get no way to start
    /// one), so the window's own Run question (`run_ask`) asks the person first, about the folder as
    /// the core resolves it (`~` expanded, links resolved): the one then added and run in. A cancel
    /// adds and runs nothing.
    fn confirm_project_run(
        &mut self,
        host: String,
        folder: String,
        name: Option<String>,
        argv: Vec<String>,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        self.run_refusal(&host, cx)?;
        let program = json!({ "argv": argv });
        self.ask_run(
            json!({ "folder": folder, "argv": argv }),
            // The core's real path, as it answered: the folder added, and the one run in.
            move |this, request_id, folder, cx| {
                if let Err(error) =
                    this.new_project_running(request_id, host, folder, name, program, cx)
                {
                    this.notice = Some(error);
                    cx.notify();
                }
            },
            cx,
        );
        Ok(())
    }

    /// Why a program cannot be run on `host` now, if it cannot.
    fn run_refusal(&self, host: &str, cx: &App) -> Result<(), String> {
        let model = self.sidebar.read(cx).model();
        let can_run = model
            .store
            .local_capabilities
            .iter()
            .any(|c| c == "workspace.run.v2");
        if host != LOCAL || !model.connected || !can_run {
            return Err("Run needs a connected local workspace and an updated core.".into());
        }
        Ok(())
    }

    /// A file a terminal's link names on this computer opens inside Perch, as Orca and VS Code open
    /// a terminal's file link: a file of a local workspace in its file tab, whose editor or preview
    /// shows any kind and runs nothing. A folder, or a file outside every workspace, is shown in
    /// Finder (the opener's `open -R`), which launches nothing either. No link reaches a file's
    /// default app.
    fn open_link_file(&mut self, path: &std::path::Path, cx: &mut Context<Self>) {
        let real = path.canonicalize().ok().filter(|real| real.is_file());
        let store = &self.sidebar.read(cx).model().store;
        // The innermost workspace holding it (a worktree may sit inside its repository's folder).
        // ponytail: canonicalizes every local workspace's folder per click; fine for tens of them.
        let found = real.and_then(|real| {
            store
                .workspaces
                .iter()
                .filter(|w| w.host_id == LOCAL)
                .filter_map(|w| {
                    let root = std::path::Path::new(&w.path).canonicalize().ok()?;
                    let inside = real.strip_prefix(&root).ok()?.to_str()?.to_string();
                    Some((root.components().count(), w.id.clone(), inside))
                })
                .max_by_key(|(depth, ..)| *depth)
        });
        match found {
            Some((_, workspace, inside)) if !inside.is_empty() => {
                self.open_file(&workspace, &inside, true, cx)
            }
            _ => (self.opener)(&Target::File(path.to_path_buf())),
        }
    }

    /// The web's `project.new` with `argv`, once the person confirmed it: add `folder` (the real
    /// path they were shown) as a project on this computer, show it, then confirm the Run the core
    /// holds as `request_id` in the project's workspace at that folder (`workspace.run`, which the
    /// core refuses unless that workspace is the very folder asked about) and show it once the core
    /// lists it. Each step waits for the core's answer; a refusal, or no answer, stops there and says
    /// so. Nothing is retried.
    fn new_project_running(
        &mut self,
        request_id: String,
        host: String,
        folder: String,
        name: Option<String>,
        program: Value,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        // The core may have gone, or changed, while the person was asked.
        self.run_refusal(&host, cx)?;
        let store = &self.sidebar.read(cx).model().store;
        let known: HashSet<String> = store.projects.iter().map(|p| p.id.clone()).collect();
        let (reply, answer) = futures::channel::oneshot::channel();
        self.sidebar.read(cx).send(Command::AddProject {
            host_id: host.clone(),
            path: folder.clone(),
            name,
            reply,
        });
        cx.spawn(async move |this, cx| {
            let failed = |why: String| format!("{why}: {folder} was not started.");
            let added = match answer.await {
                Ok(Ok(_)) => Ok(()),
                Ok(Err(error)) => Err(failed(error)),
                Err(_) => Err(failed("The core did not answer".into())),
            };
            // The project at the folder on this computer, as the web finds it, and its workspace,
            // waited for up to 10 s: the add's answer and the listing that shows the project come
            // apart. Another project listed meanwhile is never taken for it.
            let unlisted = || failed("The core added the project but has not listed it or its workspace".into());
            let tries = if added.is_ok() { 100 } else { 0 };
            // The core lists the folder by its real path: the one confirmed.
            let listed_at = folder.clone();
            let mut workspace = added.and_then(|()| Err(unlisted()));
            for _ in 0..tries {
                let found = this.update(cx, |this, cx| {
                    let store = this.sidebar.read(cx).model().store.clone();
                    let at_folder =
                        |p: &&perch_core::protocol::ProjectSummary| p.host_id == host && p.path == listed_at;
                    let created = store
                        .projects
                        .iter()
                        .filter(at_folder)
                        .find(|p| !known.contains(&p.id))
                        .or_else(|| store.projects.iter().find(at_folder))?;
                    // The project's workspace at the folder, never the one focus lands on (a
                    // pinned worktree of it sorts first).
                    let landing = store
                        .workspaces
                        .iter()
                        .find(|w| w.project_id == created.id && w.host_id == host && w.path == listed_at)?
                        .id
                        .clone();
                    if let Some((_, perch)) = screens::mods(cx) {
                        if let Some(Err(error)) =
                            perch.run_own("project.focus", &json!({ "id": created.id }))
                        {
                            return Some(Err(failed(error)));
                        }
                        perch.flush(cx);
                    }
                    Some(Ok(landing))
                });
                match found {
                    Err(_) => return,
                    Ok(Some(result)) => {
                        workspace = result;
                        break;
                    }
                    Ok(None) => cx.background_executor().timer(Duration::from_millis(100)).await,
                }
            }
            let started = match workspace {
                Ok(workspace) => {
                    let mut frame = program;
                    frame["type"] = json!("workspace.run");
                    frame["requestId"] = json!(request_id);
                    frame["workspaceId"] = json!(workspace);
                    let asked = this.update(cx, |this, cx| this.ask(frame, cx));
                    match asked {
                        Ok(answer) => match answer.await {
                            Ok(Ok(started)) => started["sessionId"]
                                .as_str()
                                .map(str::to_string)
                                .ok_or_else(|| failed("The core did not say which terminal".into())),
                            Ok(Err(error)) => Err(failed(error)),
                            Err(_) => Err(failed(
                                "The run's outcome is unknown; check the workspace's terminals before running again".into(),
                            )),
                        },
                        Err(_) => return,
                    }
                }
                Err(error) => Err(error),
            };
            let session = match started {
                Ok(session) => session,
                Err(error) => {
                    let _ = this.update(cx, |this, cx| {
                        this.notice = Some(error);
                        cx.notify();
                    });
                    return;
                }
            };
            Self::show_when_listed(&this, &session, cx).await;
        })
        .detach();
        Ok(())
    }

    /// Shows terminal `session` once the core lists it, as the web's `showWhenListed`, for up to 10 s.
    async fn show_when_listed(
        this: &gpui::WeakEntity<Self>,
        session: &str,
        cx: &mut gpui::AsyncApp,
    ) {
        for _ in 0..100 {
            let shown = this.update(cx, |this, cx| {
                let listed = this.sidebar.read(cx).session_to_open(session);
                listed.map(|open| {
                    this.sidebar.update(cx, |sidebar, cx| {
                        sidebar.open(
                            open.host_id,
                            open.session_id,
                            Some(perch_core::agent_fleet::TERMINAL_PROVIDER.into()),
                            cx,
                        )
                    })
                })
            });
            match shown {
                Ok(Some(())) | Err(_) => return,
                Ok(None) => {
                    cx.background_executor()
                        .timer(Duration::from_millis(100))
                        .await
                }
            }
        }
    }

    /// Confirms the Run the core holds as `request_id` (`program`: its `command` or `argv`, as asked)
    /// in workspace `workspace` (`workspace.run`) and shows its terminal once the core lists it. The
    /// core runs only what it showed, once, and only while the workspace is at the folder it showed:
    /// a refusal, or no answer, is said and nothing is retried.
    fn run_confirmed(
        &mut self,
        request_id: String,
        workspace: String,
        mut program: Value,
        cx: &mut Context<Self>,
    ) {
        if let Err(error) = self.run_refusal(LOCAL, cx) {
            self.notice = Some(error);
            cx.notify();
            return;
        }
        program["type"] = json!("workspace.run");
        program["requestId"] = json!(request_id);
        program["workspaceId"] = json!(workspace);
        let answer = self.ask(program, cx);
        cx.spawn(async move |this, cx| {
            let started = match answer.await {
                Ok(Ok(started)) => started["sessionId"]
                    .as_str()
                    .map(str::to_string)
                    .ok_or_else(|| "The core did not say which terminal.".to_string()),
                Ok(Err(error)) => Err(error),
                Err(_) => Err("The run's outcome is unknown; check the workspace's terminals before running again.".into()),
            };
            match started {
                Ok(session) => Self::show_when_listed(&this, &session, cx).await,
                Err(error) => {
                    let _ = this.update(cx, |this, cx| {
                        this.notice = Some(error);
                        cx.notify();
                    });
                }
            }
        })
        .detach();
    }

    /// End session `id`, which has no tab here, as the web's `requestCloseSession`: an agent asks
    /// first through the close guard while Settings > Warn before closing an agent is on, and
    /// anything else is ended at once. Ending is the core's: the sidebar row goes when it says
    /// the session is deleted.
    fn close_untabbed(&mut self, id: &str, cx: &mut Context<Self>) -> Result<(), String> {
        if self.leads_a_bot(id, cx) {
            return Err(BOT_STAYS.into());
        }
        // Wherever the core lists it, also outside any project.
        let open = {
            let sidebar = self.sidebar.read(cx);
            let model = sidebar.model();
            let session = model.store.sessions.iter().find(|s| s.id == id);
            sidebar.session_to_open(id).or_else(|| {
                session.map(|s| OpenSession {
                    host_id: s.host_id.clone(),
                    session_id: s.id.clone(),
                    title: s.title.clone(),
                    provider_id: s.current_provider_id.clone().or(s.cli_provider_id.clone()),
                    blank: false,
                    core_url: model.core_url.clone(),
                })
            })
        }
        .ok_or_else(|| format!("No session {id}."))?;
        let target = id.to_string();
        let delete = move |stop_sub_sessions| Command::DeleteSession {
            session_id: target.clone(),
            stop_sub_sessions,
        };
        if !self.warns_before_ending(&open, cx) {
            self.sidebar.read(cx).send(delete(false));
            return Ok(());
        }
        if !self.screens.has("confirm", cx) {
            return Err(
                "No mod draws the confirmation, so the agent was not stopped. The stock \
                        one is restored when the app starts."
                    .into(),
            );
        }
        let label = Some(open.title.clone())
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| self.title_of(id, cx));
        let subs = self.sub_sessions_of(id, cx);
        self.open_screen(
            "confirm",
            guard_props(id, &label, subs),
            None,
            Some(Box::new(move |this, result, _, cx| {
                if result.get("confirmed").and_then(Value::as_bool) != Some(true) {
                    return;
                }
                if result.get("never").and_then(Value::as_bool) == Some(true) {
                    this.change(Change::WarnCloseAgent(false), cx);
                }
                let stop = result.get("stopSubSessions").and_then(Value::as_bool);
                let sidebar = this.sidebar.read(cx);
                sidebar.send(delete(stop == Some(true)));
                if sidebar.take_refused() {
                    this.notice = Some(crate::client::NOT_CONNECTED.into());
                    cx.notify();
                }
            })),
            cx,
        );
        Ok(())
    }

    /// Whether session `id` is a bot's own, which no close ends.
    fn leads_a_bot(&self, id: &str, cx: &App) -> bool {
        let store = &self.sidebar.read(cx).model().store;
        store
            .sessions
            .iter()
            .any(|s| s.id == id && navigation::is_bot_lead(s))
    }

    /// Take tab `id` out of this window without ending its session, saying `why` it is kept, if anything.
    fn put_away(&mut self, id: &str, why: Option<&str>, cx: &mut Context<Self>) {
        let Some(pane) = self.panes.remove(id) else {
            return;
        };
        self.close_tab(id, cx);
        self.put_away.insert(id.to_string());
        let again = if is_plain(&pane.open) {
            "Turn on Show terminals in the sidebar to open it again."
        } else {
            "It is still in the sidebar."
        };
        if let Some(why) = why {
            self.notice = Some(format!("Closed the tab. {why} {again}"));
        }
        self.after_change(cx);
    }

    /// Whether ending this tab's session asks first: it runs an agent (what the core sees in it,
    /// else what it was launched with, as the web's `isAgentSession`) and the core's warning
    /// setting is on, which it is until the settings arrive.
    fn warns_before_ending(&self, open: &OpenSession, cx: &App) -> bool {
        // A lead with sub-sessions always asks whether they stop with it, warning or not.
        if self.sub_sessions_of(&open.session_id, cx) > 0 {
            return true;
        }
        let sidebar = self.sidebar.read(cx);
        let running = sidebar
            .find_session(&open.session_id)
            .and_then(|s| s.current_provider_id.as_deref())
            .or(open.provider_id.as_deref());
        running.is_some_and(|p| p != perch_core::agent_fleet::TERMINAL_PROVIDER)
            && sidebar
                .model()
                .terminal
                .as_ref()
                .is_none_or(|t| t.warn_close_agent)
    }

    /// How many sub-sessions of `lead` the core lists.
    fn sub_sessions_of(&self, lead: &str, cx: &App) -> usize {
        let sidebar = self.sidebar.read(cx);
        let store = &sidebar.model().store;
        store
            .sessions
            .iter()
            .filter(|s| s.parent_session_id.as_deref() == Some(lead))
            .count()
    }

    /// Keep the terminals of the tabs out of sight within [`MAX_PARKED`], letting go of the ones
    /// longest unseen, and attach again any shown tab that was parked.
    fn keep_in_bounds(&mut self, cx: &mut Context<Self>) {
        self.tick += 1;
        let shown = self.tabs.shown();
        for id in &shown {
            let Some(pane) = self.panes.get_mut(id) else {
                continue;
            };
            pane.seen = self.tick;
            if pane.parked {
                let open = pane.open.clone();
                let view = self.attach(&open, cx);
                if let Some(pane) = self.panes.get_mut(id) {
                    pane.view = view;
                    pane.parked = false;
                }
            }
        }
        let mut hidden: Vec<(u64, String)> = self
            .panes
            .iter()
            .filter(|(id, pane)| {
                pane.view.is_some()
                    && pane.closing.is_none()
                    && !shown.contains(id)
                    && self.peek.as_ref() != Some(id)
            })
            .map(|(id, pane)| (pane.seen, id.clone()))
            .collect();
        if hidden.len() > MAX_PARKED {
            hidden.sort();
            for (_, id) in hidden.drain(..hidden.len() - MAX_PARKED) {
                if let Some(pane) = self.panes.get_mut(&id) {
                    pane.view = None;
                    pane.retry = None;
                    pane.parked = true;
                }
            }
        }
    }

    /// List a notification for the notifications screen: a session that finished or needs the
    /// person, or a usage alert. The screen says how long each stays.
    pub fn toast(&mut self, heard: Heard, cx: &mut Context<Self>) {
        self.notify(heard, None, cx);
    }

    /// List mod `mod_id`'s notification (`perch.notify`): about no session, so opening it runs
    /// its action, if any, and puts it away.
    pub fn notify_for_mod(
        &mut self,
        mod_id: &str,
        title: String,
        body: Option<String>,
        notice: Notice,
        cx: &mut Context<Self>,
    ) {
        let heard = Heard {
            alert: Alert::Usage,
            session_id: format!("mod:{mod_id}"),
            title,
            sound: false,
            file: None,
            toast: crate::sidebar::Toast::App,
            body,
        };
        self.notify(heard, Some(notice), cx);
    }

    /// The terminal host stopped answering, or answers again (`daemon.health`), worded and timed as
    /// the web's toast. One at a time: the news replaces the last, so a recovery clears the alarm.
    /// Terminals keep running either way.
    pub fn daemon_health(&mut self, health: &crate::sidebar::Health, cx: &mut Context<Self>) {
        self.notifications
            .retain(|n| n.heard.session_id != DAEMON_HEALTH);
        let (title, body, level, timeout) = if health.healthy {
            (
                "Terminal host is responding again".to_string(),
                None,
                "info",
                None,
            )
        } else {
            let problem = health
                .problem
                .as_deref()
                .unwrap_or("No answer to a health check");
            (
                "Terminal host is not responding".to_string(),
                Some(format!(
                    "{problem}. Terminals were left running; nothing was restarted."
                )),
                "error",
                Some(60_000),
            )
        };
        let heard = Heard {
            alert: Alert::Usage,
            session_id: DAEMON_HEALTH.into(),
            title,
            sound: false,
            file: None,
            toast: crate::sidebar::Toast::App,
            body,
        };
        let notice = Notice {
            level: Some(level.into()),
            timeout,
            ..Notice::default()
        };
        self.notify(heard, Some(notice), cx);
    }

    fn notify(&mut self, heard: Heard, notice: Option<Notice>, cx: &mut Context<Self>) {
        self.next_notification += 1;
        self.notifications.push(Notification {
            id: format!("n{}", self.next_notification),
            heard,
            notice,
        });
        if self.notifications.len() > MAX_NOTIFICATIONS {
            self.notifications.remove(0);
        }
        cx.notify();
    }

    /// Open the pane menu at `at` for the pane `id`. A pane in a split takes the keyboard first,
    /// so the commands run on the pane that was clicked.
    fn open_menu(&mut self, id: &str, at: Point<Pixels>, cx: &mut Context<Self>) {
        self.focus_pane(id, cx);
        let Some(view) = self.panes.get(id).and_then(|p| p.view.clone()) else {
            return;
        };
        let can_stop = view.read(cx).can_stop();
        if self.screens.has("pane-menu", cx) {
            self.open_pane_menu(id, at, can_stop, cx);
        } else {
            self.notice = Some(
                "No mod draws the pane menu. The stock one is restored when the app starts.".into(),
            );
            cx.notify();
        }
    }

    /// Go to a session's tab, opening one if it has none: a peek of it becomes that tab.
    pub fn show_session(&mut self, id: &str, cx: &mut Context<Self>) -> Result<(), String> {
        let open = match self.panes.get(id) {
            Some(pane) => pane.open.clone(),
            None => self
                .sidebar
                .read(cx)
                .session_to_open(id)
                .ok_or("That session is gone.")?,
        };
        if self.peek.as_deref() == Some(id) {
            self.peek = None;
        }
        self.sidebar.update(cx, |sidebar, cx| {
            sidebar.open(open.host_id, open.session_id, open.provider_id, cx)
        });
        Ok(())
    }

    /// Show a session's terminal over the window without going to it. The shell keeps running; a
    /// second peek of the same session, or `terminal.park`, puts it away. A session with a tab
    /// already has its terminal there.
    fn toggle_peek(&mut self, id: &str, cx: &mut Context<Self>) -> Result<(), String> {
        if self.peek.as_deref() == Some(id) {
            self.park_peek(cx);
            return Ok(());
        }
        if self.tabs.shown().iter().any(|tab| tab == id) {
            return Err("That session is on screen; terminal.show goes to it.".into());
        }
        // A session whose tab is out of sight peeks through its own pane.
        let open = match self.panes.get(id) {
            Some(pane) => pane.open.clone(),
            None => self
                .sidebar
                .read(cx)
                .session_to_open(id)
                .ok_or("That session is gone.")?,
        };
        self.park_peek(cx);
        self.peek_was_warm = self.panes.get(id).is_some_and(|pane| pane.view.is_some());
        let view = match self.panes.get(id).and_then(|pane| pane.view.clone()) {
            Some(view) => Some(view),
            None => self.attach(&open, cx),
        };
        let pane = self.panes.entry(id.to_string()).or_insert_with(|| Pane {
            open,
            view: None,
            settle: Settle::default(),
            retry: None,
            attempts: 0,
            closing: None,
            seen: 0,
            parked: false,
        });
        pane.view = view;
        pane.parked = false;
        self.peek = Some(id.to_string());
        cx.notify();
        Ok(())
    }

    /// Put the peek away: its terminal lets go of the shell, which keeps running. False when
    /// there was none.
    fn park_peek(&mut self, cx: &mut Context<Self>) -> bool {
        let Some(id) = self.peek.take() else {
            return false;
        };
        // A tab on screen keeps its terminal, as does one out of sight that was warm before the
        // peek; any other lets go until it is shown.
        if !self.every_tabs().any(|tabs| tabs.contains(&id)) {
            self.panes.remove(&id);
        } else if !self.tabs.shown().contains(&id) && !self.peek_was_warm {
            if let Some(pane) = self.panes.get_mut(&id) {
                pane.view = None;
                pane.retry = None;
                pane.parked = true;
            }
        }
        cx.notify();
        true
    }

    /// The peek, over the window.
    fn peek_view(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        let id = self.peek.as_ref()?;
        let view = self.panes.get(id)?.view.clone();
        let title = self.title_of(id, cx);
        let keep = id.clone();
        let link = |id: &'static str, text: &'static str| {
            div()
                .id(id)
                .cursor_pointer()
                .text_xs()
                .text_color(rgb(DIM_COLOR))
                .child(text)
        };
        let body = match view {
            Some(view) => div().flex_1().min_h_0().child(view),
            None => div()
                .flex_1()
                .flex()
                .items_center()
                .justify_center()
                .text_sm()
                .text_color(rgb(TITLE_COLOR))
                .child("No core to show this session"),
        };
        Some(
            div()
                .id("peek")
                .absolute()
                .inset_0()
                .flex()
                .items_center()
                .justify_center()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| {
                        this.park_peek(cx);
                    }),
                )
                .child(
                    div()
                        .w(relative(0.8))
                        .h(relative(0.7))
                        .flex()
                        .flex_col()
                        .rounded_md()
                        .border_1()
                        .border_color(rgb(OVERLAY_BORDER))
                        .bg(rgb(SIDEBAR_BG))
                        .overflow_hidden()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(
                            div()
                                .flex()
                                .justify_between()
                                .px_3()
                                .py_1()
                                .child(div().text_sm().text_color(rgb(TITLE_COLOR)).child(title))
                                .child(
                                    div()
                                        .flex()
                                        .gap_3()
                                        .child(link("peek-keep", "Keep as tab").on_click(
                                            cx.listener(move |this, _, _, cx| {
                                                let result = this.show_session(&keep, cx);
                                                this.finish(result, cx);
                                            }),
                                        ))
                                        .child(link("peek-close", "Close").on_click(cx.listener(
                                            |this, _, _, cx| {
                                                this.park_peek(cx);
                                            },
                                        ))),
                                ),
                        )
                        .child(body),
                )
                .into_any_element(),
        )
    }

    /// Zoom every terminal, shown or kept, and the file editors, and say the level.
    fn zoom_to(&mut self, zoom: Zoom, cx: &mut Context<Self>) {
        self.zoom = zoom;
        for view in self.panes.values().filter_map(|pane| pane.view.as_ref()) {
            view.update(cx, |view, cx| view.set_zoom(zoom.factor(), cx));
        }
        if let Some(mods) = cx.try_global::<crate::mods::WindowMods>() {
            mods.editors.set_zoom(zoom.factor());
        }
        self.notice = Some(format!("Zoom {}%", (zoom.factor() * 100.0).round()));
        cx.notify();
    }

    /// The core did not confirm that a closing tab's session ended. The tab stays open, and says
    /// the session is not known to have ended.
    fn close_unconfirmed(&mut self, id: &str, why: &str, cx: &mut Context<Self>) {
        let Some(pane) = self.panes.get_mut(id) else {
            return;
        };
        if pane.closing.take().is_none() {
            return;
        }
        self.notice = Some(format!(
            "The session is still running: {why}. The tab stays open; close it again to retry."
        ));
        cx.notify();
    }

    /// Take the size back from a phone for every terminal this window is attached to whose size a
    /// phone holds, as the web's `takeBackAllSizes` does: each is asked for its size alone, and a
    /// terminal this window already sizes is not asked at all. Nothing is attached for it.
    fn take_back_all(&mut self, cx: &mut Context<Self>) -> Result<(), String> {
        let asked = self
            .panes
            .values()
            .filter_map(|pane| pane.view.as_ref())
            .filter(|view| view.update(cx, |view, cx| view.perform(Action::TakeSize, cx)))
            .count();
        if asked == 0 {
            return Err("No phone holds the size of a terminal in this window.".into());
        }
        Ok(())
    }

    /// Tab `id`'s terminal, else the one on screen.
    fn terminal_named(&self, id: Option<&str>) -> Result<Entity<TerminalView>, String> {
        match id {
            Some(id) => self
                .panes
                .get(id)
                .and_then(|p| p.view.clone())
                .ok_or_else(|| format!("Tab {id} has no terminal.")),
            None => self
                .terminal()
                .cloned()
                .ok_or("No terminal is on screen.".into()),
        }
    }

    /// A person's Stop of a terminal (`terminal.kill`). A lead with sub-sessions asks first, in the
    /// close guard (`action: "stop"`), whether they stop too (once it has) or keep running as
    /// ordinary sessions (the default); Cancel stops nothing.
    fn stop_terminal(
        &mut self,
        view: Entity<TerminalView>,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        const CANNOT: &str = "This terminal cannot be stopped from here: another view controls \
                              it, or it is not attached.";
        if !view.read(cx).can_stop() {
            return Err(CANNOT.into());
        }
        let session = self
            .panes
            .iter()
            .find(|(_, pane)| pane.view.as_ref() == Some(&view))
            .map(|(id, _)| id.clone());
        let subs = session
            .as_deref()
            .map_or(0, |id| self.sub_sessions_of(id, cx));
        let Some(session) = session.filter(|_| subs > 0) else {
            view.read(cx).kill(false);
            return Ok(());
        };
        if !self.screens.has("confirm", cx) {
            return Err(
                "No mod draws the confirmation, so the agent was not stopped. The stock one is \
                 restored when the app starts."
                    .into(),
            );
        }
        let label = self.title_of(&session, cx);
        let mut props = guard_props(&session, &label, subs);
        props["action"] = json!("stop");
        let view = view.downgrade();
        self.open_screen(
            "confirm",
            props,
            None,
            Some(Box::new(move |this, result, _, cx| {
                if result.get("confirmed").and_then(Value::as_bool) != Some(true) {
                    return;
                }
                let stop = result.get("stopSubSessions").and_then(Value::as_bool) == Some(true);
                let stopped = view.upgrade().is_some_and(|view| view.read(cx).kill(stop));
                if !stopped {
                    this.notice = Some(CANNOT.into());
                    cx.notify();
                }
            })),
            cx,
        );
        Ok(())
    }

    /// The person's Start or Stop of saved bot `id` (`perch.run`, which takes it only from their own press). Stop of one
    /// with jobs asks first what becomes of them, as a lead's does; the core refuses an answer given against another
    /// count. What it refuses is the window's notice; the bot's new state comes back as `bots.changed`.
    pub fn bot_command(
        &mut self,
        name: &str,
        id: &str,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let bot = {
            let store = &self.sidebar.read(cx).model().store;
            let mut bots = store.saved_bots.iter().flatten();
            bots.find(|b| b.id == id).cloned()
        };
        let bot = bot.ok_or_else(|| format!("There is no bot {id}."))?;
        if name == "bots.start" {
            return self.send_bot(json!({ "botId": id }), name, cx);
        }
        let jobs = bot.sub_sessions;
        let stop = move |close: bool| json!({ "botId": bot.id, "stopSubSessions": close, "subSessions": jobs });
        if jobs == 0 {
            return self.send_bot(stop(false), name, cx);
        }
        if !self.screens.has("confirm", cx) {
            return Err(
                "No mod draws the confirmation, so the bot was not stopped. The stock one is \
                 restored when the app starts."
                    .into(),
            );
        }
        let mut props = guard_props(id, &bot.name, jobs as usize);
        props["action"] = json!("stop");
        self.open_screen(
            "confirm",
            props,
            None,
            Some(Box::new(move |this, result, _, cx| {
                if result.get("confirmed").and_then(Value::as_bool) != Some(true) {
                    return;
                }
                let close = result.get("stopSubSessions").and_then(Value::as_bool) == Some(true);
                let sent = this.send_bot(stop(close), "bots.stop", cx);
                this.finish(sent, cx);
            })),
            cx,
        );
        Ok(())
    }

    fn send_bot(&mut self, args: Value, kind: &str, cx: &mut Context<Self>) -> Result<(), String> {
        let answer = self.ask(crate::client::ask_frame(kind, &args)?, cx);
        cx.spawn(async move |this, cx| {
            let refused = match answer.await {
                Ok(Ok(state)) => state["error"].as_str().map(str::to_string),
                Ok(Err(error)) => Some(error),
                Err(_) => Some("Perch did not answer. Look at the bot before trying again.".into()),
            };
            if let Some(refused) = refused {
                let _ = this.update(cx, |this, cx| {
                    this.notice = Some(refused);
                    cx.notify();
                });
            }
        })
        .detach();
        Ok(())
    }

    /// A terminal's named action (`terminal.find`, `terminal.scroll {pages: -1}`, ...) on the tab
    /// on screen. The key dispatcher and the Navigator both end here.
    fn terminal_command(
        &mut self,
        name: &str,
        args: Option<&Value>,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let id = args.and_then(|a| a.get("id")).and_then(Value::as_str);
        let view = self.terminal_named(id)?;
        if name == "terminal.kill" {
            return self.stop_terminal(view, cx);
        }
        // The action, and what to say if the view did nothing.
        let (action, nothing) = match name {
            "terminal.find" => (Action::Find, ""),
            "terminal.clear" => (Action::Clear, ""),
            "terminal.selectAll" => (Action::SelectAll, ""),
            "terminal.copy" => (Action::Copy, "Nothing is selected in that terminal."),
            "terminal.paste" => (
                Action::Paste,
                "Nothing was pasted: this terminal is view only, or the clipboard has no text.",
            ),
            "terminal.prevCommand" => (
                Action::Command(-1),
                "That terminal has no earlier command marked; the shell must report prompts (OSC 133).",
            ),
            "terminal.nextCommand" => (
                Action::Command(1),
                "That terminal is already at its newest command.",
            ),
            "terminal.scrollTop" => (Action::Scroll(Scroll::Top), ""),
            "terminal.scrollBottom" => (Action::Scroll(Scroll::Bottom), ""),
            "terminal.scrollPageUp" => (Action::Scroll(Scroll::Pages(-1.0)), ""),
            "terminal.scrollPageDown" => (Action::Scroll(Scroll::Pages(1.0)), ""),
            "terminal.scroll" => {
                let get = |key: &str| args.and_then(|a| a.get(key));
                let by = Scroll::parse(
                    get("lines").and_then(Value::as_i64),
                    get("pages").and_then(Value::as_f64),
                    get("to").and_then(Value::as_str),
                )?;
                (Action::Scroll(by), "")
            }
            "terminal.takeControl" => (
                Action::TakeControl,
                "Nothing to take: this view already controls the terminal, or it is not attached.",
            ),
            "terminal.takeBack" => (
                Action::TakeBack,
                "No phone holds this terminal's size, or it is not attached.",
            ),
            _ => return Err(format!("No command {name}.")),
        };
        if view.update(cx, |view, cx| view.perform(action, cx)) {
            Ok(())
        } else {
            Err(nothing.to_string())
        }
    }

    fn change(&mut self, change: Change, cx: &mut Context<Self>) {
        self.sidebar.update(cx, |sidebar, _| {
            sidebar.send(Command::UpdateSettings(change.patch()))
        });
    }

    // Drawing

    /// The visible panes: a lone one fills the area, a split is rows and columns of them.
    fn node(
        &self,
        node: &Node,
        focused: Option<&str>,
        split: bool,
        cx: &mut Context<Self>,
    ) -> AnyElement {
        match node {
            Node::Pane(id) => {
                let boxes = self.drop_boxes.clone();
                let key = id.clone();
                let measure = canvas(
                    move |bounds, _, _| {
                        boxes.borrow_mut().panes.insert(key, bounds);
                    },
                    |_, _, _, _| {},
                )
                .absolute()
                .top_0()
                .left_0()
                .size_full();
                div()
                    .relative()
                    .size_full()
                    .child(self.pane(id, focused == Some(id.as_str()) && split, cx))
                    .child(measure)
                    .into_any_element()
            }
            Node::Split { dir, kids, sizes } => {
                let mut row = div().flex().size_full().gap(px(PANE_GAP));
                row = match dir {
                    Dir::Row => row.flex_row(),
                    Dir::Col => row.flex_col(),
                };
                for (kid, size) in kids.iter().zip(sizes) {
                    row = row.child(
                        div()
                            .flex_basis(relative(*size))
                            .flex_grow(1.)
                            .flex_shrink(1.)
                            .min_w_0()
                            .min_h_0()
                            .child(self.node(kid, focused, split, cx)),
                    );
                }
                row.into_any_element()
            }
        }
    }

    fn pane(&self, id: &str, focused: bool, cx: &mut Context<Self>) -> AnyElement {
        let body = self.pane_body(id, focused, cx);
        // A lead's suggested tasks have their own height under its terminal, at the bottom of the pane (as the web's
        // cards sit above its composer): the terminal is what is left, never covered.
        let bar = self.screens.inflow(&format!("terminal-suggestions#{id}"));
        let body = match (bar, self.suggestions_height(id)) {
            (Some(bar), Some(height)) => div()
                .size_full()
                .flex()
                .flex_col()
                .child(div().flex_1().min_h_0().child(body))
                .child(div().flex_none().w_full().h(px(height)).child(bar))
                .into_any_element(),
            _ => body,
        };
        match self.screens.inflow(&format!("pane-header#{id}")) {
            Some(header) => div()
                .size_full()
                .flex()
                .flex_col()
                .child(div().flex_none().h(px(PANE_HEADER_HEIGHT)).child(header))
                .child(div().flex_1().min_h_0().child(body))
                .into_any_element(),
            None => body,
        }
    }

    fn pane_body(&self, id: &str, focused: bool, cx: &mut Context<Self>) -> AnyElement {
        if let Some(page) = self.browser_body(id, focused, cx) {
            return page;
        }
        if let Some(page) = self.visual_body(id, focused, cx) {
            return page;
        }
        let target = id.to_string();
        let frame = div()
            .id(format!("pane-{id}"))
            .size_full()
            .overflow_hidden()
            .rounded_md()
            .border_1()
            .border_color(self.tokens(cx).pane_frame(focused))
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this, _, _, cx| this.focus_pane(&target, cx)),
            );
        // What a mod draws over the terminal, in the pane's box: the agent's controls, the find
        // bar, the phone-size notice.
        if review_tab(id).is_some() {
            return match self.screens.inflow(&format!("review#{id}")) {
                Some(view) => frame.relative().child(view).into_any_element(),
                None => frame.child(self.title_of(id, cx)).into_any_element(),
            };
        }
        if file_tab(id).is_some() {
            return match self.screens.inflow(&format!("files#{id}")) {
                Some(view) => frame.relative().child(view).into_any_element(),
                None => frame.child(self.title_of(id, cx)).into_any_element(),
            };
        }
        if let Some(chat) = self.screens.inflow(&format!("chat#{id}")) {
            return frame.relative().child(chat).into_any_element();
        }
        let over = ["agent-control", "terminal-search", "phone-size"]
            .into_iter()
            .filter_map(|screen| self.screens.inflow(&format!("{screen}#{id}")))
            .map(|view| div().absolute().inset_0().child(view));
        match self.panes.get(id).and_then(|p| p.view.clone()) {
            Some(view) => frame
                .relative()
                .child(view)
                .children(over)
                .into_any_element(),
            None => frame
                .flex()
                .items_center()
                .justify_center()
                .text_sm()
                .text_color(rgb(TITLE_COLOR))
                .child(self.title_of(id, cx))
                .into_any_element(),
        }
    }
}

/// A screen result's web action: `{action, args}`.
fn action_of(result: &Value) -> (Option<String>, Vec<Value>) {
    let action = result
        .get("action")
        .and_then(Value::as_str)
        .map(str::to_string);
    let args = result
        .get("args")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    (action, args)
}

/// Argument `at` of an action, as text.
/// The web's `programOf`: `argv`, then `task`, as the arguments Run passes as they are, by no shell.
fn program_in(argv: &Value, task: Option<&str>) -> Result<Vec<String>, String> {
    let parts = argv
        .as_array()
        .filter(|parts| !parts.is_empty())
        .and_then(|parts| {
            parts
                .iter()
                .map(|p| p.as_str().filter(|p| !p.is_empty()))
                .collect::<Option<Vec<_>>>()
        })
        .ok_or("argv is a list of strings: [program, ...arguments].")?;
    Ok(parts
        .into_iter()
        .chain(task.filter(|t| !t.is_empty()))
        .map(str::to_string)
        .collect())
}

/// A file tab's workspace and path: its id is the web's `fileTabKey`, `<workspace id>\n<path>`
/// (a session id never holds a line break).
impl Workspace {
    /// Every workspace's strip (its tabs in order, sessions among them for their places, its
    /// splits, previews and active tab) and the sessions closed here without ending go to the
    /// window's state file, as the web keeps its file tabs, tab order and split sets.
    fn keep_tabs(&mut self) {
        let strips: serde_json::Map<String, Value> = std::iter::once((&self.tabs_of, &self.tabs))
            .chain(self.parked.iter().map(|(key, (tabs, _))| (key, tabs)))
            .filter(|(key, tabs)| !key.is_empty() && **tabs != Tabs::default())
            .map(|(key, tabs)| (key.clone(), serde_json::to_value(tabs).unwrap_or_default()))
            .collect();
        let mut put_away: Vec<&String> = self.put_away.iter().collect();
        put_away.sort();
        // The titles of the visual tabs still in a strip, which a strip does not hold.
        let kept = |id: &str| {
            self.tabs.contains(id) || self.parked.values().any(|(tabs, _)| tabs.contains(id))
        };
        let titles: serde_json::Map<String, Value> = self
            .browsing
            .kept_visual_titles
            .iter()
            .chain(&self.browsing.visual_titles)
            .filter(|(id, _)| kept(id))
            .map(|(id, title)| (id.clone(), Value::String(title.clone())))
            .collect();
        self.chrome
            .set_tabs(json!({ "strips": strips, "putAway": put_away, "visualTitles": titles }));
    }
}

/// Whether the core shares workspace `key`'s tabs: a workspace of this computer, on a core that
/// keeps them (`workspace.tabs.v1`).
fn shares_tabs(store: &navigation::Store, key: &str) -> bool {
    store.connected
        && store
            .local_capabilities
            .iter()
            .any(|c| c == "workspace.tabs.v1")
        && store
            .workspaces
            .iter()
            .any(|w| w.id == key && w.host_id == LOCAL)
}

fn as_shared(tabs: &perch_core::shared_tabs::SharedTabs) -> crate::tabs::Shared {
    crate::tabs::Shared {
        strip: tabs.strip.clone(),
        sets: tabs.sets.clone(),
    }
}

impl Workspace {
    /// Each workspace's tabs as the core shares them (`workspace.tabs`), merged into its strip
    /// whenever the core has a newer state than the one last merged. Before the first, the
    /// strip's own shared tabs stand for it, so the core's win. Sessions closed here without
    /// ending stay out.
    fn take_shared_tabs(&mut self, store: &navigation::Store) {
        // A frame sent as the socket dropped is lost: after a reconnect or any answer, what
        // still differs from the core is written again.
        if self.shared_heard != store.tabs_heard {
            self.shared_heard = store.tabs_heard;
            self.shared_sent.clear();
        }
        for (key, remote) in &store.shared_tabs {
            let seen = self.shared_base.get(key);
            if seen.is_some_and(|b| b.revision == remote.revision) || !shares_tabs(store, key) {
                continue;
            }
            let keep = |id: &str| crate::tabs::shareable(key, id);
            let tabs = if self.tabs_of == *key {
                &mut self.tabs
            } else {
                &mut self.parked.entry(key.clone()).or_default().0
            };
            let local = tabs.shared();
            let base = seen.map_or_else(|| crate::tabs::project(&local, keep), as_shared);
            let mut next = crate::tabs::merge(&base, &local, &as_shared(remote), keep);
            let (put_away, ended) = (&self.put_away, &self.ended);
            next.strip.retain(|id| {
                !Tabs::is_session(id) || !(put_away.contains(id) || ended.contains(id))
            });
            tabs.adopt(&next);
            self.shared_base.insert(key.clone(), remote.clone());
            self.shared_sent.remove(key);
        }
    }

    /// Writes each strip's shared tabs that differ from the core's, against the revision last
    /// merged (0 for a workspace the core keeps none of yet: how this device's strips get there).
    fn share_tabs(&mut self, cx: &App) {
        let store = &self.sidebar.read(cx).model().store;
        let strips = std::iter::once((&self.tabs_of, &self.tabs))
            .chain(self.parked.iter().map(|(key, (tabs, _))| (key, tabs)));
        let mut frames = Vec::new();
        for (key, tabs) in strips {
            if key.is_empty() || !shares_tabs(store, key) {
                continue;
            }
            let keep = |id: &str| crate::tabs::shareable(key, id);
            let base = self.shared_base.get(key);
            let mine = match base {
                Some(base) => crate::tabs::outgoing(&tabs.shared(), &as_shared(base), keep),
                None => crate::tabs::project(&tabs.shared(), keep),
            };
            if base.is_some_and(|b| {
                b.strip == mine.strip
                    && crate::tabs::canonical_sets(&b.sets)
                        == crate::tabs::canonical_sets(&mine.sets)
            }) || (base.is_none()
                && (mine.strip.is_empty() || store.shared_tabs.contains_key(key)))
            {
                continue;
            }
            let revision = base.map_or(0, |b| b.revision);
            let frame = json!({ "type": "workspace.tabs.set", "workspaceId": key,
                "baseRevision": revision, "strip": mine.strip, "sets": mine.sets });
            let body = frame.to_string();
            if self.shared_sent.get(key) != Some(&body) {
                frames.push((key.clone(), body, frame));
            }
        }
        for (key, body, mut frame) in frames {
            self.shared_sent.insert(key, body);
            self.shared_writes += 1;
            frame["requestId"] = json!(format!("tabs-{}", self.shared_writes));
            self.sidebar.read(cx).send(Command::Send(frame));
        }
    }
}

pub fn file_tab(id: &str) -> Option<(&str, &str)> {
    id.split_once('\n').filter(|_| {
        !is_browser_tab(id)
            && review_tab(id).is_none()
            && !crate::browser::visual::is_visual_tab(id)
    })
}

/// Project `id`'s saved Run commands.
fn saved_commands<'a>(store: &'a navigation::Store, id: &str) -> Vec<&'a str> {
    store
        .projects
        .iter()
        .find(|p| p.id == id)
        .and_then(|p| p.settings.as_ref())
        .and_then(|settings| settings["commands"].as_array())
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

fn word(args: &[Value], at: usize) -> Option<String> {
    args.get(at).and_then(Value::as_str).map(str::to_string)
}

impl Workspace {
    /// The theme's tokens the window's frame draws with.
    fn tokens(&self, cx: &App) -> Tokens {
        Tokens::of(&screens::mods(cx).map_or_else(
            || theme::resolve(theme::DEFAULT),
            |(_, perch)| perch.theme(),
        ))
    }

    /// Whether the hidden sidebar is drawn over the content now (sliding in, shown or sliding out).
    fn peeking(&self) -> bool {
        matches!(
            self.sidebar_peek,
            SidebarPeek::Open | SidebarPeek::Leaving(_)
        )
    }

    /// The pointer entered (`on`) or left the start edge while the sidebar is hidden: a rest there
    /// opens the peek. Nothing is drawn until it opens.
    fn edge_hovered(&mut self, on: bool, cx: &mut Context<Self>) {
        match (&self.sidebar_peek, on) {
            (SidebarPeek::Off, true) => {
                let rest = cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(PEEK_REST).await;
                    let _ = this.update(cx, |this, cx| {
                        if matches!(this.sidebar_peek, SidebarPeek::Waiting(_)) {
                            this.sidebar_peek = SidebarPeek::Open;
                            cx.notify();
                        }
                    });
                });
                self.sidebar_peek = SidebarPeek::Waiting(rest);
            }
            (SidebarPeek::Waiting(_), false) => self.sidebar_peek = SidebarPeek::Off,
            _ => {}
        }
    }

    /// Puts the peek away (it slides out); true when one was shown.
    fn close_peek(&mut self, cx: &mut Context<Self>) -> bool {
        match self.sidebar_peek {
            SidebarPeek::Open => {
                let out = cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(PEEK_OUT).await;
                    let _ = this.update(cx, |this, cx| {
                        this.sidebar_peek = SidebarPeek::Off;
                        cx.notify();
                    });
                });
                self.sidebar_peek = SidebarPeek::Leaving(out);
                cx.notify();
                true
            }
            SidebarPeek::Waiting(_) => {
                self.sidebar_peek = SidebarPeek::Off;
                false
            }
            _ => false,
        }
    }

    /// The sidebar's width while it is shown, for the drawer's room.
    fn shown_sidebar(&self, cx: &App) -> Option<f32> {
        self.sidebar
            .read(cx)
            .visible()
            .then(|| self.chrome.sidebar())
    }

    /// A press on a column's handle: a double press puts the column back to its default width,
    /// a single one holds it.
    fn press_column(&mut self, column: Column, event: &MouseDownEvent, cx: &mut Context<Self>) {
        let sidebar = self.shown_sidebar(cx);
        if event.click_count >= 2 {
            match column {
                Column::Sidebar => self.chrome.set_sidebar_width(None),
                Column::Drawer => self.chrome.set_tools_width(None),
            }
            self.chrome.keep();
        } else {
            let start = match column {
                Column::Sidebar => self.chrome.sidebar(),
                Column::Drawer => self.chrome.tools_width(self.viewport_width, sidebar),
            };
            self.column_drag = Some(ColumnDrag {
                column,
                from: f32::from(event.position.x),
                start,
            });
        }
        cx.notify();
    }

    /// The pointer moved while a handle is held.
    fn drag_column(&mut self, x: Pixels, cx: &mut Context<Self>) {
        let Some(drag) = &self.column_drag else {
            return;
        };
        let moved = f32::from(x) - drag.from;
        match drag.column {
            Column::Sidebar => self.chrome.set_sidebar_width(Some(drag.start + moved)),
            Column::Drawer => {
                let (least, most) =
                    Chrome::tools_range(self.viewport_width, self.shown_sidebar(cx));
                self.chrome
                    .set_tools_width(Some((drag.start - moved).clamp(least, most)));
            }
        }
        cx.notify();
    }

    /// The handle was let go: the width stays and is kept.
    fn end_column_drag(&mut self, cx: &mut Context<Self>) {
        if self.column_drag.take().is_some() {
            self.chrome.keep();
            cx.notify();
        }
    }
}

impl gpui::Render for Workspace {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.sync_editors(window, cx);
        // ponytail: serialises every strip on each frame (a few hundred bytes each) to see whether
        // it changed; a dirty flag set by each strip change would skip it.
        self.keep_tabs();
        self.share_tabs(cx);
        self.viewport_height = f32::from(window.viewport_size().height);
        if window.focused(cx).is_none() {
            self.root_focus.focus(window, cx);
        }
        if self.activation.is_none() {
            let send = |active: bool, sidebar: &Entity<Sidebar>, cx: &App| {
                sidebar.read(cx).send(Command::WindowActive(active));
            };
            send(window.is_window_active(), &self.sidebar, cx);
            self.browsing.window_active = window.is_window_active();
            self.activation = Some(cx.observe_window_activation(
                window,
                move |this, window, cx| {
                    send(window.is_window_active(), &this.sidebar, cx);
                    this.browsing.window_active = window.is_window_active();
                    // A consent card waits its second again once the person can see it.
                    this.consent.unsettle();
                    // The browser pages' report says when the person last came back to them (`browser.pages`).
                    if window.is_window_active() {
                        cx.notify();
                    }
                    // As the web's blur: a tab drag, or a press a mod follows, ends with nothing
                    // changed.
                    if !window.is_window_active() {
                        this.drag_ended(false, cx);
                        this.cancel_follow(cx);
                        // A modifier let go in another app never reaches this window.
                        this.held = gpui::Modifiers::default();
                        cx.notify();
                    }
                },
            ));
        }
        self.browser_frame(window, cx);
        // Screens mods draw: the notifications screen is up while there are notifications, the
        // floating ones opened since the last draw get their views, the in-flow ones are placed.
        let toast_up = self.screens.is_open("toast");
        if self.notifications.is_empty() && toast_up {
            self.screens.take("toast", cx);
        } else if !self.notifications.is_empty() && !toast_up {
            self.screens.open("toast", json!({}), None, None, cx);
        }
        self.screens.realize(&self.screen_focus, window, cx);
        self.ask_for_suggestions(cx);
        self.refresh_suggestions_dialog(cx);
        let wanted = self.inflow_wanted(cx);
        self.let_go_of_stale_hold(&wanted, cx);
        self.screens.place(wanted.clone(), window, cx);
        self.look_again_when_focus_moves(window, cx);
        self.watch_transfer(cx);
        self.browser_engine_frame(&wanted, window, cx);
        // A terminal that attaches takes the keyboard when it first draws; the tab that has it in
        // the layout keeps it. A modal screen has the keyboard while it is up.
        if self.screens.top_modal().is_none()
            && self.keyboard_held.is_none()
            && !self.keyboard_on_its_way(cx)
        {
            let peeked = self
                .peek
                .as_ref()
                .and_then(|id| self.panes.get(id))
                .and_then(|pane| pane.view.as_ref());
            // A tab showing its chat keeps its terminal attached but not drawn: the chat has the keyboard.
            let chat = self
                .tabs
                .active()
                .is_some_and(|id| self.screens.inflow(&format!("chat#{id}")).is_some());
            if let Some(view) = peeked.or_else(|| self.terminal().filter(|_| !chat)) {
                let handle = view.focus_handle(cx);
                self.given_keyboard = Some(handle.downgrade());
                if !handle.is_focused(window) {
                    window.defer(cx, move |window, cx| handle.focus(window, cx));
                }
            } else if let Some(gone) = self.given_keyboard.take().and_then(|h| h.upgrade()) {
                // No terminal on screen: the one that had the keyboard lets go of it, as a page's
                // removed element does, and the window keeps it so its keys still work.
                if gone.is_focused(window) {
                    let root = self.root_focus.clone();
                    window.defer(cx, move |window, cx| root.focus(window, cx));
                }
            }
        } else if self.screens.top_modal().is_some() && window.focused(cx).is_none() {
            // A press on a modal mod's background lets go of the keyboard; the screen's layer
            // takes it back, so Escape still reaches the window.
            let handle = self.screen_focus.clone();
            window.defer(cx, move |window, cx| handle.focus(window, cx));
        }
        // Every kept tab stays attached; the ones not on screen are told so, which ends their
        // focus and their redraws until their tab comes back. Any change to the layout (a tab
        // switch, a close, a zoom, a split) ends here.
        let shown = self.tabs.shown();
        let room = self.room.get();
        // Every pane on screen draws its box afresh below.
        self.drop_boxes.borrow_mut().panes.clear();
        // A blank session's choices follow the computer's launch list as it arrives.
        let choosing: Vec<_> = self
            .panes
            .values()
            .filter_map(|pane| Some((pane.view.clone()?, &pane.open.host_id)))
            .filter(|(view, _)| view.read(cx).choosing())
            .map(|(view, host)| (view, self.launch_choices(host, cx)))
            .collect();
        for (view, choices) in choosing {
            view.update(cx, |view, cx| view.set_choices(choices, cx));
        }
        for (id, pane) in &mut self.panes {
            let Some(view) = &pane.view else { continue };
            let on_screen = shown.contains(id) || self.peek.as_ref() == Some(id);
            view.update(cx, |view, cx| view.set_visible(on_screen, cx));
            if on_screen {
                pane.settle.reset();
            } else if let Some(room) = room {
                // A hidden tab's program redraws for the size its pane would have, once the
                // window and the cell have held still for two draws.
                let key = (room, view.read(cx).cell_key(window));
                if pane.settle.tick(key).is_some() {
                    view.update(cx, |view, cx| view.size_while_hidden(room, window, cx));
                }
            }
        }
        let (visible, needs) = {
            let sidebar = self.sidebar.read(cx);
            (sidebar.visible(), sidebar.needs_you())
        };
        self.viewport_width = f32::from(window.viewport_size().width);
        let tokens = self.tokens(cx);
        let this = cx.entity();
        let inset = if cfg!(target_os = "macos") {
            TOGGLE_INSET_MAC
        } else {
            TOGGLE_INSET
        };
        let (sidebar_key, drawer_key) = {
            let keymap = self.keymap(cx);
            (
                keymap.label("global.sidebar"),
                keymap.label("global.drawer"),
            )
        };
        let toggle_sidebar = {
            let sidebar = self.sidebar.clone();
            move |_: &mut Window, cx: &mut App| {
                sidebar.update(cx, |sidebar, cx| {
                    sidebar.run_action("global.sidebar", cx);
                })
            }
        };
        let toggle_drawer = {
            let this = this.clone();
            move |_: &mut Window, cx: &mut App| {
                this.update(cx, |this, cx| {
                    this.chrome.toggle_drawer();
                    cx.notify();
                })
            }
        };
        // Shown again (⌘B), the sidebar is in its column; a peek has nothing left to do.
        if visible {
            self.sidebar_peek = SidebarPeek::Off;
        }
        let peeking = self.peeking();
        let sidebar_card = (visible || peeking).then(|| {
            let body = if let Some(view) = self.screens.inflow("sidebar") {
                div()
                    .flex_1()
                    .min_h_0()
                    .w_full()
                    .child(view)
                    .into_any_element()
            } else {
                // The stock `sidebar` mod draws the sidebar; without it its place says why.
                let why = if screens::mods(cx).is_none() {
                    "Mods are off in this window, so nothing draws the sidebar."
                } else {
                    "No mod draws the sidebar. The stock one is restored when the app starts."
                };
                div()
                    .id("sidebar")
                    .flex_1()
                    .min_h_0()
                    .p_3()
                    .child(hint(why))
                    .into_any_element()
            };
            shell::card(tokens)
                .id("sidebar-card")
                .flex_none()
                .w(px(self.chrome.sidebar()))
                .child(shell::drags_window(shell::head().pl(px(inset))).child(
                    shell::sidebar_toggle(
                        tokens,
                        false,
                        needs,
                        sidebar_key.clone(),
                        toggle_sidebar.clone(),
                    ),
                ))
                .child(body)
                .child(shell::round_corners(tokens.backdrop))
        });
        // Hidden, the sidebar peeks over the content instead of taking its column: the content never moves.
        let (sidebar_card, peek_card) = if visible {
            (sidebar_card, None)
        } else {
            (None, sidebar_card)
        };
        let leaving = matches!(self.sidebar_peek, SidebarPeek::Leaving(_));
        let reduce_motion = cx.reduce_motion();
        let slide = self.chrome.sidebar() + GUTTER;
        let peek_card = peek_card.map(|card| {
            let (id, duration) = if leaving {
                ("sidebar-peek-out", PEEK_OUT)
            } else {
                ("sidebar-peek-in", PEEK_IN)
            };
            div()
                .id("sidebar-peek")
                .absolute()
                .top_0()
                .bottom_0()
                .left_0()
                .flex()
                .p(px(GUTTER))
                .occlude()
                .on_hover(cx.listener(|this, on: &bool, _, cx| {
                    if !*on {
                        this.close_peek(cx);
                    }
                }))
                .child(card.shadow_lg())
                .with_animation(
                    id,
                    Animation::new(duration).with_easing(|t| 1. - (1. - t).powi(3)),
                    move |peek, t| {
                        let shown = if leaving { 1. - t } else { t };
                        // Reduce Motion: it fades in place rather than sliding.
                        if reduce_motion {
                            peek.opacity(shown)
                        } else {
                            peek.left(px(-slide * (1. - shown)))
                        }
                    },
                )
        });
        // The strip at the start edge that a resting pointer opens the peek from. Its hover is the
        // window's: no script runs while the pointer moves along it.
        let peek_edge = (!visible && !peeking).then(|| {
            div()
                .id("sidebar-peek-edge")
                .absolute()
                .top_0()
                .bottom_0()
                .left_0()
                .w(px(PEEK_EDGE))
                .on_hover(cx.listener(|this, on: &bool, _, cx| this.edge_hovered(*on, cx)))
        });
        let sidebar_handle = visible.then(|| {
            let held = self
                .column_drag
                .as_ref()
                .is_some_and(|d| d.column == Column::Sidebar);
            shell::resize_handle(
                "resize-sidebar",
                held,
                tokens,
                cx.listener(|this, event: &MouseDownEvent, _, cx| {
                    this.press_column(Column::Sidebar, event, cx)
                }),
            )
        });
        let tools = self.chrome.tools();
        let mut drawer_browser = (tools == Some(shell::Tools::Browser))
            .then(|| self.drawer_browser(cx))
            .flatten();
        let drawer_has_page = drawer_browser.is_some();
        let drawer_card = tools.map(|tab| {
            let width = self
                .chrome
                .tools_width(self.viewport_width, self.shown_sidebar(cx));
            let changed = crate::git::host(cx)
                .zip(self.drawer_review_workspace(cx))
                .map(|(git, id)| git.changed_count(&id))
                .filter(|n| *n > 0);
            let tabs = shell::Tools::ALL.into_iter().map(|each| {
                let this = this.clone();
                let count = changed.filter(|_| each == shell::Tools::Git);
                shell::tools_tab(each, each == tab, count, tokens, move |_, cx| {
                    this.update(cx, |this, cx| {
                        this.chrome.set_tools(Some(each));
                        cx.notify();
                    })
                })
            });
            shell::card(tokens)
                .id("tools-card")
                .flex_none()
                .w(px(width))
                .child(
                    shell::drags_window(shell::head())
                        .justify_between()
                        .gap_2()
                        .px_2()
                        .child(div().flex().items_center().gap(px(2.)).children(tabs))
                        .child(shell::drawer_toggle(
                            tokens,
                            drawer_key.clone(),
                            toggle_drawer.clone(),
                        )),
                )
                .children(
                    drawer_browser
                        .take()
                        .map(|page| div().flex_1().min_h_0().child(page).into_any_element()),
                )
                .when(!drawer_has_page, |card| {
                    card.child(match (tab, self.screens.inflow("files#drawer")) {
                        (shell::Tools::Files, Some(explorer)) => div()
                            .flex_1()
                            .min_h_0()
                            .flex()
                            .flex_col()
                            .child(explorer)
                            .into_any_element(),
                        (shell::Tools::Git, _) => match self.drawer_review() {
                            Some(review) => review,
                            None => self.empty_tools_body(tokens),
                        },
                        _ => self.empty_tools_body(tokens),
                    })
                })
                .child(shell::round_corners(tokens.backdrop))
        });
        let drawer_handle = tools.map(|_| {
            let held = self
                .column_drag
                .as_ref()
                .is_some_and(|d| d.column == Column::Drawer);
            shell::resize_handle(
                "resize-tools",
                held,
                tokens,
                cx.listener(|this, event: &MouseDownEvent, _, cx| {
                    this.press_column(Column::Drawer, event, cx)
                }),
            )
        });
        // The tab strip heads the main card, with or without a session open.
        let bar = match self.screens.inflow("tabs") {
            Some(view) => {
                let boxes = self.drop_boxes.clone();
                let measure = canvas(
                    move |bounds, _, _| boxes.borrow_mut().strip = Some(bounds),
                    |_, _, _, _| {},
                )
                .absolute()
                .top_0()
                .left_0()
                .size_full();
                // The strip's empty space drags the window (the web's `data-tauri-drag-region`);
                // a tab, its controls and anything else a mod handles take their own presses.
                shell::drags_window(div().relative().flex_1().min_w_0().h_full())
                    .child(view)
                    .child(measure)
                    .into_any_element()
            }
            // The stock `tabs` mod draws the strip; without it its place says why.
            None => div()
                .id("tab-strip-missing")
                .flex_1()
                .min_w_0()
                .h_full()
                .px_2()
                .flex()
                .items_center()
                .child(hint(if screens::mods(cx).is_none() {
                    "Mods are off in this window, so nothing draws the tab strip."
                } else {
                    "No mod draws the tab strip. The stock one is restored when the app starts."
                }))
                .into_any_element(),
        };
        let mut main_head = shell::head();
        if !visible {
            // With the sidebar closed, its toggle (and the traffic lights' room) heads the main card.
            main_head = main_head.child(
                shell::drags_window(
                    div()
                        .flex()
                        .flex_none()
                        .items_center()
                        .h_full()
                        .pl(px(inset))
                        .pr(px(TOGGLE_AFTER)),
                )
                .child(shell::sidebar_toggle(
                    tokens,
                    true,
                    needs,
                    sidebar_key.clone(),
                    toggle_sidebar.clone(),
                )),
            );
        }
        main_head = main_head.child(bar);
        if tools.is_none() {
            main_head = main_head.child(
                shell::drags_window(
                    div()
                        .flex()
                        .flex_none()
                        .items_center()
                        .h_full()
                        .pl(px(4.))
                        .pr(px(8.)),
                )
                .child(shell::drawer_toggle(
                    tokens,
                    drawer_key.clone(),
                    toggle_drawer.clone(),
                )),
            );
        }
        let mut area = shell::card(tokens)
            .id("main-card")
            .relative()
            .flex_1()
            .min_w_0()
            .child(main_head);
        match self.tabs.visible() {
            Some(node) => {
                let split = matches!(node, Node::Split { .. });
                let focused = self.tabs.active().map(str::to_string);
                // The room one pane would have here, less the gap and the border around it.
                let room = self.room.clone();
                let measure = canvas(
                    move |bounds, _, _| {
                        let around = px(PANE_GAP + 2.);
                        room.set(Some(size(
                            (bounds.size.width - around).max(px(0.)),
                            (bounds.size.height - around).max(px(0.)),
                        )));
                    },
                    |_, _, _, _| {},
                )
                .absolute()
                .size_full();
                area = area.child(
                    div()
                        .relative()
                        .flex_1()
                        .min_h_0()
                        .p(px(PANE_GAP / 2.))
                        .child(measure)
                        .child(self.node(&node, focused.as_deref(), split, cx)),
                );
            }
            // The stock `start` mod draws what the main area shows with nothing open; without it
            // its place says why.
            None => {
                let home = self
                    .project_home
                    .as_ref()
                    .and(self.screens.inflow("project-home"));
                let start = match home.or_else(|| self.screens.inflow("start")) {
                    Some(view) => div()
                        .flex_1()
                        .min_h_0()
                        .w_full()
                        .child(view)
                        .into_any_element(),
                    None => div()
                        .id("start-missing")
                        .flex_1()
                        .flex()
                        .items_center()
                        .justify_center()
                        .child(hint(if screens::mods(cx).is_none() {
                            "Mods are off in this window, so nothing draws the start page."
                        } else {
                            "No mod draws the start page. The stock one is restored when the app starts."
                        }))
                        .into_any_element(),
                };
                area = area.child(start);
            }
        }
        // In the flow under the panes, so no page's native view covers it.
        if let Some(card) = self.consent_card_view(&tokens, cx) {
            area = area.child(card);
        }
        // Below the cards, on the backdrop, the whole window wide.
        let status = self.screens.inflow("status").map(|view| {
            let (_, height) = self.screens.size("status", cx);
            div().flex_none().w_full().h(px(height)).child(view)
        });
        let notice = self
            .notice
            .clone()
            .or_else(|| self.sidebar.read(cx).notice().map(str::to_string));
        if let Some(notice) = notice {
            area = area.child(
                div()
                    .absolute()
                    .bottom_2()
                    .left_3()
                    .text_xs()
                    .text_color(rgb(DIM_COLOR))
                    .child(notice),
            );
        }
        let floating: Vec<AnyElement> = self
            .screens
            .floating
            .iter()
            .filter_map(|open| self.floating_view(open))
            .collect();
        let overlays = self.peek_view(cx).into_iter();
        let run_ask = self.run_ask_view(&tokens, cx);
        // While a tab is pressed the window follows the pointer wherever it is, before anything
        // under it: what is under a drag does not react to it. While a press a mod follows lasts,
        // the pointer is forwarded to that mod, and only then.
        // Painted after every page's slot: the pages follow what was drawn.
        let pages_follow = self.browser_reconcile();
        let visuals_follow = self.visual_reconcile();
        let follow = (self.drag.is_some() || self.follow.is_some()).then(|| {
            let this = cx.entity().downgrade();
            canvas(
                |_, _, _| {},
                move |_, _, window, _| {
                    let moved = this.clone();
                    window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
                        if phase != DispatchPhase::Capture {
                            return;
                        }
                        let _ = moved.update(cx, |this, cx| {
                            if event.pressed_button == Some(MouseButton::Left) {
                                this.drag_moved(event.position, cx);
                                this.forward_pointer("move", event.position, cx);
                            } else {
                                // The release was not seen: nothing changes.
                                this.drag_ended(false, cx);
                                this.forward_pointer("cancel", event.position, cx);
                            }
                        });
                    });
                    // A new press while one is still followed (its release was never seen): the
                    // followed one ends with nothing changed.
                    let pressed = this.clone();
                    window.on_mouse_event(move |_: &MouseDownEvent, phase, _, cx| {
                        if phase == DispatchPhase::Capture {
                            let _ = pressed.update(cx, |this, cx| this.cancel_follow(cx));
                        }
                    });
                    let released = this.clone();
                    window.on_mouse_event(move |event: &MouseUpEvent, phase, _, cx| {
                        if phase != DispatchPhase::Capture || event.button != MouseButton::Left {
                            return;
                        }
                        let dragged = released
                            .update(cx, |this, cx| {
                                this.forward_pointer("up", event.position, cx);
                                this.drag_ended(true, cx)
                            })
                            .unwrap_or(false);
                        // The release after a drag is not a click on what is under it.
                        if dragged {
                            cx.stop_propagation();
                        }
                    });
                },
            )
            .absolute()
            .top_0()
            .left_0()
            .size_full()
        });
        // A handle held: the window follows the pointer wherever it is, until it is let go.
        let columns = self.column_drag.is_some().then(|| {
            let this = cx.entity().downgrade();
            canvas(
                |_, _, _| {},
                move |_, _, window, _| {
                    let moved = this.clone();
                    window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
                        if phase != DispatchPhase::Capture {
                            return;
                        }
                        let _ = moved.update(cx, |this, cx| {
                            if event.pressed_button == Some(MouseButton::Left) {
                                this.drag_column(event.position.x, cx);
                            } else {
                                this.end_column_drag(cx);
                            }
                        });
                    });
                    let released = this.clone();
                    window.on_mouse_event(move |event: &MouseUpEvent, phase, _, cx| {
                        if phase == DispatchPhase::Capture && event.button == MouseButton::Left {
                            let _ = released.update(cx, |this, cx| this.end_column_drag(cx));
                        }
                    });
                },
            )
            .absolute()
            .top_0()
            .left_0()
            .size_full()
        });
        div()
            .relative()
            .flex()
            .flex_col()
            .size_full()
            .bg(tokens.backdrop)
            .key_context("Workspace")
            .track_focus(&self.root_focus)
            .capture_key_down(cx.listener(|this, event: &KeyDownEvent, window, cx| {
                if this.run_ask_key(event, cx) || this.key(&event.keystroke, window, cx) {
                    cx.stop_propagation();
                }
            }))
            // Passive: the modifiers still reach the terminal or field that has the keyboard.
            .on_modifiers_changed(cx.listener(
                |this, event: &gpui::ModifiersChangedEvent, _, cx| {
                    if this.held != event.modifiers {
                        // Only a change in what the hints show redraws: a Shift typed into a
                        // terminal changes the modifiers but no hint.
                        let before = this.shortcut_hints(cx);
                        this.held = event.modifiers;
                        if this.shortcut_hints(cx) != before {
                            cx.notify();
                        }
                    }
                },
            ))
            .child(
                div()
                    .flex()
                    .flex_1()
                    .min_h_0()
                    .px(px(GUTTER))
                    .pt(px(GUTTER))
                    .children(sidebar_card)
                    .children(sidebar_handle)
                    .child(
                        area.children(overlays)
                            .child(shell::round_corners(tokens.backdrop)),
                    )
                    .children(drawer_handle)
                    .children(drawer_card),
            )
            .children(status)
            // The gutter above the cards is title bar too.
            .child(shell::drags_window(
                div().absolute().top_0().left_0().w_full().h(px(GUTTER)),
            ))
            .children(peek_edge)
            .children(peek_card)
            // Over the whole window: it opens where the pointer was, in window coordinates.
            .children(floating)
            .children(run_ask)
            .children(follow)
            .children(columns)
            .children(pages_follow)
            .children(visuals_follow)
    }
}

/// The close guard's props (`CloseGuardProps`): `subSessions` only for a lead that has some.
fn guard_props(id: &str, label: &str, sub_sessions: usize) -> Value {
    let mut props = json!({ "sessionId": id, "label": label });
    if sub_sessions > 0 {
        props["subSessions"] = json!(sub_sessions);
    }
    props
}

#[cfg(test)]
mod tests {
    use super::{program_in, Settle};
    use serde_json::json;

    #[test]
    fn a_program_is_its_arguments_as_they_are() {
        assert_eq!(
            program_in(&json!(["claude", "--model", "x"]), Some("fix it's bug")),
            Ok(vec![
                "claude".into(),
                "--model".into(),
                "x".into(),
                "fix it's bug".into()
            ])
        );
        assert_eq!(
            program_in(&json!(["sh"]), Some("")),
            Ok(vec!["sh".to_string()])
        );
        for bad in [
            json!([]),
            json!("claude"),
            json!(["claude", ""]),
            json!([1]),
        ] {
            assert!(program_in(&bad, None).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_size_is_applied_once_it_holds_for_two_draws() {
        let mut settle = Settle::<(u32, u32)>::default();
        // A window being dragged passes through sizes; none of them holds.
        assert_eq!(settle.tick((100, 50)), None);
        assert_eq!(settle.tick((110, 50)), None);
        assert_eq!(settle.tick((120, 50)), None);
        // It stops: the second draw at the same size applies it, and only once.
        assert_eq!(settle.tick((120, 50)), Some((120, 50)));
        assert_eq!(settle.tick((120, 50)), None);
        // Shown, the pane sizes itself; when hidden again the same size is applied afresh.
        settle.reset();
        assert_eq!(settle.tick((120, 50)), Some((120, 50)));
    }
}
