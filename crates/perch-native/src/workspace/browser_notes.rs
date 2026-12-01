//! Design mode in the window (docs/CONTEXT-BRIDGE.md, "Browser notes"): the toolbar's Design toggle, the notes tray
//! beside a page (`stock:browser-notes`, `browser-notes#<page key>`), the picker's input from the key monitor
//! (`browser/keys.rs`, `browser/design.rs`), and the notes the core keeps (`browser.notes.*`, capability
//! `browser.notes.v1`). A pick is saved as a note at once (the element and its picture); the tray then opens it for the
//! person's comment. The tray's Send opens Ask agent on the chosen notes (`ContextSource::Browser`): nothing reaches an
//! agent but by that dialog's Send or the tray's Share. Only this computer's workspaces: Context Bridge is local only.
//!
//! A note's pictures come from the core (`browser.notes.picture`) and are written to a private folder of this
//! process for the screens' `<img>`, one file per fetch so a redrawn picture is never an old one from GPUI's cache.

use super::*;
use crate::browser::design::{Picked, Pointer};
use perch_core::context_bridge::ContextSource;

const CAPABILITY: &str = "browser.notes.v1";

/// What the key monitor hands the picker.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum DesignInput {
    Pointer(Pointer),
    /// `escape`, `tab`, `shift-tab` or `enter`.
    Key(&'static str),
}

/// The window's notes, as the core last answered.
#[derive(Default)]
pub(super) struct Notes {
    /// Each workspace's notes.
    notes: HashMap<String, Vec<Value>>,
    /// A page key's page id (the core names it in its answer to a list).
    pages: HashMap<String, String>,
    /// Per page: the note a pick just made (the tray opens it), and why the last request failed.
    picked: HashMap<String, String>,
    errors: HashMap<String, String>,
    /// A note's pictures as files: `{picture, drawing}` (null where it has none); `Null` while they load.
    pictures: HashMap<String, Value>,
    /// Counts picture files.
    files: u64,
}

static PICTURES_DIR: std::sync::OnceLock<Option<std::path::PathBuf>> = std::sync::OnceLock::new();

/// This run's private folder for copies of note pictures: made new (0700) with an unguessable name, so no other account
/// can have made it first in a shared temporary folder; `None` when it cannot be made. Removed when the app quits.
fn pictures_dir() -> Option<&'static std::path::Path> {
    PICTURES_DIR
        .get_or_init(|| {
            use std::hash::{BuildHasher, Hasher};
            let mut name = std::collections::hash_map::RandomState::new().build_hasher();
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?;
            name.write_u128(now.as_nanos());
            let dir =
                std::env::temp_dir().join(format!("perch-browser-notes-{:016x}", name.finish()));
            let mut folder = std::fs::DirBuilder::new();
            #[cfg(unix)]
            std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
            // Not recursive: a folder that is already there is refused, not reused.
            folder.create(&dir).ok()?;
            Some(dir)
        })
        .as_deref()
}

/// Writes one picture privately (folder 0700, file 0600); its path.
fn write_picture(name: &str, base64_png: &str) -> Option<String> {
    use base64::Engine as _;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_png)
        .ok()?;
    let path = pictures_dir()?.join(name);
    let mut open = std::fs::OpenOptions::new();
    open.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    std::io::Write::write_all(&mut open.open(&path).ok()?, &bytes).ok()?;
    Some(path.to_string_lossy().into_owned())
}

