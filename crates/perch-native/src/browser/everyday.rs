//! Everyday browsing (DECISIONS 2026-12-01; the browser plan's phase 8): a page's failed load and its Retry, Find in
//! page, the page's own zoom, popups opened as tabs, and the window's downloads shelf. The state is here; the WebKit
//! calls are `webkit.rs` (macOS), and the toolbar screen draws it (`stock:browser-toolbar`'s `failure`, `find`,
//! `zoom` and `downloads`, each a row under the toolbar's own, [`TOOLBAR_ROW`] high).
//!
//! - A failed load keeps what the page showed (the last page, or nothing) and names WebKit's reason; Retry loads the
//!   address that failed as a plain request, so a form is never sent again, and nothing retries on its own. The next
//!   load that starts ends it.
//! - Find runs WebKit's own find, which selects and scrolls to each match. Its key (what Find in the terminal is bound
//!   to) opens it while the page has the keyboard; the field takes the keyboard, and closing gives it back to the page.
//! - The page's zoom multiplies the window's. While a page has the keyboard the app's zoom keys zoom only that page, so
//!   terminal text and the app's zoom never change with it.
//! - A popup (`window.open`, `target=_blank`) is a new tab in the opener's workspace, made with the configuration WebKit
//!   gives (the opener's data store, and `window.opener`), with no Perch IPC. A popup may open one more, no deeper
//!   ([`POPUP_DEPTH`]); past that, or for anything but the web, the page goes there itself as before.
//! - Downloads go to Downloads under a name new there, are never opened, and keep or get the quarantine attribute. The
//!   shelf shows a workspace's active and recent ones, with Cancel and Show in Finder.
//! - A viewport draws the page at a size of its own, centred in its pane and scaled down by page zoom when it does not
//!   fit, so the page's CSS size (`innerWidth`) stays the one chosen; and light or dark through the view's appearance.
//!   The toolbar's row sets it, as `perch browser viewport` does. Not kept between launches.
//! - A profile is the WebKit data store a page uses: Default (the person's), Agent (agents' pages; a page's own
//!   non-persistent store before macOS 14) or one the person made in Settings (a named store, macOS 14 and later). The
//!   toolbar's profile row moves a person's page between them (its view is made again there, at the address it shows)
//!   and clears a profile's data after a confirm; an agent's page stays on Agent and no verb changes a profile. A page
//!   keeps its profile between launches; one on a profile no longer listed goes back to Default.

pub use super::shelf::{Download, DownloadNews, DownloadState};
use super::{navigable, Action, Browsers, Frame, Page, PageEvent, PageMeta, Prefs};
pub use perch_core::browser_agent::Viewport;
use perch_core::browser_agent::AGENT_TAB;
use perch_core::settings::{browser_store, BrowserProfile, AGENT_PROFILE};
use serde::Serialize;
use serde_json::{json, Value};

/// The zoom levels a page steps through (Safari's), and 100%'s place among them.
const LEVELS: [f64; 13] = [
    0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0,
];
const NORMAL: usize = 5;
/// How deep popups nest: a page's popup may open one more.
pub const POPUP_DEPTH: u8 = 2;
/// The toolbar's own row, and each row under it (a failure, Find, the downloads shelf).
pub const TOOLBAR: f32 = 43.;
pub const TOOLBAR_ROW: f32 = 32.;

/// A load that failed: the address and WebKit's reason.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Failure {
    pub url: String,
    pub reason: String,
}

/// A step of a page's own zoom.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zoom {
    In,
    Out,
    Reset,
}

/// A key the window takes from a page that has the keyboard, for that page.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PageKey {
    Find,
    Zoom(Zoom),
}

/// What a press on a page is for the page: `command` is what the window's keymap makes of it there, `in_terminal` what
/// it would make of it in a terminal. The app's zoom commands zoom the page; a key no command takes there that Find in
/// the terminal is bound to finds in the page.
pub fn page_key(command: Option<&str>, in_terminal: Option<&str>) -> Option<PageKey> {
    match command {
        Some("app.zoom_in" | "view.zoomIn" | "view.zoomInShift") => Some(PageKey::Zoom(Zoom::In)),
        Some("app.zoom_out" | "view.zoomOut") => Some(PageKey::Zoom(Zoom::Out)),
        Some("app.zoom_reset" | "view.zoomReset") => Some(PageKey::Zoom(Zoom::Reset)),
        Some(_) => None,
        None => (in_terminal == Some("terminal.find")).then_some(PageKey::Find),
    }
}

/// Find in page while open: what is looked for, whether WebKit found it (None: not answered yet), and how many
/// times Find was asked for (the toolbar's field takes the keyboard each time).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(super) struct Find {
    query: String,
    found: Option<bool>,
    asked: u32,
}

/// A page's everyday state.
#[derive(Debug, Default)]
pub(super) struct PageState {
    /// An agent's viewport waiting for its call's answer, by request.
    viewport_asked: Option<(String, Viewport)>,
    failure: Option<Failure>,
    find: Option<Find>,
    /// Its place in [`LEVELS`]; None is 100%.
    zoom: Option<usize>,
    /// It is a popup, which may close itself.
    popup: bool,
    /// What WebKit called it before it was adopted (`popup\n{n}`), as it may still for a moment.
    made: Option<String>,
    /// The page that opened it.
    opener: Option<String>,
    /// A popup sent to an address that has shown nothing yet: no tab, and not kept between launches, so one sent
    /// straight to a file (through a redirect too), which closes, never comes back as a tab.
    waiting: bool,
    /// Its viewport, and whether the toolbar's viewport row is open (it is while one is set).
    viewport: Viewport,
    viewport_open: bool,
    /// How much its size was scaled down to fit its pane when last drawn (1: not at all).
    scale: Option<f64>,
    /// The appearance its view was last given (a new view has the system's).
    shown_dark: Option<Option<bool>>,
    /// Its profile: "" (Default), `agent` or a made profile's id; and whether the toolbar's profile row is open.
    profile: String,
    profile_open: bool,
}

