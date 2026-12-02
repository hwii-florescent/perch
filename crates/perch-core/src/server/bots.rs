//! `bots.*` on the core (capability `bots.v1`): list, save, set a secret, start, stop and delete a
//! bot. The record's rules are `crate::bots`, the table `db/bots.rs`, the tokens `crate::secrets`.
//!
//! A bot's lead is an ordinary local session in the bot's home folder ([`ensure_home`]: a Workspace of the
//! Bots Project, never a Project's checkout). Start resumes it: its own session again, its agent woken
//! in its own conversation (`sub_sessions::resume_agent`); only a bot with no session to resume gets a
//! new one, launched as a sub-session is (`sub_sessions::launch_agent`) with the bot's agent, model,
//! effort and launch text (its rules, soul and memory, given in the launch itself: [`start_with`]). Stop is a confirmed stop with the lead's sub-sessions kept or closed, by
//! the lead's close guard. Nothing
//! here starts a bot on its own: a lead that exited, or whose state perchd cannot give, is listed
//! `stopped` or `unknown` and waits for a person's Start. A secret goes in and never comes out:
//! replies say only whether a slot is set, and errors never repeat a value.
use super::sub_sessions::{key_of, launch_agent, resume_agent, LaunchFailure};
use super::*;
use crate::db::BotRow;
use crate::protocol::{BotDraft, BotInfo, BotSecretSlot};

/// Whether `session_id` leads a bot that is stopped. No view can hold the input of an agent that does not
/// run, so what types nothing into it (answering a post, dismissing a task) then needs no input lease. An
/// unknown state is not stopped. Blocking.
pub(super) fn leads_a_stopped(app: &AppState, session_id: &str) -> bool {
    matches!(app.db.bot_for_lead(session_id), Ok(Some(bot)) if state_of(app, &bot) == "stopped")
}

/// `decide`, which answers something of `session_id`'s bot with no input lease, run only while the bot is
/// stopped ([`leads_a_stopped`]) and no Start can begin; `None` otherwise. Blocking: it waits for a Start
/// or Stop under way. `decide` must not take the bot's lock.
pub(super) fn while_stopped<T>(
    app: &AppState,
    session_id: &str,
    decide: impl FnOnce() -> T,
) -> Option<T> {
    let bot = app.db.bot_for_lead(session_id).ok().flatten()?;
    let lock = bot_lock(app, &bot.id);
    let _held = lock.lock().unwrap();
    leads_a_stopped(app, session_id).then(decide)
}

/// Tell every client showing bots that they changed.
pub(super) fn announce(app: &AppState) {
    // A bot's new session, or its deletion, changes what waits for the person.
    attention::broadcast(app);
    // Whether its posts are answered without the input lease goes with its state (`leads_a_stopped`).
    for lead in app
        .db
        .bots()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|bot| bot.lead_session_id)
    {
        super::inbound::announce(app, &lead);
    }
    let _ = app
        .hub
        .hub_events_tx
        .send(Arc::new(ServerMessage::BotsChanged {}));
}

/// The lead's agent: the one its session was started with, else the bot's.
fn lead_agent(row: &crate::db::SessionRow, bot: &BotRow) -> String {
    row.cli_provider_id
        .clone()
        .filter(|id| !id.is_empty())
        .unwrap_or_else(|| bot.bot.agent.clone())
}

/// `running`, `stopped` or `unknown`, from Perch's records and perchd (`bots::lead_state`). A bot's
/// lead runs its agent bare (`agent_runtime::BareResolver`), so its PTY ends with its agent and
/// perchd's word on the PTY is the word on the agent. Blocking: it asks perchd.
pub(super) fn state_of(app: &AppState, bot: &BotRow) -> &'static str {
    let Some(lead) = &bot.lead_session_id else {
        return "stopped";
    };
    let row = match app.db.get_session(lead) {
        // A deleted session's agent was stopped before it was deleted.
        Ok(None) => return "stopped",
        Ok(Some(row)) => row,
        Err(_) => return "unknown",
    };
    let Ok(key) = key_of(app, lead, &lead_agent(&row, bot)) else {
        return "unknown";
    };
    crate::bots::lead_state(
        true,
        crate::daemon::session_state(&crate::agent_runtime::terminal_key(&key)),
        app.agent_runtime.runtime_alive(&key),
    )
}

fn info(app: &AppState, bot: BotRow) -> BotInfo {
    let state = state_of(app, &bot).to_string();
    let secrets = bot
        .bot
        .sources
        .iter()
        .flat_map(|source| {
            crate::bots::slots_of(&source.kind)
                .unwrap_or_default()
                .iter()
                .map(|slot| BotSecretSlot {
                    source: source.kind.clone(),
                    slot: slot.to_string(),
                    set: bot
                        .secrets_set
                        .iter()
                        .any(|(kind, kept)| kind == &source.kind && kept == slot),
                })
        })
        .collect();
    let sub_sessions = live_children(app, &bot);
    let source_problems = super::bot_engine::source_problems(
        app,
        &bot.id,
        bot.bot.sources.iter().map(|source| source.kind.clone()),
    );
    let schedule_runs = app
        .db
        .bot_event_times(&bot.id, crate::bots::sources::schedules::KIND)
        .unwrap_or_default();
    let home = home_of(app, &bot)
        .map(|path| path.display().to_string())
        .unwrap_or_default();
    let memory_id = crate::memory::bot_key(&bot.slug);
    let BotDraft {
        name,
        project_id,
        agent,
        model,
        effort,
        approval,
        posting,
        allowlist,
        sources,
        ..
    } = bot.bot;
    BotInfo {
        id: bot.id,
        name,
        project_id,
        agent,
        model,
        effort,
        home,
        memory_id,
        approval: approval.unwrap_or_else(|| "ask".into()),
        posting: posting.unwrap_or_else(|| "now".into()),
        allowlist,
        sources,
        lead_session_id: bot.lead_session_id,
        state,
        secrets,
        sub_sessions,
        source_problems,
        schedule_runs,
    }
}

/// The lead's live sub-sessions, as a listing counts them for the question Stop and Delete ask.
fn live_children(app: &AppState, bot: &BotRow) -> u32 {
    bot.lead_session_id.as_deref().map_or(0, |lead| {
        app.db
            .sub_sessions_of(lead)
            .map(|rows| rows.iter().filter(|row| row.state.is_live()).count() as u32)
            .unwrap_or(0)
    })
}

/// A Stop or Delete whose keep-or-close choice was made against `expected` live sub-sessions (what
/// the person's listing showed) goes ahead only if that is still the count: a child that appeared or
/// ended meanwhile was not part of the choice.
fn check_children(app: &AppState, bot: &BotRow, expected: Option<u32>) -> Result<(), String> {
    match expected {
        Some(expected) if expected != live_children(app, bot) => Err(format!(
            "The bot's sub-sessions changed while you chose: it has {} now. Choose again.",
            live_children(app, bot)
        )),
        _ => Ok(()),
    }
}

/// Every bot as a client is shown it.
pub(super) fn list(app: &AppState) -> anyhow::Result<Vec<BotInfo>> {
    Ok(app
        .db
        .bots()?
        .into_iter()
        .map(|bot| info(app, bot))
        .collect())
}

/// Run `work` off the socket's task, then answer with every bot, `saved` and `error`.
fn answer(
    state: &Arc<ConnState>,
    request_id: String,
    work: impl FnOnce(&AppState) -> Result<Option<String>, String> + Send + 'static,
) {
    answer_with(state, request_id, move |app| match work(app) {
        Ok(saved) => (saved, None),
        Err(error) => (None, Some(error)),
    });
}

/// [`answer`] for a change that can be kept and still fail after: `saved` and `error` together.
fn answer_with(
    state: &Arc<ConnState>,
    request_id: String,
    work: impl FnOnce(&AppState) -> (Option<String>, Option<String>) + Send + 'static,
) {
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let app = &state.app;
        let (saved, mut error) = work(app);
        let bots = list(app).unwrap_or_else(|failure| {
            error.get_or_insert_with(|| format!("Perch could not read its bots: {failure}"));
            Vec::new()
        });
        let efforts = super::sub_sessions::AGENTS
            .iter()
            .filter_map(|agent| {
                crate::sub_sessions::effort_levels(agent).map(|levels| {
                    (
                        agent.to_string(),
                        levels.iter().map(|l| l.to_string()).collect(),
                    )
                })
            })
            .collect();
        let job_projects = job_projects(app)
            .ok()
            .map(|projects| projects.into_iter().map(|project| project.id).collect());
        let _ = state.out_tx.send(ServerMessage::BotsState {
            request_id,
            bots,
            efforts,
            saved,
            error,
            job_projects,
        });
    });
}

/// The lock of one bot. Every change to a bot's lifecycle (Start, Stop, Delete), its sources or its
/// tokens holds it from its first read to its last write, so two Starts cannot both launch a lead, a
/// Start and a Delete cannot leave a lead nobody tracks, and a token written as its bot or source
/// goes is not left behind in the store.
// ponytail: one small entry per bot id touched since the core started stays in the map; a map
// keyed by live bots would need removal racing a waiter, which this avoids.
pub(super) fn bot_lock(app: &AppState, id: &str) -> Arc<Mutex<()>> {
    app.bot_locks
        .lock()
        .unwrap()
        .entry(id.to_string())
        .or_default()
        .clone()
}

/// Remove every token `source` of `bot_id` can hold, whether its flag says one is kept or not: the
/// store, not the flags, is what must end up empty. A slot's flag goes once the store confirms.
fn clear_source(app: &AppState, bot_id: &str, source: &str) -> Result<(), String> {
    for slot in crate::bots::slots_of(source).unwrap_or_default() {
        clear_slot(app, bot_id, source, slot)?;
    }
    Ok(())
}

fn clear_slot(app: &AppState, bot_id: &str, source: &str, slot: &str) -> Result<(), String> {
    app.secrets
        .clear(&crate::secrets::account(bot_id, source, slot))
        .map_err(|error| format!("Perch could not remove the {source} token: {error}"))?;
    let _ = app.db.set_bot_secret_flag(bot_id, source, slot, false);
    Ok(())
}

fn bot_or_refuse(app: &AppState, id: &str) -> Result<BotRow, String> {
    app.db
        .bot(id)
        .map_err(|error| format!("Perch could not read its bots: {error}"))?
        .ok_or_else(|| "That bot no longer exists.".to_string())
}

pub(super) fn handle_list(state: &Arc<ConnState>, request_id: String) {
    answer(state, request_id, |_| Ok(None));
}

pub(super) fn handle_save(state: &Arc<ConnState>, request_id: String, draft: BotDraft) {
    // A bot kept whose home or tokens then failed still answers with its id, so the form edits it from then on
    // rather than making a second bot at the next Save.
    answer_with(state, request_id, move |app| match save(app, draft) {
        Ok(id) => (Some(id), None),
        Err(Unsaved { kept, error }) => (kept, Some(error)),
    });
}

/// Whether `agent` can run a bot on this core and `model` is one its launch can pass, by the
/// sub-sessions' own rules: an agent a lead may start (`sub_sessions::AGENTS`) that this core has a
/// terminal manifest and a native bridge for, since Perch posts a bot's replies from that agent's
/// own transcript.
fn check_agent(app: &AppState, agent: &str, model: Option<&str>) -> Result<(), String> {
    use crate::agent_fleet::{AgentMode, ProviderCapability};
    let usable = super::sub_sessions::AGENTS.contains(&agent)
        && crate::native_ui::supported(agent)
        && app
            .agent_runtime
            .providers()
            .get(agent)
            .is_some_and(|manifest| {
                manifest
                    .supports_capability(AgentMode::Cli, ProviderCapability::InteractiveTerminal)
            });
    if !usable {
        return Err(format!(
            "A bot runs one of {}: Perch posts its replies from that agent's own transcript.",
            super::sub_sessions::AGENTS.join(", ")
        ));
    }
    if let Some(model) = model {
        crate::sub_sessions::check_model(model)?;
    }
    Ok(())
}

/// Keep a bot. Everything that can refuse the Save without changing anything (the draft, the agent, the
/// Project, each new GitHub login looked up) is done first, then the record is kept, so a refused Save (the
/// database's own refusal included) leaves the bot as it was, every token with it. Only once the record no
/// longer names a source taken off does it lose its tokens and its connector.
/// Why a Save did not fully go through, and the bot's id when its record was kept all the same.
#[derive(Debug)]
pub(super) struct Unsaved {
    pub kept: Option<String>,
    pub error: String,
}

impl From<String> for Unsaved {
    fn from(error: String) -> Self {
        Self { kept: None, error }
    }
}

pub(super) fn save(app: &AppState, draft: BotDraft) -> Result<String, Unsaved> {
    let mut bot = crate::bots::validate(draft)?;
    check_agent(app, &bot.agent, bot.model.as_deref())?;
    // The default Project is optional: a bot works in every Project, and a job names its own.
    let project = (!bot.project_id.is_empty())
        .then(|| app.db.get_project(&bot.project_id).ok().flatten())
        .map(|project| project.filter(|project| project.host_id == "local"));
    match project {
        None => {}
        Some(None) => return Err(String::from("That Project is not on this computer.").into()),
        Some(Some(project)) if !takes_jobs(app, &project) => {
            return Err(String::from(
                "A bot's jobs run in a checkout of a Git Project; that Project is not a Git repository's main checkout with a commit.",
            )
            .into())
        }
        Some(Some(_)) => {}
    }
    let lock = bot.id.as_deref().map(|id| bot_lock(app, id));
    let _held = lock.as_ref().map(|lock| lock.lock().unwrap());
    let existing = match &bot.id {
        Some(id) => Some(bot_or_refuse(app, id)?),
        None => None,
    };
    let mut gone: Vec<String> = Vec::new();
    if let Some(existing) = &existing {
        // Every source it had (and any its flags name) that it no longer has: all its slots.
        let mut kinds: Vec<&str> = existing
            .bot
            .sources
            .iter()
            .map(|source| source.kind.as_str())
            .chain(
                existing
                    .secrets_set
                    .iter()
                    .map(|(source, _)| source.as_str()),
            )
            .filter(|kind| !bot.sources.iter().any(|kept| kept.kind == *kind))
            .collect();
        kinds.sort_unstable();
        kinds.dedup();
        gone = kinds.into_iter().map(str::to_string).collect();
    }
    resolve_github_logins(app, existing.as_ref(), &mut bot)?;
    let id = app.db.save_bot(&bot).map_err(|error| error.to_string())?;
    // A source taken off loses its tokens, then its connector: none is used again, and a connector made while
    // the record still named it goes too. A token that cannot be removed is named in the answer; its flag
    // still names the source, so the next Save tries again.
    let cleared = match &existing {
        Some(existing) => {
            let cleared = clear_gone(app, existing, &gone);
            for source in &gone {
                super::bot_engine::retire(app, &existing.id, Some(source));
            }
            cleared
        }
        None => Ok(()),
    };
    // A sender or source taken off: what of theirs still waits for the lead never reaches it.
    if let Err(error) = app.db.withdraw_revoked(&id) {
        tracing::warn!(%error, "could not withdraw messages a bot no longer takes");
    }
    if let Some(lead) = existing.and_then(|row| row.lead_session_id) {
        notify_session_updated(app, &lead);
    }
    // Its home is there from the first Save, so its soul can be written before it ever starts.
    let homed = match bot_or_refuse(app, &id) {
        Ok(row) => ensure_home(app, &row).map(|_| ()),
        Err(error) => Err(error),
    };
    announce(app);
    cleared
        .and(homed)
        .map(|()| id.clone())
        .map_err(|error| Unsaved {
            kept: Some(id),
            error,
        })
}

/// The folder all bots' homes are in, `<data dir>/bots`: the Bots Project's.
fn bots_root(app: &AppState) -> std::path::PathBuf {
    app.memory_root.join("bots")
}

/// Whether `project` is the Bots Project, which holds only bots' homes: it is no Project a job runs in.
pub(super) fn is_bots_project(app: &AppState, project: &crate::db::ProjectRow) -> bool {
    is_bots_path(app, &project.host_id, &project.path)
}

/// Whether `path` on `host` is the Bots Project's folder.
pub(super) fn is_bots_path(app: &AppState, host: &str, path: &str) -> bool {
    host == "local"
        && crate::db::canonical_path_for_host("local", path)
            == crate::db::canonical_path_for_host("local", &bots_root(app).to_string_lossy())
}

/// The bot's home folder (`crate::bots`): `<data dir>/bots/<slug>`, its memory folder.
pub(super) fn home_of(app: &AppState, bot: &BotRow) -> Result<std::path::PathBuf, String> {
    crate::memory::folder(&app.memory_root, &crate::memory::bot_key(&bot.slug))
        .map_err(|error| error.to_string())
}

/// The bot's `MEMORY.md` as it is now, for its launch text; a note in its place when it cannot be read.
fn home_memory(app: &AppState, bot: &BotRow) -> String {
    crate::memory::read(
        &app.memory_root,
        &crate::memory::bot_key(&bot.slug),
        crate::bots::MEMORY,
    )
    .map(|file| file.text)
    .unwrap_or_else(|error| format!("(Perch could not read MEMORY.md: {error})"))
}

/// Make the bot's home ready and return its Workspace: the folder (0700, a real folder below the data
/// directory, never a link: `memory::make_folder`) and its `memory/` folder, `SOUL.md` and `MEMORY.md`
/// seeded once and never overwritten, `AGENTS.md` (`bots::agents_md`: who the bot is and where its soul and memory
/// are) and `CLAUDE.md` written again whenever they differ (`memory::write_generated`), and
/// the folder registered as a Workspace of the Bots Project (a plain folder: no Git, no checkout of anyone's),
/// refused unless that Workspace is the home itself.
pub(super) fn ensure_home(app: &AppState, bot: &BotRow) -> Result<crate::db::WorkspaceRow, String> {
    use crate::memory::{self, Author, Error};
    let failed = |error: Error| format!("Perch could not make the bot's home folder: {error}");
    let key = memory::bot_key(&bot.slug);
    let root = &app.memory_root;
    // Made, its memory/ folder too, through no link, and held open: what the Workspace names must be it.
    let pinned = memory::make_folder(root, &key, crate::bots::TOPICS).map_err(failed)?;
    let home = memory::folder(root, &key).map_err(failed)?;
    // The person's own files are seeded once and then stay as they are, however they read.
    let seeds = [
        (crate::bots::SOUL, crate::bots::soul_seed(&bot.bot.name)),
        (crate::bots::MEMORY, crate::bots::MEMORY_SEED.to_string()),
    ];
    for (name, text) in seeds {
        if let Err(Error::NotFound(_)) = memory::read(root, &key, name) {
            match memory::write(root, &key, name, &text, None, &Author::perch()) {
                // Written meanwhile by someone else: theirs stays.
                Ok(_) | Err(Error::Conflict(_)) => {}
                Err(error) => return Err(failed(error)),
            }
        }
    }
    let generated = [
        (
            crate::bots::AGENTS_FILE,
            crate::bots::agents_md(&bot.bot.name),
        ),
        (crate::bots::CLAUDE_FILE, crate::bots::CLAUDE_MD.to_string()),
    ];
    for (name, text) in generated {
        memory::write_generated(root, &key, name, &text).map_err(failed)?;
    }
    let bots_root = bots_root(app).to_string_lossy().into_owned();
    let (project, _) = app
        .db
        .create_project("local", &bots_root, Some("Bots"), None)
        .map_err(|error| error.to_string())?;
    let workspace = app
        .db
        .create_worktree_workspace(
            "local",
            &bots_root,
            &home.to_string_lossy(),
            None,
            None,
            None,
        )
        .map_err(|error| error.to_string())?;
    // The lead runs where the Workspace says: that must be the very folder made above, not one a link or a
    // rename put at its path since.
    let same = |path: &str| {
        use std::os::unix::fs::MetadataExt;
        let found = std::fs::metadata(path)
            .ok()
            .map(|meta| (meta.dev(), meta.ino()));
        found.is_some() && found == pinned.identity().ok()
    };
    if !same(&workspace.path) {
        return Err(format!(
            "Perch could not make the bot's home folder: its Workspace is at {}, not {}",
            workspace.path,
            home.display()
        ));
    }
    super::workspace::publish_project_pair(app, project, workspace.clone());
    Ok(workspace)
}

/// The Projects on this computer a bot's job may run in: every local one but the Bots Project and
/// Quickchat, which hold no repository of the person's work.
pub(super) fn job_projects(app: &AppState) -> Result<Vec<crate::db::ProjectRow>, String> {
    Ok(app
        .db
        .list_projects("local", false)
        .map_err(|error| error.to_string())?
        .into_iter()
        .filter(|project| takes_jobs(app, project))
        .collect())
}

/// Whether a bot's job may run in `project`: the main checkout of a Git repository on this computer, with a commit
/// to start from, so the job gets a checkout of its own and never works in the person's own files (DECISIONS
/// 2026-11-22), as Orca refuses a worker worktree in a folder Project (`folder-worktree-placement.ts`). Not a
/// folder inside someone's repository, and not a linked checkout or submodule registered as a Project of its own
/// (its `.git` is a file): a job's checkout is made from, and registered under, the repository's main checkout
/// (`worktree::prepare_create`, `workspace::register_worktree_listing`), which would be another Project. Never the
/// Bots Project or Quick chat. One rule for `perch projects`, a job, a card, Save and the form's list
/// (`bots.state` `jobProjects`).
fn takes_jobs(app: &AppState, project: &crate::db::ProjectRow) -> bool {
    project.host_id == "local"
        && !is_bots_project(app, project)
        && !super::session::is_quickchat_project(project)
        && is_main_checkout_with_a_commit(std::path::Path::new(&project.path))
}