/// Removes the copies of note `id`'s pictures.
fn forget_pictures(id: &str) {
    let prefix = format!("{id}-");
    let Some(dir) = pictures_dir() else {
        return;
    };
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.file_name().to_string_lossy().starts_with(&prefix) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

impl Workspace {
    /// The workspace of page `key` when Design mode is offered there: this computer's core keeps notes and the
    /// workspace is a known local one.
    pub(super) fn notes_workspace(&self, key: &str, cx: &App) -> Option<String> {
        let workspace = self.browsing.pages.as_ref()?.borrow().workspace_of(key)?;
        let model = self.sidebar.read(cx).model();
        let store = &model.store;
        (store.local_capabilities.iter().any(|c| c == CAPABILITY)
            && store
                .workspaces
                .iter()
                .any(|w| w.id == workspace && w.host_id == LOCAL))
        .then_some(workspace)
    }

    /// The toolbar's `design` prop: `{on}` where Design mode is offered.
    pub(super) fn design_prop(&self, key: &str, designing: bool, cx: &App) -> Value {
        match self.notes_workspace(key, cx) {
            Some(_) => json!({ "on": designing }),
            None => Value::Null,
        }
    }

    /// The tray's props (`BrowserNotesProps` without its actions).
    pub(super) fn notes_props(&self, key: &str, picking: bool, cx: &App) -> Value {
        let workspace = self.notes_workspace(key, cx).unwrap_or_default();
        let page = self.notes.pages.get(key);
        let notes: Vec<&Value> = match page {
            Some(page) => self
                .notes
                .notes
                .get(&workspace)
                .into_iter()
                .flatten()
                .filter(|note| note["pageId"].as_str() == Some(page.as_str()))
                .collect(),
            None => Vec::new(),
        };
        let pictures: serde_json::Map<String, Value> = notes
            .iter()
            .filter_map(|note| {
                let id = note["id"].as_str()?;
                let found = self.notes.pictures.get(id).filter(|p| p.is_object())?;
                Some((id.to_string(), found.clone()))
            })
            .collect();
        json!({
            "key": key,
            "notes": notes,
            "picking": picking,
            "picked": self.notes.picked.get(key),
            "pictures": pictures,
            "error": self.notes.errors.get(key).cloned().unwrap_or_default(),
        })
    }

    /// The key monitor's input for the picker on page `key`.
    pub fn design_input(&mut self, key: &str, input: DesignInput, cx: &mut Context<Self>) {
        let Some(pages) = self.browsing.pages.clone() else {
            return;
        };
        match input {
            DesignInput::Pointer(pointer) => pages.borrow_mut().design_pointer(key, pointer),
            DesignInput::Key(name) => {
                pages.borrow_mut().design_key(key, name);
            }
        }
        cx.notify();
    }

    /// A picker request's answer: a finished pick is saved as a note.
    pub(super) fn design_answered(
        &mut self,
        key: &str,
        request: &str,
        result: Result<Value, String>,
        cx: &mut Context<Self>,
    ) {
        let Some(pages) = self.browsing.pages.clone() else {
            return;
        };
        let picked = pages.borrow_mut().design_answer(key, request, result);
        if let Some(picked) = picked {
            self.save_pick(key, picked, cx);
        }
        cx.notify();
    }

    fn save_pick(&mut self, key: &str, picked: Picked, cx: &mut Context<Self>) {
        let (Some(workspace), Some(pages)) =
            (self.notes_workspace(key, cx), self.browsing.pages.clone())
        else {
            return;
        };
        // The address and title the details came with (the page's own after a redirect), else the tab's.
        let meta = pages.borrow().meta(key);
        let url = picked.element["url"]
            .as_str()
            .map_or(meta.url, str::to_string);
        let title = picked.element["title"]
            .as_str()
            .map_or(meta.title, str::to_string);
        let mut frame = json!({
            "type": "browser.notes.save", "workspaceId": workspace, "pageKey": key, "url": url,
            "title": title, "element": picked.element,
        });
        if let Some(picture) = picked.picture {
            frame["picture"] = json!(picture);
        }
        self.notes_ask(key, frame, true, cx);
    }

    /// Puts a `browser.notes.*` frame to the core; its answer replaces the notes it names. `pick`: the note it saved is
    /// the one the tray opens.
    fn notes_ask(&mut self, key: &str, frame: Value, pick: bool, cx: &mut Context<Self>) {
        // An edit: the core draws the strokes again, so once it answers the copies of the note's pictures are stale.
        let redrawn = (frame["type"] == "browser.notes.save")
            .then(|| frame["id"].as_str().map(str::to_string))
            .flatten();
        let answer = self.ask(frame, cx);
        let key = key.to_string();
        cx.spawn(async move |this, cx| {
            let outcome = answer
                .await
                .unwrap_or_else(|_| Err("Perch did not answer. Try again.".into()));
            let _ = this.update(cx, |ws, cx| {
                match outcome {
                    Ok(reply) => {
                        ws.apply_notes(&key, &reply);
                        if let Some(id) = &redrawn {
                            forget_pictures(id);
                            let shown = ws.notes.pictures.remove(id).is_some();
                            if let Some(workspace) = reply["workspaceId"].as_str().filter(|_| shown)
                            {
                                ws.fetch_pictures(workspace, id, cx);
                            }
                        }
                        if let Some(saved) = reply["saved"].as_str().filter(|_| pick) {
                            ws.notes.picked.insert(key.clone(), saved.to_string());
                        }
                        ws.notes.errors.remove(&key);
                    }
                    Err(error) => {
                        ws.notes.errors.insert(key.clone(), error);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// A `browser.notes.result`: a page's answer replaces that page's notes, a workspace's all of them.
    fn apply_notes(&mut self, key: &str, reply: &Value) {
        let Some(workspace) = reply["workspaceId"].as_str() else {
            return;
        };
        let notes = reply["notes"].as_array().cloned().unwrap_or_default();
        let list = self.notes.notes.entry(workspace.to_string()).or_default();
        match reply["pageId"].as_str() {
            Some(page) => {
                self.notes.pages.insert(key.to_string(), page.to_string());
                list.retain(|note| note["pageId"].as_str() != Some(page));
                list.extend(notes);
            }
            None => *list = notes,
        }
        // Notes gone (deleted here or by another client) take their picture copies with them.
        let gone: Vec<String> = {
            let known: std::collections::HashSet<&str> = self
                .notes
                .notes
                .values()
                .flatten()
                .filter_map(|note| note["id"].as_str())
                .collect();
            self.notes
                .pictures
                .keys()
                .filter(|id| !known.contains(id.as_str()))
                .cloned()
                .collect()
        };
        for id in gone {
            self.notes.pictures.remove(&id);
            forget_pictures(&id);
        }
    }

    /// Fetches note `id`'s pictures from the core once (Ask agent and the tray show them).
    fn fetch_pictures(&mut self, workspace: &str, id: &str, cx: &mut Context<Self>) {
        if self.notes.pictures.contains_key(id) {
            return;
        }
        self.notes.files += 1;
        // Loading: the latest request's number, so an earlier request's late answer is not taken for this one.
        self.notes
            .pictures
            .insert(id.to_string(), json!(self.notes.files));
        let (answer, id, n) = (
            self.ask(
                json!({ "type": "browser.notes.picture", "workspaceId": workspace, "noteId": id }),
                cx,
            ),
            id.to_string(),
            self.notes.files,
        );
        cx.spawn(async move |this, cx| {
            let reply = answer.await.ok().and_then(Result::ok);
            let _ = this.update(cx, |ws, cx| {
                if ws.notes.pictures.get(&id) != Some(&json!(n)) {
                    return;
                }
                let Some(reply) = reply else {
                    // Asked again with the next preview (a refresh, a reconnect) or the next time the note opens.
                    ws.notes.pictures.remove(&id);
                    return;
                };
                forget_pictures(&id);
                let file = |part: &str| {
                    reply[part]
                        .as_str()
                        .and_then(|png| write_picture(&format!("{id}-{n}-{part}.png"), png))
                };
                let found = json!({ "picture": file("picture"), "drawing": file("drawing") });
                ws.notes.pictures.insert(id.clone(), found);
                ws.refresh_bridge(cx);
                cx.notify();
            });
        })
        .detach();
    }

    /// The pictures Ask agent shows for a browser source: each note's drawing, else its picture, once fetched.
    pub(super) fn bridge_pictures(&self, source: &ContextSource) -> Option<Vec<String>> {
        let ContextSource::Browser { note_ids, .. } = source else {
            return None;
        };
        Some(
            note_ids
                .iter()
                .map(|id| {
                    // Not here yet (or still being fetched): the dialog's Send waits.
                    let found = self.notes.pictures.get(id).filter(|p| p.is_object())?;
                    Some(
                        found["drawing"]
                            .as_str()
                            .or(found["picture"].as_str())
                            .map(str::to_string),
                    )
                })
                .collect::<Option<Vec<_>>>()?
                .into_iter()
                .flatten()
                .collect(),
        )
    }

    /// A browser source's pictures for Ask agent: `afresh` when it opens (not a copy from before an edit in another
    /// window: the preview's digest is the core's now), else only those not here (a fetch failed or was lost).
    pub(super) fn bridge_fetch_pictures(
        &mut self,
        workspace: &str,
        source: &ContextSource,
        afresh: bool,
        cx: &mut Context<Self>,
    ) {
        if let ContextSource::Browser { note_ids, .. } = source {
            for id in note_ids.clone() {
                if afresh {
                    self.notes.pictures.remove(&id);
                    forget_pictures(&id);
                }
                self.fetch_pictures(workspace, &id, cx);
            }
        }
    }

    /// The app is quitting: this run's copies of note pictures go with it.
    pub fn forget_note_pictures(&self) {
        if let Some(Some(dir)) = PICTURES_DIR.get() {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    /// Design mode's commands (`browser.design` and the tray's `browser.notes.*`), all with the page's `key`. None for
    /// any other command.
    pub(super) fn notes_command(
        &mut self,
        name: &str,
        args: Option<&Value>,
        cx: &mut Context<Self>,
    ) -> Option<Result<(), String>> {
        if name != "browser.design" && !name.starts_with("browser.notes.") {
            return None;
        }
        let pages = self.browsing.pages.clone()?;
        let key = args
            .and_then(|a| a["key"].as_str())
            .unwrap_or("")
            .to_string();
        let ids: Vec<String> = args
            .and_then(|a| a["ids"].as_array())
            .map(|ids| {
                ids.iter()
                    .filter_map(|id| id.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        let Some(workspace) = self.notes_workspace(&key, cx) else {
            return Some(Err(
                "Design mode is for pages of this computer's workspaces.".into(),
            ));
        };
        let result = match name {
            "browser.design" => {
                if pages.borrow_mut().design_toggle(&key) {
                    self.notes.picked.remove(&key);
                    let frame = json!({ "type": "browser.notes.list", "workspaceId": workspace, "pageKey": key });
                    self.notes_ask(&key, frame, false, cx);
                }
                Ok(())
            }
            "browser.notes.pick" => {
                let on = args.and_then(|a| a["on"].as_bool()).unwrap_or(true);
                pages.borrow_mut().design_pick(&key, on);
                Ok(())
            }
            "browser.notes.close" => {
                pages.borrow_mut().design_off(&key);
                Ok(())
            }
            "browser.notes.pictures" => {
                let id = args
                    .and_then(|a| a["id"].as_str())
                    .unwrap_or("")
                    .to_string();
                self.fetch_pictures(&workspace, &id, cx);
                Ok(())
            }
            "browser.notes.save" => {
                let args = args.cloned().unwrap_or_default();
                let id = args["id"].as_str().unwrap_or("").to_string();
                let frame = json!({
                    "type": "browser.notes.save", "workspaceId": workspace, "pageKey": key, "id": id,
                    "comment": args["comment"], "intent": args["intent"], "strokes": args["strokes"],
                });
                self.notes_ask(&key, frame, false, cx);
                Ok(())
            }
            "browser.notes.delete" => {
                for id in &ids {
                    self.notes.pictures.remove(id);
                    forget_pictures(id);
                }
                let frame = json!({ "type": "browser.notes.delete", "workspaceId": workspace, "noteIds": ids });
                self.notes_ask(&key, frame, false, cx);
                Ok(())
            }
            "browser.notes.share" => {
                let shared = args.and_then(|a| a["shared"].as_bool()).unwrap_or(false);
                let frame = json!({
                    "type": "browser.notes.share", "workspaceId": workspace, "noteIds": ids, "shared": shared,
                });
                self.notes_ask(&key, frame, false, cx);
                Ok(())
            }
            "browser.notes.send" => {
                let page = self.notes.pages.get(&key).cloned();
                let known: Vec<String> = self
                    .notes
                    .notes
                    .get(&workspace)
                    .into_iter()
                    .flatten()
                    .filter(|note| page.is_some() && note["pageId"].as_str() == page.as_deref())
                    .filter_map(|note| note["id"].as_str().map(str::to_string))
                    .filter(|id| ids.contains(id))
                    .collect();
                match page.filter(|_| !known.is_empty()) {
                    Some(page_id) => {
                        let source = ContextSource::Browser {
                            page_id,
                            note_ids: known,
                        };
                        self.ask_agent(&workspace, source, cx)
                    }
                    None => Err("Choose notes of this page to send.".into()),
                }
            }
            _ => Err(format!("Unknown browser notes command {name}.")),
        };
        if let Err(error) = &result {
            self.notes.errors.insert(key, error.clone());
        }
        cx.notify();
        Some(result.map(|_| ()))
    }
}
