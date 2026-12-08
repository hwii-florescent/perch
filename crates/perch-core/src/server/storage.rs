//! The storage job (`storage.*`, capability `storage.v1`): one scan at a time on a blocking thread,
//! its state broadcast whole as `storage.state` (at most every 250 ms while scanning), and cleans of
//! the latest scan's items, named by id. What counts, how it is measured and the recheck before each
//! deletion are `crate::storage`'s; this file only gathers what is in use and runs the job.
//!
//! Who may clean: the WebSocket refuses agent tokens (`authorize_request`), so only a person's own
//! client reaches these handlers, and a paired phone's connection is refused here (v1: a phone does
//! not clean the computer). Local only: the hub never relays `storage.state` to another computer,
//! and a clean never names a path, only ids of the latest scan.

use super::*;
use crate::protocol::{StorageItem, StorageNote, StorageProgress, StorageResult};
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

/// How often a running scan's progress is broadcast.
const PROGRESS_EVERY: Duration = Duration::from_millis(250);

#[derive(Default)]
pub(super) struct StorageJob {
    inner: Mutex<Inner>,
    /// What a test scans instead of this computer.
    #[cfg(test)]
    pub(super) test_context: Mutex<Option<crate::storage::Context>>,
}

#[derive(Default)]
struct Inner {
    scanning: bool,
    cleaning: bool,
    progress: Option<StorageProgress>,
    items: Vec<crate::storage::Item>,
    not_scanned: Vec<StorageNote>,
    freed_bytes: u64,
    results: Vec<StorageResult>,
    scanned_at: Option<i64>,
    error: Option<String>,
    cancel: Option<Arc<AtomicBool>>,
    published: Option<Instant>,
}

fn wire(item: &crate::storage::Item) -> StorageItem {
    StorageItem {
        id: item.id.clone(),
        category: item.category.as_str().to_string(),
        label: item.label.clone(),
        path: item.path.to_string_lossy().into_owned(),
        bytes: item.bytes,
        modified_ms: item.modified_ms,
        lock: item.lock.clone(),
        warning: item.warning.clone(),
        parts: item.parts.len().max(1) as u32,
    }
}

fn message(inner: &Inner) -> ServerMessage {
    ServerMessage::StorageState {
        scanning: inner.scanning,
        cleaning: inner.cleaning,
        progress: inner.progress.clone(),
        items: inner.items.iter().map(wire).collect(),
        not_scanned: inner.not_scanned.clone(),
        freed_bytes: inner.freed_bytes,
        results: inner.results.clone(),
        scanned_at: inner.scanned_at,
        error: inner.error.clone(),
    }
}

fn publish(app: &AppState) {
    let state = {
        let mut inner = app.storage.inner.lock().unwrap();
        inner.published = Some(Instant::now());
        message(&inner)
    };
    let _ = app.hub.hub_events_tx.send(Arc::new(state));
}

/// The state for a new connection, once there is anything to show.
pub(super) fn on_connect(app: &AppState) -> Option<ServerMessage> {
    let inner = app.storage.inner.lock().unwrap();
    (inner.scanned_at.is_some() || inner.scanning || inner.cleaning).then(|| message(&inner))
}

fn refuse(state: &ConnState, message: &str) {
    let _ = state.out_tx.send(ServerMessage::Error {
        message: message.to_string(),
        request_id: None,
        code: Some("storage".into()),
        retryable: false,
    });
}

/// Every daemon id a session of this core can reach: each session's agent terminals (the key is a
/// hash of its workspace, the session and the agent, `agent_runtime::terminal_key`), its plain
/// shells (`shell-<id>`) and the bare session id older terminals used. None when the core's own
/// records cannot be read, so nothing is offered.
fn reachable_daemon_ids(app: &AppState) -> Option<HashSet<String>> {
    let sessions = app.db.list_sessions().ok()?;
    let providers: Vec<String> = app
        .agent_runtime
        .providers()
        .list()
        .into_iter()
        .map(|manifest| manifest.id.to_string())
        .collect();
    let mut ids = HashSet::new();
    for session in &sessions {
        ids.insert(session.id.clone());
        let workspace = session
            .workspace_id
            .clone()
            .unwrap_or_else(|| format!("session-{}", session.id));
        let agents = providers
            .iter()
            .cloned()
            .chain(["terminal".to_string()])
            .chain(session.cli_provider_id.clone())
            .chain(session.last_agent.clone());
        for agent in agents {
            if let Ok(key) = crate::agent_fleet::AgentKey::new(&workspace, &session.id, &agent) {
                ids.insert(crate::agent_runtime::terminal_key(&key));
            }
        }
        for terminal in app.workspace_terminals.list(&session.id).ok()? {
            ids.insert(format!("shell-{}", terminal.id));
        }
    }
    Some(ids)
}

