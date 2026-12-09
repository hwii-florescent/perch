//! Browser pages: a real web page in a native child view, in the drawer's Browser section or in a browser tab.
//!
//! The web's model (`drawerBrowsers.ts`, `browserPages.ts`, `WorkspaceBrowser.tsx`): a page is named by its key (a
//! drawer page's `drawer\n<id>`, a browser tab's `fileTabKey`), remembers the address, title and icon it last
//! showed (so a restart reopens it), and owns its address bar's draft and dropdown, which a toolbar screen only
//! draws. Only pages on screen are shown, but every open page keeps its view, so closing is how memory comes back.
//!
//! This holds the pages and decides, once per frame, what each view does. [`Browsers::begin_frame`] forgets
//! where pages were; each page slot drawn calls [`Browsers::painted`]; [`Browsers::end_frame`] then creates views
//! on first show, moves them, hides the ones not drawn, and under a cover (a menu, dialog, the page's own address
//! list) hides them and asks for a still picture to draw in their place. Views come from a [`PageFactory`]: the
//! window's draws real WebKit views (`view.rs`, macOS), the tests' record what they were told.
//!
//! A page an agent opened is the one exception ([`Browsers::background`]): its view is made as its tab arrives, shown or
//! not, and while it is not drawn it is parked outside the window's edge instead of hidden, because WebKit all but stops
//! a hidden page's timers and stops its animation frames. It never has the keyboard there. A page the person opened is
//! hidden as ever, and no agent's command makes a view for one.
//!
//! No view exists until the first page is shown or an agent opens one; [`Browsers::live_views`] reaching zero is the
//! window's cue to drop its key monitor (`keys.rs`).

pub mod address;
#[cfg(target_os = "macos")]
mod capture;
pub mod design;
pub mod everyday;
#[cfg(target_os = "macos")]
mod input;
#[cfg(target_os = "macos")]
pub mod keys;
pub mod shelf;
pub mod slot;
#[cfg(target_os = "macos")]
mod unseen;
#[cfg(target_os = "macos")]
pub mod view;
pub mod visual;
#[cfg(target_os = "macos")]
mod webkit;

use address::{address_rows, browser_address, AddressRow, HistoryEntry};
use perch_core::protocol::BrowserPageReport;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::Arc;

/// Where a page is drawn, in window points, origin top left.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Frame {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

impl Frame {
    /// Too small to show (the web's `r.width < 2 || r.height < 2`).
    pub(crate) fn tiny(&self) -> bool {
        self.width < 2. || self.height < 2.
    }
}

/// Where an agent's page goes while nobody looks at it: past the right edge of any window.
pub(crate) const PARKED: f32 = 20_000.;

/// An agent's page that was never drawn is as large as a usual browser window.
const UNSEEN: Frame = Frame {
    x: 0.,
    y: 0.,
    width: 1280.,
    height: 800.,
};

/// What a view tells the window later, from WebKit's own threads and callbacks.
#[derive(Clone, Debug, PartialEq)]
pub enum PageEvent {
    /// The page's committed address, title and favicon address ("" when none).
    Location {
        url: String,
        title: String,
        icon: String,
    },
    /// A still picture of the page (PNG), asked for by [`PageView::snapshot`].
    Snapshot(Arc<Vec<u8>>),
    /// The answer to an agent's command (`browser.command`, [`PageView::evaluate`], [`PageView::picture`]): the page
    /// script's JSON, or `{png, url}` for a picture, or a refusal code for `browser.result`.
    Answer {
        request: String,
        result: Result<Value, String>,
    },
    /// The page opened a popup (`everyday.rs`): its view waits in the factory as `key` ([`PageFactory::adopt`]), at
    /// `url`.
    Popup { key: String, url: String },
    /// The page, a popup, closed itself (`window.close()`).
    Closed,
    /// A load of the page failed, or (None) another load started.
    Load(Option<everyday::Failure>),
    /// What Find found for `query`.
    Found { query: String, found: bool },
    /// A download the page started.
    Download(everyday::DownloadNews),
    /// The page committed its first document of its own: a popup's tab shows from then on (`everyday.rs`).
    Shown,
}

/// One native page view. Calls never block on the page.
pub trait PageView {
    fn set_frame(&mut self, frame: Frame);
    fn set_visible(&mut self, visible: bool);
    fn set_zoom(&mut self, zoom: f64);
    fn navigate(&mut self, url: &str);
    /// `back`, `forward` or `reload`.
    fn act(&mut self, action: Action);
    /// Give the page the keyboard.
    fn focus(&mut self);
    /// Whether the page has the keyboard.
    fn has_focus(&self) -> bool;
    /// Hand the keyboard back to the window's own view if the page has it; whether it had it.
    fn release_focus(&mut self) -> bool;
    /// Ask for a [`PageEvent::Snapshot`].
    fn snapshot(&mut self);
    /// Ask for a [`PageEvent::Location`].
    fn poll_location(&mut self);
    /// Run the core's page script in the page's isolated content world (`perch_core::browser_agent::WORLD`), which
    /// the page can neither see nor call; answers a [`PageEvent::Answer`].
    fn evaluate(&mut self, request: &str, script: &str);
    /// A picture of the page alone (WebKit's own, never the window's): of the box `script` finds in it (an
    /// element's, or the viewport) at the view's `zoom`; answers a [`PageEvent::Answer`] with
    /// `{png, url, foreign, secrets}`, the script's counts of other sites' frames and typed secret fields in the box.
    fn picture(&mut self, request: &str, script: &str, zoom: f64);
    /// Design mode's highlight over the page, in the view's points from its top left (None: no highlight). The window
    /// draws it; the page cannot see it.
    fn highlight(&mut self, rect: Option<Frame>);
    /// The page's requests (`perch browser network`): `script` reads what the page recorded, and the view adds what its
    /// navigation delegate saw of the main document (`document`, `failures`); answers a [`PageEvent::Answer`].
    fn network(&mut self, request: &str, script: &str) {
        self.evaluate(request, script);
    }
    /// The page as a PDF (`perch browser pdf`): `script` counts other sites' frames and typed secret fields in the
    /// whole page, then WebKit makes the PDF; answers `{pdf, url, foreign, secrets}`.
    fn pdf(&mut self, request: &str, script: &str) {
        self.evaluate(request, script);
    }
    /// Whether Safari's Web Inspector may attach to the page (Settings > General > Browser, macOS 13.3 and later).
    fn set_inspectable(&mut self, _on: bool) {}
    /// The page's appearance (`prefers-color-scheme`): dark, light, or None for the system's.
    fn set_appearance(&mut self, _dark: Option<bool>) {}
    /// Find `query` in the page, the next match or (`backwards`) the one before; answers [`PageEvent::Found`].
    fn find(&mut self, _query: &str, _backwards: bool) {}
    /// The page is called `key` from now on (a popup adopted as a tab).
    fn rename(&mut self, _key: &str) {}
    /// When the person last pressed a key in the page, clicked it or scrolled it (`keys.rs` stamps it).
    fn person_input_at(&self) -> Option<std::time::Instant> {
        None
    }
    /// An agent is about to act on the page: from now on it holds the keyboard only when the person gives it
    /// (`keys.rs`).
    fn agent_acted(&mut self) {}
    /// Whether the page may keep the keyboard it has (`keys::may_hold`).
    fn may_hold_keyboard(&self) -> bool {
        true
    }
    /// The page is seen without the keyboard.
    fn lost_keyboard(&mut self) {}
    /// Whether the view sends an agent's click, drag and keys as real input (`perch_core::browser_agent::INPUT_CAPABILITY`):
    /// the page script then plans them instead of dispatching its own events.
    fn native_input(&self) -> bool {
        false
    }
    /// Time passes: a shown page's keyboard switch (`agent_acted`) goes off once the action has settled.
    fn relax_keyboard(&mut self, _parked: bool) {}
    /// An agent's action may raise a dialog: it is answered `accept`, `dismiss`, or with that text (a prompt).
    /// `origin` is the page's: a dialog of another site's frame is dismissed.
    fn agent_dialogs(&mut self, _answer: &str, _origin: &str) {}
    /// `where`: the page script's answer, with where Back and Forward would go (`back`, `forward`).
    fn locate(&mut self, request: &str, script: &str) {
        self.evaluate(request, script);
    }
    /// Where Back and Forward would go now, from WebKit's own history of the page.
    fn history(&self) -> (Option<String>, Option<String>) {
        (None, None)
    }
    /// Whether there is a page at all: not when WebKit made no view.
    fn made(&self) -> bool {
        true
    }
    /// End the page and its WebKit content process.
    fn close(self: Box<Self>);
}

/// The page script for an agent's command, built here from the call the core sent (`args.call`,
/// `browser.own-scripts.v1`). This window runs only the script it ships, never code a core sends, and refuses a call
/// that does not fit `verb` (`bad_request`). What an action may do is the window's to say from the page `url` it
/// shows: the site it acts on (a page elsewhere does nothing), typing into a secret field only on a local page, and the
/// site its address goes to.
fn own_script(verb: &str, call: &Value, url: &str, native: bool) -> Result<String, &'static str> {
    use perch_core::browser_agent::{self as rules, Verb};
    let mut call = call.as_object().cloned().ok_or("bad_request")?;
    let said = call
        .get("verb")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let said = said.as_str();
    let fits = match verb {
        "where" | "snapshot" | "text" | "console" | "network" | "style" => said == verb,
        "shot" | "pdf" => said == "box",
        _ => {
            Verb::parse(verb).is_some_and(|v| v.acts() && v != Verb::Open)
                && said == "act"
                && call.get("action").and_then(Value::as_str) == Some(verb)
        }
    };
    if !fits {
        return Err("bad_request");
    }
    if !matches!(said, "act" | "where") {
        call.insert(
            "at".into(),
            serde_json::json!(rules::origin(url).unwrap_or_else(|| "null".into())),
        );
    }
    if said == "act" {
        let destination = call
            .get("url")
            .and_then(Value::as_str)
            .and_then(rules::origin);
        call.insert(
            "origin".into(),
            serde_json::json!(rules::origin(url).unwrap_or_default()),
        );
        call.insert(
            "secretOk".into(),
            serde_json::json!(rules::is_loopback(url)),
        );
        call.insert("destination".into(), serde_json::json!(destination));
        // Real input where the view has it (a plan for the window to send); the core never says so.
        call.insert("native".into(), serde_json::json!(native));
    }
    Ok(rules::page_script(&Value::Object(call)))
}

