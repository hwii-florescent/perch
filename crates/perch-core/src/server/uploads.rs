//! Raw HTTP attachment adapter. Authorize before reading bytes; stream to a
//! bounded local file, optionally SCP it to the session's configured SSH host.
//! The caller never supplies a hostname or an arbitrary remote destination.

use super::*;
use axum::body::Body;
use std::io;
use tokio_util::io::StreamReader;

pub(super) async fn attachment_upload(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
    body: Body,
) -> axum::response::Response {
    if let Err(status) = authorize_request(&state, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    if headers
        .get(axum::http::header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .is_some_and(|size| size > crate::uploads::MAX_UPLOAD_BYTES)
    {
        return (StatusCode::PAYLOAD_TOO_LARGE, "file too large (max 1 GiB)").into_response();
    }
    let session_id = params
        .get("sessionId")
        .map(String::as_str)
        .unwrap_or("unknown");
    let name = params
        .get("name")
        .map(String::as_str)
        .unwrap_or("attachment");
    let remote = match remote_host(&state, &params, session_id) {
        Ok(host) => host,
        Err((status, message)) => return (status, message).into_response(),
    };
    let reader = StreamReader::new(
        body.into_data_stream()
            .map(|chunk| chunk.map_err(io::Error::other)),
    );
    let upload = match tokio::time::timeout(
        std::time::Duration::from_secs(3600),
        crate::uploads::receive(session_id, name, reader),
    )
    .await
    {
        Ok(Ok(upload)) => upload,
        Ok(Err(error)) => {
            let status = match error.kind() {
                io::ErrorKind::FileTooLarge => StatusCode::PAYLOAD_TOO_LARGE,
                io::ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
                io::ErrorKind::TimedOut => StatusCode::REQUEST_TIMEOUT,
                _ => StatusCode::INTERNAL_SERVER_ERROR,
            };
            return (status, format!("could not receive upload: {error}")).into_response();
        }
        Err(_) => return (StatusCode::REQUEST_TIMEOUT, "upload exceeded one hour").into_response(),
    };
    let path = if let Some(host) = remote {
        // Recheck after a potentially long upload: removal, disable, changed
        // SSH alias or session ownership cannot silently retarget this transfer.
        if remote_host(&state, &params, session_id)
            .ok()
            .flatten()
            .as_ref()
            != Some(&host)
        {
            return (
                StatusCode::CONFLICT,
                "remote target changed during upload; drop again",
            )
                .into_response();
        }
        let path =
            match crate::ssh::stage_upload(&host.ssh_host, session_id, name, upload.path()).await {
                Ok(path) => path,
                Err(error) => return (StatusCode::BAD_GATEWAY, error).into_response(),
            };
        if remote_host(&state, &params, session_id)
            .ok()
            .flatten()
            .as_ref()
            != Some(&host)
        {
            return (
                StatusCode::CONFLICT,
                "remote target changed during SCP; no path was inserted",
            )
                .into_response();
        }
        // `upload` drops its local staging copy after the transfer.
        path
    } else {
        upload.persist().to_string_lossy().into_owned()
    };
    axum::Json(serde_json::json!({"path": path, "name": crate::uploads::sanitize_filename(name)}))
        .into_response()
}

/// `GET {base}upload?path=<absolute path>`: a picture this core staged (an attachment's copy under
/// `~/.perch/uploads`, or a pasted one under `~/.perch/clipboard-images`), for a message's thumbnail. Same gate as
/// the upload it answers; anything else, a path outside those two folders included, is 404 and never read.
pub(super) async fn attachment_preview(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> axum::response::Response {
    if let Err(status) = authorize_request(&state, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    let Some(path) = params.get("path") else {
        return (StatusCode::BAD_REQUEST, "a picture's path is required").into_response();
    };
    let home = std::env::var("HOME").unwrap_or_default();
    picture_response(std::path::Path::new(&home), path).await
}

async fn picture_response(home: &std::path::Path, path: &str) -> axum::response::Response {
    let Some(picture) = crate::uploads::staged_picture(home, path) else {
        return (StatusCode::NOT_FOUND, "no such staged picture").into_response();
    };
    let kind = picture.kind;
    match tokio::task::spawn_blocking(move || picture.read()).await {
        Ok(Ok(bytes)) => (
            [
                (axum::http::header::CONTENT_TYPE, kind),
                (axum::http::header::CACHE_CONTROL, "private, max-age=3600"),
                (axum::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            ],
            bytes,
        )
            .into_response(),
        _ => (StatusCode::NOT_FOUND, "no such staged picture").into_response(),
    }
}

fn remote_host(
    state: &AppState,
    params: &HashMap<String, String>,
    session_id: &str,
) -> Result<Option<crate::hosts::SshHost>, (StatusCode, &'static str)> {
    let Some(host_id) = params.get("hostId") else {
        return if params.contains_key("scp") {
            Err((StatusCode::BAD_REQUEST, "SCP requires a configured host"))
        } else {
            Ok(None)
        };
    };
    if params.get("scp").map(String::as_str) != Some("1") {
        return Err((
            StatusCode::BAD_REQUEST,
            "remote uploads require explicit SCP intent",
        ));
    }
    let host = state
        .hosts
        .get(host_id)
        .filter(|host| host.enabled && host.direct_url.is_none() && !host.ssh_host.is_empty())
        .ok_or((
            StatusCode::BAD_REQUEST,
            "SSH host is disabled, missing, or not an SSH connection",
        ))?;
    let matches = if host.is_direct() {
        state
            .db
            .get_session(session_id)
            .ok()
            .flatten()
            .is_some_and(|session| session.host_id == *host_id)
    } else {
        state.hub.is_connected(host_id)
            && state
                .hub
                .remote_sessions_snapshot()
                .iter()
                .any(|session| session.id == session_id && session.host_id == *host_id)
    };
    if !matches {
        return Err((
            StatusCode::CONFLICT,
            "remote session is missing, disconnected, or belongs to another host",
        ));
    }
    Ok(Some(host))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_staged_picture_is_served_with_its_type_and_anything_else_is_not_found() {
        let home =
            std::env::temp_dir().join(format!("perch-picture-route-{}", uuid::Uuid::new_v4()));
        let staged = home.join(".perch/uploads/s1");
        std::fs::create_dir_all(&staged).unwrap();
        std::fs::write(staged.join("shot.png"), b"png-bytes").unwrap();
        std::fs::write(home.join("secret.png"), b"secret").unwrap();
        let ok = picture_response(&home, &staged.join("shot.png").to_string_lossy()).await;
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.headers()["content-type"], "image/png");
        assert_eq!(ok.headers()["x-content-type-options"], "nosniff");
        let body = axum::body::to_bytes(ok.into_body(), usize::MAX)
            .await
            .unwrap();
        assert_eq!(&body[..], b"png-bytes");
        for path in [home.join("secret.png"), staged.join("missing.png")] {
            let denied = picture_response(&home, &path.to_string_lossy()).await;
            assert_eq!(denied.status(), StatusCode::NOT_FOUND, "{}", path.display());
        }
        let _ = std::fs::remove_dir_all(&home);
    }
}