/// Where a page of `size` CSS pixels goes in `pane`: centred, scaled down to fit (never up), and the page zoom that keeps
/// its CSS size `size` at that scale.
pub fn fit(pane: Frame, (width, height): (u32, u32)) -> (Frame, f64) {
    let (width, height) = (width as f32, height as f32);
    let scale = (pane.width / width).min(pane.height / height).min(1.);
    let (shown_width, shown_height) = (width * scale, height * scale);
    let frame = Frame {
        x: pane.x + (pane.width - shown_width) / 2.,
        y: pane.y + (pane.height - shown_height) / 2.,
        width: shown_width,
        height: shown_height,
    };
    (frame, scale as f64)
}

impl PageState {
    pub(super) fn waiting(&self) -> bool {
        self.waiting
    }

    /// Its profile: "" (Default), `agent` or a made profile's id.
    pub(super) fn profile(&self) -> &str {
        &self.profile
    }

    /// Page `key` is on `profile`, or on Agent whatever is asked when it is an agent's.
    pub(super) fn keep_profile(&mut self, key: &str, profile: &str) {
        let agents = key.contains(&format!("\n\0browser\n{AGENT_TAB}"));
        self.profile = if agents { AGENT_PROFILE } else { profile }.into();
    }

    /// The page's own zoom (1 is 100%), which multiplies the window's.
    pub(super) fn zoom(&self) -> f64 {
        LEVELS[self.zoom.unwrap_or(NORMAL)]
    }

    /// Where the view goes in its pane `frame`, and at what zoom for the window's `zoom`: the pane at the page's own zoom
    /// on top; with a viewport's size, that size [`fit`] in the pane, at the zoom that keeps it (neither zoom applies).
    pub(super) fn placed(&mut self, frame: Frame, zoom: f64) -> (Frame, f64) {
        match self.viewport.size {
            None => {
                self.scale = None;
                (frame, zoom * self.zoom())
            }
            Some(size) => {
                let (frame, scale) = fit(frame, size);
                self.scale = Some(scale);
                (frame, scale)
            }
        }
    }

    /// The appearance to give the view now, when it has not been given it (`made`: the view is new).
    pub(super) fn appearance_due(&mut self, made: bool) -> Option<Option<bool>> {
        // A new view follows the system's appearance already.
        if made {
            self.shown_dark = Some(None);
        }
        let want = self.viewport.dark;
        (self.shown_dark != Some(want)).then(|| {
            self.shown_dark = Some(want);
            want
        })
    }
}

impl Browsers {
    /// A view's news that this file keeps (failures, Find's answers, downloads); false for the rest. A download's news
    /// comes keyed by the page that started it, which may be closed by now.
    pub(super) fn everyday_event(&mut self, key: &str, event: &PageEvent) -> bool {
        match event {
            PageEvent::Download(news) => self.download_news(key, news.clone()),
            PageEvent::Load(failure) => {
                if let Some(page) = self.pages.get_mut(key) {
                    page.everyday.failure = failure.clone();
                }
            }
            PageEvent::Found { query, found } => {
                let find = self
                    .pages
                    .get_mut(key)
                    .and_then(|p| p.everyday.find.as_mut());
                if let Some(find) = find.filter(|find| &find.query == query) {
                    find.found = Some(*found);
                }
            }
            PageEvent::Shown => {
                if let Some(tab) = self.popup_tab(key) {
                    self.popup_shown(&tab);
                }
            }
            // The window's: it opens or closes the tab (`adopt_popup`).
            PageEvent::Popup { .. } | PageEvent::Closed => {}
            _ => return false,
        }
        true
    }

    /// Why the page's last load failed, until another starts.
    pub fn failure(&self, key: &str) -> Option<&Failure> {
        self.pages.get(key)?.everyday.failure.as_ref()
    }

    /// Retry a failed load: the address that failed (a page whose process ended: the one it showed), as a plain request,
    /// so a form is never sent again; a failure with no address reloads.
    pub fn retry(&mut self, key: &str) {
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        let Some(failure) = page.everyday.failure.take() else {
            return;
        };
        if let Some(view) = page.view.as_mut() {
            if navigable(&failure.url) {
                view.navigate(&failure.url);
            } else {
                view.act(Action::Reload);
            }
        }
    }

    /// Open Find on the page, or ask again while it is open: its field takes the keyboard from the page.
    pub fn find_open(&mut self, key: &str) {
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        page.everyday.find.get_or_insert_with(Find::default).asked += 1;
        if let Some(view) = page.view.as_mut() {
            view.release_focus();
        }
    }

    /// Look for `query` (the next match, or the one before with `backwards`); answered as [`PageEvent::Found`].
    pub fn find(&mut self, key: &str, query: &str, backwards: bool) {
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        let Some(find) = page.everyday.find.as_mut() else {
            return;
        };
        if find.query != query {
            find.query = query.to_string();
            find.found = None;
        }
        if let (false, Some(view)) = (query.is_empty(), page.view.as_mut()) {
            view.find(query, backwards);
        }
    }

    /// Close Find: the page has the keyboard again.
    pub fn find_close(&mut self, key: &str) {
        if let Some(page) = self.pages.get_mut(key) {
            if page.everyday.find.take().is_some() {
                page.focus_pending = true;
            }
        }
    }

    /// An agent's viewport for page `key`, set when the page's script answers `request` (`agent_answered`).
    pub fn ask_viewport(&mut self, key: &str, request: &str, viewport: Viewport) {
        if let Some(page) = self.pages.get_mut(key) {
            page.everyday.viewport_asked = Some((request.to_string(), viewport));
        }
    }

