//! `browser.notes.*` (capability `browser.notes.v1`) and `perch browser notes` (`/agent/browser/notes`): the person's
//! notes from Design mode, their pictures, and the notes an agent may read. The rules are `crate::browser_notes`, the
//! table `db/browser_notes.rs`.
//!
//! A window saves a note with what its page script said of the element (checked here by `check_element`, never trusted)
//! and a cropped picture of it; the person's later changes (comment, intent, strokes and the flattened drawing) come
//! with the note's id. Pictures are files in `~/.perch/browser-notes/` (0700, each file 0600), removed with their note.
//! A new note's likely sources come from a bounded `git grep` of its workspace for the element's distinctive text,
//! labelled a guess. An agent reads only notes the person shared or sent (`perch browser notes`); an unshared note
//! never reaches one. Notes reach an agent's prompt only through Context Bridge (`server/context_bridge.rs`).

use super::*;
use crate::agent_identity::AgentIdentity;
use crate::browser_notes::{self as rules, picture_path, plain_id, remove_pictures, Pictures};
use crate::protocol::{BrowserNote, BrowserNoteStroke};
use axum::response::Response;
use axum::Json;
use base64::Engine as _;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How long the likely-source search may take; past it the note has no hints.
const SEARCH_TIMEOUT: Duration = Duration::from_secs(3);
/// Most bytes of search output read.
const SEARCH_OUTPUT_MAX: usize = 256 * 1024;

/// Where note pictures are kept: `browser-notes/` beside the database (`~/.perch/browser-notes/`), as bots and memory
/// are, so a core with its own database keeps its own pictures. The database removes a project's (`delete_project`).
pub(super) fn pictures_dir(app: &AppState) -> PathBuf {
    pictures_dir_of(&app.memory_root)
}

pub(super) fn pictures_dir_of(data_dir: &Path) -> PathBuf {
    data_dir.join("browser-notes")
}

/// ponytail: one lock for every note's files. An edit (read, draw, store) and a delete run one at a time, so a drawing
/// always matches its stored strokes and never outlives its note. Edits are rare and short; a lock per note id would
/// let edits of different notes overlap.
static FILES: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Write `bytes` to `path` as only the person may read it, whole or not at all.
fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
    let dir = path.parent().unwrap_or(Path::new("."));
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(dir)?;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    let partial = path.with_extension("partial");
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(&partial)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    std::fs::rename(&partial, path)
}

/// Where `note`'s pictures are in `dir`, when it has them.
pub(super) fn pictures_in(dir: &Path, note: &BrowserNote) -> Pictures {
    let found = |drawing: bool, has: bool| {
        let path = picture_path(dir, &note.id, drawing);
        (has && plain_id(&note.id) && path.is_file()).then(|| path.display().to_string())
    };
    Pictures {
        picture: found(false, note.has_picture),
        drawing: found(true, note.has_drawing),
    }
}

fn refuse(state: &Arc<ConnState>, request_id: String, message: impl Into<String>) {
    fail(
        &state.out_tx,
        request_id,
        "browser_notes_failed",
        message,
        false,
    );
}

/// The notes of the page (or the whole workspace) to the asking connection.
fn answer(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: &str,
    page_id: Option<String>,
    saved: Option<String>,
) {
    match state.app.db.browser_notes(workspace_id, page_id.as_deref()) {
        Ok(notes) => {
            let _ = state.out_tx.send(ServerMessage::BrowserNotesResult {
                request_id,
                workspace_id: workspace_id.to_string(),
                page_id,
                notes,
                saved,
            });
        }
        Err(error) => refuse(
            state,
            request_id,
            format!("Could not read the notes: {error}"),
        ),
    }
}

/// The page a window's key names, by the id agents know it by.
fn page_of(page_key: &str) -> Result<String, String> {
    if page_key.is_empty() || page_key.len() > 4096 {
        return Err("Name the page the notes are on".into());
    }
    Ok(crate::browser_agent::page_id(page_key))
}

pub(super) fn handle_list(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    page_key: Option<String>,
) {
    let page = match page_key.as_deref().map(page_of).transpose() {
        Ok(page) => page,
        Err(error) => return refuse(state, request_id, error),
    };
    answer(state, request_id, &workspace_id, page, None);
}

/// A save, as the window sent it.
pub(super) struct Save {
    pub page_key: String,
    pub id: Option<String>,
    pub url: String,
    pub title: String,
    pub element: Option<Value>,
    pub comment: String,
    pub intent: String,
    pub strokes: Vec<BrowserNoteStroke>,
    pub picture: Option<String>,
}