/// perchd's exited sessions that no session of this core can reach. Connects only: a scan never
/// starts a daemon.
fn daemon_history(app: &AppState) -> Option<crate::storage::DaemonHistory> {
    let dir = crate::daemon::dir();
    let client = perchd::client::Client::connect(&perchd::server::socket_path(&dir)).ok()?;
    let sessions = client.list().ok()?;
    let reachable = reachable_daemon_ids(app)?;
    let orphans = sessions
        .into_iter()
        .filter(|session| !session.alive && !reachable.contains(&session.id))
        .map(|session| session.id)
        .collect();
    Some(crate::storage::DaemonHistory {
        dir: dir.join("history"),
        orphans,
    })
}

/// What is in use on this computer now, for a scan or a clean.
fn context(app: &AppState) -> crate::storage::Context {
    #[cfg(test)]
    if let Some(context) = app.storage.test_context.lock().unwrap().clone() {
        return context;
    }
    let sessions = app.db.list_sessions().unwrap_or_default();
    let running = app.running_sessions.lock().unwrap().clone();
    let live_cwds = sessions
        .iter()
        .filter(|session| running.contains(&session.id))
        .map(|session| PathBuf::from(&session.cwd))
        .collect();
    let mut used_paths: Vec<PathBuf> = sessions
        .iter()
        .filter(|session| !session.cwd.is_empty())
        .map(|session| PathBuf::from(&session.cwd))
        .collect();
    used_paths.extend(
        app.db
            .list_workspaces("local", None)
            .unwrap_or_default()
            .into_iter()
            .map(|workspace| PathBuf::from(workspace.path)),
    );
    used_paths.extend(
        worktree_jobs::busy_paths(app)
            .into_iter()
            .map(PathBuf::from),
    );
    // This core's own state: a test core keeps it in a `perch-*` temp folder.
    used_paths.push(crate::daemon::dir());
    used_paths.push(PathBuf::from(&app.default_cwd));
    let used_paths = used_paths
        .into_iter()
        .filter(|path| path.is_absolute())
        .map(|path| std::fs::canonicalize(&path).unwrap_or(path))
        .collect();
    crate::storage::Context {
        home: std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_default(),
        temp: std::env::temp_dir(),
        app_clones: crate::storage::darwin_user_temp_dir()
            .and_then(|temp| temp.parent().map(|dir| dir.join("X"))),
        full_disk_access: crate::storage::full_disk_access(),
        live_cwds,
        used_paths,
        daemon: daemon_history(app),
        tools: cfg!(target_os = "macos"),
        now_ms: crate::storage::now_ms(),
    }
}

pub(super) fn handle_scan(state: &Arc<ConnState>) {
    if state.phone {
        return refuse(state, "A phone cannot scan this computer's storage.");
    }
    let app = state.app.clone();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut inner = app.storage.inner.lock().unwrap();
        if inner.scanning || inner.cleaning {
            return;
        }
        inner.scanning = true;
        inner.error = None;
        inner.results.clear();
        inner.freed_bytes = 0;
        inner.progress = None;
        inner.cancel = Some(cancel.clone());
    }
    publish(&app);
    tokio::task::spawn_blocking(move || {
        let ctx = context(&app);
        let mut progress = |step: crate::storage::Progress| {
            let due = {
                let mut inner = app.storage.inner.lock().unwrap();
                inner.progress = Some(StorageProgress {
                    root: step.root,
                    done: step.done as u32,
                    total: step.total.map(|total| total as u32),
                });
                inner
                    .published
                    .is_none_or(|at| at.elapsed() >= PROGRESS_EVERY)
            };
            if due {
                publish(&app);
            }
        };
        let found = crate::storage::scan(&ctx, &mut progress, &cancel);
        {
            let mut inner = app.storage.inner.lock().unwrap();
            inner.scanning = false;
            inner.progress = None;
            inner.cancel = None;
            // A cancelled scan is dropped: the last finished one stays.
            if !cancel.load(std::sync::atomic::Ordering::SeqCst) {
                let mut items = found.items;
                items.sort_by_key(|item| std::cmp::Reverse(item.bytes));
                inner.items = items;
                inner.not_scanned = found
                    .not_scanned
                    .into_iter()
                    .map(|note| StorageNote {
                        path: note.path,
                        reason: note.reason,
                    })
                    .collect();
                inner.scanned_at = Some(crate::storage::now_ms());
            }
        }
        publish(&app);
    });
}

