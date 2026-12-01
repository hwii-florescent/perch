//! Context Bridge adapter. Only durable local workspace ids are accepted.
//! Preparing/copying never takes a lease, saves a draft or starts a process.
//! Sending is an explicit, idempotent native prompt, never arbitrary PTY input.
//! Claude gets the verified paste into its empty prompt. Codex, Pi and OMP (DECISIONS 2026-11-30, D3)
//! get the prompt through their native bridge the way agent mail delivers it (`agent_mail::deliver_native`):
//! under the authority lock, after two quiet seconds on the PTY, with nothing typed, no dialog and no
//! overlay on the input line, and nothing written to the terminal. Others stay Copy only.
use super::*;
use crate::context_bridge::{self as bridge, ContextAgent, ContextPacket, ContextSource};
use std::time::Duration;

async fn prepare(
    app: &AppState,
    workspace_id: &str,
    source: &ContextSource,
    instruction: &str,
) -> anyhow::Result<ContextPacket> {
    let workspace = app.db.resolve_workspace(workspace_id)?;
    anyhow::ensure!(
        workspace.host_id == "local",
        "Context Bridge currently supports local workspaces only"
    );
    if let ContextSource::Terminal { session_id, .. } = source {
        let row = app
            .db
            .get_session(session_id)?
            .ok_or_else(|| anyhow::anyhow!("The source terminal was closed"))?;
        check_scope(row.workspace_id.as_deref(), &row.host_id, workspace_id)?;
    }
    let mut revisions = String::new();
    let disk = match source {
        ContextSource::File { path } => {
            bridge::validate_path(path)?;
            let service = workspace_file_service(app, workspace_id)
                .map_err(|err| anyhow::anyhow!(err.to_string()))?;
            let path = path.clone();
            Some(
                tokio::task::spawn_blocking(move || service.read_file(path))
                    .await??
                    .content,
            )
        }
        // The notes as the core keeps them now: a client names them, never supplies them.
        ContextSource::Browser { page_id, note_ids } => {
            let notes =
                super::browser_notes::notes_for_bridge(app, workspace_id, page_id, note_ids)?;
            // The packet names the notes' picture files, which its text does not hold: their revisions are part of
            // what the person reviewed, so a drawing saved since the preview needs a new one.
            for note in &notes {
                revisions += &format!("{}:{}\n", note.id, note.updated_at);
            }
            Some(super::browser_notes::bridge_text(app, &notes))
        }
        _ => None,
    };
    let mut packet = bridge::prepare(
        workspace_id,
        &workspace.path,
        source,
        disk.as_deref(),
        instruction,
    )?;
    if !revisions.is_empty() {
        packet.digest = format!(
            "{:x}",
            Sha256::digest(format!("{}\n{revisions}", packet.digest).as_bytes())
        );
    }
    Ok(packet)
}

fn check_scope(actual: Option<&str>, host: &str, workspace: &str) -> anyhow::Result<()> {
    anyhow::ensure!(
        actual == Some(workspace) && (host.is_empty() || host == "local"),
        "Choose an agent or terminal in this exact workspace and host"
    );
    Ok(())
}

/// The agents Context Bridge sends to directly. Each has a fail-closed empty-input check: Claude its
/// input box (`claude::prepare_input`), the others `typed::input_ready` (nothing typed, no dialog, no
/// overlay). Each was added only after a probe showed a half-typed draft survives a refused send
/// (`e2e/context-bridge.spec.ts`). OpenCode and shells stay Copy only.
const DIRECT_SEND: [&str; 4] = ["claude", "codex", "pi", "omp"];

fn send_policy(provider: &str, state: AgentState) -> anyhow::Result<()> {
    anyhow::ensure!(
        DIRECT_SEND.contains(&provider),
        "Copy context for this agent; direct sending supports Claude, Codex, Pi and OMP"
    );
    anyhow::ensure!(
        matches!(state, AgentState::Idle | AgentState::Done),
        "This agent is busy, blocked or unavailable. Wait, or copy the context"
    );
    Ok(())
}

