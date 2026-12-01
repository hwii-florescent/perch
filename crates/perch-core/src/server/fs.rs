//! `fs.*` arm bodies, the `spawn_fs_*` functions, and the file-buffer
//! wire mappers. Pure move from `server.rs` — see the refactor plan's
//! Phase 3. No logic changed.
//!
//! `filesystem_operation_lock` and `workspace_file_service` are
//! pub(super): mod.rs's boot-time save-intent recovery and file-watch
//! polling (`recover_file_save_intents`, `spawn_filesystem_watch_task`)
//! call them directly, so they stay reachable from the parent.

use super::*;
use crate::protocol::FsMutateOp;

/// Errors raised before a workspace service exists are kept separate from
/// filesystem errors so the client can distinguish an expired/unknown durable
/// workspace from a path or file error inside a valid workspace.
#[derive(Debug)]
pub(super) enum FsAdapterFailure {
    Workspace { code: &'static str, message: String },
    Filesystem(FsError),
    Buffer(FileBufferError),
    Task(String),
}

impl std::fmt::Display for FsAdapterFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Workspace { message, .. } | Self::Task(message) => f.write_str(message),
            Self::Filesystem(error) => error.fmt(f),
            Self::Buffer(error) => error.fmt(f),
        }
    }
}

const MAX_FILESYSTEM_OPERATION_LOCKS: usize = 1_024;

/// Return a bounded lock for one workspace/path operation. The overflow lock
/// keeps correctness when an attacker presents more distinct paths than the
/// lock table can retain, without allowing the table itself to grow without
/// bound.
pub(super) fn filesystem_operation_lock(
    app: &AppState,
    workspace_id: &str,
    path: &str,
) -> Arc<Mutex<()>> {
    let key = format!("{workspace_id}\0{path}");
    let mut locks = app.filesystem_operation_locks.lock().unwrap();
    if let Some(lock) = locks.get(&key) {
        return lock.clone();
    }
    if locks.len() < MAX_FILESYSTEM_OPERATION_LOCKS {
        let lock = Arc::new(Mutex::new(()));
        locks.insert(key, lock.clone());
        lock
    } else {
        app.filesystem_operation_overflow.clone()
    }
}

fn file_buffer_to_wire(row: FileBufferRow) -> FileBuffer {
    FileBuffer {
        workspace_id: row.workspace_id,
        path: row.path,
        content: row.content,
        base_content: row.base_content,
        base_version: row.base_version,
        external_version: row.external_version,
        revision: row.revision,
        dirty: row.dirty,
        conflict: row.conflict,
        updated_at: row.updated_at,
    }
}

fn file_buffer_summary_to_wire(row: FileBufferMetadataRow) -> FileBufferSummary {
    FileBufferSummary {
        workspace_id: row.workspace_id,
        path: row.path,
        base_version: row.base_version,
        external_version: row.external_version,
        revision: row.revision,
        dirty: row.dirty,
        conflict: row.conflict,
        updated_at: row.updated_at,
    }
}

/// Resolve a durable local workspace id into a retained-descriptor filesystem
/// service. The caller never supplies a root path to an fs.* operation. Remote
/// workspace ids are rejected in this slice rather than accidentally opening
/// a same-looking path on the local host.
pub(super) fn workspace_file_service(
    app: &AppState,
    workspace_id: &str,
) -> Result<FileService, FsAdapterFailure> {
    let workspace = super::session::resolve_tool_workspace(app, workspace_id).map_err(|error| {
        FsAdapterFailure::Workspace {
            code: "workspace_unavailable",
            message: format!("workspace {workspace_id:?} is unavailable: {error}"),
        }
    })?;
    if workspace.host_id != "local" {
        return Err(FsAdapterFailure::Workspace {
            code: "unsupported_remote",
            message: format!(
                "filesystem access is not available on workspace host {}",
                workspace.host_id
            ),
        });
    }
    let mut services = app.filesystem_services.lock().unwrap();
    if let Some(service) = services.get(workspace_id) {
        if service.root() != Path::new(&workspace.path) {
            return Err(FsAdapterFailure::Workspace {
                code: "workspace_path_changed",
                message: format!("workspace {workspace_id:?} path changed after authorization"),
            });
        }
        return Ok(service.clone());
    }
    let service = FileService::new(&workspace.path).map_err(FsAdapterFailure::Filesystem)?;
    services.insert(workspace_id.to_string(), service.clone());
    Ok(service)
}

/// Convert a bounded service error into the structured fs.error response. In
/// particular, conflicts preserve both hashes and current metadata so the UI
/// can compare/reload before an explicit overwrite.
fn fs_error_response(
    request_id: String,
    workspace_id: String,
    failure: FsAdapterFailure,
) -> ServerMessage {
    match failure {
        FsAdapterFailure::Workspace { code, message } => ServerMessage::FsError {
            request_id,
            workspace_id,
            code: code.to_string(),
            message,
            path: None,
            metadata: None,
            expected_version: None,
            actual_version: None,
            current: None,
            expected_buffer_revision: None,
            actual_buffer_revision: None,
            current_buffer: None,
        },
        FsAdapterFailure::Buffer(error) => {
            let message = error.to_string();
            match error {
                FileBufferError::Conflict { expected, current } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "buffer_conflict".to_string(),
                    message,
                    path: current.as_ref().map(|row| row.path.clone()),
                    metadata: None,
                    expected_version: None,
                    actual_version: current
                        .as_ref()
                        .and_then(|row| row.external_version.clone()),
                    current: None,
                    expected_buffer_revision: expected,
                    actual_buffer_revision: current.as_ref().map(|row| row.revision),
                    current_buffer: current.map(|row| Box::new(file_buffer_to_wire(*row))),
                },
                FileBufferError::Dirty { current } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "dirty_buffer".to_string(),
                    message,
                    path: Some(current.path.clone()),
                    metadata: None,
                    expected_version: None,
                    actual_version: current.external_version.clone(),
                    current: None,
                    expected_buffer_revision: Some(current.revision),
                    actual_buffer_revision: Some(current.revision),
                    current_buffer: Some(Box::new(file_buffer_to_wire(*current))),
                },
                FileBufferError::Limit { limit } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "buffer_limit".to_string(),
                    message: format!("workspace file buffer limit reached ({limit})"),
                    path: None,
                    metadata: None,
                    expected_version: None,
                    actual_version: None,
                    current: None,
                    expected_buffer_revision: None,
                    actual_buffer_revision: None,
                    current_buffer: None,
                },
                FileBufferError::ContentTooLarge { limit } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "buffer_too_large".to_string(),
                    message: format!("file buffer content exceeds the {limit}-byte limit"),
                    path: None,
                    metadata: None,
                    expected_version: None,
                    actual_version: None,
                    current: None,
                    expected_buffer_revision: None,
                    actual_buffer_revision: None,
                    current_buffer: None,
                },
                FileBufferError::Database { message } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "buffer_database_error".to_string(),
                    message,
                    path: None,
                    metadata: None,
                    expected_version: None,
                    actual_version: None,
                    current: None,
                    expected_buffer_revision: None,
                    actual_buffer_revision: None,
                    current_buffer: None,
                },
            }
        }
        FsAdapterFailure::Task(message) => ServerMessage::FsError {
            request_id,
            workspace_id,
            code: "filesystem_task_failed".to_string(),
            message,
            path: None,
            metadata: None,
            expected_version: None,
            actual_version: None,
            current: None,
            expected_buffer_revision: None,
            actual_buffer_revision: None,
            current_buffer: None,
        },
        FsAdapterFailure::Filesystem(error) => {
            let message = error.to_string();
            match error {
                FsError::Conflict {
                    path,
                    expected,
                    actual,
                    current,
                } => ServerMessage::FsError {
                    request_id,
                    workspace_id,
                    code: "conflict".to_string(),
                    message,
                    path: Some(path),
                    metadata: None,
                    expected_version: expected,
                    actual_version: actual,
                    current: current.map(|metadata| *metadata),
                    expected_buffer_revision: None,
                    actual_buffer_revision: None,
                    current_buffer: None,
                },
                error => {
                    let (code, path, metadata) = match &error {
                        FsError::InvalidConfig { .. } => ("invalid_config", None, None),
                        FsError::InvalidPath { path, .. } => {
                            ("invalid_path", Some(path.clone()), None)
                        }
                        FsError::Traversal { path } => {
                            ("traversal_refused", Some(path.clone()), None)
                        }
                        FsError::NotFound { path } => ("not_found", Some(path.clone()), None),
                        FsError::Symlink { path } => ("symlink_refused", Some(path.clone()), None),
                        FsError::NotRegularFile { path } => {
                            ("not_regular_file", Some(path.clone()), None)
                        }
                        FsError::TooLarge { path, metadata, .. } => {
                            ("too_large", Some(path.clone()), Some((**metadata).clone()))
                        }
                        FsError::Binary { path, metadata } => {
                            ("binary", Some(path.clone()), Some((**metadata).clone()))
                        }
                        FsError::Unsupported { path, .. } => {
                            ("unsupported", Some(path.clone()), None)
                        }
                        FsError::ChangedDuringRead { path } => {
                            ("changed_during_read", Some(path.clone()), None)
                        }
                        FsError::Io { path, .. } => ("filesystem_error", Some(path.clone()), None),
                        FsError::Conflict { .. } => unreachable!("conflict handled above"),
                    };
                    ServerMessage::FsError {
                        request_id,
                        workspace_id,
                        code: code.to_string(),
                        message,
                        path,
                        metadata,
                        expected_version: None,
                        actual_version: None,
                        current: None,
                        expected_buffer_revision: None,
                        actual_buffer_revision: None,
                        current_buffer: None,
                    }
                }
            }
        }
    }
}

