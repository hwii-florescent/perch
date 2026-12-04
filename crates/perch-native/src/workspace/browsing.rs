//! Browser pages in the window: browser tabs, the drawer's Browser page, the toolbar screen's commands, the core's
//! history and suggestions, the page polls and (macOS) the key monitor. The pages themselves are
//! [`crate::browser::Browsers`], shared with the slots that draw them (`browser::slot`).
//!
//! A browser tab's id is the web's file tab key of kind `browser` (`fileTabKey`): `<workspace id>\n\0browser\n<url>`,
//! or `<workspace id>\n\0browser\nblank:<n>` for one opened empty; the page's key is the tab id. The drawer's page is
//! `drawer\n<id>`. The pages are made the first time one is wanted, with the window's WebKit factory (or, in tests,
//! the pages given to [`Workspace::with_browser_pages`]); none exist, and WebKit never starts, until then.

use super::browser_notes::DesignInput;
use super::*;
use crate::browser::address::{browser_address, HistoryEntry};
use crate::browser::design::Pointer;
use crate::browser::slot::{self, Look, Shared};
use crate::browser::{drawer_key, Action, Browsers, Frame, KeyResult, PageEvent};

/// The window's side of its browser pages.
#[derive(Default)]
pub(super) struct Browsing {
    pub(super) pages: Option<Shared>,
    /// Pages given before the window had any (tests: no WebKit headless).
    given: Option<Browsers>,
    /// Where the pages are kept between launches.
    file: Option<std::path::PathBuf>,
    /// What the key monitor resolves a press with: the window's keymap, leader and resize state, as of the last draw.
    keys: Rc<RefCell<Option<(Keymap, bool, bool)>>>,
    /// The pages picking in Design mode and where they are, as of the last draw: the monitor takes the mouse over them.
    picking: Rc<RefCell<Vec<(String, Frame)>>>,
    #[cfg(target_os = "macos")]
    monitor: Option<crate::browser::keys::Monitor>,
    /// The event pump, the poll and the key pump.
    pub(super) tasks: Vec<Task<()>>,
    /// The suggestion request waiting out its pause.
    suggest: Option<Task<()>>,
    /// Per page: the history last asked for, and the `url\ntitle` and URL last recorded.
    asked: HashMap<String, String>,
    recorded: HashMap<String, (String, String)>,
    blanks: u64,
    /// Tabs opened before the window had pages, with their address: their pages are made with the pages, before the
    /// frame that draws them (a link clicked in a terminal has no window to make the pages with).
    unmade: Vec<(String, String)>,
    /// The pages last told to the core (`browser.pages`), so an unchanged set is not sent again.
    reported: Option<Vec<perch_core::protocol::BrowserPageReport>>,
    /// The pages agents showed in their chats (`visual_tabs`), made once one's tab is open, and the titles they were
    /// opened with; the core their pages are read from, as of the last frame.
    pub(super) visuals: Rc<RefCell<Option<crate::browser::visual::Visuals>>>,
    pub(super) visual_titles: HashMap<String, String>,
    /// The titles of visual tabs kept from an earlier run, which their cards show until Open.
    pub(super) kept_visual_titles: HashMap<String, String>,
    pub(super) visual_core: std::sync::Arc<std::sync::Mutex<Option<Core>>>,
    /// The window is the key one (of the app in front): only then does a popup come forward (`browser_everyday.rs`).
    pub(super) window_active: bool,
}

/// What follows a browser tab id's workspace (`fileTabKey`'s kind marker).
const BROWSER: &str = "\0browser\n";

/// Whether tab `id` is a browser tab.
pub fn is_browser_tab(id: &str) -> bool {
    browser_path(id).is_some()
}

/// A browser tab's path: the address it was opened at, or `blank:<n>`.
fn browser_path(id: &str) -> Option<&str> {
    id.split_once('\n')?.1.strip_prefix(BROWSER)
}

/// Only web pages go into the history (as the web's `webUrl`).
fn web_url(url: &str) -> bool {
    url.starts_with("http://") || url.starts_with("https://")
}

impl Workspace {
    /// Use `pages` (made with a test's factory) for this window's browser pages.
    pub fn with_browser_pages(mut self, pages: Browsers) -> Self {
        self.browsing.given = Some(pages);
        self
    }

    /// Keep the pages in `file` between launches.
    pub fn with_browser_file(mut self, file: std::path::PathBuf) -> Self {
        self.browsing.file = Some(file);
        self
    }

    /// The window's pages, if any were made.
    pub fn browser_pages(&self) -> Option<&Shared> {
        self.browsing.pages.as_ref()
    }

