//! Persistent shell panes. The database owns pane identity; this one host-wide
//! registry owns PTYs and bounded replay. Releasing a view never kills a shell.

use crate::agent_persistence::SqliteConnectionAdapter;
use crate::db::HistoryDb;
use crate::terminal::TerminalReplay as Replay;
pub use crate::terminal::MAX_TERMINAL_REPLAY_BYTES;
use crate::terminal::{AgentTerminalRegistry, TerminalDataListener, TerminalExitListener};
use anyhow::{anyhow, bail};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

const MAX_VIEWERS: usize = 32;

pub(crate) const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS workspace_terminals (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    pane_id TEXT NOT NULL,
    cwd TEXT NOT NULL,
    cols INTEGER NOT NULL,
    rows INTEGER NOT NULL,
    backend TEXT NOT NULL,
    state TEXT NOT NULL,
    exit_code INTEGER,
    UNIQUE(session_id, pane_id)
);";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTerminal {
    pub id: String,
    pub session_id: String,
    pub workspace_id: String,
    pub pane_id: String,
    pub cwd: String,
    pub cols: u16,
    pub rows: u16,
    /// daemon survives a core restart; process (in-process fallback) survives
    /// client detachment only.
    pub backend: String,
    /// starting, running, exited, or lost (requires an explicit new shell).
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    /// perchd's id of the running shell process; not stored, read at reply time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime_incarnation: Option<String>,
    /// Set by a hub on a terminal relayed from that host.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host_id: Option<String>,
}

fn read_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<WorkspaceTerminal> {
    Ok(WorkspaceTerminal {
        id: row.get(0)?,
        session_id: row.get(1)?,
        workspace_id: row.get(2)?,
        pane_id: row.get(3)?,
        cwd: row.get(4)?,
        cols: row.get(5)?,
        rows: row.get(6)?,
        backend: row.get(7)?,
        state: row.get(8)?,
        exit_code: row.get(9)?,
        runtime_incarnation: None,
        host_id: None,
    })
}

const SELECT: &str = "SELECT id, session_id, workspace_id, pane_id, cwd, cols, rows, backend, state, exit_code FROM workspace_terminals";

struct Viewer {
    on_data: TerminalDataListener,
    on_exit: TerminalExitListener,
}

#[derive(Default)]
struct Stream {
    replay: Replay,
    viewers: HashMap<String, Viewer>,
}

pub struct WorkspaceTerminals {
    db: Arc<HistoryDb>,
    runtime: Arc<AgentTerminalRegistry>,
    /// Serializes reserve/spawn/close, including simultaneous browser opens.
    operations: Mutex<()>,
    streams: Arc<Mutex<HashMap<String, Stream>>>,
}