/// Run `work` on the blocking pool and send this request's one reply:
/// `reply(request_id, workspace_id, value)` on success, else the structured
/// fs.error. Operations with side effects beyond the reply (`fs.write`,
/// `fs.buffer.get`/`set`) keep their own spawn.
fn spawn_fs_task<T: Send + 'static>(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    work: impl FnOnce(&AppState, &str) -> Result<T, FsAdapterFailure> + Send + 'static,
    reply: impl FnOnce(String, String, T) -> ServerMessage + Send + 'static,
) {
    let out_tx = state.out_tx.clone();
    let app = state.app.clone();
    let task_workspace_id = workspace_id.clone();
    tokio::spawn(async move {
        let result = tokio::task::spawn_blocking(move || work(&app, &task_workspace_id)).await;
        let message = match result {
            Ok(Ok(value)) => reply(request_id, workspace_id, value),
            Ok(Err(error)) => fs_error_response(request_id, workspace_id, error),
            Err(error) => fs_error_response(
                request_id,
                workspace_id,
                FsAdapterFailure::Task(format!("filesystem task failed: {error}")),
            ),
        };
        let _ = out_tx.send(message);
    });
}

pub(super) fn spawn_fs_tree(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: Option<String>,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            workspace_file_service(app, workspace_id)?
                .list_dir(path.as_deref().unwrap_or(""))
                .map_err(FsAdapterFailure::Filesystem)
        },
        |request_id, workspace_id, listing| ServerMessage::FsTreeResult {
            request_id,
            workspace_id,
            path: listing.path,
            entries: listing.entries,
            truncated: listing.truncated,
        },
    );
}

pub(super) fn spawn_fs_search(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    query: String,
    recent: Vec<String>,
) {
    let search_query = query.clone();
    let generation = state.file_search_generation.clone();
    let ticket = generation.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
    let out = state.out_tx.clone();
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            workspace_file_service(app, workspace_id)?
                .search_ranked(&search_query, &recent, || {
                    !out.is_closed()
                        && generation.load(std::sync::atomic::Ordering::Relaxed) == ticket
                })
                .map_err(FsAdapterFailure::Filesystem)
        },
        |request_id, workspace_id, listing| ServerMessage::FsSearchResult {
            request_id,
            workspace_id,
            query,
            entries: listing.entries,
            truncated: listing.truncated,
        },
    );
}

pub(super) fn spawn_fs_extract(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
) {
    let archive_path = path.clone();
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let lock = filesystem_operation_lock(app, workspace_id, &archive_path);
            let _guard = lock.lock().unwrap();
            workspace_file_service(app, workspace_id)?
                .extract_archive(&archive_path)
                .map_err(FsAdapterFailure::Filesystem)
        },
        |request_id, workspace_id, destination| ServerMessage::FsExtractResult {
            request_id,
            workspace_id,
            path,
            destination,
        },
    );
}

pub(super) fn spawn_fs_mutate(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    op: FsMutateOp,
    path: String,
    to: Option<String>,
) {
    let (work_path, work_to) = (path.clone(), to.clone());
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let lock = filesystem_operation_lock(app, workspace_id, &work_path);
            let _guard = lock.lock().unwrap();
            let service = workspace_file_service(app, workspace_id)?;
            match op {
                FsMutateOp::CreateFile => service.create_file(&work_path),
                FsMutateOp::CreateDir => service.create_dir(&work_path),
                FsMutateOp::Delete => service.remove(&work_path),
                FsMutateOp::Rename | FsMutateOp::Copy => match &work_to {
                    Some(to) if op == FsMutateOp::Rename => service.rename(&work_path, to),
                    Some(to) => service.copy(&work_path, to),
                    None => Err(FsError::InvalidPath {
                        path: work_path.clone(),
                        reason: "rename and copy need a destination".to_string(),
                    }),
                },
            }
            .map_err(FsAdapterFailure::Filesystem)
        },
        move |request_id, workspace_id, ()| ServerMessage::FsMutateResult {
            request_id,
            workspace_id,
            op,
            path,
            to,
        },
    );
}

