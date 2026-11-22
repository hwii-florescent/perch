//! `bots.*` on the core (capability `bots.v1`): list, save, set a secret, start, stop and delete a
//! bot. The record's rules are `crate::bots`, the table `db/bots.rs`, the tokens `crate::secrets`.
//!
//! A bot's lead is an ordinary local session. Start launches it as a sub-session is launched
//! (`sub_sessions::launch_agent`), with the bot's agent, model, effort and first message; Stop is a
//! confirmed stop with the lead's sub-sessions kept or closed (`sub_sessions::stop_lead`). Nothing
//! here starts a bot on its own: a lead that exited, or whose state perchd cannot give, is listed
//! `stopped` or `unknown` and waits for a person's Start. A secret goes in and never comes out:
//! replies say only whether a slot is set, and errors never repeat a value.
use super::sub_sessions::{key_of, launch_agent, stop_lead};
use super::*;
use crate::db::BotRow;
use crate::protocol::{BotDraft, BotInfo, BotSecretSlot};

/// Tell every client showing bots that they changed.
fn announce(app: &AppState) {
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

/// `running`, `stopped` or `unknown`, from Perch's records and perchd (`bots::lead_state`).
/// Blocking: it asks perchd.
fn state_of(app: &AppState, bot: &BotRow) -> &'static str {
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
    let sub_sessions = bot.lead_session_id.as_deref().map_or(0, |lead| {
        app.db
            .sub_sessions_of(lead)
            .map(|rows| rows.iter().filter(|row| row.state.is_live()).count() as u32)
            .unwrap_or(0)
    });
    let BotDraft {
        name,
        project_id,
        agent,
        model,
        effort,
        instructions_file,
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
        instructions_file,
        approval: approval.unwrap_or_else(|| "ask".into()),
        posting: posting.unwrap_or_else(|| "now".into()),
        allowlist,
        sources,
        lead_session_id: bot.lead_session_id,
        state,
        secrets,
        sub_sessions,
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
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        let app = &state.app;
        let (saved, mut error) = match work(app) {
            Ok(saved) => (saved, None),
            Err(error) => (None, Some(error)),
        };
        let bots = list(app).unwrap_or_else(|failure| {
            error.get_or_insert_with(|| format!("Perch could not read its bots: {failure}"));
            Vec::new()
        });
        let _ = state.out_tx.send(ServerMessage::BotsState {
            request_id,
            bots,
            saved,
            error,
        });
    });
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
    answer(state, request_id, move |app| save(app, draft).map(Some));
}

/// Keep a bot. A source it no longer has loses its tokens first, so none is left behind.
pub(super) fn save(app: &AppState, draft: BotDraft) -> Result<String, String> {
    let bot = crate::bots::validate(draft)?;
    let local = app
        .db
        .get_project(&bot.project_id)
        .ok()
        .flatten()
        .is_some_and(|project| project.host_id == "local");
    if !local {
        return Err("That Project is not on this computer.".into());
    }
    let existing = match &bot.id {
        Some(id) => Some(bot_or_refuse(app, id)?),
        None => None,
    };
    if let Some(existing) = &existing {
        for (source, slot) in &existing.secrets_set {
            if bot.sources.iter().any(|kept| &kept.kind == source) {
                continue;
            }
            app.secrets
                .clear(&crate::secrets::account(&existing.id, source, slot))
                .map_err(|error| {
                    format!(
                        "Perch could not remove the {source} token, so nothing was saved: {error}"
                    )
                })?;
            let _ = app
                .db
                .set_bot_secret_flag(&existing.id, source, slot, false);
        }
    }
    let id = app.db.save_bot(&bot).map_err(|error| error.to_string())?;
    if let Some(lead) = existing.and_then(|row| row.lead_session_id) {
        notify_session_updated(app, &lead);
    }
    announce(app);
    Ok(id)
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
            app.secrets
                .set(&account, value)
                .map_err(|error| format!("Perch could not keep the token: {error}"))?;
            true
        }
        None => {
            app.secrets
                .clear(&account)
                .map_err(|error| format!("Perch could not remove the token: {error}"))?;
            false
        }
    };
    app.db
        .set_bot_secret_flag(bot_id, source, slot, set)
        .map_err(|error| format!("Perch kept the change but could not record it: {error}"))?;
    announce(app);
    Ok(set)
}

pub(super) fn handle_start(state: &Arc<ConnState>, request_id: String, bot_id: String) {
    answer(state, request_id, move |app| {
        start(app, &bot_id).map(|_| None)
    });
}

