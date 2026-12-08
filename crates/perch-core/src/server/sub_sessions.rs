//! `perch spawn`, `list` and `stop` on the core: the routes in `server/agent.rs` call these
//! with the caller already authenticated as an agent (`agent_identity`). Own design, slice 4;
//! the rules are `crate::sub_sessions`, the records `db/sub_sessions.rs`.
//!
//! A spawn is admitted and recorded in one transaction before anything is started. The child
//! is an ordinary session of the lead's Workspace, launched like one a person opens (same
//! registration, Instructions pin, identity and native bridge), except that nobody views it
//! and its first message is its task, passed on the agent's command line so no input lease
//! and no typing into a prompt is involved. A launch that cannot be shown to have started or
//! failed stays `start_unknown`; a stop that is not confirmed stays `stop_unknown`. Unknown
//! is not exit: both keep counting against the limits.
use super::*;
use crate::agent_fleet::{
    AgentRegistration, AgentState, ClientIdentity, ClientKind, ProviderCapability,
};
use crate::agent_identity::AgentIdentity;
use crate::db::{Reserved, SubSessionRow, SubSessionSpec};
use crate::sub_sessions::{self, Report, ReportSource, SubState};
use serde_json::{json, Value};

/// An error for the agent: the status to answer with and the text it reads.
pub(super) type Failure = (StatusCode, String);

pub(super) fn fail(status: StatusCode, text: impl Into<String>) -> Failure {
    (status, text.into())
}

pub(super) fn internal(context: &str, error: impl std::fmt::Display) -> Failure {
    tracing::error!(%error, "{context}");
    fail(
        StatusCode::INTERNAL_SERVER_ERROR,
        format!("Perch could not {context}"),
    )
}

/// The agents a lead may start.
pub(super) const AGENTS: [&str; 4] = ["claude", "codex", "pi", "omp"];

fn service_client() -> Result<ClientIdentity, Failure> {
    ClientIdentity::new("sub-session-launcher", "perch-core", ClientKind::Service)
        .map_err(|error| internal("name the launcher", error))
}

pub(super) fn key_of(
    app: &AppState,
    session_id: &str,
    provider: &str,
) -> Result<AgentKey, Failure> {
    let row = app
        .db
        .get_session(session_id)
        .map_err(|error| internal("read the session", error))?
        .ok_or_else(|| fail(StatusCode::NOT_FOUND, "that session no longer exists"))?;
    let workspace = row
        .workspace_id
        .unwrap_or_else(|| format!("session-{session_id}"));
    AgentKey::new(&workspace, session_id, provider)
        .map_err(|error| internal("name the session", error))
}

/// Bring a record that says "may be running" up to what perchd confirms. Only a confirmed
/// exit changes it; an unreachable daemon changes nothing.
pub(super) fn reconcile(app: &AppState, row: &SubSessionRow) -> SubState {
    if !matches!(
        row.state,
        SubState::Running | SubState::StartUnknown | SubState::StopUnknown
    ) {
        return row.state;
    }
    let Ok(key) = key_of(app, &row.child_session_id, &row.provider_id) else {
        return row.state;
    };
    if crate::daemon::session_state(&crate::agent_runtime::terminal_key(&key))
        != crate::daemon::RuntimeState::Exited
    {
        return row.state;
    }
    let settled = if row.state == SubState::StopUnknown {
        SubState::Stopped
    } else {
        SubState::Exited
    };
    match app
        .db
        .move_sub_session(&row.child_session_id, &[row.state], settled)
    {
        Ok(moved) => {
            // A stop that was unknown is now confirmed: the child closes like any confirmed stop.
            if moved && settled == SubState::Stopped {
                close_stopped(app, &key);
            }
            settled
        }
        Err(_) => row.state,
    }
}

/// A confirmed-stopped child closes in every window (`session::close_stopped_child`). If that
/// cannot finish, the stop still stands: its runtime record is kept for the next start to close.
fn close_stopped(app: &AppState, key: &AgentKey) {
    if let Err(error) = super::session::close_stopped_child(app, &key.session_id) {
        tracing::warn!(%error, "a stopped sub-session could not be closed yet");
        if let Err(error) = persist_agent_runtime(app, key) {
            tracing::warn!(%error, "could not checkpoint a stopped sub-session");
        }
        notify_session_updated(app, &key.session_id);
    }
}

/// On start: close every confirmed-stopped child that still has a runtime record or a shell, as
/// [`close_stopped`] would have when it stopped. Nothing else is touched.
pub(super) fn close_stopped_children(app: &AppState) {
    let children = match app.db.stopped_children() {
        Ok(children) => children,
        Err(error) => {
            tracing::warn!(%error, "could not read stopped sub-sessions");
            return;
        }
    };
    let records = app.agent_runtime.lifecycle().list();
    for child in children {
        let has_record = records.iter().any(|record| record.key.session_id == child);
        let has_shell = app
            .workspace_terminals
            .list(&child)
            .is_ok_and(|shells| !shells.is_empty());
        if !(has_record || has_shell) {
            continue;
        }
        if let Err(error) = super::session::close_stopped_child(app, &child) {
            tracing::warn!(%error, "a stopped sub-session could not be closed yet");
        }
    }
}

pub(super) struct SpawnRequest {
    pub agent: String,
    pub model: Option<String>,
    /// `--effort`, checked against the agent's own levels; none: the agent's default.
    pub effort: Option<String>,
    pub task: String,
    /// `--name`; without one the child is named from its task (`sub_sessions::session_name`).
    pub name: Option<String>,
    pub key: String,
    pub worktree: bool,
    /// `--project`: the Project a bot's job runs in, by id or name; none: the bot's default Project.
    pub project: Option<String>,
    /// Minutes of silence before `perch list` marks the child quiet; `None` = the default.
    pub quiet_after: Option<u32>,
    /// The suggested-task card a person started this from: a bot's job then answers the card's
    /// message (or none), never the one open at approval.
    pub card: Option<String>,
}

impl SpawnRequest {
    pub fn parse(body: &Value) -> Result<Self, Failure> {
        let bad = |text: String| fail(StatusCode::BAD_REQUEST, text);
        let agent = body["agent"].as_str().unwrap_or_default();
        if !AGENTS.contains(&agent) {
            return Err(bad(format!(
                "choose the agent with --agent: {}",
                AGENTS.join(", ")
            )));
        }
        let task = sub_sessions::check_task(body["task"].as_str().unwrap_or_default())
            .map_err(bad)?
            .to_string();
        let model = match body["model"].as_str() {
            Some(model) => Some(sub_sessions::check_model(model).map_err(bad)?.to_string()),
            None => None,
        };
        let effort = match body["effort"].as_str() {
            Some(effort) => Some(
                sub_sessions::check_effort(agent, effort)
                    .map_err(bad)?
                    .to_string(),
            ),
            None => None,
        };
        let key = sub_sessions::check_key(body["key"].as_str().unwrap_or_default())
            .map_err(bad)?
            .to_string();
        let quiet_after = match body.get("quietAfter").filter(|value| !value.is_null()) {
            Some(value) => {
                Some(sub_sessions::check_quiet_after(value.as_u64().unwrap_or(0)).map_err(bad)?)
            }
            None => None,
        };
        Ok(Self {
            agent: agent.to_string(),
            model,
            effort,
            task,
            name: body["name"].as_str().map(str::to_string),
            key,
            worktree: body["worktree"].as_bool().unwrap_or(false),
            project: project_field(&body["project"]).map_err(bad)?,
            quiet_after,
            card: None,
        })
    }
}

/// The `project` of a spawn or suggestion (`--project`): absent or null for none, else a Project's name or id.
/// Any other value, an empty name included, is refused, never read as none.
pub(super) fn project_field(value: &Value) -> Result<Option<String>, String> {
    match value {
        Value::Null => Ok(None),
        Value::String(project) if !project.trim().is_empty() => {
            Ok(Some(project.trim().to_string()))
        }
        _ => Err("--project names a Project by its name or its id".into()),
    }
}

/// Only a bot's lead names a Project for a job (`--project`); anyone else's sub-session runs in its own
/// Workspace. Checked before a job is started or put on a card, by every way one is asked for.
pub(super) fn check_project(
    app: &AppState,
    caller: &AgentIdentity,
    project: Option<&str>,
) -> Result<(), Failure> {
    if project.is_some() && !leads_a_bot(app, &caller.session_id) {
        return Err(fail(
            StatusCode::BAD_REQUEST,
            "--project is for a bot's jobs; a sub-session of yours runs in your own Workspace",
        ));
    }
    Ok(())
}

/// Name a new child after its work (`sub_sessions::session_name`) through the auto-title path, so the
/// sidebar, its tab and `perch list` show it and a later rename still wins.
fn name_child(db: &HistoryDb, child: &str, name: Option<&str>, task: &str) {
    if let Err(error) = db.set_cli_title(child, &sub_sessions::session_name(name, task)) {
        tracing::warn!(%error, "could not name a sub-session");
    }
}

fn child_json(
    row: &SubSessionRow,
    state: SubState,
    duplicate: bool,
    effort: Option<String>,
) -> Value {
    json!({
        "session": row.child_session_id,
        "agent": row.provider_id,
        "model": row.model,
        "effort": effort,
        "dispatch": state.as_str(),
        "duplicate": duplicate,
    })
}

/// `perch spawn`, with the lead allowed to start without asking. Any turn may spawn (owner decision
/// 2026-11-08); the run's limits bound it.
pub(super) async fn spawn(
    app: &AppState,
    caller: &AgentIdentity,
    request: SpawnRequest,
) -> Result<Value, Failure> {
    start(app, caller, request).await
}

/// Start a sub-session of `caller`: depth, the run's limits, the key and the launch, the same for
/// `perch spawn` and a person's Start on a suggested task.
pub(super) async fn start(
    app: &AppState,
    caller: &AgentIdentity,
    request: SpawnRequest,
) -> Result<Value, Failure> {
    start_with(
        app,
        caller,
        request,
        None,
        launch,
        super::terminal::open_run_terminal,
    )
    .await
}