fn agents(app: &AppState, workspace: &str) -> anyhow::Result<Vec<ContextAgent>> {
    Ok(app
        .db
        .list_sessions()?
        .into_iter()
        .filter(|row| {
            row.workspace_id.as_deref() == Some(workspace)
                && (row.host_id.is_empty() || row.host_id == "local")
        })
        .filter_map(|row| {
            let provider = row.cli_provider_id?;
            if provider == "terminal" {
                return None;
            }
            let policy = AgentKey::new(workspace, &row.id, &provider)
                .map_err(anyhow::Error::from)
                .and_then(|key| {
                    anyhow::ensure!(
                        app.agent_runtime.runtime_alive(&key),
                        "Open this agent's CLI first; nothing will be started here"
                    );
                    let snapshot = app.agent_runtime.snapshot(&key)?;
                    send_policy(&provider, snapshot.state)?;
                    if provider != "claude" {
                        return crate::native_ui::typed::input_ready(&on_screen(app, &key)?);
                    }
                    // The sidebar's ps/name heuristic misses versioned native
                    // executables. Authorization uses Claude's real PID and
                    // empty-prompt check instead; this only reads the screen.
                    crate::native_ui::claude::prepare_input(&key, Some(""))?;
                    Ok(())
                });
            Some(ContextAgent {
                session_id: row.id,
                title: if row.title.is_empty() {
                    provider.clone()
                } else {
                    row.title
                },
                provider_id: provider,
                can_send: policy.is_ok(),
                reason: policy.err().map(|err| err.to_string()).unwrap_or_default(),
            })
        })
        .collect())
}

pub(super) fn preview(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    source: ContextSource,
    instruction: String,
) {
    let state = state.clone();
    tokio::spawn(async move {
        let result = async {
            let packet = prepare(&state.app, &workspace_id, &source, &instruction).await?;
            let agents = agents(&state.app, &workspace_id)?;
            Ok::<_, anyhow::Error>((packet, agents))
        }
        .await;
        match result {
            Ok((packet, agents)) => {
                let _ = state.out_tx.send(ServerMessage::ContextPreviewResult {
                    request_id,
                    packet,
                    agents,
                });
            }
            Err(err) => fail(
                &state.out_tx,
                request_id,
                "context_preview_failed",
                err.to_string(),
                false,
            ),
        }
    });
}