pub(super) fn handle_save(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    save: Save,
) {
    let state = state.clone();
    tokio::spawn(async move {
        let dir = pictures_dir(&state.app);
        match save_note(&state.app, &dir, &workspace_id, save).await {
            Ok((page, id)) => answer(&state, request_id, &workspace_id, Some(page), Some(id)),
            Err(error) => refuse(&state, request_id, error),
        }
    });
}

/// Make or change a note; its page id and id.
pub(super) async fn save_note(
    app: &AppState,
    dir: &Path,
    workspace_id: &str,
    save: Save,
) -> Result<(String, String), String> {
    let workspace = app
        .db
        .resolve_workspace(workspace_id)
        .ok()
        .filter(|workspace| workspace.host_id.is_empty() || workspace.host_id == "local")
        .ok_or("Browser notes are kept for this computer's workspaces only")?;
    let page_id = page_of(&save.page_key)?;
    let comment = rules::check_comment(&save.comment).map_err(|r| r.message)?;
    let intent = rules::check_intent(if save.intent.is_empty() {
        "change"
    } else {
        &save.intent
    })
    .map_err(|r| r.message)?;
    rules::check_strokes(&save.strokes).map_err(|r| r.message)?;
    let now = now_millis() as i64;
    if let Some(id) = save.id {
        let _files = FILES
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut note = app
            .db
            .browser_notes_by_id(workspace_id, std::slice::from_ref(&id))
            .map_err(|error| error.to_string())?
            .pop()
            .ok_or("This note was deleted")?;
        note.strokes = save.strokes;
        draw(dir, &mut note).map_err(|error| format!("Could not keep the drawing: {error}"))?;
        // Only the edited fields: a send or share meanwhile keeps its flag.
        let (strokes, has_drawing) = (note.strokes, note.has_drawing);
        let note = app
            .db
            .change_browser_notes(workspace_id, std::slice::from_ref(&id), |note| {
                note.comment = comment.clone();
                note.intent = intent.clone();
                note.strokes = strokes.clone();
                note.has_drawing = has_drawing;
                note.updated_at = now;
            })
            .map_err(|e| e.to_string())?
            .pop();
        let Some(note) = note else {
            // Its project went meanwhile (`delete_project` is not under this lock): no drawing outlives it.
            remove_pictures(dir, &id);
            return Err("This note was deleted".into());
        };
        return Ok((note.page_id, note.id));
    }
    let raw = save.element.ok_or("Pick an element for the note")?;
    let element = rules::check_element(&raw).map_err(|r| r.message)?;
    let origin = crate::browser_agent::origin(&save.url).ok_or("Notes are for web pages only")?;
    // A picture that fails its check (over 4 MiB, not a PNG) leaves the note without one; the pick still counts. A
    // secret field is never pictured, whatever the client sent.
    let picture = save
        .picture
        .as_deref()
        .filter(|_| !element.secret)
        .and_then(|png| rules::check_picture(png).ok());
    let root = Path::new(&workspace.path);
    let mut hints = likely_sources(root, &rules::source_needles(&element)).await;
    // A dev build's own record of where the element is written comes first, when that file is in the workspace.
    if let Some(hint) =
        rules::inspector_hint(&element).filter(|hint| root.join(&hint.path).is_file())
    {
        hints.retain(|other| other.path != hint.path);
        hints.insert(0, hint);
        hints.truncate(rules::HINTS_MAX);
    }
    let note = BrowserNote {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id.to_string(),
        page_id,
        url: crate::browser_agent::redact_url(&save.url),
        title: crate::browser_agent::redact_urls_in(
            &save
                .title
                .chars()
                .filter(|c| !c.is_control())
                .take(300)
                .collect::<String>(),
        ),
        origin,
        element,
        comment,
        intent,
        strokes: save.strokes,
        hints,
        has_picture: picture.is_some(),
        has_drawing: false,
        shared: false,
        sent: false,
        created_at: now,
        updated_at: now,
    };
    let mut note = note;
    let written = (|| {
        if let Some(png) = &picture {
            write_private(&picture_path(dir, &note.id, false), png)?;
        }
        draw(dir, &mut note)
    })();
    if let Err(error) = written {
        remove_pictures(dir, &note.id);
        return Err(format!("Could not keep the note's picture: {error}"));
    }
    match app.db.insert_browser_note(&note) {
        Ok(Ok(())) => Ok((note.page_id, note.id)),
        Ok(Err(full)) => {
            remove_pictures(dir, &note.id);
            Err(full)
        }
        Err(error) => {
            remove_pictures(dir, &note.id);
            Err(format!("Could not keep the note: {error}"))
        }
    }
}

