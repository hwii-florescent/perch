//! F6 and Shift-F6: the keyboard moves between the parts of the window, in the web page's order, and a screen's
//! Tab past its last control (or Shift-Tab before its first) carries on into the next part.
//!
//! A part (a [`Region`]) is an in-flow screen, a terminal or a browser page. A terminal or a page takes the keyboard
//! at once. A screen answers on its own next render: the window records the request (`Perch::request_focus`), moves
//! the GPUI focus off whatever had it, and holds the terminal back from taking the keyboard until the screen's copy has
//! read the request and focused its first (or last) control, or the request is dropped (a modal came up, the screen
//! left or loaded again, a press landed on a pane, 30 frames passed, or five seconds went by in a window that is not
//! drawing).

use super::*;

/// A part of the window the keyboard can be in.
#[derive(Clone, Debug, PartialEq)]
pub(super) enum Region {
    /// The in-flow screen under this key.
    Screen(String),
    /// The terminal of this tab.
    Pane(String),
    /// The browser page under this key.
    Page(String),
}

/// Frames a request waits for its screen to answer before it is dropped.
const FRAMES_TO_ANSWER: u32 = 30;
/// How long a request waits in a window that is not drawing; a screen that is slow to render is given longer.
const TIME_TO_ANSWER: std::time::Duration = std::time::Duration::from_secs(5);

impl Workspace {
    /// The parts drawn now, in the web's document order: the sidebar, the strip, the active tab's header and
    /// content (or Start / Project Home with no tab), the drawer, the status bar. Panes of a split other than the
    /// active one are not parts: `panes.next` moves between them.
    pub(super) fn regions(&self, cx: &App) -> Vec<Region> {
        let has = |key: &str| self.screens.inflow(key).is_some();
        let shows_a_page = |this: &Self, key: &str| {
            this.browsing
                .pages
                .as_ref()
                .is_some_and(|pages| !pages.borrow().url(key).is_empty())
        };
        let mut regions = Vec::new();
        let screen = |regions: &mut Vec<Region>, key: String| {
            if has(&key) {
                regions.push(Region::Screen(key));
            }
        };
        screen(&mut regions, "sidebar".into());
        screen(&mut regions, "tabs".into());
        match self.tabs.active().map(str::to_string) {
            Some(id) => {
                screen(&mut regions, format!("pane-header#{id}"));
                if browsing::is_browser_tab(&id) {
                    screen(&mut regions, format!("browser-toolbar#{id}"));
                    // A page with no address shows nothing and never takes the keyboard: it is no part.
                    if shows_a_page(self, &id) {
                        regions.push(Region::Page(id));
                    }
                } else if has(&format!("chat#{id}")) {
                    screen(&mut regions, format!("chat#{id}"));
                } else if has(&format!("files#{id}")) {
                    screen(&mut regions, format!("files#{id}"));
                } else if has(&format!("review#{id}")) {
                    screen(&mut regions, format!("review#{id}"));
                } else if self.view(&id).is_some() {
                    screen(&mut regions, format!("agent-control#{id}"));
                    regions.push(Region::Pane(id));
                }
            }
            None => {
                screen(&mut regions, "start".into());
                screen(&mut regions, "project-home".into());
            }
        }
        match self.chrome.tools() {
            Some(shell::Tools::Files) => screen(&mut regions, "files#drawer".into()),
            Some(shell::Tools::Git) => screen(&mut regions, "review#drawer".into()),
            Some(shell::Tools::Browser) => {
                screen(&mut regions, "browser".into());
                let page = self
                    .browsing
                    .pages
                    .as_ref()
                    .and_then(|pages| self.drawer_page(&pages.borrow(), cx));
                if let Some(key) = page {
                    screen(&mut regions, format!("browser-toolbar#{key}"));
                    if shows_a_page(self, &key) {
                        regions.push(Region::Page(key));
                    }
                }
            }
            _ => {}
        }
        screen(&mut regions, "status".into());
        regions
    }

    /// Where the keyboard is now: the screen it is on its way to, else the screen that holds it, else the page or terminal
    /// that has it.
    fn current_region(&self, window: &Window, cx: &App) -> Option<Region> {
        // A request its screen has not answered yet: a second F6 goes on from there, not from where the keyboard was.
        if let Some(transfer) = screens::mods(cx).and_then(|(_, perch)| perch.transfer()) {
            return Some(Region::Screen(transfer.to));
        }
        if let Some((key, _)) = &self.keyboard_held {
            return Some(Region::Screen(key.clone()));
        }
        // A page that is the first responder has the keys, whichever view the window's focus is on.
        let page = self
            .browsing
            .pages
            .as_ref()
            .and_then(|pages| pages.borrow().keyboard_page_soon());
        if let Some(page) = page {
            return Some(Region::Page(page));
        }
        let (id, _) = self.focused_terminal(window, cx)?;
        Some(Region::Pane(id))
    }

