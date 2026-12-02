//! `POST {base}agent/show` (`perch show`): an agent puts a picture, an SVG or an HTML page into its own conversation, and
//! `GET {base}visual?id=`: the copy a viewer draws (capability `chat.visuals.v1`). The rules about bytes, caps
//! and copies are `crate::visuals`; this is who may ask and where the file may come from.
//!
//! The source is a regular file in the session's Workspace (symlinks out of it refused, as `perch open` checks) or
//! in the run's notes folder. The visual is placed after the run block that was live when it was shown
//! (`native_ui::visual_anchor`), and the session's viewers get its snapshot again so it shows at once. The copy is
//! served to a person's UI or device token only (an agent token opens no route but `/agent/*`), with the
//! workspace-file headers (`fs::content_response`: CSP sandbox, nosniff, same-origin, no-store). An HTML page is
//! served as `crate::visuals::served_page` builds it, under `crate::visuals::HTML_CSP` (scripts in an opaque-origin
//! sandbox, no network) with no referrer: the header, so nothing in the page can loosen it.
use super::*;
use axum::response::Response;
use axum::Json;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn refuse(status: StatusCode, error: &str) -> Response {
    (status, Json(json!({ "error": error }))).into_response()
}

/// `raw` as a file in `workspace` or in `notes`: the folder it is in, its path there with no link left in it, and
/// whether that folder is the Workspace. It is read with `crate::visuals::read_source`, which follows no link on the
/// way down, so a folder swapped for a link after this check reads nothing.
pub(super) fn source(
    workspace: &Path,
    notes: Option<&Path>,
    raw: &str,
) -> Result<(PathBuf, String, bool), String> {
    let within = |root: &Path| -> Option<(PathBuf, String)> {
        let (relative, line) = super::agent_open::scope_to_workspace(root, raw).ok()?;
        if line.is_some() || relative.is_empty() {
            return None;
        }
        Some((root.canonicalize().ok()?, relative))
    };
    if let Some((root, relative)) = within(workspace) {
        return Ok((root, relative, true));
    }
    if let Some((root, relative)) = notes.and_then(within) {
        return Ok((root, relative, false));
    }
    Err(format!(
        "{} is outside this Workspace and the run's notes folder; save the picture in one of them",
        raw.trim()
    ))
}

