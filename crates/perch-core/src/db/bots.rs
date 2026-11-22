//! The bots table (`crate::bots` has the rules) and which of each bot's secrets are kept
//! (`bot_secrets`: flags only; the values are in `crate::secrets`). A bot points at its lead
//! session; deleting a bot leaves that session and its transcript alone.
use super::*;
use crate::protocol::{BotAllowEntry, BotDraft, BotSource};

/// One stored bot: the person's settings, its current lead, and the (source, slot) pairs that hold
/// a secret.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotRow {
    pub id: String,
    pub bot: BotDraft,
    pub lead_session_id: Option<String>,
    pub secrets_set: Vec<(String, String)>,
}

const COLUMNS: &str =
    "id, name, project_id, agent, model, effort, instructions_file, approval, posting,
     allowlist, sources, lead_session_id";

fn row_of(row: &rusqlite::Row) -> rusqlite::Result<BotRow> {
    let id: String = row.get(0)?;
    let allowlist: String = row.get(9)?;
    let sources: String = row.get(10)?;
    Ok(BotRow {
        bot: BotDraft {
            id: Some(id.clone()),
            name: row.get(1)?,
            project_id: row.get(2)?,
            agent: row.get(3)?,
            model: row.get(4)?,
            effort: row.get(5)?,
            instructions_file: row.get(6)?,
            approval: Some(row.get(7)?),
            posting: Some(row.get(8)?),
            allowlist: serde_json::from_str::<Vec<BotAllowEntry>>(&allowlist).unwrap_or_default(),
            sources: serde_json::from_str::<Vec<BotSource>>(&sources).unwrap_or_default(),
        },
        id,
        lead_session_id: row.get(11)?,
        secrets_set: Vec::new(),
    })
}