    /// Where screen `key` stands among `regions`: its own place, else that of the pane it is over (a find bar, a page's
    /// notes tray, a screen of a split pane that is not the active one).
    fn place_of(&self, regions: &[Region], key: &str) -> Option<usize> {
        let at = |region: Region| regions.iter().position(|r| *r == region);
        let id = key.split_once('#').map(|(_, id)| id.to_string());
        at(Region::Screen(key.to_string()))
            .or_else(|| at(Region::Pane(id.clone()?)))
            .or_else(|| at(Region::Page(id?)))
            .or_else(|| at(self.active_content(regions)?))
    }

    /// The active tab's content: its terminal or page, or its chat, file or review screen.
    fn active_content(&self, regions: &[Region]) -> Option<Region> {
        let active = self.tabs.active()?;
        regions
            .iter()
            .find(|r| match r {
                Region::Pane(id) | Region::Page(id) => id == active,
                Region::Screen(key) => ["chat", "files", "review"]
                    .iter()
                    .any(|screen| *key == format!("{screen}#{active}")),
            })
            .cloned()
    }

    /// F6 (`forward`) or Shift-F6: the keyboard goes to the next or previous part, from nothing to the first or last.
    pub(super) fn move_region(
        &mut self,
        forward: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let regions = self.regions(cx);
        if regions.is_empty() {
            return;
        }
        let from = match self.current_region(window, cx) {
            Some(Region::Screen(key)) => self.place_of(&regions, &key),
            // A page of a split pane that is not the active one stands for the active content.
            Some(other) => regions.iter().position(|r| *r == other).or_else(|| {
                self.active_content(&regions)
                    .and_then(|c| regions.iter().position(|r| *r == c))
            }),
            None => None,
        };
        let n = regions.len();
        let to = match from {
            Some(i) if forward => (i + 1) % n,
            Some(i) => (i + n - 1) % n,
            None if forward => 0,
            None => n - 1,
        };
        self.go_region(
            regions[to].clone(),
            if forward { "first" } else { "last" },
            0,
            window,
            cx,
        );
    }

    /// A screen's keyboard left it for the next part (`dir` "next" or "prev"), or for the focused pane ("pane"). The
    /// copy asks by its key and load; whatever moved meanwhile makes it do nothing.
    pub(super) fn leave_region(
        &mut self,
        from: &str,
        load: u64,
        dir: &str,
        hops: usize,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some((_, perch)) = screens::mods(cx) else {
            return;
        };
        let current = self
            .keyboard_held
            .as_ref()
            .is_none_or(|(key, _)| key == from)
            && self.focused_terminal(window, cx).is_none()
            && !self
                .browsing
                .pages
                .as_ref()
                .is_some_and(|pages| pages.borrow().keyboard_page().is_some());
        if self.screens.top_modal().is_some() || perch.loads(from) != load || !current {
            return;
        }
        // Its own request, if it had one (it had no stop to take it), is answered.
        if perch.transfer().is_some_and(|t| t.to == from) {
            perch.end_transfer(None);
        }
        let regions = self.regions(cx);
        if dir == "pane" {
            // A chat, file or review screen takes the keyboard back at the control it left.
            match self.active_content(&regions) {
                Some(Region::Screen(key)) => {
                    self.go_region(Region::Screen(key), "restore", 0, window, cx)
                }
                Some(pane) => self.go_region(pane, "first", 0, window, cx),
                None => {
                    self.let_go_for_move(window, cx);
                    self.root_focus.focus(window, cx);
                }
            }
            return;
        }
        // One full round of screens with no stop ends the walk: the keyboard stays with the window.
        let Some(at) = self.place_of(&regions, from) else {
            return;
        };
        let n = regions.len();
        if hops >= n {
            self.let_go_for_move(window, cx);
            self.root_focus.focus(window, cx);
            return;
        }
        let forward = dir != "prev";
        let to = if forward {
            (at + 1) % n
        } else {
            (at + n - 1) % n
        };
        self.go_region(
            regions[to].clone(),
            if forward { "first" } else { "last" },
            hops,
            window,
            cx,
        );
    }