pub(super) fn handle_cancel(app: &AppState) {
    if let Some(cancel) = &app.storage.inner.lock().unwrap().cancel {
        cancel.store(true, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Removes one exited session's history through perchd, which refuses a live one.
fn remove_history(id: &str) -> Result<(), String> {
    perchd::client::Client::connect(&perchd::server::socket_path(&crate::daemon::dir()))
        .and_then(|client| client.remove(id))
        .map_err(|error| error.to_string())
}

pub(super) fn handle_clean(state: &Arc<ConnState>, ids: Vec<String>) {
    if state.phone {
        return refuse(state, "A phone cannot clean this computer's storage.");
    }
    let app = state.app.clone();
    let chosen = {
        let mut inner = app.storage.inner.lock().unwrap();
        if inner.scanning || inner.cleaning {
            drop(inner);
            return refuse(state, "Wait for the scan or the clean that is running.");
        }
        inner.cleaning = true;
        inner.results.clear();
        inner.freed_bytes = 0;
        let mut asked = HashSet::new();
        let mut chosen = Vec::new();
        for id in ids {
            if !asked.insert(id.clone()) {
                continue;
            }
            match inner.items.iter().find(|item| item.id == id) {
                Some(item) => chosen.push(item.clone()),
                None => inner.results.push(StorageResult {
                    id,
                    ok: false,
                    error: Some("Not in the latest scan".into()),
                }),
            }
        }
        chosen
    };
    publish(&app);
    tokio::task::spawn_blocking(move || {
        let ctx = context(&app);
        let mut probe = crate::storage::Probe::new(ctx.tools);
        for item in chosen {
            // One failure never stops the others.
            let (outcome, removed) = match crate::storage::recheck(&item, &mut probe) {
                Ok(parts) => (crate::storage::remove(&item, &parts, &remove_history), true),
                Err(reason) => (Err(reason), false),
            };
            // Only this item is measured again: the totals follow without a rescan.
            let left = crate::storage::refresh(&item, &ctx, &mut probe);
            {
                let mut inner = app.storage.inner.lock().unwrap();
                if removed {
                    let after = left.as_ref().map_or(0, |left| left.bytes);
                    inner.freed_bytes += item.bytes.saturating_sub(after);
                }
                match (
                    left,
                    inner.items.iter().position(|known| known.id == item.id),
                ) {
                    (Some(left), Some(at)) => inner.items[at] = left,
                    (None, Some(at)) => {
                        inner.items.remove(at);
                    }
                    _ => {}
                }
                inner.results.push(StorageResult {
                    id: item.id.clone(),
                    ok: outcome.is_ok(),
                    error: outcome.err(),
                });
            }
            publish(&app);
        }
        app.storage.inner.lock().unwrap().cleaning = false;
        publish(&app);
    });
}

#[cfg(test)]
mod tests {
    use super::super::sub_sessions::tests::boot_with;
    use super::*;
    use futures::{SinkExt, StreamExt};
    use serde_json::{json, Value};
    use tokio_tungstenite::tungstenite::Message;

    /// Removes a test's folder when the test ends, pass or fail.
    struct Scratch(PathBuf);

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn cargo_target(target: &std::path::Path) {
        std::fs::create_dir_all(target.join("debug")).unwrap();
        std::fs::write(
            target.join("CACHEDIR.TAG"),
            "Signature: 8a477f597d28d172789f06886806bc55\n",
        )
        .unwrap();
        std::fs::write(target.join("debug/app"), vec![1u8; 20_000]).unwrap();
    }

    type Socket = tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >;

    async fn send(socket: &mut Socket, message: Value) {
        socket
            .send(Message::Text(message.to_string()))
            .await
            .unwrap();
    }

    /// The next `storage.state` for which `done` holds.
    async fn state_until(socket: &mut Socket, done: impl Fn(&Value) -> bool) -> Value {
        loop {
            let next = tokio::time::timeout(Duration::from_secs(20), socket.next())
                .await
                .expect("a storage.state in time")
                .unwrap()
                .unwrap();
            let Message::Text(text) = next else { continue };
            let value: Value = serde_json::from_str(&text).unwrap();
            if value["type"] == "storage.state" && done(&value) {
                return value;
            }
        }
    }

    /// A booted core scans a test home folder, broadcasts the result, and a clean deletes only the
    /// ticked item: an unknown id and an item swapped after the scan are refused with a reason.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_scan_is_broadcast_and_a_clean_deletes_only_checked_ticked_items() {
        let root = std::env::temp_dir().join(format!("perch-storage-ws-{}", Uuid::new_v4()));
        let scratch = Scratch(root.clone());
        let home = root.join("home");
        cargo_target(&home.join("alpha/target"));
        cargo_target(&home.join("beta/target"));
        cargo_target(&home.join("gamma/target"));
        let home = std::fs::canonicalize(&home).unwrap();
        let local_ui = crate::local_ui::LocalUi::in_process();
        let token = local_ui.token().to_string();
        let (address, _db) = boot_with(&root, local_ui).await;
        let app = super::super::booted_state(address);
        *app.storage.test_context.lock().unwrap() = Some(crate::storage::Context {
            home: home.clone(),
            temp: root.join("temp"),
            now_ms: crate::storage::now_ms(),
            ..Default::default()
        });
        let (mut socket, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{address}/ws"), Some(&token)).unwrap(),
        )
        .await
        .unwrap();

        send(&mut socket, json!({"type": "storage.scan"})).await;
        let scanned = state_until(&mut socket, |s| {
            s["scanning"] == false && s["scannedAt"].is_i64()
        })
        .await;
        let items = scanned["items"].as_array().unwrap();
        assert_eq!(items.len(), 3, "{scanned}");
        let id_of = |label: &str| {
            items.iter().find(|item| item["label"] == label).unwrap()["id"]
                .as_str()
                .unwrap()
                .to_string()
        };
        let (alpha, beta) = (id_of("alpha/target"), id_of("beta/target"));
        assert_eq!(items[0]["category"], "build");
        assert!(items[0]["bytes"].as_u64().unwrap() >= 20_000);

        // beta is swapped for another folder after the scan.
        std::fs::remove_dir_all(home.join("beta/target")).unwrap();
        cargo_target(&home.join("beta/target"));
        send(
            &mut socket,
            json!({"type": "storage.clean", "ids": [alpha, beta, "not-an-id"]}),
        )
        .await;
        let cleaned = state_until(&mut socket, |s| {
            s["cleaning"] == false && s["results"].as_array().is_some_and(|r| r.len() == 3)
        })
        .await;
        let result = |id: &str| {
            cleaned["results"]
                .as_array()
                .unwrap()
                .iter()
                .find(|r| r["id"] == id)
                .unwrap()
                .clone()
        };
        assert_eq!(result(&alpha)["ok"], true, "{cleaned}");
        assert_eq!(result(&beta)["error"], "It was replaced after the scan");
        assert_eq!(result("not-an-id")["error"], "Not in the latest scan");
        assert!(!home.join("alpha/target").exists());
        assert!(home.join("beta/target/debug/app").exists());
        assert!(home.join("gamma/target/debug/app").exists());
        // The totals follow without a rescan: alpha is gone, the swapped beta is no longer the
        // scanned item, gamma stays.
        let left: Vec<&str> = cleaned["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|item| item["label"].as_str().unwrap())
            .collect();
        assert_eq!(left, ["gamma/target"]);
        assert!(cleaned["freedBytes"].as_u64().unwrap() >= 20_000);

        // A new connection is sent the latest state at once.
        let (mut late, _) = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{address}/ws"), Some(&token)).unwrap(),
        )
        .await
        .unwrap();
        let first = state_until(&mut late, |_| true).await;
        assert_eq!(first["items"].as_array().unwrap().len(), 1);
        drop(scratch);
    }

    /// An agent's token never reaches `storage.clean`: the socket refuses it before any message.
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn an_agent_token_cannot_open_the_socket_that_cleans() {
        use crate::agent_identity::IdentityStore;
        let root = std::env::temp_dir().join(format!("perch-storage-agent-{}", Uuid::new_v4()));
        let scratch = Scratch(root.clone());
        std::fs::create_dir_all(&root).unwrap();
        let (address, db) = boot_with(&root, crate::local_ui::LocalUi::in_process()).await;
        let agent = db
            .issue(&crate::agent_fleet::AgentKey::new("w", "s", "claude").unwrap())
            .unwrap()
            .token;
        let refused = tokio_tungstenite::connect_async(
            crate::hub::socket_request(&format!("ws://{address}/ws"), Some(&agent)).unwrap(),
        )
        .await
        .unwrap_err();
        match refused {
            tokio_tungstenite::tungstenite::Error::Http(response) => {
                assert_eq!(response.status(), 403)
            }
            other => panic!("expected a refusal, got {other:?}"),
        }
        drop(scratch);
    }
}