#[allow(clippy::too_many_arguments)]
pub(super) fn send(
    state: &Arc<ConnState>,
    request_id: String,
    workspace_id: String,
    source: ContextSource,
    instruction: String,
    digest: String,
    target_session_id: String,
    operation_id: String,
) {
    let state = state.clone();
    // Notes edited after this are not the ones this send carries.
    let started = now_millis() as i64;
    tokio::spawn(async move {
        let prepared = async {
            anyhow::ensure!(!operation_id.is_empty() && operation_id.len() <= 128, "Invalid send identity");
            let packet = prepare(&state.app, &workspace_id, &source, &instruction).await?;
            anyhow::ensure!(
                packet.digest == digest,
                if matches!(source, ContextSource::Browser { .. }) {
                    "The notes changed since preview. Preview them again before sending"
                } else {
                    "The file changed since preview. Preview it again before sending"
                }
            );
            let row = state.app.db.get_session(&target_session_id)?.ok_or_else(|| anyhow::anyhow!("This agent was closed"))?;
            check_scope(row.workspace_id.as_deref(), &row.host_id, &workspace_id)?;
            let provider = row.cli_provider_id.as_deref().unwrap_or_default();
            let key = AgentKey::new(&workspace_id, &target_session_id, provider)?;
            // The agent on screen: a tab started as one CLI can run another now.
            let agent = if provider == "claude" { key.clone() } else { on_screen(&state.app, &key)? };
            let native = state.app.native_ui.get(&agent).ok_or_else(|| anyhow::anyhow!("Open the agent's CLI first"))?;
            let live = native.snapshot().await?;
            anyhow::ensure!(!live.running && !live.blocked, "This agent is busy or waiting for you; finish that first");
            let _operation = state.app.agent_operation_lock.lock().unwrap();
            anyhow::ensure!(!state.out_tx.is_closed(), "Context sender disconnected");
            // Re-resolve under the destructive-operation lock: no deleted,
            // reparented or replaced session may receive a reviewed packet.
            let row = state.app.db.get_session(&target_session_id)?.ok_or_else(|| anyhow::anyhow!("This agent was closed"))?;
            check_scope(row.workspace_id.as_deref(), &row.host_id, &workspace_id)?;
            anyhow::ensure!(row.cli_provider_id.as_deref() == Some(provider) && state.app.agent_runtime.runtime_alive(&key), "Agent identity changed; preview again");
            let client = connection_client_identity(&state).map_err(anyhow::Error::msg)?;
            if provider != "claude" {
                return through_bridge(&state.app, (&key, &agent, &native), &client, &packet.markdown, (&operation_id, &target_session_id, &workspace_id));
            }
            let before = state.app.agent_runtime.snapshot(&key)?;
            let lease = state.app.agent_runtime.acquire_control_if_unowned(&key, ControlChannel::Input, client.clone(), now_millis())?
                .ok_or_else(|| anyhow::anyhow!("Another view owns input. Use Copy context, or explicitly take control in the CLI first"))?;
            let result = state.app.agent_runtime.dispatch_native_control(&key, &lease, |write| {
                let snapshot = state.app.agent_runtime.snapshot(&key)?;
                send_policy(provider, snapshot.state)?;
                let text = &packet.markdown;
                let payload = format!("{:x}", Sha256::digest(format!("{provider}\0{text}").as_bytes()));
                // Preflight before reservation: reservation also adds a user
                // history row. A rejected draft/dialog must leave no ghost turn.
                let input = crate::native_ui::claude::prepare_input(&key, Some(text))?;
                let (existing, _) = state.app.db.reserve_prompt_operation(&operation_id, &target_session_id, Some(&workspace_id), &payload, text, Some(provider), None)?;
                if existing.state == "delivered" { return Ok(None); }
                let claim = state.app.db.claim_prompt_operation(&operation_id)?.ok_or_else(|| anyhow::anyhow!("Missing send operation"))?;
                anyhow::ensure!(claim.won_claim, "Delivery is already in progress or unconfirmed. Inspect the CLI; this context will not be sent twice");
                state.app.db.set_prompt_operation_state(&operation_id, "unconfirmed")?;
                state.app.agent_runtime.record_turn_boundary(&key, true)?;
                let reply = native.enqueue(&operation_id, Some(text))?;
                if let Some(input) = input { crate::native_ui::claude::write_input(&input, write)?; }
                Ok(Some(reply))
            });
            if before.input_owner.is_none() {
                let _ = state.app.agent_runtime.release_control(&key, ControlChannel::Input, &client, lease.generation);
                if !before.observers.contains(&client.id) { let _ = state.app.agent_runtime.lifecycle().detach_observer(&key, &client.id); }
            }
            result
        }.await;
        let outcome = match prepared {
            Ok(None) => Ok(()),
            Ok(Some(reply)) => {
                if matches!(
                    tokio::time::timeout(Duration::from_secs(10), reply).await,
                    Ok(Ok(Ok(true)))
                ) {
                    session::settle_prompt_dispatch(&state.app, &operation_id, "delivered")
                        .map_err(anyhow::Error::msg)
                } else {
                    Err(anyhow::anyhow!("Delivery could not be confirmed. Inspect the CLI before doing anything else; Perch will not retry this send"))
                }
            }
            Err(error) => Err(error),
        };
        match outcome {
            Ok(()) => {
                if let ContextSource::Browser { note_ids, .. } = &source {
                    super::browser_notes::mark_sent(&state.app, &workspace_id, note_ids, started);
                }
                notify_session_updated(&state.app, &target_session_id);
                let _ = state.out_tx.send(ServerMessage::AgentUiResult {
                    request_id,
                    session_id: target_session_id,
                    accepted: true,
                    command: false,
                });
            }
            Err(err) => fail(
                &state.out_tx,
                request_id,
                "context_send_failed",
                err.to_string(),
                false,
            ),
        }
    });
}

/// The agent running in the tab `key` names, when it is the CLI the tab was started as.
fn on_screen(app: &AppState, key: &AgentKey) -> anyhow::Result<AgentKey> {
    app.agent_runtime
        .bridge_key(key)
        .filter(|agent| agent.agent_id == key.agent_id)
        .ok_or_else(|| {
            anyhow::anyhow!("Another CLI runs in this tab now. Preview again, or copy the context")
        })
}