/// Raw media/downloads use HTTP (including byte ranges), not base64 over WS.
/// Authorization and descriptor confinement are identical to the WS plane.
pub(super) async fn file_content(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(app): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> axum::response::Response {
    use axum::body::Body;
    use tokio::io::{AsyncReadExt, AsyncSeekExt};
    if let Err(status) = authorize_request(&app, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    let (Some(workspace_id), Some(path)) = (params.get("workspaceId"), params.get("path")) else {
        return (StatusCode::BAD_REQUEST, "workspaceId and path are required").into_response();
    };
    let range = headers
        .get("range")
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let download = params.contains_key("download");
    match crate::hub::workspace::split(workspace_id) {
        Ok(None) => {}
        Ok(Some((host, _))) => {
            return remote_file_content(app.hub.clone(), &host, workspace_id, path, range, download)
                .await
        }
        Err(message) => return (StatusCode::BAD_REQUEST, message).into_response(),
    }
    let workspace_id = workspace_id.clone();
    let path = path.clone();
    let result = tokio::task::spawn_blocking(move || {
        workspace_file_service(&app, &workspace_id)?
            .open_content(&path)
            .map_err(FsAdapterFailure::Filesystem)
    })
    .await;
    let (file, metadata) = match result {
        Ok(Ok(result)) => result,
        Ok(Err(error)) => return (StatusCode::BAD_REQUEST, error.to_string()).into_response(),
        Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    };
    let size = metadata.size;
    let (start, end) = match range.as_deref() {
        Some(value) => match byte_range(value, size) {
            Some(bounds) => bounds,
            None => {
                return (
                    StatusCode::RANGE_NOT_SATISFIABLE,
                    [("content-range", format!("bytes */{size}"))],
                )
                    .into_response()
            }
        },
        None => (0, size.saturating_sub(1)),
    };
    let length = if size == 0 { 0 } else { end - start + 1 };
    let mut file = tokio::fs::File::from_std(file);
    if file.seek(std::io::SeekFrom::Start(start)).await.is_err() {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    }
    content_response(
        metadata.media_type.as_deref(),
        &metadata.name,
        download,
        range.is_some().then_some((start, end, size)),
        length,
    )
    .body(Body::from_stream(tokio_util::io::ReaderStream::new(
        file.take(length),
    )))
    .unwrap()
}

/// The headers of a workspace file response, local or remote. `range` is
/// `(start, end, size)` for a 206.
pub(super) fn content_response(
    media_type: Option<&str>,
    name: &str,
    download: bool,
    range: Option<(u64, u64, u64)>,
    length: u64,
) -> axum::http::response::Builder {
    let mime = media_type.unwrap_or("application/octet-stream");
    let mut response = axum::http::Response::builder()
        .status(if range.is_some() {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        })
        .header("content-type", mime)
        .header("content-length", length)
        .header("accept-ranges", "bytes")
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .header("cross-origin-resource-policy", "same-origin")
        // SVG/other active content must never acquire the app's privileges.
        .header(
            "content-security-policy",
            "sandbox; default-src 'none'; frame-ancestors 'self'",
        );
    if download || !renders_inline(mime) {
        let name: String = name
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || ".-_".contains(c) {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        response = response.header(
            "content-disposition",
            format!("attachment; filename=\"{name}\""),
        );
    }
    if let Some((start, end, size)) = range {
        response = response.header("content-range", format!("bytes {start}-{end}/{size}"));
    }
    response
}

/// Largest remote file response.
/// ponytail: 256 MiB, as base64 over the hub's JSON socket (about a third
/// more bytes, one round trip per MiB); binary frames between hub and remote
/// would lift both the cap and the overhead.
const MAX_REMOTE_DOWNLOAD: u64 = 256 * 1024 * 1024;

/// A remote workspace's file, read chunk by chunk over the hub's authenticated
/// socket. Never a local path: an unreachable host is 503. Every chunk pins
/// the first chunk's version, so a file that changes mid-read ends the body
/// early (the browser sees a network error), never a mixed file.
async fn remote_file_content(
    hub: Arc<crate::hub::HubManager>,
    host: &str,
    workspace_id: &str,
    path: &str,
    range: Option<String>,
    download: bool,
) -> axum::response::Response {
    use axum::body::Body;
    let Some(slot) = hub.remote_download_slot(host) else {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            "This host is serving as many downloads as it can; try again shortly",
        )
            .into_response();
    };
    let failed = |(code, message): (String, String)| {
        let status = match code.as_str() {
            "remote_unavailable" | "remote_busy" | "unsupported_remote" => {
                return (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "Remote unavailable; no local file was read",
                )
                    .into_response()
            }
            "remote_outcome_unknown" => StatusCode::GATEWAY_TIMEOUT,
            _ => StatusCode::BAD_REQUEST,
        };
        (status, message).into_response()
    };
    // The first chunk tells the size. A suffix range starts elsewhere: read
    // again from there, pinned to the same version.
    let wanted = range
        .as_deref()
        .and_then(|value| value.strip_prefix("bytes="))
        .and_then(|value| value.split_once('-'))
        .and_then(|(start, _)| start.parse::<u64>().ok())
        .unwrap_or(0);
    let mut first = match hub
        .read_remote_content(workspace_id, path, wanted, MAX_CONTENT_CHUNK, None)
        .await
    {
        Ok(chunk) => chunk,
        Err(error) => return failed(error),
    };
    let size = first.size;
    let (start, end) = match range.as_deref() {
        Some(value) => match byte_range(value, size) {
            Some(bounds) => bounds,
            None => {
                return (
                    StatusCode::RANGE_NOT_SATISFIABLE,
                    [("content-range", format!("bytes */{size}"))],
                )
                    .into_response()
            }
        },
        None => (0, size.saturating_sub(1)),
    };
    let length = if size == 0 { 0 } else { end - start + 1 };
    if length > MAX_REMOTE_DOWNLOAD {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            format!(
                "Remote files over {} MiB are not served; copy it with your SSH tools",
                MAX_REMOTE_DOWNLOAD >> 20
            ),
        )
            .into_response();
    }
    if length > 0 && first.offset != start {
        first = match hub
            .read_remote_content(
                workspace_id,
                path,
                start,
                MAX_CONTENT_CHUNK,
                Some(&first.version),
            )
            .await
        {
            Ok(chunk) => chunk,
            Err(error) => return failed(error),
        };
    }
    let name = first
        .path
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .to_string();
    let response = content_response(
        first.media_type.as_deref(),
        &name,
        download,
        range.is_some().then_some((start, end, size)),
        length,
    );
    struct Read {
        hub: Arc<crate::hub::HubManager>,
        workspace_id: String,
        path: String,
        version: String,
        next: u64,
        /// One past the last byte to send.
        stop: u64,
        first: Option<Vec<u8>>,
        _slot: tokio::sync::OwnedSemaphorePermit,
    }
    let state = Read {
        hub,
        workspace_id: workspace_id.to_string(),
        path: path.to_string(),
        version: first.version,
        next: start,
        stop: start + length,
        first: Some(first.data),
        _slot: slot,
    };
    let body = futures::stream::unfold(Some(state), |state| async move {
        let mut read = state?;
        if read.next >= read.stop {
            return None;
        }
        let want = (read.stop - read.next).min(MAX_CONTENT_CHUNK);
        let data = match read.first.take() {
            Some(data) => Ok(data),
            None => read
                .hub
                .read_remote_content(
                    &read.workspace_id,
                    &read.path,
                    read.next,
                    want,
                    Some(&read.version),
                )
                .await
                .map(|chunk| chunk.data)
                .map_err(|(_, message)| message),
        };
        let mut data = match data {
            Ok(data) if !data.is_empty() => data,
            Ok(_) => {
                return Some((
                    Err(std::io::Error::other("the remote file ended early")),
                    None,
                ))
            }
            Err(message) => return Some((Err(std::io::Error::other(message)), None)),
        };
        data.truncate(want as usize);
        read.next += data.len() as u64;
        Some((Ok(axum::body::Bytes::from(data)), Some(read)))
    });
    response.body(Body::from_stream(body)).unwrap()
}

/// Only passive media may render in the browser; everything else downloads.
/// The web viewer's `assetKind` lists the same types.
fn renders_inline(mime: &str) -> bool {
    (["image/", "video/", "audio/"]
        .iter()
        .any(|prefix| mime.starts_with(prefix))
        && mime != "image/svg+xml")
        || mime == "application/pdf"
}

fn byte_range(value: &str, size: u64) -> Option<(u64, u64)> {
    if size == 0 {
        return None;
    }
    let (start, end) = value.strip_prefix("bytes=")?.split_once('-')?;
    if start.is_empty() {
        let suffix: u64 = end.parse().ok()?;
        return (suffix > 0).then_some((size.saturating_sub(suffix), size - 1));
    }
    let start: u64 = start.parse().ok()?;
    let end = if end.is_empty() {
        size - 1
    } else {
        end.parse::<u64>().ok()?.min(size - 1)
    };
    (start < size && start <= end).then_some((start, end))
}

pub(super) fn spawn_fs_read(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            workspace_file_service(app, workspace_id)?
                .read_file(&path)
                .map_err(FsAdapterFailure::Filesystem)
        },
        |request_id, workspace_id, read| ServerMessage::FsReadResult {
            request_id,
            workspace_id,
            metadata: read.metadata,
            content: read.content,
            version: read.version,
        },
    );
}