/// Body: `{ session, path, title? }`. Answers `{ id, title, kind }`.
pub(super) async fn show(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let identity = match super::agent::authorize(&state, &peer, &headers, &body) {
        Ok(identity) => identity,
        Err((status, error)) => return refuse(status, error),
    };
    let Some(raw) = body["path"].as_str().map(str::to_string) else {
        return refuse(StatusCode::BAD_REQUEST, "name a picture or page to show");
    };
    let title = body["title"].as_str().map(str::to_string);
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
    // The file is checked while the anchor is awaited: a refused show answers at once.
    let app = state.clone();
    let session = identity.session_id.clone();
    let checked = tokio::task::spawn_blocking(move || {
        let bad = |why: String| (StatusCode::BAD_REQUEST, why);
        let notes = app
            .db
            .run_of(&session)
            .ok()
            .flatten()
            .and_then(|run| crate::native_ui::notes_dir(&run).ok());
        let (root, relative, in_workspace) =
            source(Path::new(&workspace.path), notes.as_deref(), &raw).map_err(bad)?;
        let bytes = crate::visuals::read_source(&root, &relative).map_err(bad)?;
        let sniffed = crate::visuals::sniff(&bytes).map_err(bad)?;
        let name = Path::new(&relative)
            .file_name()
            .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
        let title = crate::visuals::title(title.as_deref(), &name).map_err(bad)?;
        Ok((bytes, sniffed, title, in_workspace.then_some(relative)))
    });
    let checked = async {
        checked.await.unwrap_or_else(|_| {
            Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                "Perch could not show the picture".to_string(),
            ))
        })
    };
    let anchor = async {
        Ok(
            super::native_ui::visual_anchor(&state, &identity.session_id, &identity.provider_id)
                .await,
        )
    };
    let ((bytes, sniffed, title, source_path), after) = match tokio::try_join!(checked, anchor) {
        Ok(both) => both,
        Err((status, why)) => return refuse(status, &why),
    };
    let app = state.clone();
    let session = identity.session_id.clone();
    let shown = tokio::task::spawn_blocking(move || {
        let root = app.db.visuals_root().ok_or((
            StatusCode::INTERNAL_SERVER_ERROR,
            "Perch has no data folder to keep a copy in".to_string(),
        ))?;
        let row = crate::db::VisualRow {
            id: Uuid::new_v4().to_string(),
            session_id: session.clone(),
            after,
            kind: sniffed.kind.into(),
            mime: sniffed.mime.into(),
            title,
            width: sniffed.width,
            height: sniffed.height,
            source_path,
            bytes: bytes.len() as u64,
            sha256: crate::visuals::sha256_hex(&bytes),
            created_at: now_millis() as i64,
        };
        let failed = |error: &dyn std::fmt::Display| {
            tracing::error!(%error, "a visual could not be kept");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "Perch could not keep a copy of the picture".to_string(),
            )
        };
        let copy =
            crate::visuals::write_copy(&root, &session, &row.id, &bytes).map_err(|e| failed(&e))?;
        match app.db.add_visual(&row) {
            Ok(Ok(())) => Ok(row),
            refused => {
                let _ = std::fs::remove_file(&copy);
                // The session's folder too, when this was all it held (its session deleted meanwhile).
                let _ = copy.parent().map(std::fs::remove_dir);
                Err(match refused {
                    Ok(Err(why)) => (StatusCode::CONFLICT, why),
                    Err(error) => failed(&error),
                    Ok(Ok(())) => unreachable!(),
                })
            }
        }
    })
    .await;
    match shown {
        Ok(Ok(row)) => {
            super::native_ui::republish(&state, &identity.session_id, &identity.provider_id);
            Json(json!({ "id": row.id, "title": row.title, "kind": row.kind })).into_response()
        }
        Ok(Err((status, why))) => refuse(status, &why),
        Err(_) => refuse(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Perch could not show the picture",
        ),
    }
}

/// `GET {base}visual/<id>`: the same as [`serve`], with the id in the path, so that a page's frame policy can name the
/// page's one address exactly (a policy's address ignores the query, so `visual?id=` would admit every visual).
pub(super) async fn serve_at(
    peer: ConnectInfo<SocketAddr>,
    state: State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Query(mut params): Query<HashMap<String, String>>,
) -> Response {
    params.insert("id".into(), id);
    // Only a page's frame asks here.
    params.insert("page".into(), "1".into());
    serve(peer, state, headers, Query(params)).await
}

/// What a page's frame is answered for anything but a page: a note in the page's place, under a page's policy, never
/// another kind of visual (an SVG's script would run in a frame that allows scripts, with no policy of its own through
/// the relay) nor the bare status.
fn missing_page() -> Response {
    axum::http::Response::builder()
        .status(StatusCode::NOT_FOUND)
        .header("content-type", "text/html; charset=utf-8")
        .header("cache-control", "no-store")
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", crate::visuals::HTML_CSP)
        .body(axum::body::Body::from(crate::visuals::MISSING_PAGE))
        .unwrap_or_else(|_| StatusCode::NOT_FOUND.into_response())
}

