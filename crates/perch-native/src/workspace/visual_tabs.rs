//! Pages an agent showed in the chat (`perch show` of an HTML file), each in a tab of its own beside the chat
//! (`visual.open`, the stock chat's Open). The views are [`crate::browser::visual::Visuals`]: made the first time a
//! visual's tab is drawn, placed after each frame as browser pages are, and dropped when the tab closes. A press in a
//! view is heard by the window's mouse monitor (`browsing::follow_monitor`), and a web link the page asks for opens
//! only within a few seconds of one.

use super::*;
use crate::browser::visual::{self, is_visual_tab, Asked, Visuals};

impl Workspace {
    /// Open visual `id` (titled `title`) of `workspace_id` in a tab, beside session `beside`'s tab when it has one here.
    pub fn open_visual(
        &mut self,
        workspace_id: &str,
        id: &str,
        title: &str,
        beside: Option<&str>,
        cx: &mut Context<Self>,
    ) {
        let tab = visual::tab_id(workspace_id, id);
        let title = Some(title.trim())
            .filter(|t| !t.is_empty())
            .unwrap_or("Page");
        self.browsing
            .visual_titles
            .insert(tab.clone(), title.to_string());
        let home = self.tab_workspace(&tab, cx);
        self.enter_workspace(&home, cx);
        self.tabs.open(&tab);
        self.tabs.pin(&tab);
        if let Some(chat) = beside.filter(|chat| self.tabs.contains(chat)) {
            self.tabs.join(chat, &tab);
        }
        self.after_change(cx);
    }

    /// A visual tab's name: the title it was opened with (or kept with from an earlier run), else "Page".
    pub fn visual_title(&self, id: &str) -> Option<String> {
        is_visual_tab(id).then(|| {
            self.browsing
                .visual_titles
                .get(id)
                .or_else(|| self.browsing.kept_visual_titles.get(id))
                .cloned()
                .unwrap_or_else(|| "Page".into())
        })
    }