/// `start`, with the checkout a job is placed in (`None`: Perch's default), the launcher and the start of a setup
/// terminal given: a test places a real checkout and launches and opens nothing.
pub(super) async fn start_with(
    app: &AppState,
    caller: &AgentIdentity,
    request: SpawnRequest,
    checkout: Option<String>,
    launcher: impl FnOnce(&AppState, &SubSessionRow, &str, Option<String>) -> Result<(), LaunchFailure>
        + Send
        + 'static,
    open_setup: impl FnOnce(&AppState, &super::terminal::AdmittedRun) -> anyhow::Result<()>
        + Send
        + 'static,
) -> Result<Value, Failure> {
    let lead = app
        .db
        .get_session(&caller.session_id)
        .map_err(|error| internal("read the session", error))?
        .ok_or_else(|| fail(StatusCode::NOT_FOUND, "your session no longer exists"))?;
    if !(lead.host_id.is_empty() || lead.host_id == "local") {
        return Err(fail(
            StatusCode::FORBIDDEN,
            "sub-sessions can be started only from a session on this computer",
        ));
    }
    // A bot's lead runs in its home, so its job runs in the Project it names (or the bot's default),
    // in a checkout of its own; anyone else's sub-session runs in its lead's Workspace.
    check_project(app, caller, request.project.as_deref())?;
    let bot_job = leads_a_bot(app, &caller.session_id);
    let workspace = if bot_job {
        // A card's Project is the id it was placed in (`suggestions.rs`), never looked up by name again.
        super::bots::job_workspace(
            app,
            &caller.session_id,
            request.project.as_deref(),
            request.card.is_some(),
        )
        .map_err(|text| fail(StatusCode::BAD_REQUEST, text))?
    } else {
        let id = lead
            .workspace_id
            .as_deref()
            .ok_or_else(|| fail(StatusCode::FORBIDDEN, "this session is not in a Workspace"))?;
        app.db
            .resolve_workspace(id)
            .map_err(|error| fail(StatusCode::FORBIDDEN, error.to_string()))?
    };
    let start_cwd = if bot_job {
        workspace.path.clone()
    } else {
        lead.cwd.clone()
    };
    let (_, preferences) = app
        .db
        .provider_preferences()
        .map_err(|error| internal("read the agent settings", error))?;
    if preferences
        .get(&request.agent)
        .is_some_and(|preference| !preference.enabled)
    {
        return Err(fail(
            StatusCode::FORBIDDEN,
            format!("{} is disabled in Perch's Agents settings", request.agent),
        ));
    }
    let child_id = Uuid::new_v4().to_string();
    // A bot's job is for the message its lead's turn answers, read back to the turn's start once, here: the
    // same answer gives its task the message's link and binds its report there. A card got both when it
    // was suggested.
    let origin = match &request.card {
        Some(_) => None,
        None => super::bot_engine::origin_now(app, &caller.session_id).await,
    };
    let task = if request.key.starts_with(&crate::suggestions::spawn_key("")) {
        request.task.clone()
    } else {
        super::bot_engine::job_task(origin.as_ref(), &request.task)
    };
    let spec = SubSessionSpec {
        child_session_id: &child_id,
        parent_session_id: &caller.session_id,
        parent_incarnation: &caller.incarnation,
        workspace: &workspace,
        cwd: &start_cwd,
        provider_id: &request.agent,
        model: request.model.as_deref(),
        spawn_key: &request.key,
        task: &task,
    };
    // A bot's job remembers the message it was started for (its report and `perch reply` go there),
    // before it is reserved and launched: a report can come before this call returns.
    match &request.card {
        Some(card) => {
            if let Err(error) = app.db.inherit_bot_job(card, &child_id, &caller.session_id) {
                tracing::warn!(%error, "could not carry a card's message over to its job");
            }
        }
        None => super::bot_engine::remember_job(&app.db, origin.as_ref(), &child_id),
    }
    let row = match app
        .db
        .reserve_sub_session(&spec)
        .map_err(|error| internal("record the sub-session", error))?
    {
        Reserved::Refused(refusal) => {
            use sub_sessions::Refusal;
            let status = match refusal {
                Refusal::Concurrent(_) => StatusCode::CONFLICT,
                Refusal::Depth => StatusCode::FORBIDDEN,
            };
            return Err(fail(status, refusal.message()));
        }
        Reserved::Existing(row) => {
            let state = reconcile(app, &row);
            let effort = app
                .db
                .sub_session_effort(&row.child_session_id)
                .ok()
                .flatten();
            return Ok(child_json(&row, state, true, effort));
        }
        Reserved::New(row) => row,
    };
    name_child(
        &app.db,
        &row.child_session_id,
        request.name.as_deref(),
        &request.task,
    );
    if let Some(effort) = &request.effort {
        if let Err(error) = app.db.set_sub_session_effort(&row.child_session_id, effort) {
            tracing::warn!(%error, "could not keep a sub-session's effort");
        }
    }
    if let Some(minutes) = request.quiet_after {
        if let Err(error) = app.db.set_quiet_after(&row.child_session_id, minutes) {
            tracing::warn!(%error, "could not keep a sub-session's quiet threshold");
        }
    }

    let mut cwd = start_cwd;
    // An agent's checkout runs the Project's setup command when the Project allows it. It is admitted here
    // (quick, no perchd) so the child's task can name it, and its terminal starts after the child is
    // scheduled: the child never waits on setup.
    let mut setup = None;
    if request.worktree || bot_job {
        let name = checkout_name(request.name.as_deref(), &request.task);
        cwd = place_in_worktree(app, &row, &workspace, &name, checkout).await?;
        setup = admit_agent_setup(app, &child_id, &cwd).await;
    }
    place_beside_lead(app, &caller.session_id, &child_id);

    let launch_app = app.clone();
    let launch_row = row.clone();
    let note = match &setup {
        Some(Ok(admitted)) => Some(admitted.command().to_string()),
        _ => None,
    };
    let launched =
        tokio::task::spawn_blocking(move || launcher(&launch_app, &launch_row, &cwd, note)).await;
    // Admitted, so started whatever came of the launch: the checkout stays, and the admission is never retried.
    let setup = match setup {
        None => None,
        Some(Err(outcome)) => Some(outcome),
        Some(Ok(admitted)) => Some(open_agent_setup(app, admitted, open_setup).await),
    };
    let launched = match launched {
        Ok(launched) => launched,
        Err(error) => {
            let (status, why) = internal("start the sub-session", error);
            return Err((status, why + &setup_note(setup.as_ref())));
        }
    };
    match launched {
        Ok(()) => {
            let _ = app
                .db
                .move_sub_session(&child_id, &[SubState::Starting], SubState::Running);
            let mut answer = child_json(&row, SubState::Running, false, request.effort.clone());
            if let Some(outcome) = setup {
                answer["setup"] = json!(outcome);
            }
            Ok(answer)
        }
        Err(launch_error) => {
            if launch_error.confirmed_absent {
                discard(app, &row);
            } else {
                let _ = app.db.move_sub_session(
                    &child_id,
                    &[SubState::Starting],
                    SubState::StartUnknown,
                );
            }
            Err(fail(
                StatusCode::BAD_GATEWAY,
                launch_error.message + &setup_note(setup.as_ref()),
            ))
        }
    }
}

/// For a launch that failed: setup started beside it keeps running in the checkout, so the caller hears of it.
fn setup_note(setup: Option<&crate::protocol::WorktreeSetupOutcome>) -> String {
    let session = |outcome: &crate::protocol::WorktreeSetupOutcome| {
        outcome.session_id.clone().unwrap_or_default()
    };
    match setup {
        Some(outcome) if outcome.state == "started" => format!(
            " The Project's setup command is already running in its own terminal of the checkout ({}).",
            session(outcome)
        ),
        Some(outcome) if outcome.state == "unknown" => format!(
            " The Project's setup command may be running in its own terminal of the checkout ({}).",
            session(outcome)
        ),
        _ => String::new(),
    }
}

/// Whether `lead` is a bot's lead: each of its jobs runs in its own worktree, asked for or not
/// (docs/DECISIONS.md "Perch bots"), so a bot never changes the owner's checkout. An unreadable bot
/// record counts as one: a job is never put in the shared checkout on uncertainty.
pub(super) fn leads_a_bot(app: &AppState, lead: &str) -> bool {
    !matches!(app.db.bot_approval_for_lead(lead), Ok(None))
}

/// A child that was recorded and then confirmed never to have started leaves nothing behind.
fn discard(app: &AppState, row: &SubSessionRow) {
    if let Ok(key) = key_of(app, &row.child_session_id, &row.provider_id) {
        let _ = app.agent_runtime.remove(&key);
    }
    if let Err(error) = app.db.delete_session(&row.child_session_id) {
        tracing::warn!(%error, "could not remove a sub-session that never started");
    }
}

/// What a spawned checkout and its branch are named from: `--name` when it makes a branch name,
/// else the task's first line (`worktree::create` slugs either).
fn checkout_name(name: Option<&str>, task: &str) -> String {
    match name.filter(|name| !crate::worktree::slugify_task_name(name).is_empty()) {
        Some(name) => name.to_string(),
        None => task
            .lines()
            .next()
            .unwrap_or_default()
            .chars()
            .take(60)
            .collect(),
    }
}

/// A new child's default place: right after its lead and the lead's earlier children in the
/// host's chat order, which the sidebar and the strip both show (clients nest a child under its
/// lead anyway; this keeps the order they write back the same). Only when the order lists the lead.
fn place_beside_lead(app: &AppState, lead: &str, child: &str) {
    let siblings: std::collections::HashSet<String> = app
        .db
        .sub_sessions_of(lead)
        .unwrap_or_default()
        .into_iter()
        .map(|row| row.child_session_id)
        .collect();
    rearrange(app, |order| {
        sub_sessions::place_after_lead(order, lead, child, |id| siblings.contains(id))
    });
}

/// Apply `edit` to the host's chat order and broadcast it like a person's write.
fn rearrange(app: &AppState, edit: impl FnOnce(&mut Vec<String>) -> bool) {
    let _guard = app.foundation_lock.lock().unwrap();
    let mut order = app.db.workspace_order(crate::db::ORDER_SESSIONS);
    if !edit(&mut order) {
        return;
    }
    match app.db.set_workspace_order(crate::db::ORDER_SESSIONS, order) {
        Ok(true) => broadcast_foundation(app, workspace::order_message(app, None)),
        Ok(false) => {}
        Err(error) => tracing::warn!(%error, "could not place a sub-session in the chat order"),
    }
}

/// What came of a lead's children after its agent exited on its own ([`promote_after_exit`]).
#[derive(Debug, PartialEq, Eq)]
pub(super) enum AfterExit {
    Promoted,
    /// A process of its group still runs, or Perch cannot tell: they stay its children for now.
    Wait,
    /// The lead moved on since that exit (a new launch, another state): this exit decides nothing.
    Superseded,
}

/// The lead of `key`, whose agent exited on its own in the transition `sequence`: its children become ordinary
/// sessions ([`promote_children_of`]) only once its whole process group is confirmed gone, the proof Stop, Kill,
/// Close and Start ask for, and only while that same exit is still the lead's latest state.
pub(super) fn promote_after_exit(app: &AppState, key: &AgentKey, sequence: u64) -> AfterExit {
    let _operation = app.agent_operation_lock.lock().unwrap();
    match app.agent_runtime.lifecycle().get(key) {
        Ok(snapshot)
            if snapshot.state == crate::agent_fleet::AgentState::Exited
                && snapshot.transition_sequence == sequence => {}
        _ => return AfterExit::Superseded,
    }
    promote_once_group_gone(app, key)
}

fn promote_once_group_gone(app: &AppState, key: &AgentKey) -> AfterExit {
    match crate::daemon::group_state(&crate::agent_runtime::terminal_key(key)) {
        crate::daemon::RuntimeState::Exited => {}
        crate::daemon::RuntimeState::Alive | crate::daemon::RuntimeState::Unknown => {
            return AfterExit::Wait
        }
    }
    promote_children_of(app, &key.session_id);
    AfterExit::Promoted
}

/// A lead closes keeping its children, or exits on its own: every child not stopped becomes an
/// ordinary session, still running, in its own Workspace and folder. Its record goes (nothing
/// routes it to the lead again) and it takes the lead's place in the chat order, before the lead's
/// row goes; an order that does not list the lead yet is first given the Workspace's sessions,
/// oldest first, as clients show them. Every client hears each child's new summary. Returns the
/// children promoted.
pub(super) fn promote_children_of(app: &AppState, lead: &str) -> Vec<String> {
    try_promote_children_of(app, lead).unwrap_or_else(|error| {
        tracing::warn!(%error, "could not free a lead's sub-sessions");
        Vec::new()
    })
}

/// [`promote_children_of`] for a caller that must not go on while the children are still the lead's: a failed detach
/// is its error. A person's Close all keeping them is not one.
pub(super) fn try_promote_children_of(app: &AppState, lead: &str) -> anyhow::Result<Vec<String>> {
    // A person is stopping it with its children: they are stopped, not promoted, once it is.
    if app.leads_closing_children.lock().unwrap().contains(lead) {
        return Ok(Vec::new());
    }
    let workspace = app
        .db
        .get_session(lead)
        .ok()
        .flatten()
        .and_then(|row| row.workspace_id);
    let children = app.db.detach_children(lead)?;
    if children.is_empty() {
        return Ok(children);
    }
    let mut shown: Vec<String> = app
        .db
        .list_sessions()
        .unwrap_or_default()
        .into_iter()
        .filter(|row| row.workspace_id.is_some() && row.workspace_id == workspace)
        .map(|row| row.id)
        .collect();
    shown.reverse();
    rearrange(app, |order| {
        if !order.iter().any(|id| id == lead) {
            let missing: Vec<String> = shown.into_iter().filter(|id| !order.contains(id)).collect();
            order.extend(missing);
        }
        sub_sessions::move_after_lead(order, lead, &children)
    });
    for child in &children {
        notify_session_updated(app, child);
    }
    Ok(children)
}