/// `GET {base}visual?id=`: the copy, if it is still exactly what was shown. With `page` (a page's frame, as the relay
/// carries it): only an HTML page, else [`missing_page`].
pub(super) async fn serve(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(status) = authorize_request(&state, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    let Some(id) = params.get("id").cloned() else {
        return (StatusCode::BAD_REQUEST, "a visual's id is required").into_response();
    };
    let page = params.contains_key("page");
    let missing = || {
        if page {
            missing_page()
        } else {
            (StatusCode::NOT_FOUND, "no such visual").into_response()
        }
    };
    let app = state.clone();
    let found = tokio::task::spawn_blocking(move || {
        let row = app.db.visual(&id).ok()??;
        let bytes = crate::visuals::read_copy(
            &app.db.visuals_root()?,
            &row.session_id,
            &row.id,
            &row.sha256,
        )?;
        // A page is made here too: it may inflate a library of megabytes.
        let bytes = if row.kind == "html" {
            crate::visuals::served_page(&bytes)
        } else {
            bytes
        };
        Some((row, bytes))
    })
    .await;
    let Ok(Some((row, bytes))) = found else {
        return missing();
    };
    if page && row.kind != "html" {
        return missing();
    }
    if row.kind == "html" {
        let page = bytes;
        // Not `content_response`: a page is shown, never saved (no attachment), under its own single policy.
        return axum::http::Response::builder()
            .header("content-type", "text/html; charset=utf-8")
            .header("content-length", page.len())
            .header("cache-control", "private, no-store")
            .header("x-content-type-options", "nosniff")
            .header("cross-origin-resource-policy", "same-origin")
            .header("referrer-policy", "no-referrer")
            .header("content-security-policy", crate::visuals::HTML_CSP)
            .body(axum::body::Body::from(page))
            .unwrap_or_else(|_| missing());
    }
    super::fs::content_response(Some(&row.mime), &row.title, false, None, bytes.len() as u64)
        .body(axum::body::Body::from(bytes))
        .unwrap_or_else(|_| missing())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_fleet::AgentKey;
    use crate::agent_identity::IdentityStore;

    const PNG: &[u8] =
        b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x10\0\0\0\x08\x06\0\0\0\0\0\0\0IEND\xAE\x42\x60\x82";

    struct Scratch(PathBuf);
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn scratch(name: &str) -> (Scratch, PathBuf) {
        let root = std::env::temp_dir().join(format!("perch-visuals-{name}-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let root = root.canonicalize().unwrap();
        (Scratch(root.clone()), root)
    }

    #[test]
    fn refuses_a_path_outside_the_workspace_and_notes() {
        let (_scratch, root) = scratch("scope");
        let (workspace, notes, other) = (root.join("nest"), root.join("notes"), root.join("other"));
        for dir in [&workspace, &notes, &other] {
            std::fs::create_dir_all(dir.join("out")).unwrap();
        }
        std::fs::write(workspace.join("out/chart.png"), PNG).unwrap();
        std::fs::write(notes.join("plot.svg"), b"<svg/>").unwrap();
        std::fs::write(other.join("secret.png"), PNG).unwrap();
        let name = |path: &Path| path.to_string_lossy().into_owned();

        assert_eq!(
            source(
                &workspace,
                Some(&notes),
                &name(&workspace.join("out/chart.png")),
            )
            .unwrap(),
            (workspace.clone(), "out/chart.png".to_string(), true)
        );
        // Relative to the Workspace, as `perch open` reads one.
        assert_eq!(
            source(&workspace, None, "out/chart.png").unwrap().1,
            "out/chart.png"
        );
        // The run's notes folder: kept with no Workspace path.
        assert_eq!(
            source(&workspace, Some(&notes), &name(&notes.join("plot.svg"))).unwrap(),
            (notes.clone(), "plot.svg".to_string(), false)
        );

        for bad in [
            name(&other.join("secret.png")),
            name(&workspace.join("../other/secret.png")),
            "../other/secret.png".to_string(),
            "/etc/hosts".to_string(),
            name(&notes.join("plot.svg")).replace("notes", "notes/../other"),
            format!("{}:3", name(&workspace.join("out/chart.png"))),
            name(&workspace),
            String::new(),
        ] {
            assert!(
                source(&workspace, Some(&notes), &bad).is_err(),
                "{bad:?} must be refused"
            );
        }
        // Without a run there is no notes folder to show from.
        assert!(source(&workspace, None, &name(&notes.join("plot.svg"))).is_err());
    }

    #[test]
    fn refuses_a_symlink_that_leaves_the_workspace() {
        let (_scratch, root) = scratch("link");
        let (workspace, other) = (root.join("nest"), root.join("other"));
        std::fs::create_dir_all(&workspace).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(other.join("secret.png"), PNG).unwrap();
        std::fs::write(workspace.join("mine.png"), PNG).unwrap();
        std::os::unix::fs::symlink(&other, workspace.join("away")).unwrap();
        std::os::unix::fs::symlink(other.join("secret.png"), workspace.join("chart.png")).unwrap();
        std::os::unix::fs::symlink(workspace.join("mine.png"), workspace.join("alias.png"))
            .unwrap();
        for bad in ["away/secret.png", "chart.png"] {
            assert!(
                source(&workspace, None, bad).is_err(),
                "{bad} must be refused"
            );
        }
        // A link that stays inside resolves to the file it names.
        assert_eq!(source(&workspace, None, "alias.png").unwrap().1, "mine.png");
    }

    /// One raw request: status, head and body bytes.
    async fn raw(address: SocketAddr, request: String) -> (u16, String, Vec<u8>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut stream = tokio::net::TcpStream::connect(address).await.unwrap();
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut response = Vec::new();
        stream.read_to_end(&mut response).await.unwrap();
        let split = response.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let head = String::from_utf8_lossy(&response[..split]).to_ascii_lowercase();
        let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
        (status, head, response[split + 4..].to_vec())
    }

    struct Booted {
        address: SocketAddr,
        db: Arc<HistoryDb>,
        person: String,
        alpha: String,
        beta: String,
        nest: PathBuf,
    }

    async fn booted(root: &Path) -> Booted {
        let local_ui = crate::local_ui::LocalUi::in_process();
        let person = local_ui.token().to_string();
        let (address, db) = super::super::sub_sessions::tests::boot_with(root, local_ui).await;
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (_, workspace) = db
            .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
            .unwrap();
        let mut tokens = vec![];
        for session in ["alpha", "beta"] {
            db.create_session_in_workspace(session, &workspace, &nest.to_string_lossy())
                .unwrap();
            db.set_cli_provider(session, "claude").unwrap();
            let key = AgentKey::new(&workspace.id, session, "claude").unwrap();
            tokens.push(db.issue(&key).unwrap().token);
        }
        let beta = tokens.pop().unwrap();
        let alpha = tokens.pop().unwrap();
        Booted {
            address,
            db,
            person,
            alpha,
            beta,
            nest,
        }
    }

    impl Booted {
        async fn show(&self, token: &str, body: Value) -> (u16, Value) {
            crate::server::agent::tests::request(
                self.address,
                "POST",
                "/agent/show",
                &[("Authorization", &format!("Bearer {token}"))],
                &body.to_string(),
            )
            .await
        }

        async fn get(&self, token: &str, id: &str) -> (u16, String, Vec<u8>) {
            raw(
                self.address,
                format!(
                    // `id`, or `/<id>` for the page's own address.
                    "GET /visual{} HTTP/1.0\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {token}\r\n\r\n",
                    if id.starts_with('/') { id.to_string() } else { format!("?id={id}") },
                    self.address.port()
                ),
            )
            .await
        }
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn serves_with_the_sandbox_headers() {
        let (_scratch, root) = scratch("serve");
        let core = booted(&root).await;
        std::fs::write(core.nest.join("chart.png"), PNG).unwrap();
        let file = core.nest.join("chart.png").to_string_lossy().into_owned();
        let (status, answer) = core
            .show(
                &core.alpha,
                json!({"session": "alpha", "path": file, "title": "Latency by region"}),
            )
            .await;
        assert_eq!(status, 200, "{answer}");
        assert_eq!(
            (answer["title"].as_str(), answer["kind"].as_str()),
            (Some("Latency by region"), Some("picture"))
        );
        let id = answer["id"].as_str().unwrap().to_string();
        // The copy is what was shown, even after the file changes.
        std::fs::write(core.nest.join("chart.png"), b"changed").unwrap();
        let (status, head, body) = core.get(&core.person, &id).await;
        assert_eq!(status, 200, "{head}");
        assert_eq!(body, PNG);
        for header in [
            "content-type: image/png",
            "content-security-policy: sandbox; default-src 'none'",
            "x-content-type-options: nosniff",
            "cross-origin-resource-policy: same-origin",
            "cache-control: private, no-store",
        ] {
            assert!(head.contains(header), "{header} missing from {head}");
        }
        // Asked for as a page (its frame's own address, or `&page` through the relay), a picture is not one: the note,
        // under a page's policy, never the picture in a frame that runs scripts.
        for asked in [format!("/{id}"), format!("{id}&page=1")] {
            let (status, as_page_head, as_page) = core.get(&core.person, &asked).await;
            assert_eq!(
                (status, as_page),
                (404, crate::visuals::MISSING_PAGE.as_bytes().to_vec()),
                "{asked}"
            );
            assert!(
                as_page_head.contains("content-security-policy: sandbox allow-scripts;"),
                "{as_page_head}"
            );
        }
        let rows = core.db.visuals_of("alpha").unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(
            (
                rows[0].width,
                rows[0].height,
                rows[0].source_path.as_deref()
            ),
            (Some(16), Some(8), Some("chart.png"))
        );
        // A copy that no longer matches what was shown is not served.
        let copy = core.db.visuals_root().unwrap().join("alpha").join(&id);
        std::fs::write(&copy, b"tampered").unwrap();
        assert_eq!(core.get(&core.person, &id).await.0, 404);
        assert_eq!(core.get(&core.person, "no-such-id").await.0, 404);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn serves_html_with_the_script_sandbox_and_no_network() {
        let (_scratch, root) = scratch("html");
        let core = booted(&root).await;
        let page = "<!DOCTYPE html><html><head><script src=\"perch:chart.js\"></script></head>\
<body><script>fetch('http://127.0.0.1:9/x')</script></body></html>";
        std::fs::write(core.nest.join("report.html"), page).unwrap();
        let (status, answer) = core
            .show(
                &core.alpha,
                json!({"session": "alpha", "path": "report.html", "title": "Report"}),
            )
            .await;
        assert_eq!(status, 200, "{answer}");
        assert_eq!(answer["kind"].as_str(), Some("html"));
        let id = answer["id"].as_str().unwrap();
        let rows = core.db.visuals_of("alpha").unwrap();
        assert_eq!(
            (
                rows[0].mime.as_str(),
                rows[0].width,
                rows[0].source_path.as_deref()
            ),
            ("text/html; charset=utf-8", None, Some("report.html"))
        );
        let (status, head, body) = core.get(&core.person, id).await;
        assert_eq!(status, 200, "{head}");
        // One policy, the core's, as a header: scripts in an opaque-origin sandbox, nothing reached.
        assert_eq!(
            head.matches("content-security-policy:").count(),
            1,
            "{head}"
        );
        for header in [
            "content-type: text/html; charset=utf-8".to_string(),
            format!(
                "content-security-policy: {}",
                crate::visuals::HTML_CSP.to_ascii_lowercase()
            ),
            "referrer-policy: no-referrer".into(),
            "x-content-type-options: nosniff".into(),
            "cross-origin-resource-policy: same-origin".into(),
            "cache-control: private, no-store".into(),
        ] {
            assert!(head.contains(&header), "{header} missing from {head}");
        }
        assert!(!head.contains("content-disposition"), "{head}");
        let body = String::from_utf8(body).unwrap();
        assert!(body.starts_with(&format!("<!DOCTYPE html>{}", crate::visuals::BOOTSTRAP)));
        assert!(
            !body.contains("perch:chart.js"),
            "Perch's own copy replaces the tag"
        );
        assert!(
            body.ends_with("<body><script>fetch('http://127.0.0.1:9/x')</script></body></html>")
        );
        // The page's own address (a frame policy names it exactly) serves the same, to the same callers.
        let (status, at_head, at_body) = core.get(&core.person, &format!("/{id}")).await;
        assert_eq!(
            (status, at_body),
            (200, body.clone().into_bytes()),
            "{at_head}"
        );
        assert_eq!(at_head.matches("content-security-policy:").count(), 1);
        assert_eq!(
            core.get(&core.alpha, &format!("/{id}")).await.0,
            403,
            "never an agent's token"
        );
        // A page that is gone: its frame shows a note, under a page's policy.
        let (status, gone_head, gone) = core.get(&core.person, "/no-such-id").await;
        assert_eq!(
            (status, gone),
            (404, crate::visuals::MISSING_PAGE.as_bytes().to_vec())
        );
        assert!(
            gone_head.contains("content-security-policy: sandbox allow-scripts;"),
            "{gone_head}"
        );
        // What was shown is what was kept: the agent's bytes, not the served page.
        let copy = core.db.visuals_root().unwrap().join("alpha").join(id);
        assert_eq!(std::fs::read(copy).unwrap(), page.as_bytes());
        // A page that loads from the web is refused, with what to do instead.
        std::fs::write(
            core.nest.join("cdn.html"),
            "<!doctype html><script src=\"https://cdn.example/chart.js\"></script>",
        )
        .unwrap();
        let (status, answer) = core
            .show(&core.alpha, json!({"session": "alpha", "path": "cdn.html"}))
            .await;
        assert_eq!(status, 400, "{answer}");
        assert!(
            answer["error"].as_str().unwrap().contains("perch:chart.js"),
            "{answer}"
        );
        // An agent's token reads no page.
        assert_eq!(core.get(&core.alpha, id).await.0, 403);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn another_sessions_token_cannot_show_or_read() {
        let (_scratch, root) = scratch("tokens");
        let core = booted(&root).await;
        std::fs::write(core.nest.join("chart.png"), PNG).unwrap();
        let file = core.nest.join("chart.png").to_string_lossy().into_owned();
        // Beta's token naming alpha, and no token at all: nothing is shown.
        assert_eq!(
            core.show(&core.beta, json!({"session": "alpha", "path": file}))
                .await
                .0,
            403
        );
        assert_eq!(
            core.show("0123abcd", json!({"session": "alpha", "path": file}))
                .await
                .0,
            401
        );
        assert!(core.db.visuals_of("alpha").unwrap().is_empty());
        let (status, answer) = core
            .show(&core.alpha, json!({"session": "alpha", "path": file}))
            .await;
        assert_eq!(status, 200, "{answer}");
        let id = answer["id"].as_str().unwrap();
        // An agent token reads no visual, its own session's included; the person's UI does.
        for agent in [&core.alpha, &core.beta] {
            assert_eq!(core.get(agent, id).await.0, 403);
        }
        assert_eq!(core.get(&core.person, id).await.0, 200);
        assert_eq!(core.get("", id).await.0, 401);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn refuses_past_the_size_and_session_caps() {
        let (_scratch, root) = scratch("caps");
        let core = booted(&root).await;
        let path = |name: &str| core.nest.join(name).to_string_lossy().into_owned();
        // A file over the picture cap, and text named as a picture.
        let big = std::fs::File::create(core.nest.join("big.png")).unwrap();
        big.set_len(crate::visuals::MAX_PICTURE_BYTES + 1).unwrap();
        std::fs::write(
            core.nest.join("page.png"),
            b"<body><script>alert(1)</script>",
        )
        .unwrap();
        for (name, words) in [
            ("big.png", "10 MiB"),
            ("page.png", "PNG, JPEG"),
            ("missing.png", "cannot be read"),
        ] {
            let (status, answer) = core
                .show(&core.alpha, json!({"session": "alpha", "path": path(name)}))
                .await;
            assert_eq!(status, 400, "{answer}");
            assert!(
                answer["error"].as_str().unwrap().contains(words),
                "{answer}"
            );
        }
        std::fs::write(core.nest.join("chart.png"), PNG).unwrap();
        let long = "x".repeat(crate::visuals::MAX_TITLE_CHARS + 1);
        let (status, answer) = core
            .show(
                &core.alpha,
                json!({"session": "alpha", "path": path("chart.png"), "title": long}),
            )
            .await;
        assert_eq!(status, 400, "{answer}");

        // The session's caps: a hundred visuals, or 200 MiB.
        let row = |id: usize, bytes: u64| crate::db::VisualRow {
            id: format!("v{id}"),
            session_id: "beta".into(),
            after: String::new(),
            kind: "picture".into(),
            mime: "image/png".into(),
            title: "t".into(),
            width: None,
            height: None,
            source_path: None,
            bytes,
            sha256: String::new(),
            created_at: id as i64,
        };
        assert!(core
            .db
            .add_visual(&row(0, crate::visuals::MAX_SESSION_BYTES - 10))
            .unwrap()
            .is_ok());
        let (status, answer) = core
            .show(
                &core.beta,
                json!({"session": "beta", "path": path("chart.png")}),
            )
            .await;
        assert_eq!(status, 409, "{answer}");
        assert!(
            answer["error"].as_str().unwrap().contains("200 MiB"),
            "{answer}"
        );
        for id in 1..crate::visuals::MAX_PER_SESSION as usize {
            assert!(core.db.add_visual(&row(id, 0)).unwrap().is_ok());
        }
        assert!(core
            .db
            .add_visual(&row(1000, 0))
            .unwrap()
            .unwrap_err()
            .contains("100 visuals"));
        // A session deleted while a show was on its way keeps nothing.
        let gone = crate::db::VisualRow {
            session_id: "gone".into(),
            ..row(2000, 0)
        };
        assert!(core
            .db
            .add_visual(&gone)
            .unwrap()
            .unwrap_err()
            .contains("deleted"));
        // A refused show leaves no copy behind.
        let kept = core.db.visuals_root().unwrap().join("beta");
        assert_eq!(std::fs::read_dir(&kept).map_or(0, |dir| dir.count()), 0);
        // Another session's caps are its own.
        assert_eq!(
            core.show(
                &core.alpha,
                json!({"session": "alpha", "path": path("chart.png")})
            )
            .await
            .0,
            200
        );
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn deleting_the_session_deletes_its_visuals() {
        let (_scratch, root) = scratch("delete");
        let core = booted(&root).await;
        std::fs::write(core.nest.join("chart.png"), PNG).unwrap();
        let file = core.nest.join("chart.png").to_string_lossy().into_owned();
        for session in ["alpha", "beta"] {
            let token = if session == "alpha" {
                &core.alpha
            } else {
                &core.beta
            };
            assert_eq!(
                core.show(token, json!({"session": session, "path": file}))
                    .await
                    .0,
                200
            );
        }
        let kept = core.db.visuals_root().unwrap();
        let id = core.db.visuals_of("alpha").unwrap()[0].id.clone();
        assert!(kept.join("alpha").join(&id).is_file());
        core.db.delete_session("alpha").unwrap();
        assert!(core.db.visuals_of("alpha").unwrap().is_empty());
        assert!(core.db.visual(&id).unwrap().is_none());
        assert!(!kept.join("alpha").exists());
        assert_eq!(core.get(&core.person, &id).await.0, 404);
        // Another session's are kept.
        assert_eq!(core.db.visuals_of("beta").unwrap().len(), 1);
        assert!(kept.join("beta").is_dir());
        // Shown with no chat open (after nothing), it is kept where it is first placed, once; a database opened
        // again still knows the session has visuals.
        let beta = core.db.visuals_of("beta").unwrap()[0].clone();
        assert_eq!(beta.after, "");
        core.db.pin_visual(&beta.id, "a2:tool:0").unwrap();
        core.db.pin_visual(&beta.id, "later").unwrap();
        let reopened = crate::db::HistoryDb::open(root.join("history.sqlite")).unwrap();
        assert_eq!(reopened.visuals_of("beta").unwrap()[0].after, "a2:tool:0");
    }
}
