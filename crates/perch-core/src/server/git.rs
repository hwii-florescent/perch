//! `git.*` arm bodies, the `spawn_git_*` functions, and the git error
//! mappers. Pure move from `server.rs` — see the refactor plan's Phase 3.
//! No logic changed.
//!
//! `route_git_review_request` (federated routing, shared with review.rs's
//! still-unmoved arms) and `wall_clock_millis` (used well beyond git) stay
//! in `mod.rs` as cross-domain infrastructure; this module calls them via
//! `super::`.

use super::*;

/// Resolve a durable local workspace for a Git operation. Git callers never
/// receive a root path from the client: the DB row is authoritative and the
/// target canonicalizes that row before opening a subprocess.
fn git_workspace_target(app: &AppState, workspace_id: &str) -> Result<WorkspaceTarget, String> {
    let workspace = super::session::resolve_tool_workspace(app, workspace_id)
        .map_err(|error| format!("workspace {workspace_id:?} is unavailable: {error}"))?;
    if workspace.host_id != "local" {
        return Err(format!(
            "Git access is not available on workspace host {}",
            workspace.host_id
        ));
    }
    WorkspaceTarget::new(workspace.id, workspace.path)
        .map_err(|error| format!("workspace {workspace_id:?} is not a valid Git target: {error}"))
}

pub(super) fn git_error_response(request_id: String, error: GitError) -> ServerMessage {
    let code = match error {
        GitError::InvalidTarget(_) | GitError::InvalidPath(_) => "invalid_target",
        GitError::CommandFailed { .. } => "git_command_failed",
        GitError::TimedOut => "git_timeout",
        GitError::OutputLimit => "git_output_limit",
        GitError::InvalidRef(_) => "invalid_ref",
        GitError::InvalidPatch(_) => "invalid_patch",
        GitError::NoStagedChanges => "no_staged_changes",
        GitError::ConfirmationRequired => "confirmation_required",
        GitError::ConfirmationMismatch(_) => "confirmation_mismatch",
        GitError::Io(_) => "git_io_error",
        GitError::Parse(_) => "git_parse_error",
    };
    request_error(
        Some(request_id),
        Some(code.to_string()),
        error.to_string(),
        false,
    )
}

fn git_workspace_error(request_id: String, message: String) -> ServerMessage {
    request_error(
        Some(request_id),
        Some("workspace_unavailable".to_string()),
        message,
        false,
    )
}

/// Resolve `workspace_id` to a `WorkspaceTarget`, or send a
/// `git_workspace_error` reply and return `None`. This is the
/// `git_workspace_target(&app, &workspace_id)` resolve-or-send-error prelude
/// used at the top of every git.* arm; callers keep the original
/// `let target = match ... { Some(target) => target, None => return };`
/// shape.
pub(super) fn resolve_git_target_or_fail(
    app: &AppState,
    workspace_id: &str,
    request_id: &str,
    out_tx: &Outbox,
) -> Option<WorkspaceTarget> {
    match git_workspace_target(app, workspace_id) {
        Ok(target) => Some(target),
        Err(message) => {
            let _ = out_tx.send(git_workspace_error(request_id.to_string(), message));
            None
        }
    }
}