/// Makes views; `url` is where the new page starts (always one [`navigable`] allows).
pub trait PageFactory {
    /// A page `key` over `frame` loading `url`, in `profile`'s data store (`everyday.rs`).
    fn create(
        &mut self,
        key: &str,
        url: &str,
        frame: Frame,
        zoom: f64,
        profile: &str,
    ) -> Box<dyn PageView>;
    /// Whether WebKit keeps named data stores here (macOS 14 and later), which every profile but Default needs.
    fn named_stores(&self) -> bool {
        false
    }
    /// Clear every cookie and all site data of `store` (None: the default store); [`Self::take_cleared`] says when.
    fn clear_store(&mut self, _store: Option<[u8; 16]>) {}
    /// The stores cleared since last asked.
    fn take_cleared(&mut self) -> Vec<Option<[u8; 16]>> {
        Vec::new()
    }
    /// Remove named `store` and its data; no view uses it any more.
    fn remove_store(&mut self, _store: [u8; 16]) {}
    /// Try again the removals WebKit refused while a closed view still had its store open (each second).
    fn retry_removals(&mut self) {}
    /// The view WebKit made for popup `key` ([`PageEvent::Popup`]), handed over once.
    fn adopt(&mut self, _key: &str) -> Option<Box<dyn PageView>> {
        None
    }
    /// Ask each active download how far it is ([`PageEvent::Download`]).
    fn poll_downloads(&mut self) {}
    /// Cancel download `id`.
    fn cancel_download(&mut self, _id: u64) {}
    /// Show a downloaded file in Finder.
    fn reveal(&mut self, _path: &std::path::Path) {}
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Back,
    Forward,
    Reload,
}

/// Whether a page may go to `url`: the web (`http(s)`) or a blank page. Never a local file: a link a program printed
/// opens in a file tab (DECISIONS 2026-11-28) and nothing asks a browser page for one, so a kept, typed,
/// page-initiated or popup `file:` is refused like every other scheme, and a kept one reopens on an empty bar.
pub fn navigable(url: &str) -> bool {
    url == "about:blank" || address::web_url(url).is_some()
}

/// What a page last showed, kept so a restart reopens it and the tab strip can name it before its view exists.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
pub struct PageMeta {
    pub url: String,
    pub title: String,
    pub icon: String,
}

/// A favicon address a screen may load: http(s) or an inline image, nothing else (`safeIcon`).
pub fn safe_icon(icon: &str) -> String {
    let lower = icon.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:image/")
    {
        icon.to_string()
    } else {
        String::new()
    }
}

/// A page of a workspace's drawer.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DrawerPage {
    pub id: String,
    pub workspace_id: String,
    pub url: String,
}

/// A drawer page's key (a browser tab's is its tab key).
pub fn drawer_key(id: &str) -> String {
    format!("drawer\n{id}")
}

/// The address bar's state while typing (`WorkspaceBrowser.tsx`).
#[derive(Debug, Default)]
pub struct Address {
    pub draft: String,
    editing: bool,
    dirty: bool,
    open: bool,
    picked: Option<usize>,
    history: Vec<HistoryEntry>,
    /// The typed text `history` answers.
    history_for: Option<String>,
    suggestions: Vec<String>,
    suggestions_for: Option<String>,
}

/// The person's browser settings.
#[derive(Clone, Debug, Default)]
pub struct Prefs {
    pub engine: Option<String>,
    pub suggestions: bool,
    /// Safari's Web Inspector may attach to pages (`browserWebInspector`, off unless the person turned it on).
    pub inspectable: bool,
    /// The profiles the person made, once known from a core that keeps them (`Browsers::set_profiles`).
    pub profiles: Option<Vec<perch_core::settings::BrowserProfile>>,
}

/// What a key in the address bar did.
#[derive(Debug, PartialEq, Eq)]
pub enum KeyResult {
    /// The key was the bar's: the screen must not act on it.
    Handled,
    /// Not the bar's (any other key): it types as usual.
    Pass,
}

struct Page {
    meta: PageMeta,
    view: Option<Box<dyn PageView>>,
    address: Address,
    /// Where it was drawn this frame.
    painted: Option<Frame>,
    /// An agent opened it: it stays live, parked out of sight, while it is not drawn.
    background: bool,
    /// The pane it was last drawn in.
    pane: Frame,
    /// What the view was last told.
    frame: Option<Frame>,
    /// On screen (a parked page is not).
    visible: bool,
    zoom: Option<f64>,
    /// What the view was last told of the Web Inspector.
    inspectable: Option<bool>,
    snapshot: Option<Arc<Vec<u8>>>,
    snapshot_asked: bool,
    /// Take the keyboard once shown and uncovered (the web's `focusPending`).
    focus_pending: bool,
    /// When the view last came on screen, in milliseconds since the epoch (`browser.pages`' `focusedAt`).
    shown_at: Option<u64>,
    /// It had the keyboard when hidden: give it back on return.
    focus_back: bool,
    /// Its failed load, Find and own zoom (`everyday.rs`).
    everyday: everyday::PageState,
}

impl Page {
    fn new(meta: PageMeta) -> Self {
        Page {
            address: Address {
                draft: meta.url.clone(),
                ..Address::default()
            },
            meta,
            view: None,
            painted: None,
            background: false,
            pane: UNSEEN,
            frame: None,
            visible: false,
            zoom: None,
            inspectable: None,
            snapshot: None,
            snapshot_asked: false,
            focus_pending: false,
            shown_at: None,
            focus_back: false,
            everyday: everyday::PageState::default(),
        }
    }
    fn started(&self) -> bool {
        !self.meta.url.is_empty()
    }
    fn hide(&mut self) {
        if let Some(view) = self.view.as_mut() {
            if self.visible {
                self.focus_back |= view.release_focus();
                // An agent's page is parked instead ([`Page::park`]).
                if !self.background {
                    view.set_visible(false);
                }
                self.visible = false;
            }
        }
    }
    /// It has a view with a page in it.
    fn live(&self) -> bool {
        self.view.as_ref().is_some_and(|view| view.made())
    }
    /// An agent's page that is not on screen: live, as large as when last drawn, outside the window, without the
    /// keyboard. Its view is made by `factory` when there is none. Nothing for any other page.
    fn park(&mut self, key: &str, zoom: f64, factory: &mut dyn PageFactory) {
        if !self.background || self.visible || !self.started() {
            return;
        }
        let (frame, zoom) = self.everyday.placed(self.pane, zoom);
        let frame = Frame {
            x: PARKED,
            y: 0.,
            ..frame
        };
        let made = self.view.is_none();
        let view = self.view.get_or_insert_with(|| {
            factory.create(key, &self.meta.url, frame, zoom, self.everyday.profile())
        });
        if let Some(dark) = self.everyday.appearance_due(made) {
            view.set_appearance(dark);
        }
        if self.frame != Some(frame) {
            view.set_frame(frame);
            self.frame = Some(frame);
        }
        if self.zoom != Some(zoom) {
            view.set_zoom(zoom);
            self.zoom = Some(zoom);
        }
        if made {
            view.agent_acted();
        }
    }
}

/// What the window keeps per page between launches, in `browser.json` beside its frame file.
#[derive(Debug, Default, Deserialize, Serialize)]
struct Kept {
    #[serde(default)]
    drawer: Vec<DrawerPage>,
    #[serde(default)]
    pages: BTreeMap<String, PageMeta>,
    /// Each page's profile, when not Default (`everyday.rs`).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    profiles: BTreeMap<String, String>,
}

/// Every browser page of one window.
pub struct Browsers {
    pages: HashMap<String, Page>,
    drawer: Vec<DrawerPage>,
    /// The drawer page each workspace shows; the newest when unset.
    active: HashMap<String, String>,
    factory: Box<dyn PageFactory>,
    file: Option<PathBuf>,
    pub prefs: Prefs,
    new_id: Box<dyn FnMut() -> String>,
    /// The window is active ([`Browsers::window_active`]).
    window_is_active: bool,
    /// The window's zoom, as of the last frame.
    zoom: f64,
    /// Pages in Design mode (`design.rs`).
    designs: HashMap<String, design::Design>,
    /// Design mode's latest request number, for every page of the window: an answer meant for an earlier Design mode
    /// on a page (turned off and on again) never matches a new request.
    requests: u64,
    /// The window's downloads shelf (`everyday.rs`).
    downloads: shelf::Shelf,
}

/// Milliseconds since the epoch.
fn now_ms() -> Option<u64> {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|since| since.as_millis() as u64)
}

impl Browsers {
    pub fn new(factory: Box<dyn PageFactory>, new_id: Box<dyn FnMut() -> String>) -> Self {
        Browsers {
            pages: HashMap::new(),
            drawer: Vec::new(),
            active: HashMap::new(),
            factory,
            file: None,
            prefs: Prefs::default(),
            new_id,
            window_is_active: false,
            zoom: 1.,
            designs: HashMap::new(),
            requests: 0,
            downloads: shelf::Shelf::default(),
        }
    }