/// Largest `fs.content.read` chunk: one bounded frame over a hub's relay.
pub(crate) const MAX_CONTENT_CHUNK: u64 = 1024 * 1024;

pub(super) struct ContentChunk {
    path: String,
    offset: u64,
    size: u64,
    version: String,
    media_type: Option<String>,
    data: Vec<u8>,
}

/// One confined chunk of a regular file. The version is the open file's
/// size, mtime and inode: cheap enough to pin on every chunk of a large
/// download, and it changes when the file is rewritten or replaced, so a
/// reader that pins it never mixes two versions.
pub(super) fn read_content_chunk(
    service: &FileService,
    path: &str,
    offset: u64,
    length: u64,
    expected_version: Option<&str>,
) -> Result<ContentChunk, FsAdapterFailure> {
    use std::io::{Read, Seek};
    use std::os::unix::fs::MetadataExt;
    if length == 0 || length > MAX_CONTENT_CHUNK {
        return Err(FsAdapterFailure::Workspace {
            code: "invalid_request",
            message: format!("a content chunk is 1 to {MAX_CONTENT_CHUNK} bytes"),
        });
    }
    let (mut file, metadata) = service
        .open_content(path)
        .map_err(FsAdapterFailure::Filesystem)?;
    let stat = file
        .metadata()
        .map_err(|error| FsAdapterFailure::Workspace {
            code: "io_error",
            message: format!("could not stat {path}: {error}"),
        })?;
    let version = format!(
        "{}-{}.{}-{}",
        stat.len(),
        stat.mtime(),
        stat.mtime_nsec(),
        stat.ino()
    );
    if expected_version.is_some_and(|expected| expected != version) {
        return Err(FsAdapterFailure::Workspace {
            code: "conflict",
            message: format!("{path} changed while it was being read"),
        });
    }
    let size = stat.len();
    let mut data = Vec::new();
    if offset < size {
        file.seek(std::io::SeekFrom::Start(offset))
            .and_then(|_| file.take(length).read_to_end(&mut data))
            .map_err(|error| FsAdapterFailure::Workspace {
                code: "io_error",
                message: format!("could not read {path}: {error}"),
            })?;
    }
    Ok(ContentChunk {
        path: metadata.path,
        offset,
        size,
        version,
        media_type: metadata.media_type,
        data,
    })
}

pub(super) fn spawn_fs_content_read(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
    offset: u64,
    length: u64,
    expected_version: Option<String>,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            read_content_chunk(
                &workspace_file_service(app, workspace_id)?,
                &path,
                offset,
                length,
                expected_version.as_deref(),
            )
        },
        |request_id, workspace_id, chunk| {
            use base64::Engine;
            let end = chunk.offset + chunk.data.len() as u64;
            ServerMessage::FsContentChunk {
                request_id,
                workspace_id,
                path: chunk.path,
                offset: chunk.offset,
                size: chunk.size,
                version: chunk.version,
                media_type: chunk.media_type,
                data: base64::engine::general_purpose::STANDARD.encode(&chunk.data),
                eof: end >= chunk.size,
            }
        },
    );
}

pub(super) fn spawn_fs_preview(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            workspace_file_service(app, workspace_id)?
                .preview(&path)
                .map_err(FsAdapterFailure::Filesystem)
        },
        |request_id, workspace_id, preview| ServerMessage::FsPreviewResult {
            request_id,
            workspace_id,
            metadata: preview.metadata,
            version: preview.version,
            kind: preview.kind,
            content: preview.content,
            media_type: preview.media_type,
            requires_sandbox: preview.requires_sandbox,
            truncated: preview.truncated,
            message: preview.message,
        },
    );
}

/// A message names a handful of files; more than this are left as plain links.
const MAX_LINK_HREFS: usize = 64;
const MAX_LINK_HREF_CHARS: usize = 2048;

/// The targets in `hrefs` that name an existing regular file inside `service`'s workspace, with
/// their workspace-relative paths. A target that points outside, at a folder, through a symlink the
/// service refuses, or at nothing is left out, so the chat keeps it as written.
fn existing_links(service: &FileService, hrefs: &[String]) -> Vec<crate::protocol::FsLink> {
    let root = service.root();
    let home = std::env::var("HOME").ok();
    let mut links = Vec::new();
    for href in hrefs
        .iter()
        .filter(|href| href.len() <= MAX_LINK_HREF_CHARS)
        .take(MAX_LINK_HREFS)
    {
        let Some(resolved) = crate::native_ui::file_links::resolve_link(
            href,
            &root.to_string_lossy(),
            home.as_deref(),
        ) else {
            continue;
        };
        let absolute = Path::new(&resolved.path);
        // A link written through a symlinked spelling of the root still names this workspace.
        let relative = absolute
            .strip_prefix(root)
            .map(Path::to_path_buf)
            .or_else(|_| {
                std::fs::canonicalize(absolute)
                    .ok()
                    .and_then(|real| real.strip_prefix(root).map(Path::to_path_buf).ok())
                    .ok_or(())
            });
        let Ok(relative) = relative else {
            continue;
        };
        if relative.as_os_str().is_empty() || service.stat_file(&relative).is_err() {
            continue;
        }
        links.push(crate::protocol::FsLink {
            href: href.clone(),
            path: relative.to_string_lossy().into_owned(),
            line: resolved.line,
            column: resolved.column,
        });
    }
    links
}

pub(super) fn spawn_fs_links(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    hrefs: Vec<String>,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            Ok(existing_links(
                &workspace_file_service(app, workspace_id)?,
                &hrefs,
            ))
        },
        |request_id, workspace_id, links| ServerMessage::FsLinksResult {
            request_id,
            workspace_id,
            links,
        },
    );
}

struct FsWriteExecution {
    result: WriteResult,
    buffer_revision: Option<u64>,
    buffer_conflict: bool,
    /// Retries of a completed request return the saved result but must not
    /// emit another invalidation event.
    replayed: bool,
}