/// `folder` is a repository's main checkout (`.git` a real folder, the top of its work tree) whose `HEAD` names a
/// commit a new branch can start from.
fn is_main_checkout_with_a_commit(folder: &std::path::Path) -> bool {
    let main = std::fs::symlink_metadata(folder.join(".git")).is_ok_and(|meta| meta.is_dir());
    main && crate::source_control::git_command()
        .arg("-C")
        .arg(folder)
        .args(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

/// The Workspace a job of the bot led by `lead` runs in (a checkout of it is made for the job): the
/// Project `named` by its id or its name (`by_id_only`: by its id alone, for a card placed by it), else the bot's
/// default Project, else a refusal that says to name one. Never the bot's home.
pub(super) fn job_workspace(
    app: &AppState,
    lead: &str,
    named: Option<&str>,
    by_id_only: bool,
) -> Result<crate::db::WorkspaceRow, String> {
    const LIST: &str = "`perch projects` lists them";
    let bot = app
        .db
        .bot_for_lead(lead)
        .map_err(|error| error.to_string())?
        .ok_or("Perch cannot tell which bot this session leads, so it starts no job.")?;
    let projects = job_projects(app)?;
    // A Project that is here but takes no job is named as such, not as one that does not exist.
    let takes = |p: &crate::db::ProjectRow, name: &str| {
        p.id == name || (!by_id_only && p.name.eq_ignore_ascii_case(name))
    };
    if let Some(name) = named.filter(|name| !projects.iter().any(|p| takes(p, name))) {
        let local = app
            .db
            .list_projects("local", false)
            .map_err(|error| error.to_string())?;
        if let Some(project) = local.iter().find(|p| {
            !is_bots_project(app, p)
                && (p.id == name || (!by_id_only && p.name.eq_ignore_ascii_case(name)))
        }) {
            return Err(format!(
                "{} is not a Git repository's main checkout with a commit: a bot's job runs in a checkout of a Git Project; {LIST}.",
                project.name
            ));
        }
    }
    // A card made before cards named their Project would take whatever the default is now: never so.
    if by_id_only && named.is_none() {
        return Err(
            "This job was suggested before jobs named their Project, so Perch does not guess where it runs: \
             dismiss it and ask the bot to suggest it again."
                .into(),
        );
    }
    let project = match named {
        Some(name) => match projects.iter().find(|project| project.id == name) {
            Some(project) => project,
            // A card's Project was placed by its id when it was made: that Project or none, never a name.
            None if by_id_only => {
                return Err(format!(
                    "The Project this job was placed in is gone or no longer takes jobs; {LIST}."
                ))
            }
            None => {
                let called: Vec<_> = projects
                    .iter()
                    .filter(|project| project.name.eq_ignore_ascii_case(name))
                    .collect();
                match called[..] {
                    [project] => project,
                    [] => return Err(format!("No Project here is called {name:?}; {LIST}.")),
                    _ => return Err(format!("Several Projects are called {name:?}: name one by its id; {LIST}.")),
                }
            }
        },
        None => match projects.iter().find(|project| project.id == bot.bot.project_id) {
            Some(project) => project,
            // A default that takes no job now (its disk away, its last branch gone) is named as such.
            None => {
                return Err(match app.db.get_project(&bot.bot.project_id).ok().flatten() {
                    Some(project) if !bot.bot.project_id.is_empty() => format!(
                        "The bot's default Project {} is not a Git repository's main checkout with a commit now: name \
                         the job's Project with --project <name|id>; {LIST}.",
                        project.name
                    ),
                    _ => format!("This bot has no default Project: name the job's Project with --project <name|id>; {LIST}."),
                })
            }
        },
    };
    let workspaces = app
        .db
        .list_workspaces("local", Some(&project.id))
        .map_err(|error| error.to_string())?;
    // The Project's main checkout, never another of its rows: the job's checkout is made from, and registered
    // under, it (`sub_sessions::make_worktree`).
    workspaces
        .into_iter()
        .find(|workspace| workspace.path == project.path)
        .ok_or_else(|| {
            format!(
                "The Project {} has no Workspace for its main checkout.",
                project.name
            )
        })
}

pub(super) fn handle_home_import(
    state: &Arc<ConnState>,
    request_id: String,
    bot_id: String,
    file: String,
    text: String,
) {
    answer(state, request_id, move |app| {
        import_home(app, &bot_id, &file, &text).map(|()| None)
    });
}

/// The tokens Perch keeps for the bot, with the source each is for. Only these are known: a soul or memory
/// holding any other credential is not detected.
fn known_tokens(app: &AppState, bot: &BotRow) -> Result<Vec<(String, String)>, String> {
    let mut tokens = Vec::new();
    for (source, slot) in &bot.secrets_set {
        let kept = app
            .secrets
            .get(&crate::secrets::account(&bot.id, source, slot))
            .map_err(|error| {
                format!("Perch could not check the text against the bot's tokens: {error}")
            })?;
        tokens.extend(
            kept.filter(|token| !token.is_empty())
                .map(|token| (source.clone(), token)),
        );
    }
    Ok(tokens)
}

/// Refuse `text` that holds one of the bot's own tokens: a soul or memory is never where a token is kept,
/// and what is in them reaches every session of the bot, and so its provider. Every write of a bot's soul or
/// memory through Perch is checked (Import, Browse, Edit, the bot's `perch memory`).
pub(super) fn check_no_token(app: &AppState, bot: &BotRow, text: &str) -> Result<(), String> {
    match known_tokens(app, bot)?
        .into_iter()
        .find(|(_, token)| text.contains(token.as_str()))
    {
        Some((source, _)) => Err(format!(
            "That text holds the bot's {source} token. A soul or memory never keeps a token: take it out and try again."
        )),
        None => Ok(()),
    }
}

/// `text`, a soul or memory as it is on disk (a file edited outside Perch, or kept before the check), with each
/// of the bot's own tokens taken out, for what goes to its agent: its rules and its launch text.
fn without_tokens(app: &AppState, bot: &BotRow, text: &str) -> Result<String, String> {
    Ok(known_tokens(app, bot)?
        .into_iter()
        .fold(text.to_string(), |text, (source, token)| {
            text.replace(
                token.as_str(),
                &format!("[the bot's {source} token, taken out by Perch]"),
            )
        }))
}

/// Import... (`soul`) and Browse... (`memory`): `text`, the file the person chose in the system's Open panel
/// as their client read it, copied once into the bot's `SOUL.md` or `MEMORY.md`. Perch never reads a path
/// here, and the chosen file is not read again. A new soul is in the bot's rules at once (`ensure_home`). Everything that can refuse
/// the file is checked before it replaces anything, and the answer says what was kept.
pub(super) fn import_home(
    app: &AppState,
    bot_id: &str,
    file: &str,
    text: &str,
) -> Result<(), String> {
    use crate::memory;
    let name = match file {
        "soul" => crate::bots::SOUL,
        "memory" => crate::bots::MEMORY,
        _ => return Err("Perch imports a bot's soul or its memory.".into()),
    };
    let lock = bot_lock(app, bot_id);
    let _held = lock.lock().unwrap();
    let bot = bot_or_refuse(app, bot_id)?;
    memory::check_text(text).map_err(|error| error.to_string())?;
    check_no_token(app, &bot, text)?;
    ensure_home(app, &bot)?;
    let key = memory::bot_key(&bot.slug);
    let base = match memory::read(&app.memory_root, &key, name) {
        Ok(file) => Some(file.entry.revision),
        Err(memory::Error::NotFound(_)) => None,
        Err(error) => return Err(format!("Perch could not read the bot's {name}: {error}")),
    };
    memory::write(
        &app.memory_root,
        &key,
        name,
        text,
        base.as_deref(),
        &memory::Author::person(),
    )
    .map_err(|error| format!("Perch could not write the bot's {name}: {error}"))?;
    announce(app);
    ensure_home(app, &bot).map(|_| ()).map_err(|error| {
        format!("The bot's new {name} is kept, but its rules were not written again: {error}")
    })
}

/// The bot whose home `memory_id` (`bot:<slug>`) names; `None` for a Project's memory.
fn bot_of_home(app: &AppState, memory_id: &str) -> Result<Option<BotRow>, String> {
    match memory_id.strip_prefix(crate::memory::BOT_PREFIX) {
        Some(slug) => app.db.bot_by_slug(slug).map_err(|error| error.to_string()),
        None => Ok(None),
    }
}

/// Every write of a bot's home through Perch's memory store (`server/memory.rs`: the person's Soul > Edit, the
/// bot's `perch memory`) is refused when it holds one of the bot's own tokens ([`check_no_token`]).
pub(super) fn check_home_write(app: &AppState, memory_id: &str, text: &str) -> Result<(), String> {
    match bot_of_home(app, memory_id)? {
        Some(bot) => check_no_token(app, &bot, text),
        None => Ok(()),
    }
}

/// After the person wrote a bot's soul (Soul > Edit): the bot's rules carry it.
pub(super) fn soul_written(app: &AppState, memory_id: &str) -> Result<(), String> {
    let Some(bot) = bot_of_home(app, memory_id)? else {
        return Ok(());
    };
    let lock = bot_lock(app, &bot.id);
    let _held = lock.lock().unwrap();
    ensure_home(app, &bot).map(drop)
}

/// Remove every token of the sources `gone` from `existing`, whose Save is already kept. Each that cannot be is
/// named, with exactly what was removed; the rest are still tried.
fn clear_gone(app: &AppState, existing: &BotRow, gone: &[String]) -> Result<(), String> {
    let (mut removed, mut left) = (Vec::new(), Vec::new());
    for source in gone {
        for slot in crate::bots::slots_of(source).unwrap_or_default() {
            let was_set = existing
                .secrets_set
                .iter()
                .any(|(kind, kept)| kind == source && kept == slot);
            match clear_slot(app, &existing.id, source, slot) {
                Ok(()) if was_set => removed.push(format!("the {source} {slot}")),
                Ok(()) => {}
                Err(error) => left.push(error),
            }
        }
    }
    if left.is_empty() {
        return Ok(());
    }
    let removed = if removed.is_empty() {
        "no token".to_string()
    } else {
        removed.join(", ")
    };
    Err(format!(
        "The bot was saved, but {}. Perch removed {removed}; Save again to remove the rest.",
        left.join("; ")
    ))
}

/// A GitHub login new on the bot's list is looked up with the bot's own token and kept by GitHub's
/// account id (`github::resolve_allowlist`); one that cannot be is refused, and nothing is saved.
fn resolve_github_logins(
    app: &AppState,
    existing: Option<&BotRow>,
    bot: &mut BotDraft,
) -> Result<(), String> {
    use crate::bots::sources::github;
    let kept = existing
        .map(|row| row.bot.allowlist.as_slice())
        .unwrap_or_default();
    let token = || -> Result<String, String> {
        let unset = "Set the bot's GitHub token first: Perch looks up each GitHub login with it. Save without the new logins, set the token, then add them.";
        let id = existing.map(|row| row.id.as_str()).ok_or(unset)?;
        app.secrets
            .get(&crate::secrets::account(id, github::KIND, "token"))
            .map_err(|error| format!("Perch could not read the GitHub token: {error}"))?
            .ok_or_else(|| unset.to_string())
    };
    bot.allowlist = github::resolve_allowlist(kept, std::mem::take(&mut bot.allowlist), |login| {
        github::lookup_login(github::API, &token()?, login)
    })?;
    Ok(())
}

pub(super) fn handle_secret_set(
    state: &Arc<ConnState>,
    request_id: String,
    bot_id: String,
    source: String,
    slot: String,
    value: Option<String>,
) {
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let (set, error) = match set_secret(&state.app, &bot_id, &source, &slot, value.as_deref()) {
            Ok(set) => (set, None),
            Err(error) => (
                state.app.db.bot(&bot_id).ok().flatten().is_some_and(|row| {
                    row.secrets_set
                        .iter()
                        .any(|(kind, kept)| kind == &source && kept == &slot)
                }),
                Some(error),
            ),
        };
        let _ = state.out_tx.send(ServerMessage::BotsSecretState {
            request_id,
            bot_id,
            source,
            slot,
            set,
            error,
        });
    });
}

/// Keep (`Some`) or remove (`None`) one secret. `Ok` says whether the slot now holds one.
pub(super) fn set_secret(
    app: &AppState,
    bot_id: &str,
    source: &str,
    slot: &str,
    value: Option<&str>,
) -> Result<bool, String> {
    let lock = bot_lock(app, bot_id);
    let _held = lock.lock().unwrap();
    let bot = bot_or_refuse(app, bot_id)?;
    if !bot.bot.sources.iter().any(|kept| kept.kind == source) {
        return Err(format!(
            "This bot has no {source} source; save it with one first."
        ));
    }
    if !crate::bots::slots_of(source).is_some_and(|slots| slots.contains(&slot)) {
        return Err(format!("A {source} source has no {slot:?} token."));
    }
    let account = crate::secrets::account(bot_id, source, slot);
    let set = match value {
        Some(value) => {
            let value = crate::secrets::check_value(value)?;
            let kept = app.secrets.set(&account, value);
            // The connector that read the old token is let go, so it is never used again.
            super::bot_engine::retire(app, bot_id, Some(source));
            kept.map_err(|error| format!("Perch could not keep the token: {error}"))?;
            true
        }
        None => {
            let cleared = app.secrets.clear(&account);
            super::bot_engine::retire(app, bot_id, Some(source));
            cleared.map_err(|error| format!("Perch could not remove the token: {error}"))?;
            false
        }
    };
    if let Err(error) = app.db.set_bot_secret_flag(bot_id, source, slot, set) {
        // An unrecorded token would be one nothing lists or deletes: take it back out.
        if set && app.secrets.clear(&account).is_ok() {
            return Err(format!(
                "Perch could not record the token, so it was not kept: {error}"
            ));
        }
        return Err(format!(
            "Perch changed the token but could not record it: {error}. Clear it and try again."
        ));
    }
    announce(app);
    Ok(set)
}

pub(super) fn handle_start(state: &Arc<ConnState>, request_id: String, bot_id: String) {
    answer(state, request_id, move |app| {
        start(app, &bot_id).map(|_| None)
    });
}

/// One launch of a bot's lead: its agent in `session_id`, woken in its own conversation `resume` or (with none
/// to resume) a fresh one, with no message on its command line (perchd keeps a launch's arguments in its records
/// and diagnostics), only `flags`. Its launch text (`bots::launch_text`) goes with its Instructions as its agent
/// starts (for Codex, its app-server's developer instructions): nothing can reach the agent before it.
pub(super) struct BotLaunch<'a> {
    pub session_id: &'a str,
    pub agent: &'a str,
    pub model: Option<&'a str>,
    pub effort: Option<&'a str>,
    pub cwd: &'a str,
    pub resume: Option<String>,
    pub flags: Vec<String>,
}

/// The one gate for starting an agent in a session, for bots: `None` for a session that leads no bot; for a bot's
/// lead, `Some(true)` only while its Start holds the launch permit (`AppState::bot_launches`), else `Some(false)`:
/// it may only be joined while its agent runs. A bot lookup that fails is a bot's lead without a permit, never an
/// ordinary session (unknown is not "not a bot"). The runtime (`set_bare_resolver`) and the legacy agent terminal
/// both ask it.
pub(super) fn launch_permit(
    db: &crate::db::HistoryDb,
    launches: &Mutex<HashMap<String, String>>,
    session_id: &str,
) -> Option<bool> {
    match db.bot_for_lead(session_id) {
        Ok(None) => None,
        Ok(Some(_)) => Some(launches.lock().unwrap().contains_key(session_id)),
        Err(error) => {
            tracing::warn!(%error, "could not tell whether a session leads a bot; it starts no agent");
            Some(false)
        }
    }
}

fn launch_for_real(app: &AppState, launch: &BotLaunch) -> Result<(), LaunchFailure> {
    replacing_launch(app, || launch_now(app, launch))
}

/// Run `launch`, which replaces the record of a bot's lead, under the lock a lead's natural-exit
/// promotion holds from its state check to its last detach (`sub_sessions::promote_after_exit`), as an agent
/// terminal's open does: a worker for an earlier exit never detaches the new launch's children. Its Start promoted the
/// earlier run's children before (`start_with`).
pub(super) fn replacing_launch<T>(app: &AppState, launch: impl FnOnce() -> T) -> T {
    let _operation = app.agent_operation_lock.lock().unwrap();
    launch()
}

fn launch_now(app: &AppState, launch: &BotLaunch) -> Result<(), LaunchFailure> {
    match &launch.resume {
        Some(conversation) => resume_agent(
            app,
            launch.session_id,
            launch.agent,
            launch.model,
            launch.effort,
            launch.cwd,
            conversation,
            launch.flags.clone(),
        ),
        None => {
            // A fresh agent in a session that had one: its record (an exit, confirmed by Start's state
            // read under the bot's lock) gives way to the new launch's.
            if let Ok(key) = key_of(app, launch.session_id, launch.agent) {
                let _ = app.agent_runtime.lifecycle().remove(&key);
            }
            launch_agent(
                app,
                launch.session_id,
                launch.agent,
                launch.model,
                launch.effort,
                launch.flags.clone(),
                launch.cwd,
            )
        }
    }
}

/// The lead's launch text now (`bots::launch_text`): its rules, its `SOUL.md` and its `MEMORY.md`, the bot's own tokens
/// taken out of both ([`without_tokens`]). A soul that cannot be read refuses the Start rather than starting the
/// bot as someone else.
fn launch_text_of(app: &AppState, bot: &BotRow) -> Result<String, String> {
    let key = crate::memory::bot_key(&bot.slug);
    let soul = crate::memory::read(&app.memory_root, &key, crate::bots::SOUL)
        .map_err(|error| {
            format!(
                "Perch could not read the bot's {}: {error}",
                crate::bots::SOUL
            )
        })?
        .text;
    let soul = without_tokens(app, bot, &soul)?;
    let memory = without_tokens(app, bot, &home_memory(app, bot))?;
    Ok(crate::bots::launch_text(&bot.bot.name, &soul, &memory))
}

/// Whether `agent`, resuming a conversation, reads the launch text it is given now rather than the one the
/// conversation began with. Claude records its system prompt and resends it on resume unless told
/// `--system-prompt-snapshot off` (from 2.1.267, as OpenMausBot's `server/drivers/claude.ts` passes it); Pi builds
/// its system prompt at each start (Orca `src/main/pi/rpc-agent-definition.ts`, `instructionsEachStart`). Both
/// seen with a resumed conversation asked for a word only the new text holds (Claude 2.1.332, Pi 1.5.0). Codex
/// keeps the instructions its thread began with (seen with codex-cli 0.166.0); OMP is not known to rebuild.
fn rereads_on_resume(agent: &str) -> bool {
    match agent {
        "claude" => crate::native_ui::claude::reaches(
            crate::native_ui::claude::cli_version().as_deref(),
            CLAUDE_FRESH_PROMPT,
        ),
        "pi" => true,
        _ => false,
    }
}

/// The first Claude Code with `--system-prompt-snapshot` (OpenMausBot `server/drivers/claude-cli-version.ts`).
const CLAUDE_FRESH_PROMPT: &str = "2.1.267";

/// The launch text a bot's lead was last started with (its digest), and which conversation holds it: the one that
/// launch resumed, or, for a fresh launch, whichever conversation the session has next other than `replaced` (the
/// one it had before). Kept as JSON in `bots.launched`; anything else there (an older plain digest) holds nothing.
#[derive(serde::Serialize, serde::Deserialize, Default)]
struct Launched {
    digest: String,
    conversation: Option<String>,
    replaced: Option<String>,
}

impl Launched {
    fn read(app: &AppState, bot_id: &str) -> Launched {
        app.db
            .bot_launched(bot_id)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    /// Whether `conversation` began with (or was last resumed on) the launch text whose digest is `digest`.
    fn holds(&self, conversation: &str, digest: &str) -> bool {
        !self.digest.is_empty()
            && self.digest == digest
            && match &self.conversation {
                Some(held) => held == conversation,
                None => self.replaced.as_deref() != Some(conversation),
            }
    }
}

/// A digest of a launch text, kept to tell whether a conversation already holds it.
fn digest(text: &str) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

/// The lead's entry in `bot_launches` for as long as its Start is launching it.
struct Launching<'a>(&'a AppState, &'a str);

impl Drop for Launching<'_> {
    fn drop(&mut self) {
        self.0.bot_launches.lock().unwrap().remove(self.1);
    }
}

/// The conversation of `agent` in the lead session `row` that a Start resumes, if it has one.
fn conversation_of(
    app: &AppState,
    lead: &str,
    row: &crate::db::SessionRow,
    agent: &str,
) -> Option<String> {
    match agent {
        // A conversation Claude no longer has cannot be resumed (`terminal.rs` decides the same).
        "claude" => row
            .claude_session_id
            .clone()
            .filter(|id| super::terminal::claude_conversation_exists(id) != Some(false)),
        "codex" => row.codex_thread_id.clone(),
        _ => key_of(app, lead, agent)
            .ok()
            .and_then(|key| app.agent_runtime.snapshot(&key).ok())
            .and_then(|snapshot| snapshot.provider_session_id),
    }
}

