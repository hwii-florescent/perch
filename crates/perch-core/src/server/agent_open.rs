//! `POST {base}agent/open`: an agent shows a file, or the changes, in the person's window. The path
//! is scoped to the agent's own Workspace (symlinks included); nothing outside it is shown. The
//! window is told by a broadcast (`open.request`, capability `open.v1`) and decides how to show it;
//! no window is raised or focused by this.
use super::*;
use axum::response::Response;
use axum::Json;
use serde_json::{json, Value};
use std::path::{Component, Path, PathBuf};

/// `path` (and the 1-based line a `:N` suffix names) as a path under `root`, relative to it, or why
/// not. `..` and symlinks that lead out of the root are refused; a path that does not exist yet is
/// judged by its nearest existing parent, so a deleted file can still be shown in a diff.
pub(super) fn scope_to_workspace(root: &Path, raw: &str) -> Result<(String, Option<u32>), String> {
    let raw = raw.trim();
    if raw.is_empty() || raw.len() > 1024 || raw.chars().any(char::is_control) {
        return Err("name a file path (up to 1024 characters, on one line)".into());
    }
    let (path, line) = match raw.rsplit_once(':') {
        Some((path, digits))
            if !path.is_empty()
                && digits.bytes().all(|b| b.is_ascii_digit())
                && !digits.is_empty() =>
        {
            let line: u32 = digits
                .parse()
                .map_err(|_| "that line number is too large".to_string())?;
            (path, (line > 0).then_some(line))
        }
        _ => (raw, None),
    };
    let root = root
        .canonicalize()
        .map_err(|_| "this Workspace's folder cannot be read".to_string())?;
    let joined = if Path::new(path).is_absolute() {
        PathBuf::from(path)
    } else {
        root.join(path)
    };
    // Lexical `..` first, so a path cannot climb out and back in to look legitimate.
    let mut normal = PathBuf::new();
    for part in joined.components() {
        match part {
            Component::ParentDir => {
                if !normal.pop() {
                    return Err(outside(path));
                }
            }
            Component::CurDir => {}
            other => normal.push(other),
        }
    }
    // Resolve symlinks on the part that exists.
    let mut existing = normal.clone();
    let mut missing = Vec::new();
    while !existing.exists() {
        let Some(name) = existing.file_name().map(|n| n.to_owned()) else {
            return Err(outside(path));
        };
        missing.push(name);
        existing.pop();
    }
    let mut real = existing
        .canonicalize()
        .map_err(|_| format!("{path} cannot be read"))?;
    real.extend(missing.iter().rev());
    let relative = real.strip_prefix(&root).map_err(|_| outside(path))?;
    Ok((relative.to_string_lossy().into_owned(), line))
}

fn outside(path: &str) -> String {
    format!("{path} is outside this Workspace; only its own files can be shown")
}

fn refuse(status: StatusCode, error: &str) -> Response {
    (status, Json(json!({ "error": error }))).into_response()
}

/// The broadcast for a request that passed [`scope_to_workspace`].
pub(super) fn show(
    app: &AppState,
    workspace_id: &str,
    session_id: &str,
    path: Option<String>,
    line: Option<u32>,
    diff: bool,
) -> usize {
    app.hub
        .hub_events_tx
        .send(std::sync::Arc::new(ServerMessage::OpenRequest {
            workspace_id: workspace_id.to_string(),
            session_id: session_id.to_string(),
            path,
            line,
            diff: diff.then_some(true),
        }))
        .unwrap_or(0)
}

/// Body: `{ session, path?, diff? }`. A file needs `path`; `diff` shows the changes, narrowed to
/// `path` when one is named.
pub(super) async fn open(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let identity = match super::agent::authorize(&state, &peer, &headers, &body) {
        Ok(identity) => identity,
        Err((status, error)) => return refuse(status, error),
    };
    let diff = body["diff"].as_bool().unwrap_or(false);
    let raw = body["path"].as_str();
    if raw.is_none() && !diff {
        return refuse(StatusCode::BAD_REQUEST, "name a file, or ask for --diff");
    }
    let workspace = match state.db.get_workspace(&identity.workspace_id) {
        Ok(Some(workspace)) => workspace,
        Ok(None) => {
            return refuse(
                StatusCode::NOT_FOUND,
                "this session has no Workspace to show files of",
            )
        }
        Err(_) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Perch could not read the Workspace",
            )
        }
    };
    if workspace.host_id != "local" && !workspace.host_id.is_empty() {
        return refuse(
            StatusCode::BAD_REQUEST,
            "this Workspace is on another computer; its files are not shown from here",
        );
    }
    let mut scoped = None;
    if let Some(raw) = raw {
        match scope_to_workspace(Path::new(&workspace.path), raw) {
            Ok(found) => scoped = Some(found),
            Err(why) => return refuse(StatusCode::BAD_REQUEST, &why),
        }
    }
    let (path, line) = scoped.map_or((None, None), |(path, line)| (Some(path), line));
    if !diff {
        let missing = path
            .as_deref()
            .is_some_and(|path| !Path::new(&workspace.path).join(path).is_file());
        if missing {
            return refuse(
                StatusCode::BAD_REQUEST,
                "that is not a file in this Workspace",
            );
        }
    }
    let windows = show(
        &state,
        &identity.workspace_id,
        &identity.session_id,
        path.clone(),
        line,
        diff,
    );
    Json(json!({ "path": path, "line": line, "diff": diff, "windows": windows })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_scoped_to_the_workspace_and_a_line_is_split_off() {
        let dir = std::env::temp_dir().join(format!("perch-open-{}", std::process::id()));
        let outside_dir =
            std::env::temp_dir().join(format!("perch-open-out-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&outside_dir);
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::create_dir_all(&outside_dir).unwrap();
        std::fs::write(dir.join("src/main.rs"), "fn main() {}").unwrap();
        std::fs::write(outside_dir.join("secret"), "x").unwrap();
        std::os::unix::fs::symlink(&outside_dir, dir.join("link")).unwrap();

        let ok = |raw: &str| scope_to_workspace(&dir, raw).unwrap();
        assert_eq!(ok("src/main.rs"), ("src/main.rs".into(), None));
        assert_eq!(ok("src/main.rs:42"), ("src/main.rs".into(), Some(42)));
        assert_eq!(ok("src/./x/../main.rs:7"), ("src/main.rs".into(), Some(7)));
        let absolute = dir.canonicalize().unwrap().join("src/main.rs");
        assert_eq!(ok(absolute.to_str().unwrap()).0, "src/main.rs");
        // A file that is gone can still be named, for a diff.
        assert_eq!(ok("src/deleted.rs").0, "src/deleted.rs");

        for bad in [
            "../x",
            "src/../../x",
            outside_dir.join("secret").to_str().unwrap(),
            "link/secret",
            "link/new-file",
            "/etc/hosts",
            "",
            "a\nb",
        ] {
            assert!(
                scope_to_workspace(&dir, bad).is_err(),
                "{bad:?} must be refused"
            );
        }
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&outside_dir);
    }
}