/// The note's strokes drawn on its picture (`<id>-drawing.png`), or no drawing when it has no strokes or picture.
fn draw(dir: &Path, note: &mut BrowserNote) -> std::io::Result<()> {
    let path = picture_path(dir, &note.id, true);
    let picture = (note.has_picture && !note.strokes.is_empty() && plain_id(&note.id))
        .then(|| std::fs::read(picture_path(dir, &note.id, false)).ok())
        .flatten();
    match picture.and_then(|png| rules::flatten(&png, &note.strokes)) {
        Some(drawn) => {
            write_private(&path, &drawn)?;
            note.has_drawing = true;
        }
        None => {
            let _ = std::fs::remove_file(&path);
            note.has_drawing = false;
        }
    }
    Ok(())
}

/// Files of the workspace at `root` that hold `needles`, by a bounded `git grep` (tracked and untracked files that are
/// not ignored; outside a repository, the folder as it is). The needles are page content: passed as fixed strings,
/// never a pattern or a command. Nothing, on any failure or past the time limit.
pub(super) async fn likely_sources(
    root: &Path,
    needles: &[String],
) -> Vec<crate::protocol::BrowserNoteHint> {
    if needles.is_empty() || !root.is_dir() {
        return Vec::new();
    }
    let in_repo = root.join(".git").exists();
    let mut command = tokio::process::Command::new("git");
    command
        .arg("-C")
        .arg(root)
        // Paths verbatim and NUL-ended (`rank_hints`): never quoted, and one may hold ':'.
        .args(["-c", "core.quotePath=false"])
        .args([
            "grep",
            "-n",
            "-z",
            "-I",
            "-F",
            "--no-color",
            "--max-count=20",
        ]);
    command.arg(if in_repo { "--untracked" } else { "--no-index" });
    command.arg("--exclude-standard");
    for needle in needles {
        command.arg("-e").arg(needle);
    }
    command
        .args(["--", "."])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    let Ok(Ok(output)) = tokio::time::timeout(SEARCH_TIMEOUT, command.output()).await else {
        return Vec::new();
    };
    let found = &output.stdout[..output.stdout.len().min(SEARCH_OUTPUT_MAX)];
    rules::rank_hints(&String::from_utf8_lossy(found), needles)
}

pub(super) fn handle_delete(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    note_ids: Vec<String>,
) {
    let _files = FILES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    match state.app.db.delete_browser_notes(&workspace_id, &note_ids) {
        Ok(gone) => {
            let dir = pictures_dir(&state.app);
            for id in &gone {
                remove_pictures(&dir, id);
            }
            answer(state, request_id, &workspace_id, None, None);
        }
        Err(error) => refuse(
            state,
            request_id,
            format!("Could not delete the notes: {error}"),
        ),
    }
}

/// Set `shared` (or `sent`) on the workspace's notes with these ids.
fn mark(
    app: &AppState,
    workspace_id: &str,
    note_ids: &[String],
    change: impl Fn(&mut BrowserNote),
) -> anyhow::Result<()> {
    let now = now_millis() as i64;
    app.db
        .change_browser_notes(workspace_id, note_ids, |note| {
            change(note);
            note.updated_at = now;
        })?;
    Ok(())
}

pub(super) fn handle_share(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    note_ids: Vec<String>,
    shared: bool,
) {
    match mark(&state.app, &workspace_id, &note_ids, |note| {
        note.shared = shared
    }) {
        Ok(()) => answer(state, request_id, &workspace_id, None, None),
        Err(error) => refuse(
            state,
            request_id,
            format!("Could not share the notes: {error}"),
        ),
    }
}

pub(super) fn handle_picture(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    note_id: String,
) {
    let note = state
        .app
        .db
        .browser_notes_by_id(&workspace_id, std::slice::from_ref(&note_id))
        .ok()
        .and_then(|mut notes| notes.pop());
    let Some(note) = note else {
        return refuse(state, request_id, "This note was deleted");
    };
    let found = pictures_in(&pictures_dir(&state.app), &note);
    let read = |path: Option<String>| {
        path.and_then(|path| std::fs::read(path).ok())
            .map(|png| base64::engine::general_purpose::STANDARD.encode(png))
    };
    let _ = state.out_tx.send(ServerMessage::BrowserNotesPictureResult {
        request_id,
        note_id,
        picture: read(found.picture),
        drawing: read(found.drawing),
    });
}