    /// The window's pages, made now if they are not yet.
    fn pages_in(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<Shared> {
        if let Some(pages) = &self.browsing.pages {
            return Some(pages.clone());
        }
        let file = self.browsing.file.clone();
        let made = match self.browsing.given.take() {
            Some(given) => given,
            None => self.webkit_pages(window, cx)?,
        };
        let mut made = match file {
            Some(file) => made.kept_in(file),
            None => made,
        };
        for (id, url) in self.browsing.unmade.drain(..) {
            made.ensure(&id, &url);
            if !url.is_empty() {
                made.focus(&id);
            }
        }
        let pages: Shared = Rc::new(RefCell::new(made));
        slot::attach(window.window_handle().window_id(), pages.clone());
        // The web polls each shown page once a second for where it is.
        self.browsing
            .tasks
            .push(cx.spawn(async move |this, cx| loop {
                cx.background_executor().timer(Duration::from_secs(1)).await;
                let polled = this.update(cx, |this, _| {
                    if let Some(pages) = &this.browsing.pages {
                        pages.borrow_mut().poll();
                        pages.borrow_mut().poll_downloads();
                    }
                });
                if polled.is_err() {
                    break;
                }
            }));
        self.browsing.pages = Some(pages.clone());
        Some(pages)
    }

    #[cfg(target_os = "macos")]
    fn webkit_pages(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<Browsers> {
        use futures::StreamExt;
        let (events, mut heard) = futures::channel::mpsc::unbounded();
        let factory = crate::browser::view::WryFactory::new(&*window, events)?;
        self.browsing.tasks.push(cx.spawn(async move |this, cx| {
            while let Some((key, event)) = heard.next().await {
                if this
                    .update(cx, |this, cx| this.page_event(&key, event, cx))
                    .is_err()
                {
                    break;
                }
            }
        }));
        let mut next = 0u64;
        Some(Browsers::new(
            Box::new(factory),
            Box::new(move || {
                next += 1;
                format!("{}-{next}", std::process::id())
            }),
        ))
    }

    #[cfg(not(target_os = "macos"))]
    fn webkit_pages(&mut self, _: &mut Window, _: &mut Context<Self>) -> Option<Browsers> {
        None
    }

    /// A page's answer: where it is now, or its still picture. A web page's address and title go into the core's
    /// history once per change, a new address counting as a visit (the web's `recordPage`).
    pub fn page_event(&mut self, key: &str, event: PageEvent, cx: &mut Context<Self>) {
        if let PageEvent::Answer { request, result } = event {
            if let Some(pages) = &self.browsing.pages {
                let mut pages = pages.borrow_mut();
                pages.keep_keyboard_out();
                pages.agent_answered(key, &request, &result);
            }
            if request.starts_with(crate::browser::design::REQUEST) {
                self.design_answered(key, &request, result, cx);
                return;
            }
            let frame = crate::client::browser_result_frame(&request, result);
            self.send_to_core(frame, cx);
            return;
        }
        let Some(pages) = self.browsing.pages.clone() else {
            return;
        };
        if self.popup_event(key, &event, cx) {
            return;
        }
        let location = matches!(event, PageEvent::Location { .. });
        pages.borrow_mut().on_event(key, event);
        if location {
            let meta = pages.borrow().meta(key);
            if web_url(&meta.url) {
                let seen = format!("{}\n{}", meta.url, meta.title);
                let (sent, visited) = self.browsing.recorded.entry(key.into()).or_default();
                if *sent != seen {
                    let visit = *visited != meta.url;
                    *sent = seen;
                    *visited = meta.url.clone();
                    self.send_to_core(
                        json!({"type": "browser.history.record", "url": meta.url, "title": meta.title, "visit": visit}),
                        cx,
                    );
                }
            }
            // No frame tells the core of a page that moved while nothing draws the window.
            self.report_pages(&pages, cx);
        }
        cx.notify();
    }

    /// Before the window draws: the pages exist once a browser tab or the drawer's page is wanted, the frame
    /// starts, the key monitor follows whether any page is alive.
    pub(super) fn browser_frame(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        // A page an agent showed has its own view, but the key and mouse monitor are the pages'.
        let visual = self.visual_frame(window, cx);
        let wanted = visual
            || self
                .every_tabs()
                .any(|tabs| tabs.strip().iter().any(|id| is_browser_tab(id)))
            || self.chrome.tools() == Some(shell::Tools::Browser);
        if !wanted && self.browsing.pages.is_none() {
            return;
        }
        let Some(pages) = self.pages_in(window, cx) else {
            return;
        };
        self.keep_agent_pages(cx);
        pages.borrow_mut().keep_keyboard_out();
        pages.borrow_mut().begin_frame();
        pages.borrow_mut().prefs.inspectable = self.web_inspector(cx);
        pages.borrow_mut().set_profiles(self.browser_profiles(cx));
        pages.borrow_mut().window_active(window.is_window_active());
        self.report_pages(&pages, cx);
        *self.browsing.keys.borrow_mut() = Some((
            self.keymap(cx),
            self.leader.is_some(),
            self.resizing.is_some(),
        ));
        *self.browsing.picking.borrow_mut() = if self.page_cover() {
            Vec::new()
        } else {
            pages.borrow().picking_frames()
        };
        #[cfg(target_os = "macos")]
        self.follow_monitor(
            pages.borrow().live_views() > 0 || self.visual_views() > 0,
            window,
            cx,
        );
    }

    /// The window's pages exist once an agent opened one: no frame is drawn while other windows cover this one, and an
    /// agent's page waits for none.
    pub fn agent_pages_ready(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.consent.opened.is_empty() && self.pages_in(window, cx).is_some() {
            self.keep_agent_pages(cx);
        }
    }

    /// Every page an agent opened whose tab is in a strip is live, seen or not (`Browsers::background`), and one whose tab
    /// left the strips (closed in another window, or by the agent) is ended: nobody could find it any more. So a page
    /// runs only while it has a tab.
    pub(super) fn keep_agent_pages(&mut self, cx: &mut Context<Self>) {
        let Some(pages) = self.browsing.pages.clone() else {
            return;
        };
        let mut changed = false;
        let mut gone = Vec::new();
        for (key, (session, url)) in &self.consent.opened {
            let mut pages = pages.borrow_mut();
            if self.every_tabs().any(|tabs| tabs.contains(key)) {
                // Its first load needs the Allow still: a Stop may have come since the window said it would make it.
                let may = || self.consent.permits(Some(session), "open", "", Some(url));
                if !pages.has(key) && may().is_err() {
                    gone.push(key.clone());
                    continue;
                }
                pages.ensure(key, url);
                changed |= pages.background(key);
            } else if pages.in_background(key) {
                gone.push(key.clone());
            }
        }
        for key in gone {
            pages.borrow_mut().close(&key);
            self.consent.opened.remove(&key);
            changed = true;
        }
        if changed {
            self.report_pages(&pages, cx);
        }
    }

    /// Tells the core the window's pages when they changed (`browser.pages`): which an agent may read, and which are
    /// on screen. What the last frame drew decides, so a change is told one frame late.
    fn report_pages(&mut self, pages: &Shared, cx: &mut Context<Self>) {
        let tabs: Vec<String> = self
            .every_tabs()
            .flat_map(|tabs| tabs.strip())
            .filter(|id| is_browser_tab(id))
            .map(|id| id.to_string())
            .collect();
        let report = pages.borrow().report(&tabs);
        if self.browsing.reported.as_ref() == Some(&report) {
            return;
        }
        let frame = crate::client::browser_pages_frame(&report);
        self.browsing.reported = Some(report);
        self.sidebar.read(cx).send(Command::BrowserPages(frame));
    }

    /// An agent's command for one of this window's pages (`browser.command`): run on the page's live view, never
    /// making one; a refusal is answered at once, a result when the page gives it ([`Self::page_event`]).
    pub fn on_browser_command(
        &mut self,
        message: &perch_core::protocol::ServerMessage,
        cx: &mut Context<Self>,
    ) {
        let perch_core::protocol::ServerMessage::BrowserCommand {
            request_id,
            key,
            verb,
            args,
            session_id,
            ..
        } = message
        else {
            return self.on_agent_consent(message, cx);
        };
        // Stopped here (this window's Stop, or the session's grants gone) after the core sent it: nothing runs.
        let stopped = session_id
            .as_ref()
            .is_some_and(|session| self.consent.stopped.contains(session));
        // An agent closes a page it opened: the core then takes its tab out, and the page ends with it.
        if verb == "close" {
            let opener = self.consent.opened.get(key).map(|(session, _)| session);
            let using = (self.browsing.pages.as_ref()).is_some_and(|p| p.borrow().in_use(key));
            let answer = match () {
                _ if stopped => Err("stopped"),
                _ if opener.is_none() || opener != session_id.as_ref() => Err("no_page"),
                _ if using => Err("person_is_using_page"),
                _ => Ok(Value::Null),
            };
            let answer = answer.map_err(String::from);
            self.send_to_core(crate::client::browser_result_frame(request_id, answer), cx);
            return;
        }
        // A run of a Project the person allowed its local pages.
        if let (Some(session), Some((workspace, _))) = (session_id, key.split_once('\n')) {
            let home = self.browsing.pages.as_ref();
            let home = home.and_then(|pages| pages.borrow().workspace_of(key));
            let home = home.unwrap_or_else(|| workspace.to_string());
            self.admit(session, &home, cx);
        }
        // This window's own say, whatever the core says: what the person allowed in it, for the page as it shows it.
        let permitted = self.browsing.pages.as_ref().map(|pages| {
            let pages = pages.borrow();
            let url = pages.url(key);
            let (back, forward) = pages.history(key);
            let destination = match verb.as_str() {
                "goto" => args["call"]["url"].as_str().map(str::to_string),
                "back" => back,
                "forward" => forward,
                _ => None,
            };
            self.consent
                .permits(session_id.as_deref(), verb, &url, destination.as_deref())
                .map(|()| url)
        });
        let now = match (&self.browsing.pages, permitted) {
            _ if stopped => Err("stopped".to_string()),
            (Some(pages), Some(Ok(url))) => {
                let ran = pages
                    .borrow_mut()
                    .agent_command(key, request_id, verb, args)
                    .map_err(String::from);
                if ran.is_ok() && verb == "upload" {
                    if let Some(session) = session_id {
                        self.consent.uploaded(session, &url);
                    }
                }
                ran
            }
            (Some(_), Some(Err(code))) => Err(code.to_string()),
            _ => Err("no_page".into()),
        };
        // A refusal is answered at once; the rest when the page answers.
        if let Err(code) = now {
            self.send_to_core(
                crate::client::browser_result_frame(request_id, Err(code)),
                cx,
            );
        }
    }

    /// While a page is alive, a key monitor takes the window's own shortcuts from it (AppKit gives a page every
    /// key) and runs them here.
    #[cfg(target_os = "macos")]
    fn follow_monitor(&mut self, alive: bool, window: &mut Window, cx: &mut Context<Self>) {
        use raw_window_handle::{HasWindowHandle, RawWindowHandle};
        if !alive {
            self.browsing.monitor = None;
            return;
        }
        if self.browsing.monitor.is_some() {
            return;
        }
        let Ok(handle) = HasWindowHandle::window_handle(&*window) else {
            return;
        };
        let RawWindowHandle::AppKit(handle) = handle.as_raw() else {
            return;
        };
        let parent = handle.ns_view.as_ptr() as *mut objc2::runtime::AnyObject;
        let (taken, mut heard) = futures::channel::mpsc::unbounded::<Keystroke>();
        let (said, mut told) = futures::channel::mpsc::unbounded::<(String, DesignInput)>();
        let (kept, mut page_keys) = futures::channel::mpsc::unbounded();
        let keys = self.browsing.keys.clone();
        let (picking, design_keys) = (self.browsing.picking.clone(), said.clone());
        let take = Rc::new(move |keystroke: &Keystroke, (x, y): (f64, f64)| {
            // While the page with the keyboard picks, its picking keys are the picker's and no other key reaches it.
            // Another page's keys are its own.
            let picker = picking
                .borrow()
                .iter()
                .find(|(_, frame)| holds(frame, x, y))
                .map(|(key, _)| key.clone());
            if let Some(page) = &picker {
                let m = &keystroke.modifiers;
                let plain = !(m.control || m.alt || m.platform || m.function);
                let name = match keystroke.key.as_str() {
                    "escape" if plain && !m.shift => Some("escape"),
                    "tab" if plain => Some(if m.shift { "shift-tab" } else { "tab" }),
                    "enter" if plain && !m.shift => Some("enter"),
                    _ => None,
                };
                if let Some(name) = name {
                    let _ = design_keys.unbounded_send((page.clone(), DesignInput::Key(name)));
                    return true;
                }
            }
            let Some((keymap, leader, resize)) = &*keys.borrow() else {
                return picker.is_some();
            };
            let context = KeyContext {
                in_terminal: false,
                typing: true,
                leader: *leader,
                resize: *resize,
            };
            let hit = keymap.resolve(keystroke, context);
            // The app's zoom keys zoom the page, and Find in the terminal's key finds in it.
            if !*leader {
                let name = |hit: &Option<Hit>| match hit {
                    Some(Hit::Run { name, .. }) => Some(name.clone()),
                    Some(_) => Some(String::new()),
                    None => None,
                };
                let terminal = keymap.resolve(
                    keystroke,
                    KeyContext {
                        in_terminal: true,
                        ..context
                    },
                );
                let page_key = crate::browser::everyday::page_key(
                    name(&hit).as_deref(),
                    name(&terminal).as_deref(),
                );
                if let Some(page_key) = page_key {
                    let _ = kept.unbounded_send(page_key);
                    return true;
                }
            }
            let take = crate::browser::keys::window_takes(hit.as_ref(), &keystroke.key);
            if take {
                let _ = taken.unbounded_send(keystroke.clone());
            }
            take || picker.is_some()
        });
        let (picking, visuals) = (self.browsing.picking.clone(), self.browsing.visuals.clone());
        let pointer = Rc::new(move |mouse: crate::browser::keys::Mouse, x: f64, y: f64| {
            // A press in a shown page lets it open a link for a few seconds (`visual_tabs`).
            if mouse == crate::browser::keys::Mouse::Press {
                if let Ok(mut visuals) = visuals.try_borrow_mut() {
                    if let Some(visuals) = visuals.as_mut() {
                        visuals.press(x, y);
                    }
                }
            }
            let over = picking
                .borrow()
                .iter()
                .find(|(_, frame)| holds(frame, x, y))
                .map(|(key, _)| key.clone());
            let Some(key) = over else {
                return false;
            };
            let input = match mouse {
                crate::browser::keys::Mouse::Move => Some(Pointer::Move(x, y)),
                crate::browser::keys::Mouse::Press => Some(Pointer::Press(x, y)),
                crate::browser::keys::Mouse::Other => None,
            };
            if let Some(input) = input {
                let _ = said.unbounded_send((key, DesignInput::Pointer(input)));
            }
            true
        });
        // SAFETY: `parent` is this window's GPUI view, which outlives the monitor (dropped with the workspace or
        // the last page); main thread.
        self.browsing.monitor =
            Some(unsafe { crate::browser::keys::install(parent, take, pointer) });
        self.browsing
            .tasks
            .push(cx.spawn_in(window, async move |this, cx| {
                use futures::StreamExt;
                while let Some((key, input)) = told.next().await {
                    if this
                        .update(cx, |this, cx| this.design_input(&key, input, cx))
                        .is_err()
                    {
                        break;
                    }
                }
            }));
        self.browsing.tasks.push(cx.spawn(async move |this, cx| {
            use futures::StreamExt;
            while let Some(key) = page_keys.next().await {
                if this.update(cx, |this, cx| this.page_key(key, cx)).is_err() {
                    break;
                }
            }
        }));
        self.browsing
            .tasks
            .push(cx.spawn_in(window, async move |this, cx| {
                use futures::StreamExt;
                while let Some(keystroke) = heard.next().await {
                    if this
                        .update_in(cx, |this, window, cx| {
                            this.key(&keystroke, window, cx);
                        })
                        .is_err()
                    {
                        break;
                    }
                }
            }));
    }

    /// Whether anything floats over the pages: then each shows its still picture instead (a native view would draw
    /// over any GPUI menu) and gives the window back the keyboard it had (`Page::hide`), until uncovered. A Run
    /// question counts: it must be seen whole, and its Cancel must get the keys.
    pub(super) fn page_cover(&self) -> bool {
        self.peek.is_some()
            || !self.run_asks.is_empty()
            || self.screens.floating.iter().any(|open| open.id != "toast")
    }

    /// Painted after everything: the views follow what was drawn.
    pub(super) fn browser_reconcile(&self) -> Option<AnyElement> {
        let pages = self.browsing.pages.as_ref()?;
        Some(slot::reconcile(
            pages,
            self.page_cover(),
            f64::from(self.zoom_factor()),
        ))
    }

    /// The toolbars on screen: one over each browser tab shown, and the drawer page's.
    pub(super) fn browser_wanted(&self, cx: &App) -> Vec<(&'static str, String, Value)> {
        let Some(pages) = &self.browsing.pages else {
            return Vec::new();
        };
        let pages = pages.borrow();
        let mut keys: Vec<String> = self
            .tabs
            .shown()
            .into_iter()
            .filter(|id| is_browser_tab(id))
            .collect();
        let mut wanted = Vec::new();
        if self.chrome.tools() == Some(shell::Tools::Browser) && self.screens.has("browser", cx) {
            if let Some(workspace) = self.shown_workspace(cx) {
                wanted.push((
                    "browser",
                    "browser".to_string(),
                    json!({ "workspaceId": workspace }),
                ));
            }
        }
        if let Some(drawer) = self.drawer_page(&pages, cx) {
            keys.push(drawer);
        }
        for key in &keys {
            if pages.designing(key) && self.notes_workspace(key, cx).is_some() {
                let props = self.notes_props(key, pages.design_picking(key), cx);
                wanted.push(("browser-notes", format!("browser-notes#{key}"), props));
            }
        }
        let toolbars = keys.into_iter().map(|key| {
            let design = self.design_prop(&key, pages.designing(&key), cx);
            let meta = pages.meta(&key);
            let rows = pages.rows(&key);
            let mut props = json!({
                "key": key,
                "native": true,
                "started": !meta.url.is_empty(),
                "icon": meta.icon,
                "value": pages.address(&key).map(|a| a.draft.clone()).unwrap_or_default(),
                "rows": rows,
                "picked": pages.picked(&key).map_or(-1, |i| i as i64),
                "design": design,
            });
            // A failed load, Find, the page's zoom and the downloads shelf (`browser/everyday.rs`).
            if let (Value::Object(props), Value::Object(more)) =
                (&mut props, pages.everyday_props(&key))
            {
                props.extend(more);
            }
            ("browser-toolbar", format!("browser-toolbar#{key}"), props)
        });
        wanted.extend(toolbars);
        wanted
    }

    /// The workspace shown: what the start page's picker or the active session says.
    pub(super) fn shown_workspace(&self, cx: &App) -> Option<String> {
        if let Some((_, Some(id))) = screens::mods(cx).map(|(_, perch)| perch.shown_place()) {
            return Some(id);
        }
        let active = self.tabs.active()?;
        if !Tabs::is_session(active) {
            return Some(self.tab_workspace(active, cx));
        }
        // The core's list, not the sidebar's rows: a session the sidebar does not list (a plain shell) is still in
        // its workspace.
        self.sidebar
            .read(cx)
            .model()
            .store
            .sessions
            .iter()
            .find(|s| s.id == active)
            .and_then(|s| s.workspace_id.clone())
    }

    /// What the drawer's Files and Git show (`useToolsContext(..., scoped)`): the focused terminal's
    /// folder, as its `term:` scope, when its shell has left its workspace's folder, else the
    /// workspace shown.
    pub(super) fn drawer_scope(&self, cx: &App) -> Option<String> {
        let shown = self.shown_workspace(cx)?;
        // A file of a terminal's (or a chosen) folder keeps the drawer on that folder.
        if let Some((scope, _)) = self.tabs.active().and_then(|id| id.split_once('\n')) {
            if scope.starts_with("term:") || scope.starts_with("dir:") {
                return Some(scope.to_string());
            }
        }
        let store = &self.sidebar.read(cx).model().store;
        let scoped = self
            .tabs
            .active()
            .filter(|id| Tabs::is_session(id))
            .and_then(|id| store.sessions.iter().find(|s| s.id == id))
            .filter(|s| s.workspace_id.as_deref() == Some(shown.as_str()))
            .and_then(|s| navigation::terminal_scope_id(store, s));
        Some(scoped.unwrap_or(shown))
    }

    /// The drawer's page for the workspace shown, while the drawer shows Browser.
    pub(super) fn drawer_page(&self, pages: &Browsers, cx: &App) -> Option<String> {
        if self.chrome.tools() != Some(shell::Tools::Browser) {
            return None;
        }
        let workspace = self.shown_workspace(cx)?;
        pages.drawer_shown(&workspace).map(|id| drawer_key(&id))
    }

    /// The drawer's Browser: its page for this workspace (one is made the first time), the toolbar over it.
    pub(super) fn drawer_browser(&mut self, cx: &mut Context<Self>) -> Option<AnyElement> {
        let pages = self.browsing.pages.clone()?;
        if let Some(view) = self.screens.inflow("browser") {
            return Some(div().size_full().flex().child(view).into_any_element());
        }
        let workspace = self.shown_workspace(cx)?;
        let key = {
            let mut b = pages.borrow_mut();
            let id = b
                .drawer_shown(&workspace)
                .unwrap_or_else(|| b.drawer_open(&workspace));
            drawer_key(&id)
        };
        // The agent bar sits above the page in the flow, as on a tab's page.
        let url = pages.borrow().meta(&key).url;
        let tokens = self.tokens(cx);
        let bar = self.agent_bar_view(&key, &workspace, &url, &tokens, cx);
        Some(
            div()
                .size_full()
                .flex()
                .flex_col()
                .children(bar)
                .child(
                    div()
                        .flex_1()
                        .min_h_0()
                        .child(self.page_with_toolbar(&pages, &key, cx)),
                )
                .into_any_element(),
        )
    }

    fn look(&self, cx: &App) -> Look {
        let tokens = self.tokens(cx);
        Look {
            fill: tokens.surface_0.into(),
            hint: tokens.subtext.into(),
        }
    }

    fn toolbar(&self, key: &str) -> Option<gpui::AnyView> {
        self.screens
            .inflow(&format!("browser-toolbar#{key}"))
            .map(Into::into)
    }

    fn tray(&self, key: &str) -> Option<gpui::AnyView> {
        self.screens
            .inflow(&format!("browser-notes#{key}"))
            .map(Into::into)
    }

    fn page_with_toolbar(&self, pages: &Shared, key: &str, cx: &App) -> AnyElement {
        slot::page_with_toolbar(
            pages,
            key,
            self.page_cover(),
            self.look(cx),
            self.toolbar(key),
            self.tray(key),
        )
    }

    /// After the screens are placed: what the `browser` engine needs this frame.
    pub(super) fn browser_engine_frame(
        &self,
        wanted: &[(&'static str, String, Value)],
        window: &Window,
        cx: &App,
    ) {
        if self.browsing.pages.is_none() {
            return;
        }
        let toolbars = wanted
            .iter()
            .filter_map(|(_, key, _)| key.strip_prefix("browser-toolbar#"))
            .filter_map(|page| Some((page.to_string(), self.toolbar(page)?)))
            .collect();
        let trays = wanted
            .iter()
            .filter_map(|(_, key, _)| key.strip_prefix("browser-notes#"))
            .filter_map(|page| Some((page.to_string(), self.tray(page)?)))
            .collect();
        slot::set_frame(
            window.window_handle().window_id(),
            slot::FrameLook {
                cover: self.page_cover(),
                look: self.look(cx),
                toolbars,
                trays,
            },
        );
    }

    /// `useBrowserPages`' data: each workspace's drawer pages, the one shown and its browser tab count.
    pub fn browser_drawer_state(&self, _cx: &App) -> Value {
        let Some(pages) = &self.browsing.pages else {
            return json!({});
        };
        let pages = pages.borrow();
        let mut state = serde_json::Map::new();
        let mut workspaces: Vec<String> = pages.drawer_workspaces();
        for tab in self
            .every_tabs()
            .flat_map(|tabs| tabs.strip())
            .filter(|id| is_browser_tab(id))
        {
            if let Some((workspace, _)) = tab.split_once('\n') {
                workspaces.push(workspace.to_string());
            }
        }
        workspaces.sort();
        workspaces.dedup();
        for workspace in workspaces {
            let list: Vec<Value> = pages
                .drawer_pages(&workspace)
                .iter()
                .map(|p| {
                    let meta = pages.meta(&drawer_key(&p.id));
                    json!({ "id": p.id, "url": meta.url, "title": meta.title, "icon": meta.icon })
                })
                .collect();
            let tabs = self
                .tabs
                .strip()
                .iter()
                .filter(|id| is_browser_tab(id) && id.starts_with(&format!("{workspace}\n")))
                .count();
            state.insert(
                workspace.clone(),
                json!({ "pages": list, "shownId": pages.drawer_shown(&workspace), "tabCount": tabs }),
            );
        }
        Value::Object(state)
    }

    /// A browser tab's pane: its toolbar over its page.
    pub(super) fn browser_body(
        &self,
        id: &str,
        focused: bool,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        if !is_browser_tab(id) {
            return None;
        }
        let pages = self.browsing.pages.clone()?;
        let target = id.to_string();
        let url = pages.borrow().meta(id).url;
        let tokens = self.tokens(cx);
        // The agent bar sits above the page in the flow: the page's native view never covers it.
        let workspace = id.split_once('\n').map_or("", |(w, _)| w);
        let bar = self.agent_bar_view(id, workspace, &url, &tokens, cx);
        Some(
            div()
                .id(format!("pane-{id}"))
                .size_full()
                .overflow_hidden()
                .rounded_md()
                .border_1()
                .border_color(tokens.pane_frame(focused))
                .flex()
                .flex_col()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| this.focus_pane(&target, cx)),
                )
                .children(bar)
                .child(
                    div()
                        .flex_1()
                        .min_h_0()
                        .child(self.page_with_toolbar(&pages, id, cx)),
                )
                .into_any_element(),
        )
    }

    /// A browser tab's name (the web's `tabName`): its page's title, else its address's host, else "New browser".
    pub(super) fn browser_title(&self, id: &str) -> Option<String> {
        if !is_browser_tab(id) {
            return None;
        }
        let meta = self
            .browsing
            .pages
            .as_ref()
            .map(|p| p.borrow().meta(id))
            .unwrap_or_default();
        let url = if meta.url.is_empty() {
            browser_path(id)
                .filter(|p| !p.starts_with("blank:"))
                .unwrap_or("")
        } else {
            &meta.url
        };
        Some(
            Some(meta.title.trim().to_string())
                .filter(|t| !t.is_empty())
                .or_else(|| crate::browser::address::url_host(url))
                .unwrap_or_else(|| "New browser".into()),
        )
    }

    /// `useWorkspaceTabs`' entry for each browser tab and each tab of a page an agent showed (the web's `tabInfo`),
    /// by tab id.
    pub fn browser_tabs(&self, cx: &App) -> Value {
        let pages = self.browsing.pages.as_ref().map(|p| p.borrow());
        let tabs = self.tabs.strip().iter().filter_map(|id| {
            let path = browser_path(id)?;
            let workspace = id.split_once('\n')?.0;
            let meta = pages.as_ref().map(|p| p.meta(id)).unwrap_or_default();
            let blank = path.starts_with("blank:");
            let url = if meta.url.is_empty() && !blank { path.to_string() } else { meta.url.clone() };
            Some((
                id.clone(),
                json!({
                    "id": id, "kind": "browser", "label": self.browser_title(id), "title": path,
                    "dirty": false, "preview": false, "path": path, "workspaceId": workspace,
                    "url": (!url.is_empty()).then_some(url), "icon": (!meta.icon.is_empty()).then_some(meta.icon),
                    "blank": blank, "provider": self.opened_by(id, cx),
                }),
            ))
        });
        Value::Object(tabs.chain(self.visual_tabs()).collect())
    }

    /// The provider of the agent that opened browser tab `id`, for the mark its tab has (`agent` when it is not known).
    fn opened_by(&self, id: &str, cx: &App) -> Option<String> {
        let (session, _) = self.consent.opened.get(id)?;
        let store = &self.sidebar.read(cx).model().store;
        let listed = store.sessions.iter().find(|s| s.id == *session);
        Some(
            listed
                .and_then(|s| s.cli_provider_id.clone())
                .unwrap_or_else(|| "agent".into()),
        )
    }

    /// Close browser tab `id`: its page ends (closing is how its memory returns).
    pub(super) fn close_browser_tab(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(pages) = &self.browsing.pages {
            pages.borrow_mut().close(id);
        }
        self.browsing.asked.remove(id);
        self.browsing.recorded.remove(id);
        self.close_tab(id, cx);
        self.after_change(cx);
    }

    /// Open a browser tab in `workspace`, at `url` or empty.
    fn open_browser_tab(
        &mut self,
        workspace: &str,
        url: Option<String>,
        cx: &mut Context<Self>,
    ) -> Result<String, String> {
        let path = match url {
            Some(url) => url,
            None => {
                self.browsing.blanks += 1;
                format!("blank:{}-{}", std::process::id(), self.browsing.blanks)
            }
        };
        let id = format!("{workspace}\n{BROWSER}{path}");
        let url = if path.starts_with("blank:") {
            ""
        } else {
            &path
        };
        self.open_page_tab(workspace, &id, url, cx);
        self.after_change(cx);
        Ok(id)
    }

    /// Show browser tab `id` of `workspace`, made at `url` ("" for an empty bar) when it is new.
    fn open_page_tab(&mut self, workspace: &str, id: &str, url: &str, cx: &mut Context<Self>) {
        self.enter_workspace(workspace, cx);
        match &self.browsing.pages {
            Some(pages) => {
                let mut pages = pages.borrow_mut();
                pages.ensure(id, url);
                if !url.is_empty() {
                    pages.focus(id);
                }
            }
            None => self.browsing.unmade.push((id.into(), url.into())),
        }
        if self.tabs.contains(id) {
            self.tabs.show(id);
        } else {
            self.tabs.open(id);
        }
    }

    /// A person's click on a web link (a terminal's, Markdown's or a screen's `link.open`): Settings > General >
    /// Browser says where (`browserLinks`, Perch by default), Shift held with the click says the other place, and
    /// `command` (Cmd or Ctrl held) the system's browser, as the web's `openWebLink`. In Perch, a page of the shown workspace already at that address is shown; else a new page takes
    /// the place of the browser on screen, or opens beside the focused pane when no browser is on screen (as a tab of
    /// its own when that split is full). Anything but an http(s) URL, or no workspace shown, goes to the system.
    pub fn open_web_link(&mut self, url: &str, shift: bool, command: bool, cx: &mut Context<Self>) {
        let web = url::Url::parse(url)
            .ok()
            .filter(|u| matches!(u.scheme(), "http" | "https"));
        let in_perch = if shift {
            !self.links_in_perch(cx)
        } else {
            self.links_in_perch(cx) && !command
        };
        let (Some(web), Some(workspace), true) = (web, self.shown_workspace(cx), in_perch) else {
            return (self.opener)(&Target::Url(url.to_string()));
        };
        let prefix = format!("{workspace}\n{BROWSER}");
        let at_address =
            |key: &str, pages: &Browsers| url::Url::parse(&pages.url(key)).is_ok_and(|u| u == web);
        let showing = self.browsing.pages.as_ref().and_then(|pages| {
            let pages = pages.borrow();
            self.tabs
                .strip()
                .iter()
                .find(|t| t.starts_with(&prefix) && at_address(t, &pages))
                .cloned()
        });
        let shown = self.tabs.shown();
        if let Some(id) = showing.as_ref().filter(|id| shown.contains(id)) {
            self.tabs.show(id);
            return self.after_change(cx);
        }
        let browser = shown.into_iter().find(|t| t.starts_with(&prefix));
        let source = self.tabs.active().map(str::to_string);
        let id = showing.unwrap_or_else(|| {
            // A tab named by this address that has moved on keeps its page: this one is new.
            let id = format!("{prefix}{url}");
            if !self.tabs.contains(&id) {
                return id;
            }
            self.browsing.blanks += 1;
            format!(
                "{prefix}blank:{}-{}",
                std::process::id(),
                self.browsing.blanks
            )
        });
        self.open_page_tab(&workspace, &id, url, cx);
        match (browser, source) {
            (Some(browser), _) => {
                self.tabs.take_place(&id, &browser);
            }
            (None, Some(source)) => {
                self.tabs.drop_beside(&id, &source, Side::Right);
            }
            (None, None) => {}
        }
        self.after_change(cx);
    }

    /// Settings > General > Browser: web links open in Perch (`browserLinks`, unless it is "system").
    fn links_in_perch(&self, cx: &App) -> bool {
        let model = self.sidebar.read(cx).model();
        let on = model.store.settings.as_ref();
        on.and_then(|s| s.get("browserLinks"))
            .is_none_or(|v| v != "system")
    }

    /// The browser's commands: `browser.open` and the toolbar screen's. None for any other command.
    pub(super) fn browser_command(
        &mut self,
        name: &str,
        args: Option<&Value>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Option<Result<(), String>> {
        if !name.starts_with("browser.") {
            return None;
        }
        let text = |key: &str| args.and_then(|a| a.get(key)).and_then(Value::as_str);
        if name == "browser.endLocalAccess" {
            // Ending it only takes away, so any screen may: no gesture is asked for.
            self.end_local_access(text("id").unwrap_or_default(), cx);
            return Some(Ok(()));
        }
        if name == "browser.open" {
            let workspace = match text("workspaceId") {
                Some(id) => self.known_workspace(Some(id), cx),
                // The workspace shown, else (nothing shown yet) this computer's first.
                None => self
                    .shown_workspace(cx)
                    .or_else(|| {
                        let model = self.sidebar.read(cx).model();
                        let store = &model.store;
                        store
                            .workspaces
                            .iter()
                            .find(|w| w.host_id == LOCAL)
                            .or(store.workspaces.first())
                            .map(|w| w.id.clone())
                    })
                    .ok_or_else(|| "There is no workspace to open a browser tab in.".to_string()),
            };
            let engine = self.read_prefs(cx).engine;
            let result = workspace.and_then(|workspace| {
                // The page must exist before the tab draws it.
                self.pages_in(window, cx)
                    .ok_or("Browser pages need the desktop's WebKit.")?;
                let url = match text("url").filter(|u| !u.trim().is_empty()) {
                    Some(typed) => Some(
                        browser_address(typed, engine.as_deref())
                            .filter(|u| crate::browser::navigable(u))
                            .ok_or_else(|| format!("Not an address to open: {typed}"))?,
                    ),
                    None => None,
                };
                self.open_browser_tab(&workspace, url, cx).map(|_| ())
            });
            return Some(result);
        }
        if let Some(result) = self.notes_command(name, args, cx) {
            return Some(result);
        }
        if let Some(result) = self.everyday_command(name, args, cx) {
            return Some(result);
        }
        let pages = self.browsing.pages.clone()?;
        let key = text("key").unwrap_or("").to_string();
        let workspace = text("workspaceId").unwrap_or("").to_string();
        let id = text("id").unwrap_or("").to_string();
        let result = match name {
            // The drawer's (`useBrowserPages`): the screen names the page it opens.
            "browser.drawer.open" if !workspace.is_empty() && !id.is_empty() => {
                pages.borrow_mut().drawer_open_as(&workspace, &id);
                Ok(())
            }
            "browser.drawer.select" => {
                pages.borrow_mut().drawer_select(&workspace, &id);
                Ok(())
            }
            "browser.drawer.close" => {
                pages.borrow_mut().drawer_close(&id);
                Ok(())
            }
            "browser.drawer.closeAll" => {
                let tabs: Vec<String> = self
                    .tabs
                    .strip()
                    .iter()
                    .filter(|t| is_browser_tab(t) && t.starts_with(&format!("{workspace}\n")))
                    .cloned()
                    .collect();
                pages.borrow_mut().drawer_close_all(&workspace, &tabs);
                for tab in &tabs {
                    self.tabs.close(tab);
                }
                self.after_change(cx);
                Ok(())
            }
            // `BrowserPage active`: the page takes the keyboard once shown.
            "browser.focus" => {
                pages.borrow_mut().focus(&key);
                Ok(())
            }
            "browser.addressChange" => {
                pages
                    .borrow_mut()
                    .address_change(&key, text("value").unwrap_or(""));
                self.address_lookups(&pages, &key, cx);
                Ok(())
            }
            "browser.addressFocus" => {
                pages.borrow_mut().address_focus(&key);
                Ok(())
            }
            "browser.addressBlur" => {
                pages.borrow_mut().address_blur(&key);
                Ok(())
            }
            "browser.addressKey" => {
                let prefs = self.read_prefs(cx);
                pages.borrow_mut().set_prefs(prefs);
                let done = pages
                    .borrow_mut()
                    .address_key(&key, text("name").unwrap_or(""));
                if done == KeyResult::Handled {
                    self.address_lookups(&pages, &key, cx);
                }
                Ok(())
            }
            "browser.choose" => {
                pages.borrow_mut().choose(&key, text("url").unwrap_or(""));
                Ok(())
            }
            "browser.forget" => {
                let url = text("url").unwrap_or("");
                self.send_to_core(json!({"type": "browser.history.remove", "url": url}), cx);
                self.browsing.asked.remove(&key);
                self.address_lookups(&pages, &key, cx);
                Ok(())
            }
            "browser.back" | "browser.forward" | "browser.reload" => {
                let action = match name {
                    "browser.back" => Action::Back,
                    "browser.forward" => Action::Forward,
                    _ => Action::Reload,
                };
                pages.borrow_mut().act(&key, action);
                Ok(())
            }
            "browser.openExternal" => {
                let url = pages.borrow().meta(&key).url;
                if web_url(&url) {
                    (self.opener)(&Target::Url(url));
                    Ok(())
                } else {
                    Err("Only a web page opens in the system's browser.".into())
                }
            }
            _ => Err(format!("No command {name}.")),
        };
        cx.notify();
        Some(result)
    }

    /// The person's browser settings, as the core keeps them.
    fn read_prefs(&self, cx: &App) -> crate::browser::Prefs {
        let settings = self.sidebar.read(cx).model().store.settings.clone();
        let get = |key: &str| settings.as_ref().and_then(|s| s.get(key)).cloned();
        crate::browser::Prefs {
            engine: get("browserSearchEngine").and_then(|v| v.as_str().map(str::to_string)),
            suggestions: get("browserSearchSuggestions")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            inspectable: self.web_inspector(cx),
            profiles: None,
        }
    }

    /// The browser profiles the person made (`browserProfiles`), when the core keeps them; None while unknown.
    fn browser_profiles(&self, cx: &App) -> Option<Vec<perch_core::settings::BrowserProfile>> {
        let store = &self.sidebar.read(cx).model().store;
        let kept = (store.local_capabilities.iter())
            .any(|c| c == perch_core::settings::BROWSER_PROFILES_CAPABILITY);
        let settings = store.settings.as_ref().filter(|_| kept)?;
        // A list it cannot read is unknown, never "none": an empty list removes every profile's store.
        serde_json::from_value(settings.get("browserProfiles")?.clone()).ok()
    }

    /// Settings > General > Browser: Safari's Web Inspector may attach to pages (off unless the person turned it on).
    fn web_inspector(&self, cx: &App) -> bool {
        let model = self.sidebar.read(cx).model();
        let on = model.store.settings.as_ref();
        on.and_then(|s| s.get("browserWebInspector"))
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    }

    /// The dropdown's sources for what is typed now: the core's history at once, the engine's suggestions after a
    /// short pause (one request per burst of typing), and only when the person turned them on.
    fn address_lookups(&mut self, pages: &Shared, key: &str, cx: &mut Context<Self>) {
        let prefs = self.read_prefs(cx);
        let wants_suggestions = prefs.suggestions;
        pages.borrow_mut().set_prefs(prefs);
        let Some(typed) = pages.borrow().typed(key) else {
            self.browsing.suggest = None;
            return;
        };
        if self.browsing.asked.get(key) != Some(&typed) {
            self.browsing.asked.insert(key.into(), typed.clone());
            let answer = self.ask(
                json!({"type": "browser.history.search", "query": typed}),
                cx,
            );
            let (pages, key, query) = (pages.clone(), key.to_string(), typed.clone());
            cx.spawn(async move |this, cx| {
                let Ok(Ok(found)) = answer.await else { return };
                let entries: Vec<HistoryEntry> = found
                    .get("entries")
                    .cloned()
                    .and_then(|e| serde_json::from_value(e).ok())
                    .unwrap_or_default();
                pages.borrow_mut().set_history(&key, &query, entries);
                let _ = this.update(cx, |_, cx| cx.notify());
            })
            .detach();
        }
        self.browsing.suggest = None;
        if !wants_suggestions || typed.trim().is_empty() {
            return;
        }
        let (pages, key) = (pages.clone(), key.to_string());
        self.browsing.suggest = Some(cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(150))
                .await;
            let Ok(answer) = this.update(cx, |this, cx| {
                this.ask(json!({"type": "browser.suggest", "query": typed}), cx)
            }) else {
                return;
            };
            let Ok(Ok(found)) = answer.await else { return };
            let suggestions: Vec<String> = found
                .get("suggestions")
                .cloned()
                .and_then(|s| serde_json::from_value(s).ok())
                .unwrap_or_default();
            pages
                .borrow_mut()
                .set_suggestions(&key, &typed, suggestions);
            let _ = this.update(cx, |_, cx| cx.notify());
        }));
    }
}

/// Whether `frame` (window points) holds the point.
fn holds(frame: &Frame, x: f64, y: f64) -> bool {
    x >= f64::from(frame.x)
        && y >= f64::from(frame.y)
        && x < f64::from(frame.x + frame.width)
        && y < f64::from(frame.y + frame.height)
}