fn spawn_git_status(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    session_id: Option<String>,
    include_ignored: bool,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        match app
            .git
            .status(&target, source_control::StatusOptions { include_ignored })
            .await
        {
            Ok(status) => {
                let last_agent_turn =
                    agent_history::last_agent_turn(&app, &workspace_id, session_id.as_deref());
                let _ = out_tx.send(ServerMessage::GitStatusResult {
                    request_id,
                    workspace_id,
                    status,
                    last_agent_turn,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

fn spawn_git_refs(state: &Arc<ConnState>, request_id: String, workspace_id: String) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        match app.git.branch_refs(&target).await {
            Ok(refs) => {
                let _ = out_tx.send(ServerMessage::GitRefsResult {
                    request_id,
                    workspace_id,
                    refs,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

#[allow(clippy::too_many_arguments)]
fn spawn_git_diff(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    target: crate::source_control::DiffTarget,
    include_untracked: bool,
    ignore_whitespace: bool,
    context_lines: Option<u32>,
    (path, old_path): (Option<String>, Option<String>),
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let workspace_target =
            match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
                Some(target) => target,
                None => return,
            };
        let options = DiffOptions {
            target,
            include_untracked,
            ignore_whitespace,
            context_lines: context_lines.unwrap_or(3),
            path,
            old_path,
        };
        match app.git.diff(&workspace_target, options).await {
            Ok(diff) => {
                let mut source_revisions = BTreeMap::new();
                // A file listed without its patch has its revisions read when its patch is.
                for file in diff
                    .files
                    .iter()
                    .filter(|file| !file.deferred && !file.too_large && !file.is_binary)
                {
                    if let Some(path) = file.old_path.as_deref() {
                        if let Ok(source) = app
                            .git
                            .review_source(&workspace_target, &diff.target, path, "old")
                            .await
                        {
                            source_revisions.insert(format!("{path}:old"), source.revision);
                        }
                    }
                    if let Some(path) = file.new_path.as_deref() {
                        if let Ok(source) = app
                            .git
                            .review_source(&workspace_target, &diff.target, path, "new")
                            .await
                        {
                            source_revisions.insert(format!("{path}:new"), source.revision);
                        }
                    }
                }
                let source_revisions = (!source_revisions.is_empty()).then_some(source_revisions);
                // A comparison listed without patches still has a revision: its list's.
                let listed = diff.files.iter().any(|file| file.deferred);
                let source_revision = match (&source_revisions, listed) {
                    (Some(revisions), _) => serde_json::to_vec(revisions).ok(),
                    (None, true) => serde_json::to_vec(&diff.files).ok(),
                    (None, false) => None,
                }
                .map(|encoded| {
                    let digest = Sha256::digest(encoded);
                    digest.iter().map(|byte| format!("{byte:02x}")).collect()
                });
                let _ = out_tx.send(ServerMessage::GitDiffResult {
                    request_id,
                    workspace_id,
                    target: diff.target,
                    files: diff.files,
                    hunk_count: diff.hunk_count,
                    truncated: diff.truncated,
                    source_revision,
                    source_revisions,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

const GIT_PREVIEW_TTL_MS: i64 = 60_000;

fn git_operation_name(operation: source_control::DestructiveOperation) -> String {
    match operation {
        source_control::DestructiveOperation::Commit => "commit".to_string(),
        source_control::DestructiveOperation::Discard(mode) => {
            format!(
                "discard:{}",
                serde_json::to_string(&mode).unwrap_or_default()
            )
        }
    }
}

fn git_preview_wire(
    preview_id: String,
    operation: String,
    workspace_id: String,
    paths: Vec<String>,
    status: source_control::GitStatus,
    message: Option<String>,
    expires_at: i64,
) -> crate::protocol::GitPreviewReceipt {
    crate::protocol::GitPreviewReceipt {
        preview_id,
        operation,
        workspace_id,
        paths,
        status,
        message,
        expires_at,
    }
}

fn send_git_action_error(out_tx: &Outbox, request_id: String, message: impl Into<String>) {
    fail(out_tx, request_id, "git_action_failed", message, false);
}

fn spawn_git_path_action(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    paths: Option<Vec<String>>,
    patch: Option<String>,
    stage: bool,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        let result = match (paths, patch) {
            (Some(paths), None) if !paths.is_empty() => {
                if stage {
                    app.git.stage_paths(&target, &paths).await
                } else {
                    app.git.unstage_paths(&target, &paths).await
                }
            }
            (None, Some(patch)) if !patch.is_empty() => {
                if stage {
                    app.git.stage_patch(&target, &patch).await
                } else {
                    app.git.unstage_patch(&target, &patch).await
                }
            }
            _ => Err(GitError::InvalidPatch(
                "exactly one non-empty paths or patch value is required".to_string(),
            )),
        };
        match result {
            Ok(receipt) => {
                let _ = out_tx.send(ServerMessage::GitActionResult {
                    request_id,
                    workspace_id,
                    receipt,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

fn spawn_git_discard_preview(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    mode: DiscardMode,
    paths: Vec<String>,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        match app.git.preview_discard(&target, mode, &paths).await {
            Ok(preview) => {
                let preview_id = Uuid::new_v4().to_string();
                let expires_at = wall_clock_millis().saturating_add(GIT_PREVIEW_TTL_MS);
                let operation = git_operation_name(preview.operation);
                let paths_json = match serde_json::to_string(&preview.paths) {
                    Ok(json) => json,
                    Err(error) => {
                        send_git_action_error(&out_tx, request_id, error.to_string());
                        return;
                    }
                };
                if let Err(error) = app.db.insert_git_preview(
                    &preview_id,
                    &operation,
                    &workspace_id,
                    &paths_json,
                    &preview.status_fingerprint,
                    None,
                    None,
                    expires_at,
                ) {
                    send_git_action_error(&out_tx, request_id, error.to_string());
                    return;
                }
                let wire = git_preview_wire(
                    preview_id,
                    operation,
                    workspace_id,
                    preview.paths,
                    preview.status,
                    None,
                    expires_at,
                );
                let _ = out_tx.send(ServerMessage::GitPreviewResult {
                    request_id,
                    preview: wire,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

fn spawn_git_discard(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    preview_id: String,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        let Some(row) =
            (match app
                .db
                .consume_git_preview(&preview_id, &workspace_id, wall_clock_millis())
            {
                Ok(row) => row,
                Err(error) => {
                    send_git_action_error(&out_tx, request_id, error.to_string());
                    return;
                }
            })
        else {
            send_git_action_error(
                &out_tx,
                request_id,
                "preview is unknown, expired, consumed, or belongs to another workspace",
            );
            return;
        };
        let Some(mode) = row
            .operation
            .strip_prefix("discard:")
            .and_then(parse_discard_mode)
        else {
            send_git_action_error(&out_tx, request_id, "preview is not a discard operation");
            return;
        };
        let paths: Vec<String> = match serde_json::from_str(&row.paths_json) {
            Ok(paths) => paths,
            Err(error) => {
                send_git_action_error(&out_tx, request_id, error.to_string());
                return;
            }
        };
        let confirmation = ActionConfirmation::from_verified_parts(
            workspace_id.clone(),
            source_control::DestructiveOperation::Discard(mode),
            paths,
            row.status_fingerprint,
            row.message_digest,
        );
        match app.git.discard(&target, confirmation).await {
            Ok(receipt) => {
                let _ = out_tx.send(ServerMessage::GitActionResult {
                    request_id,
                    workspace_id,
                    receipt,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

fn parse_discard_mode(value: &str) -> Option<DiscardMode> {
    serde_json::from_str(value).ok()
}

fn spawn_git_commit_preview(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    message: String,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        match app.git.preview_commit(&target, &message).await {
            Ok(preview) => {
                let preview_id = Uuid::new_v4().to_string();
                let expires_at = wall_clock_millis().saturating_add(GIT_PREVIEW_TTL_MS);
                let operation = git_operation_name(preview.preview.operation);
                let paths_json = match serde_json::to_string(&preview.preview.paths) {
                    Ok(json) => json,
                    Err(error) => {
                        send_git_action_error(&out_tx, request_id, error.to_string());
                        return;
                    }
                };
                if let Err(error) = app.db.insert_git_preview(
                    &preview_id,
                    &operation,
                    &workspace_id,
                    &paths_json,
                    &preview.preview.status_fingerprint,
                    preview.preview.message_digest.as_deref(),
                    Some(&preview.message),
                    expires_at,
                ) {
                    send_git_action_error(&out_tx, request_id, error.to_string());
                    return;
                }
                let wire = git_preview_wire(
                    preview_id,
                    operation,
                    workspace_id,
                    preview.preview.paths,
                    preview.preview.status,
                    Some(preview.message),
                    expires_at,
                );
                let _ = out_tx.send(ServerMessage::GitPreviewResult {
                    request_id,
                    preview: wire,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

fn spawn_git_commit(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    preview_id: String,
    message: String,
) {
    let app = state.app.clone();
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let target = match resolve_git_target_or_fail(&app, &workspace_id, &request_id, &out_tx) {
            Some(target) => target,
            None => return,
        };
        let Some(row) =
            (match app
                .db
                .consume_git_preview(&preview_id, &workspace_id, wall_clock_millis())
            {
                Ok(row) => row,
                Err(error) => {
                    send_git_action_error(&out_tx, request_id, error.to_string());
                    return;
                }
            })
        else {
            send_git_action_error(
                &out_tx,
                request_id,
                "preview is unknown, expired, consumed, or belongs to another workspace",
            );
            return;
        };
        if row.operation != "commit" {
            send_git_action_error(&out_tx, request_id, "preview is not a commit operation");
            return;
        }
        if row.message.as_deref() != Some(message.as_str()) {
            send_git_action_error(
                &out_tx,
                request_id,
                "commit message differs from the preview",
            );
            return;
        }
        let paths: Vec<String> = match serde_json::from_str(&row.paths_json) {
            Ok(paths) => paths,
            Err(error) => {
                send_git_action_error(&out_tx, request_id, error.to_string());
                return;
            }
        };
        let confirmation = ActionConfirmation::from_verified_parts(
            workspace_id.clone(),
            source_control::DestructiveOperation::Commit,
            paths,
            row.status_fingerprint,
            row.message_digest,
        );
        match app
            .git
            .commit(
                &target,
                CommitRequest {
                    message,
                    confirmation,
                },
            )
            .await
        {
            Ok(receipt) => {
                let _ = out_tx.send(ServerMessage::GitActionResult {
                    request_id,
                    workspace_id,
                    receipt,
                });
            }
            Err(error) => {
                let _ = out_tx.send(git_error_response(request_id, error));
            }
        }
    });
}

pub(super) fn handle_git_status(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    session_id: Option<String>,
    host_id: Option<String>,
    include_ignored: bool,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_status(state, request_id, workspace_id, session_id, include_ignored);
}

pub(super) fn handle_git_refs(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_refs(state, request_id, workspace_id);
}

#[allow(clippy::too_many_arguments)]
pub(super) fn handle_git_diff(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    target: source_control::DiffTarget,
    include_untracked: bool,
    ignore_whitespace: bool,
    context_lines: Option<u32>,
    (path, old_path): (Option<String>, Option<String>),
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_diff(
        state,
        request_id,
        workspace_id,
        target,
        include_untracked,
        ignore_whitespace,
        context_lines,
        (path, old_path),
    );
}

pub(super) fn handle_git_stage(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    paths: Option<Vec<String>>,
    patch: Option<String>,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_path_action(state, request_id, workspace_id, paths, patch, true);
}

pub(super) fn handle_git_unstage(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    paths: Option<Vec<String>>,
    patch: Option<String>,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_path_action(state, request_id, workspace_id, paths, patch, false);
}

pub(super) fn handle_git_discard_preview(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    mode: DiscardMode,
    paths: Vec<String>,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_discard_preview(state, request_id, workspace_id, mode, paths);
}

pub(super) fn handle_git_discard(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    preview_id: String,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_discard(state, request_id, workspace_id, preview_id);
}

pub(super) fn handle_git_commit_preview(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    message: String,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_commit_preview(state, request_id, workspace_id, message);
}

#[allow(clippy::too_many_arguments)]
pub(super) fn handle_git_commit(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    workspace_id: String,
    host_id: Option<String>,
    preview_id: String,
    message: String,
) {
    if route_git_review_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    spawn_git_commit(state, request_id, workspace_id, preview_id, message);
}

/// Largest picture side the review reads (`GET git-blob`), the Git output bound's default: past it the picture is
/// not shown (`side_bytes` holds both sides to that bound).
const MAX_BLOB_BYTES: usize = 4 * 1024 * 1024;

/// `GET {base}git-blob?workspaceId=&target=&path=&side=`: one side (`old` or `new`) of a changed picture in a
/// comparison (`target`, the `DiffTarget` as JSON), read where the review reads that side's text. Only PNG, JPEG,
/// GIF, WebP and SVG are served, with the workspace-file headers (`fs::content_response`: CSP sandbox, nosniff,
/// same-origin), so an SVG never runs as the app. A remote workspace's pictures are not read (501).
// ponytail: local workspaces only; a remote one needs the hub to relay this read as it relays `workspace-file`.
pub(super) async fn blob_content(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(app): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> axum::response::Response {
    if let Err(status) = super::authorize_request(&app, &peer, &headers, &params) {
        return (status, "device access denied").into_response();
    }
    let (Some(workspace_id), Some(path), Some(side), Some(target)) = (
        params.get("workspaceId"),
        params.get("path"),
        params.get("side"),
        params.get("target"),
    ) else {
        return (
            StatusCode::BAD_REQUEST,
            "workspaceId, target, path and side are required",
        )
            .into_response();
    };
    let Some(media_type) = source_control::image_type(path) else {
        return (
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "not a picture the review shows",
        )
            .into_response();
    };
    if !matches!(side.as_str(), "old" | "new") {
        return (StatusCode::BAD_REQUEST, "side is old or new").into_response();
    }
    let Ok(diff_target) = serde_json::from_str::<source_control::DiffTarget>(target) else {
        return (StatusCode::BAD_REQUEST, "target is not a comparison").into_response();
    };
    if !matches!(crate::hub::workspace::split(workspace_id), Ok(None)) {
        return (
            StatusCode::NOT_IMPLEMENTED,
            "Pictures of a remote workspace's changes are not shown yet",
        )
            .into_response();
    }
    let workspace = match git_workspace_target(&app, workspace_id) {
        Ok(workspace) => workspace,
        Err(_) => return (StatusCode::NOT_FOUND, "no such local workspace").into_response(),
    };
    match app
        .git
        .side_bytes(&workspace, &diff_target, path, side, MAX_BLOB_BYTES)
        .await
    {
        Ok(bytes) => {
            let name = path.rsplit('/').next().unwrap_or(path);
            super::fs::content_response(Some(media_type), name, false, None, bytes.len() as u64)
                .body(axum::body::Body::from(bytes))
                .unwrap()
        }
        Err(GitError::OutputLimit) => {
            (StatusCode::PAYLOAD_TOO_LARGE, "too large to show").into_response()
        }
        Err(_) => (
            StatusCode::NOT_FOUND,
            "this side of the file could not be read",
        )
            .into_response(),
    }
}