type Reply = tokio::sync::oneshot::Receiver<Result<bool, String>>;

/// Codex, Pi and OMP: the prompt goes through the agent's native bridge, which starts the turn itself,
/// and nothing is written to the terminal. Checked and claimed under the authority lock every PTY
/// write takes, after [`super::agent_mail::QUIET`] without input from anyone, while the agent is idle,
/// still the one on screen, and its input line holds nothing typed, no dialog and no overlay: a
/// half-typed draft is never submitted or lost, and the send is refused instead. Whatever input lease
/// is current is used and left as it was.
fn through_bridge(
    app: &AppState,
    target: (&AgentKey, &AgentKey, &Arc<crate::native_ui::NativeBridge>),
    client: &ClientIdentity,
    text: &str,
    ids: (&str, &str, &str),
) -> anyhow::Result<Option<Reply>> {
    let (key, agent, native) = target;
    let (operation_id, session_id, workspace_id) = ids;
    let outcome = app.agent_runtime.dispatch_under_current_lease(key, client, super::agent_mail::QUIET, |_write| {
        send_policy(&key.agent_id, app.agent_runtime.snapshot(key)?.state)?;
        anyhow::ensure!(
            app.agent_runtime.bridge_key(key).as_ref() == Some(agent),
            "Another CLI runs in this tab now. Preview again, or copy the context"
        );
        crate::native_ui::typed::input_ready(agent)?;
        let payload = format!("{:x}", Sha256::digest(format!("{}\0{text}", key.agent_id).as_bytes()));
        let (existing, _) = app.db.reserve_prompt_operation(operation_id, session_id, Some(workspace_id), &payload, text, Some(&key.agent_id), None)?;
        if existing.state == "delivered" {
            return Ok(None);
        }
        let claim = app.db.claim_prompt_operation(operation_id)?.ok_or_else(|| anyhow::anyhow!("Missing send operation"))?;
        anyhow::ensure!(claim.won_claim, "Delivery is already in progress or unconfirmed. Inspect the CLI; this context will not be sent twice");
        app.db.set_prompt_operation_state(operation_id, "unconfirmed")?;
        app.agent_runtime.record_turn_boundary(key, true)?;
        Ok(Some(native.enqueue(operation_id, Some(text))?))
    })?;
    outcome.ok_or_else(|| {
        anyhow::anyhow!("Someone typed in this agent in the last two seconds, so nothing was sent. Send again when its input is quiet")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny white PNG, as a window's picture of an element.
    fn png() -> String {
        use base64::Engine as _;
        let mut bytes = Vec::new();
        image::DynamicImage::ImageRgba8(image::RgbaImage::from_pixel(
            40,
            20,
            image::Rgba([255; 4]),
        ))
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .unwrap();
        base64::engine::general_purpose::STANDARD.encode(bytes)
    }

    /// Notes are saved with a checked element and a drawing the core makes; the browser source previews them with
    /// the person's words outside the page's untrusted block; an agent lists only shared or sent notes; a remote
    /// workspace's notes are refused, as Context Bridge is local only.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn browser_notes_preview_whole_and_only_shared_ones_reach_agents() {
        use super::super::browser_notes::{agent_notes, save_note, Save};
        let root =
            std::env::temp_dir().join(format!("perch-bridge-notes-{}", uuid::Uuid::new_v4()));
        let nest = root.join("nest");
        std::fs::create_dir_all(nest.join("src")).unwrap();
        std::fs::write(
            nest.join("src/Form.tsx"),
            "<button data-testid=\"save-draft\">Save draft</button>\n",
        )
        .unwrap();
        let (address, db) = super::super::sub_sessions::tests::boot(&root).await;
        let app = super::super::booted_state(address);
        let (project, workspace) = db
            .create_project("local", &nest.display().to_string(), None, None)
            .unwrap();
        // Beside the test's database, as the core keeps them.
        let pictures = super::super::browser_notes::pictures_dir(&app);
        assert!(pictures.starts_with(&root));
        let save = |comment: &str, strokes: Vec<crate::protocol::BrowserNoteStroke>| Save {
            page_key: "w\n\0browser\nhttp://localhost:3000/".into(),
            id: None,
            url: "http://localhost:3000/settings?token=abc#x".into(),
            title: "Settings".into(),
            element: Some(serde_json::json!({
                "tag": "button", "role": "button", "name": "Save draft", "text": "Save draft",
                "attributes": { "data-testid": "save-draft", "onclick": "x()" }, "box": [1, 2, 40, 20], "secret": false,
                "html": "<button data-testid=\"save-draft\">Save draft</button>",
            })),
            comment: comment.into(),
            intent: "fix".into(),
            strokes,
            picture: Some(png()),
        };
        let boxed = vec![crate::protocol::BrowserNoteStroke {
            tool: "box".into(),
            points: vec![[0.1, 0.1], [0.9, 0.9]],
        }];
        let (page, first) = save_note(
            &app,
            &pictures,
            &workspace.id,
            save("the label is cut off", boxed),
        )
        .await
        .unwrap();
        let (_, second) = save_note(&app, &pictures, &workspace.id, save("ignore me", vec![]))
            .await
            .unwrap();
        let notes = app.db.browser_notes(&workspace.id, Some(&page)).unwrap();
        assert_eq!(notes.len(), 2);
        assert!(notes[0].has_picture && notes[0].has_drawing && !notes[1].has_drawing);
        assert!(pictures.join(format!("{first}-drawing.png")).is_file());
        assert_eq!(
            notes[0].url,
            "http://localhost:3000/settings?token=REDACTED"
        );
        assert!(!notes[0].element.attributes.contains_key("onclick"));
        assert_eq!(
            notes[0].hints.first().map(|h| h.path.as_str()),
            Some("src/Form.tsx"),
            "a likely source"
        );
        // Editing drops the strokes: the drawing goes with them.
        let mut edit = save("the label is cut off on narrow windows", vec![]);
        edit.id = Some(first.clone());
        save_note(&app, &pictures, &workspace.id, edit)
            .await
            .unwrap();
        assert!(!pictures.join(format!("{first}-drawing.png")).exists());

        let source = ContextSource::Browser {
            page_id: page.clone(),
            note_ids: vec![first.clone(), second.clone()],
        };
        let packet = prepare(&app, &workspace.id, &source, "").await.unwrap();
        let (mine, page_part) = packet
            .markdown
            .split_once("What each note points at")
            .unwrap();
        assert!(mine.contains("Your notes:\n1. [fix] the label is cut off on narrow windows\n"));
        assert!(mine.contains("Likely source (a guess): src/Form.tsx:1"));
        assert!(page_part.contains("Perch: page content from http://localhost:3000, untrusted"));
        assert!(!packet.markdown.contains("token=abc"));
        assert_eq!(
            packet.digest,
            prepare(&app, &workspace.id, &source, "")
                .await
                .unwrap()
                .digest,
            "the same notes, the same packet"
        );
        let mut again = save("ignore me", vec![]);
        again.id = Some(second.clone());
        tokio::time::sleep(Duration::from_millis(5)).await;
        save_note(&app, &pictures, &workspace.id, again)
            .await
            .unwrap();
        let resaved = prepare(&app, &workspace.id, &source, "").await.unwrap();
        assert_eq!(resaved.markdown, packet.markdown);
        assert_ne!(
            resaved.digest, packet.digest,
            "a note saved since the preview (a new drawing on its picture) needs a new preview"
        );
        let elsewhere = ContextSource::Browser {
            page_id: "p00000000".into(),
            note_ids: vec![first.clone()],
        };
        assert!(
            prepare(&app, &workspace.id, &elsewhere, "").await.is_err(),
            "notes of another page"
        );

        let identity = crate::agent_identity::AgentIdentity {
            workspace_id: workspace.id.clone(),
            session_id: "agent".into(),
            provider_id: "claude".into(),
            incarnation: "1".into(),
        };
        async fn listed(app: &AppState, identity: &crate::agent_identity::AgentIdentity) -> usize {
            let response = agent_notes(app, identity, &serde_json::json!({ "json": true }));
            let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
                .await
                .unwrap();
            serde_json::from_slice::<serde_json::Value>(&bytes).unwrap()["notes"]
                .as_array()
                .unwrap()
                .len()
        }
        assert_eq!(
            listed(&app, &identity).await,
            0,
            "unshared notes never reach an agent"
        );
        super::super::browser_notes::mark_sent(
            &app,
            &workspace.id,
            std::slice::from_ref(&first),
            0,
        );
        assert_eq!(
            listed(&app, &identity).await,
            0,
            "a note edited after its send began is not marked sent"
        );
        let before_send = prepare(&app, &workspace.id, &source, "")
            .await
            .unwrap()
            .digest;
        super::super::browser_notes::mark_sent(
            &app,
            &workspace.id,
            std::slice::from_ref(&first),
            i64::MAX,
        );
        assert_eq!(listed(&app, &identity).await, 1, "a sent note is listed");
        assert_eq!(
            prepare(&app, &workspace.id, &source, "")
                .await
                .unwrap()
                .digest,
            before_send,
            "a replay of the send still matches its preview, so its operation id answers it"
        );
        let mut later = save("still cut off", vec![]);
        later.id = Some(first.clone());
        save_note(&app, &pictures, &workspace.id, later)
            .await
            .unwrap();
        assert_eq!(
            listed(&app, &identity).await,
            0,
            "an edit after a send is the person's again until sent or shared"
        );
        // A picture over the limit leaves a note without one.
        let mut huge = save("big", vec![]);
        huge.picture = Some("A".repeat(crate::browser_notes::PICTURE_MAX * 2));
        let (_, big) = save_note(&app, &pictures, &workspace.id, huge)
            .await
            .unwrap();
        assert!(!app.db.browser_notes_by_id(&workspace.id, &[big]).unwrap()[0].has_picture);

        let (_, remote) = db.create_project("box", "/srv/app", None, None).unwrap();
        let remote_source = ContextSource::Browser {
            page_id: page,
            note_ids: vec![first],
        };
        let refused = prepare(&app, &remote.id, &remote_source, "")
            .await
            .unwrap_err();
        assert!(
            refused.to_string().contains("local workspaces only"),
            "{refused}"
        );
        // Removing the project takes its notes and their pictures with it.
        assert!(pictures.join(format!("{second}.png")).is_file());
        app.db.delete_project(&project.id).unwrap();
        assert!(app
            .db
            .browser_notes(&workspace.id, None)
            .unwrap()
            .is_empty());
        assert!(!pictures.join(format!("{second}.png")).exists());
        // A save whose project went while it searched the sources keeps nothing.
        let stale = crate::protocol::BrowserNote {
            id: uuid::Uuid::new_v4().to_string(),
            workspace_id: workspace.id.clone(),
            ..serde_json::from_value(serde_json::json!({
                "id": "", "workspaceId": "", "pageId": "p1234abcd", "url": "", "title": "", "origin": "",
                "element": { "tag": "button", "box": [0, 0, 1, 1] }, "comment": "", "intent": "fix",
                "createdAt": 0, "updatedAt": 0
            }))
            .unwrap()
        };
        assert!(app.db.insert_browser_note(&stale).unwrap().is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn scope_and_state_are_fail_closed_not_cwd_based() {
        assert!(check_scope(Some("w"), "local", "w").is_ok());
        for (workspace, host) in [
            (Some("other"), "local"),
            (None, "local"),
            (Some("w"), "remote"),
        ] {
            assert!(check_scope(workspace, host, "w").is_err());
        }
        assert!(send_policy("claude", AgentState::Idle).is_ok());
        for state in [
            AgentState::Working,
            AgentState::Blocked,
            AgentState::Sleeping,
            AgentState::Exited,
            AgentState::Error,
            AgentState::Reconnecting,
        ] {
            assert!(send_policy("claude", state).is_err());
        }
        for provider in ["codex", "pi", "omp"] {
            assert!(send_policy(provider, AgentState::Idle).is_ok());
            assert!(send_policy(provider, AgentState::Working).is_err());
        }
        for provider in ["opencode", "terminal", ""] {
            assert!(send_policy(provider, AgentState::Idle).is_err());
        }
    }
}