    /// The page's script answered an agent's `request`: a viewport asked with it goes on when the call passed the
    /// script's checks (its expected address), and never otherwise.
    pub fn agent_answered(&mut self, key: &str, request: &str, result: &Result<Value, String>) {
        let asked = (self.pages.get_mut(key)).and_then(|page| {
            page.everyday
                .viewport_asked
                .take_if(|(asked, _)| asked == request)
        });
        if let Some((_, viewport)) = asked {
            if result.as_ref().is_ok_and(|answer| answer["ok"] == true) {
                self.set_viewport(key, viewport);
            }
        }
    }

    /// Give page `key` a viewport (the toolbar's or an agent's); the toolbar's row shows it.
    pub fn set_viewport(&mut self, key: &str, viewport: Viewport) {
        if let Some(page) = self.pages.get_mut(key) {
            page.everyday.viewport = viewport;
            page.everyday.viewport_open = true;
            // No frame draws a page nobody looks at.
            page.park(key, self.zoom, &mut *self.factory);
        }
    }

    /// The toolbar's viewport button: opens the row, or closes it and the page fills its pane in the system's
    /// appearance again.
    pub fn toggle_viewport(&mut self, key: &str) {
        if let Some(page) = self.pages.get_mut(key) {
            let state = &mut page.everyday;
            if state.viewport_open {
                state.viewport = Viewport::default();
            }
            state.viewport_open = !state.viewport_open;
        }
    }

    /// Step the page's own zoom.
    pub fn zoom_page(&mut self, key: &str, step: Zoom) {
        let Some(page) = self.pages.get_mut(key) else {
            return;
        };
        let at = page.everyday.zoom.unwrap_or(NORMAL);
        let next = match step {
            Zoom::In => (at + 1).min(LEVELS.len() - 1),
            Zoom::Out => at.saturating_sub(1),
            Zoom::Reset => NORMAL,
        };
        page.everyday.zoom = (next != NORMAL).then_some(next);
    }

    /// The page on screen that has the keyboard, or is about to take it (a request not yet drawn).
    pub fn keyboard_page_soon(&self) -> Option<String> {
        self.keyboard_page().or_else(|| {
            self.pages
                .iter()
                .find(|(_, p)| p.visible && p.focus_pending)
                .map(|(key, _)| key.clone())
        })
    }

    /// The page on screen that has the keyboard.
    pub fn keyboard_page(&self) -> Option<String> {
        self.pages
            .iter()
            .find(|(_, p)| p.visible && p.view.as_ref().is_some_and(|v| v.has_focus()))
            .map(|(key, _)| key.clone())
    }

    /// A popup page `opener` opened ([`PageEvent::Popup`]): its view, waiting in the factory as `made`, becomes a page
    /// of the opener's workspace, a tab there once it shows (one sent to an address waits until it shows a document:
    /// [`Self::is_waiting`]); the tab's id. None (and the view ends) when the opener's workspace is not known.
    pub fn adopt_popup(&mut self, opener: &str, made: &str, url: &str) -> Option<String> {
        let mut view = self.factory.adopt(made)?;
        let Some(workspace) = self.workspace_of(opener) else {
            view.close();
            return None;
        };
        // A popup of a page an agent opened is the agent's own page too (its key is the agent's kind, which the core counts
        // for the run); any other is the person's.
        let id = if perch_core::browser_agent::is_agent_key(opener, &workspace) {
            let hex: String = (self.new_id)()
                .bytes()
                .map(|b| format!("{b:02x}"))
                .collect();
            // A popup of a `--fresh` page is fresh too: the store it shares is that page's own, never another `open`'s.
            let fresh = if perch_core::browser_agent::is_fresh_key(opener) {
                perch_core::browser_agent::FRESH
            } else {
                ""
            };
            format!(
                "{workspace}\n\0browser\n{}{fresh}{hex}",
                perch_core::browser_agent::AGENT_TAB
            )
        } else {
            format!("{workspace}\n\0browser\nblank:popup-{}", (self.new_id)())
        };
        view.rename(&id);
        let url = if navigable(url) { url } else { "about:blank" };
        let mut page = Page::new(PageMeta {
            url: url.into(),
            ..PageMeta::default()
        });
        page.view = Some(view);
        page.everyday.popup = true;
        // In its opener's store, which WebKit gave it.
        let profile = self
            .pages
            .get(opener)
            .map(|p| p.everyday.profile.clone())
            .unwrap_or_default();
        page.everyday.keep_profile(&id, &profile);
        page.everyday.made = Some(made.to_string());
        page.everyday.opener = Some(opener.to_string());
        page.everyday.waiting = !url.is_empty() && !url.starts_with("about:");
        self.pages.insert(id.clone(), page);
        self.save();
        Some(id)
    }

    /// Whether popup `key` waits for its first document before it is a tab ([`Self::adopt_popup`]).
    pub fn is_waiting(&self, key: &str) -> bool {
        self.pages.get(key).is_some_and(|p| p.everyday.waiting)
    }

    /// Popup `key` showed a document, or failed to load one: it is a tab from now on, and kept. Whether it waited.
    pub fn popup_shown(&mut self, key: &str) -> bool {
        let Some(page) = self.pages.get_mut(key).filter(|p| p.everyday.waiting) else {
            return false;
        };
        page.everyday.waiting = false;
        self.save();
        true
    }

    /// The popups page `opener` opened that still wait for their first document: with no tab to close them by, they
    /// go with it.
    pub(super) fn waiting_popups_of(&self, opener: &str) -> Vec<String> {
        self.pages
            .iter()
            .filter(|(_, p)| p.everyday.waiting && p.everyday.opener.as_deref() == Some(opener))
            .map(|(key, _)| key.clone())
            .collect()
    }

    /// The page that opened popup `key`.
    pub fn popup_opener(&self, key: &str) -> Option<String> {
        self.pages.get(key)?.everyday.opener.clone()
    }

    /// Whether page `key` is a popup (which may close itself).
    pub fn is_popup(&self, key: &str) -> bool {
        self.pages.get(key).is_some_and(|p| p.everyday.popup)
    }