pub(super) fn spawn_fs_write(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
    content: String,
    expected_version: Option<String>,
    expected_buffer_revision: Option<u64>,
) {
    let operation_id = request_id.clone();
    let event_path = path.clone();
    let events_tx = state.app.hub.hub_events_tx.clone();
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let operation_lock = filesystem_operation_lock(app, workspace_id, &path);
            let _operation_guard = operation_lock.lock().unwrap();
            let service = workspace_file_service(app, workspace_id)?;
            let content_version = FileService::version_for_bytes(content.as_bytes());

            // A retried request id returns the original publication result,
            // even if an external process changed the pathname afterwards.
            // Reusing an id for different content/workspace/path is refused.
            if let Some(receipt) =
                app.db
                    .get_file_save_operation(&operation_id)
                    .map_err(|error| {
                        FsAdapterFailure::Buffer(FileBufferError::Database {
                            message: error.to_string(),
                        })
                    })?
            {
                if receipt.workspace_id != workspace_id
                    || receipt.path != path
                    || receipt.content_version != content_version
                    || receipt.expected_buffer_revision != expected_buffer_revision
                {
                    return Err(FsAdapterFailure::Workspace {
                        code: "operation_id_reused",
                        message: "save request id was already used for different content"
                            .to_string(),
                    });
                }
                let metadata = serde_json::from_str(&receipt.metadata_json).map_err(|error| {
                    FsAdapterFailure::Buffer(FileBufferError::Database {
                        message: format!("saved metadata receipt is invalid: {error}"),
                    })
                })?;
                let current_buffer =
                    app.db
                        .get_file_buffer(workspace_id, &path)
                        .map_err(|error| {
                            FsAdapterFailure::Buffer(FileBufferError::Database {
                                message: error.to_string(),
                            })
                        })?;
                return Ok(FsWriteExecution {
                    result: WriteResult {
                        metadata,
                        bytes_written: receipt.bytes_written,
                        version: receipt.content_version,
                    },
                    buffer_revision: current_buffer.as_ref().map(|row| row.revision),
                    buffer_conflict: current_buffer.as_ref().is_some_and(|row| row.conflict),
                    replayed: true,
                });
            }

            app.db
                .begin_file_save_intent(
                    &operation_id,
                    workspace_id,
                    &path,
                    &content,
                    &content_version,
                    expected_buffer_revision,
                )
                .map_err(FsAdapterFailure::Buffer)?;

            let write = match service.write_text(&path, &content, expected_version.as_deref()) {
                Ok(result) => result,
                // An I/O error after publication is not distinguishable from
                // an error before it. Keep the intent so startup recovery can
                // inspect the durable pathname before deciding anything.
                Err(error) => return Err(FsAdapterFailure::Filesystem(error)),
            };
            let metadata_json = serde_json::to_string(&write.metadata).map_err(|error| {
                FsAdapterFailure::Buffer(FileBufferError::Database {
                    message: format!("saved metadata could not be recorded: {error}"),
                })
            })?;
            let reconciled = app
                .db
                .complete_file_save(FileSaveCompletion {
                    operation_id: &operation_id,
                    workspace_id,
                    path: &path,
                    content: &content,
                    version: &write.version,
                    expected_revision: expected_buffer_revision,
                    bytes_written: write.bytes_written,
                    metadata_json: &metadata_json,
                    max_receipts: 1_024,
                })
                .map_err(FsAdapterFailure::Buffer)?;
            Ok(FsWriteExecution {
                result: write,
                buffer_revision: reconciled.as_ref().map(|row| row.revision),
                buffer_conflict: reconciled.as_ref().is_some_and(|row| row.conflict),
                replayed: false,
            })
        },
        move |request_id, workspace_id, execution| {
            if !execution.replayed {
                let _ = events_tx.send(Arc::new(ServerMessage::FsChanged {
                    workspace_id: workspace_id.clone(),
                    path: event_path,
                    version: Some(execution.result.version.clone()),
                    kind: "changed".to_string(),
                    metadata: Some(execution.result.metadata.clone()),
                    buffer_revision: execution.buffer_revision,
                    conflict: execution.buffer_conflict,
                }));
            }
            ServerMessage::FsWriteResult {
                request_id,
                workspace_id,
                metadata: execution.result.metadata,
                bytes_written: execution.result.bytes_written,
                version: execution.result.version,
                buffer_revision: execution.buffer_revision,
            }
        },
    );
}

pub(super) fn spawn_fs_buffer_list(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        |app, workspace_id| {
            // Resolve the retained service even for a metadata-only list so
            // archived/remote/path-swapped workspaces cannot expose rows.
            let _service = workspace_file_service(app, workspace_id)?;
            let mut buffers = app
                .db
                .list_file_buffer_metadata(workspace_id, MAX_FILE_BUFFERS_PER_WORKSPACE + 1)
                .map_err(|error| {
                    FsAdapterFailure::Buffer(FileBufferError::Database {
                        message: error.to_string(),
                    })
                })?;
            let truncated = buffers.len() > MAX_FILE_BUFFERS_PER_WORKSPACE;
            buffers.truncate(MAX_FILE_BUFFERS_PER_WORKSPACE);
            Ok((buffers, truncated))
        },
        |request_id, workspace_id, (buffers, truncated)| ServerMessage::FsBufferListResult {
            request_id,
            workspace_id,
            buffers: buffers
                .into_iter()
                .map(file_buffer_summary_to_wire)
                .collect(),
            truncated,
        },
    );
}

/// Read the disk baseline and reconcile a durable buffer's external version.
/// Clean buffers follow the disk automatically; dirty buffers retain their
/// draft/base and become conflicted so the client can compare or merge.
pub(super) fn spawn_fs_buffer_get(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
) {
    let event_path = path.clone();
    let events_tx = state.app.hub.hub_events_tx.clone();
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let operation_lock = filesystem_operation_lock(app, workspace_id, &path);
            let _operation_guard = operation_lock.lock().unwrap();
            let service = workspace_file_service(app, workspace_id)?;
            let existing = app
                .db
                .get_file_buffer(workspace_id, &path)
                .map_err(|error| {
                    FsAdapterFailure::Buffer(FileBufferError::Database {
                        message: error.to_string(),
                    })
                })?;
            let (buffer, changed) = match service.read_file(&path) {
                Ok(read) => {
                    let current = if let Some(row) = existing.clone() {
                        if row.external_version.as_deref() == Some(read.version.as_str()) {
                            row
                        } else if row.dirty {
                            app.db
                                .observe_file_buffer(
                                    workspace_id,
                                    &path,
                                    FileBufferObservation {
                                        content: None,
                                        base_content: None,
                                        base_version: None,
                                        external_version: Some(&read.version),
                                        dirty: true,
                                        conflict: true,
                                    },
                                )
                                .map_err(|error| {
                                    FsAdapterFailure::Buffer(FileBufferError::Database {
                                        message: error.to_string(),
                                    })
                                })?
                                .ok_or_else(|| {
                                    FsAdapterFailure::Task("buffer disappeared".to_string())
                                })?
                        } else {
                            app.db
                                .observe_file_buffer(
                                    workspace_id,
                                    &path,
                                    FileBufferObservation {
                                        content: Some(&read.content),
                                        base_content: Some(&read.content),
                                        base_version: Some(&read.version),
                                        external_version: Some(&read.version),
                                        dirty: false,
                                        conflict: false,
                                    },
                                )
                                .map_err(|error| {
                                    FsAdapterFailure::Buffer(FileBufferError::Database {
                                        message: error.to_string(),
                                    })
                                })?
                                .ok_or_else(|| {
                                    FsAdapterFailure::Task("buffer disappeared".to_string())
                                })?
                        }
                    } else {
                        app.db
                            .ensure_file_buffer(
                                workspace_id,
                                &path,
                                FileBufferUpdate {
                                    content: read.content.clone(),
                                    base_content: read.content.clone(),
                                    base_version: Some(read.version.clone()),
                                    external_version: Some(read.version.clone()),
                                    dirty: false,
                                    conflict: false,
                                },
                                MAX_FILE_BUFFERS_PER_WORKSPACE,
                            )
                            .map_err(FsAdapterFailure::Buffer)?
                    };
                    let changed = existing
                        .as_ref()
                        .is_some_and(|row| row.revision != current.revision)
                        || existing.is_none();
                    (current, changed)
                }
                Err(FsError::NotFound { .. }) => {
                    let Some(row) = existing else {
                        return Err(FsAdapterFailure::Filesystem(FsError::NotFound {
                            path: path.clone(),
                        }));
                    };
                    let current = app
                        .db
                        .observe_file_buffer(
                            workspace_id,
                            &path,
                            FileBufferObservation {
                                content: None,
                                base_content: None,
                                base_version: None,
                                external_version: None,
                                dirty: row.dirty,
                                conflict: true,
                            },
                        )
                        .map_err(|error| {
                            FsAdapterFailure::Buffer(FileBufferError::Database {
                                message: error.to_string(),
                            })
                        })?
                        .ok_or_else(|| FsAdapterFailure::Task("buffer disappeared".to_string()))?;
                    (current, row.external_version.is_some() || !row.conflict)
                }
                Err(error) => return Err(FsAdapterFailure::Filesystem(error)),
            };
            Ok((buffer, changed))
        },
        move |request_id, workspace_id, (buffer, changed)| {
            if changed {
                let _ = events_tx.send(Arc::new(ServerMessage::FsChanged {
                    workspace_id: workspace_id.clone(),
                    path: event_path,
                    version: buffer.external_version.clone(),
                    kind: "changed".to_string(),
                    metadata: None,
                    buffer_revision: Some(buffer.revision),
                    conflict: buffer.conflict,
                }));
            }
            ServerMessage::FsBufferResult {
                request_id,
                workspace_id,
                buffer: file_buffer_to_wire(buffer),
            }
        },
    );
}

