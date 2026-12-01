//! Everyday browsing in the window (`browser/everyday.rs`): a page's popup opened as a tab of its workspace and closed
//! when it closes itself, the toolbar's Retry, Find, zoom and downloads commands, and the keys a page with the keyboard
//! keeps for itself (the app's zoom keys, and Find in the terminal's key) from the key monitor (`browsing.rs`).

use super::*;
use crate::browser::everyday::{PageKey, Zoom};
use crate::browser::PageEvent;

impl Workspace {
    /// A page's popup, or a popup's own close: the tab opens or closes. A popup comes forward (shown, with the keyboard)
    /// only from the page that has the keyboard on screen; any other (an agent's script, a page in another workspace)
    /// waits as a tab of its opener's workspace, the workspace and the keyboard staying where they are. False for any
    /// other event.
    pub(super) fn popup_event(
        &mut self,
        key: &str,
        event: &PageEvent,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(pages) = self.browsing.pages.clone() else {
            return false;
        };
        match event {
            PageEvent::Popup { key: made, url } => {
                let forward = pages.borrow().keyboard_page().as_deref() == Some(key);
                let adopted = pages.borrow_mut().adopt_popup(key, made, url, forward);
                if let Some((workspace, id)) = adopted
                    .as_ref()
                    .and_then(|id| Some((id.split_once('\n')?.0, id)))
                {
                    if forward {
                        self.enter_workspace(workspace, cx);
                        self.tabs.open(id);
                    } else if self.tabs_of == workspace {
                        self.tabs.append(id);
                    } else {
                        self.parked
                            .entry(workspace.to_string())
                            .or_default()
                            .0
                            .append(id);
                    }
                    self.after_change(cx);
                }
            }
            PageEvent::Closed => {
                let tab = pages.borrow().popup_tab(key);
                if let Some(tab) = tab {
                    // It may be waiting in a workspace not on screen.
                    for (tabs, _) in self.parked.values_mut() {
                        tabs.close(&tab);
                    }
                    self.close_browser_tab(&tab, cx);
                }
            }
            _ => return false,
        }
        true
    }

    /// A key the page with the keyboard keeps (`browser::everyday::page_key`).
    pub(super) fn page_key(&mut self, key: PageKey, cx: &mut Context<Self>) {
        let Some(pages) = self.browsing.pages.clone() else {
            return;
        };
        let Some(page) = pages.borrow().keyboard_page() else {
            return;
        };
        match key {
            PageKey::Find => pages.borrow_mut().find_open(&page),
            PageKey::Zoom(step) => pages.borrow_mut().zoom_page(&page, step),
        }
        cx.notify();
    }

    /// The toolbar's everyday commands, each with the page's `key` (a download's with its `id`). None for any other
    /// command.
    pub(super) fn everyday_command(
        &mut self,
        name: &str,
        args: Option<&Value>,
        cx: &mut Context<Self>,
    ) -> Option<Result<(), String>> {
        let pages = self.browsing.pages.clone()?;
        let text = |field: &str| args.and_then(|a| a[field].as_str()).unwrap_or("");
        let key = text("key");
        let id = args.and_then(|a| a["id"].as_u64()).unwrap_or(0);
        let mut pages = pages.borrow_mut();
        match name {
            "browser.retry" => pages.retry(key),
            "browser.findOpen" => pages.find_open(key),
            "browser.find" => {
                let backwards = args.is_some_and(|a| a["backwards"] == json!(true));
                pages.find(key, text("query"), backwards);
            }
            "browser.findClose" => pages.find_close(key),
            "browser.zoom" => {
                let step = match text("step") {
                    "in" => Zoom::In,
                    "out" => Zoom::Out,
                    _ => Zoom::Reset,
                };
                pages.zoom_page(key, step);
            }
            "browser.download.cancel" => pages.cancel_download(id),
            "browser.download.reveal" => pages.reveal_download(id),
            "browser.downloads.clear" => {
                let workspace = pages.workspace_of(key);
                pages.clear_downloads(workspace.as_deref());
            }
            _ => return None,
        }
        cx.notify();
        Some(Ok(()))
    }
}