    /// Reads the pages kept in `file`, if it is there and whole, and keeps them there from now on.
    pub fn kept_in(mut self, file: PathBuf) -> Self {
        let kept: Kept = std::fs::read(&file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        self.drawer = kept.drawer;
        for (key, mut meta) in kept.pages {
            // A stored address is untrusted: only one a page may show comes back.
            if !meta.url.is_empty() && !navigable(&meta.url) {
                meta.url.clear();
            }
            meta.icon = safe_icon(&meta.icon);
            let mut page = Page::new(meta);
            let profile = kept.profiles.get(&key).map_or("", String::as_str);
            page.everyday.keep_profile(&key, profile);
            self.pages.insert(key, page);
        }
        self.file = Some(file);
        self
    }

    fn save(&self) {
        let Some(file) = &self.file else { return };
        let mut kept = Kept {
            drawer: self.drawer.clone(),
            pages: self
                .pages
                .iter()
                .filter(|(_, page)| page.started() && !page.everyday.waiting())
                // An agent's page is never kept: a client that restores it would open it with the person's logins.
                .filter(|(key, _)| !key.contains(perch_core::browser_agent::AGENT_TAB))
                .map(|(key, page)| (key.clone(), page.meta.clone()))
                .collect(),
            profiles: BTreeMap::new(),
        };
        kept.profiles = (kept.pages.keys())
            .filter_map(|key| {
                Some((
                    key.clone(),
                    self.pages.get(key)?.everyday.profile().to_string(),
                ))
            })
            .filter(|(_, profile)| !profile.is_empty())
            .collect();
        // Convenience only, as the web's localStorage: a failed write loses nothing open.
        if let Ok(bytes) = serde_json::to_vec_pretty(&kept) {
            let _ = std::fs::write(file, bytes);
        }
    }

    /// Views alive now.
    pub fn live_views(&self) -> usize {
        self.pages.values().filter(|p| p.view.is_some()).count()
    }

    /// A page's state (address, title, icon), or the default for an unknown key.
    pub fn meta(&self, key: &str) -> PageMeta {
        self.pages
            .get(key)
            .map(|p| p.meta.clone())
            .unwrap_or_default()
    }

    /// Opens (or finds) the page named `key`, starting at `url` ("" for an empty bar).
    pub fn ensure(&mut self, key: &str, url: &str) {
        self.pages.entry(key.to_string()).or_insert_with(|| {
            let url = if navigable(url) { url } else { "" };
            let mut page = Page::new(PageMeta {
                url: url.into(),
                ..PageMeta::default()
            });
            page.everyday.keep_profile(key, "");
            page
        });
    }

    // ---- The drawer (`drawerBrowsers.ts`) ----

    /// The workspace's drawer pages, oldest first.
    pub fn drawer_pages(&self, workspace: &str) -> Vec<&DrawerPage> {
        self.drawer
            .iter()
            .filter(|p| p.workspace_id == workspace)
            .collect()
    }

    /// The workspaces with drawer pages.
    pub fn drawer_workspaces(&self) -> Vec<String> {
        self.drawer.iter().map(|p| p.workspace_id.clone()).collect()
    }

    /// The page the drawer shows: the selected one, else the newest.
    pub fn drawer_shown(&self, workspace: &str) -> Option<String> {
        let pages = self.drawer_pages(workspace);
        let active = self.active.get(workspace);
        pages
            .iter()
            .find(|p| Some(&p.id) == active)
            .or(pages.last())
            .map(|p| p.id.clone())
    }

    /// A new empty drawer page, shown; its id.
    pub fn drawer_open(&mut self, workspace: &str) -> String {
        let id = (self.new_id)();
        self.drawer_open_as(workspace, &id);
        id
    }

    /// A new empty drawer page named `id` (a screen names the page it opens), shown. An id already open is shown.
    pub fn drawer_open_as(&mut self, workspace: &str, id: &str) {
        if self.drawer.iter().any(|p| p.id == id) {
            self.active.insert(workspace.into(), id.into());
            return;
        }
        let id = id.to_string();
        self.drawer.push(DrawerPage {
            id: id.clone(),
            workspace_id: workspace.into(),
            url: String::new(),
        });
        self.active.insert(workspace.into(), id.clone());
        self.ensure(&drawer_key(&id), "");
        self.save();
    }

    pub fn drawer_select(&mut self, workspace: &str, id: &str) {
        self.active.insert(workspace.into(), id.into());
    }

    pub fn drawer_close(&mut self, id: &str) {
        self.drawer.retain(|p| p.id != id);
        self.close(&drawer_key(id));
    }

    /// Closes every drawer page of the workspace; the caller closes its browser tabs (`tab_keys`).
    pub fn drawer_close_all(&mut self, workspace: &str, tab_keys: &[String]) {
        let ids: Vec<String> = self
            .drawer_pages(workspace)
            .iter()
            .map(|p| p.id.clone())
            .collect();
        for id in ids {
            self.drawer_close(&id);
        }
        for key in tab_keys {
            self.close(key);
        }
    }

    /// Ends a page: its view, and what it remembered.
    pub fn close(&mut self, key: &str) {
        self.designs.remove(key);
        if let Some(mut page) = self.pages.remove(key) {
            if let Some(mut view) = page.view.take() {
                view.release_focus();
                view.close();
            }
        }
        for popup in self.waiting_popups_of(key) {
            self.close(&popup);
        }
        self.save();
    }

    /// Page `key`, which an agent opened, is live from now on whether or not it is drawn. Whether that is new.
    pub fn background(&mut self, key: &str) -> bool {
        let Some(page) = self.pages.get_mut(key) else {
            return false;
        };
        let live = page.live();
        page.background = true;
        page.park(key, self.zoom, &mut *self.factory);
        !live && page.live()
    }

    /// Whether the window has page `key`, live or not.
    pub fn has(&self, key: &str) -> bool {
        self.pages.contains_key(key)
    }

    /// Whether page `key` is one `background` keeps live.
    pub fn in_background(&self, key: &str) -> bool {
        self.pages.get(key).is_some_and(|page| page.background)
    }

    /// Whether the person is using page `key` now (`perch_core::browser_agent::QUIET`).
    pub fn in_use(&self, key: &str) -> bool {
        self.pages
            .get(key)
            .and_then(|page| page.view.as_ref()?.person_input_at())
            .is_some_and(|at| at.elapsed() < perch_core::browser_agent::QUIET)
    }

    // ---- Each frame ----

    pub fn begin_frame(&mut self) {
        for page in self.pages.values_mut() {
            page.painted = None;
        }
    }

    /// The slot for `key` was drawn at `frame` this frame.
    pub fn painted(&mut self, key: &str, frame: Frame) {
        if let Some(page) = self.pages.get_mut(key) {
            page.painted = Some(frame);
        }
    }

    /// The still picture to draw in `key`'s place while it is covered (None: draw the plain fill).
    pub fn snapshot(&self, key: &str) -> Option<Arc<Vec<u8>>> {
        self.pages.get(key).and_then(|p| p.snapshot.clone())
    }

    /// Whether `key` is covered: drawn, but with its view hidden under something.
    pub fn covered(&self, key: &str, cover: bool) -> bool {
        self.pages
            .get(key)
            .is_some_and(|p| p.started() && (cover || p.address.open))
    }

    /// Makes views agree with what was drawn: `cover` is true while a menu, dialog or other floating screen (or
    /// Settings) is open over the window; `zoom` is the window's.
    pub fn end_frame(&mut self, cover: bool, zoom: f64) -> bool {
        let mut changed = false;
        let inspectable = self.prefs.inspectable;
        self.zoom = zoom;
        for (key, page) in self.pages.iter_mut() {
            let was = page.visible;
            let covered = cover || page.address.open;
            // Its pane at the page's own zoom on top of the window's, or its viewport (`everyday.rs`).
            let painted = page.painted.filter(|f| !f.tiny());
            page.pane = painted.unwrap_or(page.pane);
            match painted.map(|frame| page.everyday.placed(frame, zoom)) {
                Some((frame, zoom)) if page.started() && !covered => {
                    let made = page.view.is_none();
                    let view = page.view.get_or_insert_with(|| {
                        let profile = page.everyday.profile();
                        self.factory
                            .create(key, &page.meta.url, frame, zoom, profile)
                    });
                    if let Some(dark) = page.everyday.appearance_due(made) {
                        view.set_appearance(dark);
                    }
                    if page.frame != Some(frame) {
                        view.set_frame(frame);
                        page.frame = Some(frame);
                    }
                    if page.zoom != Some(zoom) {
                        view.set_zoom(zoom);
                        page.zoom = Some(zoom);
                    }
                    if !page.visible {
                        view.set_visible(true);
                        page.visible = true;
                        page.shown_at = now_ms();
                    }
                    page.snapshot = None;
                    page.snapshot_asked = false;
                    if (page.focus_pending || page.focus_back) && !page.address.editing {
                        view.focus();
                        page.focus_pending = false;
                        page.focus_back = false;
                    }
                }
                Some(_) if page.started() && page.visible => {
                    // Covered: a picture in its place, asked for while the page still draws.
                    if !page.snapshot_asked {
                        if let Some(view) = page.view.as_mut() {
                            view.snapshot();
                        }
                        page.snapshot_asked = true;
                    }
                    page.hide();
                }
                _ => page.hide(),
            }
            page.park(key, zoom, &mut *self.factory);
            if page.inspectable != Some(inspectable) {
                if let Some(view) = page.view.as_mut() {
                    view.set_inspectable(inspectable);
                    page.inspectable = Some(inspectable);
                }
            }
            changed |= page.visible != was;
        }
        changed
    }

    /// A view's later answer.
    pub fn on_event(&mut self, key: &str, event: PageEvent) {
        self.keep_keyboard_out();
        let Some(page) = self.pages.get_mut(key) else {
            // A download of a page closed since.
            self.everyday_event(key, &event);
            return;
        };
        match event {
            PageEvent::Snapshot(png) => {
                if page.snapshot_asked && !page.visible {
                    page.snapshot = Some(png);
                }
            }
            // The window sends it to the core (`browser.result`); nothing here changes.
            PageEvent::Answer { .. } => {}
            PageEvent::Location { url, title, icon } => {
                if url.is_empty() || !navigable(&url) {
                    return;
                }
                let same = page.meta.url == url;
                let meta = PageMeta {
                    title: if title.is_empty() && same {
                        page.meta.title.clone()
                    } else {
                        title
                    },
                    icon: safe_icon(&icon),
                    url,
                };
                if !page.address.editing {
                    page.address.draft = meta.url.clone();
                }
                if meta != page.meta {
                    page.meta = meta;
                    if let Some(id) = key.strip_prefix("drawer\n") {
                        if let Some(drawer) = self.drawer.iter_mut().find(|p| p.id == id) {
                            drawer.url = page.meta.url.clone();
                        }
                    }
                    self.save();
                }
            }
            event => {
                self.everyday_event(key, &event);
            }
        }
    }

    /// The workspace page `key` belongs to: a drawer page's, or a browser tab's (its id starts with it).
    pub fn workspace_of(&self, key: &str) -> Option<String> {
        if let Some(id) = key.strip_prefix("drawer\n") {
            return self
                .drawer
                .iter()
                .find(|p| p.id == id)
                .map(|p| p.workspace_id.clone());
        }
        let (workspace, rest) = key.split_once('\n')?;
        rest.starts_with("\0browser\n")
            .then(|| workspace.to_string())
    }

    /// What an agent may be pointed at (`browser.pages`): the window's browser tabs (`tabs`, every strip's) and
    /// drawer pages with a web address, each with its workspace, whether it is on screen and when the person last had
    /// it in front of them (shown, or its window made active). A page closed elsewhere has left the strips, so it is
    /// not listed while its view lingers; a tab this window never showed is listed by its address and answers
    /// `page_not_shown`. In key order, so an unchanged set compares equal.
    pub fn report(&self, tabs: &[String]) -> Vec<BrowserPageReport> {
        let drawer = self
            .drawer
            .iter()
            .map(|p| (drawer_key(&p.id), p.url.clone()));
        let tabs = tabs.iter().map(|key| {
            let url = key
                .split_once("\n\0browser\n")
                .map(|(_, url)| url.to_string());
            (key.clone(), url.unwrap_or_default())
        });
        let mut pages: Vec<BrowserPageReport> = tabs
            .chain(drawer)
            .filter_map(|(key, address)| {
                let page = self.pages.get(&key).filter(|page| page.started());
                let meta = page.map_or_else(
                    || PageMeta {
                        url: address,
                        ..PageMeta::default()
                    },
                    |page| page.meta.clone(),
                );
                address::web_url(&meta.url)?;
                let on_screen = page.is_some_and(|page| page.visible);
                let shown = page.and_then(|page| page.shown_at);
                let opener = self.popup_opener(&key);
                Some(BrowserPageReport {
                    workspace_id: self.workspace_of(&key)?,
                    key,
                    url: meta.url,
                    title: meta.title,
                    on_screen,
                    focused_at: shown,
                    engine: Some("webkit".into()),
                    live: page.is_some_and(Page::live),
                    opener,
                })
            })
            .collect();
        pages.sort_by(|a, b| a.key.cmp(&b.key));
        pages.dedup_by(|a, b| a.key == b.key);
        pages
    }

    /// Whether the window is the active one: becoming active puts its shown pages in front of the person again
    /// (`browser.pages`' `focusedAt`), which they keep once hidden.
    pub fn window_active(&mut self, active: bool) {
        if active && !self.window_is_active {
            for page in self.pages.values_mut().filter(|page| page.visible) {
                page.shown_at = now_ms();
            }
        }
        self.window_is_active = active;
    }

    /// An agent's command for page `key` (`browser.command`), run on its live view and answered later as a
    /// [`PageEvent::Answer`]. It never makes a view: `Err` is the code to answer at once (`page_not_shown` for a
    /// page without a view, such as a tab this window never showed, `not_on_screen` for a picture of a hidden one: an
    /// agent's own page is never hidden).
    pub fn command(
        &mut self,
        key: &str,
        request: &str,
        verb: &str,
        script: Option<&str>,
    ) -> Result<(), &'static str> {
        let script = script.ok_or("bad_request")?;
        let page = self.pages.get_mut(key).ok_or("page_not_shown")?;
        let (drawn, zoom) = (page.visible || page.background, page.zoom.unwrap_or(1.0));
        let view = page.view.as_mut().ok_or("page_not_shown")?;
        match verb {
            "shot" | "pdf" if !drawn => return Err("not_on_screen"),
            "shot" => view.picture(request, script, zoom),
            "pdf" => view.pdf(request, script),
            "network" => view.network(request, script),
            "where" => view.locate(request, script),
            _ => view.evaluate(request, script),
        }
        Ok(())
    }