impl HistoryDb {
    pub(super) fn migrate_bots(conn: &Connection) -> anyhow::Result<()> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS bots (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                project_id TEXT NOT NULL,
                agent TEXT NOT NULL,
                model TEXT,
                effort TEXT,
                instructions_file TEXT,
                approval TEXT NOT NULL DEFAULT 'ask',
                posting TEXT NOT NULL DEFAULT 'now',
                allowlist TEXT NOT NULL DEFAULT '[]',
                sources TEXT NOT NULL DEFAULT '[]',
                lead_session_id TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS bots_lead ON bots(lead_session_id);
             CREATE TABLE IF NOT EXISTS bot_secrets (
                bot_id TEXT NOT NULL,
                source TEXT NOT NULL,
                slot TEXT NOT NULL,
                set_at INTEGER NOT NULL,
                PRIMARY KEY (bot_id, source, slot)
             );",
        )?;
        Ok(())
    }

    /// The first open that adds the bots tables to a database that already holds sessions keeps a
    /// consistent copy beside it first (`<db>.pre-bots.bak`, never over an earlier one).
    pub(super) fn back_up_before_bots(conn: &Connection, path: &Path) -> anyhow::Result<()> {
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
        if !table("sessions")? || table("bots")? {
            return Ok(());
        }
        let mut backup = path.as_os_str().to_owned();
        backup.push(".pre-bots.bak");
        let backup = PathBuf::from(backup);
        if !backup.exists() {
            conn.execute("VACUUM INTO ?1", params![backup.to_string_lossy()])?;
        }
        Ok(())
    }

    /// Every bot, oldest first.
    pub fn bots(&self) -> anyhow::Result<Vec<BotRow>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(&format!(
            "SELECT {COLUMNS} FROM bots ORDER BY created_at, id"
        ))?;
        let mut rows: Vec<BotRow> = stmt.query_map([], row_of)?.collect::<Result<_, _>>()?;
        let mut flags =
            conn.prepare("SELECT bot_id, source, slot FROM bot_secrets ORDER BY source, slot")?;
        for flag in flags.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })? {
            let (bot, source, slot) = flag?;
            if let Some(row) = rows.iter_mut().find(|row| row.id == bot) {
                row.secrets_set.push((source, slot));
            }
        }
        Ok(rows)
    }

    pub fn bot(&self, id: &str) -> anyhow::Result<Option<BotRow>> {
        Ok(self.bots()?.into_iter().find(|row| row.id == id))
    }

    /// Keep a validated draft (`crate::bots::validate`): a new bot without `id`, else a change to
    /// that one, which keeps its lead. Returns the bot's id.
    pub fn save_bot(&self, bot: &BotDraft) -> anyhow::Result<String> {
        let conn = self.conn.lock().unwrap();
        anyhow::ensure!(
            conn.query_row(
                "SELECT 1 FROM projects WHERE id = ?1",
                params![bot.project_id],
                |_| Ok(())
            )
            .optional()?
            .is_some(),
            "That Project is not on this computer."
        );
        let now = now_millis();
        let allowlist = serde_json::to_string(&bot.allowlist)?;
        let sources = serde_json::to_string(&bot.sources)?;
        let fields = params![
            bot.name,
            bot.project_id,
            bot.agent,
            bot.model,
            bot.effort,
            bot.instructions_file,
            bot.approval.as_deref().unwrap_or("ask"),
            bot.posting.as_deref().unwrap_or("now"),
            allowlist,
            sources,
            now
        ];
        match &bot.id {
            Some(id) => {
                let changed = conn.execute(
                    "UPDATE bots SET name = ?1, project_id = ?2, agent = ?3, model = ?4, effort = ?5,
                        instructions_file = ?6, approval = ?7, posting = ?8, allowlist = ?9,
                        sources = ?10, updated_at = ?11
                     WHERE id = ?12",
                    rusqlite::params_from_iter(fields.iter().copied().chain([id as &dyn rusqlite::ToSql])),
                )?;
                anyhow::ensure!(changed == 1, "That bot no longer exists.");
                // A source the bot no longer has keeps no secret flags (the caller cleared the store).
                conn.execute(
                    "DELETE FROM bot_secrets WHERE bot_id = ?1
                       AND source NOT IN (SELECT json_extract(value, '$.kind') FROM json_each(?2))",
                    params![id, sources],
                )?;
                Ok(id.clone())
            }
            None => {
                let id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO bots (name, project_id, agent, model, effort, instructions_file,
                        approval, posting, allowlist, sources, updated_at, id, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?11)",
                    rusqlite::params_from_iter(
                        fields.iter().copied().chain([&id as &dyn rusqlite::ToSql]),
                    ),
                )?;
                Ok(id)
            }
        }
    }

    pub fn set_bot_lead(&self, id: &str, session_id: Option<&str>) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE bots SET lead_session_id = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, session_id, now_millis()],
        )?;
        Ok(())
    }

    /// Record whether a secret is kept for (bot, source, slot). Never the value.
    pub fn set_bot_secret_flag(
        &self,
        id: &str,
        source: &str,
        slot: &str,
        set: bool,
    ) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        if set {
            conn.execute(
                "INSERT INTO bot_secrets (bot_id, source, slot, set_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(bot_id, source, slot) DO UPDATE SET set_at = excluded.set_at",
                params![id, source, slot, now_millis()],
            )?;
        } else {
            conn.execute(
                "DELETE FROM bot_secrets WHERE bot_id = ?1 AND source = ?2 AND slot = ?3",
                params![id, source, slot],
            )?;
        }
        Ok(())
    }

    pub fn delete_bot(&self, id: &str) -> anyhow::Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM bot_secrets WHERE bot_id = ?1", params![id])?;
        tx.execute("DELETE FROM bots WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(())
    }

    /// The approval (`ask` or `start`) of the bot whose lead is `session_id`; `None` for a session
    /// that leads no bot, which follows the global "leads may start without asking".
    pub fn bot_approval_for_lead(&self, session_id: &str) -> anyhow::Result<Option<String>> {
        Ok(self
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT approval FROM bots WHERE lead_session_id = ?1 LIMIT 1",
                params![session_id],
                |row| row.get(0),
            )
            .optional()?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(project: &str) -> BotDraft {
        crate::bots::validate(BotDraft {
            id: None,
            name: "Triage".into(),
            project_id: project.into(),
            agent: "claude".into(),
            model: None,
            effort: None,
            instructions_file: None,
            approval: Some("start".into()),
            posting: None,
            allowlist: vec![BotAllowEntry {
                source: "telegram".into(),
                user_id: "42".into(),
            }],
            sources: vec![
                BotSource {
                    kind: "telegram".into(),
                    config: None,
                },
                BotSource {
                    kind: "slack".into(),
                    config: None,
                },
            ],
        })
        .unwrap()
    }

    #[test]
    fn a_bot_is_kept_changed_and_forgotten_with_its_secret_flags() {
        let dir = std::env::temp_dir().join(format!("perch-bots-db-{}", Uuid::new_v4()));
        let db = HistoryDb::open(dir.join("history.sqlite")).unwrap();
        let (project, workspace) = db
            .create_project("local", &dir.to_string_lossy(), None, None)
            .unwrap();
        assert!(
            db.save_bot(&draft("missing")).is_err(),
            "a bot needs a real Project"
        );
        let id = db.save_bot(&draft(&project.id)).unwrap();
        db.create_session_in_workspace("lead", &workspace, &dir.to_string_lossy())
            .unwrap();
        db.mark_cli_activity("lead").unwrap();
        db.set_bot_lead(&id, Some("lead")).unwrap();
        db.set_bot_secret_flag(&id, "telegram", "botToken", true)
            .unwrap();
        db.set_bot_secret_flag(&id, "slack", "appToken", true)
            .unwrap();
        assert_eq!(
            db.bot_approval_for_lead("lead").unwrap().as_deref(),
            Some("start")
        );
        assert_eq!(db.bot_approval_for_lead("other").unwrap(), None);
        assert_eq!(
            db.get_session_row("lead")
                .unwrap()
                .unwrap()
                .bot_name
                .as_deref(),
            Some("Triage")
        );

        // A change keeps the lead; a dropped source drops its flags.
        let mut changed = draft(&project.id);
        changed.id = Some(id.clone());
        changed.name = "Support".into();
        changed.sources.retain(|source| source.kind == "telegram");
        db.save_bot(&changed).unwrap();
        let row = db.bot(&id).unwrap().unwrap();
        assert_eq!(row.bot.name, "Support");
        assert_eq!(row.lead_session_id.as_deref(), Some("lead"));
        assert_eq!(
            row.secrets_set,
            vec![("telegram".to_string(), "botToken".to_string())]
        );

        db.delete_bot(&id).unwrap();
        assert!(db.bots().unwrap().is_empty());
        assert!(
            db.get_session_row("lead").unwrap().is_some(),
            "the lead's session stays"
        );
        assert_eq!(db.bot_approval_for_lead("lead").unwrap(), None);
    }

    /// A database from before bots (sessions, no bots table) gets a copy beside it and then the
    /// tables, with its sessions untouched; a second open makes no second copy.
    #[test]
    fn the_first_open_with_bots_backs_up_an_older_database() {
        let dir = std::env::temp_dir().join(format!("perch-bots-migrate-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        {
            let db = HistoryDb::open(&path).unwrap();
            db.create_session("old", "/tmp").unwrap();
            let conn = db.conn.lock().unwrap();
            conn.execute_batch("DROP TABLE bots; DROP TABLE bot_secrets;")
                .unwrap();
        }
        let backup = dir.join("history.sqlite.pre-bots.bak");
        assert!(!backup.exists());
        let db = HistoryDb::open(&path).unwrap();
        assert!(backup.exists());
        assert!(db.get_session("old").unwrap().is_some());
        assert!(db.bots().unwrap().is_empty());
        let copy = Connection::open(&backup).unwrap();
        let kept: i64 = copy
            .query_row("SELECT COUNT(*) FROM sessions WHERE id = 'old'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(kept, 1);
        let modified = std::fs::metadata(&backup).unwrap().modified().unwrap();
        drop(db);
        HistoryDb::open(&path).unwrap();
        assert_eq!(
            std::fs::metadata(&backup).unwrap().modified().unwrap(),
            modified
        );
    }
}