/// The notes a browser Context Bridge source names: all of them, of this workspace and page, in the order named.
pub(super) fn notes_for_bridge(
    app: &AppState,
    workspace_id: &str,
    page_id: &str,
    note_ids: &[String],
) -> anyhow::Result<Vec<BrowserNote>> {
    anyhow::ensure!(
        !note_ids.is_empty() && note_ids.len() <= rules::MAX_PER_PAGE,
        "Choose the notes to send"
    );
    let notes = app.db.browser_notes_by_id(workspace_id, note_ids)?;
    let unique: std::collections::HashSet<&String> = note_ids.iter().collect();
    anyhow::ensure!(
        notes.len() == unique.len() && notes.iter().all(|note| note.page_id == page_id),
        "A note was deleted or belongs to another page. Open the notes again"
    );
    Ok(notes)
}

/// The context text of a browser source.
pub(super) fn bridge_text(app: &AppState, notes: &[BrowserNote]) -> String {
    let dir = pictures_dir(app);
    rules::packet_text(notes, &|note| pictures_in(&dir, note))
}

/// The notes went to an agent: `perch browser notes` lists them from now on. Only as they were sent: a note edited
/// since `before` (while the send awaited the agent's answer) keeps its edit unsent.
pub(super) fn mark_sent(app: &AppState, workspace_id: &str, note_ids: &[String], before: i64) {
    let now = now_millis() as i64;
    let marked = app.db.change_browser_notes(workspace_id, note_ids, |note| {
        if note.updated_at < before {
            note.sent = true;
            note.updated_at = now;
        }
    });
    if let Err(error) = marked {
        tracing::warn!(%error, "sent browser notes could not be marked");
    }
}

/// `POST {base}agent/browser/notes {session, json?}`, after `agent::authorize`: the notes of the caller's workspace the
/// person shared or sent.
pub(super) fn agent_notes(app: &AppState, identity: &AgentIdentity, body: &Value) -> Response {
    let as_json = body["json"] == json!(true);
    match app.db.browser_notes(&identity.workspace_id, None) {
        Ok(notes) => {
            let dir = pictures_dir(app);
            Json(rules::agent_listing(
                &notes,
                &|note| pictures_in(&dir, note),
                as_json,
            ))
            .into_response()
        }
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("could not read the notes: {error}") })),
        )
            .into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_are_private_whole_files_named_only_by_note_ids() {
        let dir = std::env::temp_dir()
            .join(format!("perch-notes-{}", uuid::Uuid::new_v4()))
            .join("browser-notes");
        let id = uuid::Uuid::new_v4().to_string();
        write_private(&picture_path(&dir, &id, false), b"\x89PNG\r\n\x1a\n").unwrap();
        use std::os::unix::fs::PermissionsExt;
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&dir), 0o700);
        assert_eq!(mode(&picture_path(&dir, &id, false)), 0o600);
        let mut note = crate::browser_notes::tests::note(&id, "x");
        note.has_picture = true;
        note.has_drawing = true;
        let found = pictures_in(&dir, &note);
        assert!(found
            .picture
            .is_some_and(|p| p.ends_with(&format!("{id}.png"))));
        assert!(found.drawing.is_none(), "a missing file is not offered");
        note.id = "../evil".into();
        assert!(pictures_in(&dir, &note).picture.is_none());
        remove_pictures(&dir, &id);
        assert!(!picture_path(&dir, &id, false).exists());
    }

    #[tokio::test]
    async fn likely_sources_search_the_workspace_and_never_run_page_text() {
        let root = std::env::temp_dir().join(format!("perch-notes-src-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::write(
            root.join("src/Form.tsx"),
            "x\n<button data-testid=\"save-draft\">Save draft</button>\n",
        )
        .unwrap();
        std::fs::write(root.join("src/Other.tsx"), "Save draft\n").unwrap();
        let marker = root.join("ran");
        let needles = vec![
            "save-draft".to_string(),
            "Save draft".to_string(),
            format!("--open-files-in-pager=touch {}", marker.display()),
        ];
        let hints = likely_sources(&root, &needles).await;
        assert_eq!(
            hints.first().map(|h| (h.path.as_str(), h.line)),
            Some(("src/Form.tsx", 2))
        );
        assert_eq!(hints.len(), 2);
        assert!(
            !marker.exists(),
            "a needle is a fixed string, never an option"
        );
        assert!(likely_sources(&root.join("missing"), &needles)
            .await
            .is_empty());
    }
}