/// `perch spawn --worktree`: make the child a checkout of the lead's repository, registered under
/// the lead's Workspace and hidden there (it hosts only this sub-session, which nests under its lead;
/// a person can show it). The child's session stays in the lead's Workspace and starts in the
/// checkout, which its record names. Returns the directory it starts in. A failure at any step
/// discards the child, which has not started. `name` names the checkout and its branch; `path` is
/// its location, `None` being Perch's default (`~/.perch/worktrees/<repo>/<branch>`).
async fn place_in_worktree(
    app: &AppState,
    row: &SubSessionRow,
    lead_workspace: &crate::db::WorkspaceRow,
    name: &str,
    path: Option<String>,
) -> Result<String, Failure> {
    match make_worktree(app, lead_workspace, name, path).await {
        Ok((checkout, created)) => {
            if let Err(error) =
                app.db
                    .run_child_in_checkout(&row.child_session_id, &checkout, &created)
            {
                discard(app, row);
                return Err(internal("place the sub-session in its checkout", error));
            }
            if let Err(error) = workspace::hide_workspace(app, &checkout.id) {
                tracing::warn!(%error, "could not keep a sub-session's checkout out of the sidebar");
            }
            Ok(created)
        }
        Err(message) => {
            discard(app, row);
            Err(fail(StatusCode::BAD_GATEWAY, message))
        }
    }
}

/// The admission of an agent's checkout's setup (`terminal::admit_worktree_setup`), in the Workspace the child's
/// session is in. None when the Project does not let agents' checkouts run one (no command, or the switch off):
/// there is nothing to report. `Err` is the outcome when nothing is to start.
async fn admit_agent_setup(
    app: &AppState,
    child: &str,
    cwd: &str,
) -> Option<Result<super::terminal::AdmittedSetup, crate::protocol::WorktreeSetupOutcome>> {
    let (app, child, cwd) = (app.clone(), child.to_string(), cwd.to_string());
    tokio::task::spawn_blocking(move || {
        let workspace = app
            .db
            .get_session(&child)
            .ok()
            .flatten()
            .and_then(|row| row.workspace_id)
            .unwrap_or_default();
        // A first look; the admission reads and checks the setting again, under the lock of its claim.
        let for_agents = app
            .db
            .resolve_workspace(&workspace)
            .ok()
            .and_then(|workspace| app.db.get_project(&workspace.project_id).ok().flatten())
            .and_then(|project| project.worktree_setup())
            .is_some_and(|setup| setup.for_agents);
        for_agents.then(|| {
            super::terminal::admit_worktree_setup(
                &app,
                &workspace,
                &cwd,
                super::terminal::SetupApproval::Agent,
            )
        })
    })
    .await
    .unwrap_or_else(|error| Some(Err(unknown_setup(error))))
}

/// Start an agent's admitted setup in its terminal (`terminal::open_worktree_setup`).
async fn open_agent_setup(
    app: &AppState,
    setup: super::terminal::AdmittedSetup,
    open: impl FnOnce(&AppState, &super::terminal::AdmittedRun) -> anyhow::Result<()> + Send + 'static,
) -> crate::protocol::WorktreeSetupOutcome {
    let app = app.clone();
    tokio::task::spawn_blocking(move || super::terminal::open_worktree_setup(&app, setup, open).0)
        .await
        .unwrap_or_else(unknown_setup)
}

fn unknown_setup(error: tokio::task::JoinError) -> crate::protocol::WorktreeSetupOutcome {
    crate::protocol::WorktreeSetupOutcome {
        state: "unknown".into(),
        session_id: None,
        reason: Some(format!(
            "Whether setup started is unknown ({error}); it will not run again."
        )),
    }
}

/// A checkout of the lead's repository for the child, registered under the lead's Workspace.
async fn make_worktree(
    app: &AppState,
    parent: &crate::db::WorkspaceRow,
    name: &str,
    path: Option<String>,
) -> Result<(crate::db::WorkspaceRow, String), String> {
    let created = crate::worktree::create(&crate::worktree::CreateRequest {
        repo_path: parent.path.clone(),
        name: Some(name.to_string()),
        new_branch: true,
        path,
        ..Default::default()
    })
    .await
    .map_err(|error| error.message)?;
    let summary = workspace::register_created(app, &parent.path, &created, Some(&parent.id))
        .await
        .map_err(|error| error.to_string())?;
    let checkout = app
        .db
        .resolve_workspace(&summary.id)
        .map_err(|error| error.to_string())?;
    let path = checkout.path.clone();
    Ok((checkout, path))
}

pub(super) struct LaunchFailure {
    pub(super) message: String,
    /// perchd confirms no process exists for the child.
    pub(super) confirmed_absent: bool,
}

/// Start the child's agent; `setup` names the setup command running beside it in its checkout.
/// Blocking: it talks to perchd.
fn launch(
    app: &AppState,
    row: &SubSessionRow,
    cwd: &str,
    setup: Option<String>,
) -> Result<(), LaunchFailure> {
    let effort = app
        .db
        .sub_session_effort(&row.child_session_id)
        .ok()
        .flatten();
    launch_agent(
        app,
        &row.child_session_id,
        &row.provider_id,
        row.model.as_deref(),
        effort.as_deref(),
        vec![sub_sessions::first_message(
            &row.parent_session_id,
            &row.task,
            setup.as_deref(),
        )],
        cwd,
    )
}

/// Start `provider` in `session_id` with nobody viewing it, `tail` last on its command line: a sub-session's
/// launch (its first message), and a bot's lead (`server/bots.rs`: no message, only flags; its rules, soul and
/// memory reach it in its Instructions file). Blocking: it talks to perchd.
pub(super) fn launch_agent(
    app: &AppState,
    session_id: &str,
    provider: &str,
    model: Option<&str>,
    effort: Option<&str>,
    tail: Vec<String>,
    cwd: &str,
) -> Result<(), LaunchFailure> {
    let key = key_of(app, session_id, provider).map_err(|(_, message)| LaunchFailure {
        message,
        confirmed_absent: true,
    })?;
    let terminal = crate::agent_runtime::terminal_key(&key);
    let failure = |message: String| LaunchFailure {
        message,
        confirmed_absent: crate::daemon::session_state(&terminal)
            == crate::daemon::RuntimeState::Exited
            && !app.agent_runtime.runtime_alive(&key),
    };
    let manifest = app
        .agent_runtime
        .providers()
        .get(provider)
        .ok_or_else(|| failure(format!("unknown agent {provider}")))?;

    let mut extra = model_args(provider, model, effort);
    let provider_session_id = if provider == "claude" {
        let id = Uuid::new_v4().to_string();
        app.db
            .set_claude_session_id(session_id, &id)
            .map_err(|error| failure(error.to_string()))?;
        extra.extend(["--session-id".into(), id.clone()]);
        Some(id)
    } else {
        None
    };
    extra.extend(bridge_args(&key, provider, true).map_err(|error| failure(error.to_string()))?);
    // A task is the last argument: the agent reads it as its first message.
    extra.extend(tail);

    let registration = AgentRegistration {
        key: key.clone(),
        provider_id: provider.to_string(),
        provider_session_id,
        resumable: manifest.supports_capability(
            crate::agent_fleet::AgentMode::Cli,
            ProviderCapability::Resume,
        ),
        now_ms: now_millis(),
    };
    {
        let _guard = app.foundation_lock.lock().unwrap();
        app.agent_runtime
            .lifecycle()
            .register(registration.clone())
            .map_err(|error| failure(error.to_string()))?;
        app.db
            .set_cli_provider(session_id, provider)
            .map_err(|error| failure(error.to_string()))?;
        persist_agent_runtime(app, &key).map_err(|error| failure(error.to_string()))?;
    }
    // The change record of the child's first turn starts before the agent can touch a file.
    if let Err(error) = app.agent_runtime.record_turn_boundary(&key, true) {
        tracing::warn!(%error, "could not record the first turn boundary of a sub-session");
    }
    let client = service_client().map_err(|(_, message)| failure(message))?;
    let on_data: crate::terminal::TerminalDataListener = Arc::new(|_, _| {});
    let on_exit: crate::terminal::TerminalExitListener = Arc::new(|_, _| {});
    app.agent_runtime
        .attach_cli_with_ready(
            registration,
            cwd,
            client.clone(),
            120,
            32,
            &extra,
            false,
            on_data,
            on_exit,
            |_, _| {},
        )
        .map_err(|error| failure(error.to_string()))?;
    launched(app, &key, &client);
    Ok(())
}

/// Wake `provider`'s agent of `session_id` again in its own conversation, `provider_session_id`,
/// with nobody viewing it: a bot's Start of the lead it already has (`server/bots.rs`). Through the
/// runtime's resume path (`resume_cli`, a wake), never a fresh conversation. Blocking.
#[allow(clippy::too_many_arguments)]
pub(super) fn resume_agent(
    app: &AppState,
    session_id: &str,
    provider: &str,
    model: Option<&str>,
    effort: Option<&str>,
    cwd: &str,
    provider_session_id: &str,
    tail: Vec<String>,
) -> Result<(), LaunchFailure> {
    let key = key_of(app, session_id, provider).map_err(|(_, message)| LaunchFailure {
        message,
        confirmed_absent: true,
    })?;
    let terminal = crate::agent_runtime::terminal_key(&key);
    let failure = |message: String| LaunchFailure {
        message,
        confirmed_absent: crate::daemon::session_state(&terminal)
            == crate::daemon::RuntimeState::Exited
            && !app.agent_runtime.runtime_alive(&key),
    };
    let manifest = app
        .agent_runtime
        .providers()
        .get(provider)
        .ok_or_else(|| failure(format!("unknown agent {provider}")))?;
    let mut extra = model_args(provider, model, effort);
    extra.extend(bridge_args(&key, provider, false).map_err(|error| failure(error.to_string()))?);
    extra.extend(tail);
    {
        let _guard = app.foundation_lock.lock().unwrap();
        let lifecycle = app.agent_runtime.lifecycle();
        let kept = match lifecycle.get(&key) {
            Ok(_) => lifecycle
                .set_provider_session_id(&key, Some(provider_session_id.to_string()))
                .map(|_| ()),
            Err(_) => lifecycle
                .register(AgentRegistration {
                    key: key.clone(),
                    provider_id: provider.to_string(),
                    provider_session_id: Some(provider_session_id.to_string()),
                    resumable: manifest.supports_capability(
                        crate::agent_fleet::AgentMode::Cli,
                        ProviderCapability::Resume,
                    ),
                    now_ms: now_millis(),
                })
                .map(|_| ()),
        };
        kept.map_err(|error| failure(error.to_string()))?;
        app.db
            .set_cli_provider(session_id, provider)
            .map_err(|error| failure(error.to_string()))?;
        persist_agent_runtime(app, &key).map_err(|error| failure(error.to_string()))?;
    }
    let client = service_client().map_err(|(_, message)| failure(message))?;
    let on_data: crate::terminal::TerminalDataListener = Arc::new(|_, _| {});
    let on_exit: crate::terminal::TerminalExitListener = Arc::new(|_, _| {});
    app.agent_runtime
        .resume_cli(
            &key,
            cwd,
            client.clone(),
            120,
            32,
            &extra,
            on_data,
            on_exit,
            now_millis(),
        )
        .map_err(|error| failure(error.to_string()))?;
    launched(app, &key, &client);
    Ok(())
}