pub(super) fn spawn_fs_buffer_set(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
    content: String,
    base_content: Option<String>,
    expected_buffer_revision: Option<u64>,
) {
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let operation_lock = filesystem_operation_lock(app, workspace_id, &path);
            let _operation_guard = operation_lock.lock().unwrap();
            let service = workspace_file_service(app, workspace_id)?;
            if content.len() > service.config().max_read_bytes
                || content.len() > service.config().max_write_bytes
                || content.len() > MAX_FILE_BUFFER_BYTES
            {
                return Err(FsAdapterFailure::Buffer(FileBufferError::ContentTooLarge {
                    limit: service
                        .config()
                        .max_read_bytes
                        .min(service.config().max_write_bytes)
                        .min(MAX_FILE_BUFFER_BYTES),
                }));
            }
            let existing = app
                .db
                .get_file_buffer(workspace_id, &path)
                .map_err(|error| {
                    FsAdapterFailure::Buffer(FileBufferError::Database {
                        message: error.to_string(),
                    })
                })?;
            let disk = match service.read_file(&path) {
                Ok(read) => Some(read),
                Err(FsError::NotFound { .. }) => None,
                Err(error) => return Err(FsAdapterFailure::Filesystem(error)),
            };
            let (disk_version, disk_content) = disk
                .as_ref()
                .map(|read| (Some(read.version.clone()), Some(read.content.clone())))
                .unwrap_or((None, None));
            let supplied_base_content = base_content.is_some();
            let base_content = base_content
                .or_else(|| existing.as_ref().map(|row| row.base_content.clone()))
                .or(disk_content.clone())
                .unwrap_or_default();
            let base_version = if base_content.is_empty() && disk_version.is_none() {
                None
            } else if supplied_base_content {
                // A client may send a merged/reloaded base after resolving a
                // conflict. Its hash must travel with that exact content;
                // retaining an older row's base_version would compare the
                // new draft against the wrong baseline after a restart.
                Some(FileService::version_for_bytes(base_content.as_bytes()))
            } else if let Some(existing) = &existing {
                existing
                    .base_version
                    .clone()
                    .or_else(|| Some(FileService::version_for_bytes(base_content.as_bytes())))
            } else {
                Some(FileService::version_for_bytes(base_content.as_bytes()))
            };
            let draft_version = FileService::version_for_bytes(content.as_bytes());
            let conflict = match (base_version.as_deref(), disk_version.as_deref()) {
                (None, None) => false,
                (Some(base), Some(disk)) => base != disk,
                _ => true,
            };
            let row = app
                .db
                .set_file_buffer(
                    workspace_id,
                    &path,
                    FileBufferUpdate {
                        content,
                        base_content,
                        base_version,
                        external_version: disk_version,
                        dirty: disk
                            .as_ref()
                            .is_none_or(|read| read.version != draft_version),
                        conflict,
                    },
                    expected_buffer_revision,
                    MAX_FILE_BUFFERS_PER_WORKSPACE,
                )
                .map_err(FsAdapterFailure::Buffer)?;
            Ok(row)
        },
        |request_id, workspace_id, buffer| ServerMessage::FsBufferResult {
            request_id,
            workspace_id,
            buffer: file_buffer_to_wire(buffer),
        },
    );
}

pub(super) fn spawn_fs_buffer_close(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    path: String,
    expected_buffer_revision: Option<u64>,
    discard: bool,
) {
    let result_path = path.clone();
    spawn_fs_task(
        state,
        request_id,
        workspace_id,
        move |app, workspace_id| {
            let lock = filesystem_operation_lock(app, workspace_id, &path);
            let _operation_guard = lock.lock().unwrap();
            let _service = workspace_file_service(app, workspace_id)?;
            app.db
                .close_file_buffer(workspace_id, &path, expected_buffer_revision, discard)
                .map_err(FsAdapterFailure::Buffer)
        },
        |request_id, workspace_id, removed| ServerMessage::FsBufferCloseResult {
            request_id,
            workspace_id,
            path: result_path,
            removed,
        },
    );
}

pub(super) fn handle_fs_browse(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    host_id: Option<String>,
    path: Option<String>,
) {
    let target = host_id.as_deref().unwrap_or("local");
    if target != "local" && !target.is_empty() {
        // Direct-mode host: no perch to forward to — list over ssh.
        // Bounded and on a spawned task, so a slow devpod can't block
        // this connection's message loop.
        if let Some(host) = direct_host(state, target) {
            let out_tx = state.out_tx.clone();
            let target = target.to_string();
            tokio::spawn(async move {
                match crate::direct_host::browse_remote(&host.ssh_host, path.as_deref(), 30).await {
                    Ok((resolved, parent, home, entries)) => {
                        let _ = out_tx.send(ServerMessage::FsBrowseResult {
                            request_id,
                            host_id: target,
                            path: resolved,
                            parent,
                            home,
                            entries,
                        });
                    }
                    Err(e) => {
                        let _ = out_tx.send(ServerMessage::Error {
                            message: format!("browse failed on {target}: {e}"),
                            request_id: None,
                            code: None,
                            retryable: false,
                        });
                    }
                }
            });
            return;
        }
        state.app.hub.register_unicast(
            PendingKey::Browse(request_id.clone()),
            state.conn_id.clone(),
            state.out_tx.clone(),
        );
        forward_or_fail(
            &state.app.hub,
            &state.out_tx,
            target,
            &strip_host_id(raw_text),
        );
        return;
    }
    let home = std::env::var("HOME").unwrap_or_default();
    let requested = path.unwrap_or_else(|| home.clone());
    let expanded = if requested == "~" || requested.starts_with("~/") {
        if requested == "~" {
            home.clone()
        } else {
            format!("{home}{}", &requested[1..])
        }
    } else {
        requested
    };
    // Never hard-fail: fall back to home on any invalid/inaccessible
    // path so the browser always has something to show.
    let resolved = if std::path::Path::new(&expanded).is_dir() {
        expanded
    } else {
        home.clone()
    };
    let resolved_path = std::path::Path::new(&resolved);
    let parent = resolved_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(|p| p.to_string_lossy().to_string());
    let mut entries: Vec<FsEntry> = Vec::new();
    if let Ok(read_dir) = std::fs::read_dir(resolved_path) {
        for entry in read_dir.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue; // skip hidden dotdirs
            }
            let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
            if !is_dir {
                continue;
            }
            let full_path = entry.path();
            let is_git_repo = !is_macos_protected_home_folder(&home, &full_path)
                && full_path.join(".git").exists();
            entries.push(FsEntry {
                name,
                path: full_path.to_string_lossy().to_string(),
                is_git_repo,
            });
        }
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    let _ = state.out_tx.send(ServerMessage::FsBrowseResult {
        request_id,
        host_id: "local".to_string(),
        path: resolved,
        parent,
        home,
        entries,
    });
}