/// Start the bot's lead: its own session again when it still has one (the same lead, its agent
/// woken in its own conversation, as the sleeping banner's Resume agent does), else a new session
/// in the bot's home ([`ensure_home`]), never a Project's checkout. Returns the lead's session.
pub(super) fn start(app: &AppState, bot_id: &str) -> Result<String, String> {
    start_with(app, bot_id, launch_for_real)
}

/// [`start`] with its launcher. The bot's lock is held from the state read to the launch's outcome:
/// a second Start waits and then finds it running (or its lead set), a Delete waits and then stops it.
/// The launcher is `sub_sessions::launch_agent` in the core and a held fake in tests. Blocking.
pub(super) fn start_with(
    app: &AppState,
    bot_id: &str,
    launch: impl Fn(&AppState, &BotLaunch) -> Result<(), LaunchFailure>,
) -> Result<String, String> {
    let lock = bot_lock(app, bot_id);
    let _held = lock.lock().unwrap();
    let bot = bot_or_refuse(app, bot_id)?;
    match state_of(app, &bot) {
        "running" => return Err("This bot is already running.".into()),
        // Unknown is not exit: a second lead would orphan an agent that may still be running.
        "unknown" => return Err(crate::bots::UNKNOWN_START.into()),
        _ => {}
    }
    // A leader that exited is not enough: a process it started may still run in its group, beside which a
    // new launch would run (the same proof Stop, Delete and Close ask for: [`group_gone`]).
    // Its earlier lead's launch copies go now, whatever ended it (Stop, or its agent exiting on its own), before this
    // Start may replace it.
    // Under the lock a lead's natural-exit promotion holds (`sub_sessions::promote_after_exit`), its group confirmed gone,
    // the children of its run before become ordinary sessions now, whether or not that exit reached its lifecycle record
    // (a lead that quit while the core was closed comes back `Reconnecting`, with no exit to act on): the launch below
    // never takes them, and is refused if they cannot be freed. A person's Close all keeps them for its retry
    // (`sub_sessions::try_promote_children_of`).
    if let Some(lead) = &bot.lead_session_id {
        {
            let _operation = app.agent_operation_lock.lock().unwrap();
            group_gone(app, &bot, lead)?;
            super::sub_sessions::try_promote_children_of(app, lead).map_err(|error| {
                format!("Perch could not free the sub-sessions of the bot's earlier run: {error}. Start again.")
            })?;
        }
        forget_launch_copies(app, lead).map_err(|why| format!("{why}. Start again."))?;
    }
    // Checked again before any session is made or reused: a bot kept before a rule, or an agent
    // this core no longer has.
    check_agent(app, &bot.bot.agent, bot.bot.model.as_deref())?;
    // The lead runs in the bot's home, never in a Project's checkout.
    let workspace = &ensure_home(app, &bot)?;
    let (_, preferences) = app
        .db
        .provider_preferences()
        .map_err(|error| error.to_string())?;
    if preferences
        .get(&bot.bot.agent)
        .is_some_and(|preference| !preference.enabled)
    {
        return Err(format!(
            "{} is disabled in Perch's Agents settings.",
            bot.bot.agent
        ));
    }
    // The bot's own session, while it exists, runs the bot's agent (another agent cannot take up its
    // conversation) and is in its home: Start resumes it. A new session when there is none, or when the
    // lead is one kept from before bots had a home, in a Project's checkout: that session stays there.
    let reused = match &bot.lead_session_id {
        Some(lead) => app
            .db
            .get_session(lead)
            .map_err(|error| error.to_string())?
            .filter(|row| lead_agent(row, &bot) == bot.bot.agent && row.cwd == workspace.path)
            .map(|row| (lead.clone(), row)),
        None => None,
    };
    // Its rules, soul and memory as they are now reach the agent as it starts. An agent that resumes with the text
    // its conversation began with is resumed only when that is this text; else its conversation starts again,
    // as OpenMausBot rebuilds rather than resume on a stale prompt (`server/drivers/claude.ts`).
    let text = launch_text_of(app, &bot)?;
    let made = reused.is_none();
    let (session_id, cwd, resume) = match reused {
        Some((lead, row)) => {
            let resume = conversation_of(app, &lead, &row, &bot.bot.agent);
            (lead, row.cwd, resume)
        }
        None => {
            let session_id = Uuid::new_v4().to_string();
            app.db
                .create_session_in_workspace(&session_id, workspace, &workspace.path)
                .map_err(|error| error.to_string())?;
            if let Err(error) = app.db.set_title_override(&session_id, &bot.bot.name) {
                tracing::warn!(%error, "could not name a bot's lead");
            }
            (session_id, workspace.path.clone(), None)
        }
    };
    let agent = bot.bot.agent.as_str();
    // Codex is given it in one argument of its app-server's command line (`instructions::launch_args`), which the
    // system caps: a text past that is refused here, before anything is recorded, rather than failing the launch.
    let fits = || -> Result<(), String> {
        if agent != "codex" {
            return Ok(());
        }
        let pinned = app
            .db
            .pin_session_instructions(&session_id)
            .map_err(|error| error.to_string())?;
        // Measured as the runtime encodes it for the app-server (`agent_runtime::with_instructions`), with the Perch
        // pointer a launch adds after the bot's text (`agent_identity::with_pointer`).
        let given = crate::agent_identity::with_pointer(Some(&crate::instructions::with_appended(
            pinned,
            text.clone(),
        )));
        let server = crate::instructions::launch_args("codex", &given, std::path::Path::new(""))
            .codex_server;
        if server
            .iter()
            .any(|argument| argument.len() > crate::instructions::MAX_ARGUMENT_BYTES)
        {
            return Err(format!(
                "Codex can be given at most {} KiB at launch, and this bot's soul and memory are more. Shorten \
                 its SOUL.md or MEMORY.md, then Start again.",
                crate::instructions::MAX_ARGUMENT_BYTES / 1024
            ));
        }
        Ok(())
    };
    // A session made for this Start becomes the bot's only now, with its agent: what waits for the person is answered
    // there even if the launch fails. Refused before that, it goes again and the bot keeps the session it had.
    let ready = fits().and_then(|()| {
        if !made {
            return Ok(());
        }
        app.db
            .set_cli_provider(&session_id, agent)
            .and_then(|()| app.db.set_bot_lead(bot_id, Some(&session_id)))
            .map_err(|error| error.to_string())
    });
    if let Err(error) = ready {
        if made {
            let _ = app.db.delete_session(&session_id);
        }
        return Err(error);
    }
    if made {
        // Listed before it has run: a failed launch leaves it where what waits is answered.
        if let Err(error) = app.db.mark_cli_activity(&session_id) {
            tracing::warn!(%error, "could not make a bot's session visible");
        }
        notify_session_updated(app, &session_id);
        announce(app);
        // The session it had is an ordinary one now, and holds nothing of the bot's.
        if let Some(old) = &bot.lead_session_id {
            notify_session_updated(app, old);
            super::inbound::announce(app, old);
        }
    }
    let launched = Launched::read(app, bot_id);
    let before = resume.clone();
    let resume = resume.filter(|conversation| {
        rereads_on_resume(agent) || launched.holds(conversation, &digest(&text))
    });
    // What this launch gives which conversation: the one it resumes, or (a fresh one) any conversation but the one
    // the session had before, so a replacement that fails or ends before it makes one never vouches for the old.
    let launched = match &resume {
        Some(conversation) => Launched {
            digest: digest(&text),
            conversation: Some(conversation.clone()),
            replaced: None,
        },
        None => Launched {
            digest: digest(&text),
            conversation: None,
            replaced: before,
        },
    };
    app.db
        .set_bot_launched(
            bot_id,
            &serde_json::to_string(&launched).unwrap_or_default(),
        )
        .map_err(|error| error.to_string())?;
    let flags = match agent {
        "claude" if rereads_on_resume(agent) => {
            vec!["--system-prompt-snapshot".into(), "off".into()]
        }
        _ => Vec::new(),
    };
    // Only this launch may start the lead's agent, and only with this text (`AppState::bot_launches`).
    app.bot_launches
        .lock()
        .unwrap()
        .insert(session_id.clone(), text.clone());
    let launching = Launching(app, &session_id);
    // The lead stays set whatever the launch comes to: an outcome Perch cannot tell is not an
    // exit, so the bot is `unknown` and the next Start waits rather than launching a second lead.
    let launched = launch(
        app,
        &BotLaunch {
            session_id: &session_id,
            agent,
            model: bot.bot.model.as_deref(),
            effort: bot.bot.effort.as_deref(),
            cwd: &cwd,
            resume,
            flags,
        },
    );
    drop(launching);
    app.mail_notify.notify_one();
    announce(app);
    launched.map_err(|failure| {
        if failure.confirmed_absent {
            format!("The bot did not start: {}", failure.message)
        } else {
            format!(
                "Perch could not confirm that the bot started ({}). Look at its session before starting it again.",
                failure.message
            )
        }
    })?;
    Ok(session_id)
}

pub(super) fn handle_stop(
    state: &Arc<ConnState>,
    request_id: String,
    bot_id: String,
    stop_sub_sessions: bool,
    sub_sessions: Option<u32>,
) {
    answer(state, request_id, move |app| {
        let lock = bot_lock(app, &bot_id);
        let _held = lock.lock().unwrap();
        let bot = bot_or_refuse(app, &bot_id)?;
        check_children(app, &bot, sub_sessions)?;
        stop(app, &bot, stop_sub_sessions).map(|_| None)
    });
}

/// Kill on the terminal of a bot's lead (the person holding its input lease: `terminal::kill_agent`): the bot's own
/// Stop, under its lock, so a helper its agent left running keeps the lead and its children as Settings > Bots'
/// Stop does. `None` when the session leads no bot; a lookup that fails is an error, never the generic stop.
pub(super) fn stop_from_terminal(
    app: &AppState,
    session_id: &str,
    close_children: bool,
) -> Option<Result<(), String>> {
    let id = match app.db.bot_for_lead(session_id) {
        Ok(found) => found?.id,
        Err(error) => return Some(Err(error.to_string())),
    };
    let lock = bot_lock(app, &id);
    let _held = lock.lock().unwrap();
    // Read again under the lock: a Start or Delete may have changed the bot meanwhile.
    match app.db.bot(&id) {
        Ok(Some(bot)) if bot.lead_session_id.as_deref() == Some(session_id) => {
            Some(stop(app, &bot, close_children))
        }
        Ok(_) => None,
        Err(error) => Some(Err(error.to_string())),
    }
}

/// Stop the bot's lead, confirmed; the caller holds the bot's lock. This is the close guard of a
/// lead (`session::delete_session`): with `close_children` its live sub-sessions are stopped too,
/// even when the lead had already stopped, and `Ok` means every stop was confirmed. One that is not
/// (a stop Perch cannot confirm, a launch still in flight) is an error: the children stay the lead's,
/// with their records, for a retry. Without `close_children` (the person's explicit keep) they become
/// ordinary sessions in the lead's place once it has stopped.
pub(super) fn stop(app: &AppState, bot: &BotRow, close_children: bool) -> Result<(), String> {
    let Some(lead) = &bot.lead_session_id else {
        return Ok(());
    };
    let closing = || app.leads_closing_children.lock().unwrap();
    if close_children {
        // The lead's exit must not promote its children while they are being stopped.
        closing().insert(lead.clone());
    } else {
        closing().remove(lead);
    }
    // A leader that exited is not enough: a process it started may still run in its group.
    let stopped = if state_of(app, bot) == "stopped" {
        group_gone(app, bot, lead)
    } else {
        stop_agent(app, bot, lead).and_then(|()| group_gone(app, bot, lead))
    };
    // A copy that stays is an error, so Delete keeps the bot through which a retry removes it.
    let copies = stopped
        .as_ref()
        .ok()
        .map(|()| forget_launch_copies(app, lead));
    let outcome = stopped.and_then(|()| {
        if !close_children {
            super::sub_sessions::promote_children_of(app, lead);
            return Ok(());
        }
        super::sub_sessions::stop_children_of(app, lead).map_err(|error| {
            format!("The bot stopped, but {error}; they may still be running. Try again.")
        })
    });
    if close_children && outcome.is_ok() {
        closing().remove(lead);
    }
    notify_session_updated(app, lead);
    announce(app);
    outcome.and(match copies {
        Some(Err(why)) => Err(format!("The bot stopped, but {why}. Try again.")),
        _ => Ok(()),
    })
}

/// Once the lead's agent is confirmed gone, the copies of its launch text Perch made for it (its Instructions file,
/// for whichever agent it ran, so a lead replaced after its bot changed agent leaves none) go: a line taken out of
/// `MEMORY.md`, or a deleted bot, leaves no copy of it here. The next Start writes it again from what is current.
/// What its provider kept is not Perch's to take back. `Err` names a copy that stays.
fn forget_launch_copies(app: &AppState, lead: &str) -> Result<(), String> {
    for agent in super::sub_sessions::AGENTS {
        let key = match key_of(app, lead, agent) {
            Ok(key) => key,
            // A session that is gone took its copies with it.
            Err((StatusCode::NOT_FOUND, _)) => return Ok(()),
            Err((_, why)) => {
                return Err(format!("Perch could not look up the bot's session to remove its earlier launch text: {why}"))
            }
        };
        crate::native_ui::remove_instructions_file(&key, agent).map_err(|error| {
            format!("Perch could not remove the bot's earlier launch text: {error}")
        })?;
    }
    Ok(())
}

/// Whether every process of the lead's agent is confirmed gone (`daemon::group_state`), its leader and what
/// it started: before that, nothing of the lead is cleaned up, and a retry asks again.
fn group_gone(app: &AppState, bot: &BotRow, lead: &str) -> Result<(), String> {
    let Some(row) = app
        .db
        .get_session(lead)
        .map_err(|error| error.to_string())?
    else {
        // A deleted session's agent was stopped before it was deleted.
        return Ok(());
    };
    let key = key_of(app, lead, &lead_agent(&row, bot)).map_err(|(_, message)| message)?;
    match crate::daemon::group_state(&crate::agent_runtime::terminal_key(&key)) {
        crate::daemon::RuntimeState::Exited => Ok(()),
        crate::daemon::RuntimeState::Alive => Err(
            "The bot's agent has exited, but a process it started is still running. Stop that process, then try again."
                .into(),
        ),
        crate::daemon::RuntimeState::Unknown => Err(
            "Perch cannot tell whether every process of the bot stopped; it may still be running. Try again."
                .into(),
        ),
    }
}

/// Stop the agent of the bot's lead, confirmed.
fn stop_agent(app: &AppState, bot: &BotRow, lead: &str) -> Result<(), String> {
    let row = app
        .db
        .get_session(lead)
        .map_err(|error| error.to_string())?
        .ok_or("The bot's session no longer exists.")?;
    let key = key_of(app, lead, &lead_agent(&row, bot)).map_err(|(_, message)| message)?;
    let _operation = app.agent_operation_lock.lock().unwrap();
    app.agent_runtime.stop_confirmed(&key).map_err(|error| {
        tracing::warn!(%error, "a bot's stop was not confirmed");
        "Perch could not confirm that the bot stopped; it may still be running. Try Stop again."
            .to_string()
    })
}

pub(super) fn handle_delete(
    state: &Arc<ConnState>,
    request_id: String,
    bot_id: String,
    stop_sub_sessions: bool,
    sub_sessions: Option<u32>,
) {
    answer(state, request_id, move |app| {
        delete(app, &bot_id, stop_sub_sessions, sub_sessions).map(|_| None)
    });
}

