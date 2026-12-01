//! `project.*`/`workspace.*`/`worktree.*` arm bodies, plus the
//! foundation snapshot/focus/wire-mapper helpers they share. Pure move
//! from `server.rs` — see the refactor plan's Phase 3. No logic changed.
//!
//! `effective_focus` is pub(super): the still-resident
//! `foundation_focus_tests` module calls it directly. `broadcast_foundation`,
//! `fail`/`request_error`, and `route_git_review_request` stay in mod.rs —
//! they're shared with the agent-lifecycle background task and other
//! not-yet-extracted domains — and are reached here via `super::`.

use super::*;

/// Allocate a metadata revision. Callers must hold `foundation_lock` while
/// mutating the DB, allocating this value, and publishing the corresponding
/// event/snapshot; keeping the lock outside this helper makes nested snapshot
/// builders safe.
fn next_snapshot_revision_locked(app: &AppState) -> u64 {
    app.snapshot_revision
        .fetch_add(1, std::sync::atomic::Ordering::SeqCst)
        + 1
}

/// Tell every client `project_id` (local) is gone. Callers hold `foundation_lock`.
pub(super) fn publish_project_deleted(app: &AppState, project_id: String) {
    let revision = next_snapshot_revision_locked(app);
    broadcast_foundation(
        app,
        ServerMessage::ProjectDeleted {
            request_id: None,
            project_id,
            host_id: "local".to_string(),
            snapshot_epoch: app.snapshot_epoch.clone(),
            snapshot_revision: revision,
        },
    );
}

/// Broadcast a project and one of its workspaces at a single revision.
/// Callers hold `foundation_lock`.
pub(super) fn publish_project_pair(
    app: &AppState,
    project: crate::db::ProjectRow,
    workspace: crate::db::WorkspaceRow,
) {
    let revision = next_snapshot_revision_locked(app);
    if listed(app, &project) {
        broadcast_foundation(
            app,
            ServerMessage::ProjectUpdated {
                request_id: None,
                project: project_to_wire(project),
                snapshot_epoch: app.snapshot_epoch.clone(),
                snapshot_revision: revision,
            },
        );
    }
    broadcast_foundation(
        app,
        ServerMessage::WorkspaceUpdated {
            request_id: None,
            workspace: workspace_to_wire(workspace),
            snapshot_epoch: app.snapshot_epoch.clone(),
            snapshot_revision: revision,
        },
    );
}

/// The local Project `project_id` if it is one a client lists: the Bots Project is not renamed or focused as
/// an ordinary Project.
fn listed_local_project(app: &AppState, project_id: &str) -> Option<crate::db::ProjectRow> {
    local_project(app, project_id).filter(|project| listed(app, project))
}

/// Whether `project` is one a client lists. The Bots Project, which holds only bots' homes, is not
/// (DECISIONS 2026-11-26): no Project list, picker or sidebar section shows it, and a bot's lead is
/// shown in the sidebar's Bots group by the bot it leads (`SessionSummary::bot_name`).
pub(super) fn listed(app: &AppState, project: &crate::db::ProjectRow) -> bool {
    !super::bots::is_bots_project(app, project)
}

/// Whether `workspace` is in a Project a client lists ([`listed`]). A bot's home is not: no ordinary focus, Run or
/// session goes there (DECISIONS 2026-11-26); its chat attaches to its lead by session, not by Workspace.
pub(super) fn in_listed_project(app: &AppState, workspace: &crate::db::WorkspaceRow) -> bool {
    app.db
        .get_project(&workspace.project_id)
        .ok()
        .flatten()
        .is_some_and(|project| listed(app, &project))
}

pub(super) fn project_to_wire(row: crate::db::ProjectRow) -> ProjectSummary {
    ProjectSummary {
        quickchat: super::session::is_quickchat_project(&row),
        id: row.id,
        host_id: row.host_id,
        name: row.name,
        path: row.path,
        repo_path: row.repo_path,
        default_branch: row.default_branch,
        favorite: row.favorite,
        settings: row
            .settings
            .and_then(|settings| serde_json::from_str(&settings).ok()),
        created_at: row.created_at,
        updated_at: row.updated_at,
    }
}

fn workspace_to_wire(row: crate::db::WorkspaceRow) -> WorkspaceSummary {
    WorkspaceSummary {
        id: row.id,
        project_id: row.project_id,
        host_id: row.host_id,
        path: row.path,
        name: row.name,
        branch: row.branch,
        base_branch: row.base_branch,
        dirty: row.dirty,
        start_snapshot: row.start_snapshot,
        parent_workspace_id: row.parent_workspace_id,
        pinned: row.pinned,
        hidden: row.hidden,
        state: match row.state.as_str() {
            "sleeping" => WorkspaceState::Sleeping,
            "archived" => WorkspaceState::Archived,
            _ => WorkspaceState::Active,
        },
        created_at: row.created_at,
        updated_at: row.updated_at,
    }
}

fn current_snapshot_revision_locked(app: &AppState) -> u64 {
    app.snapshot_revision
        .load(std::sync::atomic::Ordering::SeqCst)
}

/// Foundation requests never fall through to a local DB when a caller names
/// another host. Direct hosts have no project metadata service in this slice;
/// a later remote-capability path can replace this explicit refusal.
fn reject_non_local_foundation_host(
    host_id: Option<&str>,
    request_id: &str,
) -> Option<ServerMessage> {
    let host_id = host_id.unwrap_or("local").trim();
    if host_id.is_empty() || host_id == "local" {
        None
    } else {
        Some(request_error(
            Some(request_id.to_string()),
            Some("unsupported_remote".to_string()),
            format!("project/workspace metadata is not available on host {host_id}"),
            false,
        ))
    }
}

fn local_project(app: &AppState, project_id: &str) -> Option<crate::db::ProjectRow> {
    app.db
        .get_project(project_id)
        .ok()
        .flatten()
        .filter(|project| project.host_id == "local")
}

fn local_workspace(app: &AppState, workspace_id: &str) -> Option<crate::db::WorkspaceRow> {
    app.db
        .get_workspace(workspace_id)
        .ok()
        .flatten()
        .filter(|workspace| workspace.host_id == "local")
}

/// Build a workspace snapshot while `foundation_lock` is held. The DB's
/// persisted focus is only the fallback for a connection that has not
/// navigated yet; an established connection's local focus wins so one client
/// cannot steal another client's selection.
fn workspace_snapshot_locked(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: Option<String>,
) -> ServerMessage {
    if let Some(project_id) = project_id.as_deref() {
        let Some(project) = local_project(&state.app, project_id) else {
            return request_error(
                Some(request_id),
                Some("project_not_found".to_string()),
                "project is not present on the local host",
                false,
            );
        };
        if project.archived {
            return request_error(
                Some(request_id),
                Some("project_archived".to_string()),
                "project is archived",
                false,
            );
        }
    }
    match state
        .app
        .db
        .workspace_snapshot("local", project_id.as_deref())
    {
        Ok((projects, workspaces, active_project_id, active_workspace_id)) => {
            // Focus is chosen among the Projects a client lists: never the Bots Project.
            let projects: Vec<_> = projects
                .into_iter()
                .filter(|project| listed(&state.app, project))
                .collect();
            let connection_project_id = state.active_project_id.lock().unwrap().clone();
            let connection_workspace_id = state.active_workspace_id.lock().unwrap().clone();
            let (active_project_id, active_workspace_id) = effective_focus(
                &projects,
                &workspaces,
                connection_project_id.as_deref(),
                connection_workspace_id.as_deref(),
                active_project_id.as_deref(),
                active_workspace_id.as_deref(),
            );
            ServerMessage::WorkspaceSnapshot {
                request_id,
                host_id: "local".to_string(),
                snapshot_epoch: state.app.snapshot_epoch.clone(),
                snapshot_revision: current_snapshot_revision_locked(&state.app),
                projects: projects.into_iter().map(project_to_wire).collect(),
                workspaces: workspaces.into_iter().map(workspace_to_wire).collect(),
                active_project_id,
                active_workspace_id,
                created_project_id: None,
                created_workspace_id: None,
            }
        }
        Err(err) => request_error(
            Some(request_id),
            Some("workspace_snapshot_failed".to_string()),
            format!("workspace.snapshot failed: {err}"),
            true,
        ),
    }
}

/// Send a snapshot to one connection while `foundation_lock` is held. Focus
/// replies are intentionally unicast; metadata row events use
/// `broadcast_foundation` and reach the other clients without changing their
/// connection-local focus.
fn send_workspace_snapshot_locked(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: Option<String>,
) {
    let message = workspace_snapshot_locked(state, request_id, project_id);
    let _ = state.out_tx.send(message);
}

fn send_workspace_snapshot(state: &Arc<ConnState>, request_id: String, project_id: Option<String>) {
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    send_workspace_snapshot_locked(state, request_id, project_id);
}