/// `--model` and the effort flags of a launch.
fn model_args(provider: &str, model: Option<&str>, effort: Option<&str>) -> Vec<String> {
    let mut extra: Vec<String> = Vec::new();
    if let Some(model) = model {
        extra.extend(["--model".into(), model.to_string()]);
    }
    if let Some(effort) = effort {
        // Checked against the harness's own levels when it was asked for; checked again here.
        if sub_sessions::check_effort(provider, effort).is_ok() {
            extra.extend(sub_sessions::effort_args(provider, effort));
        }
    }
    extra
}

/// The native bridge's arguments (`fresh`: a new conversation's bridge files).
fn bridge_args(key: &AgentKey, provider: &str, fresh: bool) -> anyhow::Result<Vec<String>> {
    let paths = crate::native_ui::prepare(key, provider, fresh)?;
    if provider == "codex" {
        return Ok(Vec::new());
    }
    let flag = if provider == "claude" {
        "--settings"
    } else {
        "--extension"
    };
    Ok(vec![
        flag.into(),
        paths.extension.to_string_lossy().into_owned(),
    ])
}

/// After a launch or a resume nobody views: the launcher lets go, the chat is observed and the
/// session is listed.
fn launched(app: &AppState, key: &AgentKey, client: &ClientIdentity) {
    let session_id = key.session_id.as_str();
    // Nobody views a child; the agent keeps running in perchd without the launcher.
    let _ = app.agent_runtime.detach(key, client);
    if let Err(error) = native_ui::observe(app, key.clone()) {
        tracing::warn!(%error, "native UI observation unavailable for a sub-session");
    }
    if let Err(error) = app.db.mark_cli_activity(session_id) {
        tracing::warn!(%error, "could not make a sub-session visible");
    } else {
        app.cli_active_sessions
            .lock()
            .unwrap()
            .insert(session_id.to_string());
    }
    if let Err(error) = persist_agent_runtime(app, key) {
        tracing::warn!(%error, "could not checkpoint a sub-session");
    }
    notify_session_updated(app, session_id);
}

/// A member's report, always a claim: its own `perch report` of the latest turn, else (for a child
/// only) the running summary a cheap model wrote, else nothing.
pub(super) fn member_report(app: &AppState, session_id: &str, is_child: bool) -> Option<Report> {
    let own = app.db.latest_session_report(session_id).ok().flatten();
    if !is_child {
        return own
            .map(|(text, at)| Report {
                text,
                source: ReportSource::Reported,
                at,
                model: None,
                outcome: None,
                files: Vec::new(),
            })
            .map(|report| with_details(app, session_id, report));
    }
    resolve_child_report(app, session_id)
}

/// The outcome and files an agent's own report named, added to a report that is its own words.
fn with_details(app: &AppState, session_id: &str, mut report: Report) -> Report {
    if report.source == ReportSource::Reported {
        if let Ok((outcome, files)) = app.db.latest_report_details(session_id) {
            (report.outcome, report.files) = (outcome, files);
        }
    }
    report
}

/// A child's report from what is recorded: its own, else the running summary.
pub(super) fn resolve_child_report(app: &AppState, child_session_id: &str) -> Option<Report> {
    sub_sessions::choose_report(
        app.db
            .latest_session_report(child_session_id)
            .ok()
            .flatten(),
        app.db.session_summary(child_session_id).ok().flatten(),
        app.settings.get().reporter_enabled,
    )
    .map(|report| with_details(app, child_session_id, report))
}

/// What a sub-session was asked to start as and what its provider says it runs as (`None` for a
/// lead, and for `effective` while the provider has reported nothing).
pub(super) fn launch_facts(
    app: &AppState,
    session_id: &str,
    provider: &str,
    child: Option<&SubSessionRow>,
) -> (Option<crate::crew::Launch>, Option<crate::crew::Launch>) {
    use crate::crew::Launch;
    let requested = child.map(|row| Launch {
        agent: Some(row.provider_id.clone()),
        model: row.model.clone(),
        effort: app.db.sub_session_effort(session_id).ok().flatten(),
    });
    let effective = key_of(app, session_id, provider)
        .ok()
        .and_then(|key| app.native_bridge(&key))
        .and_then(|bridge| bridge.latest())
        .map(|snapshot| Launch {
            agent: Some(provider.to_string()),
            model: snapshot.model,
            effort: snapshot.effort,
        });
    (requested, effective)
}

fn launch_json(launch: &Option<crate::crew::Launch>) -> Value {
    launch.as_ref().map_or(
        Value::Null,
        |launch| json!({ "agent": launch.agent, "model": launch.model, "effort": launch.effort }),
    )
}

/// What one member of the run looks like, from Perch's own records. `needsYou` is a pending
/// approval or question, never something the agent said.
fn member_json(
    app: &AppState,
    caller: &AgentIdentity,
    session_id: &str,
    provider: &str,
    child: Option<(&SubSessionRow, SubState)>,
) -> Value {
    let title = app
        .db
        .session_title(session_id)
        .ok()
        .flatten()
        .unwrap_or_default();
    let key = key_of(app, session_id, provider).ok();
    let snapshot = key
        .as_ref()
        .and_then(|key| app.agent_runtime.snapshot(key).ok());
    let lifecycle = snapshot.as_ref().map(|snapshot| snapshot.state);
    let quiet = snapshot.as_ref().and_then(|snapshot| {
        sub_sessions::quiet_minutes(
            child.is_some() && snapshot.state == AgentState::Working,
            snapshot.last_activity_ms.max(snapshot.last_transition_ms),
            now_millis(),
            app.db
                .quiet_after(session_id)
                .ok()
                .flatten()
                .unwrap_or(sub_sessions::DEFAULT_QUIET_AFTER_MINUTES),
        )
    });
    let report = member_report(app, session_id, child.is_some());
    let (requested, effective) = launch_facts(app, session_id, provider, child.map(|(row, _)| row));
    json!({
        "session": session_id,
        "role": if child.is_some() { "child" } else { "lead" },
        "you": session_id == caller.session_id,
        "agent": provider,
        "model": child.and_then(|(row, _)| row.model.clone()),
        "requested": launch_json(&requested),
        "effective": launch_json(&effective),
        "title": title,
        "dispatch": child.map(|(_, state)| state.as_str()),
        // A confirmed stop is an exit, whatever a record restored after a restart still says.
        "state": match (child.map(|(_, state)| state), lifecycle) {
            (Some(SubState::Stopped), _) => json!(AgentState::Exited),
            (_, Some(state)) => json!(state),
            (_, None) => Value::String("unknown".into()),
        },
        "needsYou": lifecycle == Some(AgentState::Blocked),
        "quietMinutes": quiet,
        "task": child.map(|(row, _)| row.task.clone()),
        // Which of the member's conversations it is in now, and which one its report came from:
        // a child that was reset is still this child, and its old report is not its new word.
        "conversation": app.db.conversation_ordinal(session_id).unwrap_or(0),
        "reportConversation": app.db.latest_report_conversation(session_id).unwrap_or(0),
        "report": report.map(|report| json!({
            "text": report.text,
            "source": report.source.as_str(),
            "model": report.model,
            "at": report.at,
            "outcome": report.outcome,
            "files": report.files,
        })),
    })
}

/// `perch list`: the caller's run, its lead and the lead's children.
pub(super) async fn list(app: &AppState, caller: &AgentIdentity) -> Result<Value, Failure> {
    let app = app.clone();
    let caller = caller.clone();
    tokio::task::spawn_blocking(move || {
        let lead_id = app
            .db
            .parent_of(&caller.session_id)
            .map_err(|error| internal("read the session", error))?
            .unwrap_or_else(|| caller.session_id.clone());
        let lead_provider = if lead_id == caller.session_id {
            caller.provider_id.clone()
        } else {
            app.db
                .get_session(&lead_id)
                .ok()
                .flatten()
                .and_then(|row| row.cli_provider_id)
                .unwrap_or_default()
        };
        let mut members = vec![member_json(&app, &caller, &lead_id, &lead_provider, None)];
        // Only the children of the caller's own run: an earlier conversation's are not its to see.
        let run = app
            .db
            .run_of(&caller.session_id)
            .map_err(|error| internal("read the session", error))?
            .unwrap_or_default();
        for row in app
            .db
            .sub_sessions_in_run(&run)
            .map_err(|error| internal("read the sub-sessions", error))?
        {
            let state = reconcile(&app, &row);
            members.push(member_json(
                &app,
                &caller,
                &row.child_session_id,
                &row.provider_id,
                Some((&row, state)),
            ));
        }
        let suggested = super::suggestions::listed(&app, &lead_id);
        Ok(json!({ "lead": lead_id, "members": members, "suggested": suggested }))
    })
    .await
    .map_err(|error| internal("list the run", error))?
}

/// `perch stop <session>`: stop one of the caller's own children, and say it stopped only once
/// perchd confirms the process is gone.
/// `perch read`: a bounded tail of one of the caller's own sub-sessions' transcript
/// (`child_read.rs`), read from the snapshot its native bridge holds. Another session, and a
/// sub-session asking, are refused; a child whose conversation Perch cannot reach says so.
pub(super) async fn read(
    app: &AppState,
    caller: &AgentIdentity,
    target: &str,
    turns: usize,
) -> Result<Value, Failure> {
    let app = app.clone();
    let caller = caller.clone();
    let target = target.to_string();
    tokio::task::spawn_blocking(move || {
        if app
            .db
            .parent_of(&caller.session_id)
            .map_err(|error| internal("read the session", error))?
            .is_some()
        {
            return Err(fail(
                StatusCode::FORBIDDEN,
                "a sub-session cannot read another session; only a lead can, and only its own sub-sessions",
            ));
        }
        let row = app
            .db
            .sub_session(&target)
            .map_err(|error| internal("read the sub-session", error))?
            .filter(|row| {
                app.db
                    .owns_child(&caller.session_id, &row.child_session_id)
                    .unwrap_or(false)
            })
            .ok_or_else(|| {
                fail(
                    StatusCode::NOT_FOUND,
                    "that is not one of your sub-sessions",
                )
            })?;
        let state = reconcile(&app, &row);
        let key = key_of(&app, &row.child_session_id, &row.provider_id)?;
        let snapshot = app
            .native_bridge(&key)
            .and_then(|bridge| bridge.latest())
            .ok_or_else(|| {
                fail(
                    StatusCode::CONFLICT,
                    "Perch cannot read that sub-session's conversation right now (its chat is not \
                     connected); `perch list` shows its last report",
                )
            })?;
        let tail = crate::child_read::tail(&snapshot, turns);
        Ok(json!({
            "session": row.child_session_id,
            "agent": row.provider_id,
            "dispatch": state.as_str(),
            "turns": tail.turns,
            "cut": tail.cut,
            "text": tail.text,
        }))
    })
    .await
    .map_err(|error| internal("read the sub-session", error))?
}

pub(super) async fn stop(
    app: &AppState,
    caller: &AgentIdentity,
    target: &str,
) -> Result<Value, Failure> {
    let app = app.clone();
    let caller = caller.clone();
    let target = target.to_string();
    tokio::task::spawn_blocking(move || {
        let row = app
            .db
            .sub_session(&target)
            .map_err(|error| internal("read the sub-session", error))?
            .filter(|row| {
                app.db
                    .owns_child(&caller.session_id, &row.child_session_id)
                    .unwrap_or(false)
            })
            .ok_or_else(|| {
                fail(
                    StatusCode::NOT_FOUND,
                    "that is not one of your sub-sessions",
                )
            })?;
        let state = reconcile(&app, &row);
        let state = stop_child(
            &app,
            &SubSessionRow {
                state,
                ..row.clone()
            },
        )?;
        Ok(json!({ "session": row.child_session_id, "dispatch": state.as_str() }))
    })
    .await
    .map_err(|error| internal("stop the sub-session", error))?
}