/// Folders directly under the home directory that macOS guards with a privacy prompt. Listing
/// the home folder must not look inside them (the `.git` probe), or one browse of `~` asks the
/// user for Documents, Desktop, Downloads, Photos and Music access they never chose to give.
/// Opening one of them is the user's choice and still lists normally.
fn is_macos_protected_home_folder(home: &str, path: &Path) -> bool {
    const PROTECTED: [&str; 7] = [
        "Desktop",
        "Documents",
        "Downloads",
        "Library",
        "Movies",
        "Music",
        "Pictures",
    ];
    cfg!(target_os = "macos")
        && !home.is_empty()
        && path.parent() == Some(Path::new(home))
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| PROTECTED.contains(&name))
}

#[cfg(test)]
mod browse_privacy_tests {
    use super::is_macos_protected_home_folder;
    use std::path::Path;

    #[test]
    #[cfg(target_os = "macos")]
    fn browsing_home_does_not_probe_inside_privacy_protected_folders() {
        let home = "/Users/someone";
        for name in [
            "Desktop",
            "Documents",
            "Downloads",
            "Library",
            "Movies",
            "Music",
            "Pictures",
        ] {
            assert!(
                is_macos_protected_home_folder(home, &Path::new(home).join(name)),
                "{name}"
            );
        }
        // Projects, nested folders of the same name and other roots are ordinary.
        assert!(!is_macos_protected_home_folder(
            home,
            Path::new("/Users/someone/Github")
        ));
        assert!(!is_macos_protected_home_folder(
            home,
            Path::new("/Users/someone/Github/Documents")
        ));
        assert!(!is_macos_protected_home_folder(
            home,
            Path::new("/Users/other/Documents")
        ));
        assert!(!is_macos_protected_home_folder("", Path::new("/Documents")));
    }

    #[test]
    #[cfg(not(target_os = "macos"))]
    fn other_platforms_probe_every_folder() {
        assert!(!is_macos_protected_home_folder(
            "/home/a",
            Path::new("/home/a/Documents")
        ));
    }
}

#[cfg(test)]
mod link_tests {
    use super::existing_links;
    use crate::filesystem::FileService;

    #[test]
    fn only_existing_files_inside_the_workspace_become_links() {
        let base = std::env::temp_dir().join(format!("perch-links-{}", uuid::Uuid::new_v4()));
        let root = base.join("repo");
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::write(root.join("src/main.rs"), "fn main() {}\n").unwrap();
        std::fs::write(base.join("outside.md"), "x").unwrap();
        std::os::unix::fs::symlink(base.join("outside.md"), root.join("escape.md")).unwrap();
        let service = FileService::new(&root).unwrap();
        let real_root = service.root().to_string_lossy().into_owned();
        let hrefs: Vec<String> = [
            "src/main.rs:3:2".to_string(),
            "src/main.rs#L9".to_string(),
            format!("file://{real_root}/src/main.rs"),
            "src/missing.rs".to_string(),
            "src".to_string(),
            "../outside.md".to_string(),
            "escape.md".to_string(),
            "https://example.com/src/main.rs".to_string(),
            "#top".to_string(),
        ]
        .into();

        let links = existing_links(&service, &hrefs);
        let found: Vec<_> = links
            .iter()
            .map(|link| {
                (
                    link.href.as_str(),
                    link.path.as_str(),
                    link.line,
                    link.column,
                )
            })
            .collect();
        assert_eq!(
            found,
            [
                ("src/main.rs:3:2", "src/main.rs", Some(3), Some(2)),
                ("src/main.rs#L9", "src/main.rs", Some(9), None),
                (hrefs[2].as_str(), "src/main.rs", None, None),
            ]
        );
        let _ = std::fs::remove_dir_all(base);
    }

    /// What the web sends (a Markdown link as written after its encoded folder, a terminal's
    /// `file:` URL, a bare path encoded once) is decoded once, here: a name holding `%`, `#`, `?`,
    /// a space or a non-ASCII letter names that very file, never a neighbour.
    #[test]
    fn a_link_is_decoded_once_to_the_file_it_names() {
        let base = std::env::temp_dir().join(format!("perch-links-{}", uuid::Uuid::new_v4()));
        let root = base.join("repo");
        let docs = root.join("my docs");
        std::fs::create_dir_all(&docs).unwrap();
        for name in [
            "notes v2.md",
            "notes%20v2.md",
            "a#b.md",
            "a",
            "q?.md",
            "café.md",
            "notes",
            "notes:12",
        ] {
            std::fs::write(docs.join(name), name).unwrap();
        }
        let service = FileService::new(&root).unwrap();
        let real = service.root().to_string_lossy().into_owned();
        let cases: Vec<(String, &str, Option<u32>)> = vec![
            (
                "my%20docs/notes%20v2.md".into(),
                "my docs/notes v2.md",
                None,
            ),
            (
                "my%20docs/notes%2520v2.md".into(),
                "my docs/notes%20v2.md",
                None,
            ),
            ("my%20docs/a%23b.md#L5".into(), "my docs/a#b.md", Some(5)),
            ("my%20docs/q%3F.md".into(), "my docs/q?.md", None),
            (
                "my%20docs/caf%C3%A9.md:12".into(),
                "my docs/café.md",
                Some(12),
            ),
            (
                format!("file://{real}/my%20docs/notes%2520v2.md"),
                "my docs/notes%20v2.md",
                None,
            ),
            (
                format!("file://{real}/my%20docs/a%23b.md#L7"),
                "my docs/a#b.md",
                Some(7),
            ),
            // Two neighbours: an escaped colon names `notes:12`; a plain one is line 12 of `notes`.
            (
                format!("file://{real}/my%20docs/notes%3A12"),
                "my docs/notes:12",
                None,
            ),
            (
                format!("file://{real}/my%20docs/notes:12"),
                "my docs/notes",
                Some(12),
            ),
            ("my%20docs/notes%3A12:4".into(), "my docs/notes:12", Some(4)),
            (
                format!("file://localhost{real}/my%20docs/caf%C3%A9.md"),
                "my docs/café.md",
                None,
            ),
        ];
        let hrefs: Vec<String> = cases.iter().map(|(href, ..)| href.clone()).collect();
        let found: Vec<_> = existing_links(&service, &hrefs)
            .into_iter()
            .map(|link| (link.href, link.path, link.line))
            .collect();
        let expected: Vec<_> = cases
            .into_iter()
            .map(|(href, path, line)| (href, path.to_string(), line))
            .collect();
        assert_eq!(found, expected);
        // `~/` is the home folder, given explicitly here (the service reads `HOME`).
        let home =
            crate::native_ui::file_links::resolve_link("~/my%20docs/a%23b.md", "/", Some(&real));
        assert_eq!(home.map(|r| r.path), Some(format!("{real}/my docs/a#b.md")));
        let _ = std::fs::remove_dir_all(base);
    }
}

