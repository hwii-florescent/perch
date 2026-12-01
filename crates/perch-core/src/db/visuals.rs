//! `chat_visuals`: what agents showed with `perch show` (`crate::visuals`), one row per copy the core keeps under
//! [`HistoryDb::visuals_root`]. The per-session caps, and that the session still exists, are checked in the same
//! transaction as the insert.

use super::*;
use crate::protocol::NativeUiVisual;
use crate::visuals::{MAX_PER_SESSION, MAX_SESSION_BYTES};

/// One visual as kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VisualRow {
    pub id: String,
    pub session_id: String,
    /// The transcript block it is drawn after (`native_ui::transcript::visual_anchor`); empty: the end.
    pub after: String,
    pub kind: String,
    pub mime: String,
    pub title: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Relative to the session's Workspace; None for a file from the run's notes folder.
    pub source_path: Option<String>,
    pub bytes: u64,
    pub sha256: String,
    pub created_at: i64,
}

impl VisualRow {
    pub fn wire(&self) -> NativeUiVisual {
        NativeUiVisual {
            id: self.id.clone(),
            after: self.after.clone(),
            kind: self.kind.clone(),
            title: self.title.clone(),
            width: self.width,
            height: self.height,
            path: self.source_path.clone(),
        }
    }
}

const COLUMNS: &str =
    "id, session_id, after_block, kind, mime, title, width, height, source_path, bytes, sha256, created_at";

fn row_of(row: &rusqlite::Row<'_>) -> rusqlite::Result<VisualRow> {
    Ok(VisualRow {
        id: row.get(0)?,
        session_id: row.get(1)?,
        after: row.get(2)?,
        kind: row.get(3)?,
        mime: row.get(4)?,
        title: row.get(5)?,
        width: row.get(6)?,
        height: row.get(7)?,
        source_path: row.get(8)?,
        bytes: row.get::<_, i64>(9)?.max(0) as u64,
        sha256: row.get(10)?,
        created_at: row.get(11)?,
    })
}

impl HistoryDb {
    /// The first open that creates the table keeps a copy of a history that already has sessions
    /// (`<db>.pre-visuals.bak`, [`Self::keep_backup`]).
    pub(super) fn back_up_before_visuals(conn: &Connection, path: &Path) -> anyhow::Result<()> {
        let table = |name: &str| -> anyhow::Result<bool> {
            Ok(conn
                .query_row(
                    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    params![name],
                    |_| Ok(()),
                )
                .optional()?
                .is_some())
        };
        if !table("sessions")? || table("chat_visuals")? {
            return Ok(());
        }
        let mut backup = path.as_os_str().to_owned();
        backup.push(".pre-visuals.bak");
        Self::keep_backup(conn, Path::new(&backup))
    }

    pub(super) fn migrate_visuals(conn: &Connection) -> anyhow::Result<()> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS chat_visuals (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                after_block TEXT NOT NULL,
                kind TEXT NOT NULL,
                mime TEXT NOT NULL,
                title TEXT NOT NULL,
                width INTEGER,
                height INTEGER,
                source_path TEXT,
                bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS chat_visuals_session ON chat_visuals(session_id, created_at);",
        )?;
        Ok(())
    }

    /// Where the copies are: `visuals/` beside the history file. None for a database in memory.
    pub fn visuals_root(&self) -> Option<PathBuf> {
        let conn = self.conn.lock().unwrap();
        let path: String = conn
            .query_row("PRAGMA database_list", [], |row| row.get(2))
            .ok()?;
        (!path.is_empty()).then(|| Path::new(&path).parent().map(|dir| dir.join("visuals")))?
    }

    /// Records `row` unless its session already keeps [`MAX_PER_SESSION`] visuals or this one would take it past
    /// [`MAX_SESSION_BYTES`]: then the reason, and nothing is recorded.
    pub fn add_visual(&self, row: &VisualRow) -> anyhow::Result<Result<(), String>> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        // A session deleted while its agent's show was on its way keeps nothing.
        let live: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE id = ?1)",
            params![row.session_id],
            |r| r.get(0),
        )?;
        if !live {
            return Ok(Err("this session has been deleted".into()));
        }
        let (count, bytes): (i64, i64) = tx.query_row(
            "SELECT COUNT(*), COALESCE(SUM(bytes), 0) FROM chat_visuals WHERE session_id = ?1",
            params![row.session_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        if count >= MAX_PER_SESSION as i64 {
            return Ok(Err(format!(
                "this session already shows {MAX_PER_SESSION} visuals, the most it keeps"
            )));
        }
        if bytes.max(0) as u64 + row.bytes > MAX_SESSION_BYTES {
            return Ok(Err(format!(
                "this session's visuals would pass {} MiB, the most it keeps",
                MAX_SESSION_BYTES / 1024 / 1024
            )));
        }
        tx.execute(
            &format!("INSERT INTO chat_visuals ({COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)"),
            params![
                row.id,
                row.session_id,
                row.after,
                row.kind,
                row.mime,
                row.title,
                row.width,
                row.height,
                row.source_path,
                row.bytes as i64,
                row.sha256,
                row.created_at
            ],
        )?;
        tx.commit()?;
        self.visual_sessions
            .lock()
            .unwrap()
            .insert(row.session_id.clone());
        Ok(Ok(()))
    }

    /// Draws visual `id`, shown before its chat had a snapshot (after nothing), after `after` from now on.
    pub fn pin_visual(&self, id: &str, after: &str) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE chat_visuals SET after_block = ?2 WHERE id = ?1 AND after_block = ''",
            params![id, after],
        )?;
        Ok(())
    }

    /// The sessions that have visuals.
    pub(super) fn sessions_with_visuals(
        &self,
    ) -> anyhow::Result<std::collections::HashSet<String>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT DISTINCT session_id FROM chat_visuals")?;
        let sessions = stmt
            .query_map([], |row| row.get(0))?
            .collect::<Result<_, _>>()?;
        Ok(sessions)
    }

    /// A session's visuals, oldest first.
    pub fn visuals_of(&self, session_id: &str) -> anyhow::Result<Vec<VisualRow>> {
        // Most sessions never showed one: no query, and no wait on the database lock.
        if !self.visual_sessions.lock().unwrap().contains(session_id) {
            return Ok(vec![]);
        }
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(&format!(
            "SELECT {COLUMNS} FROM chat_visuals WHERE session_id = ?1 ORDER BY created_at, rowid"
        ))?;
        let rows = stmt
            .query_map(params![session_id], row_of)?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    }

    pub fn visual(&self, id: &str) -> anyhow::Result<Option<VisualRow>> {
        let conn = self.conn.lock().unwrap();
        Ok(conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM chat_visuals WHERE id = ?1"),
                params![id],
                row_of,
            )
            .optional()?)
    }

    pub(super) fn delete_visuals_locked(conn: &Connection, session_id: &str) -> anyhow::Result<()> {
        conn.execute(
            "DELETE FROM chat_visuals WHERE session_id = ?1",
            params![session_id],
        )?;
        Ok(())
    }
}