/// Move a child toward `stopped`. `Ok` carries a settled state; an unconfirmed stop is an
/// error and leaves `stop_unknown`.
pub(super) fn stop_child(app: &AppState, row: &SubSessionRow) -> Result<SubState, Failure> {
    if matches!(
        row.state,
        SubState::Stopped | SubState::Exited | SubState::Failed
    ) {
        return Ok(row.state);
    }
    if !row.state.can_begin_stop() {
        return Err(fail(
            StatusCode::CONFLICT,
            "that sub-session is still starting; try again in a moment",
        ));
    }
    let key = key_of(app, &row.child_session_id, &row.provider_id)?;
    if !app
        .db
        .move_sub_session(&row.child_session_id, &[row.state], SubState::Stopping)
        .map_err(|error| internal("record the stop", error))?
    {
        return Err(fail(
            StatusCode::CONFLICT,
            "that sub-session changed; list it and try again",
        ));
    }
    let outcome = {
        let _operation = app.agent_operation_lock.lock().unwrap();
        app.agent_runtime.stop_confirmed(&key)
    };
    match outcome {
        Ok(()) => {
            let _ = app.db.move_sub_session(
                &row.child_session_id,
                &[SubState::Stopping],
                SubState::Stopped,
            );
            close_stopped(app, &key);
            Ok(SubState::Stopped)
        }
        Err(error) => {
            let _ = app.db.move_sub_session(
                &row.child_session_id,
                &[SubState::Stopping],
                SubState::StopUnknown,
            );
            tracing::warn!(%error, "a sub-session stop was not confirmed");
            Err(fail(
                StatusCode::BAD_GATEWAY,
                "Perch could not confirm that the sub-session stopped; it still counts as running. \
                 Try `perch stop` again.",
            ))
        }
    }
}

/// A person stopped or deleted a lead: stop every live child of it too. Each stop is confirmed on
/// its own; one that is not stays `stop_unknown` and the rest still proceed. `Err` says how many
/// children may still be running (a stop not confirmed, a launch still in flight, an unreadable
/// record), so a caller about to forget the lead can refuse instead.
/// A person's Stop of a lead (`terminal.kill`): `stop` stops the lead itself. With
/// `stop_sub_sessions` its children are stopped only once the lead's stop is confirmed, and its
/// exit does not promote them meanwhile; if the lead's stop fails, they keep running as its
/// children. Children kept, and any that could not be shown stopped, become ordinary sessions in
/// the lead's place once it is stopped.
pub(super) fn stop_lead<E: std::fmt::Debug>(
    app: &AppState,
    key: &AgentKey,
    stop_sub_sessions: bool,
    stop: impl FnOnce() -> Result<(), E>,
) {
    let lead = key.session_id.clone();
    if stop_sub_sessions {
        app.leads_closing_children
            .lock()
            .unwrap()
            .insert(lead.clone());
    }
    let stopped = stop();
    if let Err(error) = &stopped {
        tracing::warn!(
            ?error,
            "could not stop a lead's agent; its sub-sessions keep running"
        );
    } else if stop_sub_sessions {
        if let Err(error) = stop_children_of(app, &lead) {
            tracing::warn!(%error, "children of a stopped lead may still be running");
        }
    }
    app.leads_closing_children.lock().unwrap().remove(&lead);
    if stopped.is_ok() {
        promote_children_of(app, &lead);
    }
}

pub(super) fn stop_children_of(app: &AppState, lead_session_id: &str) -> Result<(), String> {
    let children = app
        .db
        .sub_sessions_of(lead_session_id)
        .map_err(|error| format!("could not read its sub-sessions: {error}"))?;
    let mut unconfirmed = 0;
    for row in children {
        let state = reconcile(app, &row);
        if !state.is_live() {
            continue;
        }
        if state == SubState::Starting || stop_child(app, &SubSessionRow { state, ..row }).is_err()
        {
            unconfirmed += 1;
        }
    }
    match unconfirmed {
        0 => Ok(()),
        count => Err(format!(
            "{count} of its sub-sessions could not be confirmed stopped"
        )),
    }
}

#[cfg(test)]
pub(super) mod tests {
    #[test]
    fn a_spawn_request_checks_the_leads_quiet_threshold() {
        let body = |extra: Value| {
            let mut body = json!({"agent": "claude", "task": "do it", "key": "k1"});
            body.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            body
        };
        assert_eq!(
            SpawnRequest::parse(&body(json!({}))).unwrap().quiet_after,
            None
        );
        assert_eq!(
            SpawnRequest::parse(&body(json!({"quietAfter": 45})))
                .unwrap()
                .quiet_after,
            Some(45)
        );
        assert_eq!(
            SpawnRequest::parse(&body(json!({"quietAfter": null})))
                .unwrap()
                .quiet_after,
            None
        );
        for bad in [json!(0), json!(241), json!("soon")] {
            assert!(SpawnRequest::parse(&body(json!({"quietAfter": bad}))).is_err());
        }
    }

    use super::super::agent::tests::request;
    use super::*;
    use crate::agent_identity::IdentityStore;

    /// A core booted over HTTP with its state, on a database under `root`.
    pub(in crate::server) async fn boot(root: &std::path::Path) -> (SocketAddr, Arc<HistoryDb>) {
        boot_with(root, crate::local_ui::LocalUi::in_process()).await
    }

    /// [`boot`] with a local UI the test holds, so it can present that token as a person.
    pub(in crate::server) async fn boot_with(
        root: &std::path::Path,
        local_ui: Arc<crate::local_ui::LocalUi>,
    ) -> (SocketAddr, Arc<HistoryDb>) {
        let db_path = root.join("history.sqlite");
        let db = Arc::new(HistoryDb::open(&db_path).unwrap());
        let (ready_tx, ready_rx) = tokio::sync::oneshot::channel();
        tokio::spawn(run(
            ServerOptions {
                port: 0,
                base_path: "/".into(),
                web_dist_dir: root.join("web"),
                db_path: Some(db_path),
                hosts_path: Some(root.join("hosts.json")),
                providers_path: None,
                devices_path: Some(root.join("devices.json")),
                ready_tx: Some(ready_tx),
                phone_access_port: None,
                local_ui,
            },
            db.clone(),
            root.display().to_string(),
        ));
        let address = crate::server::ready_address(ready_rx).await;
        (address, db)
    }

