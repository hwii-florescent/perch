//! Browser notes (`browser_notes`): the person's unsent work from Design mode (`crate::browser_notes`), kept by the
//! core so a restart keeps it. Bounded: at most [`MAX_PER_PAGE`] notes a page and [`MAX_PER_WORKSPACE`] a workspace,
//! counted in the same transaction as the insert. A row is the note as JSON beside the columns it is found by; its
//! pictures are files (`server/browser_notes.rs`), never rows.
//!
//! The first open that adds the table to a database that already holds sessions keeps a whole copy beside it first
//! (`<db>.pre-browser-notes.bak`, [`HistoryDb::keep_backup`]), as the bots and Quickchat migrations did.

use super::*;
use crate::browser_notes::{MAX_PER_PAGE, MAX_PER_WORKSPACE};
use crate::protocol::BrowserNote;

impl HistoryDb {
    pub(super) fn migrate_browser_notes(conn: &Connection) -> anyhow::Result<()> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS browser_notes (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                page_id TEXT NOT NULL,
                data TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS browser_notes_page
                ON browser_notes(workspace_id, page_id, created_at);",
        )?;
        Ok(())
    }

    /// Keep a whole copy of a database that holds sessions before the table is first added to it.
    pub(super) fn back_up_before_browser_notes(
        conn: &Connection,
        path: &Path,
    ) -> anyhow::Result<()> {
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
        if !table("sessions")? || table("browser_notes")? {
            return Ok(());
        }
        let mut backup = path.as_os_str().to_owned();
        backup.push(".pre-browser-notes.bak");
        Self::keep_backup(conn, Path::new(&backup))
    }

    /// Add a new note, unless its page or workspace is full: then `Ok(Err(reason))` and nothing is written.
    pub fn insert_browser_note(&self, note: &BrowserNote) -> anyhow::Result<Result<(), String>> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let count = |sql: &str, values: &[&dyn rusqlite::ToSql]| -> rusqlite::Result<i64> {
            tx.query_row(sql, values, |row| row.get(0))
        };
        // Its project was removed while the note was being made (the source search runs outside any lock).
        if count(
            "SELECT COUNT(*) FROM workspaces WHERE id = ?1",
            &[&note.workspace_id],
        )? == 0
        {
            return Ok(Err("This workspace was removed".into()));
        }
        let on_page = count(
            "SELECT COUNT(*) FROM browser_notes WHERE workspace_id = ?1 AND page_id = ?2",
            &[&note.workspace_id, &note.page_id],
        )?;
        if on_page as usize >= MAX_PER_PAGE {
            return Ok(Err(format!(
                "This page has {MAX_PER_PAGE} notes, the most it keeps: send or delete some first"
            )));
        }
        let in_workspace = count(
            "SELECT COUNT(*) FROM browser_notes WHERE workspace_id = ?1",
            &[&note.workspace_id],
        )?;
        if in_workspace as usize >= MAX_PER_WORKSPACE {
            return Ok(Err(format!(
                "This workspace has {MAX_PER_WORKSPACE} browser notes, the most it keeps: delete some first"
            )));
        }
        tx.execute(
            "INSERT INTO browser_notes (id, workspace_id, page_id, data, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                note.id,
                note.workspace_id,
                note.page_id,
                serde_json::to_string(note)?,
                note.created_at
            ],
        )?;
        tx.commit()?;
        Ok(Ok(()))
    }

    /// Change the workspace's notes with these ids by `change`, each read and written in one transaction, so two
    /// changes of different fields (an edit and a send) never undo each other; the notes as changed. Its id, workspace
    /// and page never change.
    pub fn change_browser_notes(
        &self,
        workspace_id: &str,
        ids: &[String],
        change: impl Fn(&mut BrowserNote),
    ) -> anyhow::Result<Vec<BrowserNote>> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let mut out: Vec<BrowserNote> = Vec::new();
        for id in ids {
            if out.iter().any(|note| &note.id == id) {
                continue;
            }
            let data: Option<String> = tx
                .query_row(
                    "SELECT data FROM browser_notes WHERE id = ?1 AND workspace_id = ?2",
                    params![id, workspace_id],
                    |row| row.get(0),
                )
                .optional()?;
            let Some(mut note) =
                data.and_then(|data| serde_json::from_str::<BrowserNote>(&data).ok())
            else {
                continue;
            };
            change(&mut note);
            tx.execute(
                "UPDATE browser_notes SET data = ?3 WHERE id = ?1 AND workspace_id = ?2",
                params![id, workspace_id, serde_json::to_string(&note)?],
            )?;
            out.push(note);
        }
        tx.commit()?;
        Ok(out)
    }

    /// The workspace's notes, of one page or all, oldest first. A row that no longer reads is skipped.
    pub fn browser_notes(
        &self,
        workspace_id: &str,
        page_id: Option<&str>,
    ) -> anyhow::Result<Vec<BrowserNote>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT data FROM browser_notes WHERE workspace_id = ?1 AND (?2 IS NULL OR page_id = ?2)
             ORDER BY created_at, id",
        )?;
        let rows = stmt
            .query_map(params![workspace_id, page_id], |row| {
                row.get::<_, String>(0)
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows
            .iter()
            .filter_map(|data| serde_json::from_str(data).ok())
            .collect())
    }

    /// The workspace's notes with these ids, in the order asked (each once); ids it does not have are left out.
    pub fn browser_notes_by_id(
        &self,
        workspace_id: &str,
        ids: &[String],
    ) -> anyhow::Result<Vec<BrowserNote>> {
        let all = self.browser_notes(workspace_id, None)?;
        let mut out: Vec<BrowserNote> = Vec::new();
        for id in ids {
            if out.iter().any(|note| &note.id == id) {
                continue;
            }
            if let Some(note) = all.iter().find(|note| &note.id == id) {
                out.push(note.clone());
            }
        }
        Ok(out)
    }

    /// Delete the workspace's notes with these ids; the ids that were deleted.
    pub fn delete_browser_notes(
        &self,
        workspace_id: &str,
        ids: &[String],
    ) -> anyhow::Result<Vec<String>> {
        let conn = self.conn.lock().unwrap();
        let mut gone = Vec::new();
        for id in ids {
            if conn.execute(
                "DELETE FROM browser_notes WHERE id = ?1 AND workspace_id = ?2",
                params![id, workspace_id],
            )? == 1
            {
                gone.push(id.clone());
            }
        }
        Ok(gone)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::BrowserNoteElement;

    /// A database with workspace `w`, which the notes below belong to.
    fn db_at(dir: &Path) -> HistoryDb {
        let db = HistoryDb::open(dir.join("history.sqlite")).unwrap();
        db.conn
            .lock()
            .unwrap()
            .execute(
                "INSERT OR IGNORE INTO workspaces (id, project_id, host_id, path, name, created_at, updated_at) \
                 VALUES ('w', 'p', 'local', '/w', 'w', 0, 0)",
                [],
            )
            .unwrap();
        db
    }

    fn note(id: &str, page: &str, at: i64) -> BrowserNote {
        BrowserNote {
            id: id.into(),
            workspace_id: "w".into(),
            page_id: page.into(),
            url: "http://localhost:3000/".into(),
            title: "t".into(),
            origin: "http://localhost:3000".into(),
            element: BrowserNoteElement {
                tag: "div".into(),
                ..Default::default()
            },
            comment: String::new(),
            intent: "change".into(),
            strokes: vec![],
            hints: vec![],
            has_picture: false,
            has_drawing: false,
            shared: false,
            sent: false,
            created_at: at,
            updated_at: at,
        }
    }

    #[test]
    fn notes_are_bounded_per_page_and_per_workspace() {
        let dir = std::env::temp_dir().join(format!("perch-browser-notes-{}", Uuid::new_v4()));
        let db = db_at(&dir);
        for at in 0..MAX_PER_PAGE {
            assert_eq!(
                db.insert_browser_note(&note(&format!("a{at}"), "p1", at as i64))
                    .unwrap(),
                Ok(())
            );
        }
        let full = db.insert_browser_note(&note("over", "p1", 99)).unwrap();
        assert!(full.unwrap_err().contains("50 notes"));
        let mut page = 2;
        while db.browser_notes("w", None).unwrap().len() < MAX_PER_WORKSPACE {
            for at in 0..MAX_PER_PAGE {
                db.insert_browser_note(&note(
                    &format!("p{page}-{at}"),
                    &format!("p{page}"),
                    at as i64,
                ))
                .unwrap()
                .unwrap();
            }
            page += 1;
        }
        let full = db.insert_browser_note(&note("over", "fresh", 1)).unwrap();
        assert!(full.unwrap_err().contains("200 browser notes"));
        assert_eq!(
            db.browser_notes("w", Some("p1")).unwrap().len(),
            MAX_PER_PAGE
        );
        assert!(db.browser_notes("other", None).unwrap().is_empty());
    }

    #[test]
    fn notes_change_and_go_only_in_their_workspace() {
        let dir = std::env::temp_dir().join(format!("perch-browser-notes-{}", Uuid::new_v4()));
        let db = db_at(&dir);
        db.insert_browser_note(&note("b", "p", 2)).unwrap().unwrap();
        db.insert_browser_note(&note("a", "p", 1)).unwrap().unwrap();
        let ids: Vec<String> = db
            .browser_notes("w", Some("p"))
            .unwrap()
            .into_iter()
            .map(|n| n.id)
            .collect();
        assert_eq!(ids, ["a", "b"], "oldest first");
        db.change_browser_notes("w", &["a".into()], |n| n.shared = true)
            .unwrap();
        // An edit changes its own fields and keeps the others (here, `shared`).
        let changed = db
            .change_browser_notes("w", &["a".into(), "a".into(), "gone".into()], |n| {
                n.comment = "fix the padding".into()
            })
            .unwrap();
        assert_eq!(changed.len(), 1);
        assert!(changed[0].shared && changed[0].comment == "fix the padding");
        assert!(db
            .change_browser_notes("other", &["a".into()], |n| n.shared = false)
            .unwrap()
            .is_empty());
        assert!(db.browser_notes_by_id("w", &["a".into()]).unwrap()[0].shared);
        let picked = db
            .browser_notes_by_id("w", &["b".into(), "a".into(), "b".into(), "gone".into()])
            .unwrap();
        assert_eq!(
            picked.iter().map(|n| n.id.as_str()).collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert_eq!(picked[1].comment, "fix the padding");
        assert!(db
            .delete_browser_notes("other", &["a".into()])
            .unwrap()
            .is_empty());
        assert_eq!(
            db.delete_browser_notes("w", &["a".into(), "x".into()])
                .unwrap(),
            ["a"]
        );
        assert_eq!(db.browser_notes("w", None).unwrap().len(), 1);
    }

    #[test]
    fn the_first_open_with_notes_backs_up_a_database_with_sessions() {
        let dir = std::env::temp_dir().join(format!("perch-browser-notes-{}", Uuid::new_v4()));
        let db = db_at(&dir);
        db.insert_browser_note(&note("kept", "p", 1))
            .unwrap()
            .unwrap();
        // A database from before notes: the table is not there yet.
        db.conn
            .lock()
            .unwrap()
            .execute("DROP TABLE browser_notes", [])
            .unwrap();
        drop(db);
        let backup = dir.join("history.sqlite.pre-browser-notes.bak");
        assert!(!backup.exists());
        let db = db_at(&dir);
        assert!(
            backup.exists(),
            "the open that adds the table keeps a copy first"
        );
        let copy = Connection::open(&backup).unwrap();
        let tables: i64 = copy
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE name = 'browser_notes'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(tables, 0, "the copy is the database as it was");
        db.insert_browser_note(&note("new", "p", 2))
            .unwrap()
            .unwrap();
        drop(db);
        let modified = std::fs::metadata(&backup).unwrap().modified().unwrap();
        drop(db_at(&dir));
        assert_eq!(
            std::fs::metadata(&backup).unwrap().modified().unwrap(),
            modified,
            "only once"
        );
    }
}
