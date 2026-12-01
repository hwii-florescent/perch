//! `GET {base}diagram?lang=mermaid|math&theme=light|dark&source=<text>`: a Mermaid diagram or a display formula from
//! an agent's message, drawn by the core as a path-only SVG (`crate::diagrams`; capability `chat.diagrams.v1`), so
//! every client draws the same picture and none runs a script or needs a font for it.
//!
//! Only a person's UI or device token may ask (`authorize_request`: an agent token opens no route but `/agent/*`). The
//! picture is served with the workspace-file headers (`fs::content_response`: CSP sandbox, nosniff, same-origin,
//! no-store). A source that cannot be drawn answers 422 with `{ error }`, and the client shows the source as code.
use super::*;
use axum::response::Response;
use axum::Json;
use serde_json::json;

pub(super) async fn serve(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Err(status) = authorize_request(&state, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    let refuse =
        |status: StatusCode, error: &str| (status, Json(json!({ "error": error }))).into_response();
    let lang = params
        .get("lang")
        .and_then(|l| crate::diagrams::Lang::parse(l));
    let theme = params
        .get("theme")
        .and_then(|t| crate::diagrams::Theme::parse(t));
    let (Some(lang), Some(theme), Some(source)) = (lang, theme, params.get("source").cloned())
    else {
        return refuse(
            StatusCode::BAD_REQUEST,
            "name a lang (mermaid or math), a theme (light or dark) and a source",
        );
    };
    // An answer given before (a picture or a refusal) is served at once. Otherwise the request waits its turn here,
    // holding no blocking thread while it waits, so a chat full of diagrams queues no threads and a request dropped
    // before its turn (its connection gone) never converts. The turn (a 'static permit of the static semaphore, as
    // `acquire_owned` gives of an `Arc`) goes with the conversion into its blocking thread and ends with it, not with the
    // request, so the next waiter starts only when the converter is free.
    static TURN: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
    let drawn = match crate::diagrams::cached(lang, theme, &source) {
        Some(answer) => Ok(answer),
        None => {
            let turn = TURN.acquire().await;
            tokio::task::spawn_blocking(move || {
                let _turn = turn;
                crate::diagrams::render(lang, theme, &source)
            })
            .await
        }
    };
    match drawn {
        Ok(Ok(svg)) => super::fs::content_response(
            Some("image/svg+xml"),
            "diagram.svg",
            false,
            None,
            svg.len() as u64,
        )
        .body(axum::body::Body::from(svg.as_bytes().to_vec()))
        .unwrap_or_else(|_| {
            refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Perch could not draw this block",
            )
        }),
        Ok(Err(why)) => refuse(StatusCode::UNPROCESSABLE_ENTITY, &why),
        Err(_) => refuse(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Perch could not draw this block",
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_fleet::AgentKey;
    use crate::agent_identity::IdentityStore;

    /// One raw GET: status, head and body.
    async fn get(address: SocketAddr, target: &str, token: &str) -> (u16, String, String) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut stream = tokio::net::TcpStream::connect(address).await.unwrap();
        let request = format!(
            "GET {target} HTTP/1.0\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {token}\r\n\r\n",
            address.port()
        );
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut response = Vec::new();
        stream.read_to_end(&mut response).await.unwrap();
        let response = String::from_utf8_lossy(&response).into_owned();
        let (head, body) = response.split_once("\r\n\r\n").unwrap();
        let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
        (status, head.to_ascii_lowercase(), body.to_string())
    }

    fn query(lang: &str, theme: &str, source: &str) -> String {
        let encoded: String = source
            .bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect();
        format!("/diagram?lang={lang}&theme={theme}&source={encoded}")
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn draws_for_the_person_only_with_the_sandbox_headers() {
        let root = std::env::temp_dir().join(format!("perch-diagrams-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let local_ui = crate::local_ui::LocalUi::in_process();
        let person = local_ui.token().to_string();
        let (address, db) = super::super::sub_sessions::tests::boot_with(&root, local_ui).await;
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (_, workspace) = db
            .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
            .unwrap();
        db.create_session_in_workspace("alpha", &workspace, &nest.to_string_lossy())
            .unwrap();
        db.set_cli_provider("alpha", "claude").unwrap();
        let agent = db
            .issue(&AgentKey::new(&workspace.id, "alpha", "claude").unwrap())
            .unwrap()
            .token;

        let flowchart = query("mermaid", "dark", "flowchart LR\n  A[Start] --> B{Ready?}");
        let (status, head, body) = get(address, &flowchart, &person).await;
        assert_eq!(status, 200, "{head}\n{body}");
        assert!(body.starts_with("<svg"), "{body}");
        assert_eq!(crate::diagrams::offence(&body), None);
        for header in [
            "content-type: image/svg+xml",
            "content-security-policy: sandbox; default-src 'none'",
            "x-content-type-options: nosniff",
            "cross-origin-resource-policy: same-origin",
            "cache-control: private, no-store",
        ] {
            assert!(head.contains(header), "{header} missing from {head}");
        }
        let (status, _, body) =
            get(address, &query("math", "light", r"\frac{a}{b}"), &person).await;
        assert_eq!((status, body.starts_with("<svg")), (200, true), "{body}");

        // An agent's token draws nothing, nor does no token.
        assert_eq!(get(address, &flowchart, &agent).await.0, 403);
        assert_eq!(get(address, &flowchart, "").await.0, 401);
        // What cannot be drawn says why, for the client to show the source instead.
        let (status, _, body) = get(
            address,
            &query("mermaid", "light", "not a diagram at all"),
            &person,
        )
        .await;
        assert_eq!(status, 422, "{body}");
        assert!(serde_json::from_str::<serde_json::Value>(&body).unwrap()["error"].is_string());
        let (status, _, body) = get(
            address,
            &query("math", "light", r"\href{javascript:alert(1)}{x}"),
            &person,
        )
        .await;
        assert_eq!(status, 422, "{body}");
        for bad in [
            query("html", "light", "x"),
            query("mermaid", "sepia", "flowchart LR\n A"),
            "/diagram?lang=math&theme=light".to_string(),
        ] {
            assert_eq!(get(address, &bad, &person).await.0, 400, "{bad}");
        }
        let _ = std::fs::remove_dir_all(&root);
    }
}