    /// The spawn, list and stop routes over real HTTP against a booted core, up to the point of
    /// starting an agent: what is refused, what is recorded, what a retry returns.
    #[test]
    fn a_new_child_is_named_after_its_work_and_a_rename_still_wins() {
        let root = std::env::temp_dir().join(format!("perch-sub-name-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let db = HistoryDb::open(root.join("history.sqlite")).unwrap();
        let title = |id: &str| db.get_session_row(id).unwrap().unwrap().title;
        let (workspace, _) = lead_with_child(&db, &root, SubState::Starting);
        // A launched agent's session is listed once its terminal is active.
        db.mark_cli_activity("child").unwrap();
        name_child(&db, "child", None, "Fix the parser. Then run the tests.");
        assert_eq!(title("child"), "Fix the parser");
        db.set_title_override("child", "Parser work").unwrap();
        assert_eq!(title("child"), "Parser work");

        db.create_session_in_workspace("named", &workspace, &root.to_string_lossy())
            .unwrap();
        db.mark_cli_activity("named").unwrap();
        name_child(
            &db,
            "named",
            Some("Editor research"),
            "Research only. Change nothing.",
        );
        assert_eq!(title("named"), "Editor research");
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn spawn_list_and_stop_enforce_their_rules_over_http() {
        let root = std::env::temp_dir().join(format!("perch-sub-http-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        // Leads may start without asking, so `perch spawn` is admitted by the limits, not made a card.
        super::super::booted_state(address)
            .settings
            .update(crate::settings::SettingsPatch {
                leads_start_without_asking: Some(true),
                ..Default::default()
            })
            .unwrap();
        let (_, workspace) = db
            .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
            .unwrap();
        db.create_session_in_workspace("lead", &workspace, &nest.to_string_lossy())
            .unwrap();
        db.set_cli_provider("lead", "claude").unwrap();
        let lead = db
            .issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
            .unwrap();
        let call = |route: &'static str, token: String, body: Value| async move {
            request(
                address,
                "POST",
                &format!("/agent/{route}"),
                &[("Authorization", &format!("Bearer {token}"))],
                &body.to_string(),
            )
            .await
        };
        let spawn_body = |key: &str, session: &str| {
            json!({"session": session, "agent": "codex", "model": "gpt-5.6-luna",
                   "task": "fix the parser", "key": key})
        };

        // Bad requests are refused before anything is recorded.
        for (change, expect) in [
            (json!({"agent": "gemini"}), "choose the agent"),
            (json!({"task": "  "}), "needs a task"),
            (json!({"task": "x".repeat(3001)}), "limited to 3000"),
            (json!({"model": "--help"}), "not a model"),
            (
                json!({"effort": "max"}),
                "codex takes --effort minimal|low|medium|high|xhigh",
            ),
            (json!({"effort": "--help"}), "codex takes --effort"),
            (json!({"key": "a b"}), "spawn key"),
        ] {
            let mut body = spawn_body("k0", "lead");
            body.as_object_mut()
                .unwrap()
                .extend(change.as_object().unwrap().clone());
            let (status, answer) = call("spawn", lead.token.clone(), body).await;
            assert_eq!(status, 400, "{answer}");
            assert!(
                answer["error"].as_str().unwrap().contains(expect),
                "{answer}"
            );
        }
        assert!(db.sub_sessions_of("lead").unwrap().is_empty());

        // A child the lead started earlier, recorded as the core would have.
        let nest_path = nest.to_string_lossy().into_owned();
        let spec = |child: &'static str, key: &'static str| crate::db::SubSessionSpec {
            child_session_id: child,
            parent_session_id: "lead",
            parent_incarnation: &lead.incarnation,
            workspace: &workspace,
            cwd: &nest_path,
            provider_id: "codex",
            model: Some("gpt-5.6-luna"),
            spawn_key: key,
            task: "fix the parser",
        };
        let Reserved::New(child) = db.reserve_sub_session(&spec("child", "k1")).unwrap() else {
            panic!("the child should have been recorded");
        };
        db.move_sub_session(
            &child.child_session_id,
            &[SubState::Starting],
            SubState::Running,
        )
        .unwrap();
        db.set_cli_provider("child", "codex").unwrap();
        db.set_sub_session_effort("child", "high").unwrap();
        let child_token = db
            .issue(&AgentKey::new(&workspace.id, "child", "codex").unwrap())
            .unwrap();

        // Any turn may spawn (owner decision 2026-11-08), so what refuses it is the run's limits, which
        // are the person's settings; the refusal says so and records nothing. (A spawn that was admitted
        // would launch a real agent, which a test must not do.)
        db.set_limits(crate::sub_sessions::RunLimits {
            live: 1,
            ..Default::default()
        });
        let (status, answer) = call("spawn", lead.token.clone(), spawn_body("k9", "lead")).await;
        assert_eq!(status, 409, "{answer}");
        let error = answer["error"].as_str().unwrap();
        assert!(
            error.contains("already have 1 sub-sessions running"),
            "{error}"
        );
        assert!(error.contains("Settings > Sub-sessions"), "{error}");
        assert_eq!(db.sub_sessions_of("lead").unwrap().len(), 1);
        db.set_limits(Default::default());

        // The same key again returns that child and starts nothing.
        let (status, answer) = call("spawn", lead.token.clone(), spawn_body("k1", "lead")).await;
        assert_eq!(status, 200, "{answer}");
        assert_eq!(answer["session"], "child");
        assert_eq!(answer["duplicate"], true);
        assert_eq!(db.sub_sessions_of("lead").unwrap().len(), 1);

        // A child may not spawn, whatever its turn: the depth refusal tells it to do the work.
        let (status, answer) = call(
            "spawn",
            child_token.token.clone(),
            spawn_body("k2", "child"),
        )
        .await;
        assert_eq!(status, 403, "{answer}");
        assert!(answer["error"]
            .as_str()
            .unwrap()
            .contains("Complete this task yourself"));

        // `list` is the run, from the lead's side or the child's. The child's process is not in
        // perchd (a fresh isolated daemon), which confirms it gone: the record says exited.
        for (token, session) in [(&lead.token, "lead"), (&child_token.token, "child")] {
            let (status, answer) = call("list", token.clone(), json!({"session": session})).await;
            assert_eq!(status, 200, "{answer}");
            assert_eq!(answer["lead"], "lead");
            let members = answer["members"].as_array().unwrap();
            assert_eq!(members.len(), 2, "{answer}");
            assert_eq!(
                (members[0]["role"].as_str(), members[0]["session"].as_str()),
                (Some("lead"), Some("lead"))
            );
            assert_eq!(members[1]["session"], "child");
            assert_eq!(members[1]["dispatch"], "exited", "{answer}");
            assert_eq!(members[1]["you"], session == "child");
            assert_eq!(
                members[1]["state"], "unknown",
                "Perch has no lifecycle record of it"
            );
            assert_eq!(members[1]["needsYou"], false);
            // What it was asked to start as is on record; what it runs as is unknown until its
            // provider reports, never guessed. A lead was not started by a request.
            assert_eq!(
                members[1]["requested"],
                json!({"agent": "codex", "model": "gpt-5.6-luna", "effort": "high"})
            );
            assert_eq!(members[1]["effective"], Value::Null);
            assert_eq!(members[0]["requested"], Value::Null);
            assert_eq!(
                members[1]["report"],
                Value::Null,
                "nothing reported, nothing said"
            );
        }

        // A report is kept per session, outlives its run and is labelled as the agent's claim.
        let (status, _) = call(
            "report",
            child_token.token.clone(),
            json!({"session": "child", "text": "parser fixed"}),
        )
        .await;
        assert_eq!(status, 200);
        let (_, answer) = call("list", lead.token.clone(), json!({"session": "lead"})).await;
        assert_eq!(answer["members"][1]["report"]["text"], "parser fixed");
        assert_eq!(answer["members"][1]["report"]["source"], "report");

        // `stop` reaches only the caller's own children, and a settled child is just reported.
        let (status, answer) = call(
            "stop",
            child_token.token.clone(),
            json!({"session": "child", "target": "lead"}),
        )
        .await;
        assert_eq!(status, 404, "{answer}");
        let (status, _) = call("stop", lead.token.clone(), json!({"session": "lead"})).await;
        assert_eq!(status, 400);
        let (status, answer) = call(
            "stop",
            lead.token.clone(),
            json!({"session": "lead", "target": "child"}),
        )
        .await;
        assert_eq!(status, 200, "{answer}");
        assert_eq!(answer["dispatch"], "exited");
        // Another lead's child is not this lead's.
        db.create_session_in_workspace("other", &workspace, &nest.to_string_lossy())
            .unwrap();
        let other = db
            .issue(&AgentKey::new(&workspace.id, "other", "claude").unwrap())
            .unwrap();
        let (status, _) = call(
            "stop",
            other.token.clone(),
            json!({"session": "other", "target": "child"}),
        )
        .await;
        assert_eq!(status, 404);
        let _ = std::fs::remove_dir_all(root);
    }

    /// A lead and one recorded child, as the core would have left them after a spawn.
    pub(in crate::server) fn lead_with_child(
        db: &HistoryDb,
        nest: &std::path::Path,
        child_state: SubState,
    ) -> (crate::db::WorkspaceRow, SubSessionRow) {
        lead_with_child_of(db, nest, child_state, "codex")
    }

    /// The same, with the child on another agent.
    pub(in crate::server) fn lead_with_child_of(
        db: &HistoryDb,
        nest: &std::path::Path,
        child_state: SubState,
        child_provider: &str,
    ) -> (crate::db::WorkspaceRow, SubSessionRow) {
        let (_, workspace) = db
            .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
            .unwrap();
        let cwd = nest.to_string_lossy().into_owned();
        db.create_session_in_workspace("lead", &workspace, &cwd)
            .unwrap();
        db.set_cli_provider("lead", "claude").unwrap();
        let lead = db
            .issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
            .unwrap();
        let Reserved::New(child) = db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: "child",
                parent_session_id: "lead",
                parent_incarnation: &lead.incarnation,
                workspace: &workspace,
                cwd: &cwd,
                provider_id: child_provider,
                model: None,
                spawn_key: "k",
                task: "fix the parser",
            })
            .unwrap()
        else {
            panic!("the child should have been recorded");
        };
        db.set_cli_provider("child", child_provider).unwrap();
        if child_state != SubState::Starting {
            db.move_sub_session("child", &[SubState::Starting], child_state)
                .unwrap();
        }
        (workspace, child)
    }

    /// A fresh conversation of the lead's tab (here: a new launch) owns a fresh run. The children
    /// of the earlier one keep running and are the person's to see, but the new lead cannot list,
    /// read, stop or steer them, cannot message them, and hears nothing they report later.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_new_conversation_of_a_lead_cannot_reach_the_children_of_an_earlier_one() {
        let root = std::env::temp_dir().join(format!("perch-sub-runs-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let old_child = db
            .issue(&AgentKey::new(&workspace.id, "child", "codex").unwrap())
            .unwrap();
        let before =
            db.issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap());
        assert!(before.is_ok());
        // The tab's agent exits and a new one is launched: the plain `issue` of a launch.
        let lead = db
            .issue(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
            .unwrap();
        let call = |route: &'static str, token: String, body: Value| async move {
            request(
                address,
                "POST",
                &format!("/agent/{route}"),
                &[("Authorization", &format!("Bearer {token}"))],
                &body.to_string(),
            )
            .await
        };
        let (status, answer) = call("list", lead.token.clone(), json!({"session": "lead"})).await;
        assert_eq!(status, 200, "{answer}");
        assert_eq!(answer["members"].as_array().unwrap().len(), 1, "{answer}");
        for route in ["stop", "read", "steer", "interrupt"] {
            let (status, answer) = call(
                route,
                lead.token.clone(),
                json!({"session": "lead", "target": "child", "text": "x", "key": "k1"}),
            )
            .await;
            assert_eq!(status, 404, "{route}: {answer}");
        }
        let (status, answer) = call(
            "send",
            lead.token.clone(),
            json!({"session": "lead", "target": "child", "text": "hello", "key": "k2"}),
        )
        .await;
        assert_eq!(status, 403, "{answer}");
        // The old child reports late: nothing is queued for the new lead, in any state.
        let (status, _) = call(
            "report",
            old_child.token.clone(),
            json!({"session": "child", "text": "too late"}),
        )
        .await;
        assert_eq!(status, 200);
        assert!(db.mail_to("lead", 10).unwrap().is_empty());
        // The person still sees the child, marked as an earlier conversation's.
        let rows = crate::server::crew::rows_for(&crate::server::booted_state(address), "lead");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].session_id, "child");
        assert_eq!(rows[0].previous_run, Some(true));
        let _ = std::fs::remove_dir_all(root);
    }

    /// Deleting a lead (also what archiving its Workspace does) ends its live children first, each
    /// confirmed gone by perchd, and leaves them as ordinary sessions; a child that cannot be shown
    /// stopped keeps the lead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn deleting_a_lead_stops_its_live_children_first_and_keeps_it_when_one_is_unconfirmed() {
        let root = std::env::temp_dir().join(format!("perch-sub-delete-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let terminal = crate::agent_runtime::terminal_key(
            &AgentKey::new(&workspace.id, "child", "codex").unwrap(),
        );
        let daemon = crate::daemon::client().unwrap();
        daemon
            .create(
                &terminal,
                vec!["/bin/sh".into(), "-c".into(), "sleep 60".into()],
                None,
                vec![],
                80,
                24,
            )
            .unwrap();
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Alive
        );