    /// The popup tab `key` names: itself, or the tab a popup WebKit still calls by its name from before it was adopted
    /// became.
    pub fn popup_tab(&self, key: &str) -> Option<String> {
        if self.is_popup(key) {
            return Some(key.to_string());
        }
        self.pages
            .iter()
            .find(|(_, p)| p.everyday.made.as_deref() == Some(key))
            .map(|(id, _)| id.clone())
    }

    fn download_news(&mut self, key: &str, news: DownloadNews) {
        let key = self.popup_tab(key).unwrap_or_else(|| key.to_string());
        let workspace = self.workspace_of(&key);
        self.downloads.news(workspace, news);
    }

    /// The downloads the shelf of a page in `workspace` shows, newest first.
    pub fn downloads(&self, workspace: Option<&str>) -> Vec<&Download> {
        self.downloads.shown(workspace)
    }

    /// Ask WebKit how far each active download is.
    pub fn poll_downloads(&mut self) {
        if self.downloads.active() {
            self.factory.poll_downloads();
        }
        self.factory.retry_removals();
        // A cleared profile's pages load again, signed out.
        for store in self.factory.take_cleared() {
            for page in self.pages.values_mut() {
                if browser_store(&page.everyday.profile) == store {
                    if let Some(view) = page.view.as_mut() {
                        view.act(Action::Reload);
                    }
                }
            }
        }
    }

    /// The person's browser settings, keeping the profiles [`Self::set_profiles`] knows (it tells a removed one by them).
    pub fn set_prefs(&mut self, prefs: Prefs) {
        self.prefs = Prefs {
            profiles: self.prefs.profiles.take(),
            ..prefs
        };
    }

    /// The profiles the person made (`browserProfiles`), when the core keeps them; None changes nothing. A page on a
    /// profile no longer listed goes back to Default, and a profile removed while this window runs loses its store
    /// once its pages have left it.
    /// ponytail: a profile removed while this window was closed keeps its store here (its id is gone from settings by
    /// then); finding it would need the stores' list kept beside the pages.
    pub fn set_profiles(&mut self, profiles: Option<Vec<BrowserProfile>>) {
        let Some(listed) = profiles else { return };
        if self.prefs.profiles.as_ref() == Some(&listed) {
            return;
        }
        let known =
            |id: &str| id.is_empty() || id == AGENT_PROFILE || listed.iter().any(|p| p.id == id);
        let gone: Vec<String> = self
            .pages
            .iter()
            .filter(|(_, page)| !known(&page.everyday.profile))
            .map(|(key, _)| key.clone())
            .collect();
        for key in gone {
            let _ = self.set_profile(&key, "");
        }
        let removed: Vec<[u8; 16]> = (self.prefs.profiles.iter().flatten())
            .filter(|p| !listed.iter().any(|l| l.id == p.id))
            .filter_map(|p| browser_store(&p.id))
            .collect();
        self.prefs.profiles = Some(listed);
        for store in removed {
            self.factory.remove_store(store);
        }
    }