/// Start the bot's lead in a new session of its Project's own Workspace. Returns that session.
pub(super) fn start(app: &AppState, bot_id: &str) -> Result<String, String> {
    let bot = bot_or_refuse(app, bot_id)?;
    match state_of(app, &bot) {
        "running" => return Err("This bot is already running.".into()),
        // Unknown is not exit: a second lead would orphan an agent that may still be running.
        "unknown" => return Err(crate::bots::UNKNOWN_START.into()),
        _ => {}
    }
    let project = app
        .db
        .get_project(&bot.bot.project_id)
        .ok()
        .flatten()
        .filter(|project| project.host_id == "local")
        .ok_or("The bot's Project is not on this computer.")?;
    let workspaces = app
        .db
        .list_workspaces("local", Some(&project.id))
        .map_err(|error| error.to_string())?;
    let workspace = workspaces
        .iter()
        .find(|workspace| workspace.path == project.path)
        .or(workspaces.first())
        .ok_or("The bot's Project has no Workspace.")?;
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
    let session_id = Uuid::new_v4().to_string();
    app.db
        .create_session_in_workspace(&session_id, workspace, &workspace.path)
        .map_err(|error| error.to_string())?;
    if let Err(error) = app.db.set_title_override(&session_id, &bot.bot.name) {
        tracing::warn!(%error, "could not name a bot's lead");
    }
    app.db
        .set_bot_lead(bot_id, Some(&session_id))
        .map_err(|error| error.to_string())?;
    let launched = launch_agent(
        app,
        &session_id,
        &bot.bot.agent,
        bot.bot.model.as_deref(),
        bot.bot.effort.as_deref(),
        crate::bots::first_message(&bot.bot.name, bot.bot.instructions_file.as_deref()),
        &workspace.path,
    );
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
) {
    answer(state, request_id, move |app| {
        let bot = bot_or_refuse(app, &bot_id)?;
        stop(app, &bot, stop_sub_sessions).map(|_| None)
    });
}

/// Stop the bot's lead, confirmed. Its live sub-sessions stop too with `stop_sub_sessions`, else
/// they stay as ordinary sessions. A bot already stopped is left as it is.
fn stop(app: &AppState, bot: &BotRow, stop_sub_sessions: bool) -> Result<(), String> {
    let Some(lead) = &bot.lead_session_id else {
        return Ok(());
    };
    if state_of(app, bot) == "stopped" {
        return Ok(());
    }
    let row = app
        .db
        .get_session(lead)
        .map_err(|error| error.to_string())?
        .ok_or("The bot's session no longer exists.")?;
    let key = key_of(app, lead, &lead_agent(&row, bot)).map_err(|(_, message)| message)?;
    let mut confirmed = false;
    stop_lead(app, &key, stop_sub_sessions, || {
        let _operation = app.agent_operation_lock.lock().unwrap();
        let outcome = app.agent_runtime.stop_confirmed(&key);
        confirmed = outcome.is_ok();
        outcome
    });
    notify_session_updated(app, lead);
    announce(app);
    if confirmed {
        Ok(())
    } else {
        Err("Perch could not confirm that the bot stopped; it may still be running. Try Stop again.".into())
    }
}

pub(super) fn handle_delete(
    state: &Arc<ConnState>,
    request_id: String,
    bot_id: String,
    stop_sub_sessions: bool,
) {
    answer(state, request_id, move |app| {
        delete(app, &bot_id, stop_sub_sessions).map(|_| None)
    });
}

/// Stop the bot, remove its tokens, then forget it. Any step that is not confirmed leaves the bot.
pub(super) fn delete(app: &AppState, bot_id: &str, stop_sub_sessions: bool) -> Result<(), String> {
    let bot = bot_or_refuse(app, bot_id)?;
    stop(app, &bot, stop_sub_sessions)
        .map_err(|error| format!("{error} The bot was not deleted."))?;
    for (source, slot) in &bot.secrets_set {
        app.secrets
            .clear(&crate::secrets::account(bot_id, source, slot))
            .map_err(|error| {
                format!("Perch could not remove the {source} token, so the bot was not deleted: {error}")
            })?;
    }
    app.db
        .delete_bot(bot_id)
        .map_err(|error| error.to_string())?;
    if let Some(lead) = &bot.lead_session_id {
        notify_session_updated(app, lead);
    }
    announce(app);
    Ok(())
}

#[cfg(test)]
mod tests {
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
        root: std::path::PathBuf,
        nest: std::path::PathBuf,
        project: String,
        workspace: crate::db::WorkspaceRow,
        /// Every text frame the core sent, for checks that a secret was never among them.
        seen: Vec<String>,
    }

    async fn core() -> Core {
        let root = std::env::temp_dir().join(format!("perch-bots-ws-{}", Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(&nest).unwrap();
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
        assert!(!crate::bots::first_message("Triage", None).contains(secret));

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

    /// A client without `bots.v1` sees no new field on an ordinary session, and a session summary
    /// from an older peer, without `botName`, still reads.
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
    }
}