    /// An agent's command as the window runs it, through [`Browsers::command`] (answered when the page answers). An
    /// action (any verb that is not a read) within `perch_core::browser_agent::QUIET` of the person's own input to the
    /// page is refused (`person_is_using_page`; the core asks again). A navigation runs in the page's script too, so
    /// its check of where the page is and going elsewhere are one step; `goto` must still name an address the window
    /// would open itself.
    pub fn agent_command(
        &mut self,
        key: &str,
        request: &str,
        verb: &str,
        args: &Value,
    ) -> Result<(), &'static str> {
        let reads = matches!(
            verb,
            "snapshot" | "text" | "shot" | "console" | "network" | "pdf" | "where" | "style"
        );
        let url = self.url(key);
        if !reads {
            let page = self.pages.get(key).ok_or("page_not_shown")?;
            page.view.as_ref().ok_or("page_not_shown")?;
            if self.in_use(key) {
                return Err("person_is_using_page");
            }
        }
        let call = &args["call"];
        let native = self
            .pages
            .get(key)
            .and_then(|page| page.view.as_ref())
            .is_some_and(|view| view.native_input());
        let script = own_script(verb, call, &url, native)?;
        if verb == "goto"
            && !call["url"]
                .as_str()
                .is_some_and(|url| navigable(url) && url != "about:blank")
        {
            return Err("bad_request");
        }
        // The window sets a viewport itself once the page's script answers that the call passed its checks.
        if verb == "viewport" {
            let viewport =
                everyday::Viewport::from_value(&call["viewport"]).ok_or("bad_request")?;
            self.ask_viewport(key, request, viewport);
        }
        if !reads {
            if let Some(view) = self.pages.get_mut(key).and_then(|page| page.view.as_mut()) {
                view.agent_acted();
                // A dialog this action raises gets the agent's answer, or is dismissed.
                if call["action"].is_string() {
                    view.agent_dialogs(
                        call["dialog"].as_str().unwrap_or("dismiss"),
                        &perch_core::browser_agent::origin(&url).unwrap_or_default(),
                    );
                }
            }
        }
        self.command(key, request, verb, Some(&script))
    }

    /// The address page `key` shows now, as the window knows it (empty for none).
    pub fn url(&self, key: &str) -> String {
        self.pages
            .get(key)
            .map(|page| page.meta.url.clone())
            .unwrap_or_default()
    }

    /// Where Back and Forward would go from page `key` now (`PageView::history`).
    pub fn history(&self, key: &str) -> (Option<String>, Option<String>) {
        self.pages
            .get(key)
            .and_then(|page| page.view.as_ref())
            .map_or((None, None), |view| view.history())
    }

    /// WebKit hands a page the window's keyboard when its script focuses an element, whenever that runs: a page an agent
    /// acted on that has it without the person giving it gives it back (`keys::may_hold`), and a page without it is
    /// noted so. Called on every page event and frame; the key monitor (`keys.rs`) also keeps keys from it meanwhile.
    pub fn keep_keyboard_out(&mut self) {
        for page in self.pages.values_mut() {
            let parked = page.background && !page.visible;
            let Some(view) = page.view.as_mut() else {
                continue;
            };
            if !view.has_focus() {
                view.lost_keyboard();
            } else if parked || !view.may_hold_keyboard() {
                view.release_focus();
            }
            view.relax_keyboard(parked);
        }
    }

    /// Ask every shown page, and every one an agent opened, where it is now (the web polls each second while shown).
    pub fn poll(&mut self) {
        let live = |page: &&mut Page| page.visible || page.background;
        for page in self.pages.values_mut().filter(live) {
            if let Some(view) = page.view.as_mut() {
                view.poll_location();
            }
        }
    }

    /// Whether any page has the keyboard.
    pub fn page_has_keyboard(&self) -> bool {
        self.pages
            .values()
            .any(|p| p.view.as_ref().is_some_and(|v| p.visible && v.has_focus()))
    }

    /// Hands the keyboard back to the window if page `key` has it, and drops a request to give it the keyboard; whether it had it.
    pub fn release_keyboard(&mut self, key: &str) -> bool {
        let Some(page) = self.pages.get_mut(key) else {
            return false;
        };
        page.focus_pending = false;
        page.focus_back = false;
        page.view.as_mut().is_some_and(|v| v.release_focus())
    }

    /// Give `key` the keyboard as soon as it shows (opening or picking a page, Enter in its bar).
    pub fn focus(&mut self, key: &str) {
        if let Some(page) = self.pages.get_mut(key) {
            page.focus_pending = true;
        }
    }

    /// Back, forward or reload.
    pub fn act(&mut self, key: &str, action: Action) {
        if let Some(view) = self.pages.get_mut(key).and_then(|p| p.view.as_mut()) {
            view.act(action);
        }
    }

    // ---- The address bar ----

    pub fn address(&self, key: &str) -> Option<&Address> {
        self.pages.get(key).map(|p| &p.address)
    }

    /// The text the dropdown is for: what was typed, or "" (recent pages) before typing.
    pub fn typed(&self, key: &str) -> Option<String> {
        let address = &self.pages.get(key)?.address;
        address.open.then(|| {
            if address.dirty {
                address.draft.clone()
            } else {
                String::new()
            }
        })
    }

    /// The dropdown's rows (empty while closed).
    pub fn rows(&self, key: &str) -> Vec<AddressRow> {
        let Some(page) = self.pages.get(key) else {
            return Vec::new();
        };
        let a = &page.address;
        if !a.open {
            return Vec::new();
        }
        let typed = if a.dirty { a.draft.as_str() } else { "" };
        let history: &[HistoryEntry] = if a.history_for.as_deref() == Some(typed) {
            &a.history
        } else {
            &[]
        };
        let suggestions: &[String] = if self.prefs.suggestions
            && a.suggestions_for.as_deref() == Some(typed)
            && !typed.trim().is_empty()
        {
            &a.suggestions
        } else {
            &[]
        };
        address_rows(typed, history, suggestions, self.prefs.engine.as_deref())
    }

    pub fn picked(&self, key: &str) -> Option<usize> {
        self.pages.get(key).and_then(|p| p.address.picked)
    }

    /// The core's history for `typed`; an answer for older text is dropped.
    pub fn set_history(&mut self, key: &str, typed: &str, found: Vec<HistoryEntry>) {
        if let Some(page) = self.pages.get_mut(key) {
            page.address.history = found;
            page.address.history_for = Some(typed.into());
        }
    }

    /// The engine's suggestions for `typed`; an answer for older text is dropped.
    pub fn set_suggestions(&mut self, key: &str, typed: &str, found: Vec<String>) {
        if let Some(page) = self.pages.get_mut(key) {
            page.address.suggestions = found;
            page.address.suggestions_for = Some(typed.into());
        }
    }

    pub fn address_change(&mut self, key: &str, value: &str) {
        if let Some(a) = self.pages.get_mut(key).map(|p| &mut p.address) {
            a.draft = value.into();
            a.dirty = true;
            a.open = true;
            a.picked = None;
        }
    }

    pub fn address_focus(&mut self, key: &str) {
        if let Some(a) = self.pages.get_mut(key).map(|p| &mut p.address) {
            a.editing = true;
        }
    }

    pub fn address_blur(&mut self, key: &str) {
        if let Some(a) = self.pages.get_mut(key).map(|p| &mut p.address) {
            a.editing = false;
            a.open = false;
            a.dirty = false;
            a.picked = None;
        }
    }

    /// A key in the address bar (DOM names: `ArrowDown`, `ArrowUp`, `Escape`, `Enter`).
    pub fn address_key(&mut self, key: &str, name: &str) -> KeyResult {
        let rows = self.rows(key);
        let Some(page) = self.pages.get_mut(key) else {
            return KeyResult::Pass;
        };
        let a = &mut page.address;
        match name {
            "ArrowDown" | "ArrowUp" => {
                if !a.open {
                    a.open = true;
                } else if !rows.is_empty() {
                    let n = rows.len();
                    a.picked = Some(match (name, a.picked) {
                        ("ArrowDown", None) => 0,
                        ("ArrowDown", Some(i)) => (i + 1) % n,
                        (_, None | Some(0)) => n - 1,
                        (_, Some(i)) => i - 1,
                    });
                }
                KeyResult::Handled
            }
            "Escape" => {
                if a.open && !rows.is_empty() {
                    a.open = false;
                    a.picked = None;
                } else {
                    a.draft = page.meta.url.clone();
                    a.dirty = false;
                }
                KeyResult::Handled
            }
            "Enter" => {
                let target = match a.picked.and_then(|i| rows.get(i)) {
                    Some(row) => Some(row.url.clone()),
                    None => browser_address(&a.draft, self.prefs.engine.as_deref()),
                };
                if let Some(target) = target {
                    self.go(key, &target);
                }
                KeyResult::Handled
            }
            _ => KeyResult::Pass,
        }
    }

    /// Choose a dropdown row.
    pub fn choose(&mut self, key: &str, url: &str) {
        self.go(key, url);
    }

    /// Go to `url` (the bar's Enter, a row): the view navigates, or is made there on its first show.
    pub fn go(&mut self, key: &str, url: &str) {
        if !navigable(url) {
            return;
        }
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        let a = &mut page.address;
        a.open = false;
        a.dirty = false;
        a.picked = None;
        a.editing = false;
        a.draft = url.into();
        page.meta = PageMeta {
            url: url.into(),
            ..PageMeta::default()
        };
        page.focus_pending = true;
        if let Some(view) = page.view.as_mut() {
            view.navigate(url);
        }
        if let Some(id) = key.strip_prefix("drawer\n") {
            if let Some(drawer) = self.drawer.iter_mut().find(|p| p.id == id) {
                drawer.url = url.into();
            }
        }
        self.save();
    }
}