    /// Put page `key` on `profile` ("" Default, `agent` or a listed one): its view is made again in that profile's
    /// store, at the address it shows. An agent's page stays on Agent; all but Default need named stores (macOS 14).
    pub fn set_profile(&mut self, key: &str, profile: &str) -> Result<(), &'static str> {
        let listed = self
            .prefs
            .profiles
            .iter()
            .flatten()
            .any(|p| p.id == profile);
        if !(profile.is_empty()
            || (self.factory.named_stores() && (profile == AGENT_PROFILE || listed)))
        {
            return Err("That profile is not here.");
        }
        let Some(page) = self.pages.get_mut(key) else {
            return Ok(());
        };
        let was = page.everyday.profile.clone();
        page.everyday.keep_profile(key, profile);
        if page.everyday.profile == was {
            return if was == profile {
                Ok(())
            } else {
                Err("An agent's page stays on Agent.")
            };
        }
        if let Some(mut view) = page.view.take() {
            view.release_focus();
            view.close();
        }
        (page.frame, page.zoom, page.inspectable, page.visible) = (None, None, None, false);
        self.designs.remove(key);
        self.save();
        Ok(())
    }

    /// The toolbar's profile button: opens or closes its row.
    pub fn toggle_profiles(&mut self, key: &str) {
        if let Some(page) = self.pages.get_mut(key) {
            page.everyday.profile_open = !page.everyday.profile_open;
        }
    }

    /// Clear every cookie and all site data of page `key`'s profile (the person's, after the toolbar's confirm); its
    /// pages load again once WebKit has.
    pub fn clear_profile(&mut self, key: &str) {
        if let Some(page) = self.pages.get(key) {
            let profile = page.everyday.profile.clone();
            self.factory.clear_store(browser_store(&profile));
        }
    }

    /// The toolbar's profile row for page `key`, when the core keeps profiles: the profiles it may be on (Default, and
    /// with named stores Agent and the made ones), the one it is on, and whether it may move (an agent's may not).
    fn profile_props(&self, key: &str, state: &PageState) -> Value {
        let Some(made) = &self.prefs.profiles else {
            return Value::Null;
        };
        let named = self.factory.named_stores();
        let mut options = vec![json!({ "id": "", "name": "Default" })];
        // Before macOS 14 Agent is listed only for an agent's page, which is on it.
        if named || state.profile == AGENT_PROFILE {
            options.push(json!({ "id": AGENT_PROFILE, "name": "Agent" }));
        }
        if named {
            options.extend(made.iter().map(|p| json!({ "id": p.id, "name": p.name })));
        }
        json!({
            "current": state.profile,
            "open": state.profile_open,
            "options": options,
            "locked": key.contains(&format!("\n\0browser\n{AGENT_TAB}")),
            "named": named,
            // Before macOS 14 an agent's page has a store of its own, which goes with the page.
            "canClear": named || state.profile.is_empty(),
        })
    }

    /// Cancel an active download.
    pub fn cancel_download(&mut self, id: u64) {
        if self.downloads.cancel(id) {
            self.factory.cancel_download(id);
        }
    }

    /// Show a finished download in Finder (never open it).
    pub fn reveal_download(&mut self, id: u64) {
        if let Some(path) = self.downloads.finished(id) {
            let path = path.to_path_buf();
            self.factory.reveal(&path);
        }
    }

    /// Take the ended downloads off the shelf of `workspace`.
    pub fn clear_downloads(&mut self, workspace: Option<&str>) {
        self.downloads.clear(workspace);
    }

    /// The toolbar's everyday props for page `key`: `failure`, `find`, `zoom` and its workspace's `downloads`.
    pub fn everyday_props(&self, key: &str) -> Value {
        let state = self.pages.get(key).map(|p| &p.everyday);
        let workspace = self.workspace_of(key);
        json!({
            "failure": state.and_then(|s| s.failure.clone()),
            "find": state.and_then(|s| s.find.as_ref()).map(|f| json!({ "query": f.query, "found": f.found, "asked": f.asked })),
            "zoom": state.map_or(1.0, PageState::zoom),
            "downloads": self.downloads(workspace.as_deref()),
            "profile": state.map_or(Value::Null, |s| self.profile_props(key, s)),
            "viewport": state.filter(|s| s.viewport_open).map(|s| {
                let mut viewport = s.viewport.to_value();
                viewport["scale"] = json!(s.scale.unwrap_or(1.));
                viewport
            }),
        })
    }

    /// How high page `key`'s toolbar is: its row and one for each of a failure, Find and the downloads shelf, as the
    /// toolbar screen draws them.
    pub fn toolbar_height(&self, key: &str) -> f32 {
        let state = self.pages.get(key).map(|p| &p.everyday);
        let rows = [
            state.is_some_and(|s| s.failure.is_some()),
            state.is_some_and(|s| s.find.is_some()),
            state.is_some_and(|s| s.viewport_open),
            state.is_some_and(|s| s.profile_open) && self.prefs.profiles.is_some(),
            !self.downloads(self.workspace_of(key).as_deref()).is_empty(),
        ];
        TOOLBAR + TOOLBAR_ROW * rows.iter().filter(|row| **row).count() as f32
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::{browsers, Calls};
    use super::super::Frame;
    use super::*;
    use std::cell::RefCell;
    use std::path::PathBuf;
    use std::rc::Rc;

    const F: Frame = Frame {
        x: 0.,
        y: 0.,
        width: 300.,
        height: 200.,
    };

    fn take(calls: &Rc<RefCell<Calls>>) -> Vec<String> {
        std::mem::take(&mut calls.borrow_mut().log)
    }

    fn shown(b: &mut Browsers, key: &str, zoom: f64) {
        b.begin_frame();
        b.painted(key, F);
        b.end_frame(false, zoom);
    }

    const TAB: &str = "w1\n\0browser\nhttps://a.test/";

    #[test]
    fn a_failed_load_shows_until_the_next_starts_and_retry_asks_again_without_resending() {
        let (mut b, calls) = browsers();
        b.ensure(TAB, "https://a.test/");
        shown(&mut b, TAB, 1.0);
        take(&calls);
        assert_eq!(b.toolbar_height(TAB), TOOLBAR);
        let failure = Failure {
            url: "https://a.test/form".into(),
            reason: "Could not connect to the server.".into(),
        };
        b.on_event(TAB, PageEvent::Load(Some(failure.clone())));
        assert_eq!(b.failure(TAB), Some(&failure));
        assert_eq!(b.everyday_props(TAB)["failure"]["reason"], failure.reason);
        assert_eq!(b.toolbar_height(TAB), TOOLBAR + TOOLBAR_ROW);
        b.retry(TAB);
        assert_eq!(take(&calls), [format!("{TAB} go https://a.test/form")]);
        assert_eq!(b.failure(TAB), None);
        // A page whose process ended (no address) reloads; a new load ends a failure on its own.
        b.on_event(
            TAB,
            PageEvent::Load(Some(Failure {
                url: String::new(),
                reason: "x".into(),
            })),
        );
        b.retry(TAB);
        assert_eq!(take(&calls), [format!("{TAB} Reload")]);
        b.on_event(TAB, PageEvent::Load(Some(failure)));
        b.on_event(TAB, PageEvent::Load(None));
        assert_eq!(b.failure(TAB), None);
        b.retry(TAB);
        assert!(take(&calls).is_empty(), "nothing to retry");
    }

    #[test]
    fn find_takes_the_keyboard_keeps_the_latest_answer_and_gives_the_keyboard_back() {
        let (mut b, calls) = browsers();
        b.ensure(TAB, "https://a.test/");
        shown(&mut b, TAB, 1.0);
        b.focus(TAB);
        shown(&mut b, TAB, 1.0);
        assert_eq!(b.keyboard_page().as_deref(), Some(TAB));
        take(&calls);
        b.find(TAB, "lost", false);
        assert!(take(&calls).is_empty(), "find is not open");
        b.find_open(TAB);
        assert_eq!(take(&calls), [format!("{TAB} release")]);
        assert_eq!(b.keyboard_page(), None);
        b.find(TAB, "", false);
        assert!(take(&calls).is_empty(), "nothing to look for");
        b.find(TAB, "ab", false);
        b.find(TAB, "abc", true);
        assert_eq!(
            take(&calls),
            [
                format!("{TAB} find ab forward"),
                format!("{TAB} find abc backwards")
            ]
        );
        b.on_event(
            TAB,
            PageEvent::Found {
                query: "ab".into(),
                found: true,
            },
        );
        assert_eq!(
            b.everyday_props(TAB)["find"],
            json!({ "query": "abc", "found": null, "asked": 1 }),
            "an older answer"
        );
        b.on_event(
            TAB,
            PageEvent::Found {
                query: "abc".into(),
                found: false,
            },
        );
        assert_eq!(
            b.everyday_props(TAB)["find"],
            json!({ "query": "abc", "found": false, "asked": 1 })
        );
        assert_eq!(b.toolbar_height(TAB), TOOLBAR + TOOLBAR_ROW);
        // The page took the keyboard back (a click on it); the Find key again gives it to the field, query kept.
        b.focus(TAB);
        shown(&mut b, TAB, 1.0);
        take(&calls);
        b.find_open(TAB);
        assert_eq!(take(&calls), [format!("{TAB} release")]);
        assert_eq!(
            b.everyday_props(TAB)["find"],
            json!({ "query": "abc", "found": false, "asked": 2 })
        );
        b.find_close(TAB);
        assert_eq!(b.everyday_props(TAB)["find"], Value::Null);
        shown(&mut b, TAB, 1.0);
        assert_eq!(
            take(&calls),
            [format!("{TAB} focus")],
            "the page has the keyboard again"
        );
    }

    #[test]
    fn the_pages_zoom_multiplies_the_windows_and_changes_nothing_else() {
        let (mut b, calls) = browsers();
        b.ensure(TAB, "https://a.test/");
        b.ensure("w1\n\0browser\nhttps://b.test/", "https://b.test/");
        shown(&mut b, TAB, 1.2);
        take(&calls);
        b.zoom_page(TAB, Zoom::In);
        b.zoom_page(TAB, Zoom::In);
        shown(&mut b, TAB, 1.2);
        assert_eq!(take(&calls), [format!("{TAB} zoom {}", 1.2 * 1.25)]);
        assert_eq!(b.everyday_props(TAB)["zoom"], json!(1.25));
        assert_eq!(
            b.everyday_props("w1\n\0browser\nhttps://b.test/")["zoom"],
            json!(1.0)
        );
        for _ in 0..20 {
            b.zoom_page(TAB, Zoom::Out);
        }
        assert_eq!(
            b.everyday_props(TAB)["zoom"],
            json!(0.5),
            "no smaller than 50%"
        );
        b.zoom_page(TAB, Zoom::Reset);
        shown(&mut b, TAB, 1.2);
        assert_eq!(take(&calls), [format!("{TAB} zoom 1.2")]);
    }

    #[test]
    fn a_viewport_is_centred_and_scaled_down_keeping_its_css_size_and_sets_the_views_appearance() {
        // It fits: centred at its own size.
        let pane = Frame {
            x: 10.,
            y: 20.,
            width: 1000.,
            height: 900.,
        };
        let (frame, scale) = fit(pane, (390, 844));
        assert_eq!(
            (frame.x, frame.y, frame.width, frame.height, scale),
            (315., 48., 390., 844., 1.)
        );
        // Too big: scaled down by its tighter side, its CSS size (the frame over the zoom) still the one chosen.
        let (frame, scale) = fit(F, (1280, 800));
        assert!((scale - 300. / 1280.).abs() < 1e-6, "{scale}");
        assert!((frame.width as f64 / scale - 1280.).abs() < 1e-3);
        assert!((frame.height as f64 / scale - 800.).abs() < 1e-3);
        assert_eq!((frame.x, frame.width), (0., 300.), "it fills across");

        let (mut b, calls) = browsers();
        b.ensure(TAB, "https://a.test/");
        b.zoom_page(TAB, Zoom::In);
        shown(&mut b, TAB, 1.5);
        take(&calls);
        assert_eq!(b.everyday_props(TAB)["viewport"], Value::Null);
        b.toggle_viewport(TAB);
        assert_eq!(
            b.toolbar_height(TAB),
            TOOLBAR + TOOLBAR_ROW,
            "its row opens"
        );
        let phone = Viewport {
            size: Some((390, 844)),
            dark: Some(true),
        };
        b.set_viewport(TAB, phone);
        shown(&mut b, TAB, 1.5);
        let (frame, scale) = fit(F, (390, 844));
        let log = take(&calls);
        for line in [
            format!(
                "frame {},{},{},{}",
                frame.x, frame.y, frame.width, frame.height
            ),
            format!("zoom {scale}"),
            "appearance dark".into(),
        ] {
            assert!(log.contains(&format!("{TAB} {line}")), "{line}: {log:?}");
        }
        assert_eq!(
            b.everyday_props(TAB)["viewport"],
            json!({ "width": 390, "height": 844, "appearance": "dark", "scale": scale })
        );
        shown(&mut b, TAB, 1.5);
        assert!(take(&calls).is_empty(), "unchanged, nothing is said again");
        // Closing the row: its pane again, at its own zoom on the window's, in the system's appearance.
        b.toggle_viewport(TAB);
        shown(&mut b, TAB, 1.5);
        let log = take(&calls);
        for line in [
            "frame 0,0,300,200".into(),
            format!("zoom {}", 1.5 * 1.1),
            "appearance system".into(),
        ] {
            assert!(log.contains(&format!("{TAB} {line}")), "{line}: {log:?}");
        }
        assert_eq!(b.toolbar_height(TAB), TOOLBAR);
        assert_eq!(b.everyday_props(TAB)["viewport"], Value::Null);
    }

    #[test]
    fn the_apps_zoom_keys_and_the_find_key_belong_to_a_page_with_the_keyboard() {
        assert_eq!(
            page_key(Some("app.zoom_in"), None),
            Some(PageKey::Zoom(Zoom::In))
        );
        assert_eq!(
            page_key(Some("view.zoomInShift"), None),
            Some(PageKey::Zoom(Zoom::In))
        );
        assert_eq!(
            page_key(Some("app.zoom_out"), None),
            Some(PageKey::Zoom(Zoom::Out))
        );
        assert_eq!(
            page_key(Some("app.zoom_reset"), None),
            Some(PageKey::Zoom(Zoom::Reset))
        );
        assert_eq!(page_key(None, Some("terminal.find")), Some(PageKey::Find));
        assert_eq!(
            page_key(Some("tabs.next"), Some("terminal.find")),
            None,
            "a window command wins"
        );
        assert_eq!(page_key(None, Some("terminal.clear")), None);
        assert_eq!(page_key(None, None), None);
    }

    #[test]
    fn a_page_moves_between_profiles_keeps_its_profile_and_an_agents_page_stays_on_agent() {
        let (b, calls) = browsers();
        let file = std::env::temp_dir().join(format!("perch-profiles-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let mut b = b.kept_in(file.clone());
        calls.borrow_mut().named = true;
        let work = BrowserProfile {
            id: "0123456789abcdef0123456789abcdef".into(),
            name: "Work".into(),
        };
        b.ensure(TAB, "https://a.test/");
        shown(&mut b, TAB, 1.0);
        take(&calls);
        // Until the core says it keeps profiles: no row, and nothing but Default.
        assert_eq!(b.everyday_props(TAB)["profile"], Value::Null);
        assert!(b.set_profile(TAB, &work.id).is_err());
        b.set_profiles(Some(vec![work.clone()]));
        let names = |b: &Browsers| -> Vec<String> {
            let options = b.everyday_props(TAB)["profile"]["options"].clone();
            serde_json::from_value::<Vec<BrowserProfile>>(options)
                .unwrap()
                .into_iter()
                .map(|p| p.name)
                .collect()
        };
        assert_eq!(names(&b), ["Default", "Agent", "Work"]);
        assert_eq!(b.everyday_props(TAB)["profile"]["current"], "");
        b.toggle_profiles(TAB);
        assert_eq!(
            b.toolbar_height(TAB),
            TOOLBAR + TOOLBAR_ROW,
            "its row opens"
        );
        // Moved: its view is made again in the profile's store, at the address it shows.
        b.set_profile(TAB, &work.id).unwrap();
        shown(&mut b, TAB, 1.0);
        let log = take(&calls);
        for line in [
            "close".into(),
            format!("create https://a.test/ zoom 1 in {}", work.id),
        ] {
            assert!(log.contains(&format!("{TAB} {line}")), "{line}: {log:?}");
        }
        // A popup is in its opener's store, which WebKit gave it.
        calls.borrow_mut().popups.push("popup\n1".into());
        let popup = b.adopt_popup(TAB, "popup\n1", "about:blank").unwrap();
        assert_eq!(
            b.everyday_props(&popup)["profile"]["current"],
            work.id.as_str()
        );
        // Kept between launches.
        let (again, _) = browsers();
        let mut again = again.kept_in(file.clone());
        again.set_profiles(Some(vec![work.clone()]));
        assert_eq!(
            again.everyday_props(TAB)["profile"]["current"],
            work.id.as_str()
        );
        // Clearing its data: the store, then its pages load again, signed out.
        take(&calls);
        b.clear_profile(TAB);
        assert_eq!(take(&calls), [format!("clear {}", work.id)]);
        b.poll_downloads();
        assert!(take(&calls).contains(&format!("{TAB} Reload")));
        // An agent's page stays on Agent, and says so.
        let agent = format!("w1\n\0browser\n{AGENT_TAB}1");
        b.ensure(&agent, "https://b.test/");
        assert_eq!(
            b.everyday_props(&agent)["profile"]["current"],
            AGENT_PROFILE
        );
        assert_eq!(b.everyday_props(&agent)["profile"]["locked"], json!(true));
        assert_eq!(b.everyday_props(&agent)["profile"]["canClear"], json!(true));
        calls.borrow_mut().named = false;
        assert_eq!(
            b.everyday_props(&agent)["profile"]["canClear"],
            json!(false),
            "before macOS 14 an agent's page has a store of its own, which goes with it"
        );
        assert_eq!(
            b.everyday_props(&agent)["profile"]["options"][1]["name"],
            "Agent",
            "and it is named for the one it is on"
        );
        calls.borrow_mut().named = true;
        assert!(b.set_profile(&agent, "").is_err());
        // Settings read again (the address field's keys) keep the profiles, so a removal still finds its store.
        b.set_prefs(Prefs::default());
        // A profile removed: its pages go back to Default, and its store goes once they have left it.
        b.set_profiles(Some(Vec::new()));
        let log = take(&calls);
        let (closed, removed) = (
            log.iter().position(|l| l == &format!("{TAB} close")),
            log.iter().position(|l| l == &format!("remove {}", work.id)),
        );
        assert!(closed.is_some() && closed < removed, "{log:?}");
        assert_eq!(b.everyday_props(TAB)["profile"]["current"], "");
        // Without named stores (before macOS 14), Default only.
        calls.borrow_mut().named = false;
        assert_eq!(names(&b), ["Default"]);
        assert!(b.set_profile(TAB, AGENT_PROFILE).is_err());
        let _ = std::fs::remove_file(&file);
    }

    #[test]
    fn a_popup_becomes_a_tab_of_its_openers_workspace_and_only_a_popup_may_close_itself() {
        let (b, calls) = browsers();
        let file = std::env::temp_dir().join(format!("perch-popups-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let mut b = b.kept_in(file.clone());
        let kept = || std::fs::read_to_string(&file).unwrap_or_default();
        b.ensure(TAB, "https://a.test/");
        assert_eq!(
            b.adopt_popup(TAB, "popup\n9", "https://login.test/"),
            None,
            "nothing waits"
        );
        calls.borrow_mut().popups.push("popup\n1".into());
        let id = b
            .adopt_popup(TAB, "popup\n1", "https://login.test/")
            .unwrap();
        assert!(id.starts_with("w1\n\0browser\nblank:popup-"), "{id:?}");
        assert_eq!(b.workspace_of(&id).as_deref(), Some("w1"));
        assert_eq!(b.meta(&id).url, "https://login.test/");
        assert!(b.is_popup(&id) && !b.is_popup(TAB));
        // Sent to an address, it waits for its first document, unkept: a redirect to a file never comes back as a tab.
        assert!(
            b.is_waiting(&id) && !kept().contains("login.test"),
            "{}",
            kept()
        );
        b.on_event("popup\n1", PageEvent::Shown);
        assert!(!b.is_waiting(&id) && kept().contains("login.test"));
        assert!(!b.popup_shown(&id), "once");
        assert_eq!(b.popup_opener(&id).as_deref(), Some(TAB));
        // The window gives it the keyboard when it comes forward.
        b.focus(&id);
        assert_eq!(
            b.live_views(),
            1,
            "its view was made by WebKit, for the popup"
        );
        assert_eq!(take(&calls), [format!("popup\n1 rename {id}")]);
        // WebKit may still speak for it by its old name: its close and its downloads are the tab's.
        assert_eq!(b.popup_tab("popup\n1").as_deref(), Some(id.as_str()));
        assert_eq!(b.popup_tab(&id).as_deref(), Some(id.as_str()));
        assert_eq!(b.popup_tab(TAB), None);
        b.on_event(
            "popup\n1",
            PageEvent::Download(DownloadNews::Started {
                id: 7,
                path: PathBuf::from("/Users/x/Downloads/report.pdf"),
            }),
        );
        assert_eq!(
            b.downloads(Some("w2")).len(),
            0,
            "the opener's workspace's, w1's"
        );
        assert_eq!(b.downloads(Some("w1")).len(), 1);
        shown(&mut b, &id, 1.0);
        let log = take(&calls);
        assert!(
            log.contains(&format!("{id} show")) && log.contains(&format!("{id} focus")),
            "{log:?}"
        );
        // An opener with no workspace: the view ends.
        calls.borrow_mut().popups.push("popup\n2".into());
        assert_eq!(
            b.adopt_popup("elsewhere", "popup\n2", "https://x.test/"),
            None
        );
        assert_eq!(take(&calls), ["popup\n2 close"]);
        // One its opener did not open with the keyboard on screen (an agent's script, a page behind) waits without it.
        calls.borrow_mut().popups.push("popup\n3".into());
        let quiet = b.adopt_popup(TAB, "popup\n3", "").unwrap();
        assert!(
            !b.is_waiting(&quiet),
            "a blank one, its opener fills, is a tab at once"
        );
        // One still waiting (a sign-in page that never answers) has no tab: it goes with its opener.
        calls.borrow_mut().popups.push("popup\n4".into());
        let stalled = b
            .adopt_popup(TAB, "popup\n4", "https://stall.test/")
            .unwrap();
        let views = b.live_views() - usize::from(b.pages[TAB].view.is_some());
        b.close(TAB);
        assert!(
            !b.is_popup(&stalled) && b.is_popup(&quiet),
            "only the waiting one goes"
        );
        assert_eq!(b.live_views(), views - 1, "its view ends with it");
        take(&calls);
        shown(&mut b, &quiet, 1.0);
        let log = take(&calls);
        assert!(
            log.contains(&format!("{quiet} show")) && !log.contains(&format!("{quiet} focus")),
            "{log:?}"
        );
        let _ = std::fs::remove_file(&file);
    }

    #[test]
    fn downloads_list_by_workspace_follow_webkit_and_cancel_reveal_and_clear() {
        let (mut b, calls) = browsers();
        b.ensure(TAB, "https://a.test/");
        let started = |id: u64, name: &str| {
            PageEvent::Download(DownloadNews::Started {
                id,
                path: PathBuf::from("/Users/x/Downloads").join(name),
            })
        };
        b.on_event(TAB, started(1, "report.pdf"));
        // The page that started it may be closed by now; its key still names its workspace.
        b.on_event("w2\n\0browser\nhttps://b.test/", started(2, "other.zip"));
        b.on_event(
            TAB,
            PageEvent::Download(DownloadNews::Progress {
                id: 1,
                received: 50,
                total: 200,
            }),
        );
        let shelf = b.everyday_props(TAB)["downloads"].clone();
        assert_eq!(
            shelf,
            json!([{ "id": 1, "name": "report.pdf", "received": 50, "total": 200, "state": "active", "reason": "", "quarantined": false }])
        );
        assert_eq!(b.toolbar_height(TAB), TOOLBAR + TOOLBAR_ROW);
        b.poll_downloads();
        b.reveal_download(1);
        assert_eq!(
            take(&calls),
            ["poll downloads"],
            "not finished: nothing to show"
        );
        b.on_event(
            TAB,
            PageEvent::Download(DownloadNews::Done {
                id: 1,
                quarantined: true,
            }),
        );
        b.reveal_download(1);
        assert_eq!(take(&calls), ["reveal /Users/x/Downloads/report.pdf"]);
        let done = &b.downloads(Some("w1"))[0];
        assert_eq!(
            (done.state, done.received, done.quarantined),
            (DownloadState::Done, 200, true)
        );
        b.cancel_download(2);
        assert_eq!(take(&calls), ["cancel download 2"]);
        b.on_event(
            TAB,
            PageEvent::Download(DownloadNews::Failed {
                id: 2,
                reason: "cancelled".into(),
            }),
        );
        assert_eq!(b.downloads(Some("w2"))[0].state, DownloadState::Cancelled);
        // Had it finished before WebKit heard the cancel, it says so: the file is there, so the shelf shows it done.
        b.on_event(
            TAB,
            PageEvent::Download(DownloadNews::Done {
                id: 2,
                quarantined: true,
            }),
        );
        assert_eq!(b.downloads(Some("w2"))[0].state, DownloadState::Done);
        b.poll_downloads();
        assert!(take(&calls).is_empty(), "nothing active");
        b.clear_downloads(Some("w1"));
        assert!(b.downloads(Some("w1")).is_empty());
        assert_eq!(
            b.downloads(Some("w2")).len(),
            1,
            "another workspace's shelf is its own"
        );
        // Only so many are kept: the oldest finished go first.
        for id in 10..40 {
            b.on_event(TAB, started(id, "f"));
            b.on_event(
                TAB,
                PageEvent::Download(DownloadNews::Done {
                    id,
                    quarantined: true,
                }),
            );
        }
        assert_eq!(b.downloads.len(), super::super::shelf::RECENT);
        assert_eq!(b.downloads(Some("w1"))[0].id, 39);
    }
}