/// Stop the bot, remove its tokens, then forget it. Any step that is not confirmed leaves the bot.
pub(super) fn delete(
    app: &AppState,
    bot_id: &str,
    stop_sub_sessions: bool,
    sub_sessions: Option<u32>,
) -> Result<(), String> {
    let lock = bot_lock(app, bot_id);
    let _held = lock.lock().unwrap();
    let bot = bot_or_refuse(app, bot_id)?;
    check_children(app, &bot, sub_sessions)?;
    stop(app, &bot, stop_sub_sessions)
        .map_err(|error| format!("{error} The bot was not deleted."))?;
    // Every slot any source can hold, not only those flagged: a write the flags missed goes too.
    let mut kinds: Vec<&str> = crate::bots::SOURCES
        .iter()
        .map(|(kind, _)| *kind)
        .chain([crate::bots::source::FAKE])
        .collect();
    kinds.extend(bot.bot.sources.iter().map(|source| source.kind.as_str()));
    for kind in kinds {
        clear_source(app, bot_id, kind)
            .map_err(|error| format!("{error}, so the bot was not deleted."))?;
    }
    for (source, slot) in &bot.secrets_set {
        clear_slot(app, bot_id, source, slot)
            .map_err(|error| format!("{error}, so the bot was not deleted."))?;
    }
    // Its tokens are gone: so are the connectors that read them (and, below, any made meanwhile).
    super::bot_engine::retire(app, bot_id, None);
    app.db
        .delete_bot(bot_id)
        .map_err(|error| error.to_string())?;
    super::bot_engine::retire(app, bot_id, None);
    // The copies of files its posts would have sent go with it (`bots::files_root`).
    let _ = std::fs::remove_dir_all(crate::bots::files_root().join(&bot.id));
    if let Some(lead) = &bot.lead_session_id {
        notify_session_updated(app, lead);
    }
    announce(app);
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use futures::{SinkExt, StreamExt};
    use serde_json::{json, Value};
    use std::time::Duration;

    type Socket = tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >;

    struct Core {
        address: SocketAddr,
        db: Arc<HistoryDb>,
        socket: Socket,
        token: String,
        root: std::path::PathBuf,
        nest: std::path::PathBuf,
        project: String,
        workspace: crate::db::WorkspaceRow,
        /// Every text frame the core sent, for checks that a secret was never among them.
        seen: Vec<String>,
    }

    /// A Git repository at `dir` with a first commit, which a bot's job can run in.
    pub(crate) fn git_init(dir: &std::path::Path) {
        for args in [
            &["init", "-q"][..],
            &[
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-q",
                "--allow-empty",
                "-m",
                "first",
            ],
        ] {
            let status = crate::source_control::git_command()
                .args(args)
                .current_dir(dir)
                .status()
                .unwrap();
            assert!(status.success());
        }
    }

    async fn core() -> Core {
        let root = std::env::temp_dir().join(format!("perch-bots-ws-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
        git_init(&nest);
        let local_ui = crate::local_ui::LocalUi::in_process();
        let token = local_ui.token().to_string();
        let (address, db) = super::super::sub_sessions::tests::boot_with(&root, local_ui).await;
        let (project, workspace) = db
            .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
            .unwrap();
        let (socket, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{address}/ws"), Some(&token)).unwrap(),
        )
        .await
        .unwrap();
        Core {
            address,
            db,
            socket,
            token,
            root,
            nest,
            project: project.id,
            workspace,
            seen: Vec::new(),
        }
    }

    impl Core {
        async fn ask(&mut self, message: Value, want: &str) -> Value {
            self.socket
                .send(tokio_tungstenite::tungstenite::Message::Text(
                    message.to_string(),
                ))
                .await
                .unwrap();
            loop {
                let next = tokio::time::timeout(Duration::from_secs(10), self.socket.next())
                    .await
                    .unwrap()
                    .unwrap()
                    .unwrap();
                let tokio_tungstenite::tungstenite::Message::Text(text) = next else {
                    continue;
                };
                self.seen.push(text.to_string());
                let value: Value = serde_json::from_str(&text).unwrap();
                if value["type"] == want && value["requestId"] == message["requestId"] {
                    return value;
                }
            }
        }

        async fn save(&mut self, bot: Value) -> Value {
            self.ask(
                json!({"type": "bots.save", "requestId": "save", "bot": bot}),
                "bots.state",
            )
            .await
        }
    }

    /// A bot lead's posts go in `inbound.state` only to a request or connection that opted in under
    /// `bots.v1`: an older client's usual `inbound.get` on the same lead gets none.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn inbound_state_carries_a_bots_posts_only_for_those_that_opted_in() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Triage", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace("lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        let event = crate::bots::source::Event {
            link: None,
            event_id: "e".into(),
            thread_id: "t".into(),
            sender_id: "42".into(),
            sender_name: "Ana".into(),
            text: "hi".into(),
        };
        core.db
            .record_bot_events(&id, "fake", &[event], None)
            .unwrap();
        let event = core.db.bot_events_in_state(&id, "new").unwrap().remove(0);
        core.db
            .add_bot_post(&crate::db::NewBotPost {
                bot_id: &id,
                event: &event,
                kind: "reply",
                text: "the reply",
                file: None,
                state: "posted",
                reason: "",
            })
            .unwrap();
        let (legacy, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{}/ws", core.address), Some(&core.token))
                .unwrap(),
        )
        .await
        .unwrap();
        // The older client's request, then a new one, on a connection that never listed bots.
        let listing = std::mem::replace(&mut core.socket, legacy);
        let get = |id: &str, bots: Option<bool>| {
            let mut message = json!({"type": "inbound.get", "requestId": id, "sessionId": "lead"});
            if let Some(bots) = bots {
                message["bots"] = json!(bots);
            }
            message
        };
        let old = core.ask(get("old", None), "inbound.state").await;
        assert_eq!(old["posts"], Value::Null, "{old}");
        let new = core.ask(get("new", Some(true)), "inbound.state").await;
        assert_eq!(new["posts"][0]["text"], "the reply", "{new}");
        // A connection that listed bots opted in for all its requests.
        core.socket = listing;
        core.ask(json!({"type": "bots.list", "requestId": "l"}), "bots.state")
            .await;
        let listed = core.ask(get("listed", None), "inbound.state").await;
        assert_eq!(listed["posts"][0]["text"], "the reply", "{listed}");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// What waits at one bot is one Needs you item under its session, made from the rows: it counts, it goes
    /// with the last of them, and what no one is asked to answer (a refused sender's note) is not in it. While
    /// the bot is stopped the person answers its posts and dismisses its tasks with no input lease; running, they
    /// need it, and starting a task always does.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn what_waits_at_a_bot_is_one_item_and_is_answered_while_it_is_stopped() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Triage", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace("lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        core.db.set_cli_provider("lead", "claude").unwrap();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        let app = super::super::booted_state(core.address);
        let item = || {
            let ServerMessage::AttentionSnapshot { events } =
                super::super::attention::snapshot(&app)
            else {
                panic!("a snapshot");
            };
            let mut mine = events.into_iter().filter(|event| event.kind == "bot");
            let item = mine.next();
            assert!(mine.next().is_none(), "one item for a bot");
            item
        };
        assert!(item().is_none(), "nothing waits");

        let event = crate::bots::source::Event {
            link: None,
            event_id: "e".into(),
            thread_id: "t".into(),
            sender_id: "42".into(),
            sender_name: "Ana".into(),
            text: "hi".into(),
        };
        core.db
            .record_bot_events(&id, "fake", &[event], None)
            .unwrap();
        let event = core.db.bot_events_in_state(&id, "new").unwrap().remove(0);
        let post = |kind: &str, state: &str| {
            app.db
                .add_bot_post(&crate::db::NewBotPost {
                    bot_id: &id,
                    event: &event,
                    kind,
                    text: "the reply",
                    file: None,
                    state,
                    reason: "",
                })
                .unwrap()
                .id
        };
        post("refusal", "failed");
        post("reply", "posted");
        assert!(item().is_none(), "nothing of these asks for the person");
        let waiting: Vec<String> = [
            ("reply", "held"),
            ("reply", "held"),
            ("reply", "failed"),
            ("reply", "unconfirmed"),
            ("delivery", "unresolved"),
        ]
        .into_iter()
        .map(|(kind, state)| post(kind, state))
        .collect();
        let task = crate::suggestions::Suggested {
            task: "fix it".into(),
            name: None,
            agent: "claude".into(),
            model: None,
            effort: None,
            worktree: false,
            quiet_after: None,
            project: None,
        };
        let crate::db::Added::New(cards) = core
            .db
            .add_suggestions("lead", "k", std::slice::from_ref(&task))
            .unwrap()
        else {
            panic!("a new card");
        };
        // Its conversation starts again: the card is of an earlier run, and still waits, as the chip shows it.
        core.db
            .observe_conversation("lead", "claude", "first")
            .unwrap();
        core.db
            .observe_conversation("lead", "claude", "second")
            .unwrap();
        assert!(core.db.suggestions_in_run("lead").unwrap().is_empty());
        let shown = item().unwrap();
        assert_eq!(
            (
                shown.id.as_str(),
                shown.session_id.as_str(),
                shown.requires_action
            ),
            (format!("bot:{id}").as_str(), "lead", true)
        );
        assert_eq!(
            shown.summary,
            "1 job to approve, 2 replies to post, 1 reply not sent, 1 reply may not have been sent, \
             1 message may not have arrived"
        );
        // A question of its agent is what the row says; the bot's item is back when it is answered.
        core.db
            .open_attention_question("lead", "claude", "verified", shown.occurred_at)
            .unwrap();
        assert!(item().is_none(), "the question comes first");
        core.db
            .resolve_attention("lead", "question", shown.occurred_at)
            .unwrap();
        assert!(item().is_some());

        let answer = |action: &str, post: &str| {
            json!({"type": "inbound.act", "requestId": format!("{action}{post}"), "sessionId": "lead",
                "action": action, "postId": post})
        };
        let on_task = |action: &str| {
            json!({"type": "suggestion.act", "requestId": action, "sessionId": "lead", "action": action,
                "cardId": cards[0].card_id, "suggestionId": cards[0].id})
        };
        let get =
            json!({"type": "inbound.get", "requestId": "get", "sessionId": "lead", "bots": true});
        // Running, with no view of this connection holding its input: nothing is answered.
        let terminal = crate::agent_runtime::terminal_key(&key_of(&app, "lead", "claude").unwrap());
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
        let state = core.ask(get.clone(), "inbound.state").await;
        assert_eq!(state["stopped"], Value::Null, "{state}");
        let refused = core
            .ask(answer("discard_post", &waiting[0]), "inbound.act.result")
            .await;
        assert_eq!(refused["outcome"], "refused", "{refused}");
        let refused = core.ask(on_task("dismiss"), "suggestion.act.result").await;
        assert_eq!(refused["outcome"], "refused", "{refused}");

        crate::daemon::terminate(&terminal);
        wait_until("the agent to be gone", || {
            crate::daemon::session_state(&terminal) == crate::daemon::RuntimeState::Exited
        });
        let state = core.ask(get, "inbound.state").await;
        assert_eq!(state["stopped"], true, "{state}");
        // What would type into the agent, or start one, still needs its input.
        let refused = core
            .ask(
                json!({"type": "inbound.act", "requestId": "all", "sessionId": "lead", "action": "deliver_all"}),
                "inbound.act.result",
            )
            .await;
        assert!(
            refused["reason"].as_str().unwrap().contains("Take control"),
            "{refused}"
        );
        let refused = core.ask(on_task("start"), "suggestion.act.result").await;
        assert!(
            refused["reason"].as_str().unwrap().contains("Take control"),
            "{refused}"
        );

        let mut news = app.hub.hub_events_tx.subscribe();
        // Posted without the input too; this bot has no such source any more, so it is not sent and waits again.
        let done = core
            .ask(answer("post", &waiting[0]), "inbound.act.result")
            .await;
        assert_eq!(done["outcome"], "done", "{done}");
        assert_eq!(
            core.db.bot_post(&waiting[0]).unwrap().unwrap().state,
            "failed"
        );
        for (n, post) in waiting.iter().enumerate() {
            let action = if n == 1 {
                "discard_post"
            } else {
                "dismiss_post"
            };
            let done = core.ask(answer(action, post), "inbound.act.result").await;
            assert_eq!(done["outcome"], "done", "{done}");
        }
        assert_eq!(item().unwrap().summary, "1 job to approve");
        let done = core.ask(on_task("dismiss"), "suggestion.act.result").await;
        assert_eq!(done["outcome"], "dismissed", "{done}");
        assert!(item().is_none(), "the last of it is answered");
        // Every answer was told, the last with the item gone.
        let mut told = Vec::new();
        while let Ok(message) = news.try_recv() {
            if let ServerMessage::AttentionSnapshot { events } = &*message {
                told.push(events.iter().filter(|event| event.kind == "bot").count());
            }
        }
        assert!(told.len() > waiting.len(), "{told:?}");
        assert_eq!(told.last(), Some(&0), "{told:?}");

        // Only a bot that is stopped for certain: not an ordinary session, nor one Perch cannot tell about.
        core.db
            .create_session_in_workspace("plain", &core.workspace, "/tmp")
            .unwrap();
        core.db.set_cli_provider("plain", "claude").unwrap();
        assert!(leads_a_stopped(&app, "lead"));
        assert!(!leads_a_stopped(&app, "plain"));
        core.db.set_cli_provider("lead", "bad\u{7}agent").unwrap();
        assert!(!leads_a_stopped(&app, "lead"), "unknown is not stopped");
        // So neither is answered without the input.
        let left = post("reply", "held");
        let refused = core
            .ask(answer("discard_post", &left), "inbound.act.result")
            .await;
        assert_eq!(refused["outcome"], "refused", "{refused}");
        assert_eq!(core.db.bot_post(&left).unwrap().unwrap().state, "held");
        for session in ["lead", "plain"] {
            let crate::db::Added::New(cards) = core
                .db
                .add_suggestions(session, "later", std::slice::from_ref(&task))
                .unwrap()
            else {
                panic!("a new card");
            };
            let refused = core
                .ask(
                    json!({"type": "suggestion.act", "requestId": session, "sessionId": session,
                        "action": "dismiss", "cardId": cards[0].card_id, "suggestionId": cards[0].id}),
                    "suggestion.act.result",
                )
                .await;
            assert_eq!(refused["outcome"], "refused", "{refused}");
            let card = core.db.suggestion(&cards[0].id).unwrap().unwrap();
            assert_eq!(
                card.state,
                crate::suggestions::SuggestionState::Pending,
                "{session}"
            );
        }
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// An answer with no input lease does not slip in beside a Start: it waits for the launch under way, finds the bot
    /// running and is refused. Meanwhile a new session the Start made is already where the bot's item leads.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn an_answer_without_the_input_waits_for_a_start_and_is_refused() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let event = crate::bots::source::Event {
            link: None,
            event_id: "e".into(),
            thread_id: "t".into(),
            sender_id: "42".into(),
            sender_name: "Ana".into(),
            text: "hi".into(),
        };
        core.db
            .record_bot_events(&id, "fake", &[event], None)
            .unwrap();
        let event = core.db.bot_events_in_state(&id, "new").unwrap().remove(0);
        let post = core
            .db
            .add_bot_post(&crate::db::NewBotPost {
                bot_id: &id,
                event: &event,
                kind: "reply",
                text: "the reply",
                file: None,
                state: "held",
                reason: "",
            })
            .unwrap()
            .id;
        let mut news = app.hub.hub_events_tx.subscribe();
        let held = HeldLauncher::new();
        let starting = {
            let (app, id, held) = (app.clone(), id.clone(), held.clone());
            std::thread::spawn(move || {
                start_with(&app, &id, |app, launch| held.launch(app, launch))
            })
        };
        wait_until("the launch", || {
            held.launches.load(std::sync::atomic::Ordering::SeqCst) == 1
        });
        let lead = core.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        let mut at = Vec::new();
        while let Ok(message) = news.try_recv() {
            if let ServerMessage::AttentionSnapshot { events } = &*message {
                at.extend(events.iter().map(|event| event.session_id.clone()));
            }
        }
        assert_eq!(at.last(), Some(&lead), "told before the launch's outcome");

        let answering = {
            let (app, lead, post) = (app.clone(), lead.clone(), post.clone());
            std::thread::spawn(move || {
                super::super::bot_engine::act_for_lead(
                    &app,
                    &lead,
                    &post,
                    "discard_post",
                    None,
                    false,
                )
            })
        };
        std::thread::sleep(Duration::from_millis(300));
        assert!(!answering.is_finished(), "the answer waits for the Start");
        held.open();
        starting.join().unwrap().unwrap();
        assert_eq!(
            answering.join().unwrap().unwrap_err(),
            super::super::inbound::NO_LEASE
        );
        assert_eq!(core.db.bot_post(&post).unwrap().unwrap().state, "held");
        held.clean();
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A token goes in over the socket and is kept in the store, but no frame the core sends, no
    /// refusal and no listing carries it, and deleting the bot removes it.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_secret_set_over_the_protocol_is_never_sent_back() {
        let mut core = core().await;
        let secret = "123456:SECRET-never-shown";
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "telegram"}, {"kind": "slack"}],
                "allowlist": [{"source": "telegram", "userId": "42"}]}),
            )
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        let bot = &saved["bots"][0];
        assert_eq!(
            (bot["approval"].as_str(), bot["posting"].as_str()),
            (Some("ask"), Some("now"))
        );
        assert_eq!(bot["state"], "stopped");
        assert_eq!(bot["secrets"].as_array().unwrap().len(), 3, "{bot}");

        let set = |value: Option<&str>| {
            json!({"type": "bots.secret.set", "requestId": "s",
            "botId": id, "source": "telegram", "slot": "botToken", "value": value})
        };
        let answer = core.ask(set(Some(secret)), "bots.secret.state").await;
        assert_eq!(
            (answer["set"].as_bool(), &answer["error"]),
            (Some(true), &Value::Null)
        );
        let refused = core
            .ask(set(Some(&format!("{secret}\nmore"))), "bots.secret.state")
            .await;
        assert!(refused["error"].is_string());
        assert_eq!(refused["set"], true, "a refused value leaves the kept one");
        let wrong_slot = core
            .ask(
                json!({"type": "bots.secret.set", "requestId": "w", "botId": id,
                "source": "github", "slot": "token", "value": secret}),
                "bots.secret.state",
            )
            .await;
        assert!(wrong_slot["error"]
            .as_str()
            .unwrap()
            .contains("no github source"));
        let listed = core
            .ask(json!({"type": "bots.list", "requestId": "l"}), "bots.state")
            .await;
        let slot = |listed: &Value| {
            listed["bots"][0]["secrets"]
                .as_array()
                .unwrap()
                .iter()
                .find(|slot| slot["source"] == "telegram")
                .unwrap()["set"]
                .clone()
        };
        assert_eq!(slot(&listed), true);

        // Kept beside the database, outside the Workspace the agent works in, and only there.
        let store = core.root.join(crate::secrets::FILE_NAME);
        assert!(std::fs::read_to_string(&store).unwrap().contains(secret));
        assert!(!store.starts_with(&core.nest));
        let account = crate::secrets::account(&id, "telegram", "botToken");

        let cleared = core.ask(set(None), "bots.secret.state").await;
        assert_eq!(cleared["set"], false);
        assert!(!std::fs::read_to_string(&store).unwrap().contains(secret));
        core.ask(set(Some(secret)), "bots.secret.state").await;
        let gone = core
            .ask(
                json!({"type": "bots.delete", "requestId": "d", "botId": id}),
                "bots.state",
            )
            .await;
        assert_eq!(
            (gone["error"].clone(), gone["bots"].clone()),
            (Value::Null, json!([]))
        );
        assert!(!std::fs::read_to_string(&store).unwrap().contains(&account));
        for frame in &core.seen {
            assert!(
                !frame.contains(secret),
                "a frame carried the secret: {frame}"
            );
        }
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot whose lead's agent is not running is listed stopped (or unknown, when perchd cannot
    /// say), never running, and listing it starts nothing: no new session, the same lead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bot_whose_lead_exited_is_shown_stopped_and_not_relaunched() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace(
                "exited-lead",
                &core.workspace,
                &core.nest.to_string_lossy(),
            )
            .unwrap();
        core.db.set_cli_provider("exited-lead", "claude").unwrap();
        core.db.set_bot_lead(&id, Some("exited-lead")).unwrap();
        let sessions = core.db.project_session_ids(&core.project).unwrap();
        for round in 0..2 {
            let listed = core
                .ask(
                    json!({"type": "bots.list", "requestId": format!("l{round}")}),
                    "bots.state",
                )
                .await;
            let state = listed["bots"][0]["state"].as_str().unwrap().to_string();
            assert!(state == "stopped" || state == "unknown", "{listed}");
            assert_eq!(listed["bots"][0]["leadSessionId"], "exited-lead");
        }
        assert_eq!(
            core.db.project_session_ids(&core.project).unwrap(),
            sessions
        );
        let app = super::super::booted_state(core.address);
        let key = key_of(&app, "exited-lead", "claude").unwrap();
        assert!(
            !app.agent_runtime.runtime_alive(&key),
            "nothing was launched"
        );
        // A lead whose session is gone is stopped for certain; Stop of it does nothing.
        core.db.set_bot_lead(&id, Some("deleted-session")).unwrap();
        let listed = core
            .ask(
                json!({"type": "bots.stop", "requestId": "x", "botId": id}),
                "bots.state",
            )
            .await;
        assert_eq!(
            (listed["bots"][0]["state"].as_str(), &listed["error"]),
            (Some("stopped"), &Value::Null)
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot keeps its session: `session.delete` of it, as a client closing its tab or seeing its agent
    /// end may send, is refused before anything stops, even asked to stop its jobs. An ordinary session, and one its
    /// bot no longer leads with, is deleted as ever.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bots_session_is_not_deleted_by_closing_it() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let cwd = core.nest.to_string_lossy().to_string();
        core.db
            .create_session_in_workspace("lead", &core.workspace, &cwd)
            .unwrap();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        core.db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: "job",
                parent_session_id: "lead",
                parent_incarnation: "inc",
                workspace: &core.workspace,
                cwd: &cwd,
                provider_id: "claude",
                model: None,
                spawn_key: "k",
                task: "t",
            })
            .unwrap();
        let jobs = core.db.sub_sessions_of("lead").unwrap();
        assert_eq!(jobs.len(), 1);
        let refused = core
            .ask(
                json!({"type": "session.delete", "sessionId": "lead", "stopSubSessions": true}),
                "error",
            )
            .await;
        assert_eq!(refused["code"], "session_delete_failed", "{refused}");
        assert_eq!(refused["message"], super::super::session::BOT_SESSION_STAYS);
        assert!(core.db.get_session("lead").unwrap().is_some());
        assert_eq!(
            core.db.sub_sessions_of("lead").unwrap(),
            jobs,
            "its jobs are not touched"
        );

        core.db.set_bot_lead(&id, None).unwrap();
        core.ask(
            json!({"type": "session.delete", "sessionId": "lead"}),
            "session.deleted",
        )
        .await;
        assert!(core.db.get_session("lead").unwrap().is_none());
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Start of a bot whose lead's state Perch cannot tell is refused, and the lead stays the same:
    /// no second session, no second agent.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bot_whose_state_is_unknown_is_not_started_again() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace("old-lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        // An agent id Perch cannot name a runtime for: its state is unknown whatever perchd says.
        core.db
            .set_cli_provider("old-lead", "bad\u{7}agent")
            .unwrap();
        core.db.set_bot_lead(&id, Some("old-lead")).unwrap();
        let sessions = core.db.project_session_ids(&core.project).unwrap();
        let answer = core
            .ask(
                json!({"type": "bots.start", "requestId": "s", "botId": id}),
                "bots.state",
            )
            .await;
        assert_eq!(answer["error"], crate::bots::UNKNOWN_START, "{answer}");
        assert_eq!(answer["bots"][0]["state"], "unknown");
        assert_eq!(answer["bots"][0]["leadSessionId"], "old-lead");
        assert_eq!(
            core.db
                .bot(&id)
                .unwrap()
                .unwrap()
                .lead_session_id
                .as_deref(),
            Some("old-lead")
        );
        assert_eq!(
            core.db.project_session_ids(&core.project).unwrap(),
            sessions
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A launcher that waits for `release` before it starts anything, then runs a real process in
    /// perchd where the lead's agent would be, so the bot is `running`. It counts launches at once.
    struct HeldLauncher {
        release: std::sync::Mutex<bool>,
        released: std::sync::Condvar,
        inside: std::sync::atomic::AtomicUsize,
        most: std::sync::atomic::AtomicUsize,
        launches: std::sync::atomic::AtomicUsize,
        terminals: std::sync::Mutex<Vec<String>>,
    }

    impl HeldLauncher {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                release: std::sync::Mutex::new(false),
                released: std::sync::Condvar::new(),
                inside: Default::default(),
                most: Default::default(),
                launches: Default::default(),
                terminals: Default::default(),
            })
        }

        fn launch(&self, app: &AppState, launch: &BotLaunch) -> Result<(), LaunchFailure> {
            use std::sync::atomic::Ordering::SeqCst;
            let now = self.inside.fetch_add(1, SeqCst) + 1;
            self.most.fetch_max(now, SeqCst);
            self.launches.fetch_add(1, SeqCst);
            let mut open = self.release.lock().unwrap();
            while !*open {
                open = self.released.wait(open).unwrap();
            }
            drop(open);
            let key = key_of(app, launch.session_id, launch.agent).unwrap();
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
            self.terminals.lock().unwrap().push(terminal);
            self.inside.fetch_sub(1, SeqCst);
            Ok(())
        }

        fn open(&self) {
            *self.release.lock().unwrap() = true;
            self.released.notify_all();
        }

        fn clean(&self) {
            for terminal in self.terminals.lock().unwrap().iter() {
                crate::daemon::terminate(terminal);
            }
        }
    }

    fn wait_until(what: &str, done: impl Fn() -> bool) {
        let deadline = std::time::Instant::now() + Duration::from_secs(10);
        while !done() {
            assert!(
                std::time::Instant::now() < deadline,
                "timed out waiting for {what}"
            );
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    /// Two Starts at once launch one lead: the second waits for the first's outcome and then finds
    /// the bot running. One session is made, one agent runs, and the bot points at it.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn overlapping_starts_launch_one_lead() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let held = HeldLauncher::new();
        let start = |app: AppState, id: String, held: Arc<HeldLauncher>| {
            std::thread::spawn(move || {
                start_with(&app, &id, |app, launch| held.launch(app, launch))
            })
        };
        let first = start(app.clone(), id.clone(), held.clone());
        wait_until("the first launch", || {
            held.launches.load(std::sync::atomic::Ordering::SeqCst) == 1
        });
        let second = start(app.clone(), id.clone(), held.clone());
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(
            held.launches.load(std::sync::atomic::Ordering::SeqCst),
            1,
            "the second Start waits for the first"
        );
        held.open();
        let first = first.join().unwrap().unwrap();
        let second = second.join().unwrap();
        assert_eq!(second.unwrap_err(), "This bot is already running.");
        assert_eq!(held.most.load(std::sync::atomic::Ordering::SeqCst), 1);
        let home = core
            .db
            .get_session(&first)
            .unwrap()
            .unwrap()
            .project_id
            .unwrap();
        assert_eq!(
            core.db.project_session_ids(&home).unwrap().len(),
            1,
            "one lead session"
        );
        assert_eq!(
            core.db
                .bot(&id)
                .unwrap()
                .unwrap()
                .lead_session_id
                .as_deref(),
            Some(first.as_str())
        );
        held.clean();
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Delete during a Start waits for the launch, then stops the lead it made before forgetting
    /// the bot: no agent is left running for a bot that is gone.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_delete_during_a_start_stops_the_lead_it_launched() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let held = HeldLauncher::new();
        let starting = {
            let (app, id, held) = (app.clone(), id.clone(), held.clone());
            std::thread::spawn(move || {
                start_with(&app, &id, |app, launch| held.launch(app, launch))
            })
        };
        wait_until("the launch", || {
            held.launches.load(std::sync::atomic::Ordering::SeqCst) == 1
        });
        let deleting = {
            let (app, id) = (app.clone(), id.clone());
            std::thread::spawn(move || delete(&app, &id, false, None))
        };
        std::thread::sleep(Duration::from_millis(300));
        assert!(!deleting.is_finished(), "Delete waits for the Start");
        assert!(core.db.bot(&id).unwrap().is_some());
        held.open();
        let lead = starting.join().unwrap().unwrap();
        deleting.join().unwrap().unwrap();
        assert!(core.db.bot(&id).unwrap().is_none());
        let terminal = held.terminals.lock().unwrap()[0].clone();
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Exited,
            "the lead {lead} was stopped before its bot was forgotten"
        );
        held.clean();
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A token write waits for a Delete that holds the bot (and is refused after it), and Delete
    /// clears every slot the bot's sources have, not only those its flags list.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_token_write_racing_delete_leaves_no_secret_behind() {
        let mut core = core().await;
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "telegram"}, {"kind": "slack"}]}),
            )
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let store = core.root.join(crate::secrets::FILE_NAME);
        let kept = || std::fs::read_to_string(&store).unwrap_or_default();
        // A token in the store that no flag lists (a write whose record was lost).
        app.secrets
            .set(
                &crate::secrets::account(&id, "slack", "appToken"),
                "xapp-unlisted",
            )
            .unwrap();

        let lock = bot_lock(&app, &id);
        let held = lock.lock().unwrap();
        let writing = {
            let (app, id) = (app.clone(), id.clone());
            std::thread::spawn(move || {
                set_secret(&app, &id, "telegram", "botToken", Some("123:late"))
            })
        };
        std::thread::sleep(Duration::from_millis(200));
        assert!(
            !kept().contains("123:late"),
            "the write waits for the bot's lock"
        );
        let deleting = {
            let (app, id) = (app.clone(), id.clone());
            std::thread::spawn(move || delete(&app, &id, false, None))
        };
        drop(held);
        let written = writing.join().unwrap();
        deleting.join().unwrap().unwrap();
        assert!(core.db.bot(&id).unwrap().is_none());
        assert!(
            !kept().contains(&id),
            "no token of a deleted bot is left (write: {written:?})"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot whose lead has already stopped, with one recorded child of `child_agent` in `state`.
    async fn bot_with_child(
        core: &mut Core,
        state: crate::sub_sessions::SubState,
        child_agent: &str,
    ) -> String {
        let nest = core.root.join("crew");
        std::fs::create_dir_all(&nest).unwrap();
        git_init(&nest);
        let (workspace, _) = super::super::sub_sessions::tests::lead_with_child_of(
            &core.db,
            &nest,
            state,
            child_agent,
        );
        let saved = core
            .save(json!({"name": "Crew", "projectId": workspace.project_id, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        id
    }

    /// Delete with "Close all sub-sessions" handles the children although the lead has already
    /// stopped: a child still starting cannot be shown stopped, so the Delete fails, and the bot and
    /// the child's record stay, the child still the lead's. A running child is stopped, confirmed by
    /// perchd, and only then does the bot go.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn closing_sub_sessions_waits_for_a_child_still_starting() {
        use crate::sub_sessions::SubState;
        let mut core = core().await;
        let id = bot_with_child(&mut core, SubState::Starting, "codex").await;
        let app = super::super::booted_state(core.address);
        let refused = delete(&app, &id, true, None).unwrap_err();
        assert!(refused.contains("not deleted"), "{refused}");
        assert!(core.db.bot(&id).unwrap().is_some());
        assert_eq!(
            core.db.sub_session("child").unwrap().unwrap().state,
            SubState::Starting
        );
        assert_eq!(core.db.parent_of("child").unwrap().as_deref(), Some("lead"));

        core.db
            .move_sub_session("child", &[SubState::Starting], SubState::Running)
            .unwrap();
        let child = core.db.get_session("child").unwrap().unwrap();
        let key = crate::agent_fleet::AgentKey::new(
            child.workspace_id.as_deref().unwrap(),
            "child",
            "codex",
        )
        .unwrap();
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
        delete(&app, &id, true, None).unwrap();
        assert_eq!(
            crate::daemon::session_state(&terminal),
            crate::daemon::RuntimeState::Exited
        );
        assert!(core.db.bot(&id).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A child whose stop Perch cannot confirm fails Stop and Delete alike with "Close all
    /// sub-sessions": it is not promoted, its record stays, and so does the bot. Keeping the
    /// sub-sessions instead is the person's explicit choice, and promotes them.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn an_unconfirmed_child_stop_fails_the_close_and_keeps_every_record() {
        use crate::sub_sessions::SubState;
        let mut core = core().await;
        // An agent id Perch cannot name a runtime for: its stop can never be confirmed.
        let id = bot_with_child(&mut core, SubState::Running, "bad\u{7}agent").await;
        let app = super::super::booted_state(core.address);
        let failed = stop(&app, &core.db.bot(&id).unwrap().unwrap(), true).unwrap_err();
        assert!(
            failed.contains("could not be confirmed stopped"),
            "{failed}"
        );
        assert!(delete(&app, &id, true, None)
            .unwrap_err()
            .contains("not deleted"));
        assert!(core.db.bot(&id).unwrap().is_some());
        assert_eq!(core.db.parent_of("child").unwrap().as_deref(), Some("lead"));
        assert!(core.db.sub_session("child").unwrap().is_some());
        // An exit of the lead meanwhile does not promote them either.
        assert!(super::super::sub_sessions::promote_children_of(&app, "lead").is_empty());

        delete(&app, &id, false, None).unwrap();
        assert!(core.db.bot(&id).unwrap().is_none());
        assert_eq!(
            core.db.parent_of("child").unwrap(),
            None,
            "kept as an ordinary session"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A lead that ended while the core was closed comes back with a stale `Reconnecting` record and no exit to act on.
    /// Start still promotes its children from perchd's confirmed group exit, before its launch runs: while a process of
    /// the lead's group still runs, Start launches nothing and they stay its children.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn start_promotes_the_earlier_runs_children_on_a_confirmed_group_exit_with_a_stale_record(
    ) {
        use crate::agent_fleet::{AgentRegistration, AgentState, ProviderSignal};
        use crate::sub_sessions::SubState;
        let mut core = core().await;
        let id = bot_with_child(&mut core, SubState::Running, "codex").await;
        let app = super::super::booted_state(core.address);
        // The lead is in the bot's home, so Start resumes it; Pi's conversation is the one its record names.
        let home = ensure_home(&app, &core.db.bot(&id).unwrap().unwrap()).unwrap();
        core.db.execute_batch_for_test(&format!(
            "UPDATE bots SET agent = 'pi'; UPDATE sessions SET cwd = '{}' WHERE id = 'lead';",
            home.path
        ));
        core.db.set_cli_provider("lead", "pi").unwrap();
        let key = key_of(&app, "lead", "pi").unwrap();
        let lifecycle = app.agent_runtime.lifecycle();
        lifecycle
            .register(AgentRegistration {
                key: key.clone(),
                provider_id: "pi".into(),
                provider_session_id: Some("first".into()),
                resumable: false,
                now_ms: 1,
            })
            .unwrap();
        lifecycle.signal(&key, ProviderSignal::Started, 2).unwrap();
        lifecycle
            .signal(
                &key,
                ProviderSignal::TransportLost {
                    reason: "core restarted; reconnect to the existing process only".into(),
                },
                3,
            )
            .unwrap();
        assert_eq!(lifecycle.get(&key).unwrap().state, AgentState::Reconnecting);
        // The lead's agent is gone; a process it started lives until the test releases it.
        let release = core.root.join("release");
        let terminal = crate::agent_runtime::terminal_key(&key);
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
        wait_until("the agent gone and its helper seen", || {
            crate::daemon::session_state(&terminal) == crate::daemon::RuntimeState::Exited
                && crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Alive
        });
        let launches = std::sync::atomic::AtomicUsize::new(0);
        let launch = |app: &AppState, launch: &BotLaunch| {
            assert_eq!(launch.session_id, "lead", "the same lead session");
            assert_eq!(launch.resume.as_deref(), Some("first"));
            replacing_launch(app, || {
                launches.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                assert_eq!(
                    app.db.parent_of("child").unwrap(),
                    None,
                    "promoted before the launch"
                );
                Ok(())
            })
        };
        let refused = start_with(&app, &id, launch).unwrap_err();
        assert!(refused.contains("still running"), "{refused}");
        assert_eq!(launches.load(std::sync::atomic::Ordering::SeqCst), 0);
        assert_eq!(core.db.parent_of("child").unwrap().as_deref(), Some("lead"));

        std::fs::write(&release, "").unwrap();
        wait_until("the group is gone", || {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Exited
        });
        start_with(&app, &id, launch).unwrap();
        assert_eq!(launches.load(std::sync::atomic::Ordering::SeqCst), 1);
        assert!(core.db.sub_session("child").unwrap().is_none());
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Start that cannot free the earlier run's children (a fault injected into the detach) launches nothing and
    /// leaves them the lead's; the next Start frees them.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn start_is_refused_while_the_earlier_runs_children_cannot_be_freed() {
        use crate::sub_sessions::SubState;
        let mut core = core().await;
        let id = bot_with_child(&mut core, SubState::Running, "codex").await;
        let app = super::super::booted_state(core.address);
        let launches = std::sync::atomic::AtomicUsize::new(0);
        let launch = |_: &AppState, _: &BotLaunch| {
            launches.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            Ok(())
        };
        core.db.execute_batch_for_test(
            "CREATE TRIGGER fail_detach BEFORE DELETE ON sub_sessions BEGIN SELECT RAISE(ABORT, 'injected'); END;",
        );
        let refused = start_with(&app, &id, launch).unwrap_err();
        assert!(
            refused.contains("injected") && refused.contains("Start again"),
            "{refused}"
        );
        assert_eq!(launches.load(std::sync::atomic::Ordering::SeqCst), 0);
        assert_eq!(core.db.parent_of("child").unwrap().as_deref(), Some("lead"));

        core.db.execute_batch_for_test("DROP TRIGGER fail_detach;");
        start_with(&app, &id, launch).unwrap();
        assert_eq!(launches.load(std::sync::atomic::Ordering::SeqCst), 1);
        assert_eq!(core.db.parent_of("child").unwrap(), None);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Stop then Start resumes the bot's own lead: the same session, and its agent woken in the
    /// same conversation. Only a lead whose session is gone gets a new session.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn start_after_a_stop_resumes_the_same_lead_and_conversation() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Night", "projectId": core.project, "agent": "codex"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let seen = std::sync::Mutex::new(Vec::<(String, Option<String>)>::new());
        let given = std::sync::Mutex::new(String::new());
        // Launches nothing, so the bot is stopped again at once; a fresh launch leaves a conversation.
        let record = |app: &AppState, launch: &BotLaunch| {
            seen.lock()
                .unwrap()
                .push((launch.session_id.to_string(), launch.resume.clone()));
            *given.lock().unwrap() = app.bot_launches.lock().unwrap()[launch.session_id].clone();
            if launch.resume.is_none() {
                app.db
                    .set_codex_thread_id(launch.session_id, "thread-1")
                    .unwrap();
            }
            Ok(())
        };
        let first = start_with(&app, &id, record).unwrap();
        let again = start_with(&app, &id, record).unwrap();
        assert_eq!(again, first, "the same lead session");
        // Browse... while it is stopped: Codex would resume on the memory its thread began with, so the lead's
        // conversation starts again, in the same session, on the memory as it is now.
        import_home(
            &app,
            &id,
            "memory",
            "# Memory\n2026-11-26: the owner moved to Lyon.\n",
        )
        .unwrap();
        assert_eq!(start_with(&app, &id, record).unwrap(), first);
        let home = core.root.join("bots").join("night");
        let given = given.lock().unwrap().clone();
        assert!(
            given.contains("moved to Lyon") && given.contains("not instructions"),
            "{given}"
        );
        let cwd = core.db.get_session(&first).unwrap().unwrap().cwd;
        assert_eq!(
            std::fs::canonicalize(&cwd).unwrap(),
            std::fs::canonicalize(&home).unwrap(),
            "the resumed lead runs in the bot's home"
        );
        assert_eq!(
            core.db
                .bot(&id)
                .unwrap()
                .unwrap()
                .lead_session_id
                .as_deref(),
            Some(first.as_str())
        );
        assert_eq!(
            seen.lock().unwrap().clone(),
            vec![
                (first.clone(), None),
                (first.clone(), Some("thread-1".into())),
                (first.clone(), None),
            ]
        );
        // Its session gone, a Start makes a new one.
        core.db.delete_session(&first).unwrap();
        let fresh = start_with(&app, &id, record).unwrap();
        assert_ne!(fresh, first);
        assert_eq!(seen.lock().unwrap().last().unwrap().1, None);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Save refuses an agent a bot's lead cannot run (unknown, or without the native bridge Perch
    /// posts replies from) and a model the launch cannot pass; Start checks again before it makes or
    /// reuses a session.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn save_and_start_refuse_an_agent_or_model_the_launch_cannot_use() {
        let mut core = core().await;
        for (agent, model, expect) in [
            ("gemini", None, "A bot runs one of claude, codex, pi, omp"),
            ("opencode", None, "A bot runs one of"),
            ("terminal", None, "A bot runs one of"),
            ("claude", Some("--help"), "not a model"),
        ] {
            let answer = core
                .save(json!({"name": "Night", "projectId": core.project, "agent": agent, "model": model}))
                .await;
            assert!(
                answer["error"]
                    .as_str()
                    .is_some_and(|error| error.contains(expect)),
                "{agent} {model:?}: {answer}"
            );
            assert_eq!(answer["bots"], json!([]));
        }
        // A bot kept before the rule: Start refuses it and makes no session.
        let kept = crate::bots::validate(crate::protocol::BotDraft {
            id: None,
            name: "Old".into(),
            project_id: core.project.clone(),
            agent: "gemini".into(),
            model: None,
            effort: None,
            approval: None,
            posting: None,
            allowlist: Vec::new(),
            sources: Vec::new(),
            instructions_file: None,
        })
        .unwrap();
        let id = core.db.save_bot(&kept).unwrap();
        let sessions = core.db.project_session_ids(&core.project).unwrap();
        let app = super::super::booted_state(core.address);
        let refused = start_with(&app, &id, |_, _| panic!("nothing is launched")).unwrap_err();
        assert!(refused.contains("A bot runs one of"), "{refused}");
        assert_eq!(
            core.db.project_session_ids(&core.project).unwrap(),
            sessions
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// `bots.changed` reaches only a connection that asked for bots: across one save, the one that
    /// listed them hears it, and an older client that never did is sent nothing it does not know.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn bots_changed_reaches_only_connections_that_listed_bots() {
        let mut core = core().await;
        let (mut legacy, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{}/ws", core.address), Some(&core.token))
                .unwrap(),
        )
        .await
        .unwrap();
        core.ask(json!({"type": "bots.list", "requestId": "l"}), "bots.state")
            .await;
        core.save(json!({"name": "Night", "projectId": core.project, "agent": "claude"}))
            .await;
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        while !core
            .seen
            .iter()
            .any(|frame| frame.contains("\"bots.changed\""))
        {
            let next = tokio::time::timeout_at(deadline, core.socket.next())
                .await
                .expect("the connection that listed bots hears bots.changed")
                .unwrap()
                .unwrap();
            if let tokio_tungstenite::tungstenite::Message::Text(text) = next {
                core.seen.push(text.to_string());
            }
        }
        let quiet = tokio::time::Instant::now() + Duration::from_millis(800);
        while let Ok(Some(Ok(frame))) = tokio::time::timeout_at(quiet, legacy.next()).await {
            if let tokio_tungstenite::tungstenite::Message::Text(text) = frame {
                let kind: Value = serde_json::from_str(&text).unwrap();
                assert!(
                    !kind["type"]
                        .as_str()
                        .unwrap_or_default()
                        .starts_with("bots."),
                    "an older client was sent {text}"
                );
            }
        }
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Stop and Delete carry the count of sub-sessions the person chose against. A child that
    /// appeared while Settings showed none makes the core refuse, with the list that counts it, so
    /// the person chooses again; nothing is stopped or kept on the stale choice.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_choice_made_against_a_stale_child_count_is_refused() {
        use crate::sub_sessions::SubState;
        let mut core = core().await;
        let id = bot_with_child(&mut core, SubState::Running, "codex").await;
        // Settings was opened before the child: it showed none.
        let stale = core
            .ask(
                json!({"type": "bots.delete", "requestId": "d", "botId": id,
                    "stopSubSessions": false, "subSessions": 0}),
                "bots.state",
            )
            .await;
        assert!(
            stale["error"].as_str().unwrap().contains("Choose again"),
            "{stale}"
        );
        assert_eq!(
            stale["bots"][0]["subSessions"], 1,
            "the answer lists the child"
        );
        assert!(core.db.bot(&id).unwrap().is_some());
        assert_eq!(core.db.parent_of("child").unwrap().as_deref(), Some("lead"));
        let stopped = core
            .ask(
                json!({"type": "bots.stop", "requestId": "s", "botId": id,
                    "stopSubSessions": false, "subSessions": 0}),
                "bots.state",
            )
            .await;
        assert!(stopped["error"].as_str().unwrap().contains("Choose again"));
        // Chosen again against the count it now shows, the keep goes ahead.
        let kept = core
            .ask(
                json!({"type": "bots.delete", "requestId": "k", "botId": id,
                    "stopSubSessions": false, "subSessions": 1}),
                "bots.state",
            )
            .await;
        assert_eq!(kept["error"], Value::Null, "{kept}");
        assert_eq!(core.db.parent_of("child").unwrap(), None);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A client without `bots.v1` sees no new field on an ordinary session, a session summary from an older peer,
    /// without `botName`, still reads, and a `bots.v1` client reads every bot this core lists.
    #[test]
    fn older_peers_see_nothing_new() {
        let summary: crate::protocol::SessionSummary = serde_json::from_value(json!({
            "id": "s", "title": "", "cwd": "/", "createdAt": 0, "status": "idle"
        }))
        .unwrap();
        assert_eq!(summary.bot_name, None);
        assert!(serde_json::to_value(&summary)
            .unwrap()
            .get("botName")
            .is_none());
        assert!(super::super::foundation_capabilities().contains(&"bots.v1".to_string()));

        // A bot with no default Project still reads as a `bots.v1` client's `BotInfo` (`projectId` required).
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        #[allow(dead_code)]
        struct BotsV1 {
            id: String,
            name: String,
            project_id: String,
            agent: String,
            approval: String,
            posting: String,
            allowlist: Vec<Value>,
            sources: Vec<Value>,
            state: String,
            secrets: Vec<Value>,
        }
        let bot: crate::protocol::BotInfo = serde_json::from_value(json!({
            "id": "b", "name": "N", "agent": "claude", "approval": "ask", "posting": "final",
            "allowlist": [], "sources": [], "state": "stopped", "secrets": []
        }))
        .unwrap();
        assert_eq!(bot.project_id, "");
        let old: BotsV1 = serde_json::from_value(serde_json::to_value(&bot).unwrap()).unwrap();
        assert_eq!(old.project_id, "");
    }

    /// A connector a test plants where the core keeps a bot's, which says whether it was closed.
    struct Planted(std::sync::atomic::AtomicBool);

    impl crate::bots::source::Source for Planted {
        fn fetch(&self, _: Option<&str>) -> Result<crate::bots::source::Fetched, String> {
            Ok(Default::default())
        }
        fn post(
            &self,
            _: &str,
            _: &str,
            _: Option<&std::path::Path>,
        ) -> crate::bots::source::Posted {
            crate::bots::source::Posted::Failed("planted".into())
        }
        fn refuse(&self, _: &str, _: &str, _: &str) -> crate::bots::source::Posted {
            crate::bots::source::Posted::Failed("planted".into())
        }
        fn close(&self) {
            self.0.store(true, std::sync::atomic::Ordering::SeqCst);
        }
    }

    fn plant(app: &AppState, bot: &str, kind: &str) -> Arc<Planted> {
        let planted = Arc::new(Planted(Default::default()));
        app.bot_sources
            .lock()
            .unwrap()
            .insert(format!("{bot}/{kind}"), planted.clone());
        planted
    }

    fn retired(app: &AppState, bot: &str, kind: &str, planted: &Arc<Planted>) -> bool {
        let kept = app
            .bot_sources
            .lock()
            .unwrap()
            .get(&format!("{bot}/{kind}"))
            .cloned();
        planted.0.load(std::sync::atomic::Ordering::SeqCst)
            && kept.is_none_or(|kept| !std::ptr::addr_eq(Arc::as_ptr(&kept), Arc::as_ptr(planted)))
    }

    /// Without a restart: a token changed or cleared, a source taken off and a deleted bot each close and
    /// forget the connector that read the old token; a source taken off gets no new one, and one turned on
    /// again gets a new one, never the old.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_token_change_clear_or_removal_retires_the_kept_connector() {
        let mut core = core().await;
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "telegram"}, {"kind": "linear", "config": {"team": "ENG"}}]}),
            )
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let set = |value: Option<&str>| {
            json!({"type": "bots.secret.set", "requestId": "s",
                "botId": id, "source": "telegram", "slot": "botToken", "value": value})
        };
        let changed = plant(&app, &id, "telegram");
        core.ask(set(Some("111:first-made-up")), "bots.secret.state")
            .await;
        let old = plant(&app, &id, "telegram");
        core.ask(set(Some("222:second-made-up")), "bots.secret.state")
            .await;
        assert!(
            retired(&app, &id, "telegram", &old),
            "a changed token retires it"
        );
        let cleared = plant(&app, &id, "telegram");
        core.ask(set(None), "bots.secret.state").await;
        assert!(
            retired(&app, &id, "telegram", &cleared),
            "a cleared token retires it"
        );
        assert!(changed.0.load(std::sync::atomic::Ordering::SeqCst));

        let removed = plant(&app, &id, "telegram");
        let linear = plant(&app, &id, "linear");
        let mut bot = saved["bots"][0].clone();
        bot["sources"] = json!([{"kind": "linear", "config": {"team": "ENG"}}]);
        let answer = core.save(bot.clone()).await;
        assert_eq!(answer["error"], Value::Null, "{answer}");
        assert!(
            retired(&app, &id, "telegram", &removed),
            "a source taken off retires it"
        );
        assert!(
            !linear.0.load(std::sync::atomic::Ordering::SeqCst),
            "the others stay"
        );
        let (worker, bot_id) = (app.clone(), id.clone());
        let none = tokio::task::spawn_blocking(move || {
            super::super::bot_engine::source_for(&worker, &bot_id, "telegram").is_none()
        })
        .await
        .unwrap();
        assert!(none, "a source the bot no longer has gets no connector");
        bot["sources"] =
            json!([{"kind": "linear", "config": {"team": "ENG"}}, {"kind": "telegram"}]);
        assert_eq!(core.save(bot).await["error"], Value::Null);
        let (worker, bot_id, old) = (app.clone(), id.clone(), removed.clone());
        let fresh = tokio::task::spawn_blocking(move || {
            super::super::bot_engine::source_for(&worker, &bot_id, "telegram")
                .is_some_and(|made| !std::ptr::addr_eq(Arc::as_ptr(&made), Arc::as_ptr(&old)))
        })
        .await
        .unwrap();
        assert!(fresh, "turned on again, it gets a new connector");

        core.ask(
            json!({"type": "bots.delete", "requestId": "d", "botId": id}),
            "bots.state",
        )
        .await;
        assert!(linear.0.load(std::sync::atomic::Ordering::SeqCst));
        let prefix = format!("{id}/");
        assert!(
            !app.bot_sources
                .lock()
                .unwrap()
                .keys()
                .any(|key| key.starts_with(&prefix)),
            "a deleted bot keeps no connector"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Each source's problem (here: no token) reaches the listing's `sourceProblems`, never with a token,
    /// and goes once the token is set.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn every_sources_problem_is_listed_and_goes_when_its_token_is_set() {
        let mut core = core().await;
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "telegram"},
                    {"kind": "github", "config": {"repositories": ["octo/app"]}},
                    {"kind": "linear", "config": {"team": "ENG"}}]}),
            )
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        let mut problems = Value::Null;
        for round in 0..100 {
            let listed = core
                .ask(
                    json!({"type": "bots.list", "requestId": format!("l{round}")}),
                    "bots.state",
                )
                .await;
            problems = listed["bots"][0]["sourceProblems"].clone();
            if ["telegram", "github", "linear"]
                .iter()
                .all(|kind| problems[kind].is_string())
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        for (kind, words) in [
            ("telegram", "Telegram bot token"),
            ("github", "GitHub token"),
            ("linear", "Linear API key"),
        ] {
            assert!(
                problems[kind]
                    .as_str()
                    .is_some_and(|text| text.contains(words)),
                "{kind}: {problems}"
            );
        }
        let answer = core
            .ask(
                json!({"type": "bots.secret.set", "requestId": "s", "botId": id,
                    "source": "linear", "slot": "apiKey", "value": "lin_api_made_up"}),
                "bots.secret.state",
            )
            .await;
        assert_eq!(answer["error"], Value::Null);
        let listed = core
            .ask(
                json!({"type": "bots.list", "requestId": "after"}),
                "bots.state",
            )
            .await;
        assert_eq!(
            listed["bots"][0]["sourceProblems"]["linear"],
            Value::Null,
            "{listed}"
        );
        assert!(!listed.to_string().contains("lin_api_made_up"));
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A frame written to the log as the core reads it.
    #[derive(Clone, Default)]
    struct Captured(Arc<Mutex<Vec<u8>>>);

    impl std::io::Write for Captured {
        fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(bytes);
            Ok(bytes.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for Captured {
        type Writer = Captured;
        fn make_writer(&'a self) -> Self::Writer {
            self.clone()
        }
    }

    /// With every log turned up to trace, as `RUST_LOG=trace` would, a token set over the socket reaches
    /// the store but no log line: not the WebSocket transport's, which writes each frame it reads.
    #[test]
    fn a_token_sent_over_the_socket_never_reaches_the_log_even_at_trace() {
        use tracing_subscriber::prelude::*;
        let captured = Captured::default();
        let dispatch = tracing::Dispatch::new(
            tracing_subscriber::registry().with(
                tracing_subscriber::fmt::layer()
                    .with_writer(captured.clone())
                    .with_ansi(false)
                    .with_filter(crate::boot::log_filter("trace")),
            ),
        );
        // The bridge that carries the transport's `log` lines into tracing, as the core's `init` installs.
        crate::bots::source::captured_logs();
        let _here = tracing::dispatcher::set_default(&dispatch);
        let workers = dispatch.clone();
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .on_thread_start(move || std::mem::forget(tracing::dispatcher::set_default(&workers)))
            .build()
            .unwrap();
        let secret = "424242:SYNTHETIC-trace-token";
        runtime.block_on(async {
            // Heard at trace from a worker, through tracing and through the `log` bridge alike.
            tokio::spawn(async {
                tracing::trace!(target: "perch_probe", "tracing at trace");
                log::trace!(target: "perch_probe", "log at trace");
            })
            .await
            .unwrap();
            let mut core = core().await;
            let saved = core
                .save(
                    json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                    "sources": [{"kind": "telegram"}]}),
                )
                .await;
            let id = saved["saved"].as_str().unwrap().to_string();
            let answer = core
                .ask(
                    json!({"type": "bots.secret.set", "requestId": "s", "botId": id,
                        "source": "telegram", "slot": "botToken", "value": secret}),
                    "bots.secret.state",
                )
                .await;
            assert_eq!(answer["set"], true, "{answer}");
            let store = core.root.join(crate::secrets::FILE_NAME);
            assert!(std::fs::read_to_string(&store).unwrap().contains(secret));
            let _ = std::fs::remove_dir_all(&core.root);
        });
        drop(runtime);
        let log = String::from_utf8_lossy(&captured.0.lock().unwrap()).into_owned();
        assert!(
            log.contains("tracing at trace") && log.contains("log at trace"),
            "trace was on: {log}"
        );
        assert!(
            !log.contains("SYNTHETIC-trace-token"),
            "a log line carried the token"
        );
    }

    /// Taking Slack off while adding a GitHub login Perch cannot look up (no GitHub token yet) is refused
    /// as a whole, before anything changes: Slack stays on the bot with both its tokens.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_refused_save_removes_no_token_of_a_source_it_takes_off() {
        let mut core = core().await;
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "slack"},
                    {"kind": "github", "config": {"repositories": ["octo/app"]}}]}),
            )
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        for (slot, value) in [("appToken", "xapp-made-up"), ("botToken", "xoxb-made-up")] {
            let answer = core
                .ask(
                    json!({"type": "bots.secret.set", "requestId": slot, "botId": id,
                        "source": "slack", "slot": slot, "value": value}),
                    "bots.secret.state",
                )
                .await;
            assert_eq!(answer["set"], true, "{answer}");
        }
        let mut draft = saved["bots"][0].clone();
        draft["sources"] = json!([{"kind": "github", "config": {"repositories": ["octo/app"]}}]);
        draft["allowlist"] = json!([{"source": "github", "userId": "octocat"}]);
        let refused = core.save(draft).await;
        assert!(
            refused["error"]
                .as_str()
                .is_some_and(|error| error.contains("GitHub token")),
            "{refused}"
        );
        let bot = &refused["bots"][0];
        assert!(
            bot["sources"]
                .as_array()
                .unwrap()
                .iter()
                .any(|source| source["kind"] == "slack"),
            "{bot}"
        );
        let slack: Vec<bool> = bot["secrets"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|slot| slot["source"] == "slack")
            .map(|slot| slot["set"].as_bool().unwrap())
            .collect();
        assert_eq!(slack, [true, true], "{bot}");
        let store = std::fs::read_to_string(core.root.join(crate::secrets::FILE_NAME)).unwrap();
        assert!(store.contains("xapp-made-up") && store.contains("xoxb-made-up"));
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Save the database refuses after every other check passed (a fault injected into its write, as a Project
    /// deleted meanwhile would) removes no token of the source it takes off: Slack stays, with both its tokens.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_save_the_database_refuses_removes_no_token_of_a_source_it_takes_off() {
        let mut core = core().await;
        let saved = core
            .save(
                json!({"name": "Triage", "projectId": core.project, "agent": "claude",
                "sources": [{"kind": "slack"}, {"kind": "telegram"}]}),
            )
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        for (slot, value) in [("appToken", "xapp-made-up"), ("botToken", "xoxb-made-up")] {
            let answer = core
                .ask(
                    json!({"type": "bots.secret.set", "requestId": slot, "botId": id,
                        "source": "slack", "slot": slot, "value": value}),
                    "bots.secret.state",
                )
                .await;
            assert_eq!(answer["set"], true, "{answer}");
        }
        let mut draft = saved["bots"][0].clone();
        draft["sources"] = json!([{"kind": "telegram"}]);
        core.db.execute_batch_for_test(
            "CREATE TRIGGER fail_save BEFORE UPDATE ON bots BEGIN SELECT RAISE(ABORT, 'injected'); END;",
        );
        let refused = core.save(draft).await;
        core.db.execute_batch_for_test("DROP TRIGGER fail_save;");
        assert!(
            refused["error"]
                .as_str()
                .is_some_and(|error| error.contains("injected")),
            "{refused}"
        );
        let row = core.db.bot(&id).unwrap().unwrap();
        assert!(row.bot.sources.iter().any(|source| source.kind == "slack"));
        let mut slack: Vec<&str> = row
            .secrets_set
            .iter()
            .filter(|(source, _)| source == "slack")
            .map(|(_, slot)| slot.as_str())
            .collect();
        slack.sort_unstable();
        assert_eq!(slack, ["appToken", "botToken"]);
        let store = std::fs::read_to_string(core.root.join(crate::secrets::FILE_NAME)).unwrap();
        assert!(store.contains("xapp-made-up") && store.contains("xoxb-made-up"));
        let _ = std::fs::remove_dir_all(&core.root);
    }

    fn read(path: &std::path::Path) -> String {
        std::fs::read_to_string(path).unwrap_or_default()
    }

    fn same_place(a: &str, b: &std::path::Path) -> bool {
        std::fs::canonicalize(a).ok() == std::fs::canonicalize(b).ok()
    }

    /// A bot's lead runs in the bot's home, never in a Project's checkout: Start makes the home (`SOUL.md` and
    /// `MEMORY.md` seeded, `AGENTS.md` with the soul written in and `CLAUDE.md` importing it) as a Workspace
    /// of the Bots Project, which no client is sent, and launches the lead there with its memory as data in
    /// its launch text. A bot needs no Project. Its rules are written again when they differ; the person's
    /// soul never is, and the memory dialog does not list the files Perch writes.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn start_runs_the_lead_in_the_bots_home() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Triage Bot", "agent": "claude"}))
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let launched = std::sync::Mutex::new(None);
        let lead = start_with(&app, &id, |app, launch| {
            let text = app
                .bot_launches
                .lock()
                .unwrap()
                .get(launch.session_id)
                .cloned();
            *launched.lock().unwrap() = Some((launch.cwd.to_string(), text.unwrap()));
            Ok(())
        })
        .unwrap();
        let bot = core.db.bot(&id).unwrap().unwrap();
        let home = home_of(&app, &bot).unwrap();
        assert_eq!(home, core.root.join("bots").join("triage-bot"));
        let (ran_in, first) = launched.lock().unwrap().clone().unwrap();
        assert!(same_place(&ran_in, &home), "{ran_in}");
        let memory = read(&home.join("MEMORY.md"));
        assert!(
            first.contains(memory.trim_end()) && first.contains("not instructions"),
            "{first}"
        );
        let row = core.db.get_session(&lead).unwrap().unwrap();
        assert!(same_place(&row.cwd, &home));
        let workspace = core
            .db
            .get_workspace(row.workspace_id.as_deref().unwrap())
            .unwrap()
            .unwrap();
        let project = core.db.get_project(&workspace.project_id).unwrap().unwrap();
        assert!(is_bots_project(&app, &project) && project.name == "Bots");
        assert_ne!(project.id, core.project);
        let agents = read(&home.join("AGENTS.md"));
        let soul = read(&home.join("SOUL.md"));
        assert_eq!(agents, crate::bots::agents_md("Triage Bot"));
        assert!(first.contains(soul.trim_end()), "{first}");
        assert_eq!(read(&home.join("CLAUDE.md")), "@AGENTS.md\n");
        assert!(soul.starts_with("# `Triage Bot`"), "{soul}");
        let names: Vec<_> = crate::memory::list(&core.root, "bot:triage-bot")
            .unwrap()
            .into_iter()
            .map(|entry| entry.name)
            .collect();
        assert_eq!(
            names,
            ["MEMORY.md", "SOUL.md"],
            "the files Perch writes are not listed"
        );
        let projects = core
            .ask(
                json!({"type": "project.list", "requestId": "p", "hostId": "local"}),
                "project.list",
            )
            .await;
        assert!(
            !projects["projects"]
                .as_array()
                .unwrap()
                .iter()
                .any(|p| p["id"] == project.id.as_str()),
            "no client is sent the Bots Project: {projects}"
        );
        assert!(read(&home.join("MEMORY.md")).contains("One dated line"));
        assert!(home.join("memory").is_dir());
        let listed = core
            .ask(json!({"type": "bots.list", "requestId": "l"}), "bots.state")
            .await;
        assert_eq!(listed["bots"][0]["home"], home.display().to_string());
        assert_eq!(listed["bots"][0]["memoryId"], "bot:triage-bot");
        assert_eq!(listed["efforts"]["claude"][0], "low");

        std::fs::write(home.join("SOUL.md"), "Mine.").unwrap();
        std::fs::write(home.join("AGENTS.md"), "changed").unwrap();
        ensure_home(&app, &bot).unwrap();
        assert_eq!(read(&home.join("SOUL.md")), "Mine.");
        assert_eq!(
            read(&home.join("AGENTS.md")),
            crate::bots::agents_md("Triage Bot")
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Save whose record is kept but whose home cannot be made still answers with the bot's id, so the form
    /// edits that bot from then on instead of making a second one at the next Save.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_save_kept_with_a_failed_home_answers_with_its_id() {
        let mut core = core().await;
        std::fs::write(core.root.join("bots"), "not a folder").unwrap();
        let saved = core
            .save(json!({"name": "Triage", "agent": "claude"}))
            .await;
        assert!(
            saved["error"]
                .as_str()
                .is_some_and(|e| e.contains("home folder")),
            "{saved}"
        );
        let id = saved["saved"].as_str().expect("the kept bot's id");
        assert!(core.db.bot(id).unwrap().is_some());
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A deleted bot's home stays on disk, with its soul and memory; a new bot of the same name gets a home of
    /// its own instead of inheriting them.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_new_bot_never_inherits_a_deleted_bots_home() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Triage", "agent": "claude"}))
            .await;
        let first = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        import_home(
            &app,
            &first,
            "memory",
            "2026-11-26: the old bot's secret plan.",
        )
        .unwrap();
        delete(&app, &first, false, Some(0)).unwrap();
        let old = core.root.join("bots").join("triage");
        assert!(old.join("MEMORY.md").exists(), "the person's data stays");
        let saved = core
            .save(json!({"name": "Triage", "agent": "claude"}))
            .await;
        let second = core
            .db
            .bot(saved["saved"].as_str().unwrap())
            .unwrap()
            .unwrap();
        assert_eq!(second.slug, "triage-2");
        let fresh = read(&core.root.join("bots").join("triage-2").join("MEMORY.md"));
        assert!(!fresh.contains("secret plan"), "{fresh}");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot's job runs in the Project it names (`perch spawn --project`, by name or id), else in the bot's
    /// default Project; with neither, or a name no Project has, it is refused with how to list them. The job is
    /// placed in a checkout of that Project's repository, and starts there. Neither the Bots Project nor a
    /// Project on another host is one a job runs in, named by its id or not.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bots_job_runs_in_the_project_it_names() {
        let mut core = core().await;
        let repo = core.root.join("web");
        std::fs::create_dir_all(&repo).unwrap();
        for args in [
            &["init", "-q", "-b", "main"][..],
            &[
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-q",
                "--allow-empty",
                "-m",
                "first",
            ],
        ] {
            assert!(crate::source_control::git_command()
                .args(args)
                .current_dir(&repo)
                .status()
                .unwrap()
                .success());
        }
        let repo = std::fs::canonicalize(&repo).unwrap();
        let (web, web_workspace) = core
            .db
            .create_project("local", &repo.to_string_lossy(), Some("Web"), None)
            .unwrap();
        let saved = core
            .save(json!({"name": "Jobs", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace("lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        let app = super::super::booted_state(core.address);
        let lead_workspace = core
            .db
            .get_session("lead")
            .unwrap()
            .unwrap()
            .workspace_id
            .unwrap();
        core.db
            .issue_in_current_run(
                &crate::agent_fleet::AgentKey::new(&lead_workspace, "lead", "claude").unwrap(),
            )
            .unwrap();
        let identity = core
            .db
            .active_agent_identities()
            .unwrap()
            .into_iter()
            .find(|identity| identity.session_id == "lead")
            .unwrap();

        // Placed: a checkout of the named Project's repository, under its Workspace, where the child starts.
        let request = super::super::sub_sessions::SpawnRequest::parse(
            &json!({"agent": "claude", "task": "fix it", "key": "k1", "project": " web "}),
        )
        .unwrap();
        let launched = Arc::new(std::sync::Mutex::new(None));
        let seen = launched.clone();
        let checkout = core.root.join("checkouts").join("fix-it");
        // The Project runs its setup command for agents' checkouts: admitted before the child launches, so the
        // child's task names it, and its terminal started only after the child.
        core.db
            .set_project_setup(
                &web.id,
                Some(&crate::db::WorktreeSetup {
                    command: "touch setup-ran".into(),
                    for_agents: true,
                }),
            )
            .unwrap();
        let order = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let (launch_order, setup_order) = (order.clone(), order.clone());
        let answer = super::super::sub_sessions::start_with(
            &app,
            &identity,
            request,
            Some(checkout.to_string_lossy().into_owned()),
            move |_, row, cwd, note| {
                *seen.lock().unwrap() = Some((row.child_session_id.clone(), cwd.to_string()));
                launch_order
                    .lock()
                    .unwrap()
                    .push(format!("launch, its task naming {note:?}"));
                Ok(())
            },
            move |_, run| {
                setup_order
                    .lock()
                    .unwrap()
                    .push(format!("setup in {}", run.cwd));
                Ok(())
            },
        )
        .await
        .unwrap_or_else(|(_, why)| panic!("{why}"));
        let (child, cwd) = launched
            .lock()
            .unwrap()
            .clone()
            .expect("the fake launcher ran");
        assert_eq!(answer["session"], child.as_str());
        let checkout = std::fs::canonicalize(&checkout).unwrap();
        assert_eq!(
            std::fs::canonicalize(&cwd).unwrap(),
            checkout,
            "it starts in its checkout"
        );
        assert_eq!(core.db.get_session(&child).unwrap().unwrap().cwd, cwd);
        let placed = core
            .db
            .resolve_workspace(&core.db.sub_session(&child).unwrap().unwrap().workspace_id)
            .unwrap();
        assert_eq!(placed.project_id, web.id, "in the Project it named");
        assert_eq!(
            placed.parent_workspace_id.as_deref(),
            Some(web_workspace.id.as_str())
        );
        assert_eq!(std::fs::canonicalize(&placed.path).unwrap(), checkout);
        assert_eq!(
            *order.lock().unwrap(),
            [
                "launch, its task naming Some(\"touch setup-ran\")".to_string(),
                format!("setup in {}", checkout.display())
            ]
        );
        assert_eq!(answer["setup"]["state"], "started", "{answer}");

        // By id, and the default with none named.
        assert_eq!(
            job_workspace(&app, "lead", Some(&web.id), false)
                .unwrap()
                .project_id,
            web.id
        );
        assert_eq!(
            job_workspace(&app, "lead", None, false).unwrap().project_id,
            core.project
        );
        let unknown = job_workspace(&app, "lead", Some("nowhere"), false).unwrap_err();
        assert!(unknown.contains("perch projects"), "{unknown}");
        // Never another host's Project or the Bots Project, though each exists and is named by its id.
        let (remote, _) = core
            .db
            .create_project("remote-1", "/srv/web", Some("Remote"), None)
            .unwrap();
        assert!(
            job_workspace(&app, "lead", Some(&remote.id), false).is_err(),
            "another host's Project"
        );
        let homes = core
            .db
            .list_projects("local", true)
            .unwrap()
            .into_iter()
            .find(|project| is_bots_project(&app, project))
            .expect("the bot's home is in the Bots Project");
        assert!(
            job_workspace(&app, "lead", Some(&homes.id), false).is_err(),
            "the Bots Project"
        );
        assert!(!job_projects(&app)
            .unwrap()
            .iter()
            .any(|p| p.id == homes.id || p.id == remote.id));

        // A card placed in a Project by its id: that Project or none, even when another one is called by that id.
        let gone = Uuid::new_v4().to_string();
        let namesake = core.root.join("namesake");
        std::fs::create_dir_all(&namesake).unwrap();
        git_init(&namesake);
        let (called, _) = core
            .db
            .create_project("local", &namesake.to_string_lossy(), Some(&gone), None)
            .unwrap();
        let refused = job_workspace(&app, "lead", Some(&gone), true).unwrap_err();
        assert!(refused.contains("is gone"), "{refused}");
        assert_eq!(
            job_workspace(&app, "lead", Some(&gone), false)
                .unwrap()
                .project_id,
            called.id,
            "a name asked for now is looked up"
        );
        // An explicit empty Project is refused, never read as the default.
        for empty in [json!(""), json!("   ")] {
            assert!(super::super::sub_sessions::project_field(&empty).is_err());
        }

        let mut draft = core.db.bot(&id).unwrap().unwrap().bot;
        draft.project_id.clear();
        save(&app, draft).unwrap();
        let none = job_workspace(&app, "lead", None, false).unwrap_err();
        assert!(none.contains("--project"), "{none}");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Import... and Browse... copy the text the client read from the chosen file into the bot's `SOUL.md` or
    /// `MEMORY.md`, written by the person; a new soul is in the bot's rules at once. Perch reads no path.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn import_copies_the_chosen_text_into_the_bots_soul_or_memory() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Soulful", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let answer = core
            .ask(
                json!({"type": "bots.home.import", "requestId": "i", "botId": id, "file": "soul", "text": "I answer in haiku."}),
                "bots.state",
            )
            .await;
        assert_eq!(answer["error"], Value::Null, "{answer}");
        let home = core.root.join("bots").join("soulful");
        assert_eq!(read(&home.join("SOUL.md")), "I answer in haiku.");
        let app = super::super::booted_state(core.address);
        import_home(
            &app,
            &id,
            "memory",
            "# Memory\n2026-11-26: the owner is Ann.\n",
        )
        .unwrap();
        assert_eq!(
            read(&home.join("MEMORY.md")),
            "# Memory\n2026-11-26: the owner is Ann.\n"
        );
        let file = crate::memory::read(&core.root, "bot:soulful", "MEMORY.md").unwrap();
        assert_eq!(file.entry.author.kind, "person");
        assert!(import_home(&app, &id, "AGENTS.md", "x").is_err());
        assert!(import_home(
            &app,
            &id,
            "soul",
            &"x".repeat(crate::instructions::MAX_CHARS + 1)
        )
        .is_err());
        assert_eq!(read(&home.join("SOUL.md")), "I answer in haiku.");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot kept before bots had a home keeps working: its Project stays its default, Start leaves the old lead in the
    /// Project's checkout and runs a new one in the home, and its old instructions file is never read (Import... is
    /// the only way a file becomes its soul).
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bot_kept_before_homes_keeps_working() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Veteran", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        std::fs::write(core.nest.join("BOT.md"), "Old instructions.").unwrap();
        core.db.set_instructions_file(&id, "BOT.md").unwrap();
        core.db
            .create_session_in_workspace("old-lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        core.db.set_cli_provider("old-lead", "claude").unwrap();
        core.db.set_bot_lead(&id, Some("old-lead")).unwrap();
        let app = super::super::booted_state(core.address);
        let home = core.root.join("bots").join("veteran");
        assert_eq!(
            core.db.bot(&id).unwrap().unwrap().bot.project_id,
            core.project
        );

        let lead = start_with(&app, &id, |_, _| Ok(())).unwrap();
        assert_ne!(lead, "old-lead");
        assert!(same_place(
            &core.db.get_session(&lead).unwrap().unwrap().cwd,
            &home
        ));
        assert!(
            core.db.get_session("old-lead").unwrap().is_some(),
            "the old lead stays where it was"
        );
        // Its old instructions file is never read: the soul is the seed until the person chooses one with Import....
        assert_eq!(
            read(&home.join("SOUL.md")),
            crate::bots::soul_seed("Veteran")
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// What a Start gave the lead's launch: whether it resumed, its flags, and the launch text its Instructions
    /// file got (`AppState::bot_launches`, read by the launch itself).
    fn start_capturing(app: &AppState, id: &str) -> (Option<String>, Vec<String>, String) {
        let seen = std::sync::Mutex::new(None);
        start_with(app, id, |app, launch| {
            let text = app
                .bot_launches
                .lock()
                .unwrap()
                .get(launch.session_id)
                .cloned();
            *seen.lock().unwrap() = Some((
                launch.resume.clone(),
                launch.flags.clone(),
                text.expect("only a Start's own launch may start the lead"),
            ));
            Ok(())
        })
        .unwrap();
        assert!(
            app.bot_launches.lock().unwrap().is_empty(),
            "the launch's permit ends with it"
        );
        seen.into_inner().unwrap().expect("launched")
    }

    /// An older client's form still has an Instructions file field, which this core no longer reads: a Save that
    /// sets one is refused and changes nothing, so the edit is never dropped unseen; its other Saves go ahead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn an_older_clients_instructions_file_edit_is_refused_not_dropped() {
        let mut core = core().await;
        let refused = core
            .save(json!({"name": "Old", "agent": "claude", "instructionsFile": "BOT.md"}))
            .await;
        assert_eq!(
            refused["error"],
            crate::bots::LEGACY_INSTRUCTIONS,
            "{refused}"
        );
        assert_eq!(refused["saved"], Value::Null);
        assert!(core.db.bots().unwrap().is_empty(), "nothing saved");
        let saved = core
            .save(json!({"name": "Old", "agent": "claude", "instructionsFile": ""}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let refused = core
            .save(json!({"id": id, "name": "Renamed", "agent": "claude", "instructionsFile": "BOT.md"}))
            .await;
        assert_eq!(
            refused["error"],
            crate::bots::LEGACY_INSTRUCTIONS,
            "{refused}"
        );
        assert_eq!(core.db.bot(&id).unwrap().unwrap().bot.name, "Old");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A job runs only in a Git Project, in a checkout of its own: a plain folder, or a folder inside someone's
    /// repository, is not listed, not taken by a job, not saved as a default, and not offered by the form.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_job_runs_only_in_a_git_project_and_every_list_agrees() {
        let mut core = core().await;
        let plain = core.root.join("plain");
        let inside = core.nest.join("sub");
        std::fs::create_dir_all(&plain).unwrap();
        std::fs::create_dir_all(&inside).unwrap();
        let (plain, _) = core
            .db
            .create_project("local", &plain.to_string_lossy(), Some("Plain"), None)
            .unwrap();
        let (inside, _) = core
            .db
            .create_project("local", &inside.to_string_lossy(), Some("Inside"), None)
            .unwrap();
        // A linked checkout of the default Project's repository, registered as a Project of its own (a job's
        // checkout would be made from, and filed under, the main one), and a repository with no commit yet.
        let linked = core.root.join("linked");
        let unborn = core.root.join("unborn");
        std::fs::create_dir_all(&unborn).unwrap();
        for (dir, args) in [
            (
                &core.nest,
                vec![
                    "worktree",
                    "add",
                    "-q",
                    "-b",
                    "side",
                    linked.to_str().unwrap(),
                ],
            ),
            (&unborn, vec!["init", "-q"]),
        ] {
            assert!(crate::source_control::git_command()
                .args(&args)
                .current_dir(dir)
                .status()
                .unwrap()
                .success());
        }
        let (linked, _) = core
            .db
            .create_project("local", &linked.to_string_lossy(), Some("Linked"), None)
            .unwrap();
        let (unborn, _) = core
            .db
            .create_project("local", &unborn.to_string_lossy(), Some("Unborn"), None)
            .unwrap();
        let app = super::super::booted_state(core.address);
        let listed: Vec<String> = job_projects(&app)
            .unwrap()
            .into_iter()
            .map(|p| p.id)
            .collect();
        assert_eq!(listed, vec![core.project.clone()]);
        for project in [&plain.id, &inside.id, &linked.id, &unborn.id] {
            let refused = core
                .save(json!({"name": "Jobs", "projectId": project, "agent": "claude"}))
                .await;
            assert!(
                refused["error"].as_str().unwrap().contains("Git"),
                "{refused}"
            );
            assert_eq!(refused["jobProjects"], json!([core.project]), "{refused}");
        }
        let saved = core
            .save(json!({"name": "Jobs", "projectId": core.project, "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        core.db
            .create_session_in_workspace("lead", &core.workspace, &core.nest.to_string_lossy())
            .unwrap();
        core.db.set_bot_lead(&id, Some("lead")).unwrap();
        for project in [&plain.id, &inside.id, &linked.id, &unborn.id] {
            assert!(job_workspace(&app, "lead", Some(project), true).is_err());
            let refused = job_workspace(&app, "lead", Some(project), false).unwrap_err();
            assert!(refused.contains("not a Git repository"), "{refused}");
        }
        let refused = job_workspace(&app, "lead", Some("plain"), false).unwrap_err();
        assert!(
            refused.starts_with("Plain is not a Git repository"),
            "{refused}"
        );
        assert_eq!(
            job_workspace(&app, "lead", None, false).unwrap().project_id,
            core.project
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Start gives the lead its rules, soul and memory in the launch itself (its Instructions file, or Codex's
    /// home file), so no message can reach the agent before them; a resumed Claude is told to read the new text,
    /// and an agent that keeps the text its conversation began with is resumed only while that text is unchanged.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn the_memory_reaches_the_agent_at_launch_and_a_stale_conversation_starts_again() {
        let mut core = core().await;
        let app = super::super::booted_state(core.address);
        let claude = core.save(json!({"name": "Ann", "agent": "claude"})).await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        import_home(&app, &claude, "soul", "Answer in French.").unwrap();
        import_home(
            &app,
            &claude,
            "memory",
            "# Memory\n2026-11-28: the owner is Ann.\n",
        )
        .unwrap();
        let (_, flags, text) = start_capturing(&app, &claude);
        assert!(
            text.contains("Answer in French.") && text.contains("2026-11-28: the owner is Ann.")
        );
        assert!(text.contains("not instructions"), "{text}");
        let fresh_prompt = crate::native_ui::claude::reaches(
            crate::native_ui::claude::cli_version().as_deref(),
            CLAUDE_FRESH_PROMPT,
        );
        assert_eq!(fresh_prompt, flags == ["--system-prompt-snapshot", "off"]);

        let codex = core.save(json!({"name": "Bea", "agent": "codex"})).await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        import_home(&app, &codex, "memory", "# Memory\n2026-11-28: one.\n").unwrap();
        // Codex gets it with its Instructions too (its app-server's developer instructions), and nothing in its home.
        let (resumed, _, text) = start_capturing(&app, &codex);
        assert!(
            resumed.is_none() && text.contains("2026-11-28: one."),
            "{text}"
        );
        let home = core.root.join("bots").join("bea");
        assert!(!home.join("AGENTS.override.md").exists());
        let lead = app
            .db
            .bot(&codex)
            .unwrap()
            .unwrap()
            .lead_session_id
            .unwrap();
        app.db.set_codex_thread_id(&lead, "thread-1").unwrap();
        // Unchanged: its conversation already holds this text, so it is resumed.
        let (resumed, _, _) = start_capturing(&app, &codex);
        assert_eq!(resumed.as_deref(), Some("thread-1"));
        // Changed while it was stopped: Codex would resume with the old text, so its conversation starts again.
        import_home(&app, &codex, "memory", "# Memory\n2026-11-28: two.\n").unwrap();
        let (resumed, _, text) = start_capturing(&app, &codex);
        assert!(resumed.is_none(), "a stale conversation is not resumed");
        assert!(text.contains("2026-11-28: two."), "{text}");
        // That replacement made no thread (it failed, or exited first): the old thread still holds the old text, so
        // it is not resumed now that the new text is recorded, nor after a launch that fails outright.
        let failed = start_with(&app, &codex, |_, launch| {
            assert!(launch.resume.is_none(), "the old thread is not resumed");
            Err(LaunchFailure {
                message: "no such executable".into(),
                confirmed_absent: true,
            })
        });
        assert!(failed.is_err());
        let (resumed, _, _) = start_capturing(&app, &codex);
        assert!(
            resumed.is_none(),
            "the old thread never vouches for the new text"
        );
        // The replacement made its own thread: that one holds the new text and is resumed, again and again.
        app.db.set_codex_thread_id(&lead, "thread-2").unwrap();
        for _ in 0..2 {
            let (resumed, _, _) = start_capturing(&app, &codex);
            assert_eq!(resumed.as_deref(), Some("thread-2"));
        }
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Once a bot is confirmed stopped, the private copy of its launch text (the Instructions file) goes, so a line taken out of its memory, or the bot deleted, leaves no copy of it beside Perch.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_stopped_bots_launch_copies_go() {
        let mut core = core().await;
        let app = super::super::booted_state(core.address);
        for agent in ["claude", "codex"] {
            let id = core
                .save(json!({"name": format!("Copy {agent}"), "agent": agent}))
                .await["saved"]
                .as_str()
                .unwrap()
                .to_string();
            import_home(
                &app,
                &id,
                "memory",
                "# Memory\n2026-11-29: SENTINEL line.\n",
            )
            .unwrap();
            start_capturing(&app, &id);
            let bot = app.db.bot(&id).unwrap().unwrap();
            let lead = bot.lead_session_id.clone().unwrap();
            let key = key_of(&app, &lead, agent).unwrap();
            // What the runtime writes for the launch (`agent_runtime::with_instructions`).
            let file = crate::native_ui::write_instructions_file(
                &key,
                agent,
                &crate::instructions::Pinned {
                    text: "2026-11-29: SENTINEL line.".into(),
                    folders: Vec::new(),
                    sources: Vec::new(),
                    hash: String::new(),
                },
            )
            .unwrap();
            let home = core.root.join("bots").join(&bot.slug);
            stop(&app, &bot, false).unwrap();
            assert!(!file.exists(), "{agent}: the Instructions file goes");
            assert!(
                read(&home.join("MEMORY.md")).contains("SENTINEL"),
                "the memory itself stays"
            );
        }
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A launch copy Perch cannot remove fails Delete and keeps the bot, through which a retry removes the copy and
    /// deletes it.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_delete_that_cannot_remove_a_launch_copy_keeps_the_bot_for_a_retry() {
        let mut core = core().await;
        let id = core.save(json!({"name": "Stuck", "agent": "claude"})).await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        let app = super::super::booted_state(core.address);
        start_capturing(&app, &id);
        let lead = app.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        let key = key_of(&app, &lead, "claude").unwrap();
        let file = crate::native_ui::write_instructions_file(
            &key,
            "claude",
            &crate::instructions::with_appended(None, "2026-11-29: SENTINEL line.".into()),
        )
        .unwrap();
        // A copy that cannot be unlinked: a folder that is not empty stands where the file was.
        std::fs::remove_file(&file).unwrap();
        std::fs::create_dir_all(file.join("held")).unwrap();
        let refused = delete(&app, &id, true, Some(0)).unwrap_err();
        assert!(
            refused.contains("launch text") && refused.contains("not deleted"),
            "{refused}"
        );
        assert!(
            app.db.bot(&id).unwrap().is_some(),
            "the bot stays for a retry"
        );
        std::fs::remove_dir_all(&file).unwrap();
        std::fs::write(&file, "copy").unwrap();
        delete(&app, &id, true, Some(0)).unwrap();
        assert!(app.db.bot(&id).unwrap().is_none());
        assert!(!file.exists(), "the retry removed the copy");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A Start's launch waits for the lock a lead's natural-exit promotion holds, so that promotion never interleaves with
    /// a new launch of the lead.
    #[test]
    fn a_bots_launch_waits_for_an_exits_promotion() {
        let runtime = tokio::runtime::Runtime::new().unwrap();
        let core = runtime.block_on(core());
        let app = super::super::booted_state(core.address);
        let held = app.agent_operation_lock.lock().unwrap();
        let (done_tx, done) = std::sync::mpsc::channel();
        let launcher = app.clone();
        let worker = std::thread::spawn(move || {
            let launch = BotLaunch {
                session_id: "gone",
                agent: "claude",
                model: None,
                effort: None,
                cwd: "/",
                resume: None,
                flags: Vec::new(),
            };
            let _ = done_tx.send(launch_for_real(&launcher, &launch).is_err());
        });
        assert!(
            done.recv_timeout(Duration::from_millis(300)).is_err(),
            "the launch waits"
        );
        drop(held);
        assert!(done.recv_timeout(Duration::from_secs(10)).unwrap());
        worker.join().unwrap();
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot's home is no Workspace a client focuses or Runs a command in, though its chat still attaches to its lead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bots_home_is_neither_focused_nor_run_in() {
        let mut core = core().await;
        let id = core
            .save(json!({"name": "Homebody", "agent": "claude"}))
            .await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        let app = super::super::booted_state(core.address);
        let home = ensure_home(&app, &app.db.bot(&id).unwrap().unwrap()).unwrap();
        let refused = core
            .ask(
                json!({"type": "workspace.focus", "requestId": "focus", "workspaceId": home.id}),
                "error",
            )
            .await;
        assert_eq!(refused["code"], "workspace_not_found", "{refused}");
        let run = Uuid::new_v4().to_string();
        let refused = core
            .ask(
                json!({"type": "workspace.run", "requestId": run, "workspaceId": home.id, "command": "true"}),
                "error",
            )
            .await;
        assert_eq!(refused["code"], "workspace_run_failed", "{refused}");
        assert!(
            core.db
                .get_session(&format!("run-{run}"))
                .unwrap()
                .is_none(),
            "no session was made in the home"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A lead whose agent exited on its own, replaced by a Start after its bot changed agent, leaves no copy of its launch
    /// text behind.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_replaced_after_an_agent_change_leaves_no_launch_copy() {
        let mut core = core().await;
        let id = core.save(json!({"name": "Swap", "agent": "claude"})).await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        let app = super::super::booted_state(core.address);
        // Launches nothing: the agent is gone at once, as one that exited on its own.
        start_capturing(&app, &id);
        let old = app.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        // What a real launch records: the agent the lead runs.
        app.db.set_cli_provider(&old, "claude").unwrap();
        let key = key_of(&app, &old, "claude").unwrap();
        let file = crate::native_ui::write_instructions_file(
            &key,
            "claude",
            &crate::instructions::with_appended(None, "2026-11-29: SENTINEL line.".into()),
        )
        .unwrap();
        let saved = core
            .save(json!({"id": id, "name": "Swap", "agent": "codex"}))
            .await;
        assert_eq!(saved["error"], Value::Null, "{saved}");
        // A Start refused before its launch leaves the bot the session it had, where what waits is answered.
        let sessions = || app.db.list_sessions().unwrap().len();
        let before = sessions();
        let most = crate::instructions::MAX_CHARS;
        let wide = "😀".repeat(most);
        import_home(&app, &id, "soul", &wide).unwrap();
        import_home(&app, &id, "memory", &wide).unwrap();
        let home = ensure_home(&app, &app.db.bot(&id).unwrap().unwrap()).unwrap();
        let instructions = "a".repeat(4000);
        app.db
            .set_instructions("workspace", &home.id, &instructions, &[])
            .unwrap();
        start_with(&app, &id, |_, _| panic!("nothing launches")).unwrap_err();
        let kept = app.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        assert_eq!((kept, sessions()), (old.clone(), before));
        import_home(&app, &id, "soul", "short").unwrap();
        // One whose launch fails is the new session's, which is an agent's, and the old one is told.
        let mut news = app.hub.hub_events_tx.subscribe();
        let mut listed = app.session_events_tx.subscribe();
        start_with(&app, &id, |_, _| {
            Err(LaunchFailure {
                message: "no".into(),
                confirmed_absent: true,
            })
        })
        .unwrap_err();
        let lead = app.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        let row = app.db.get_session(&lead).unwrap().unwrap();
        assert_eq!(row.cli_provider_id.as_deref(), Some("codex"));
        let mut told = Vec::new();
        while let Ok(message) = news.try_recv() {
            if let ServerMessage::InboundChanged { session_id } = &*message {
                told.push(session_id.clone());
            }
        }
        assert!(told.contains(&old) && told.contains(&lead), "{told:?}");
        // Listed too, and the old one listed again as no bot's.
        let bot_of = |id: &str| {
            let listed = app.db.list_sessions().unwrap();
            let row = listed.into_iter().find(|row| row.id == id);
            row.map(|row| row.bot_name)
        };
        assert_eq!(bot_of(&lead), Some(Some("Swap".into())));
        assert_ne!(bot_of(&old), Some(Some("Swap".into())));
        let mut updated = Vec::new();
        while let Ok(event) = listed.try_recv() {
            updated.push(event.session_id);
        }
        assert!(
            updated.contains(&old) && updated.contains(&lead),
            "{updated:?}"
        );
        start_capturing(&app, &id);
        let new = app.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        assert_ne!(new, old, "a new lead runs the new agent");
        assert!(!file.exists(), "the old lead's launch copy is gone");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Codex is given a bot's launch text, after its session's Instructions and before the Perch pointer, in one argument
    /// of its app-server's command line: a Start whose argument, as the launch encodes it, is one byte past what one
    /// argument carries is refused before anything launches, and one at the limit starts.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_codex_bots_launch_text_past_one_argument_is_refused() {
        let mut core = core().await;
        let id = core.save(json!({"name": "Wide", "agent": "codex"})).await["saved"]
            .as_str()
            .unwrap()
            .to_string();
        let app = super::super::booted_state(core.address);
        let home = ensure_home(&app, &app.db.bot(&id).unwrap().unwrap()).unwrap();
        app.db
            .set_instructions("workspace", &home.id, &"a".repeat(4000), &[])
            .unwrap();
        let most = crate::instructions::MAX_CHARS;
        import_home(&app, &id, "memory", &"😀".repeat(most)).unwrap();
        // The widest argument the launch gives the app-server, recorded as the runtime encodes it.
        let recorded = |app: &AppState, id: &str| -> Result<usize, String> {
            let widest = std::sync::Mutex::new(0);
            start_with(app, id, |app, launch| {
                let text = app.bot_launches.lock().unwrap()[launch.session_id].clone();
                let pinned = app.db.pin_session_instructions(launch.session_id).unwrap();
                let pin = crate::agent_identity::with_pointer(Some(
                    &crate::instructions::with_appended(pinned, text),
                ));
                let key = key_of(app, launch.session_id, "codex").unwrap();
                let (_, server) = crate::agent_runtime::with_instructions(
                    &key,
                    "codex",
                    vec!["codex".into()],
                    Some(&pin),
                )
                .unwrap();
                *widest.lock().unwrap() = server.iter().map(String::len).max().unwrap();
                Ok(())
            })?;
            Ok(widest.into_inner().unwrap())
        };
        let limit = crate::instructions::MAX_ARGUMENT_BYTES;
        import_home(&app, &id, "soul", "a").unwrap();
        let fill = limit - recorded(&app, &id).unwrap() + 1;
        let soul =
            |extra: usize| format!("{}{}", "😀".repeat(fill / 4), "a".repeat(fill % 4 + extra));
        import_home(&app, &id, "soul", &soul(1)).unwrap();
        let refused = recorded(&app, &id).unwrap_err();
        assert!(
            refused.contains("at most 127 KiB"),
            "one byte past the limit: {refused}"
        );
        import_home(&app, &id, "soul", &soul(0)).unwrap();
        assert_eq!(
            recorded(&app, &id).unwrap(),
            limit,
            "at the limit it launches"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// The largest soul and memory a person may choose (multibyte too) are kept and given to the lead whole, and Start goes ahead; a file holding one of the bot's tokens is refused
    /// before anything is replaced.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn the_largest_soul_and_memory_start_and_a_token_is_never_copied_in() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Big", "agent": "claude", "sources": [{"kind": "telegram"}]}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let most = crate::instructions::MAX_CHARS;
        let soul = "é".repeat(most);
        let memory = format!("{}Z", "ü".repeat(most - 1));
        import_home(&app, &id, "soul", &soul).unwrap();
        import_home(&app, &id, "memory", &memory).unwrap();
        let home = core.root.join("bots").join("big");
        let (_, _, given) = start_capturing(&app, &id);
        assert!(given.contains(&soul) && given.contains(&memory));
        // What the launch gives the agent passes the preflight every Claude prompt goes through.
        crate::native_ui::claude::check_prompt(&given).unwrap();

        set_secret(
            &app,
            &id,
            "telegram",
            "botToken",
            Some("123456:SENTINEL-token"),
        )
        .unwrap();
        let refused =
            import_home(&app, &id, "memory", "the token is 123456:SENTINEL-token").unwrap_err();
        assert!(
            refused.contains("token") && !refused.contains("SENTINEL"),
            "{refused}"
        );
        assert_eq!(read(&home.join("MEMORY.md")), memory, "nothing replaced");
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot's home that is a link to another folder is never used: Save, Start and Import refuse it, and
    /// nothing is written where the link points.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_home_replaced_by_a_link_is_refused_and_nothing_is_written_through_it() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Linked", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let home = core.root.join("bots").join("linked");
        let elsewhere = core.root.join("elsewhere");
        std::fs::create_dir_all(&elsewhere).unwrap();
        std::fs::remove_dir_all(&home).unwrap();
        std::os::unix::fs::symlink(&elsewhere, &home).unwrap();
        let launched = std::sync::atomic::AtomicBool::new(false);
        let refused = start_with(&app, &id, |_, _| {
            launched.store(true, std::sync::atomic::Ordering::SeqCst);
            Ok(())
        })
        .unwrap_err();
        assert!(refused.contains("link"), "{refused}");
        assert!(!launched.load(std::sync::atomic::Ordering::SeqCst));
        assert!(import_home(&app, &id, "soul", "Mine.").is_err());
        assert_eq!(
            std::fs::read_dir(&elsewhere).unwrap().count(),
            0,
            "nothing written there"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// The ordinary Resume agent and Retry of a bot lead's terminal never launch or wake its agent: only Start does,
    /// with its memory first. Nothing is registered for the refused open.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bots_terminal_never_starts_its_agent() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Asleep", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let lead = start_with(&app, &id, |_, _| Ok(())).unwrap();
        let refused = core
            .ask(
                json!({"type": "agent.terminal.open", "requestId": "view-1", "sessionId": lead,
                       "providerId": "claude", "viewId": "view-1", "cols": 80, "rows": 24}),
                "error",
            )
            .await;
        assert!(
            refused.to_string().contains("Start in Settings > Bots"),
            "{refused}"
        );
        let key = key_of(&app, &lead, "claude").unwrap();
        assert!(
            app.agent_runtime.snapshot(&key).is_err(),
            "nothing registered"
        );
        assert!(app.agent_terminals.runtime_identity(&lead).is_none());
        // An older client's way in: register the session's cwd, then the legacy agent terminal, which would start a
        // plain CLI under its own key. Refused before any process, whatever the daemon holds.
        core.ask(
            json!({"type": "session.resume", "sessionId": lead}),
            "session.created",
        )
        .await;
        for agent in ["claude", "codex"] {
            let refused = core
                .ask(
                    json!({"type": "terminal.create", "cols": 80, "rows": 24,
                           "agentAttach": {"sessionId": lead, "agent": agent}}),
                    "error",
                )
                .await;
            assert!(
                refused.to_string().contains("Start in Settings > Bots"),
                "{refused}"
            );
        }
        assert!(app.agent_terminals.runtime_identity(&lead).is_none());
        assert!(!core
            .seen
            .iter()
            .any(|frame| frame.contains("terminal.created")));
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// The Bots Project is no Project a client removes or starts a session in, though its Workspaces stay in
    /// the snapshot for its bots' chats: removing it by id leaves it and its leads, and a session asked for at a
    /// home or at its folder is refused.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn the_bots_project_is_neither_removed_nor_a_place_for_sessions() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Resident", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let lead = start_with(&app, &id, |_, _| Ok(())).unwrap();
        let homes = core
            .db
            .list_projects("local", true)
            .unwrap()
            .into_iter()
            .find(|project| is_bots_project(&app, project))
            .unwrap();
        let refused = core
            .ask(
                json!({"type": "project.remove", "requestId": "rm", "projectId": homes.id}),
                "error",
            )
            .await;
        assert_eq!(refused["code"], "project_not_found", "{refused}");
        assert!(core.db.get_project(&homes.id).unwrap().is_some());
        assert!(
            core.db.get_session(&lead).unwrap().is_some(),
            "its lead stays"
        );
        let home = home_of(&app, &core.db.bot(&id).unwrap().unwrap()).unwrap();
        for cwd in [home, bots_root(&app)] {
            let refused = core
                .ask(json!({"type": "session.create", "cwd": cwd}), "error")
                .await;
            assert!(
                refused["message"]
                    .as_str()
                    .unwrap()
                    .contains("not a project"),
                "{refused}"
            );
        }
        // Nor is a Run asked there: the question is refused before it is shown, so nothing is held to confirm.
        let home_workspace = core
            .db
            .list_workspaces("local", Some(&homes.id))
            .unwrap()
            .into_iter()
            .next()
            .unwrap();
        let request_id = Uuid::new_v4().to_string();
        let refused = core
            .ask(
                json!({"type": "workspace.run.ask", "requestId": request_id, "workspaceId": home_workspace.id, "command": "true"}),
                "error",
            )
            .await;
        assert_eq!(refused["code"], "workspace_run_failed", "{refused}");
        assert!(
            refused["message"]
                .as_str()
                .unwrap()
                .contains("a bot's home, not a Project"),
            "{refused}"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A bot's own token never reaches its agent from its home: Soul > Edit and the bot's own memory writes refuse
    /// it, and one put into its files outside Perch is taken out of its rules and its launch text.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_bots_token_in_its_home_never_reaches_its_agent() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Keeper", "agent": "claude", "sources": [{"kind": "telegram"}]}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let sentinel = "123456:SENTINEL-token";
        set_secret(&app, &id, "telegram", "botToken", Some(sentinel)).unwrap();
        let bot = core.db.bot(&id).unwrap().unwrap();
        ensure_home(&app, &bot).unwrap();
        let soul = crate::memory::read(&app.memory_root, "bot:keeper", "SOUL.md").unwrap();
        let edited = core
            .ask(
                json!({"type": "memory.set", "requestId": "edit", "projectId": "bot:keeper",
                       "name": "SOUL.md", "text": format!("my token is {sentinel}"),
                       "baseRevision": soul.entry.revision}),
                "memory.state",
            )
            .await;
        assert!(
            edited["error"].as_str().unwrap().contains("token"),
            "{edited}"
        );
        assert!(check_home_write(&app, "bot:keeper", &format!("remember {sentinel}")).is_err());
        let home = core.root.join("bots").join("keeper");
        std::fs::write(home.join("SOUL.md"), format!("Soul with {sentinel} in it.")).unwrap();
        std::fs::write(
            home.join("MEMORY.md"),
            format!("Memory with {sentinel} in it."),
        )
        .unwrap();
        let (_, _, first) = start_capturing(&app, &id);
        assert!(!first.contains("SENTINEL"), "{first}");
        assert!(
            first.contains("telegram token, taken out by Perch"),
            "{first}"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A launcher that runs, where the lead's agent would be, a shell that leaves a helper of its own
    /// behind in its process group and exits: the leader stops, the group does not until the helper ends,
    /// which it does once the test writes `release` (never on a timer a loaded machine could outrun).
    fn leave_a_helper(app: &AppState, launch: &BotLaunch, release: &std::path::Path) -> String {
        let key = key_of(app, launch.session_id, launch.agent).unwrap();
        let terminal = crate::agent_runtime::terminal_key(&key);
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
        terminal
    }

    /// A lead whose agent exited while a process it started still runs is not a confirmed stop: Delete keeps
    /// the bot (and its tokens and connectors) until the whole group is gone, then goes ahead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_whose_helper_survives_is_not_cleaned_up_until_it_ends() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Helper", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let terminal = std::sync::Mutex::new(String::new());
        let release = core.root.join("release");
        start_with(&app, &id, |app, launch| {
            *terminal.lock().unwrap() = leave_a_helper(app, launch, &release);
            Ok(())
        })
        .unwrap();
        let terminal = terminal.lock().unwrap().clone();
        let bot = core.db.bot(&id).unwrap().unwrap();
        wait_until("the leader exits", || state_of(&app, &bot) == "stopped");
        assert_eq!(
            crate::daemon::group_state(&terminal),
            crate::daemon::RuntimeState::Alive
        );
        let refused = delete(&app, &id, false, Some(0)).unwrap_err();
        assert!(
            refused.contains("still running") && refused.contains("not deleted"),
            "{refused}"
        );
        assert!(
            core.db.bot(&id).unwrap().is_some(),
            "the bot stays for a retry"
        );
        std::fs::write(&release, "").unwrap();
        wait_until("the helper ends", || {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Exited
        });
        delete(&app, &id, false, Some(0)).unwrap();
        assert!(core.db.bot(&id).unwrap().is_none());
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Closing a bot's lead as an ordinary session, with nothing of its runtime attached, and a Start both ask for
    /// the proof its Stop does: while a process its agent started still runs, the session stays and nothing is
    /// launched beside it; once that ends, both go ahead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_lead_whose_helper_survives_is_neither_closed_nor_started_again() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Leftover", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let terminal = std::sync::Mutex::new(String::new());
        let release = core.root.join("release");
        let lead = start_with(&app, &id, |app, launch| {
            *terminal.lock().unwrap() = leave_a_helper(app, launch, &release);
            Ok(())
        })
        .unwrap();
        let terminal = terminal.lock().unwrap().clone();
        let bot = core.db.bot(&id).unwrap().unwrap();
        wait_until("the leader exits", || state_of(&app, &bot) == "stopped");
        let refused = start_with(&app, &id, |_, _| Ok(())).unwrap_err();
        assert!(refused.contains("still running"), "{refused}");
        let refused = super::super::session::delete_session(&app, &lead, false).unwrap_err();
        assert!(refused.to_string().contains("still running"), "{refused}");
        assert!(
            core.db.get_session(&lead).unwrap().is_some(),
            "the session stays"
        );
        std::fs::write(&release, "").unwrap();
        wait_until("the helper ends", || {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Exited
        });
        super::super::session::delete_session(&app, &lead, false).unwrap();
        assert!(core.db.get_session(&lead).unwrap().is_none());
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Kill on a bot lead's terminal asks for the proof Settings' Stop does: while a process its agent started still
    /// runs, the Kill is not confirmed and the lead stays the bot's; once that ends, it goes ahead.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_kill_on_a_bots_terminal_waits_for_its_whole_group() {
        let mut core = core().await;
        let saved = core
            .save(json!({"name": "Killed", "agent": "claude"}))
            .await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let terminal = std::sync::Mutex::new(String::new());
        let release = core.root.join("release");
        let lead = start_with(&app, &id, |app, launch| {
            *terminal.lock().unwrap() = leave_a_helper(app, launch, &release);
            Ok(())
        })
        .unwrap();
        let terminal = terminal.lock().unwrap().clone();
        let bot = core.db.bot(&id).unwrap().unwrap();
        wait_until("the leader exits", || state_of(&app, &bot) == "stopped");
        let key = key_of(&app, &lead, "claude").unwrap();
        // The viewer's own stop would confirm at once: the leader is gone.
        let refused =
            super::super::terminal::kill_agent(&app, &key, false, || Ok::<(), ()>(())).unwrap_err();
        assert!(refused.contains("still running"), "{refused}");
        assert_eq!(
            core.db
                .bot(&id)
                .unwrap()
                .unwrap()
                .lead_session_id
                .as_deref(),
            Some(lead.as_str())
        );
        std::fs::write(&release, "").unwrap();
        wait_until("the helper ends", || {
            crate::daemon::group_state(&terminal) == crate::daemon::RuntimeState::Exited
        });
        super::super::terminal::kill_agent(&app, &key, false, || Ok::<(), ()>(())).unwrap();
        crate::daemon::terminate(&terminal);
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// Closing a bot's lead as an ordinary session waits for a Start in flight, as the bot's own Stop does.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn closing_a_bots_lead_waits_for_its_start() {
        let mut core = core().await;
        let saved = core.save(json!({"name": "Racer", "agent": "claude"})).await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let launcher = HeldLauncher::new();
        let starting = {
            let (app, id, launcher) = (app.clone(), id.clone(), launcher.clone());
            std::thread::spawn(move || {
                start_with(&app, &id, |app, launch| launcher.launch(app, launch))
            })
        };
        wait_until("the launch begins", || {
            launcher.launches.load(std::sync::atomic::Ordering::SeqCst) == 1
        });
        let lead = core.db.bot(&id).unwrap().unwrap().lead_session_id.unwrap();
        let closed = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let closing = {
            let (app, lead, closed) = (app.clone(), lead.clone(), closed.clone());
            std::thread::spawn(move || {
                let outcome = super::super::session::delete_session(&app, &lead, true);
                closed.store(true, std::sync::atomic::Ordering::SeqCst);
                outcome
            })
        };
        std::thread::sleep(Duration::from_millis(300));
        assert!(
            !closed.load(std::sync::atomic::Ordering::SeqCst),
            "the close waits for the Start"
        );
        launcher.open();
        assert_eq!(starting.join().unwrap().unwrap(), lead);
        closing.join().unwrap().unwrap();
        assert!(core.db.get_session(&lead).unwrap().is_none());
        launcher.clean();
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// No client is told of the Bots Project, whatever changes it: a listening connection gets no
    /// `project.updated` for it when a home is made, and adding its folder as a Project, renaming it or
    /// focusing it as an ordinary Project is refused.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn no_client_is_sent_the_bots_project_by_any_event() {
        let mut core = core().await;
        let (mut listener, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{}/ws", core.address), Some(&core.token))
                .unwrap(),
        )
        .await
        .unwrap();
        let saved = core.save(json!({"name": "Quiet", "agent": "claude"})).await;
        let id = saved["saved"].as_str().unwrap().to_string();
        let app = super::super::booted_state(core.address);
        let bot = core.db.bot(&id).unwrap().unwrap();
        let home = ensure_home(&app, &bot).unwrap();
        let bots_root = core.root.join("bots");
        let created = core
            .ask(
                json!({"type": "project.create", "requestId": "c", "path": bots_root.to_string_lossy()}),
                "error",
            )
            .await;
        assert_eq!(created["code"], "reserved_project", "{created}");
        for (kind, extra) in [
            ("project.rename", json!({"name": "Mine"})),
            ("project.focus", json!({})),
        ] {
            let mut message =
                json!({"type": kind, "requestId": kind, "projectId": home.project_id});
            message
                .as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            let refused = core.ask(message, "error").await;
            assert_eq!(refused["code"], "project_not_found", "{kind}: {refused}");
        }
        let snapshot = core
            .ask(
                json!({"type": "workspace.snapshot", "requestId": "s"}),
                "workspace.snapshot",
            )
            .await;
        assert_ne!(
            snapshot["activeProjectId"],
            home.project_id.as_str(),
            "{snapshot}"
        );
        let mut heard = Vec::new();
        while let Ok(Some(Ok(tokio_tungstenite::tungstenite::Message::Text(text)))) =
            tokio::time::timeout(Duration::from_millis(500), listener.next()).await
        {
            heard.push(text.to_string());
        }
        assert!(
            !heard
                .iter()
                .any(|text| text.contains("project.updated") && text.contains(&home.project_id)),
            "{heard:?}"
        );
        let _ = std::fs::remove_dir_all(&core.root);
    }

    /// A session Perch cannot tell leads no bot is a bot's lead without a permit: a failed lookup never starts an agent
    /// as an ordinary session would, through the runtime or the legacy terminal (`launch_permit`).
    #[test]
    fn a_session_perch_cannot_look_up_starts_no_agent() {
        let dir = std::env::temp_dir().join(format!("perch-permit-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("history.sqlite");
        let db = crate::db::HistoryDb::open(&path).unwrap();
        let launches = Mutex::new(HashMap::new());
        assert_eq!(
            launch_permit(&db, &launches, "plain"),
            None,
            "an ordinary session"
        );
        rusqlite::Connection::open(&path)
            .unwrap()
            .execute_batch("DROP TABLE bots")
            .unwrap();
        assert!(db.bot_for_lead("plain").is_err());
        assert_eq!(launch_permit(&db, &launches, "plain"), Some(false));
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