/// Hub-routing preamble shared by the request-correlated `worktree.*` family.
/// Registers a single-shot unicast slot keyed by `requestId` (so the remote's
/// one reply reaches only the connection that asked) and forwards the
/// host-stripped request. Returns `true` when the message was routed — the
/// caller must return immediately in that case.
fn route_worktree_request(
    state: &Arc<ConnState>,
    host_id: Option<&str>,
    request_id: &str,
    raw_text: &str,
) -> bool {
    let target = host_id.unwrap_or("local");
    if target == "local" || target.is_empty() {
        return false;
    }
    state.app.hub.register_unicast(
        PendingKey::Worktree(request_id.to_string()),
        state.conn_id.clone(),
        state.out_tx.clone(),
    );
    forward_or_fail(&state.app.hub, &state.out_tx, target, &for_remote(raw_text));
    true
}

/// A worktree request as a remote host is asked it: without `hostId`, and without `runSetup` or `setupFolder`, as
/// a setup command runs only on this computer.
fn for_remote(raw_text: &str) -> String {
    match serde_json::from_str::<serde_json::Value>(raw_text) {
        Ok(serde_json::Value::Object(mut map)) => {
            map.remove("hostId");
            map.remove("runSetup");
            map.remove("setupFolder");
            serde_json::to_string(&map).unwrap_or_else(|_| raw_text.to_string())
        }
        _ => raw_text.to_string(),
    }
}

/// Choose a coherent active project/workspace pair from one connection's
/// local focus, then the persisted seed. Rows may have changed between two
/// requests (for example, another client archived the selected project), so
/// neither stored pair is trusted until both ids are present and active in the
/// snapshot being built.
pub(super) fn effective_focus(
    projects: &[crate::db::ProjectRow],
    workspaces: &[crate::db::WorkspaceRow],
    connection_project_id: Option<&str>,
    connection_workspace_id: Option<&str>,
    persisted_project_id: Option<&str>,
    persisted_workspace_id: Option<&str>,
) -> (Option<String>, Option<String>) {
    let project_is_active = |project_id: &str| {
        projects
            .iter()
            .any(|project| project.id == project_id && !project.archived)
    };
    let workspace_is_active_for = |project_id: &str, workspace_id: &str| {
        workspaces.iter().any(|workspace| {
            workspace.id == workspace_id
                && workspace.project_id == project_id
                && workspace.state != "archived"
        })
    };
    let choose_for_project = |project_id: &str, preferred_workspace_id: Option<&str>| {
        if !project_is_active(project_id) {
            return None;
        }
        let workspace_id = preferred_workspace_id
            .filter(|workspace_id| workspace_is_active_for(project_id, workspace_id))
            .map(str::to_string)
            .or_else(|| {
                workspaces
                    .iter()
                    .find(|workspace| {
                        workspace.project_id == project_id && workspace.state != "archived"
                    })
                    .map(|workspace| workspace.id.clone())
            })?;
        Some((project_id.to_string(), workspace_id))
    };

    // A connection's own selection always wins over the persisted default,
    // but only while it still names a visible active pair.
    if let (Some(project_id), Some(workspace_id)) = (connection_project_id, connection_workspace_id)
    {
        if let Some(pair) = choose_for_project(project_id, Some(workspace_id)) {
            return (Some(pair.0), Some(pair.1));
        }
    }
    if let Some(project_id) = connection_project_id {
        if let Some(pair) = choose_for_project(project_id, None) {
            return (Some(pair.0), Some(pair.1));
        }
    }
    if let (Some(project_id), Some(workspace_id)) = (persisted_project_id, persisted_workspace_id) {
        if let Some(pair) = choose_for_project(project_id, Some(workspace_id)) {
            return (Some(pair.0), Some(pair.1));
        }
    }
    if let Some(project_id) = persisted_project_id {
        if let Some(pair) = choose_for_project(project_id, None) {
            return (Some(pair.0), Some(pair.1));
        }
    }
    projects
        .iter()
        .filter(|project| !project.archived)
        .find_map(|project| choose_for_project(&project.id, None))
        .map(|(project_id, workspace_id)| (Some(project_id), Some(workspace_id)))
        .unwrap_or((None, None))
}

/// Whether a stored workspace row already reflects `entry`, so registering it
/// again would write nothing. Mirrors the SQL in `create_worktree_workspace`
/// and `update_workspace_git_state`: `branch`/`base_branch` are `COALESCE`d
/// (a `None` never clears a stored value) and `dirty` is a plain overwrite.
/// Refreshing a checkout never changes its recorded or missing creation ref.
fn workspace_matches_worktree(
    row: &crate::db::WorkspaceRow,
    entry: &crate::worktree::WorktreeInfo,
) -> bool {
    let branch_current = entry.branch.is_none() || entry.branch == row.branch;
    // Only a removed checkout is archived, so one git lists again was re-created.
    branch_current && row.dirty == entry.is_dirty && row.state != "archived"
}

/// Register every checkout in `listing` as a workspace under the repo's
/// project, returning the wire rows in listing order.
///
/// `worktree.list` is a read path — opening the worktree menu must not cost a
/// write and a `WorkspaceUpdated` fan-out per checkout every time. One read of
/// the local workspaces establishes what is already registered; an entry whose
/// stored row already matches is returned from that read untouched, so an
/// unchanged listing does no writes and broadcasts nothing.
/// A checkout seen here for the first time is external (made with `git
/// worktree add` outside perch) and starts hidden, after Orca; `created`
/// names the one perch itself just made, which starts shown, as does one
/// that perch sessions already ran in. Rows that already exist keep their
/// visibility. A checkout moved with `git worktree move` is its old row
/// (same project and branch, old path no longer listed) at a new path.
pub(super) fn register_worktree_listing(
    app: &AppState,
    listing: &crate::worktree::WorktreeListing,
    created: Option<&str>,
) -> anyhow::Result<Vec<WorkspaceSummary>> {
    let created = created.map(|path| crate::db::canonical_path_for_host("local", path));
    let primary = listing
        .worktrees
        .iter()
        .find(|entry| entry.is_primary)
        .ok_or_else(|| anyhow::anyhow!("repository has no primary checkout"))?;
    let _guard = app.foundation_lock.lock().unwrap();
    let known: std::collections::HashMap<String, crate::db::WorkspaceRow> = app
        .db
        .list_workspaces("local", None)?
        .into_iter()
        .map(|row| (row.path.clone(), row))
        .collect();
    // Record the primary checkout's boundary before a child can implicitly
    // create it without a ref. Existing workspaces, including missing refs,
    // stay untouched; listing order need not put the primary checkout first.
    if !known.contains_key(&crate::db::canonical_path_for_host("local", &primary.path)) {
        app.db
            .create_project("local", &primary.path, None, primary.head.as_deref())?;
    }
    let mut session_cwds: Option<HashSet<String>> = None;
    let listed: HashSet<String> = listing
        .worktrees
        .iter()
        .map(|entry| crate::db::canonical_path_for_host("local", &entry.path))
        .collect();
    let project_id = known
        .get(&crate::db::canonical_path_for_host("local", &primary.path))
        .map(|row| row.project_id.clone());
    let mut workspaces = Vec::new();
    for entry in &listing.worktrees {
        let path = crate::db::canonical_path_for_host("local", &entry.path);
        if let Some(current) = known
            .get(&path)
            .filter(|row| workspace_matches_worktree(row, entry))
        {
            workspaces.push(workspace_to_wire(current.clone()));
            continue;
        }
        // An entry absent from `known` is registered now, so its current
        // head is the honest registration boundary — the same rule
        // `project.create` follows. Only a row that already exists keeps
        // whatever boundary it was given, including none.
        let moved = known.values().find(|row| {
            !known.contains_key(&path)
                && entry.branch.is_some()
                && row.branch == entry.branch
                && row.parent_workspace_id.is_some()
                && row.state != "archived"
                && Some(&row.project_id) == project_id.as_ref()
                && !listed.contains(&row.path)
        });
        let workspace = match moved {
            Some(row) => app.db.set_workspace_path(&row.id, &path)?,
            None => app.db.create_worktree_workspace(
                "local",
                &primary.path,
                &entry.path,
                entry.branch.as_deref(),
                None,
                entry.head.as_deref(),
            )?,
        };
        let mut workspace = app.db.update_workspace_git_state(
            &workspace.id,
            entry.branch.as_deref(),
            None,
            entry.is_dirty,
        )?;
        if workspace.state == "archived" {
            workspace = app.db.restore_workspace(&workspace.id)?;
        }
        if moved.is_none()
            && !known.contains_key(&path)
            && !entry.is_primary
            && created.as_ref() != Some(&path)
        {
            let cwds = session_cwds.get_or_insert_with(|| {
                let sessions = app.db.list_sessions().unwrap_or_default();
                sessions
                    .into_iter()
                    .map(|row| crate::db::canonical_path_for_host("local", &row.cwd))
                    .collect()
            });
            if !cwds.contains(&path) {
                workspace = app.db.set_workspace_hidden(&workspace.id, true)?;
            }
        }
        let project = app
            .db
            .get_project(&workspace.project_id)?
            .ok_or_else(|| anyhow::anyhow!("worktree project disappeared"))?;
        let revision = next_snapshot_revision_locked(app);
        broadcast_foundation(
            app,
            ServerMessage::ProjectUpdated {
                request_id: None,
                project: project_to_wire(project),
                snapshot_epoch: app.snapshot_epoch.clone(),
                snapshot_revision: revision,
            },
        );
        let workspace = workspace_to_wire(workspace);
        broadcast_foundation(
            app,
            ServerMessage::WorkspaceUpdated {
                request_id: None,
                workspace: workspace.clone(),
                snapshot_epoch: app.snapshot_epoch.clone(),
                snapshot_revision: revision,
            },
        );
        workspaces.push(workspace);
    }
    Ok(workspaces)
}