        // A child still starting cannot be shown stopped: the lead stays, with its record.
        db.move_sub_session("child", &[SubState::Running], SubState::Starting)
            .unwrap();
        let refused = super::super::session::delete_session(&app, "lead", true).unwrap_err();
        assert!(
            refused.to_string().contains("session retained"),
            "{refused}"
        );
        assert!(db.get_session("lead").unwrap().is_some());
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Alive,
            "nothing was stopped on a refusal that cannot name the child"
        );

        // A running child is stopped, and only then is the lead forgotten.
        db.move_sub_session("child", &[SubState::Starting], SubState::Running)
            .unwrap();
        super::super::session::delete_session(&app, "lead", true).unwrap();
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Exited
        );
        // The record goes with the lead (the stop itself was recorded and confirmed before that).
        assert!(db.sub_session("child").unwrap().is_none());
        assert_eq!(db.parent_of("child").unwrap(), None);
        assert!(db.get_session("lead").unwrap().is_none());
        assert!(
            db.get_session("child").unwrap().is_none(),
            "the child it stopped closed, and goes with its lead"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    /// A confirmed stop ends the child like a person's Close: every window hears it is gone, no
    /// list shows it, nothing restores it, and its lead still lists it as exited with its record.
    #[tokio::test]
    async fn a_confirmed_stop_closes_the_child_in_every_window_and_keeps_its_record() {
        let root = std::env::temp_dir().join(format!("perch-sub-close-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let row = db.sub_session("child").unwrap().unwrap();
        db.mark_cli_activity("lead").unwrap();
        db.mark_cli_activity("child").unwrap();
        let key = AgentKey::new(&workspace.id, "child", "codex").unwrap();
        let terminal = crate::agent_runtime::terminal_key(&key);
        crate::daemon::client()
            .unwrap()
            .create(
                &terminal,
                vec!["/bin/sh".into(), "-c".into(), "sleep 60".into()],
                None,
                vec![],
                80,
                24,
            )
            .unwrap();
        let mut events = app.hub.hub_events_tx.subscribe();

        let state = tokio::task::spawn_blocking({
            let app = app.clone();
            move || stop_child(&app, &row)
        })
        .await
        .unwrap()
        .unwrap();
        assert_eq!(state, SubState::Stopped);
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Exited
        );
        let closed = loop {
            match events.try_recv().unwrap().as_ref() {
                ServerMessage::SessionDeleted { session_id } => break session_id.clone(),
                _ => continue,
            }
        };
        assert_eq!(closed, "child");
        let listed: Vec<String> = db
            .list_sessions()
            .unwrap()
            .into_iter()
            .map(|r| r.id)
            .collect();
        assert_eq!(listed, vec!["lead".to_string()]);
        assert!(db.get_session_row("child").unwrap().is_none());
        assert!(app.agent_runtime.snapshot(&key).is_err());
        assert!(app
            .agent_persistence
            .load_snapshots(now_millis())
            .unwrap()
            .iter()
            .all(|saved| saved.snapshot.key.session_id != "child"));
        // What the lead keeps: the record, the title, and an exit, never "reconnecting".
        assert_eq!(
            db.sub_session("child").unwrap().unwrap().state,
            SubState::Stopped
        );
        let lead = AgentIdentity {
            workspace_id: workspace.id.clone(),
            session_id: "lead".into(),
            provider_id: "claude".into(),
            incarnation: String::new(),
        };
        let stopped = db.sub_session("child").unwrap().unwrap();
        let member = member_json(
            &app,
            &lead,
            "child",
            "codex",
            Some((&stopped, stopped.state)),
        );
        assert_eq!(member["state"], "exited", "{member}");
        assert_eq!(member["dispatch"], "stopped", "{member}");
        assert_eq!(member["title"], db.session_title("child").unwrap().unwrap());
        let _ = std::fs::remove_dir_all(root);
    }

    /// A child stopped before this start, still remembered by a saved runtime record (it shows as
    /// reconnecting), closes on start; the lead's own record is left alone.
    #[tokio::test]
    async fn a_child_stopped_before_a_restart_is_closed_on_start_and_nothing_else_is() {
        let root = std::env::temp_dir().join(format!("perch-sub-stale-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let workspace = {
            let db = Arc::new(HistoryDb::open(root.join("history.sqlite")).unwrap());
            let (workspace, _) = lead_with_child(&db, &nest, SubState::Stopped);
            db.mark_cli_activity("lead").unwrap();
            db.mark_cli_activity("child").unwrap();
            let persistence = crate::agent_persistence::AgentPersistence::new(db.clone());
            persistence.ensure_schema().unwrap();
            let registry = crate::agent_fleet::AgentLifecycleRegistry::new();
            for (session, provider) in [("lead", "claude"), ("child", "codex")] {
                let key = AgentKey::new(&workspace.id, session, provider).unwrap();
                registry
                    .register(AgentRegistration {
                        key: key.clone(),
                        provider_id: provider.into(),
                        provider_session_id: None,
                        resumable: false,
                        now_ms: 1,
                    })
                    .unwrap();
                persistence
                    .save_snapshot(&crate::agent_persistence::PersistedAgentSnapshot::new(
                        registry.get(&key).unwrap(),
                        crate::agent_fleet::AgentMode::Cli,
                    ))
                    .unwrap();
            }
            workspace
        };
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let sessions_with_records = || {
            app.agent_runtime
                .lifecycle()
                .list()
                .into_iter()
                .map(|record| record.key.session_id)
                .collect::<Vec<_>>()
        };
        assert_eq!(sessions_with_records(), vec!["lead".to_string()]);
        assert!(app
            .agent_persistence
            .load_snapshots(now_millis())
            .unwrap()
            .iter()
            .all(|saved| saved.snapshot.key.session_id != "child"));
        let listed: Vec<String> = db
            .list_sessions()
            .unwrap()
            .into_iter()
            .map(|r| r.id)
            .collect();
        assert_eq!(listed, vec!["lead".to_string()]);
        assert!(
            db.get_session("child").unwrap().is_some(),
            "its records stay"
        );
        assert_eq!(
            db.sub_session("child").unwrap().unwrap().state,
            SubState::Stopped
        );
        let _ = workspace;
        let _ = std::fs::remove_dir_all(root);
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

    /// `perch spawn --worktree`: the child gets a new checkout of the lead's repository, named and
    /// branched from its `--name`, registered under the lead's Workspace in the same Project and hidden
    /// there; the child's session stays in the lead's Workspace (it nests under the lead and joins its
    /// tabs) and starts in the checkout, which its record names. A repository that cannot make one
    /// discards the child.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn spawn_worktree_runs_the_child_in_a_checkout_but_keeps_it_with_its_lead() {
        let root = std::env::temp_dir().join(format!("perch-sub-worktree-{}", Uuid::new_v4()));
        let repo = root.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        git(&repo, &["init", "-q", "-b", "main"]);
        std::fs::write(repo.join("a.txt"), "a").unwrap();
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-q", "-m", "first"]);
        let repo = std::fs::canonicalize(&repo).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (lead_nest, child) = lead_with_child(&db, &repo, SubState::Starting);

        assert_eq!(
            checkout_name(
                Some("Review shared tabs"),
                "Read and execute /plans/task.md"
            ),
            "Review shared tabs"
        );
        assert_eq!(
            checkout_name(Some("🚀"), "fix the parser\nmore"),
            "fix the parser"
        );
        assert_eq!(
            checkout_name(None, "fix the parser\nmore"),
            "fix the parser"
        );

        let checkout_path = root.join("checkouts").join("review");
        let cwd = place_in_worktree(
            &app,
            &child,
            &lead_nest,
            &checkout_name(Some("Review shared tabs"), "Read and execute the plan"),
            Some(checkout_path.to_string_lossy().into_owned()),
        )
        .await
        .unwrap();

        // The Project's setup command runs for an agent's checkout only when the Project allows it; the
        // child starts either way, and its task names a setup only when one started.
        assert!(
            admit_agent_setup(&app, &child.child_session_id, &cwd)
                .await
                .is_none(),
            "no setup command: nothing to start or report"
        );
        db.set_project_setup(
            &lead_nest.project_id,
            Some(&crate::db::WorktreeSetup {
                command: "touch setup-ran".into(),
                for_agents: false,
            }),
        )
        .unwrap();
        assert!(
            admit_agent_setup(&app, &child.child_session_id, &cwd)
                .await
                .is_none(),
            "the Project runs setup only for a person's checkouts: nothing to report"
        );
        assert!(!std::path::Path::new(&cwd).join("setup-ran").exists());

        // The checkout exists, is a linked worktree of the lead's repository, and is where the child starts.
        let checkout_path = std::fs::canonicalize(&checkout_path).unwrap();
        assert_eq!(std::fs::canonicalize(&cwd).unwrap(), checkout_path);
        assert!(checkout_path.join("a.txt").exists());
        assert!(checkout_path.join(".git").is_file(), "a linked worktree");
        let listing = crate::worktree::list(&repo.to_string_lossy())
            .await
            .unwrap();
        let entry = listing
            .worktrees
            .iter()
            .find(|entry| {
                std::fs::canonicalize(&entry.path).ok().as_deref() == Some(&checkout_path)
            })
            .expect("the checkout is a worktree of the lead's repository");
        assert_eq!(
            entry.branch.as_deref(),
            Some("review-shared-tabs"),
            "named from --name"
        );
        // The session stays in the lead's Workspace and starts in the checkout.
        let session = db.get_session("child").unwrap().unwrap();
        assert_eq!(session.cwd, cwd);
        assert_eq!(session.workspace_id.as_deref(), Some(lead_nest.id.as_str()));
        // The record names the checkout: registered under the lead's Workspace, in its Project, hidden.
        let checkout = db
            .resolve_workspace(&db.sub_session("child").unwrap().unwrap().workspace_id)
            .unwrap();
        assert_ne!(checkout.id, lead_nest.id);
        assert_eq!(checkout.project_id, lead_nest.project_id);
        assert_eq!(
            checkout.parent_workspace_id.as_deref(),
            Some(lead_nest.id.as_str())
        );
        assert_eq!(
            std::fs::canonicalize(&checkout.path).unwrap(),
            checkout_path
        );
        assert!(
            checkout.hidden,
            "no separate sidebar row while it hosts only the sub-session"
        );
        // The lead stays where it was.
        assert_eq!(
            db.get_session("lead")
                .unwrap()
                .unwrap()
                .workspace_id
                .as_deref(),
            Some(lead_nest.id.as_str())
        );

        // A folder that is not a repository cannot make a checkout: the failure is the caller's to
        // read, and the child that was recorded is discarded.
        let plain = root.join("plain");
        std::fs::create_dir_all(&plain).unwrap();
        let (_, plain_nest) = db
            .create_project("local", &plain.to_string_lossy(), Some("plain"), None)
            .unwrap();
        let Reserved::New(second) = db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: "child-two",
                parent_session_id: "lead",
                parent_incarnation: &child.parent_incarnation,
                workspace: &plain_nest,
                cwd: &plain.to_string_lossy(),
                provider_id: "codex",
                model: None,
                spawn_key: "k2",
                task: "again",
            })
            .unwrap()
        else {
            panic!("the second child should have been recorded");
        };
        let (status, _) = place_in_worktree(&app, &second, &plain_nest, "again", None)
            .await
            .unwrap_err();
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert!(db.get_session("child-two").unwrap().is_none());
        assert!(db.sub_session("child-two").unwrap().is_none());
        let _ = std::fs::remove_dir_all(root);
    }

    /// A lead whose agent exits on its own while a process it started still runs in its group keeps its children
    /// until that process ends too; a later state of the lead makes that exit decide nothing.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_that_exits_on_its_own_keeps_its_children_until_its_group_is_gone() {
        let root = std::env::temp_dir().join(format!("perch-sub-exit-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let key = AgentKey::new(&workspace.id, "lead", "claude").unwrap();
        let lifecycle = app.agent_runtime.lifecycle();
        lifecycle
            .register(AgentRegistration {
                key: key.clone(),
                provider_id: "claude".into(),
                provider_session_id: None,
                resumable: false,
                now_ms: 1,
            })
            .unwrap();
        lifecycle
            .signal(&key, crate::agent_fleet::ProviderSignal::Started, 2)
            .unwrap();
        let terminal = crate::agent_runtime::terminal_key(&key);
        // The helper ignores the hangup from before it is forked (so it cannot die of the leader's exit first)
        // and ends only once the test writes `release`.
        let release = root.join("release");
        crate::daemon::client()
            .unwrap()
            .create(
                &terminal,
                vec![
                    "/bin/sh".into(),
                    "-c".into(),
                    format!(
                        "trap '' HUP; (while [ ! -e '{}' ]; do sleep 0.05; done) & exit 0",
                        release.display()
                    ),
                ],
                None,
                vec![],
                80,
                24,
            )
            .unwrap();
        let exit = lifecycle
            .signal(
                &key,
                crate::agent_fleet::ProviderSignal::ProcessExited { code: Some(0) },
                3,
            )
            .unwrap();
        let wait_for = |what: &str, done: &dyn Fn() -> bool| {
            for _ in 0..400 {
                if done() {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            panic!("{what} did not happen");
        };
        wait_for("the leader exits", &|| {
            crate::daemon::client()
                .unwrap()
                .session(&terminal)
                .ok()
                .flatten()
                .is_some_and(|info| !info.alive)
                || crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Alive
        });
        assert_eq!(
            promote_after_exit(&app, &key, exit.sequence),
            AfterExit::Wait
        );
        assert_eq!(
            promote_after_exit(&app, &key, exit.sequence - 1),
            AfterExit::Superseded,
            "an older exit decides nothing"
        );
        assert!(
            db.sub_session("child").unwrap().is_some(),
            "still its child"
        );
        // The helper ends: the children are freed (here, or by the core's own look at that exit).
        std::fs::write(&release, "").unwrap();
        wait_for("the children are freed", &|| {
            let _ = promote_after_exit(&app, &key, exit.sequence);
            db.sub_session("child").unwrap().is_none()
        });
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// A lead's natural-exit worker and a launch replacing its record hold the same lock, whichever comes first: a launch
    /// that came first leaves that exit nothing to decide (its Start promoted the children before: `bots::start_with`),
    /// and a worker that came first promotes them before the launch (told apart by its provider session, not by a
    /// sequence that each registration counts from zero).
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_exit_promotes_its_children_before_a_new_launch_in_either_order() {
        let root = std::env::temp_dir().join(format!("perch-sub-exit-order-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let key = AgentKey::new(&workspace.id, "lead", "claude").unwrap();
        let lifecycle = app.agent_runtime.lifecycle();
        let run = |launch: &str| {
            let _ = lifecycle.remove(&key);
            lifecycle
                .register(AgentRegistration {
                    key: key.clone(),
                    provider_id: "claude".into(),
                    provider_session_id: Some(launch.into()),
                    resumable: false,
                    now_ms: 1,
                })
                .unwrap();
            lifecycle
                .signal(&key, crate::agent_fleet::ProviderSignal::Started, 2)
                .unwrap();
        };
        let exit = || {
            lifecycle
                .signal(
                    &key,
                    crate::agent_fleet::ProviderSignal::ProcessExited { code: Some(0) },
                    3,
                )
                .unwrap()
                .sequence
        };
        let launch_of = || lifecycle.get(&key).unwrap().provider_session_id;
        let terminal = crate::agent_runtime::terminal_key(&key);
        let release = root.join("release");
        run("first");
        crate::daemon::client()
            .unwrap()
            .create(
                &terminal,
                vec![
                    "/bin/sh".into(),
                    "-c".into(),
                    format!(
                        "trap '' HUP; (while [ ! -e '{}' ]; do sleep 0.05; done) & exit 0",
                        release.display()
                    ),
                ],
                None,
                vec![],
                80,
                24,
            )
            .unwrap();
        let first = exit();
        let wait_for = |what: &str, done: &dyn Fn() -> bool| {
            for _ in 0..400 {
                if done() {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            panic!("{what} did not happen");
        };
        wait_for("the helper is seen", &|| {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Alive
        });
        assert_eq!(
            promote_after_exit(&app, &key, first),
            AfterExit::Wait,
            "the worker waits"
        );
        std::fs::write(&release, "").unwrap();
        wait_for("the group is gone", &|| {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Exited
        });

        // A Start wins the lock before the worker looks again.
        crate::server::bots::replacing_launch(&app, || run("second"));
        assert_eq!(launch_of().as_deref(), Some("second"));
        assert_eq!(promote_after_exit(&app, &key, first), AfterExit::Superseded);

        // The worker comes first: it promotes, and the Start after it finds nothing to take.
        let lead = db.issue_in_current_run(&key).unwrap();
        let cwd = nest.to_string_lossy().into_owned();
        let Reserved::New(_) = db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: "child-two",
                parent_session_id: "lead",
                parent_incarnation: &lead.incarnation,
                workspace: &workspace,
                cwd: &cwd,
                provider_id: "codex",
                model: None,
                spawn_key: "k2",
                task: "fix the lexer",
            })
            .unwrap()
        else {
            panic!("the second child should have been recorded");
        };
        db.move_sub_session("child-two", &[SubState::Starting], SubState::Running)
            .unwrap();
        let second = exit();
        assert_eq!(
            second, first,
            "each registration counts its own transitions"
        );
        assert_eq!(promote_after_exit(&app, &key, second), AfterExit::Promoted);
        assert!(db.sub_session("child-two").unwrap().is_none());
        crate::server::bots::replacing_launch(&app, || run("third"));
        assert_eq!(launch_of().as_deref(), Some("third"));
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// A lead closed with "Keep them as sessions" (or one that exits on its own) frees its running
    /// children: no record routes them to the lead, they nest under nothing, they keep running, and
    /// they take the lead's place in the chat order, whatever a person did to them.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_closed_keeping_its_children_promotes_them_to_its_place() {
        let root = std::env::temp_dir().join(format!("perch-sub-promote-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let cwd = nest.to_string_lossy().into_owned();
        db.create_session_in_workspace("terminal", &workspace, &cwd)
            .unwrap();
        // A person dragged the child to the end.
        let ids = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        db.set_workspace_order(
            crate::db::ORDER_SESSIONS,
            ids(&["lead", "terminal", "child"]),
        )
        .unwrap();

        super::super::session::delete_session(&app, "lead", false).unwrap();

        assert!(!db.session_exists("lead").unwrap());
        assert!(db.session_exists("child").unwrap());
        assert_eq!(db.parent_of("child").unwrap(), None);
        assert!(db.sub_session("child").unwrap().is_none());
        assert!(db.sub_sessions_of("lead").unwrap().is_empty());
        // Where the lead was: before the terminal (clients skip the deleted lead's own id).
        assert_eq!(
            db.workspace_order(crate::db::ORDER_SESSIONS),
            ids(&["lead", "child", "terminal"])
        );
        // Nothing left to promote, and a stopped child would have stayed the lead's record.
        assert!(promote_children_of(&app, "lead").is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    /// A person's Stop of a lead: whatever was chosen, a failed stop of the lead leaves its
    /// children running as its children; children chosen to close are stopped only once the
    /// lead's stop is confirmed, and its exit meanwhile does not promote them.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_stopped_lead_stops_the_children_chosen_to_close_only_after_itself() {
        let root = std::env::temp_dir().join(format!("perch-sub-stop-lead-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let lead = AgentKey::new(&workspace.id, "lead", "claude").unwrap();
        let terminal = crate::agent_runtime::terminal_key(
            &AgentKey::new(&workspace.id, "child", "codex").unwrap(),
        );
        crate::daemon::client()
            .unwrap()
            .create(
                &terminal,
                vec!["/bin/sh".into(), "-c".into(), "sleep 60".into()],
                None,
                vec![],
                80,
                24,
            )
            .unwrap();
        let alive =
            || crate::daemon::session_state(&terminal) == crate::daemon::RuntimeState::Alive;

        for stop_sub_sessions in [false, true] {
            stop_lead(&app, &lead, stop_sub_sessions, || {
                Err("the lead would not stop")
            });
            assert!(
                alive(),
                "a failed stop of the lead stops none of its children"
            );
            assert_eq!(db.parent_of("child").unwrap().as_deref(), Some("lead"));
            assert!(db.sub_session("child").unwrap().is_some());
        }

        stop_lead(&app, &lead, true, || {
            assert!(alive(), "the lead stops first");
            // Its exit, seen while it stops, leaves the children to be stopped.
            assert!(promote_children_of(&app, "lead").is_empty());
            Ok::<(), ()>(())
        });
        assert!(!alive(), "then the child chosen to close");
        assert_eq!(
            db.sub_session("child").unwrap().map(|row| row.state),
            Some(SubState::Stopped)
        );
        assert!(
            promote_children_of(&app, "lead").is_empty(),
            "nothing left to promote"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    /// A lead stopped keeping its children makes them ordinary sessions in its place.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_stopped_keeping_its_children_promotes_them() {
        let root = std::env::temp_dir().join(format!("perch-sub-stop-keep-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let lead = AgentKey::new(&workspace.id, "lead", "claude").unwrap();
        stop_lead(&app, &lead, false, || Ok::<(), ()>(()));
        assert!(db.session_exists("child").unwrap());
        assert_eq!(db.parent_of("child").unwrap(), None);
        assert!(db.sub_session("child").unwrap().is_none());
        let _ = std::fs::remove_dir_all(root);
    }

    /// A new sub-session is placed right after its lead and the lead's earlier children, in the
    /// chat order and in the lead Workspace's shared strip, where the sidebar nests it.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_new_sub_session_is_placed_after_its_lead_in_the_strip_and_the_chat_order() {
        let root = std::env::temp_dir().join(format!("perch-sub-place-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        let (workspace, _) = lead_with_child(&db, &nest, SubState::Running);
        let cwd = nest.to_string_lossy().into_owned();
        db.create_session_in_workspace("terminal", &workspace, &cwd)
            .unwrap();
        let ids = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        db.set_workspace_order(crate::db::ORDER_SESSIONS, ids(&["lead", "terminal"]))
            .unwrap();

        place_beside_lead(&app, "lead", "child");
        let lead = db
            .issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
            .unwrap();
        let Reserved::New(_) = db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: "child-two",
                parent_session_id: "lead",
                parent_incarnation: &lead.incarnation,
                workspace: &workspace,
                cwd: &cwd,
                provider_id: "codex",
                model: None,
                spawn_key: "k2",
                task: "again",
            })
            .unwrap()
        else {
            panic!("the second child should have been recorded");
        };
        place_beside_lead(&app, "lead", "child-two");

        let placed = ids(&["lead", "child", "child-two", "terminal"]);
        assert_eq!(db.workspace_order(crate::db::ORDER_SESSIONS), placed);
        let _ = std::fs::remove_dir_all(root);
    }

    /// `perch read`: a lead reads its own child's tail from the snapshot its bridge holds, with the
    /// run sentences and the last words but never a tool's output; anyone else is refused.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_reads_its_own_child_s_tail_and_nobody_else_s() {
        use tokio::io::AsyncWriteExt;
        let root = std::env::temp_dir().join(format!("perch-sub-read-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        let (address, db) = boot(&root).await;
        let app = crate::server::booted_state(address);
        // A Pi child: its bridge is a plain socket, which this test can stand in for.
        let (workspace, _) = lead_with_child_of(&db, &nest, SubState::Running, "pi");
        let lead = db
            .issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
            .unwrap();
        let child = db
            .issue(&AgentKey::new(&workspace.id, "child", "pi").unwrap())
            .unwrap();
        let read = |token: String, body: Value| async move {
            request(
                address,
                "POST",
                "/agent/read",
                &[("Authorization", &format!("Bearer {token}"))],
                &body.to_string(),
            )
            .await
        };

        // No bridge yet: Perch cannot read its conversation, and says so rather than guessing.
        let (status, answer) = read(
            lead.token.clone(),
            json!({"session": "lead", "target": "child"}),
        )
        .await;
        assert_eq!(status, 409, "{answer}");
        assert!(answer["error"].as_str().unwrap().contains("not connected"));

        // The child's bridge reports a conversation.
        let key = AgentKey::new(&workspace.id, "child", "pi").unwrap();
        let socket = crate::native_ui::paths(&key).unwrap().socket;
        let listener = tokio::net::UnixListener::bind(&socket).unwrap();
        app.native_ui
            .start(key.clone(), None, Arc::new(|| true), Arc::new(|_| {}))
            .unwrap();
        let (mut peer, _) = listener.accept().await.unwrap();
        let message = |id: &str, role: &str, text: &str| json!({"id": id, "role": role, "text": text, "thinking": "", "tools": []});
        let mut call = message("a1", "assistant", "");
        call["tools"] =
            json!([{"name": "Read", "input": "{\"file_path\":\"/w/a.rs\"}", "id": "c1"}]);
        let mut output = message("r1", "toolResult", "SECRET FILE CONTENTS");
        output["toolCallId"] = json!("c1");
        let snapshot = json!({"type": "snapshot", "version": 1, "revision": 1, "pid": 1,
        "providerSessionId": "/n", "cwd": "/n", "model": null, "running": false,
        "truncated": false, "messages": [
            message("u1", "user", "fix the parser"), call, output,
            message("a2", "assistant", "Fixed it in a.rs"),
        ]})
        .to_string()
            + "\n";
        peer.write_all(snapshot.as_bytes()).await.unwrap();
        for _ in 0..100 {
            if app.native_ui.get(&key).and_then(|b| b.latest()).is_some() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        let (status, answer) = read(
            lead.token.clone(),
            json!({"session": "lead", "target": "child", "turns": 1}),
        )
        .await;
        assert_eq!(status, 200, "{answer}");
        let text = answer["text"].as_str().unwrap();
        assert!(text.contains("Asked: fix the parser"), "{text}");
        assert!(text.contains("Did: Read"), "{text}");
        assert!(text.contains("Fixed it in a.rs"), "{text}");
        assert!(!text.contains("SECRET FILE CONTENTS"), "{text}");
        assert_eq!(
            (answer["turns"].as_u64(), answer["agent"].as_str()),
            (Some(1), Some("pi"))
        );

        // Refusals: a bad count, a session that is not the caller's child, and a sub-session asking.
        for (token, body, status, expect) in [
            (
                &lead.token,
                json!({"target": "child", "turns": 0}),
                400,
                "1 to 5",
            ),
            (
                &lead.token,
                json!({"target": "child", "turns": 6}),
                400,
                "1 to 5",
            ),
            (&lead.token, json!({"target": ""}), 400, "say which"),
            (
                &lead.token,
                json!({"target": "lead"}),
                404,
                "not one of your",
            ),
            (
                &lead.token,
                json!({"target": "nobody"}),
                404,
                "not one of your",
            ),
            (&child.token, json!({"target": "child"}), 403, "cannot read"),
            (&child.token, json!({"target": "lead"}), 403, "cannot read"),
        ] {
            let mut full = json!({"session": if *token == lead.token { "lead" } else { "child" }});
            full.as_object_mut()
                .unwrap()
                .extend(body.as_object().unwrap().clone());
            let (got, answer) = read(token.clone(), full).await;
            assert_eq!(got, status, "{answer}");
            assert!(
                answer["error"].as_str().unwrap().contains(expect),
                "{answer}"
            );
        }
        let _ = std::fs::remove_dir_all(root);
    }
}