/// A page view that records what it is told, for tests here and in `tests/` (no WebKit runs headless).
#[doc(hidden)]
pub mod fake {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    /// Records every call; `focused` is what the view would answer.
    #[derive(Default)]
    pub struct Calls {
        pub log: Vec<String>,
        pub focused: Option<String>,
        /// Popups WebKit made, waiting to be adopted.
        pub popups: Vec<String>,
        /// The person's last input to any page.
        pub input_at: Option<std::time::Instant>,
        /// The page holds a keyboard the person did not give it (`keys::may_hold` says no).
        pub grabbed: bool,
        /// Every script a page ran, in order.
        pub scripts: Vec<String>,
        /// WebKit makes no view.
        pub broken: bool,
        /// WebKit keeps named data stores (macOS 14 and later).
        pub named: bool,
        /// Stores cleared, not yet told.
        pub cleared: Vec<Option<[u8; 16]>>,
    }

    /// A store as the log names it: its id in hex, or `default`.
    pub fn store_name(store: Option<[u8; 16]>) -> String {
        store.map_or("default".into(), |bytes| {
            bytes.iter().map(|b| format!("{b:02x}")).collect()
        })
    }

    pub struct FakePage {
        key: String,
        calls: Rc<RefCell<Calls>>,
    }

    impl FakePage {
        fn note(&self, what: String) {
            self.calls
                .borrow_mut()
                .log
                .push(format!("{} {what}", self.key));
        }
    }

    impl PageView for FakePage {
        fn set_frame(&mut self, f: Frame) {
            self.note(format!("frame {},{},{},{}", f.x, f.y, f.width, f.height));
        }
        fn set_visible(&mut self, visible: bool) {
            self.note(if visible {
                "show".into()
            } else {
                "hide".into()
            });
        }
        fn set_zoom(&mut self, zoom: f64) {
            self.note(format!("zoom {zoom}"));
        }
        fn navigate(&mut self, url: &str) {
            self.note(format!("go {url}"));
        }
        fn act(&mut self, action: Action) {
            self.note(format!("{action:?}"));
        }
        fn focus(&mut self) {
            self.note("focus".into());
            self.calls.borrow_mut().focused = Some(self.key.clone());
        }
        fn has_focus(&self) -> bool {
            self.calls.borrow().focused.as_deref() == Some(&self.key)
        }
        fn release_focus(&mut self) -> bool {
            let had = self.has_focus();
            if had {
                self.note("release".into());
                self.calls.borrow_mut().focused = None;
            }
            had
        }
        fn snapshot(&mut self) {
            self.note("snapshot".into());
        }
        fn poll_location(&mut self) {
            self.note("poll".into());
        }
        fn evaluate(&mut self, request: &str, script: &str) {
            self.note(format!("evaluate {request}"));
            self.calls.borrow_mut().scripts.push(script.to_string());
        }
        fn picture(&mut self, request: &str, _: &str, zoom: f64) {
            self.note(format!("picture {request} zoom {zoom}"));
        }
        fn highlight(&mut self, rect: Option<Frame>) {
            self.note(match rect {
                Some(f) => format!("highlight {},{},{},{}", f.x, f.y, f.width, f.height),
                None => "highlight none".into(),
            });
        }
        fn network(&mut self, request: &str, _: &str) {
            self.note(format!("network {request}"));
        }
        fn pdf(&mut self, request: &str, _: &str) {
            self.note(format!("pdf {request}"));
        }
        fn set_inspectable(&mut self, on: bool) {
            self.note(format!("inspectable {on}"));
        }
        fn set_appearance(&mut self, dark: Option<bool>) {
            let look = match dark {
                None => "system",
                Some(true) => "dark",
                Some(false) => "light",
            };
            self.note(format!("appearance {look}"));
        }
        fn find(&mut self, query: &str, backwards: bool) {
            let way = if backwards { "backwards" } else { "forward" };
            self.note(format!("find {query} {way}"));
        }
        fn rename(&mut self, key: &str) {
            self.note(format!("rename {key}"));
            self.key = key.into();
        }
        fn person_input_at(&self) -> Option<std::time::Instant> {
            self.calls.borrow().input_at
        }
        fn may_hold_keyboard(&self) -> bool {
            !self.calls.borrow().grabbed
        }
        fn made(&self) -> bool {
            !self.calls.borrow().broken
        }
        fn close(self: Box<Self>) {
            self.note("close".into());
        }
    }

    pub struct FakeFactory(pub Rc<RefCell<Calls>>);

