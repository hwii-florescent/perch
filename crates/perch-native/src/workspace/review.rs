//! The review in the window: the drawer's Git tab and review tabs, each a keyed `review` screen (`stock:review`, the
//! web's source) on the window's Git store.
//!
//! A review tab's id is the web's file tab key of kind `review` (`fileTabKey`): `<workspace id>\n\0review`. Its
//! screen is `review#<tab id>`; the drawer's is `review#drawer`, on the workspace shown, else the one `workspace.git`
//! named (as the web's `WorkspaceTools`). The review asks for its status and diff itself once its host offers Git.

use super::*;

/// The tail of a review tab's id, after its workspace.
const REVIEW: &str = "\0review";

/// A review tab's workspace.
pub fn review_tab(id: &str) -> Option<&str> {
    id.split_once('\n')
        .filter(|(_, rest)| *rest == REVIEW)
        .map(|(workspace, _)| workspace)
}

/// The id of workspace `workspace_id`'s review tab.
pub fn review_tab_id(workspace_id: &str) -> String {
    format!("{workspace_id}\n{REVIEW}")
}

/// What an agent's `open.request` asks the window to show.
#[derive(Debug, PartialEq, Eq)]
pub enum OpenTarget<'a> {
    /// A file of the workspace, by its path from the workspace's folder.
    File { workspace: &'a str, path: &'a str },
    /// The workspace's changes, and the changed file to show when the request names one.
    Changes {
        workspace: &'a str,
        path: Option<&'a str>,
    },
}

/// What a review tab's screen is told: its workspace and, for the tab an `open.request` named a file of,
/// that file (`seq` tells a new request from the last).
fn review_props(workspace_id: &str, focus: Option<&(String, u64)>) -> Value {
    match focus {
        Some((path, seq)) => {
            json!({ "workspaceId": workspace_id, "focus": { "path": path, "seq": seq } })
        }
        None => json!({ "workspaceId": workspace_id }),
    }
}

/// The target of an `open.request`, `None` for any other message. The line a request names is
/// not used yet: the editor has no way to be told one when a file opens.
pub fn open_target(message: &perch_core::protocol::ServerMessage) -> Option<OpenTarget<'_>> {
    use perch_core::protocol::ServerMessage::OpenRequest;
    let OpenRequest {
        workspace_id,
        path,
        diff,
        ..
    } = message
    else {
        return None;
    };
    match (path.as_deref(), diff.unwrap_or(false)) {
        (path, true) => Some(OpenTarget::Changes {
            workspace: workspace_id,
            path,
        }),
        (Some(path), false) => Some(OpenTarget::File {
            workspace: workspace_id,
            path,
        }),
        (None, false) => None,
    }
}

impl Workspace {
    /// An agent's `perch open`: a file opens as the workspace's preview tab and the changes as its review
    /// tab. The window's own tabs change; the app is not raised and no keyboard focus moves.
    pub fn on_open_request(
        &mut self,
        message: &perch_core::protocol::ServerMessage,
        cx: &mut Context<Self>,
    ) {
        match open_target(message) {
            Some(OpenTarget::File { workspace, path }) => self.open_file(workspace, path, true, cx),
            Some(OpenTarget::Changes { workspace, path }) => {
                // The file waits in the review's props until its diff holds it.
                match path {
                    Some(path) => {
                        self.review_seq += 1;
                        self.review_focus
                            .insert(workspace.to_string(), (path.to_string(), self.review_seq));
                    }
                    None => {
                        self.review_focus.remove(workspace);
                    }
                }
                self.open_review(workspace, cx)
            }
            None => {}
        }
    }

    /// Opens workspace `workspace_id`'s review as a tab (a regular one: the web's review tab is never a preview), or
    /// shows the one already open.
    pub fn open_review(&mut self, workspace_id: &str, cx: &mut Context<Self>) {
        let id = review_tab_id(workspace_id);
        self.tabs.open(&id);
        self.tabs.pin(&id);
        self.after_change(cx);
    }

    /// The workspace the drawer's Git tab reviews: the one shown, else the one `workspace.git` named.
    pub(super) fn drawer_review_workspace(&self, cx: &App) -> Option<String> {
        self.drawer_scope(cx)
            .or_else(|| self.explorer_workspace.clone())
    }

    /// The review screens the window places: the drawer's while it shows Git, one in each review tab on screen.
    pub(super) fn review_wanted(
        &self,
        want: &mut impl FnMut(&'static str, String, Value),
        cx: &App,
    ) {
        if self.chrome.tools() == Some(shell::Tools::Git) {
            if let Some(workspace_id) = self.drawer_review_workspace(cx) {
                want(
                    "review",
                    "review#drawer".into(),
                    // Only the drawer offers Open as tab: a review tab is one already.
                    json!({ "workspaceId": workspace_id, "canOpenAsTab": true }),
                );
            }
        }
        for id in self.tabs.shown() {
            if let Some(workspace_id) = review_tab(&id) {
                want(
                    "review",
                    format!("review#{id}"),
                    review_props(workspace_id, self.review_focus.get(workspace_id)),
                );
            }
        }
    }

    /// The drawer's Git body: the review of the workspace shown, once its screen is placed.
    pub(super) fn drawer_review(&self) -> Option<AnyElement> {
        let view = self.screens.inflow("review#drawer")?;
        Some(
            div()
                .flex_1()
                .min_h_0()
                .flex()
                .flex_col()
                .child(view)
                .into_any_element(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_review_tab_is_told_from_file_and_browser_tabs() {
        let id = review_tab_id("w1");
        assert_eq!(review_tab(&id), Some("w1"));
        assert_eq!(file_tab(&id), None, "a review tab is no file");
        assert_eq!(review_tab("w1\nsrc/main.rs"), None);
        assert_eq!(review_tab("w1\n\0browser\nhttps://example.com"), None);
        assert_eq!(review_tab("session-1"), None);
    }

    #[test]
    fn an_open_request_names_a_file_or_the_changes_and_nothing_else() {
        use perch_core::protocol::ServerMessage;
        let request = |path: Option<&str>, diff: Option<bool>| ServerMessage::OpenRequest {
            workspace_id: "w1".into(),
            session_id: "s1".into(),
            path: path.map(str::to_string),
            line: Some(3),
            diff,
        };
        assert_eq!(
            open_target(&request(Some("src/a.rs"), None)),
            Some(OpenTarget::File {
                workspace: "w1",
                path: "src/a.rs"
            })
        );
        assert_eq!(
            open_target(&request(Some("src/a.rs"), Some(true))),
            Some(OpenTarget::Changes {
                workspace: "w1",
                path: Some("src/a.rs")
            }),
            "the file a diff request names is carried, not dropped"
        );
        assert_eq!(
            open_target(&request(None, Some(true))),
            Some(OpenTarget::Changes {
                workspace: "w1",
                path: None
            })
        );
        assert_ne!(
            open_target(&request(Some("src/a.rs"), Some(true))),
            open_target(&request(None, Some(true))),
            "a targeted and an untargeted request differ"
        );
        // The review tab's screen is told the file, and nothing extra when none was named.
        let focus = ("src/a.rs".to_string(), 2);
        assert_eq!(
            review_props("w1", Some(&focus)),
            json!({ "workspaceId": "w1", "focus": { "path": "src/a.rs", "seq": 2 } })
        );
        assert_eq!(review_props("w1", None), json!({ "workspaceId": "w1" }));
        assert_eq!(open_target(&request(None, None)), None);
        assert_eq!(open_target(&ServerMessage::ModsChanged {}), None);
    }
}