#[cfg(test)]
mod content_tests {
    use super::byte_range;
    #[test]
    fn media_ranges_support_seek_and_suffix_without_overflow() {
        assert_eq!(byte_range("bytes=2-5", 10), Some((2, 5)));
        assert_eq!(byte_range("bytes=2-", 10), Some((2, 9)));
        assert_eq!(byte_range("bytes=-3", 10), Some((7, 9)));
        assert_eq!(byte_range("bytes=-20", 10), Some((0, 9)));
        for range in ["bytes=10-", "bytes=8-2", "bytes=-0", "bytes=0-1,4-5", "bad"] {
            assert_eq!(byte_range(range, 10), None);
        }
        assert_eq!(byte_range("bytes=0-", 0), None);
    }

    /// Chunks stay confined and bounded, and a rewrite between chunks is a
    /// conflict, never a mixed file.
    #[test]
    fn content_chunks_are_confined_bounded_and_pinned_to_one_version() {
        use super::{read_content_chunk, FsAdapterFailure, MAX_CONTENT_CHUNK};
        use crate::filesystem::FileService;
        let base = std::env::temp_dir().join(format!("perch-chunks-{}", uuid::Uuid::new_v4()));
        let root = base.join("repo");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("a.bin"), b"0123456789").unwrap();
        std::fs::write(base.join("secret"), b"x").unwrap();
        let service = FileService::new(&root).unwrap();

        let first = read_content_chunk(&service, "a.bin", 0, 4, None)
            .ok()
            .unwrap();
        assert_eq!((first.data.as_slice(), first.size), (&b"0123"[..], 10));
        let last = read_content_chunk(&service, "a.bin", 8, 4, Some(&first.version))
            .ok()
            .unwrap();
        assert_eq!(last.data, b"89");
        assert!(matches!(
            read_content_chunk(&service, "../secret", 0, 4, None),
            Err(FsAdapterFailure::Filesystem(_))
        ));
        assert!(matches!(
            read_content_chunk(&service, "a.bin", 0, MAX_CONTENT_CHUNK + 1, None),
            Err(FsAdapterFailure::Workspace {
                code: "invalid_request",
                ..
            })
        ));
        std::thread::sleep(std::time::Duration::from_millis(5));
        std::fs::write(root.join("a.bin"), b"9876543210").unwrap();
        assert!(matches!(
            read_content_chunk(&service, "a.bin", 4, 4, Some(&first.version)),
            Err(FsAdapterFailure::Workspace {
                code: "conflict",
                ..
            })
        ));
        let _ = std::fs::remove_dir_all(base);
    }
}

#[cfg(test)]
mod remote_content_tests {
    use super::{remote_file_content, MAX_CONTENT_CHUNK};
    use axum::http::StatusCode;
    use serde_json::{json, Value};
    use std::sync::Arc;

    /// A remote core serving one file. \`changes_after\` chunks in, the file is
    /// rewritten (a new version).
    fn remote(
        media_type: &'static str,
        size: u64,
        changes_after: Option<usize>,
    ) -> Arc<crate::hub::HubManager> {
        use base64::Engine;
        let hub = crate::hub::HubManager::new(1);
        let mut ws = hub.connect_for_test("a", &["fs.content.v1"]);
        let served = hub.clone();
        tokio::spawn(async move {
            let mut reads = 0;
            while let Some(text) = ws.recv().await {
                let request: Value = serde_json::from_str(&text).unwrap();
                let version = if changes_after.is_some_and(|after| reads >= after) {
                    "v2"
                } else {
                    "v1"
                };
                reads += 1;
                let reply = if request["expectedVersion"]
                    .as_str()
                    .is_some_and(|expected| expected != version)
                {
                    json!({"type": "fs.error", "requestId": request["requestId"], "workspaceId": "w",
                           "path": request["path"], "code": "conflict", "message": "changed"})
                } else {
                    let offset = request["offset"].as_u64().unwrap();
                    let end = (offset + request["length"].as_u64().unwrap()).min(size);
                    let data: Vec<u8> = (offset..end.max(offset))
                        .map(|at| (at % 251) as u8)
                        .collect();
                    json!({"type": "fs.content.chunk", "requestId": request["requestId"], "workspaceId": "w",
                           "path": "dir/pic", "offset": offset, "size": size, "version": version,
                           "mediaType": media_type, "eof": end >= size,
                           "data": base64::engine::general_purpose::STANDARD.encode(&data)})
                };
                served.relay_workspace_message_for_test("a", reply);
            }
        });
        hub
    }

    async fn get(
        hub: &Arc<crate::hub::HubManager>,
        range: Option<&str>,
    ) -> (StatusCode, axum::http::HeaderMap, Result<Vec<u8>, String>) {
        let workspace = crate::hub::workspace::qualify("a", "w");
        let response = remote_file_content(
            hub.clone(),
            "a",
            &workspace,
            "dir/pic",
            range.map(str::to_string),
            false,
        )
        .await;
        let (parts, body) = response.into_parts();
        let body = axum::body::to_bytes(body, usize::MAX)
            .await
            .map(|bytes| bytes.to_vec())
            .map_err(|error| error.to_string());
        (parts.status, parts.headers, body)
    }

    fn bytes(range: std::ops::Range<u64>) -> Vec<u8> {
        range.map(|at| (at % 251) as u8).collect()
    }

    #[tokio::test]
    async fn remote_files_stream_by_chunk_bounded_and_pinned_to_one_version() {
        let size = 2 * MAX_CONTENT_CHUNK + 10;
        let hub = remote("image/png", size, None);
        let (status, headers, body) = get(&hub, None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["content-length"], size.to_string());
        assert!(headers.get("content-disposition").is_none());
        assert_eq!(body.unwrap(), bytes(0..size));

        // A range across a chunk boundary, and a suffix range.
        let (status, headers, body) = get(&hub, Some("bytes=1048570-1048580")).await;
        assert_eq!(status, StatusCode::PARTIAL_CONTENT);
        assert_eq!(
            headers["content-range"],
            format!("bytes 1048570-1048580/{size}")
        );
        assert_eq!(body.unwrap(), bytes(1048570..1048581));
        let (_, _, body) = get(&hub, Some("bytes=-4")).await;
        assert_eq!(body.unwrap(), bytes(size - 4..size));
        assert_eq!(
            get(&hub, Some("bytes=99999999-")).await.0,
            StatusCode::RANGE_NOT_SATISFIABLE
        );

        // A file rewritten mid-read ends the body early, never a mixed file.
        let (status, _, body) = get(&remote("image/png", size, Some(1)), None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.is_err());

        // Over the cap, and active content.
        assert_eq!(
            get(&remote("video/mp4", 300 << 20, None), None).await.0,
            StatusCode::PAYLOAD_TOO_LARGE
        );
        let (_, headers, _) = get(&remote("image/svg+xml", 10, None), None).await;
        assert_eq!(
            headers["content-disposition"],
            "attachment; filename=\"pic\""
        );
        assert!(headers["content-security-policy"]
            .to_str()
            .unwrap()
            .starts_with("sandbox"));
    }

    #[tokio::test]
    async fn an_unreachable_host_is_503_and_no_local_file_is_read() {
        // A same-named local file must not be what answers.
        let hub = crate::hub::HubManager::new(1);
        let (status, _, body) = get(&hub, None).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body.unwrap(), b"Remote unavailable; no local file was read");
        // Connected, but without the capability.
        let hub = crate::hub::HubManager::new(1);
        let _ws = hub.connect_for_test("a", &["fs.read"]);
        assert_eq!(get(&hub, None).await.0, StatusCode::SERVICE_UNAVAILABLE);
    }
}