    impl PageFactory for FakeFactory {
        fn create(
            &mut self,
            key: &str,
            url: &str,
            _: Frame,
            zoom: f64,
            profile: &str,
        ) -> Box<dyn PageView> {
            let profile = match profile {
                "" => String::new(),
                profile => format!(" in {profile}"),
            };
            self.0
                .borrow_mut()
                .log
                .push(format!("{key} create {url} zoom {zoom}{profile}"));
            Box::new(FakePage {
                key: key.into(),
                calls: self.0.clone(),
            })
        }
        fn adopt(&mut self, key: &str) -> Option<Box<dyn PageView>> {
            let mut calls = self.0.borrow_mut();
            let at = calls.popups.iter().position(|made| made == key)?;
            calls.popups.remove(at);
            Some(Box::new(FakePage {
                key: key.into(),
                calls: self.0.clone(),
            }))
        }
        fn poll_downloads(&mut self) {
            self.0.borrow_mut().log.push("poll downloads".into());
        }
        fn cancel_download(&mut self, id: u64) {
            self.0
                .borrow_mut()
                .log
                .push(format!("cancel download {id}"));
        }
        fn reveal(&mut self, path: &std::path::Path) {
            self.0
                .borrow_mut()
                .log
                .push(format!("reveal {}", path.display()));
        }
        fn named_stores(&self) -> bool {
            self.0.borrow().named
        }
        fn clear_store(&mut self, store: Option<[u8; 16]>) {
            let mut calls = self.0.borrow_mut();
            calls.log.push(format!("clear {}", store_name(store)));
            calls.cleared.push(store);
        }
        fn take_cleared(&mut self) -> Vec<Option<[u8; 16]>> {
            std::mem::take(&mut self.0.borrow_mut().cleared)
        }
        fn remove_store(&mut self, store: [u8; 16]) {
            self.0
                .borrow_mut()
                .log
                .push(format!("remove {}", store_name(Some(store))));
        }
    }