impl WorkspaceTerminals {
    pub fn new(db: Arc<HistoryDb>) -> anyhow::Result<Self> {
        db.with_connection(|conn| {
            conn.execute_batch(SCHEMA)?;
            Ok(())
        })?;
        Ok(Self {
            db,
            runtime: Arc::new(AgentTerminalRegistry::new(Arc::new(|_| {}))),
            operations: Mutex::new(()),
            streams: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    /// The session's panes, each running one with its process's incarnation
    /// (from this core's attachment, or perchd when none is attached here).
    pub fn list(&self, session_id: &str) -> anyhow::Result<Vec<WorkspaceTerminal>> {
        let mut rows = self.rows(session_id)?;
        for row in rows.iter_mut().filter(|row| row.state == "running") {
            let key = format!("shell-{}", row.id);
            row.runtime_incarnation = match self.runtime.runtime_identity(&key) {
                Some(identity) => identity.incarnation,
                None => crate::daemon::session_info(&key)
                    .incarnation
                    .filter(|_| row.backend == "daemon"),
            };
        }
        Ok(rows)
    }

    fn rows(&self, session_id: &str) -> anyhow::Result<Vec<WorkspaceTerminal>> {
        self.db.with_connection(|conn| {
            let mut statement =
                conn.prepare(&format!("{SELECT} WHERE session_id = ?1 ORDER BY rowid"))?;
            let rows = statement.query_map(params![session_id], read_row)?;
            Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
        })
    }

    fn reserve(
        &self,
        session_id: &str,
        pane_id: &str,
        cols: u16,
        rows: u16,
    ) -> anyhow::Result<(WorkspaceTerminal, bool)> {
        if pane_id.is_empty() || pane_id.len() > 256 || pane_id.chars().any(char::is_control) {
            bail!("invalid terminal pane id");
        }
        if cols == 0 || rows == 0 || cols > 1000 || rows > 1000 {
            bail!("invalid terminal dimensions");
        }
        let session = self
            .db
            .get_session(session_id)?
            .ok_or_else(|| anyhow!("unknown session"))?;
        if session.host_id != "local" {
            bail!("terminal must be opened on its owning host");
        }
        let workspace_id = session
            .workspace_id
            .ok_or_else(|| anyhow!("session has no workspace"))?;
        self.db.with_connection(|conn| {
            let tx = conn.transaction()?;
            if let Some(row) = tx.query_row(&format!("{SELECT} WHERE session_id = ?1 AND pane_id = ?2"), params![session_id, pane_id], read_row).optional()? {
                tx.commit()?;
                return Ok((row, false));
            }
            let row = WorkspaceTerminal {
                id: uuid::Uuid::new_v4().to_string(), session_id: session_id.to_string(), workspace_id,
                pane_id: pane_id.to_string(), cwd: session.cwd, cols, rows,
                backend: "pending".to_string(), state: "starting".to_string(), exit_code: None,
                runtime_incarnation: None, host_id: None,
            };
            tx.execute("INSERT INTO workspace_terminals (id, session_id, workspace_id, pane_id, cwd, cols, rows, backend, state) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)", params![row.id, row.session_id, row.workspace_id, row.pane_id, row.cwd, cols, rows, row.backend, row.state])?;
            tx.commit()?;
            Ok((row, true))
        })
    }

    fn update(&self, row: &WorkspaceTerminal) -> anyhow::Result<()> {
        self.db.with_connection(|conn| {
            conn.execute("UPDATE workspace_terminals SET cols = ?2, rows = ?3, backend = ?4, state = ?5, exit_code = ?6 WHERE id = ?1 AND state != 'exited'", params![row.id, row.cols, row.rows, row.backend, row.state, row.exit_code])?;
            Ok(())
        })
    }

    /// `ready` runs under the replay lock, before any live bytes can overtake
    /// the snapshot. It should enqueue the opened reply on the WS writer.
    ///
    /// With `expected_incarnation` the open only attaches to that exact live
    /// process: no row is created and no shell is started; anything else is a
    /// [`RuntimeRefusal`](crate::daemon::RuntimeRefusal).
    #[allow(clippy::too_many_arguments)]
    pub fn open(
        &self,
        session_id: &str,
        pane_id: &str,
        viewer_id: &str,
        cols: u16,
        rows: u16,
        login_shell: bool,
        expected_incarnation: Option<&str>,
        on_data: TerminalDataListener,
        on_exit: TerminalExitListener,
        ready: impl FnOnce(&WorkspaceTerminal, String),
    ) -> anyhow::Result<()> {
        use crate::daemon::{RuntimeRefusal, RuntimeState, SessionRuntime};
        let _operation = self.operations.lock().unwrap();
        let (mut row, created) = match expected_incarnation {
            Some(_) => {
                let row = self
                    .rows(session_id)?
                    .into_iter()
                    .find(|row| row.pane_id == pane_id)
                    .ok_or_else(|| {
                        RuntimeRefusal::new(
                            "runtime_exited",
                            "This terminal was closed; it was not reopened.",
                        )
                    })?;
                (row, false)
            }
            None => self.reserve(session_id, pane_id, cols, rows)?,
        };
        let key = format!("shell-{}", row.id);
        let identity = self.runtime.runtime_identity(&key);
        if let Some(expected) = expected_incarnation {
            let runtime = match &identity {
                Some(identity) => SessionRuntime {
                    state: RuntimeState::Alive,
                    incarnation: identity.incarnation.clone(),
                    exit_code: None,
                },
                None => crate::daemon::session_info(&key),
            };
            crate::daemon::expect_incarnation(&runtime, expected)?;
        }
        let verified = expected_incarnation.is_some();
        if identity.is_none() && (verified || !matches!(row.state.as_str(), "exited" | "lost")) {
            // Once a launch may have happened, an absent process must never
            // be silently replaced by a fresh shell with an empty context.
            let resumable =
                verified || (row.backend == "daemon" && crate::daemon::session_alive(&key));
            if !created && !resumable {
                row.state = "lost".to_string();
                self.update(&row)?;
            } else {
                self.streams
                    .lock()
                    .unwrap()
                    .entry(row.id.clone())
                    .or_insert_with(|| Stream {
                        replay: Replay::new(row.cols, row.rows),
                        viewers: HashMap::new(),
                    });
                let streams = self.streams.clone();
                let id = row.id.clone();
                let data = Arc::new(move |_: String, text: String| {
                    let mut streams = streams.lock().unwrap();
                    if let Some(stream) = streams.get_mut(&id) {
                        stream.replay.push(&text);
                        for viewer in stream.viewers.values() {
                            (viewer.on_data)(id.clone(), text.clone());
                        }
                    }
                });
                let streams = self.streams.clone();
                let id = row.id.clone();
                let db = self.db.clone();
                let exit = Arc::new(move |_: String, code: i32| {
                    let lost = code == crate::terminal::TRANSPORT_LOST;
                    let _ = db.with_connection(|conn| {
                        conn.execute("UPDATE workspace_terminals SET state = ?3, exit_code = ?2 WHERE id = ?1",
                            params![id, if lost { None } else { Some(code) }, if lost { "running" } else { "exited" }])?;
                        Ok(())
                    });
                    let streams = streams.lock().unwrap();
                    if let Some(stream) = streams.get(&id) {
                        for viewer in stream.viewers.values() {
                            (viewer.on_exit)(id.clone(), code);
                        }
                    }
                });
                let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
                let mut command = vec![shell];
                if login_shell {
                    command.push("-l".to_string());
                }
                let attached = if resumable {
                    self.runtime.attach_existing(
                        &key,
                        "host-runtime",
                        cols,
                        rows,
                        Some(row.cwd.clone()),
                        data,
                        exit,
                    )
                } else {
                    self.runtime.attach(
                        &key,
                        "host-runtime",
                        cols,
                        rows,
                        Some(row.cwd.clone()),
                        command,
                        data,
                        exit,
                    )
                };
                if let Err(error) = attached {
                    if created {
                        row.state = "lost".to_string();
                        self.update(&row)?;
                    }
                    return Err(error.context("could not open persistent shell"));
                }
                row.backend = if self
                    .runtime
                    .runtime_identity(&key)
                    .is_some_and(|identity| identity.daemon_session.is_some())
                {
                    "daemon"
                } else {
                    "process"
                }
                .to_string();
                row.state = "running".to_string();
                self.update(&row)?;
            }
        }
        let attached = self
            .runtime
            .runtime_identity(&key)
            .and_then(|identity| identity.incarnation);
        if let Some(expected) = expected_incarnation {
            // Between the check and the attach another process took the key.
            if attached.as_deref() != Some(expected) {
                return Err(RuntimeRefusal::new(
                    "runtime_incarnation_changed",
                    "A different process now runs here. Nothing was attached.",
                )
                .into());
            }
        }
        let mut streams = self.streams.lock().unwrap();
        // The process can exit during attach. Never resurrect its persisted
        // running state or publish a stale ready snapshot after its exit.
        row = self
            .rows(session_id)?
            .into_iter()
            .find(|candidate| candidate.id == row.id)
            .ok_or_else(|| anyhow!("terminal was closed"))?;
        if row.state == "running" {
            row.runtime_incarnation = attached;
        }
        let stream = streams.entry(row.id.clone()).or_default();
        if stream.viewers.len() >= MAX_VIEWERS && !stream.viewers.contains_key(viewer_id) {
            bail!("terminal viewer limit reached");
        }
        ready(&row, stream.replay.text());
        stream
            .viewers
            .insert(viewer_id.to_string(), Viewer { on_data, on_exit });
        Ok(())
    }

    pub fn release(&self, terminal_id: &str, viewer_id: &str) {
        if let Some(stream) = self.streams.lock().unwrap().get_mut(terminal_id) {
            stream.viewers.remove(viewer_id);
        }
    }

    pub fn release_connection(&self, viewer_id: &str) {
        let prefix = format!("{viewer_id}:");
        for stream in self.streams.lock().unwrap().values_mut() {
            stream
                .viewers
                .retain(|id, _| id != viewer_id && !id.starts_with(&prefix));
        }
    }

    pub fn contains(&self, terminal_id: &str) -> bool {
        self.streams.lock().unwrap().contains_key(terminal_id)
    }

    pub fn input(&self, terminal_id: &str, viewer_id: &str, data: &str) -> anyhow::Result<()> {
        if data.len() > MAX_TERMINAL_REPLAY_BYTES {
            bail!("terminal input exceeds limit");
        }
        let streams = self.streams.lock().unwrap();
        if !streams.get(terminal_id).is_some_and(|stream| {
            stream.viewers.contains_key(viewer_id)
                || stream
                    .viewers
                    .keys()
                    .any(|id| id.starts_with(&format!("{viewer_id}:")))
        }) {
            bail!("terminal is not attached to this view");
        }
        drop(streams);
        self.runtime.input(&format!("shell-{terminal_id}"), data);
        Ok(())
    }

    pub fn resize(
        &self,
        terminal_id: &str,
        viewer_id: &str,
        cols: u16,
        rows: u16,
    ) -> anyhow::Result<()> {
        if cols == 0 || rows == 0 || cols > 1000 || rows > 1000 {
            bail!("invalid terminal dimensions");
        }
        let streams = self.streams.lock().unwrap();
        if !streams.get(terminal_id).is_some_and(|stream| {
            stream.viewers.contains_key(viewer_id)
                || stream
                    .viewers
                    .keys()
                    .any(|id| id.starts_with(&format!("{viewer_id}:")))
        }) {
            bail!("terminal is not attached to this view");
        }
        drop(streams);
        self.runtime
            .resize(&format!("shell-{terminal_id}"), cols, rows);
        self.db.with_connection(|conn| {
            conn.execute(
                "UPDATE workspace_terminals SET cols = ?2, rows = ?3 WHERE id = ?1",
                params![terminal_id, cols, rows],
            )?;
            Ok(())
        })?;
        Ok(())
    }

    /// Closing is explicit and scoped to the session, unlike releasing a view.
    /// With `expected_incarnation` a different process now in the pane is
    /// refused, never stopped. Returns whether a running process was stopped
    /// (false: it had already exited).
    pub fn close(
        &self,
        session_id: &str,
        terminal_id: &str,
        expected_incarnation: Option<&str>,
    ) -> anyhow::Result<bool> {
        let _operation = self.operations.lock().unwrap();
        self.close_locked(session_id, terminal_id, expected_incarnation)
    }

    /// Archiving a session closes its shells: nothing it leaves running is
    /// out of sight.
    pub fn close_session(&self, session_id: &str) -> anyhow::Result<()> {
        let _operation = self.operations.lock().unwrap();
        self.close_all_locked(session_id)
    }

    /// Deleting a session also closes its shells under the same spawn lock.
    pub fn delete_session(&self, session_id: &str) -> anyhow::Result<()> {
        let _operation = self.operations.lock().unwrap();
        self.close_all_locked(session_id)?;
        self.db.delete_session(session_id)
    }

    fn close_all_locked(&self, session_id: &str) -> anyhow::Result<()> {
        for terminal in self.rows(session_id)? {
            self.close_locked(session_id, &terminal.id, None)?;
        }
        Ok(())
    }

    fn close_locked(
        &self,
        session_id: &str,
        terminal_id: &str,
        expected_incarnation: Option<&str>,
    ) -> anyhow::Result<bool> {
        use crate::daemon::{RuntimeRefusal, RuntimeState};
        let exists = self
            .rows(session_id)?
            .iter()
            .any(|row| row.id == terminal_id);
        if !exists {
            bail!("terminal does not belong to this session");
        }
        let key = format!("shell-{terminal_id}");
        let runtime = crate::daemon::session_info(&key);
        if let Some(expected) = expected_incarnation {
            if runtime.state != RuntimeState::Exited {
                crate::daemon::expect_incarnation(&runtime, expected)?;
            }
        }
        // Do not forget the pane until the daemon confirms its process stopped.
        // A transport error leaves it visible and retryable, not orphaned.
        if !crate::daemon::terminate(&key) {
            return Err(RuntimeRefusal::new(
                "stop_unconfirmed",
                "could not confirm shell stopped; terminal retained. Reconnect and retry",
            )
            .into());
        }
        crate::daemon::discard(&key);
        self.db.with_connection(|conn| {
            conn.execute(
                "DELETE FROM workspace_terminals WHERE id = ?1 AND session_id = ?2",
                params![terminal_id, session_id],
            )?;
            Ok(())
        })?;
        if let Some(stream) = self.streams.lock().unwrap().remove(terminal_id) {
            // The child waiter runs later; publish closure before discarding
            // its subscribers so every device stops showing a live shell.
            for viewer in stream.viewers.values() {
                (viewer.on_exit)(terminal_id.to_string(), -1);
            }
        }
        Ok(runtime.state != RuntimeState::Exited)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn replay_is_bounded_and_keeps_utf8_valid() {
        let mut replay = Replay::default();
        for _ in 0..100 {
            replay.push(&"🙂".repeat(1000));
        }
        assert!(replay.text().len() <= MAX_TERMINAL_REPLAY_BYTES);
        assert!(!replay.text().contains('\u{fffd}'));
        replay.push(&"🙂".repeat(MAX_TERMINAL_REPLAY_BYTES));
        assert!(replay.text().len() <= MAX_TERMINAL_REPLAY_BYTES);
        assert!(!replay.text().contains('\u{fffd}'));
    }

    #[test]
    fn shell_survives_view_release_and_panes_keep_separate_identity() {
        let db = Arc::new(HistoryDb::open(":memory:").unwrap());
        db.create_session("shell-test", "/tmp").unwrap();
        let manager = WorkspaceTerminals::new(db).unwrap();
        let mut first = None;
        manager
            .open(
                "shell-test",
                "pane-one",
                "viewer",
                80,
                24,
                false,
                None,
                Arc::new(|_, _| {}),
                Arc::new(|_, _| {}),
                |row, _| first = Some(row.clone()),
            )
            .unwrap();
        let first = first.unwrap();
        manager
            .input(
                &first.id,
                "viewer",
                "printf 'PERSISTED_%s\\n' SHELL_SENTINEL\r",
            )
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while !manager.streams.lock().unwrap()[&first.id]
            .replay
            .text()
            .contains("PERSISTED_SHELL_SENTINEL")
            && Instant::now() < deadline
        {
            std::thread::sleep(Duration::from_millis(10));
        }
        manager.release(&first.id, "viewer");
        assert!(manager.input(&first.id, "viewer", "wrong\r").is_err());
        let mut restored = None;
        let mut replay = String::new();
        manager
            .open(
                "shell-test",
                "pane-one",
                "viewer-two",
                80,
                24,
                false,
                None,
                Arc::new(|_, _| {}),
                Arc::new(|_, _| {}),
                |row, text| {
                    restored = Some(row.clone());
                    replay = text;
                },
            )
            .unwrap();
        let mut second = None;
        manager
            .open(
                "shell-test",
                "pane-two",
                "viewer-two",
                80,
                24,
                false,
                None,
                Arc::new(|_, _| {}),
                Arc::new(|_, _| {}),
                |row, _| second = Some(row.clone()),
            )
            .unwrap();
        let second = second.unwrap();
        // Stop fixture processes before assertions so failures cannot leak shells.
        manager.close("shell-test", &first.id, None).unwrap();
        manager.close("shell-test", &second.id, None).unwrap();
        assert_eq!(restored.unwrap().id, first.id);
        assert_ne!(first.id, second.id);
        assert!(replay.contains("PERSISTED_SHELL_SENTINEL"));
        assert!(manager.list("shell-test").unwrap().is_empty());
    }

    #[test]
    fn missing_persisted_backend_is_lost_without_spawning_a_replacement() {
        let db = Arc::new(HistoryDb::open(":memory:").unwrap());
        db.create_session("lost-shell", "/tmp").unwrap();
        let manager = WorkspaceTerminals::new(db.clone()).unwrap();
        for backend in ["process", "daemon", "tmux", "pending"] {
            let (mut row, _) = manager.reserve("lost-shell", backend, 80, 24).unwrap();
            row.backend = backend.into();
            row.state = "running".into();
            manager.update(&row).unwrap();
            let mut state = String::new();
            manager
                .open(
                    "lost-shell",
                    backend,
                    "viewer",
                    80,
                    24,
                    false,
                    None,
                    Arc::new(|_, _| {}),
                    Arc::new(|_, _| {}),
                    |row, _| state = row.state.clone(),
                )
                .unwrap();
            assert_eq!(state, "lost");
            assert!(manager
                .runtime
                .runtime_identity(&format!("shell-{}", row.id))
                .is_none());
            manager.close("lost-shell", &row.id, None).unwrap();
        }
        manager.delete_session("lost-shell").unwrap();
        assert!(db.get_session("lost-shell").unwrap().is_none());
    }

    fn open_pane(
        manager: &WorkspaceTerminals,
        session: &str,
        pane: &str,
        expected: Option<&str>,
    ) -> anyhow::Result<WorkspaceTerminal> {
        let mut opened = None;
        manager.open(
            session,
            pane,
            "viewer",
            80,
            24,
            false,
            expected,
            Arc::new(|_, _| {}),
            Arc::new(|_, _| {}),
            |row, _| opened = Some(row.clone()),
        )?;
        Ok(opened.unwrap())
    }

    fn refusal(error: anyhow::Error) -> &'static str {
        crate::daemon::RuntimeRefusal::find(&error)
            .map(|refusal| refusal.code)
            .unwrap_or_else(|| panic!("not a refusal: {error}"))
    }

    fn wait_detached(manager: &WorkspaceTerminals, key: &str) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while manager.runtime.runtime_identity(key).is_some() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(manager.runtime.runtime_identity(key).is_none());
    }

    /// A reattach that names its process never starts one: an exited shell
    /// stays exited and perchd holds no new session.
    #[test]
    fn attach_only_open_of_an_exited_shell_never_relaunches() {
        let db = Arc::new(HistoryDb::open(":memory:").unwrap());
        db.create_session("attach-only", "/tmp").unwrap();
        let manager = WorkspaceTerminals::new(db).unwrap();
        let row = open_pane(&manager, "attach-only", "pane", None).unwrap();
        let incarnation = row
            .runtime_incarnation
            .clone()
            .expect("opened shell names its process");
        assert_eq!(
            manager.list("attach-only").unwrap()[0]
                .runtime_incarnation
                .as_deref(),
            Some(incarnation.as_str())
        );
        // A reattach to the same process attaches.
        let again = open_pane(&manager, "attach-only", "pane", Some(&incarnation)).unwrap();
        assert_eq!(again.id, row.id);

        let key = format!("shell-{}", row.id);
        assert!(crate::daemon::terminate(&key));
        wait_detached(&manager, &key);
        let client = crate::daemon::client().unwrap();
        let error = open_pane(&manager, "attach-only", "pane", Some(&incarnation)).unwrap_err();
        assert_eq!(refusal(error), "runtime_exited");
        // Other tests share this daemon, so look at this key, not a count.
        let info = client.session(&key).unwrap().unwrap();
        assert!(!info.alive, "nothing was launched");
        assert_eq!(info.cleanup.incarnation, incarnation);
        // A pane that does not exist is not created by an attach-only open.
        let error = open_pane(&manager, "attach-only", "other", Some(&incarnation)).unwrap_err();
        assert_eq!(refusal(error), "runtime_exited");
        assert_eq!(manager.list("attach-only").unwrap().len(), 1);
        manager.close("attach-only", &row.id, None).unwrap();
    }

    /// A later process under the same key is told apart from the one a view
    /// shows: the stale view can neither attach to it nor stop it.
    #[test]
    fn a_stale_incarnation_cannot_attach_to_or_close_a_later_process() {
        let db = Arc::new(HistoryDb::open(":memory:").unwrap());
        db.create_session("reused-key", "/tmp").unwrap();
        let manager = WorkspaceTerminals::new(db).unwrap();
        let row = open_pane(&manager, "reused-key", "pane", None).unwrap();
        let old = row.runtime_incarnation.clone().unwrap();
        let key = format!("shell-{}", row.id);
        let client = crate::daemon::client().unwrap();
        assert!(crate::daemon::terminate(&key));
        wait_detached(&manager, &key);
        client.remove(&key).unwrap();
        let new = client
            .create(
                &key,
                vec!["/bin/sh".into()],
                Some("/tmp".into()),
                vec![],
                80,
                24,
            )
            .unwrap()
            .incarnation
            .unwrap();
        assert_ne!(old, new);

        let error = open_pane(&manager, "reused-key", "pane", Some(&old)).unwrap_err();
        assert_eq!(refusal(error), "runtime_incarnation_changed");
        let error = manager
            .close("reused-key", &row.id, Some(&old))
            .unwrap_err();
        assert_eq!(refusal(error), "runtime_incarnation_changed");
        assert!(
            client.session(&key).unwrap().unwrap().alive,
            "the later process was not stopped"
        );
        assert_eq!(
            manager.list("reused-key").unwrap().len(),
            1,
            "the pane stays"
        );

        assert!(manager.close("reused-key", &row.id, Some(&new)).unwrap());
        assert!(manager.list("reused-key").unwrap().is_empty());
    }

    #[test]
    fn shells_are_uncapped_and_archiving_closes_every_one() {
        let db = Arc::new(HistoryDb::open(":memory:").unwrap());
        db.create_session("many-shells", "/tmp").unwrap();
        let manager = WorkspaceTerminals::new(db.clone()).unwrap();
        for pane in 0..70 {
            manager
                .reserve("many-shells", &format!("pane-{pane}"), 80, 24)
                .unwrap();
        }
        assert_eq!(manager.list("many-shells").unwrap().len(), 70);
        manager.close_session("many-shells").unwrap();
        assert!(manager.list("many-shells").unwrap().is_empty());
        assert!(db.get_session("many-shells").unwrap().is_some());
    }
}