    /// `useWorkspaceTabs`' entry for each visual tab (the web's `tabInfo` of kind `visual`), by tab id.
    pub(super) fn visual_tabs(&self) -> impl Iterator<Item = (String, Value)> + '_ {
        self.tabs.strip().iter().filter_map(|id| {
            let visual = visual::visual_of(id)?;
            let workspace = id.split_once('\n')?.0;
            let title = self.visual_title(id)?;
            Some((
                id.clone(),
                json!({
                    "id": id, "kind": "visual", "label": title, "title": title, "dirty": false, "preview": false,
                    "path": visual, "workspaceId": workspace, "blank": false,
                }),
            ))
        })
    }

    /// Close visual tab `id`: its view goes, and its WebContent process with it.
    pub(super) fn close_visual_tab(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(visuals) = self.browsing.visuals.borrow_mut().as_mut() {
            visuals.close(id);
        }
        self.browsing.visual_titles.remove(id);
        self.browsing.kept_visual_titles.remove(id);
        self.close_tab(id, cx);
        self.after_change(cx);
    }

    /// Whether visual tab `id` was opened in this run (`visual.open`, or Open on its card). One kept from an earlier
    /// launch was not: it shows its card until the person presses Open, so a page never runs at launch.
    pub fn visual_opened(&self, id: &str) -> bool {
        self.browsing.visual_titles.contains_key(id)
    }

    /// The person pressed Open on kept visual tab `id`'s card: its page runs now.
    pub fn open_kept_visual(&mut self, id: &str, cx: &mut Context<Self>) {
        if is_visual_tab(id) && self.tabs.contains(id) {
            let title = self.visual_title(id).unwrap_or_else(|| "Page".into());
            self.browsing
                .visual_titles
                .entry(id.to_string())
                .or_insert(title);
            cx.notify();
        }
    }

    /// A visual tab's pane: the place its view goes over, or, for one kept from an earlier launch, its card.
    pub(super) fn visual_body(
        &self,
        id: &str,
        focused: bool,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        if !is_visual_tab(id) {
            return None;
        }
        if !self.visual_opened(id) {
            return Some(self.kept_visual_card(id, focused, cx));
        }
        // WebKit could not make its view (or, off macOS, there is none): the pane says so rather than stay blank.
        let failed = self
            .browsing
            .visuals
            .borrow()
            .as_ref()
            .is_none_or(|visuals| visuals.failed(id));
        if failed {
            let tokens = self.tokens(cx);
            let target = id.to_string();
            return Some(
                div()
                    .id(format!("pane-{id}"))
                    .size_full()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded_md()
                    .border_1()
                    .border_color(tokens.pane_frame(focused))
                    .text_xs()
                    .text_color(tokens.subtext)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.focus_pane(&target, cx)),
                    )
                    .child("This page could not be shown.")
                    .into_any_element(),
            );
        }
        let (visuals, key, target) = (
            self.browsing.visuals.clone(),
            id.to_string(),
            id.to_string(),
        );
        let recorder = canvas(
            |_, _, _| (),
            move |bounds, _, _, _| {
                if let Ok(mut visuals) = visuals.try_borrow_mut() {
                    if let Some(visuals) = visuals.as_mut() {
                        visuals.painted(&key, crate::browser::slot::frame(bounds));
                    }
                }
            },
        )
        .absolute()
        .size_full();
        let tokens = self.tokens(cx);
        Some(
            div()
                .id(format!("pane-{id}"))
                .size_full()
                .overflow_hidden()
                .rounded_md()
                .border_1()
                .border_color(tokens.pane_frame(focused))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| this.focus_pane(&target, cx)),
                )
                .child(
                    div()
                        .id(format!("visual-slot#{id}"))
                        .relative()
                        .size_full()
                        .child(recorder),
                )
                .into_any_element(),
        )
    }

    /// Kept visual tab `id`'s card, as the chat shows a page: its title, "Page" and Open. Nothing of the page loads.
    fn kept_visual_card(&self, id: &str, focused: bool, cx: &mut Context<Self>) -> AnyElement {
        let tokens = self.tokens(cx);
        let title = self.visual_title(id).unwrap_or_else(|| "Page".into());
        let (open, target) = (id.to_string(), id.to_string());
        div()
            .id(format!("pane-{id}"))
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .rounded_md()
            .border_1()
            .border_color(tokens.pane_frame(focused))
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this, _, _, cx| this.focus_pane(&target, cx)),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap_3()
                    .w(px(360.))
                    .py_2()
                    .pl_3()
                    .pr_2()
                    .rounded(px(6.))
                    .bg(tokens.surface_1)
                    .child(
                        div()
                            .flex()
                            .flex_col()
                            .flex_1()
                            .min_w_0()
                            .child(
                                div()
                                    .text_sm()
                                    .text_color(tokens.text)
                                    .truncate()
                                    .child(title),
                            )
                            .child(div().text_xs().text_color(tokens.subtext).child("Page")),
                    )
                    .child(gpui_shell::probe_wrap(
                        "visual-tab-open".into(),
                        Default::default(),
                        div()
                            .id(gpui::ElementId::Name(
                                format!("visual-tab-open-{id}").into(),
                            ))
                            .px_3()
                            .py_1()
                            .rounded(px(4.))
                            .text_xs()
                            .cursor_pointer()
                            .bg(tokens.surface_0)
                            .text_color(tokens.text)
                            .hover(|b| b.bg(tokens.overlay_0))
                            .child("Open")
                            .on_click(
                                cx.listener(move |this, _, _, cx| this.open_kept_visual(&open, cx)),
                            )
                            .into_any_element(),
                    )),
            )
            .into_any_element()
    }

    /// Before the window draws: the views exist once a visual tab is open, follow the theme, and those whose tab
    /// closed anywhere go. Whether a visual tab is open.
    pub(super) fn visual_frame(&mut self, window: &mut Window, cx: &mut Context<Self>) -> bool {
        let open: HashSet<String> = self
            .every_tabs()
            .flat_map(|tabs| tabs.strip())
            .filter(|id| is_visual_tab(id))
            .cloned()
            .collect();
        if open.is_empty() && self.browsing.visuals.borrow().is_none() {
            return false;
        }
        if let Ok(mut core) = self.browsing.visual_core.lock() {
            *core = self.core();
        }
        if self.browsing.visuals.borrow().is_none() {
            let made = self.visuals_in(window, cx);
            *self.browsing.visuals.borrow_mut() = made;
        }
        let light = screens::mods(cx)
            .map_or_else(
                || theme::resolve(theme::DEFAULT),
                |(_, perch)| perch.theme(),
            )
            .light;
        self.browsing
            .visual_titles
            .retain(|id, _| open.contains(id));
        self.browsing
            .kept_visual_titles
            .retain(|id, _| open.contains(id));
        if let Some(visuals) = self.browsing.visuals.borrow_mut().as_mut() {
            visuals.retain(|id| open.contains(id));
            visuals.set_light(light);
            visuals.begin_frame();
        }
        !open.is_empty()
    }

    /// How many visual views are alive.
    pub fn visual_views(&self) -> usize {
        self.browsing
            .visuals
            .borrow()
            .as_ref()
            .map_or(0, Visuals::live_views)
    }

    /// Painted after everything: the views follow what was drawn.
    pub(super) fn visual_reconcile(&self) -> Option<AnyElement> {
        self.browsing.visuals.borrow().as_ref()?;
        let (visuals, cover) = (self.browsing.visuals.clone(), self.page_cover());
        Some(
            canvas(
                |_, _, _| (),
                move |_, _, _: &mut Window, cx: &mut App| {
                    cx.defer(move |cx| {
                        let made = visuals
                            .borrow_mut()
                            .as_mut()
                            .is_some_and(|visuals| visuals.end_frame(cover));
                        // A new view: the window draws once more so its mouse monitor starts.
                        if made {
                            cx.refresh_windows();
                        }
                    });
                },
            )
            .absolute()
            .size_0()
            .into_any_element(),
        )
    }

    /// What a page asked: a web link opens only within a few seconds of a press in its view. A tab fills its pane,
    /// so a size is not used.
    fn visual_asked(&mut self, tab: &str, asked: Asked, cx: &mut Context<Self>) {
        let Asked::Link(href) = asked else {
            return;
        };
        let pressed = self
            .browsing
            .visuals
            .borrow_mut()
            .as_mut()
            .is_some_and(|visuals| visuals.take_press(tab));
        if !pressed {
            return;
        }
        if let Err(error) = crate::handoff::open_link(&href) {
            self.notice = Some(error.to_string());
            cx.notify();
        }
    }

    #[cfg(target_os = "macos")]
    fn visuals_in(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<Visuals> {
        use futures::StreamExt;
        let (asks, mut heard) = futures::channel::mpsc::unbounded();
        let core = self.browsing.visual_core.clone();
        let fetch: crate::browser::visual::FetchPage = std::sync::Arc::new(move |id: &str| {
            let core = core.lock().ok().and_then(|core| core.clone());
            let core = core.ok_or_else(|| anyhow::anyhow!("Perch is not connected to its core"))?;
            core.fetch_visual(id, visual::MAX_PAGE_BYTES)
        });
        let factory = visual::WryVisuals::new(&*window, fetch, asks)?;
        self.browsing.tasks.push(cx.spawn(async move |this, cx| {
            while let Some((tab, asked)) = heard.next().await {
                if this
                    .update(cx, |this, cx| this.visual_asked(&tab, asked, cx))
                    .is_err()
                {
                    break;
                }
            }
        }));
        Some(Visuals::new(Box::new(factory)))
    }

    #[cfg(not(target_os = "macos"))]
    fn visuals_in(&mut self, _: &mut Window, _: &mut Context<Self>) -> Option<Visuals> {
        None
    }
}