    pub fn browsers() -> (Browsers, Rc<RefCell<Calls>>) {
        let calls = Rc::new(RefCell::new(Calls::default()));
        let mut n = 0;
        let ids = Box::new(move || {
            n += 1;
            format!("p{n}")
        });
        (
            Browsers::new(Box::new(FakeFactory(calls.clone())), ids),
            calls,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::fake::{browsers, Calls};
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    fn take(calls: &Rc<RefCell<Calls>>) -> Vec<String> {
        std::mem::take(&mut calls.borrow_mut().log)
    }

    const F: Frame = Frame {
        x: 10.,
        y: 20.,
        width: 300.,
        height: 200.,
    };

    fn frame(b: &mut Browsers, painted: &[(&str, Frame)], cover: bool) -> bool {
        b.begin_frame();
        for (key, f) in painted {
            b.painted(key, *f);
        }
        b.end_frame(cover, 1.0)
    }

    #[test]
    fn no_view_exists_until_a_page_is_first_shown() {
        let (mut b, calls) = browsers();
        b.ensure("t", "");
        frame(&mut b, &[("t", F)], false);
        assert_eq!(b.live_views(), 0, "an empty bar has no page yet");
        b.ensure("u", "https://example.com/");
        assert_eq!(b.live_views(), 0);
        frame(&mut b, &[], false);
        assert_eq!(b.live_views(), 0, "not drawn, not made");
        frame(&mut b, &[("u", F)], false);
        assert_eq!(b.live_views(), 1);
        assert_eq!(
            take(&calls),
            [
                "u create https://example.com/ zoom 1",
                "u frame 10,20,300,200",
                "u zoom 1",
                "u show",
                "u inspectable false"
            ]
        );
    }

    #[test]
    fn a_page_an_agent_opened_is_live_without_being_shown_and_no_other_page_is() {
        let (mut b, calls) = browsers();
        let mine = "w1\n\0browser\nblank:agent-0a1b2c3d";
        let theirs = "w1\n\0browser\nhttp://localhost:4000/";
        b.ensure(mine, "http://localhost:3000/");
        b.ensure(theirs, "http://localhost:4000/");
        assert!(b.background(mine), "its view is made with nothing drawn");
        assert!(!b.background(mine), "once");
        assert_eq!(
            take(&calls),
            [
                format!("{mine} create http://localhost:3000/ zoom 1 in agent"),
                format!("{mine} frame 20000,0,1280,800"),
                format!("{mine} zoom 1"),
            ],
            "parked outside the window, and never shown"
        );
        let tabs = [mine.to_string(), theirs.to_string()];
        let of = |b: &Browsers, key: &str| {
            let page = b.report(&tabs).into_iter().find(|p| p.key == key).unwrap();
            (page.on_screen, page.live)
        };
        assert_eq!(
            (of(&b, mine), of(&b, theirs)),
            ((false, true), (false, false))
        );
        calls.borrow_mut().broken = true;
        assert_eq!(
            of(&b, mine),
            (false, false),
            "one WebKit made no view for is not live"
        );
        calls.borrow_mut().broken = false;
        // It is read, pictured and acted on there; the person's unshown page still makes no view.
        let call = |call: Value| serde_json::json!({ "call": call });
        let boxed = call(serde_json::json!({ "verb": "box" }));
        let click = call(serde_json::json!({ "verb": "act", "action": "click" }));
        for (verb, args) in [("shot", &boxed), ("pdf", &boxed), ("click", &click)] {
            assert_eq!(b.agent_command(mine, "r", verb, args), Ok(()), "{verb}");
            assert_eq!(
                b.agent_command(theirs, "r", verb, args),
                Err("page_not_shown")
            );
        }
        assert_eq!(b.live_views(), 1);
        // Shown, then not: it keeps its pane's size and is never hidden, so it never stops running.
        take(&calls);
        frame(&mut b, &[(mine, F)], false);
        b.focus(mine);
        frame(&mut b, &[(mine, F)], false);
        frame(&mut b, &[], false);
        let log = take(&calls);
        assert!(
            log.contains(&format!("{mine} show")) && !log.contains(&format!("{mine} hide")),
            "{log:?}"
        );
        assert!(
            log.ends_with(&[
                format!("{mine} release"),
                format!("{mine} frame 20000,0,300,200")
            ]),
            "{log:?}"
        );
        assert_eq!(of(&b, mine), (false, true));
        // Its script takes the keyboard while nobody looks: it goes back at once.
        calls.borrow_mut().focused = Some(mine.into());
        b.keep_keyboard_out();
        assert_eq!(calls.borrow().focused, None);
        // An agent's viewport holds without a frame being drawn.
        take(&calls);
        b.set_viewport(
            mine,
            everyday::Viewport::from_value(&serde_json::json!({ "width": 600, "height": 200 }))
                .unwrap(),
        );
        assert_eq!(
            take(&calls),
            [
                format!("{mine} frame 20000,0,300,100"),
                format!("{mine} zoom 0.5")
            ]
        );
    }

    #[test]
    fn an_agents_action_waits_for_the_persons_quiet_and_a_navigation_checks_where_the_page_is() {
        let (mut b, calls) = browsers();
        let key = "w1\n\0browser\nhttp://localhost:3000/";
        b.ensure(key, "http://localhost:3000/");
        let act = |action: &str, url: Option<&str>| serde_json::json!({ "call": { "verb": "act", "action": action, "url": url } });
        let click = act("click", None);
        assert_eq!(
            b.agent_command(key, "r", "click", &click),
            Err("page_not_shown")
        );
        frame(&mut b, &[(key, F)], false);
        take(&calls);
        calls.borrow_mut().input_at = Some(std::time::Instant::now());
        assert_eq!(
            b.agent_command(key, "r1", "click", &click),
            Err("person_is_using_page")
        );
        assert_eq!(
            b.agent_command(key, "r2", "goto", &act("goto", Some("https://a.test/"))),
            Err("person_is_using_page")
        );
        // Reading never waits.
        let place = serde_json::json!({ "call": { "verb": "where" } });
        assert_eq!(b.agent_command(key, "r3", "where", &place), Ok(()));
        calls.borrow_mut().input_at =
            Some(std::time::Instant::now() - std::time::Duration::from_secs(3));
        assert_eq!(b.agent_command(key, "r4", "click", &click), Ok(()));
        // A navigation runs in the page's script, which checks where the page is; the window takes only an address
        // it would open itself.
        assert_eq!(
            b.agent_command(key, "r5", "goto", &act("goto", Some("https://a.test/"))),
            Ok(())
        );
        for url in ["file:///etc/passwd", "javascript:alert(1)", "about:blank"] {
            assert_eq!(
                b.agent_command(key, "r6", "goto", &act("goto", Some(url))),
                Err("bad_request")
            );
        }
        // A viewport the window sets itself, from what it checks again; then the page's script says where it is.
        let viewport = |viewport: serde_json::Value| serde_json::json!({ "call": { "verb": "act", "action": "viewport", "viewport": viewport } });
        let tablet =
            viewport(serde_json::json!({ "width": 820, "height": 1180, "appearance": "dark" }));
        assert_eq!(b.agent_command(key, "r9", "viewport", &tablet), Ok(()));
        assert_eq!(b.everyday_props(key)["viewport"], serde_json::Value::Null);
        // A refusal (another address than expected) leaves the page as it was; the call's own answer sets it.
        b.agent_answered(
            key,
            "r9",
            &Ok(serde_json::json!({ "ok": false, "error": "expected_url_mismatch" })),
        );
        assert_eq!(b.everyday_props(key)["viewport"], serde_json::Value::Null);
        assert_eq!(b.agent_command(key, "r9", "viewport", &tablet), Ok(()));
        b.agent_answered(key, "r8", &Ok(serde_json::json!({ "ok": true })));
        assert_eq!(b.everyday_props(key)["viewport"], serde_json::Value::Null);
        b.agent_answered(key, "r9", &Ok(serde_json::json!({ "ok": true })));
        assert_eq!(
            b.everyday_props(key)["viewport"]["width"],
            serde_json::json!(820)
        );
        let huge = viewport(serde_json::json!({ "width": 99999, "height": 10 }));
        assert_eq!(
            b.agent_command(key, "r10", "viewport", &huge),
            Err("bad_request")
        );
        // Only the script this window ships runs: no call, a call for another verb, or no such verb runs nothing.
        for (verb, args) in [
            ("click", serde_json::json!({ "script": "alert(1)" })),
            ("click", place.clone()),
            ("where", click.clone()),
            (
                "evaluate",
                serde_json::json!({ "call": { "verb": "act", "action": "evaluate" } }),
            ),
            ("open", act("open", Some("https://a.test/"))),
        ] {
            assert_eq!(
                b.agent_command(key, "r7", verb, &args),
                Err("bad_request"),
                "{verb} {args}"
            );
        }
        let page = |what: &str| format!("{key} {what}");
        assert_eq!(
            take(&calls),
            [
                page("evaluate r3"),
                page("evaluate r4"),
                page("evaluate r5"),
                page("evaluate r9"),
                page("evaluate r9")
            ]
        );
        // The page took a keyboard the person did not give it: it is given back; one they gave it stays.
        calls.borrow_mut().focused = Some(key.into());
        calls.borrow_mut().grabbed = true;
        b.keep_keyboard_out();
        assert_eq!(take(&calls), [page("release")]);
        calls.borrow_mut().focused = Some(key.into());
        calls.borrow_mut().grabbed = false;
        b.keep_keyboard_out();
        assert!(take(&calls).is_empty(), "the person gave it the keyboard");
    }

    #[test]
    fn an_action_acts_only_as_the_page_the_window_shows_allows() {
        let call = serde_json::json!({
            "verb": "act", "action": "type", "text": "x", "url": "https://elsewhere.test/a",
            "origin": "http://localhost:3000", "secretOk": true, "destination": "http://localhost:3000",
        });
        let script = own_script("type", &call, "https://shop.test/cart", false).unwrap();
        let built = perch_core::browser_agent::call_of(&script).unwrap();
        assert_eq!(
            built["origin"], "https://shop.test",
            "the site the page shows"
        );
        assert_eq!(
            built["secretOk"], false,
            "no secret field on a page that is not local"
        );
        assert_eq!(built["destination"], "https://elsewhere.test");
        assert_eq!(built["text"], "x");
        let local = own_script("type", &call, "http://localhost:3000/login", false).unwrap();
        let built = perch_core::browser_agent::call_of(&local).unwrap();
        assert_eq!(built["secretOk"], true);
        // A read is pinned to the site the window shows: a page that moved on before the window saw it is not read.
        let read = |url| {
            let script =
                own_script("text", &serde_json::json!({ "verb": "text" }), url, true).unwrap();
            perch_core::browser_agent::call_of(&script).unwrap()["at"].clone()
        };
        assert_eq!(read("http://localhost:3000/"), "http://localhost:3000");
        assert_eq!(read("about:blank"), "null");
    }

    #[test]
    fn console_network_and_pdf_reach_only_a_live_view_and_a_pdf_only_one_on_screen() {
        let (mut b, calls) = browsers();
        let key = "w1\n\0browser\nhttp://localhost:3000/";
        b.ensure(key, "http://localhost:3000/");
        for verb in ["console", "network", "pdf"] {
            assert_eq!(b.command(key, "r", verb, Some("s")), Err("page_not_shown"));
        }
        assert_eq!(b.live_views(), 0);
        frame(&mut b, &[(key, F)], false);
        take(&calls);
        for (request, verb) in [("r1", "console"), ("r2", "network"), ("r3", "pdf")] {
            assert_eq!(b.command(key, request, verb, Some("s")), Ok(()));
        }
        let page = |what: &str| format!("{key} {what}");
        assert_eq!(
            take(&calls),
            [page("evaluate r1"), page("network r2"), page("pdf r3")]
        );
        frame(&mut b, &[], false);
        take(&calls);
        assert_eq!(b.command(key, "r4", "pdf", Some("s")), Err("not_on_screen"));
        assert_eq!(b.command(key, "r5", "network", Some("s")), Ok(()));
        assert_eq!(take(&calls), [page("network r5")]);
    }

    #[test]
    fn the_web_inspector_follows_the_setting_on_every_live_view() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        b.ensure("b", "https://b.test/");
        frame(&mut b, &[("a", F), ("b", F)], false);
        let log = take(&calls);
        assert!(log.contains(&"a inspectable false".to_string()), "{log:?}");
        frame(&mut b, &[("a", F)], false);
        take(&calls);
        frame(&mut b, &[("a", F)], false);
        assert!(take(&calls).is_empty(), "told once, not every frame");
        b.prefs.inspectable = true;
        frame(&mut b, &[("a", F)], false);
        let mut log = take(&calls);
        log.sort();
        assert_eq!(
            log,
            ["a inspectable true", "b inspectable true"],
            "a hidden page too"
        );
    }

    #[test]
    fn an_agent_command_never_makes_a_view() {
        let (mut b, calls) = browsers();
        let key = "w1\n\0browser\nhttp://localhost:3000/";
        let never = "w1\n\0browser\nhttp://localhost:5000/";
        b.ensure(key, "http://localhost:3000/");
        let mut tabs = vec![key.to_string(), never.to_string()];
        for (k, verb) in [(key, "snapshot"), (key, "shot"), (never, "text")] {
            assert_eq!(
                b.command(k, "r", verb, Some("s")),
                Err("page_not_shown"),
                "{k} {verb}"
            );
        }
        assert_eq!(b.live_views(), 0, "no view was made for an agent");
        assert!(take(&calls).is_empty(), "nothing was asked of any view");
        // Listed all the same, a tab this window never made a page for too: an agent is told to wait for the person.
        let report = b.report(&tabs);
        let listed: Vec<(&str, &str, bool)> = report
            .iter()
            .map(|p| (p.key.as_str(), p.url.as_str(), p.on_screen))
            .collect();
        assert_eq!(
            listed,
            [
                (key, "http://localhost:3000/", false),
                (never, "http://localhost:5000/", false)
            ]
        );
        assert!(report
            .iter()
            .all(|p| p.workspace_id == "w1" && p.focused_at.is_none()));
        // Shown once, it answers; hidden, it still reads but takes no picture. Showing or hiding a page asks for one
        // more frame, so the report catches up.
        assert!(frame(&mut b, &[(key, F)], false));
        assert!(!frame(&mut b, &[(key, F)], false));
        take(&calls);
        let shown = b.report(&tabs)[0].focused_at.unwrap();
        assert!(b.report(&tabs)[0].on_screen);
        assert_eq!(b.command(key, "r4", "text", Some("s")), Ok(()));
        assert_eq!(b.command(key, "r5", "shot", Some("box")), Ok(()));
        assert_eq!(b.command(key, "r0", "shot", None), Err("bad_request"));
        // The person comes back to this window: its shown page is the one they last looked at.
        std::thread::sleep(std::time::Duration::from_millis(2));
        b.window_active(true);
        let back = b.report(&tabs)[0].focused_at.unwrap();
        assert!(back > shown);
        assert!(frame(&mut b, &[], false));
        assert_eq!(
            b.command(key, "r6", "shot", Some("box")),
            Err("not_on_screen")
        );
        assert_eq!(b.command(key, "r7", "snapshot", Some("s")), Ok(()));
        let log = take(&calls);
        assert_eq!(
            log,
            [
                format!("{key} evaluate r4"),
                format!("{key} picture r5 zoom 1"),
                format!("{key} hide"),
                format!("{key} evaluate r7"),
            ]
        );
        // Hidden, it keeps when the person last had it in front of them.
        let hidden = &b.report(&tabs)[0];
        assert!(!hidden.on_screen && hidden.focused_at == Some(back));
        // A page without a web address is not listed; a drawer page names its workspace.
        b.ensure("w2\n\0browser\nblank:1", "");
        tabs.push("w2\n\0browser\nblank:1".into());
        let id = b.drawer_open("w3");
        b.go(&drawer_key(&id), "http://localhost:4000/");
        let workspaces: Vec<String> = b
            .report(&tabs)
            .into_iter()
            .map(|p| p.workspace_id)
            .collect();
        assert_eq!(
            workspaces,
            ["w3", "w1", "w1"],
            "in key order, drawer pages first"
        );
        // A tab closed in another window has left the strips: its lingering page is not listed.
        tabs.remove(0);
        assert!(b.report(&tabs).iter().all(|p| p.key != key));
    }

    #[test]
    fn closing_the_last_page_closes_every_view() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        b.ensure("b", "https://b.test/");
        frame(&mut b, &[("a", F), ("b", F)], false);
        assert_eq!(b.live_views(), 2);
        b.focus("a");
        frame(&mut b, &[("a", F), ("b", F)], false);
        take(&calls);
        b.close("a");
        b.close("b");
        assert_eq!(b.live_views(), 0);
        assert_eq!(take(&calls), ["a release", "a close", "b close"]);
    }