/// Find worktrees added or removed outside perch without the worktree menu
/// open (docs/reference/worktree-scan-fingerprint.md in Orca): each local
/// project's `.git/worktrees` entries and their `gitdir` paths, plus
/// `.git/HEAD`, are the fingerprint, and only a new or changed fingerprint
/// pays for `git worktree list`. HEAD makes the first pass and every branch
/// switch record the checkout's branch, which the sidebar labels it with. `seen` is the caller's
/// memory between passes. A linked worktree row whose checkout git no longer
/// lists (`git worktree remove` in a shell) is archived, like perch's own
/// delete. Checkouts a create job is still making are left to the job.
/// ponytail: a project whose own path is a linked worktree (`.git` is a
/// file) is skipped.
pub(super) async fn discover_worktrees(app: &AppState, seen: &mut HashMap<String, Vec<String>>) {
    let projects = app.db.list_projects("local", false).unwrap_or_default();
    for project in projects {
        let admin = std::path::Path::new(&project.path).join(".git/worktrees");
        // Each admin dir's `gitdir` names its checkout, so a move shows too.
        let mut names: Vec<String> = std::fs::read_dir(&admin)
            .map(|dir| {
                dir.flatten()
                    .map(|entry| {
                        let gitdir = std::fs::read_to_string(entry.path().join("gitdir"));
                        format!(
                            "{:?} {}",
                            entry.file_name(),
                            gitdir.unwrap_or_default().trim()
                        )
                    })
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names.push(
            std::fs::read_to_string(std::path::Path::new(&project.path).join(".git/HEAD"))
                .unwrap_or_default(),
        );
        if seen.get(&project.path) == Some(&names) {
            continue;
        }
        seen.insert(project.path.clone(), names);
        let mut listing = match crate::worktree::list(&project.path).await {
            Ok(listing) => listing,
            Err(error) => {
                tracing::debug!(path = %project.path, %error, "worktree discovery skipped");
                continue;
            }
        };
        let busy = worktree_jobs::busy_paths(app);
        listing
            .worktrees
            .retain(|entry| !busy.contains(&entry.path));
        if let Err(error) = register_worktree_listing(app, &listing, None) {
            tracing::warn!(path = %project.path, %error, "could not register discovered worktrees");
            continue;
        }
        let listed: HashSet<String> = listing
            .worktrees
            .iter()
            .map(|entry| crate::db::canonical_path_for_host("local", &entry.path))
            .chain(
                busy.iter()
                    .map(|path| crate::db::canonical_path_for_host("local", path)),
            )
            .collect();
        let _guard = app.foundation_lock.lock().unwrap();
        let rows = app
            .db
            .list_workspaces("local", Some(&project.id))
            .unwrap_or_default();
        for row in rows {
            if row.parent_workspace_id.is_none()
                || row.state == "archived"
                || listed.contains(&row.path)
            {
                continue;
            }
            match app.db.archive_workspace_for_path("local", &row.path) {
                Ok(Some(row)) => publish_workspace_locked(app, None, workspace_to_wire(row)),
                Ok(None) => {}
                Err(error) => {
                    tracing::warn!(path = %row.path, %error, "could not archive a removed worktree")
                }
            }
        }
    }
}

pub(super) fn handle_worktree_list(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    host_id: Option<String>,
    repo_path: String,
) {
    if route_worktree_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    let out_tx = state.out_tx.clone();
    let app = state.app.clone();
    tokio::spawn(async move {
        match crate::worktree::list(&repo_path).await {
            Ok(listing) => {
                let (base_ref, refs) = crate::worktree::picker_refs(&repo_path).await;
                // Registration is a side effect of a read. Git already told us
                // what the checkouts are, so a DB failure here must not blank
                // the worktree menu — log it and still answer the listing.
                if let Err(error) = register_worktree_listing(&app, &listing, None) {
                    tracing::warn!(%repo_path, %error, "could not register worktree checkouts");
                }
                let _ = out_tx.send(ServerMessage::WorktreeListResult {
                    request_id,
                    host_id: "local".to_string(),
                    repo_path,
                    default_root: listing.default_root,
                    base_ref,
                    refs,
                    worktrees: listing
                        .worktrees
                        .into_iter()
                        .map(|w| WorktreeEntry {
                            path: w.path,
                            branch: w.branch,
                            head: w.head,
                            is_primary: w.is_primary,
                            is_dirty: w.is_dirty,
                        })
                        .collect(),
                });
            }
            Err(message) => {
                let _ = out_tx.send(ServerMessage::WorktreeError {
                    request_id,
                    host_id: "local".to_string(),
                    message,
                    dirty: false,
                });
            }
        }
    });
}

/// Register a freshly created checkout as a workspace of its repo's project
/// and, when asked, nest it under `parent` (`workspace.nest` rules).
pub(super) async fn register_created(
    app: &AppState,
    repo_path: &str,
    created: &str,
    parent: Option<&str>,
) -> anyhow::Result<WorkspaceSummary> {
    let listing = crate::worktree::list(repo_path)
        .await
        .map_err(anyhow::Error::msg)?;
    let workspaces = register_worktree_listing(app, &listing, Some(created))?;
    let canonical = crate::db::canonical_path_for_host("local", created);
    let mut workspace = workspaces
        .into_iter()
        .find(|workspace| workspace.path == canonical)
        .ok_or_else(|| anyhow::anyhow!("created checkout is missing from the workspace list"))?;
    // A discovery pass may have seen the checkout between `git worktree add`
    // and now and registered it as external.
    if workspace.hidden {
        let _guard = app.foundation_lock.lock().unwrap();
        workspace = workspace_to_wire(app.db.set_workspace_hidden(&workspace.id, false)?);
        publish_workspace_locked(app, None, workspace.clone());
    }
    let Some(parent) = parent.filter(|p| !p.is_empty()) else {
        return Ok(workspace);
    };
    let _guard = app.foundation_lock.lock().unwrap();
    let nested = workspace_to_wire(app.db.set_workspace_parent(&workspace.id, Some(parent))?);
    publish_workspace_locked(app, None, nested.clone());
    Ok(nested)
}

/// Keep a workspace out of the sidebar (`workspace.visibility`) and tell every viewer.
pub(super) fn hide_workspace(app: &AppState, workspace_id: &str) -> anyhow::Result<()> {
    let _guard = app.foundation_lock.lock().unwrap();
    let row = app.db.set_workspace_hidden(workspace_id, true)?;
    publish_workspace_locked(app, None, workspace_to_wire(row));
    Ok(())
}

/// Broadcast one changed workspace row. Caller holds `foundation_lock`.
fn publish_workspace_locked(
    app: &AppState,
    request_id: Option<String>,
    workspace: WorkspaceSummary,
) {
    let revision = next_snapshot_revision_locked(app);
    broadcast_foundation(
        app,
        ServerMessage::WorkspaceUpdated {
            request_id,
            workspace,
            snapshot_epoch: app.snapshot_epoch.clone(),
            snapshot_revision: revision,
        },
    );
}

/// What a person's create form showed of the Project's setup command: the command and the folder it said it
/// runs in (`runSetup`, `setupFolder`).
#[derive(Debug, Clone)]
pub(super) struct ShownSetup {
    pub command: String,
    pub folder: Option<String>,
}

impl ShownSetup {
    pub(super) fn of(command: Option<String>, folder: Option<String>) -> Option<Self> {
        command.map(|command| Self { command, folder })
    }
}

/// A person's new checkout, registered: run the setup command their create form showed, once, if the checkout is
/// in the folder the form showed (`terminal::start_worktree_setup_with`). Without one nothing runs and there is no
/// outcome.
pub(super) async fn person_setup(
    app: &AppState,
    workspace: &WorkspaceSummary,
    shown: Option<ShownSetup>,
) -> Option<crate::protocol::WorktreeSetupOutcome> {
    person_setup_with(app, workspace, shown, super::terminal::open_run_terminal).await
}

/// [`person_setup`] with the terminal's start given: a test admits and records the setup and starts nothing.
pub(super) async fn person_setup_with(
    app: &AppState,
    workspace: &WorkspaceSummary,
    shown: Option<ShownSetup>,
    open: impl FnOnce(&AppState, &super::terminal::AdmittedRun) -> anyhow::Result<()> + Send + 'static,
) -> Option<crate::protocol::WorktreeSetupOutcome> {
    let ShownSetup { command, folder } = shown?;
    let Some(folder) = folder else {
        return Some(crate::protocol::WorktreeSetupOutcome {
            state: "skipped".into(),
            session_id: None,
            reason: Some(
                "The create form did not say which folder setup runs in. Nothing ran.".into(),
            ),
        });
    };
    let (app, id, path) = (app.clone(), workspace.id.clone(), workspace.path.clone());
    let started = tokio::task::spawn_blocking(move || {
        super::terminal::start_worktree_setup_with(
            &app,
            &id,
            &path,
            super::terminal::SetupApproval::Person { command, folder },
            open,
        )
        .0
    })
    .await;
    Some(
        started.unwrap_or_else(|error| crate::protocol::WorktreeSetupOutcome {
            state: "unknown".into(),
            session_id: None,
            reason: Some(format!(
                "Whether setup started is unknown ({error}); it will not run again."
            )),
        }),
    )
}

pub(super) fn handle_worktree_create(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    host_id: Option<String>,
    req: crate::worktree::CreateRequest,
    parent: Option<String>,
    run_setup: Option<ShownSetup>,
) {
    if route_worktree_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    let out_tx = state.out_tx.clone();
    let app = state.app.clone();
    tokio::spawn(async move {
        let result = async {
            let created = crate::worktree::create(&req)
                .await
                .map_err(|error| anyhow::anyhow!(error.message))?;
            let workspace =
                register_created(&app, &req.repo_path, &created, parent.as_deref()).await?;
            anyhow::Ok((workspace.path.clone(), workspace))
        }
        .await;
        let result = match result {
            Ok((created, workspace)) => {
                let setup = person_setup(&app, &workspace, run_setup).await;
                Ok((created, workspace, setup))
            }
            Err(error) => Err(error),
        };
        let _ = out_tx.send(match result {
            Ok((created, workspace, setup)) => ServerMessage::WorktreeDone {
                request_id,
                host_id: "local".to_string(),
                action: "create".to_string(),
                path: created,
                workspace: Some(workspace),
                preserved_branch: None,
                setup,
            },
            Err(err) => ServerMessage::WorktreeError {
                request_id,
                host_id: "local".to_string(),
                message: err.to_string(),
                dirty: false,
            },
        });
    });
}

/// Refuse destructive removal until the user closes execution and resolves
/// editor drafts. Force only overrides Git's on-disk dirty check, never this.
fn worktree_remove_preflight(db: &HistoryDb, path: &str) -> anyhow::Result<()> {
    let wanted = std::fs::canonicalize(path)?;
    for workspace in db.list_workspaces("local", None)? {
        let root = std::fs::canonicalize(&workspace.path)
            .unwrap_or_else(|_| PathBuf::from(&workspace.path));
        if !root.starts_with(&wanted) {
            continue;
        }
        let buffers =
            db.list_file_buffer_metadata(&workspace.id, crate::db::MAX_FILE_BUFFERS_PER_WORKSPACE)?;
        if let Some(buffer) = buffers.iter().find(|b| b.dirty || b.conflict) {
            anyhow::bail!(
                "Save or discard the unsaved draft '{}' before deleting this worktree",
                buffer.path
            );
        }
        // A blank session minted on connect is not execution and has no tab
        // the user could close. Only listed tabs block; daemon work is checked
        // independently below, including anything whose attachment was lost.
        // A sub-session started with `--worktree` belongs to its lead's workspace but runs here.
        let has_tabs = db.list_sessions()?.iter().any(|session| {
            session.workspace_id.as_deref() == Some(&workspace.id)
                || std::fs::canonicalize(&session.cwd).is_ok_and(|cwd| cwd.starts_with(&wanted))
        });
        anyhow::ensure!(!has_tabs,
            "Close this workspace's terminal and agent tabs before deleting its worktree; their processes must be confirmed stopped");
    }
    // Includes daemon work whose core attachment was lost; never equate a
    // failed lookup with permission to remove its working directory.
    for session in crate::daemon::client()?.list()? {
        if session.alive
            && session.cwd.as_deref().is_some_and(|cwd| {
                std::fs::canonicalize(cwd)
                    .unwrap_or_else(|_| PathBuf::from(cwd))
                    .starts_with(&wanted)
            })
        {
            anyhow::bail!(
                "Stop terminal '{}' before deleting this worktree",
                session.id
            );
        }
    }
    Ok(())
}

/// `worktree.remove`: the checkout (and with `delete_branch`, its merged
/// branch) goes, and its workspace row is archived — history, comments and
/// buffers stay inspectable, but the sidebar no longer lists it.
#[allow(clippy::too_many_arguments)]
pub(super) fn handle_worktree_remove(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    host_id: Option<String>,
    repo_path: String,
    path: String,
    force: bool,
    delete_branch: bool,
) {
    if route_worktree_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    let out_tx = state.out_tx.clone();
    let app = state.app.clone();
    tokio::spawn(async move {
        let result = if let Err(error) = worktree_remove_preflight(&app.db, &path) {
            Err(crate::worktree::WorktreeOpError {
                message: error.to_string(),
                dirty: false,
            })
        } else if delete_branch {
            crate::worktree::delete(&repo_path, &path, force).await
        } else {
            crate::worktree::remove(&repo_path, &path, force)
                .await
                .map(|()| None)
        };
        if result.is_ok() {
            let _guard = app.foundation_lock.lock().unwrap();
            match app.db.archive_workspace_for_path("local", &path) {
                Ok(Some(row)) => publish_workspace_locked(&app, None, workspace_to_wire(row)),
                Ok(None) => {}
                Err(error) => tracing::warn!(%path, %error, "could not archive removed worktree"),
            }
        }
        let _ = out_tx.send(match result {
            Ok(preserved) => ServerMessage::WorktreeDone {
                request_id,
                host_id: "local".to_string(),
                action: "remove".to_string(),
                path,
                workspace: None,
                preserved_branch: preserved.map(|b| crate::protocol::WorktreePreservedBranch {
                    name: b.name,
                    head: b.head,
                    commits: b.commits,
                    unmerged: b.unmerged,
                }),
                setup: None,
            },
            Err(err) => ServerMessage::WorktreeError {
                request_id,
                host_id: "local".to_string(),
                message: err.message,
                dirty: err.dirty,
            },
        });
    });
}

pub(super) fn handle_worktree_branch_delete(
    state: &Arc<ConnState>,
    raw_text: &str,
    request_id: String,
    host_id: Option<String>,
    repo_path: String,
    branch: String,
    expected_head: String,
) {
    if route_worktree_request(state, host_id.as_deref(), &request_id, raw_text) {
        return;
    }
    let out_tx = state.out_tx.clone();
    tokio::spawn(async move {
        let result = crate::worktree::delete_branch(&repo_path, &branch, &expected_head).await;
        let _ = out_tx.send(match result {
            Ok(()) => ServerMessage::WorktreeDone {
                request_id,
                host_id: "local".to_string(),
                action: "branchDelete".to_string(),
                path: branch,
                workspace: None,
                preserved_branch: None,
                setup: None,
            },
            Err(err) => ServerMessage::WorktreeError {
                request_id,
                host_id: "local".to_string(),
                message: err.message,
                dirty: false,
            },
        });
    });
}

/// `workspace.pin` / `workspace.nest`: one row mutation, broadcast as
/// `workspace.updated` (which also answers the request), or an `error`.
pub(super) fn handle_workspace_mutation(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    code: &str,
    mutate: impl FnOnce(&crate::db::HistoryDb, &str) -> anyhow::Result<crate::db::WorkspaceRow>,
) {
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(workspace) = local_workspace(&state.app, &workspace_id) else {
        fail(
            &state.out_tx,
            request_id,
            "workspace_not_found",
            "workspace is not present on the local host",
            false,
        );
        return;
    };
    match mutate(&state.app.db, &workspace.id) {
        Ok(row) => publish_workspace_locked(&state.app, Some(request_id), workspace_to_wire(row)),
        Err(err) => fail(&state.out_tx, request_id, code, err.to_string(), false),
    }
}

/// The stored sidebar order as a wire message (on connect, and after a set).
pub(super) fn order_message(app: &AppState, request_id: Option<String>) -> ServerMessage {
    ServerMessage::WorkspaceOrder {
        request_id,
        host_id: "local".to_string(),
        projects: app.db.workspace_order(crate::db::ORDER_PROJECTS),
        sessions: app.db.workspace_order(crate::db::ORDER_SESSIONS),
    }
}

/// Every local workspace's shared tabs, for a new connection.
pub(super) fn tabs_messages(app: &AppState) -> Vec<ServerMessage> {
    crate::shared_tabs::all(&app.db)
        .unwrap_or_else(|err| {
            tracing::warn!("shared tabs unreadable: {err:#}");
            Vec::new()
        })
        .into_iter()
        .map(|tabs| tabs.message(None, false))
        .collect()
}

/// `workspace.tabs.set`: store the workspace's shared tabs and tell every
/// viewer; an unchanged or stale write is answered to the writer alone. The
/// foundation lock keeps writes and their broadcasts in one order.
pub(super) fn handle_workspace_tabs_set(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    base_revision: Option<u64>,
    strip: Vec<String>,
    sets: Vec<serde_json::Value>,
) {
    use crate::shared_tabs::Written;
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let answer = |tabs: crate::shared_tabs::SharedTabs, conflict| {
        tabs.message(Some(request_id.clone()), conflict)
    };
    match crate::shared_tabs::set(&state.app.db, &workspace_id, base_revision, &strip, &sets) {
        Ok(Written::Changed(tabs)) => broadcast_foundation(&state.app, answer(tabs, false)),
        Ok(Written::Unchanged(tabs)) => {
            let _ = state.out_tx.send(answer(tabs, false));
        }
        Ok(Written::Conflict(tabs)) => {
            let _ = state.out_tx.send(answer(tabs, true));
        }
        Err(err) => fail(
            &state.out_tx,
            request_id,
            "workspace_tabs_invalid",
            err.to_string(),
            false,
        ),
    }
}

/// `workspace.order.set`: replace the present lists, then broadcast the
/// result to every viewer (the broadcast also answers the request). The
/// foundation lock keeps concurrent writes and their broadcasts in one order.
pub(super) fn handle_workspace_order_set(
    state: &Arc<ConnState>,
    request_id: String,
    host_id: Option<String>,
    projects: Option<Vec<String>>,
    sessions: Option<Vec<String>>,
) {
    if let Some(message) = reject_non_local_foundation_host(host_id.as_deref(), &request_id) {
        let _ = state.out_tx.send(message);
        return;
    }
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    for (kind, ids) in [
        (crate::db::ORDER_PROJECTS, projects),
        (crate::db::ORDER_SESSIONS, sessions),
    ] {
        let Some(ids) = ids else { continue };
        match state.app.db.set_workspace_order(kind, ids) {
            Ok(true) => {}
            Ok(false) => {
                fail(
                    &state.out_tx,
                    request_id,
                    "order_invalid",
                    "order list is too long",
                    false,
                );
                return;
            }
            Err(err) => {
                fail(
                    &state.out_tx,
                    request_id,
                    "order_failed",
                    err.to_string(),
                    true,
                );
                return;
            }
        }
    }
    broadcast_foundation(&state.app, order_message(&state.app, Some(request_id)));
}

pub(super) fn handle_project_list(
    state: &Arc<ConnState>,
    request_id: String,
    host_id: Option<String>,
) {
    if let Some(message) = reject_non_local_foundation_host(host_id.as_deref(), &request_id) {
        let _ = state.out_tx.send(message);
        return;
    }
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    match state.app.db.list_projects("local", false) {
        Ok(projects) => {
            let _ = state.out_tx.send(ServerMessage::ProjectList {
                request_id,
                host_id: "local".to_string(),
                snapshot_epoch: state.app.snapshot_epoch.clone(),
                snapshot_revision: current_snapshot_revision_locked(&state.app),
                projects: projects
                    .into_iter()
                    .filter(|project| listed(&state.app, project))
                    .map(project_to_wire)
                    .collect(),
            });
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "project_list_failed",
                format!("project.list failed: {err}"),
                true,
            );
        }
    }
}

pub(super) async fn handle_project_create(
    state: &Arc<ConnState>,
    request_id: String,
    host_id: Option<String>,
    path: String,
    name: Option<String>,
) {
    if let Some(message) = reject_non_local_foundation_host(host_id.as_deref(), &request_id) {
        let _ = state.out_tx.send(message);
        return;
    }
    let canonical = crate::db::canonical_path_for_host("local", &path);
    if super::bots::is_bots_path(&state.app, "local", &canonical) {
        fail(
            &state.out_tx,
            request_id,
            "reserved_project",
            "that folder holds Perch's bots' homes; it is not a Project",
            false,
        );
        return;
    }
    if !Path::new(&canonical).is_dir() {
        fail(
            &state.out_tx,
            request_id,
            "invalid_path",
            format!("project path is not an existing directory: {canonical}"),
            false,
        );
        return;
    }
    // Capture the registration boundary before acknowledging the project.
    // Git resolves packed refs and linked checkouts; no tree scan is needed.
    let start_snapshot = match WorkspaceTarget::new(&canonical, &canonical) {
        Ok(target) => state.app.git.head_revision(&target).await,
        Err(_) => None,
    };
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    match state.app.db.create_project(
        "local",
        &canonical,
        name.as_deref(),
        start_snapshot.as_deref(),
    ) {
        Ok((project, workspace)) => {
            let revision = next_snapshot_revision_locked(&state.app);
            let project = project_to_wire(project);
            let workspace = workspace_to_wire(workspace);
            let created = (project.id.clone(), workspace.id.clone());
            // Publish the row event while the mutation's revision is
            // still protected by foundation_lock. The initiating
            // connection also receives the complete correlated
            // snapshot below, including the default workspace.
            broadcast_foundation(
                &state.app,
                ServerMessage::ProjectUpdated {
                    request_id: Some(request_id.clone()),
                    project,
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
            // Project creation also inserts its default workspace.
            // Publish that row at the same serialized revision so
            // already-connected clients can materialize the complete
            // project/workspace pair without waiting for a refresh.
            broadcast_foundation(
                &state.app,
                ServerMessage::WorkspaceUpdated {
                    request_id: Some(request_id.clone()),
                    workspace,
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
            // The default workspace is part of project creation. A
            // correlated snapshot gives the client its stable id and
            // active selection in one coherent payload, and names what was
            // created: the row broadcasts reach this connection through
            // another task, so they may come after it.
            let mut snapshot = workspace_snapshot_locked(state, request_id.clone(), None);
            if let ServerMessage::WorkspaceSnapshot {
                created_project_id,
                created_workspace_id,
                ..
            } = &mut snapshot
            {
                *created_project_id = Some(created.0);
                *created_workspace_id = Some(created.1);
            }
            let _ = state.out_tx.send(snapshot);
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "project_create_failed",
                format!("project.create failed: {err}"),
                true,
            );
        }
    }
}

/// Saved Run commands per project: at most this many.
const MAX_SAVED_COMMANDS: usize = 20;

/// Each command must be one Run accepts; repeats collapse, order is kept.
fn clean_saved_commands(commands: Vec<String>) -> anyhow::Result<Vec<String>> {
    let mut saved: Vec<String> = Vec::new();
    for command in commands {
        super::terminal::check_run_command(&command)?;
        let command = command.trim().to_string();
        if !saved.contains(&command) {
            saved.push(command);
        }
    }
    anyhow::ensure!(
        saved.len() <= MAX_SAVED_COMMANDS,
        "a project saves at most {MAX_SAVED_COMMANDS} commands"
    );
    Ok(saved)
}

pub(super) fn handle_project_commands(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: String,
    commands: Vec<String>,
) {
    let saved = match clean_saved_commands(commands) {
        Ok(saved) => saved,
        Err(error) => {
            fail(
                &state.out_tx,
                request_id,
                "invalid_command",
                error.to_string(),
                false,
            );
            return;
        }
    };
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(project) = local_project(&state.app, &project_id) else {
        fail(
            &state.out_tx,
            request_id,
            "project_not_found",
            "project is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.set_project_commands(&project.id, &saved) {
        Ok(project) => {
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::ProjectUpdated {
                    request_id: Some(request_id),
                    project: project_to_wire(project),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
        }
        Err(error) => fail(
            &state.out_tx,
            request_id,
            "project_commands_failed",
            error.to_string(),
            false,
        ),
    }
}

/// `project.setup`: replace the project's worktree setup command (checked as a saved Run command is),
/// or clear it with none. Saving runs nothing.
pub(super) fn handle_project_setup(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: String,
    command: Option<String>,
    for_agents: bool,
) {
    let command = command
        .map(|command| command.trim().to_string())
        .filter(|command| !command.is_empty());
    if let Some(Err(error)) = command.as_deref().map(super::terminal::check_run_command) {
        fail(
            &state.out_tx,
            request_id,
            "invalid_command",
            error.to_string(),
            false,
        );
        return;
    }
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(project) = local_project(&state.app, &project_id) else {
        fail(
            &state.out_tx,
            request_id,
            "project_not_found",
            "project is not present on the local host",
            false,
        );
        return;
    };
    let setup = command.map(|command| crate::db::WorktreeSetup {
        command,
        for_agents,
    });
    match state.app.db.set_project_setup(&project.id, setup.as_ref()) {
        Ok(project) => {
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::ProjectUpdated {
                    request_id: Some(request_id),
                    project: project_to_wire(project),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
        }
        Err(error) => fail(
            &state.out_tx,
            request_id,
            "project_setup_failed",
            error.to_string(),
            false,
        ),
    }
}

pub(super) fn handle_project_rename(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: String,
    name: String,
) {
    let name = name.trim().to_string();
    if name.is_empty() {
        fail(
            &state.out_tx,
            request_id,
            "invalid_name",
            "project name cannot be empty",
            false,
        );
        return;
    }
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(project) = listed_local_project(&state.app, &project_id) else {
        fail(
            &state.out_tx,
            request_id,
            "project_not_found",
            "project is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.rename_project(&project.id, &name) {
        Ok(project) => {
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::ProjectUpdated {
                    request_id: Some(request_id),
                    project: project_to_wire(project),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "project_rename_failed",
                format!("project.rename failed: {err}"),
                true,
            );
        }
    }
}

pub(super) fn handle_project_remove(
    state: &Arc<ConnState>,
    request_id: String,
    project_id: String,
) {
    // The Bots Project is no Project a person removes: its sessions are bots' leads.
    let Some(project) = listed_local_project(&state.app, &project_id) else {
        fail(
            &state.out_tx,
            request_id,
            "project_not_found",
            "project is not present on the local host",
            false,
        );
        return;
    };
    // Removing a project deletes it and its sessions (their agents and
    // shells end); the folder and the agents' transcripts stay on disk.
    // Sessions go first, outside foundation_lock: opening an agent takes
    // agent_operation_lock before it.
    let removed = state
        .app
        .db
        .local_session_ids(Some(&project.id))
        .and_then(|sessions| {
            sessions
                .iter()
                .try_for_each(|id| super::session::delete_session(&state.app, id, true))
        });
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    match removed.and_then(|()| state.app.db.delete_project(&project.id)) {
        Ok(()) => {
            // The Project is gone, so are the notes kept for it. A failure leaves an orphan folder
            // nothing refers to; it does not undo the removal.
            if let Err(error) = crate::memory::remove_project(&state.app.memory_root, &project.id) {
                tracing::warn!(project = %project.id, "could not remove the Project's memory: {error}");
            }
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::ProjectDeleted {
                    request_id: Some(request_id.clone()),
                    project_id: project.id,
                    host_id: "local".to_string(),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
            send_workspace_snapshot_locked(state, request_id, None);
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "project_remove_failed",
                format!("project.remove failed: {err}"),
                true,
            );
        }
    }
}

pub(super) fn handle_project_focus(state: &Arc<ConnState>, request_id: String, project_id: String) {
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(project) = listed_local_project(&state.app, &project_id) else {
        fail(
            &state.out_tx,
            request_id,
            "project_not_found",
            "project is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.focus_project(&project.id) {
        Ok((_project, workspace)) => {
            // Persisted focus seeds future connections. The active
            // selection for this established connection is kept in
            // ConnState, so a focus action in one tab/device cannot
            // move another client's selection.
            *state.active_project_id.lock().unwrap() = Some(project.id.clone());
            *state.active_workspace_id.lock().unwrap() = Some(workspace.id.clone());
            let revision = next_snapshot_revision_locked(&state.app);
            let _ = state.out_tx.send(ServerMessage::WorkspaceFocus {
                request_id: request_id.clone(),
                host_id: "local".to_string(),
                snapshot_epoch: state.app.snapshot_epoch.clone(),
                snapshot_revision: revision,
                active_project_id: Some(project.id),
                active_workspace_id: Some(workspace.id),
            });
            send_workspace_snapshot_locked(state, request_id, None);
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "project_focus_failed",
                format!("project.focus failed: {err}"),
                false,
            );
        }
    }
}

pub(super) fn handle_workspace_snapshot(
    state: &Arc<ConnState>,
    request_id: String,
    host_id: Option<String>,
    project_id: Option<String>,
) {
    if let Some(message) = reject_non_local_foundation_host(host_id.as_deref(), &request_id) {
        let _ = state.out_tx.send(message);
        return;
    }
    send_workspace_snapshot(state, request_id, project_id);
}

pub(super) fn handle_workspace_focus(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
) {
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(workspace) = local_workspace(&state.app, &workspace_id)
        .filter(|workspace| in_listed_project(&state.app, workspace))
    else {
        fail(
            &state.out_tx,
            request_id,
            "workspace_not_found",
            "workspace is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.focus_workspace(&workspace.id) {
        Ok(workspace) => {
            *state.active_project_id.lock().unwrap() = Some(workspace.project_id.clone());
            *state.active_workspace_id.lock().unwrap() = Some(workspace.id.clone());
            let revision = next_snapshot_revision_locked(&state.app);
            let _ = state.out_tx.send(ServerMessage::WorkspaceFocus {
                request_id,
                host_id: "local".to_string(),
                snapshot_epoch: state.app.snapshot_epoch.clone(),
                snapshot_revision: revision,
                active_project_id: Some(workspace.project_id),
                active_workspace_id: Some(workspace.id),
            });
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "workspace_focus_failed",
                format!("workspace.focus failed: {err}"),
                false,
            );
        }
    }
}

pub(super) fn handle_workspace_rename(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    name: String,
) {
    let name = name.trim().to_string();
    if name.is_empty() {
        fail(
            &state.out_tx,
            request_id,
            "invalid_name",
            "workspace name cannot be empty",
            false,
        );
        return;
    }
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(workspace) = local_workspace(&state.app, &workspace_id) else {
        fail(
            &state.out_tx,
            request_id,
            "workspace_not_found",
            "workspace is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.rename_workspace(&workspace.id, &name) {
        Ok(workspace) => {
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::WorkspaceUpdated {
                    request_id: Some(request_id),
                    workspace: workspace_to_wire(workspace),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "workspace_rename_failed",
                format!("workspace.rename failed: {err}"),
                true,
            );
        }
    }
}

pub(super) fn handle_workspace_restore(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
) {
    let _foundation_guard = state.app.foundation_lock.lock().unwrap();
    let Some(workspace) = local_workspace(&state.app, &workspace_id) else {
        fail(
            &state.out_tx,
            request_id,
            "workspace_not_found",
            "workspace is not present on the local host",
            false,
        );
        return;
    };
    match state.app.db.restore_workspace(&workspace.id) {
        Ok(workspace) => {
            let revision = next_snapshot_revision_locked(&state.app);
            broadcast_foundation(
                &state.app,
                ServerMessage::WorkspaceUpdated {
                    request_id: Some(request_id),
                    workspace: workspace_to_wire(workspace),
                    snapshot_epoch: state.app.snapshot_epoch.clone(),
                    snapshot_revision: revision,
                },
            );
        }
        Err(err) => {
            fail(
                &state.out_tx,
                request_id,
                "workspace_restore_failed",
                format!("workspace.restore failed: {err}"),
                false,
            );
        }
    }
}

#[cfg(test)]
mod worktree_registration_tests {
    use super::*;

    #[test]
    fn removal_refuses_sessions_and_unsaved_drafts_without_discarding_them() {
        let root = std::env::temp_dir().join(format!("perch-remove-preflight-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let db = HistoryDb::open(":memory:").unwrap();
        let (_, ws) = db
            .create_project("local", &root.to_string_lossy(), None, None)
            .unwrap();
        db.create_session("still-open", &root.to_string_lossy())
            .unwrap();
        worktree_remove_preflight(&db, &root.to_string_lossy()).unwrap(); // blank connect row is not work
        db.mark_cli_activity("still-open").unwrap();
        assert!(worktree_remove_preflight(&db, &root.to_string_lossy())
            .unwrap_err()
            .to_string()
            .contains("Close this workspace"));
        db.delete_session("still-open").unwrap();
        let update = crate::db::FileBufferUpdate {
            content: "valuable draft".into(),
            base_content: String::new(),
            base_version: None,
            external_version: None,
            dirty: true,
            conflict: false,
        };
        db.ensure_file_buffer(&ws.id, "draft.txt", update, 128)
            .unwrap();
        assert!(worktree_remove_preflight(&db, &root.to_string_lossy())
            .unwrap_err()
            .to_string()
            .contains("draft.txt"));
        assert_eq!(
            db.get_file_buffer(&ws.id, "draft.txt")
                .unwrap()
                .unwrap()
                .content,
            "valuable draft"
        );
        assert!(root.exists());
        db.close_file_buffer(&ws.id, "draft.txt", Some(0), true)
            .unwrap();
        worktree_remove_preflight(&db, &root.to_string_lossy()).unwrap();
        std::fs::remove_dir_all(root).unwrap();
    }

    fn row(
        branch: Option<&str>,
        dirty: bool,
        start_snapshot: Option<&str>,
    ) -> crate::db::WorkspaceRow {
        crate::db::WorkspaceRow {
            id: "w1".into(),
            project_id: "p1".into(),
            host_id: "local".into(),
            path: "/repo/wt".into(),
            name: "wt".into(),
            branch: branch.map(str::to_string),
            base_branch: None,
            dirty,
            start_snapshot: start_snapshot.map(str::to_string),
            parent_workspace_id: Some("w0".into()),
            state: "active".into(),
            created_at: 1,
            updated_at: 1,
            pinned: false,
            hidden: false,
        }
    }

    fn info(
        branch: Option<&str>,
        dirty: bool,
        head: Option<&str>,
    ) -> crate::worktree::WorktreeInfo {
        crate::worktree::WorktreeInfo {
            path: "/repo/wt".into(),
            branch: branch.map(str::to_string),
            head: head.map(str::to_string),
            is_primary: false,
            is_dirty: dirty,
        }
    }

    /// The skip must be exact: a row that is *not* current has to be written and
    /// broadcast, or the menu keeps showing a stale branch/dirty marker.
    #[test]
    fn only_a_row_git_would_not_change_is_treated_as_current() {
        assert!(workspace_matches_worktree(
            &row(Some("feat"), true, Some("sha1")),
            &info(Some("feat"), true, Some("sha1"))
        ));
        // dirty is a plain overwrite, so any difference needs the write.
        assert!(!workspace_matches_worktree(
            &row(Some("feat"), false, Some("sha1")),
            &info(Some("feat"), true, Some("sha1"))
        ));
        // A moved branch needs the write.
        assert!(!workspace_matches_worktree(
            &row(Some("feat"), true, Some("sha1")),
            &info(Some("other"), true, Some("sha1"))
        ));
        // Detached HEAD sends branch: None, which COALESCE would not clear.
        assert!(workspace_matches_worktree(
            &row(Some("feat"), true, Some("sha1")),
            &info(None, true, Some("sha1"))
        ));
        // Missing and recorded creation refs are both immutable; a new HEAD
        // alone must not turn this read path into a metadata write.
        assert!(workspace_matches_worktree(
            &row(Some("feat"), true, None),
            &info(Some("feat"), true, Some("sha1"))
        ));
        assert!(workspace_matches_worktree(
            &row(Some("feat"), true, None),
            &info(Some("feat"), true, None)
        ));
        assert!(workspace_matches_worktree(
            &row(Some("feat"), true, Some("sha1")),
            &info(Some("feat"), true, Some("sha2"))
        ));
    }

    #[test]
    fn saved_commands_are_trimmed_deduped_bounded_and_one_line() {
        let list = |items: &[&str]| {
            items
                .iter()
                .map(|item| item.to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(
            super::clean_saved_commands(list(&[" npm test ", "cargo run", "npm test"])).unwrap(),
            ["npm test", "cargo run"]
        );
        assert!(super::clean_saved_commands(list(&["ok", "two\nlines"])).is_err());
        assert!(super::clean_saved_commands(list(&["  "])).is_err());
        assert!(super::clean_saved_commands(vec!["x".repeat(4097)]).is_err());
        let many: Vec<String> = (0..21).map(|index| format!("cmd {index}")).collect();
        assert!(super::clean_saved_commands(many).is_err());
    }
}

#[cfg(test)]
mod worktree_setup_tests {
    use super::super::sub_sessions::tests::{boot, boot_with};
    use super::super::terminal::{
        start_owned_run_with, start_worktree_setup_with, AdmittedRun, RunFolder, RunStartError,
        SetupApproval,
    };
    use super::*;
    use futures::{SinkExt, StreamExt};
    use serde_json::{json, Value};
    use tokio_tungstenite::tungstenite::Message;

    type Opened = Arc<Mutex<Vec<(String, String, String, Vec<String>)>>>;

    /// A terminal start that records what it was asked to start and starts nothing.
    fn recorder(opened: &Opened) -> impl FnOnce(&AppState, &AdmittedRun) -> anyhow::Result<()> {
        let opened = opened.clone();
        move |_, run| {
            opened.lock().unwrap().push((
                run.session_id.to_string(),
                run.workspace_id.to_string(),
                run.cwd.to_string(),
                crate::agent_runtime::run_launch_program(run.launch).to_vec(),
            ));
            Ok(())
        }
    }

    fn git(directory: &std::path::Path, args: &[&str]) {
        let status = crate::source_control::git_command()
            .args(args)
            .current_dir(directory)
            .env("GIT_AUTHOR_NAME", "perch test")
            .env("GIT_AUTHOR_EMAIL", "test@example.invalid")
            .env("GIT_COMMITTER_NAME", "perch test")
            .env("GIT_COMMITTER_EMAIL", "test@example.invalid")
            .status()
            .unwrap();
        assert!(status.success(), "git {args:?}");
    }

    /// A new checkout's setup runs only the command the person's form showed, in the folder it showed, or for an
    /// agent's checkout only when the Project allows it; once per checkout, in a Run session whose folder is the
    /// checkout; an unconfirmed start is unknown and keeps its session; another computer's workspace and a Project
    /// without a command run nothing.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn worktree_setup_runs_only_what_was_shown_once_and_for_agents_only_when_allowed() {
        let root = std::env::temp_dir().join(format!("perch-setup-unit-{}", Uuid::new_v4()));
        let checkout = |name: &str| {
            let folder = root.join(name);
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::canonicalize(&folder)
                .unwrap()
                .to_string_lossy()
                .into_owned()
        };
        let folder = checkout("checkout");
        let (address, db) = boot(&root).await;
        let app = super::super::booted_state(address);
        let (project, workspace) = db
            .create_project("local", &folder, Some("p"), None)
            .unwrap();
        let opened: Opened = Arc::default();
        let setup = |folder: &str, approval| {
            let (app, id, open) = (app.clone(), workspace.id.clone(), recorder(&opened));
            start_worktree_setup_with(&app, &id, folder, approval, open)
        };
        let person = |command: &str, folder: &str| SetupApproval::Person {
            command: command.into(),
            folder: folder.into(),
        };
        let run_sessions = || {
            db.list_sessions()
                .unwrap()
                .into_iter()
                .filter(|row| row.id.starts_with("run-"))
                .count()
        };
        let skipped = |outcome: crate::protocol::WorktreeSetupOutcome, why: &str| {
            assert_eq!(outcome.state, "skipped", "{outcome:?}");
            assert!(
                outcome.reason.as_deref().unwrap().contains(why),
                "{outcome:?}"
            );
            assert_eq!(outcome.session_id, None);
        };

        // No command: nothing is admitted or recorded.
        skipped(
            setup(&folder, person("make", &folder)).0,
            "no setup command",
        );
        skipped(setup(&folder, SetupApproval::Agent).0, "no setup command");
        assert_eq!((opened.lock().unwrap().len(), run_sessions()), (0, 0));

        let command = "touch setup-ran".to_string();
        db.set_project_setup(
            &project.id,
            Some(&crate::db::WorktreeSetup {
                command: command.clone(),
                for_agents: false,
            }),
        )
        .unwrap();
        skipped(
            setup(&folder, person("touch other", &folder)).0,
            "changed after the form opened",
        );
        // The form showed another folder than the one the checkout was made in.
        let elsewhere = checkout("elsewhere");
        skipped(
            setup(&folder, person(&command, &elsewhere)).0,
            "as the form showed",
        );
        skipped(
            setup(&folder, SetupApproval::Agent).0,
            "only for worktrees a person creates",
        );
        assert_eq!((opened.lock().unwrap().len(), run_sessions()), (0, 0));

        // What the form showed: one Run session in the checkout's workspace, started in the checkout.
        let (started, ran) = setup(&folder, person(&command, &folder));
        assert_eq!(started.state, "started", "{started:?}");
        assert_eq!(
            ran.as_deref(),
            Some(command.as_str()),
            "the command that started"
        );
        let session_id = started.session_id.unwrap();
        assert!(session_id.starts_with("run-"));
        assert_eq!(
            opened.lock().unwrap().as_slice(),
            [(
                session_id.clone(),
                workspace.id.clone(),
                folder.clone(),
                vec![command.clone()]
            )]
        );
        let row = db.get_session(&session_id).unwrap().unwrap();
        assert_eq!(
            (row.cwd.as_str(), row.workspace_id.as_deref()),
            (folder.as_str(), Some(workspace.id.as_str()))
        );
        assert_eq!(run_sessions(), 1);
        // Once per checkout: the same checkout again (a retried create) finds that session and runs nothing.
        let again = setup(&folder, person(&command, &folder)).0;
        assert_eq!(
            (again.state.as_str(), again.session_id.as_deref()),
            ("unknown", Some(session_id.as_str())),
            "{again:?}"
        );
        assert!(again.reason.unwrap().contains("already started once"));
        assert_eq!((opened.lock().unwrap().len(), run_sessions()), (1, 1));

        // The Project lets agents' checkouts run it too.
        db.set_project_setup(
            &project.id,
            Some(&crate::db::WorktreeSetup {
                command: command.clone(),
                for_agents: true,
            }),
        )
        .unwrap();
        assert_eq!(
            setup(&checkout("agents"), SetupApproval::Agent).0.state,
            "started"
        );
        assert_eq!(run_sessions(), 2);

        // An admitted start that is not confirmed is unknown; its session and bookkeeping stay.
        let unconfirmed = checkout("unconfirmed");
        let unknown = start_worktree_setup_with(
            &app,
            &workspace.id,
            &unconfirmed,
            person(&command, &unconfirmed),
            |_, _| anyhow::bail!("perchd did not answer"),
        )
        .0;
        assert_eq!(unknown.state, "unknown", "{unknown:?}");
        assert!(unknown.reason.unwrap().contains("will not run again"));
        assert!(db
            .get_session(&unknown.session_id.unwrap())
            .unwrap()
            .is_some());

        // One admission per request id: a second start of the same id runs nothing.
        let request = Uuid::new_v4().to_string();
        let admit = |_: &crate::db::WorkspaceRow| {
            Ok((
                RunFolder::of(&folder)?,
                crate::agent_runtime::RunProgram::Shell(command.clone()),
            ))
        };
        let before = opened.lock().unwrap().len();
        assert!(
            start_owned_run_with(&app, &request, &workspace.id, admit, recorder(&opened)).is_ok()
        );
        let again = start_owned_run_with(&app, &request, &workspace.id, admit, recorder(&opened));
        assert!(
            matches!(&again, Err(RunStartError::Refused(error)) if error.to_string().contains("already admitted")),
            "a second admission"
        );
        assert_eq!(opened.lock().unwrap().len(), before + 1);

        // Another computer's workspace runs nothing.
        let remote_folder = checkout("remote");
        let (remote, remote_workspace) = db
            .create_project("ssh-box", &remote_folder, Some("r"), None)
            .unwrap();
        db.set_project_setup(
            &remote.id,
            Some(&crate::db::WorktreeSetup {
                command: command.clone(),
                for_agents: true,
            }),
        )
        .unwrap();
        skipped(
            start_worktree_setup_with(
                &app,
                &remote_workspace.id,
                &remote_folder,
                person(&command, &remote_folder),
                recorder(&opened),
            )
            .0,
            "not supported on remote hosts",
        );
        // A remote host is never asked to run one: the relayed request has no `runSetup`.
        let relayed: serde_json::Value = serde_json::from_str(&super::for_remote(
            r#"{"type":"worktree.create","hostId":"box","repoPath":"/r","branch":"b","newBranch":true,"runSetup":"make","setupFolder":"/r/b"}"#,
        ))
        .unwrap();
        assert_eq!(
            relayed,
            json!({"type": "worktree.create", "repoPath": "/r", "branch": "b", "newBranch": true})
        );
        assert_eq!(opened.lock().unwrap().len(), before + 1);
        let _ = std::fs::remove_dir_all(root);
    }

    /// A create retried after its reply was lost reuses its checkout, and the setup it started is not started
    /// again: the real create, registration and setup of a person's create, twice.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_retried_create_runs_its_setup_once() {
        let root = std::env::temp_dir().join(format!("perch-setup-retry-{}", Uuid::new_v4()));
        let repo = root.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        git(&repo, &["init", "-q", "-b", "main"]);
        std::fs::write(repo.join("a.txt"), "a").unwrap();
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-q", "-m", "first"]);
        let repo = std::fs::canonicalize(&repo).unwrap();
        let (address, db) = boot(&root).await;
        let app = super::super::booted_state(address);
        let (project, _) = db
            .create_project("local", &repo.to_string_lossy(), Some("repo"), None)
            .unwrap();
        let command = "touch setup-ran".to_string();
        db.set_project_setup(
            &project.id,
            Some(&crate::db::WorktreeSetup {
                command: command.clone(),
                for_agents: false,
            }),
        )
        .unwrap();
        let path = root
            .join("checkouts")
            .join("retry")
            .to_string_lossy()
            .into_owned();
        let request = crate::worktree::CreateRequest {
            repo_path: repo.to_string_lossy().into_owned(),
            branch: "retry".into(),
            name: None,
            new_branch: true,
            path: Some(path.clone()),
            start_from: None,
        };
        let opened: Opened = Arc::default();
        let mut outcomes = Vec::new();
        for _ in 0..2 {
            let created = crate::worktree::create(&request).await.unwrap();
            let workspace = register_created(&app, &request.repo_path, &created, None)
                .await
                .unwrap();
            let shown = ShownSetup::of(Some(command.clone()), Some(path.clone()));
            outcomes.push(
                person_setup_with(&app, &workspace, shown, recorder(&opened))
                    .await
                    .unwrap(),
            );
        }
        assert_eq!(outcomes[0].state, "started", "{outcomes:?}");
        assert_eq!(outcomes[1].state, "unknown", "{outcomes:?}");
        assert_eq!(outcomes[1].session_id, outcomes[0].session_id);
        assert_eq!(opened.lock().unwrap().len(), 1, "setup started once");
        let runs = db
            .list_sessions()
            .unwrap()
            .into_iter()
            .filter(|row| row.id.starts_with("run-"))
            .count();
        assert_eq!(runs, 1);
        let _ = std::fs::remove_dir_all(root);
    }

    type Socket = tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >;

    async fn answer(socket: &mut Socket, message: Value) -> Value {
        let id = message["requestId"].clone();
        socket
            .send(Message::Text(message.to_string()))
            .await
            .unwrap();
        tokio::time::timeout(std::time::Duration::from_secs(30), async {
            loop {
                let Some(Ok(Message::Text(text))) = socket.next().await else {
                    panic!("the socket closed before {id} was answered");
                };
                let value: Value = serde_json::from_str(&text).unwrap();
                assert!(
                    !text.contains("\"run-"),
                    "a Run terminal was started: {text}"
                );
                if value["requestId"] == id {
                    return value;
                }
            }
        })
        .await
        .unwrap_or_else(|_| panic!("{id} was not answered"))
    }

    /// The next `worktree.jobs` list for which `done` holds.
    async fn jobs_until(socket: &mut Socket, done: fn(&Value) -> bool) -> Value {
        tokio::time::timeout(std::time::Duration::from_secs(30), async {
            loop {
                let Some(Ok(Message::Text(text))) = socket.next().await else {
                    panic!("the socket closed");
                };
                let value: Value = serde_json::from_str(&text).unwrap();
                if value["type"] == "worktree.jobs" && done(&value) {
                    return value;
                }
            }
        })
        .await
        .expect("the job list in time")
    }

    /// `project.setup` is checked like a saved Run command and runs nothing; a create without
    /// `runSetup` reports no setup, and one whose shown command is not the saved one runs nothing and
    /// says why.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn worktree_setup_is_saved_checked_and_reported_by_a_create() {
        let root = std::env::temp_dir().join(format!("perch-setup-ws-{}", Uuid::new_v4()));
        let repo = root.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        git(&repo, &["init", "-q", "-b", "main"]);
        std::fs::write(repo.join("a.txt"), "a").unwrap();
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-q", "-m", "first"]);
        let repo = std::fs::canonicalize(&repo).unwrap();
        let local_ui = crate::local_ui::LocalUi::in_process();
        let token = local_ui.token().to_string();
        let (address, db) = boot_with(&root, local_ui).await;
        let (project, _) = db
            .create_project("local", &repo.to_string_lossy(), Some("repo"), None)
            .unwrap();
        let (mut socket, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{address}/ws"), Some(&token)).unwrap(),
        )
        .await
        .unwrap();

        let refused = answer(
            &mut socket,
            json!({"type": "project.setup", "requestId": "bad", "projectId": project.id,
                   "command": "two\nlines"}),
        )
        .await;
        assert_eq!(refused["code"], "invalid_command", "{refused}");
        assert_eq!(
            db.get_project(&project.id)
                .unwrap()
                .unwrap()
                .worktree_setup(),
            None
        );
        let saved = answer(
            &mut socket,
            json!({"type": "project.setup", "requestId": "save", "projectId": project.id,
                   "command": " touch setup-ran ", "forAgents": false}),
        )
        .await;
        assert_eq!(saved["type"], "project.updated", "{saved}");
        assert_eq!(
            saved["project"]["settings"]["worktreeSetup"],
            json!({"command": "touch setup-ran", "forAgents": false})
        );

        let create = |id: &str, branch: &str, setup: Option<&str>| {
            let mut message = json!({"type": "worktree.create", "requestId": id,
                "repoPath": repo.to_string_lossy(), "branch": branch, "newBranch": true,
                "path": root.join("checkouts").join(branch).to_string_lossy()});
            if let Some(setup) = setup {
                message["runSetup"] = json!(setup);
                message["setupFolder"] = message["path"].clone();
            }
            message
        };
        let plain = answer(&mut socket, create("plain", "plain", None)).await;
        assert_eq!(plain["type"], "worktree.done", "{plain}");
        assert!(plain.get("setup").is_none(), "{plain}");
        let changed = answer(
            &mut socket,
            create("changed", "changed", Some("touch something-else")),
        )
        .await;
        assert_eq!(changed["type"], "worktree.done", "{changed}");
        assert_eq!(changed["setup"]["state"], "skipped", "{changed}");
        assert!(changed["setup"]["reason"]
            .as_str()
            .unwrap()
            .contains("changed after the form opened"));
        for branch in ["plain", "changed"] {
            assert!(!root
                .join("checkouts")
                .join(branch)
                .join("setup-ran")
                .exists());
        }

        // A background create keeps its row once done, saying what came of the setup, until dismissed.
        let job = answer(
            &mut socket,
            json!({"type": "worktree.job.start", "requestId": "job", "repoPath": repo.to_string_lossy(),
                   "branch": "job", "newBranch": true, "runSetup": "touch something-else",
                   "path": root.join("checkouts").join("job").to_string_lossy()}),
        )
        .await;
        assert_eq!(job["type"], "worktree.job.started", "{job}");
        let job_id = job["job"]["jobId"].as_str().unwrap().to_string();
        let done = jobs_until(&mut socket, |jobs| jobs["jobs"][0]["status"] == "done").await;
        assert_eq!(done["jobs"][0]["jobId"], job_id.as_str());
        assert_eq!(done["jobs"][0]["setup"]["state"], "skipped", "{done}");
        // Its checkout is made: the row is not a create still in progress.
        let busy = super::super::worktree_jobs::busy_paths(&super::super::booted_state(address));
        assert!(
            !busy.contains(done["jobs"][0]["path"].as_str().unwrap()),
            "{busy:?}"
        );
        socket
            .send(Message::Text(
                json!({"type": "worktree.job.dismiss", "jobId": job_id}).to_string(),
            ))
            .await
            .unwrap();
        jobs_until(&mut socket, |jobs| {
            jobs["jobs"].as_array().is_some_and(Vec::is_empty)
        })
        .await;
        assert!(root.join("checkouts/job/a.txt").exists());
        assert!(!root.join("checkouts/job/setup-ran").exists());

        let cleared = answer(
            &mut socket,
            json!({"type": "project.setup", "requestId": "clear", "projectId": project.id,
                   "command": null}),
        )
        .await;
        assert_eq!(cleared["type"], "project.updated", "{cleared}");
        assert!(cleared["project"]["settings"]
            .get("worktreeSetup")
            .is_none());
        socket.close(None).await.ok();
        let _ = std::fs::remove_dir_all(root);
    }
}