    /// Moves the keyboard to `region`, at `edge` of a screen's tab order (`"first"`, `"last"`, `"restore"`).
    pub(super) fn go_region(
        &mut self,
        region: Region,
        edge: &'static str,
        hops: usize,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some((_, perch)) = screens::mods(cx) else {
            return;
        };
        self.let_go_for_move(window, cx);
        match region {
            Region::Screen(key) => {
                // The GPUI focus leaves whatever had it now, so the old place takes no more keys; the screen's copy
                // takes the keyboard on its next render.
                perch.request_focus(&key, edge, hops);
                self.root_focus.focus(window, cx);
                self.refresh_screen(&key, window, cx);
                // A window that stops drawing cannot count frames: the request ends by the clock, and the terminal
                // takes the keyboard.
                cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(TIME_TO_ANSWER).await;
                    let _ = this.update(cx, |this, cx| {
                        if this.watch_transfer(cx) {
                            cx.notify();
                        }
                    });
                })
                .detach();
            }
            Region::Pane(id) => {
                perch.end_transfer(None);
                if let Some(view) = self.view(&id) {
                    let handle = view.focus_handle(cx);
                    window.focus(&handle, cx);
                }
            }
            Region::Page(key) => {
                perch.end_transfer(None);
                self.root_focus.focus(window, cx);
                if let Some(pages) = &self.browsing.pages {
                    pages.borrow_mut().focus(&key);
                }
            }
        }
        cx.notify();
    }

    /// The place the keyboard is leaving lets go: a page that has it gives it back, and a screen that holds it is
    /// told to look again (it sees its focus gone, blurs its control and lets go).
    fn let_go_for_move(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(pages) = &self.browsing.pages {
            let mut pages = pages.borrow_mut();
            if let Some(key) = pages.keyboard_page_soon() {
                pages.release_keyboard(&key);
            }
        }
        if let Some((key, _)) = self.keyboard_held.take() {
            self.refresh_screen(&key, window, cx);
        }
    }

    /// The in-flow screen `key` renders again after this frame.
    pub(super) fn refresh_screen(&self, key: &str, window: &mut Window, cx: &mut Context<Self>) {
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

    /// Whether the keyboard is on its way to a screen that has not taken it yet: the terminal does not take it
    /// meanwhile.
    pub(super) fn keyboard_on_its_way(&self, cx: &App) -> bool {
        screens::mods(cx).is_some_and(|(_, perch)| perch.transfer().is_some())
    }

    /// Every frame: notes which screen holds the keyboard while no modal is up (it takes it back when the last modal
    /// closes), and drops a request its screen cannot answer any more.
    pub(super) fn watch_transfer(&mut self, cx: &App) -> bool {
        if self.screens.top_modal().is_none() {
            self.holder_before_modal = self.keyboard_held.clone();
        }
        let Some((_, perch)) = screens::mods(cx) else {
            return false;
        };
        let Some(transfer) = perch.transfer() else {
            return false;
        };
        let gone = self.screens.top_modal().is_some()
            || self.screens.inflow(&transfer.to).is_none()
            || perch.loads(&transfer.to) != transfer.to_load;
        // Frames drawn, and time for a window that is not drawing: a screen that never answers frees the keyboard.
        let late = perch
            .age_transfer()
            .is_some_and(|frames| frames > FRAMES_TO_ANSWER)
            || transfer.at.elapsed() > TIME_TO_ANSWER;
        (gone || late) && perch.end_transfer(Some(transfer.serial))
    }

    /// A press elsewhere ends a request for a screen's keyboard.
    pub(super) fn cancel_transfer(&mut self, cx: &mut Context<Self>) {
        if let Some((_, perch)) = screens::mods(cx) {
            if perch.end_transfer(None) {
                cx.notify();
            }
        }
    }

    /// The last modal screen closed: the screen that held the keyboard before the first came up, if it is still drawn
    /// as the same copy, takes it back at the control it left.
    pub(super) fn give_back_to_holder(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some((key, load)) = self.holder_before_modal.take() else {
            return;
        };
        let Some((_, perch)) = screens::mods(cx) else {
            return;
        };
        if self.keyboard_held.is_none()
            && self.screens.inflow(&key).is_some()
            && perch.loads(&key) == load
        {
            self.go_region(Region::Screen(key), "restore", 0, window, cx);
        }
    }
}