    #[test]
    fn a_page_not_painted_this_frame_is_hidden_and_kept() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        frame(&mut b, &[("a", F)], false);
        take(&calls);
        frame(&mut b, &[], false);
        assert_eq!(take(&calls), ["a hide"]);
        assert_eq!(b.live_views(), 1, "kept until closed");
        frame(&mut b, &[("a", F)], false);
        assert_eq!(take(&calls), ["a show"], "same frame: not moved again");
    }

    #[test]
    fn bounds_follow_the_slot_each_frame() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        frame(&mut b, &[("a", F)], false);
        take(&calls);
        let moved = Frame { width: 150., ..F };
        frame(&mut b, &[("a", moved)], false);
        assert_eq!(take(&calls), ["a frame 10,20,150,200"]);
        frame(&mut b, &[("a", Frame { width: 1., ..F })], false);
        assert_eq!(take(&calls), ["a hide"], "too small to show");
    }

    #[test]
    fn any_cover_hides_and_requests_one_snapshot() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        frame(&mut b, &[("a", F)], false);
        take(&calls);
        frame(&mut b, &[("a", F)], true);
        frame(&mut b, &[("a", F)], true);
        assert_eq!(take(&calls), ["a snapshot", "a hide"]);
        assert!(b.covered("a", true));
        b.on_event("a", PageEvent::Snapshot(Arc::new(vec![1, 2, 3])));
        assert_eq!(b.snapshot("a").as_deref(), Some(&vec![1, 2, 3]));
    }

    #[test]
    fn uncovering_shows_the_view_and_drops_the_snapshot() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        frame(&mut b, &[("a", F)], false);
        frame(&mut b, &[("a", F)], true);
        b.on_event("a", PageEvent::Snapshot(Arc::new(vec![1])));
        take(&calls);
        frame(&mut b, &[("a", F)], false);
        assert_eq!(take(&calls), ["a show"]);
        assert!(b.snapshot("a").is_none());
        // A picture that arrives after the cover closed is not kept.
        b.on_event("a", PageEvent::Snapshot(Arc::new(vec![2])));
        assert!(b.snapshot("a").is_none());
    }

    #[test]
    fn the_suggestion_list_covers_its_own_page() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        b.ensure("b", "https://b.test/");
        frame(&mut b, &[("a", F), ("b", F)], false);
        take(&calls);
        b.address_focus("a");
        b.address_change("a", "exa");
        frame(&mut b, &[("a", F), ("b", F)], false);
        assert_eq!(take(&calls), ["a snapshot", "a hide"], "only its own page");
        b.address_blur("a");
        frame(&mut b, &[("a", F), ("b", F)], false);
        assert_eq!(take(&calls), ["a show"]);
    }

    #[test]
    fn hiding_a_focused_page_releases_focus_first_and_returns_it() {
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        b.focus("a");
        frame(&mut b, &[("a", F)], false);
        assert!(b.page_has_keyboard());
        take(&calls);
        frame(&mut b, &[("a", F)], true);
        assert_eq!(take(&calls), ["a snapshot", "a release", "a hide"]);
        assert!(!b.page_has_keyboard());
        frame(&mut b, &[("a", F)], false);
        assert_eq!(
            take(&calls),
            ["a show", "a focus"],
            "the page it had gets the keyboard back"
        );
    }

    #[test]
    fn address_enter_navigates_and_focuses_the_page() {
        let (mut b, calls) = browsers();
        b.ensure("a", "");
        b.address_focus("a");
        b.address_change("a", "example.com");
        assert_eq!(b.address_key("a", "Enter"), KeyResult::Handled);
        assert_eq!(b.meta("a").url, "https://example.com/");
        frame(&mut b, &[("a", F)], false);
        assert_eq!(
            take(&calls),
            [
                "a create https://example.com/ zoom 1",
                "a frame 10,20,300,200",
                "a zoom 1",
                "a show",
                "a focus",
                "a inspectable false"
            ]
        );
        b.address_change("a", "hello world");
        b.address_key("a", "Enter");
        assert_eq!(
            take(&calls),
            ["a go https://www.google.com/search?q=hello+world"]
        );
    }

    #[test]
    fn address_arrows_pick_rows_and_escape_closes_then_restores() {
        let (mut b, _) = browsers();
        b.ensure("a", "https://start.test/");
        b.address_focus("a");
        b.address_key("a", "ArrowDown");
        assert_eq!(
            b.typed("a").as_deref(),
            Some(""),
            "↓ opens the list of recent pages"
        );
        b.set_history(
            "a",
            "",
            vec![HistoryEntry {
                url: "https://h.test/".into(),
                title: "H".into(),
            }],
        );
        b.address_change("a", "h");
        b.set_history("a", "", vec![]);
        assert_eq!(b.rows("a").len(), 1, "an answer for older text is dropped");
        b.set_history(
            "a",
            "h",
            vec![HistoryEntry {
                url: "https://h.test/".into(),
                title: "H".into(),
            }],
        );
        assert_eq!(b.rows("a").len(), 2);
        b.address_key("a", "ArrowDown");
        b.address_key("a", "ArrowDown");
        assert_eq!(b.picked("a"), Some(1));
        b.address_key("a", "ArrowDown");
        assert_eq!(b.picked("a"), Some(0), "wraps");
        b.address_key("a", "ArrowUp");
        assert_eq!(b.picked("a"), Some(1));
        b.address_key("a", "Escape");
        assert!(b.rows("a").is_empty(), "first Escape closes the list");
        assert_eq!(b.address("a").unwrap().draft, "h");
        b.address_key("a", "Escape");
        assert_eq!(
            b.address("a").unwrap().draft,
            "https://start.test/",
            "second restores the address"
        );
        assert_eq!(b.address_key("a", "x"), KeyResult::Pass);
    }

    #[test]
    fn suggestions_only_when_turned_on() {
        let (mut b, _) = browsers();
        b.ensure("a", "");
        b.address_change("a", "perch");
        b.set_suggestions("a", "perch", vec!["perch fish".into()]);
        assert_eq!(b.rows("a").len(), 1);
        b.prefs.suggestions = true;
        assert_eq!(b.rows("a")[1].kind, "suggest");
    }

    #[test]
    fn location_follows_the_page_but_not_while_typing() {
        let (mut b, _) = browsers();
        b.ensure("a", "https://a.test/");
        let at = |url: &str, title: &str| PageEvent::Location {
            url: url.into(),
            title: title.into(),
            icon: "javascript:x".into(),
        };
        b.on_event("a", at("https://a.test/2", "Two"));
        assert_eq!(
            b.meta("a"),
            PageMeta {
                url: "https://a.test/2".into(),
                title: "Two".into(),
                icon: String::new()
            }
        );
        assert_eq!(b.address("a").unwrap().draft, "https://a.test/2");
        b.address_focus("a");
        b.address_change("a", "typing");
        b.on_event("a", at("https://a.test/3", ""));
        assert_eq!(b.address("a").unwrap().draft, "typing");
        b.on_event("a", at("javascript:alert(1)", ""));
        assert_eq!(
            b.meta("a").url,
            "https://a.test/3",
            "a refused address is not kept"
        );
    }

    #[test]
    fn drawer_pages_open_select_close_and_close_all() {
        let (mut b, calls) = browsers();
        let one = b.drawer_open("w");
        let two = b.drawer_open("w");
        b.drawer_open("other");
        assert_eq!(b.drawer_shown("w").as_deref(), Some(two.as_str()));
        b.drawer_select("w", &one);
        assert_eq!(b.drawer_shown("w").as_deref(), Some(one.as_str()));
        b.go(&drawer_key(&one), "https://one.test/");
        frame(&mut b, &[(&drawer_key(&one), F)], false);
        b.ensure("tab", "https://tab.test/");
        frame(&mut b, &[("tab", F)], false);
        take(&calls);
        b.drawer_close_all("w", &["tab".to_string()]);
        assert!(b.drawer_pages("w").is_empty());
        assert_eq!(b.drawer_pages("other").len(), 1);
        assert_eq!(b.live_views(), 0);
        assert_eq!(
            take(&calls),
            [format!("drawer\n{one} close"), "tab close".to_string()]
        );
    }

    #[test]
    fn pages_and_last_address_survive_a_reload_of_browser_json() {
        let dir = std::env::temp_dir().join(format!("perch-browser-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("browser.json");
        let _ = std::fs::remove_file(&file);
        let (b, _) = browsers();
        let mut b = b.kept_in(file.clone());
        let id = b.drawer_open("w");
        b.go(&drawer_key(&id), "https://kept.test/");
        b.on_event(
            &drawer_key(&id),
            PageEvent::Location {
                url: "https://kept.test/x".into(),
                title: "Kept".into(),
                icon: "https://kept.test/i.png".into(),
            },
        );
        b.ensure("blank", "");
        // A tampered address does not come back.
        let mut kept: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        kept["pages"]["evil"] =
            serde_json::json!({"url": "javascript:alert(1)", "title": "", "icon": "javascript:x"});
        std::fs::write(&file, serde_json::to_vec(&kept).unwrap()).unwrap();
        let (again, _) = browsers();
        let again = again.kept_in(file.clone());
        assert_eq!(again.drawer_pages("w")[0].url, "https://kept.test/x");
        assert_eq!(again.meta(&drawer_key(&id)).title, "Kept");
        assert_eq!(again.meta("evil").url, "");
        assert_eq!(again.meta("evil").icon, "");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_web_and_blank_pages_navigate() {
        let file = std::env::temp_dir().join(format!("perch-nav-{}.html", std::process::id()));
        std::fs::write(&file, "<p>hi</p>").unwrap();
        let path = file.to_str().unwrap();
        assert!(navigable("https://example.com/"));
        assert!(navigable("http://localhost:3000/"));
        assert!(navigable("about:blank"));
        // An existing local page, however it is named, runs in no browser tab.
        let url = format!("file://{path}");
        for refused in [
            url.as_str(),
            path,
            "javascript:alert(1)",
            "data:text/html,x",
            "perch://open",
            "file:///no/such/file.html",
            "file://server/x.html",
            "about:config",
            "ftp://x/",
        ] {
            assert!(!navigable(refused), "{refused}");
        }
        std::fs::remove_file(&file).unwrap();
        let (mut b, calls) = browsers();
        b.ensure("a", "https://a.test/");
        frame(&mut b, &[("a", F)], false);
        take(&calls);
        b.go("a", "javascript:alert(1)");
        assert!(take(&calls).is_empty());
    }
}
