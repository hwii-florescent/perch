//! The bots table (`crate::bots` has the rules) and which of each bot's secrets are kept
//! (`bot_secrets`: flags only; the values are in `crate::secrets`). A bot points at its lead
//! session; deleting a bot leaves that session and its transcript alone.
use super::*;
use crate::bots::source::Event;
use crate::bots::sources::schedules;
use crate::protocol::{BotAllowEntry, BotDraft, BotSource};

/// Start the schedule source's cursor at `now` (ms): a schedule source just turned on runs nothing from
/// before it, and one turned on again forgets the span it was off. Kept events stay, so a time that was
/// already run is not run twice. Called inside the transaction that saves the bot, so no poll's cursor
/// write falls between the two.
fn seed_schedule_cursor(tx: &rusqlite::Connection, bot_id: &str, now: i64) -> anyhow::Result<()> {
    tx.execute(
        "INSERT INTO bot_cursors (bot_id, source, cursor, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(bot_id, source) DO UPDATE SET cursor = excluded.cursor,
            updated_at = excluded.updated_at",
        params![bot_id, schedules::KIND, (now / 1000).to_string(), now],
    )?;
    Ok(())
}

/// One message a bot's source delivered, kept once per (bot, source, the source's own id), so a
/// restart or a catch-up that fetches it again changes nothing. `state`: `new` (not yet decided),
/// `queued` (its mail, `mail_id`, waits for or reached the lead), `answered` (the turn it started
/// ended and its reply was taken), `refused` (the sender is not on the allowlist) or `unresolved`
/// (handed over, but Perch cannot show the lead read it: a receipt waits for the person) or `revoked`
/// (its sender or source was taken off the bot before it was handed over).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotEventRow {
    pub id: String,
    pub bot_id: String,
    pub source: String,
    pub event: Event,
    pub state: String,
    pub mail_id: Option<String>,
    /// How many times it was queued: a mail that went stale with a lead that was replaced is queued
    /// again for the bot's next lead, under a new key.
    pub attempt: i64,
    pub created_at: i64,
}

/// One post a bot made or holds, and its receipt: a reply, a job's report or a refusal note.
/// `state`: `held` (in the outbox), `queued`, `posting` (claimed for one attempt), `posted`,
/// `failed` (certainly not posted), `unconfirmed` (may have been), `discarded` or `empty` (the turn
/// left no reply to post). Only a person's Retry moves a failed or unconfirmed post again. A
/// `delivery` receipt is `unresolved` until the person answers it: `redelivered` or `dismissed`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotPostRow {
    pub id: String,
    pub bot_id: String,
    pub source: String,
    pub thread_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub event_row: Option<String>,
    pub mail_id: Option<String>,
    pub kind: String,
    pub text: String,
    pub file: Option<String>,
    pub state: String,
    pub reason: String,
    pub created_at: i64,
    pub updated_at: i64,
    /// How many parts of a reply cut in several messages are sent (`Source::post_from`): a Retry sends
    /// only the rest.
    pub parts_sent: usize,
}

/// A post to keep.
pub struct NewBotPost<'a> {
    pub bot_id: &'a str,
    pub event: &'a BotEventRow,
    pub kind: &'a str,
    pub text: &'a str,
    pub file: Option<&'a str>,
    pub state: &'a str,
    pub reason: &'a str,
}

/// A message handed to a bot's lead whose turn is not settled (`HistoryDb::open_bot_events`).
#[derive(Debug, Clone)]
pub struct OpenBotEvent {
    pub event: BotEventRow,
    pub mail: Option<OpenMail>,
}

/// What the mail of an open event says.
#[derive(Debug, Clone)]
pub struct OpenMail {
    pub target_session_id: String,
    pub state: String,
    pub updated_at: i64,
}

/// What became of queueing an event's message (`HistoryDb::queue_bot_event_mail`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventQueued {
    Queued,
    /// The lead cannot take it yet (no run, a full queue): the event stays undecided.
    Waiting,
    /// Another poll queued it first.
    Taken,
}

/// Whether the bot's message `mail_id` may still reach its receiver: its event is `queued`, its bot
/// still has the receiver as lead, still has the event's source and still allows its sender.
fn external_mail_allowed(conn: &Connection, mail_id: &str) -> anyhow::Result<bool> {
    let found: Option<(String, String, String, String)> = conn
        .query_row(
            "SELECT e.bot_id, e.source, e.sender_id, m.target_session_id
             FROM bot_events e JOIN agent_mail m ON m.id = e.mail_id
             WHERE e.mail_id = ?1 AND e.state = 'queued'",
            params![mail_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?;
    let Some((bot_id, source, sender, target)) = found else {
        return Ok(false);
    };
    let bot = conn
        .query_row(
            &format!("SELECT {COLUMNS} FROM bots WHERE id = ?1"),
            params![bot_id],
            row_of,
        )
        .optional()?;
    Ok(bot.is_some_and(|bot| {
        bot.lead_session_id.as_deref() == Some(target.as_str())
            && bot.bot.sources.iter().any(|kind| kind.kind == source)
            && crate::bots::allowed(&bot.bot, &source, &sender)
    }))
}

/// Withdraw a bot's message that may no longer go: undelivered with the reason, its event `revoked`.
/// Only mail still waiting changes.
fn withdraw(conn: &Connection, mail_id: &str) -> rusqlite::Result<()> {
    let now = now_millis();
    let moved = conn.execute(
        "UPDATE agent_mail SET state = 'undelivered',
            reason = 'its sender or source is no longer one this bot takes', updated_at = ?2
         WHERE id = ?1 AND state IN ('queued', 'held')",
        params![mail_id, now],
    )?;
    if moved == 1 {
        conn.execute(
            "UPDATE bot_events SET state = 'revoked', updated_at = ?2
             WHERE mail_id = ?1 AND state = 'queued'",
            params![mail_id, now],
        )?;
    }
    Ok(())
}

fn insert_bot_post(conn: &Connection, new: &NewBotPost<'_>) -> rusqlite::Result<String> {
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO bot_posts (id, bot_id, source, thread_id, sender_id, sender_name, event_row,
            kind, text, file, state, reason, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)",
        params![
            id,
            new.bot_id,
            new.event.source,
            new.event.event.thread_id,
            new.event.event.sender_id,
            new.event.event.sender_name,
            new.event.id,
            new.kind,
            new.text,
            new.file,
            new.state,
            new.reason,
            now_millis()
        ],
    )?;
    Ok(id)
}

const EVENT_COLUMNS: &str = "id, bot_id, source, event_id, thread_id, sender_id, sender_name, text,
     state, mail_id, attempt, created_at, link";

fn event_of(row: &rusqlite::Row) -> rusqlite::Result<BotEventRow> {
    Ok(BotEventRow {
        id: row.get(0)?,
        bot_id: row.get(1)?,
        source: row.get(2)?,
        event: Event {
            event_id: row.get(3)?,
            thread_id: row.get(4)?,
            sender_id: row.get(5)?,
            sender_name: row.get(6)?,
            text: row.get(7)?,
            link: row.get(12)?,
        },
        state: row.get(8)?,
        mail_id: row.get(9)?,
        attempt: row.get(10)?,
        created_at: row.get(11)?,
    })
}

const POST_COLUMNS: &str = "p.id, p.bot_id, p.source, p.thread_id, p.sender_id, p.sender_name,
     p.event_row, e.mail_id, p.kind, p.text, p.file, p.state, p.reason, p.created_at, p.updated_at,
     p.parts_sent";

fn post_of(row: &rusqlite::Row) -> rusqlite::Result<BotPostRow> {
    Ok(BotPostRow {
        id: row.get(0)?,
        bot_id: row.get(1)?,
        source: row.get(2)?,
        thread_id: row.get(3)?,
        sender_id: row.get(4)?,
        sender_name: row.get(5)?,
        event_row: row.get(6)?,
        mail_id: row.get(7)?,
        kind: row.get(8)?,
        text: row.get(9)?,
        file: row.get(10)?,
        state: row.get(11)?,
        reason: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
        parts_sent: row.get::<_, i64>(15)?.max(0) as usize,
    })
}

/// One stored bot: the person's settings, its current lead, and the (source, slot) pairs that hold
/// a secret. `slug` names its home folder (`crate::bots`), chosen once when it was made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotRow {
    pub id: String,
    pub slug: String,
    pub bot: BotDraft,
    pub lead_session_id: Option<String>,
    pub secrets_set: Vec<(String, String)>,
}

const COLUMNS: &str =
    "id, name, project_id, agent, model, effort, COALESCE(slug, ''), approval, posting,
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
            approval: Some(row.get(7)?),
            posting: Some(row.get(8)?),
            allowlist: serde_json::from_str::<Vec<BotAllowEntry>>(&allowlist).unwrap_or_default(),
            sources: serde_json::from_str::<Vec<BotSource>>(&sources).unwrap_or_default(),
            instructions_file: None,
        },
        id,
        slug: row.get(6)?,
        lead_session_id: row.get(11)?,
        secrets_set: Vec::new(),
    })
}

/// An existing backup is taken as one only when it is a regular file of this account's own (not a link to
/// somewhere else, nor another's file); one readable by others (kept by an older Perch) is made private first.
fn private_backup(path: &Path, meta: &std::fs::Metadata) -> anyhow::Result<()> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    anyhow::ensure!(
        meta.file_type().is_file() && meta.uid() == unsafe { libc::geteuid() },
        "{} is not a copy of the history this account made; move it aside and open Perch again",
        path.display()
    );
    if meta.mode() & 0o077 != 0 {
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok(())
}

fn has_table(conn: &Connection, name: &str) -> anyhow::Result<bool> {
    Ok(conn
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
            params![name],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

/// An old instructions file a bot kept before homes still names, whole: `(bot id, file, the Project it is
/// relative to, that Project's folder)`. The Project is the one pinned when Perch first saw the file, else (in a
/// database from before that) the bot's own; its folder is `None` when no Project row has it.
type Pointer = (String, String, String, Option<String>);

/// Every old instructions file a bot kept before homes still names ([`Pointer`]): what a copy of the history made
/// before that file is copied must hold, so a restore finds the same file in the same folder. None in a database
/// without bots.
fn pending_instructions(conn: &rusqlite::Connection) -> anyhow::Result<Vec<Pointer>> {
    if !has_table(conn, "bots")? {
        return Ok(Vec::new());
    }
    let source = if HistoryDb::has_column(conn, "bots", "instructions_project")? {
        "COALESCE(NULLIF(b.instructions_project, ''), b.project_id)"
    } else {
        "b.project_id"
    };
    let folder = if has_table(conn, "projects")? {
        format!("(SELECT p.path FROM projects p WHERE p.id = {source})")
    } else {
        "NULL".to_string()
    };
    let mut statement = conn.prepare(&format!(
        "SELECT b.id, b.instructions_file, {source}, {folder} FROM bots b
         WHERE b.instructions_file IS NOT NULL AND b.instructions_file != ''"
    ))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// A home folder name for `name` that no other bot has and no folder in `root` (the bots' homes) has:
/// `crate::bots::slug_of`, then `-2`, `-3`, …. A deleted bot's home stays on disk with its soul and memory,
/// so a new bot of the same name gets a home of its own rather than inheriting it.
fn unique_slug(
    conn: &rusqlite::Connection,
    root: Option<&std::path::Path>,
    name: &str,
) -> anyhow::Result<String> {
    let base = crate::bots::slug_of(name);
    let taken = |slug: &str| -> anyhow::Result<bool> {
        // Only a folder certainly absent is free: one Perch cannot look at now may be a deleted bot's home.
        let on_disk = match root.map(|root| std::fs::symlink_metadata(root.join(slug))) {
            None => false,
            Some(Ok(_)) => true,
            // No folder can be there: nothing at that path, or no folder on the way to it.
            Some(Err(error))
                if error.kind() == std::io::ErrorKind::NotFound
                    || error.raw_os_error() == Some(libc::ENOTDIR) =>
            {
                false
            }
            Some(Err(error)) => {
                return Err(anyhow::anyhow!(
                "Perch could not look at the bots' homes to choose a folder for this one: {error}"
            ))
            }
        };
        Ok(on_disk
            || conn
                .query_row("SELECT 1 FROM bots WHERE slug = ?1", params![slug], |_| {
                    Ok(())
                })
                .optional()?
                .is_some())
    };
    let mut slug = base.clone();
    let mut n = 1;
    while taken(&slug)? {
        n += 1;
        slug = format!("{base}-{n}");
    }
    Ok(slug)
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
                slug TEXT,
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
             );
             -- Where each source of a bot was last read up to.
             CREATE TABLE IF NOT EXISTS bot_cursors (
                bot_id TEXT NOT NULL,
                source TEXT NOT NULL,
                cursor TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (bot_id, source)
             );
             CREATE TABLE IF NOT EXISTS bot_events (
                id TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                source TEXT NOT NULL,
                event_id TEXT NOT NULL,
                thread_id TEXT NOT NULL,
                sender_id TEXT NOT NULL,
                sender_name TEXT NOT NULL,
                text TEXT NOT NULL,
                state TEXT NOT NULL,
                mail_id TEXT,
                link TEXT,
                attempt INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                UNIQUE (bot_id, source, event_id)
             );
             CREATE INDEX IF NOT EXISTS bot_events_mail ON bot_events(mail_id);
             CREATE TABLE IF NOT EXISTS bot_posts (
                id TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                source TEXT NOT NULL,
                thread_id TEXT NOT NULL,
                sender_id TEXT NOT NULL DEFAULT '',
                sender_name TEXT NOT NULL DEFAULT '',
                event_row TEXT,
                kind TEXT NOT NULL,
                text TEXT NOT NULL,
                file TEXT,
                state TEXT NOT NULL,
                reason TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                parts_sent INTEGER NOT NULL DEFAULT 0
             );
             CREATE INDEX IF NOT EXISTS bot_posts_bot ON bot_posts(bot_id, created_at);
             -- The message a job (a sub-session, or the card that may start one) was started for
             -- (`event_row` empty: none), and the lead it was started under.
             CREATE TABLE IF NOT EXISTS bot_jobs (
                key TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                event_row TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                lead_session_id TEXT NOT NULL DEFAULT ''
             );",
        )?;
        if !Self::has_column(conn, "bot_jobs", "lead_session_id")? {
            conn.execute(
                "ALTER TABLE bot_jobs ADD COLUMN lead_session_id TEXT NOT NULL DEFAULT ''",
                [],
            )?;
        }
        // What the lead's conversation was last given at launch (`server::bots::start_with`), as a digest.
        if !Self::has_column(conn, "bots", "launched")? {
            conn.execute("ALTER TABLE bots ADD COLUMN launched TEXT", [])?;
        }
        // An event's link came after the first bots tables.
        if !Self::has_column(conn, "bot_events", "link")? {
            conn.execute("ALTER TABLE bot_events ADD COLUMN link TEXT", [])?;
        }
        // A bot's home folder came after them: each bot kept before it gets one, by its name.
        if !Self::has_column(conn, "bots", "slug")? {
            conn.execute("ALTER TABLE bots ADD COLUMN slug TEXT", [])?;
        }
        // The Project an old instructions file is in, kept apart from the bot's default Project, which the
        // person may change before the file is copied (`server::bots::import_instructions_file`).
        if !Self::has_column(conn, "bots", "instructions_project")? {
            conn.execute("ALTER TABLE bots ADD COLUMN instructions_project TEXT", [])?;
        }
        conn.execute(
            "UPDATE bots SET instructions_project = project_id
             WHERE instructions_file IS NOT NULL AND instructions_file != ''
               AND (instructions_project IS NULL OR instructions_project = '')",
            [],
        )?;
        let homeless: Vec<(String, String)> = conn
            .prepare(
                "SELECT id, name FROM bots WHERE slug IS NULL OR slug = '' ORDER BY created_at, id",
            )?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<Result<_, _>>()?;
        // The homes are beside the database (`server::bots::bots_root`): a folder already there is never taken.
        let path: String = conn.query_row("PRAGMA database_list", [], |row| row.get(2))?;
        let root = (!path.is_empty())
            .then(|| Path::new(&path).parent().map(|dir| dir.join("bots")))
            .flatten();
        for (id, name) in homeless {
            let slug = unique_slug(conn, root.as_deref(), &name)?;
            conn.execute("UPDATE bots SET slug = ?2 WHERE id = ?1", params![id, slug])?;
        }
        // The parts of a reply already sent came after them too.
        if !Self::has_column(conn, "bot_posts", "parts_sent")? {
            conn.execute(
                "ALTER TABLE bot_posts ADD COLUMN parts_sent INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        Ok(())
    }

    /// The first open that adds the bots tables to a database that already holds sessions keeps a
    /// consistent copy beside it first (`<db>.pre-bots.bak`, never over an earlier one). The copy is
    /// written to a temporary sibling, checked, then renamed, so an interrupted copy never takes the
    /// backup's name; an existing backup that is not a whole database refuses the migration rather
    /// than going on without one.
    pub(super) fn back_up_before_bots(conn: &Connection, path: &Path) -> anyhow::Result<()> {
        if !has_table(conn, "sessions")? || has_table(conn, "bot_posts")? {
            return Ok(());
        }
        Self::back_up_checked(conn, path, ".pre-bots.bak", "sessions")
    }

    /// The first open that gives bots their homes (the `slug` column, the Project an old instructions file is
    /// in, then the Project a job names) keeps a
    /// checked copy beside the database first (`<db>.pre-bot-homes.bak`), before any of those changes; the
    /// copy of each bot's old instructions file into its soul (`server::bots`) relies on the same copy.
    pub(super) fn back_up_before_bot_homes(conn: &Connection, path: &Path) -> anyhow::Result<()> {
        if !has_table(conn, "bots")? || Self::has_column(conn, "bots", "instructions_project")? {
            return Ok(());
        }
        Self::back_up_checked(conn, path, ".pre-bot-homes.bak", "bots")
    }

    /// A consistent copy of the database as `<path><suffix>`, never over an earlier one. It is written to a
    /// temporary sibling (readable by its owner only), checked (whole, holding `table` and every old instructions file
    /// a bot still names with its Project and folder, [`pending_instructions`]), then published under the backup's
    /// name without replacing one there, so an interrupted copy never takes the backup's name; an
    /// existing backup that is not a whole database refuses the change rather than going on without one. A
    /// whole one that does not hold those pointers (a copy of another history, or of this one before they were
    /// kept) protects nothing it would be needed for: a copy of its own is kept beside it, as
    /// `<path><suffix>` with `-2`, `-3`, … before `.bak`.
    pub(super) fn back_up_checked(
        conn: &Connection,
        path: &Path,
        suffix: &str,
        table: &str,
    ) -> anyhow::Result<()> {
        let pointers = pending_instructions(conn)?;
        let named = |n: usize| {
            let mut backup = path.as_os_str().to_owned();
            match (n, suffix.strip_suffix(".bak")) {
                (1, _) | (_, None) => backup.push(suffix),
                (n, Some(stem)) => backup.push(format!("{stem}-{n}.bak")),
            }
            PathBuf::from(backup)
        };
        let whole = |copy: &Path| -> anyhow::Result<Connection> {
            let copy =
                Connection::open_with_flags(copy, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            let quick: String = copy.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
            anyhow::ensure!(quick == "ok" && has_table(&copy, table)?, "not whole");
            Ok(copy)
        };
        let holds = |copy: &Connection| -> bool {
            pending_instructions(copy).is_ok_and(|kept| pointers.iter().all(|p| kept.contains(p)))
        };
        let mut n = 1;
        let backup = loop {
            let backup = named(n);
            match std::fs::symlink_metadata(&backup) {
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => break backup,
                Err(error) => return Err(error.into()),
                Ok(meta) => private_backup(&backup, &meta)?,
            }
            let copy = whole(&backup).map_err(|_| {
                anyhow::anyhow!(
                    "{} is not a whole copy of the history; move it aside and open Perch again",
                    backup.display()
                )
            })?;
            if holds(&copy) {
                return Ok(());
            }
            anyhow::ensure!(
                n < 100,
                "too many copies of the history beside it; move some aside"
            );
            n += 1;
        };
        let usable = |copy: &Path| whole(copy).is_ok_and(|copy| holds(&copy));
        // An unfinished copy an older Perch left beside the backup is never trusted, and goes.
        let mut legacy = backup.clone().into_os_string();
        legacy.push(".partial");
        let _ = std::fs::remove_file(PathBuf::from(legacy));
        // The copy is made in a folder of this open's own, readable by its owner only from the moment it exists
        // (SQLite makes the file with the usual mode), so no one else reads the history through it, and no other
        // core sharing the data folder can remove or replace it before it is checked and published.
        // ponytail: a staging folder left by a killed open stays (private); sweep `.backup-*` folders if they pile up.
        let staging = {
            let mut name = backup.clone().into_os_string();
            name.push(format!(".backup-{}", uuid::Uuid::new_v4()));
            PathBuf::from(name)
        };
        {
            use std::os::unix::fs::DirBuilderExt;
            std::fs::DirBuilder::new().mode(0o700).create(&staging)?;
        }
        let partial = staging.join("copy");
        let made = (|| -> anyhow::Result<()> {
            conn.execute("VACUUM INTO ?1", params![partial.to_string_lossy()])?;
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&partial, std::fs::Permissions::from_mode(0o600))?;
            anyhow::ensure!(
                usable(&partial),
                "the copy of the history made before this change did not check out"
            );
            Ok(())
        })();
        // Published under its name only if none is there yet: another core sharing the folder that published one
        // meanwhile keeps it, and that one is checked like any other.
        let published = made.map(|()| std::fs::hard_link(&partial, &backup));
        let _ = std::fs::remove_dir_all(&staging);
        let published = published?;
        match published {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                Self::back_up_checked(conn, path, suffix, table)
            }
            Err(error) => Err(error.into()),
        }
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
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        // No default Project is allowed: each job then names its own.
        anyhow::ensure!(
            bot.project_id.is_empty()
                || tx
                    .query_row(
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
            bot.approval.as_deref().unwrap_or("ask"),
            bot.posting.as_deref().unwrap_or("now"),
            allowlist,
            sources,
            now
        ];
        let on =
            |sources: &[BotSource]| sources.iter().any(|source| source.kind == schedules::KIND);
        let id = match &bot.id {
            Some(id) => {
                let was_on = tx
                    .query_row(
                        "SELECT sources FROM bots WHERE id = ?1",
                        params![id],
                        |row| row.get::<_, String>(0),
                    )
                    .optional()?
                    .and_then(|kept| serde_json::from_str::<Vec<BotSource>>(&kept).ok())
                    .is_some_and(|kept| on(&kept));
                let changed = tx.execute(
                    "UPDATE bots SET name = ?1, project_id = ?2, agent = ?3, model = ?4, effort = ?5,
                        approval = ?6, posting = ?7, allowlist = ?8, sources = ?9, updated_at = ?10
                     WHERE id = ?11",
                    rusqlite::params_from_iter(fields.iter().copied().chain([id as &dyn rusqlite::ToSql])),
                )?;
                anyhow::ensure!(changed == 1, "That bot no longer exists.");
                // A source the bot no longer has keeps no secret flags (the caller cleared the store).
                tx.execute(
                    "DELETE FROM bot_secrets WHERE bot_id = ?1
                       AND source NOT IN (SELECT json_extract(value, '$.kind') FROM json_each(?2))",
                    params![id, sources],
                )?;
                if on(&bot.sources) && !was_on {
                    seed_schedule_cursor(&tx, id, now)?;
                }
                id.clone()
            }
            None => {
                let id = Uuid::new_v4().to_string();
                let root = self.bots_root.lock().unwrap().clone();
                let slug = unique_slug(&tx, root.as_deref(), &bot.name)?;
                tx.execute(
                    "INSERT INTO bots (name, project_id, agent, model, effort, approval, posting,
                        allowlist, sources, updated_at, id, slug, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?10)",
                    rusqlite::params_from_iter(
                        fields
                            .iter()
                            .copied()
                            .chain([&id as &dyn rusqlite::ToSql, &slug as &dyn rusqlite::ToSql]),
                    ),
                )?;
                if on(&bot.sources) {
                    seed_schedule_cursor(&tx, &id, now)?;
                }
                id
            }
        };
        tx.commit()?;
        Ok(id)
    }

    /// Point the bot at its lead. A bot that is gone is an error, never a silent no-op: a lead
    /// launched for it would be tracked by nothing.
    pub fn set_bot_lead(&self, id: &str, session_id: Option<&str>) -> anyhow::Result<()> {
        let changed = self.conn.lock().unwrap().execute(
            "UPDATE bots SET lead_session_id = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, session_id, now_millis()],
        )?;
        anyhow::ensure!(changed == 1, "That bot no longer exists.");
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
        for table in [
            "bot_secrets",
            "bot_cursors",
            "bot_events",
            "bot_posts",
            "bot_jobs",
        ] {
            tx.execute(
                &format!("DELETE FROM {table} WHERE bot_id = ?1"),
                params![id],
            )?;
        }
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

    /// Each bot that still names an instructions file (kept before bots had a home), with the Project
    /// it is in, its default Project when the file was first seen and never the one it has now:
    /// `(bot id, project id, file)`. Its text is imported once into `SOUL.md`.
    pub fn bots_with_instructions_file(&self) -> anyhow::Result<Vec<(String, String, String)>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, COALESCE(NULLIF(instructions_project, ''), project_id), instructions_file FROM bots
             WHERE instructions_file IS NOT NULL AND instructions_file != '' ORDER BY created_at, id",
        )?;
        let rows = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    }

    /// The bot's instructions file was imported (or there was nothing to import): it is not read again.
    pub fn forget_instructions_file(&self, id: &str) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE bots SET instructions_file = NULL WHERE id = ?1",
            params![id],
        )?;
        Ok(())
    }

    /// Point a bot at a Project id that may not exist (tests of a bot whose Project is gone).
    #[cfg(test)]
    pub fn set_bot_project_for_tests(&self, id: &str, project_id: &str) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE bots SET project_id = ?2 WHERE id = ?1",
            params![id, project_id],
        )?;
        Ok(())
    }

    /// Name an instructions file as a bot kept before bots had a home did (tests of its import).
    #[cfg(test)]
    pub fn set_instructions_file(&self, id: &str, file: &str) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE bots SET instructions_file = ?2, instructions_project = project_id WHERE id = ?1",
            params![id, file],
        )?;
        Ok(())
    }

    /// The bot whose home folder is `slug`.
    pub fn bot_by_slug(&self, slug: &str) -> anyhow::Result<Option<BotRow>> {
        Ok(self.bots()?.into_iter().find(|row| row.slug == slug))
    }

    /// The bot whose current lead is `session_id`.
    pub fn bot_for_lead(&self, session_id: &str) -> anyhow::Result<Option<BotRow>> {
        Ok(self
            .bots()?
            .into_iter()
            .find(|row| row.lead_session_id.as_deref() == Some(session_id)))
    }

    /// The digest of the launch text the bot's lead was last started with (`server::bots::start_with`).
    pub fn bot_launched(&self, bot_id: &str) -> anyhow::Result<Option<String>> {
        Ok(self
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT launched FROM bots WHERE id = ?1",
                params![bot_id],
                |row| row.get(0),
            )
            .optional()?
            .flatten())
    }

    /// Keep the digest of the launch text the bot's lead is started with now.
    pub fn set_bot_launched(&self, bot_id: &str, digest: &str) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "UPDATE bots SET launched = ?2 WHERE id = ?1",
            params![bot_id, digest],
        )?;
        Ok(())
    }

    /// Where `source` of `bot_id` was last read up to.
    pub fn bot_cursor(&self, bot_id: &str, source: &str) -> anyhow::Result<Option<String>> {
        Ok(self
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT cursor FROM bot_cursors WHERE bot_id = ?1 AND source = ?2",
                params![bot_id, source],
                |row| row.get(0),
            )
            .optional()?)
    }

    /// Keep what a fetch found and move the cursor past it, in one transaction: an event already
    /// kept (the same source id) is left as it is. Returns how many were new.
    pub fn record_bot_events(
        &self,
        bot_id: &str,
        source: &str,
        events: &[Event],
        cursor: Option<&str>,
    ) -> anyhow::Result<usize> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let now = now_millis();
        let mut fresh = 0;
        for event in events {
            fresh += tx.execute(
                "INSERT OR IGNORE INTO bot_events (id, bot_id, source, event_id, thread_id,
                    sender_id, sender_name, text, state, created_at, updated_at, link)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'new', ?9, ?9, ?10)",
                params![
                    Uuid::new_v4().to_string(),
                    bot_id,
                    source,
                    event.event_id,
                    event.thread_id,
                    event.sender_id,
                    event.sender_name,
                    event.text,
                    now,
                    event.link
                ],
            )?;
        }
        if let Some(cursor) = cursor {
            tx.execute(
                "INSERT INTO bot_cursors (bot_id, source, cursor, updated_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(bot_id, source) DO UPDATE SET cursor = excluded.cursor,
                    updated_at = excluded.updated_at",
                params![bot_id, source, cursor, now],
            )?;
        }
        tx.commit()?;
        Ok(fresh)
    }

    fn bot_events_where(
        &self,
        filter: &str,
        values: &[&dyn rusqlite::ToSql],
    ) -> anyhow::Result<Vec<BotEventRow>> {
        let conn = self.conn.lock().unwrap();
        let mut statement = conn.prepare(&format!(
            "SELECT {EVENT_COLUMNS} FROM bot_events WHERE {filter} ORDER BY created_at, rowid"
        ))?;
        let rows = statement
            .query_map(values, event_of)?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    }

    /// When the latest event of `source` of `bot_id` was kept (ms), by the part of its source id before
    /// `@`: for a schedule (`<schedule id>@<local time>`), when it was last triggered.
    pub fn bot_event_times(
        &self,
        bot_id: &str,
        source: &str,
    ) -> anyhow::Result<std::collections::BTreeMap<String, i64>> {
        let conn = self.conn.lock().unwrap();
        let mut statement = conn.prepare(
            "SELECT substr(event_id, 1, instr(event_id, '@') - 1) AS key, MAX(created_at)
             FROM bot_events WHERE bot_id = ?1 AND source = ?2 AND instr(event_id, '@') > 1
             GROUP BY key",
        )?;
        let times = statement
            .query_map(params![bot_id, source], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })?
            .collect::<Result<_, _>>()?;
        Ok(times)
    }

    /// The events of `bot_id` in `state`, oldest first.
    pub fn bot_events_in_state(
        &self,
        bot_id: &str,
        state: &str,
    ) -> anyhow::Result<Vec<BotEventRow>> {
        self.bot_events_where("bot_id = ?1 AND state = ?2", &[&bot_id, &state])
    }

    pub fn bot_event(&self, id: &str) -> anyhow::Result<Option<BotEventRow>> {
        Ok(self.bot_events_where("id = ?1", &[&id])?.pop())
    }

    pub fn bot_event_by_mail(&self, mail_id: &str) -> anyhow::Result<Option<BotEventRow>> {
        Ok(self.bot_events_where("mail_id = ?1", &[&mail_id])?.pop())
    }

    /// Move one event from `from` to `to` (with its mail, when queued). False: it was not in `from`.
    pub fn move_bot_event(
        &self,
        id: &str,
        from: &str,
        to: &str,
        mail_id: Option<&str>,
    ) -> anyhow::Result<bool> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_events SET state = ?3, mail_id = COALESCE(?4, mail_id), updated_at = ?5
             WHERE id = ?1 AND state = ?2",
            params![id, from, to, mail_id, now_millis()],
        )? == 1)
    }

    /// Events whose mail went stale before reaching any lead (the lead was replaced, or deleted)
    /// are new again, for the bot's next lead, under their next attempt. A mail that may have
    /// reached a lead (delivered, unconfirmed) is never queued again.
    pub fn requeue_stale_bot_events(&self, bot_id: &str) -> anyhow::Result<usize> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_events SET state = 'new', mail_id = NULL, attempt = attempt + 1,
                updated_at = ?2
             WHERE bot_id = ?1 AND state = 'queued'
               AND mail_id IN (SELECT id FROM agent_mail WHERE state = 'undelivered')",
            params![bot_id, now_millis()],
        )?)
    }

    /// The messages handed to `bot_id`'s lead (or being, or that may have been) whose turn is not
    /// settled, oldest first, each with what its mail says; `mail` is `None` when the mail is gone
    /// (its lead was deleted).
    pub fn open_bot_events(&self, bot_id: &str) -> anyhow::Result<Vec<OpenBotEvent>> {
        let conn = self.conn.lock().unwrap();
        let columns = EVENT_COLUMNS
            .split(',')
            .map(|column| format!("e.{}", column.trim()))
            .collect::<Vec<_>>()
            .join(", ");
        let mut statement = conn.prepare(&format!(
            "SELECT {columns}, m.id, m.target_session_id, m.state, m.updated_at
             FROM bot_events e LEFT JOIN agent_mail m ON m.id = e.mail_id
             WHERE e.bot_id = ?1 AND e.state = 'queued'
               AND (m.id IS NULL OR m.state IN ('delivering', 'delivered', 'unconfirmed'))
             ORDER BY e.created_at, e.rowid"
        ))?;
        let rows = statement
            .query_map(params![bot_id], |row| {
                let event = event_of(row)?;
                // The mail's columns follow the event's 13.
                let mail = match row.get::<_, Option<String>>(13)? {
                    Some(_) => Some(OpenMail {
                        target_session_id: row.get(14)?,
                        state: row.get(15)?,
                        updated_at: row.get(16)?,
                    }),
                    None => None,
                };
                Ok(OpenBotEvent { event, mail })
            })?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    }

    /// A person's Deliver again for a message that is unresolved: its receipt is answered and the
    /// event is new again under its next attempt, in one transaction, so it is queued once for the
    /// lead's next turn. False: either was answered already.
    pub fn redeliver_bot_event(&self, post_id: &str) -> anyhow::Result<bool> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let now = now_millis();
        let moved = tx.execute(
            "UPDATE bot_posts SET state = 'redelivered', updated_at = ?2
             WHERE id = ?1 AND state = 'unresolved'",
            params![post_id, now],
        )?;
        let requeued = tx.execute(
            "UPDATE bot_events SET state = 'new', mail_id = NULL, attempt = attempt + 1,
                updated_at = ?2
             WHERE state = 'unresolved' AND id = (SELECT event_row FROM bot_posts WHERE id = ?1)",
            params![post_id, now],
        )?;
        if moved != 1 || requeued != 1 {
            return Ok(false);
        }
        tx.commit()?;
        Ok(true)
    }

    /// Claim the bot's message `mail_id` for its one delivery only if it may still go: its event's bot
    /// still leads with the mail's receiver, still reads that source and still allows that sender. A
    /// message that may no longer go is withdrawn in the same transaction (`withdraw_revoked`). False:
    /// it is not delivered, either way.
    pub fn claim_external_mail(&self, mail_id: &str) -> anyhow::Result<bool> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let allowed = external_mail_allowed(&tx, mail_id)?;
        let moved = if allowed {
            tx.execute(
                "UPDATE agent_mail SET state = 'delivering', reason = '', updated_at = ?2
                 WHERE id = ?1 AND state = 'queued'",
                params![mail_id, now_millis()],
            )? == 1
        } else {
            withdraw(&tx, mail_id)?;
            false
        };
        tx.commit()?;
        Ok(moved)
    }

    /// After a bot's settings changed: every message of it still waiting in the queue whose sender or
    /// source it no longer takes is withdrawn (its mail undelivered, its event `revoked`), so none
    /// reaches the agent when it goes idle. Returns how many.
    pub fn withdraw_revoked(&self, bot_id: &str) -> anyhow::Result<usize> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let waiting: Vec<String> = tx
            .prepare(
                "SELECT m.id FROM bot_events e JOIN agent_mail m ON m.id = e.mail_id
                 WHERE e.bot_id = ?1 AND e.state = 'queued' AND m.state IN ('queued', 'held')",
            )?
            .query_map(params![bot_id], |row| row.get(0))?
            .collect::<Result<_, _>>()?;
        let mut withdrawn = 0;
        for mail in waiting {
            if !external_mail_allowed(&tx, &mail)? {
                withdraw(&tx, &mail)?;
                withdrawn += 1;
            }
        }
        tx.commit()?;
        Ok(withdrawn)
    }

    /// A lead being deleted (inside its delete's transaction): each of its bot's messages whose mail
    /// certainly never reached it (still queued, held or undelivered) is new again under its next
    /// attempt, for the bot's next lead. One that may have reached it (claimed, delivered,
    /// unconfirmed) is left: its mail goes with the lead, and it is unresolved (`settle`), never
    /// sent again by Perch.
    pub(super) fn return_undelivered_bot_events_locked(
        conn: &Connection,
        session_id: &str,
    ) -> anyhow::Result<usize> {
        Ok(conn.execute(
            "UPDATE bot_events SET state = 'new', mail_id = NULL, attempt = attempt + 1,
                updated_at = ?2
             WHERE state = 'queued' AND mail_id IN (SELECT id FROM agent_mail
                WHERE target_session_id = ?1 AND state IN ('queued', 'held', 'undelivered'))",
            params![session_id, now_millis()],
        )?)
    }

    /// Whether `lead` is answering a message from outside: one was handed to it (or is being) and
    /// its turn has not ended. The next waits, so each turn answers one message.
    pub fn bot_turn_open(&self, lead: &str) -> anyhow::Result<bool> {
        Ok(self
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT 1 FROM bot_events e JOIN agent_mail m ON m.id = e.mail_id
                 WHERE m.target_session_id = ?1 AND e.state = 'queued'
                   AND m.state IN ('delivering', 'delivered', 'unconfirmed')
                 LIMIT 1",
                params![lead],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    /// Remember that the job `key` (a sub-session, or a card that may start one), which `lead`
    /// started, was started for the message `event_row` (empty: for none). The first answer stays.
    pub fn remember_bot_job(
        &self,
        key: &str,
        bot_id: &str,
        event_row: &str,
        lead: &str,
    ) -> anyhow::Result<()> {
        self.conn.lock().unwrap().execute(
            "INSERT OR IGNORE INTO bot_jobs (key, bot_id, event_row, created_at, lead_session_id)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![key, bot_id, event_row, now_millis(), lead],
        )?;
        Ok(())
    }

    /// A sub-session about to be started from the card `card` by `lead` takes the card's message as
    /// it was when the card was made, or none when the card had none, before it is launched: what is
    /// open when the person approves the card never decides where its job's report goes.
    pub fn inherit_bot_job(&self, card: &str, child: &str, lead: &str) -> anyhow::Result<()> {
        let conn = self.conn.lock().unwrap();
        let inherited = conn.execute(
            "INSERT OR IGNORE INTO bot_jobs (key, bot_id, event_row, created_at, lead_session_id)
             SELECT ?2, bot_id, event_row, ?3, ?4 FROM bot_jobs WHERE key = ?1",
            params![card, child, now_millis(), lead],
        )?;
        if inherited == 0 {
            conn.execute(
                "INSERT OR IGNORE INTO bot_jobs (key, bot_id, event_row, created_at, lead_session_id)
                 SELECT ?1, id, '', ?2, ?3 FROM bots WHERE lead_session_id = ?3 LIMIT 1",
                params![child, now_millis(), lead],
            )?;
        }
        Ok(())
    }

    /// The bot and message of the job `child_session_id`, only while it is still a sub-session of the
    /// lead that started it: a promoted or moved session is no longer the bot's job. `None` also for a
    /// job started for no message.
    pub fn bot_job(&self, child_session_id: &str) -> anyhow::Result<Option<(String, BotEventRow)>> {
        let row: Option<(String, String, String)> = self
            .conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT j.bot_id, j.event_row, j.lead_session_id FROM bot_jobs j
                 JOIN sessions s ON s.id = j.key AND s.parent_session_id = j.lead_session_id
                 WHERE j.key = ?1",
                params![child_session_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        let Some((bot_id, event_row, _)) = row else {
            return Ok(None);
        };
        Ok(self
            .bot_event(&event_row)?
            .filter(|event| event.bot_id == bot_id)
            .map(|event| (bot_id, event)))
    }

    pub fn add_bot_post(&self, new: &NewBotPost<'_>) -> anyhow::Result<BotPostRow> {
        let id = insert_bot_post(&self.conn.lock().unwrap(), new)?;
        self.bot_post(&id)?
            .ok_or_else(|| anyhow::anyhow!("the post just kept is gone"))
    }

    /// Move an event from one of `from` to `to` and keep `post` for it, in one transaction: a
    /// decided event always has its post (the refusal note, the reply, the receipt that there was
    /// none), and a crash between the two leaves the event undecided. `None`: it was in none of
    /// `from` (another poll or worker decided it), and nothing was kept.
    pub fn settle_bot_event(
        &self,
        from: &[&str],
        to: &str,
        post: &NewBotPost<'_>,
    ) -> anyhow::Result<Option<BotPostRow>> {
        let id = {
            let mut conn = self.conn.lock().unwrap();
            let tx = conn.transaction()?;
            let moved = tx.execute(
                "UPDATE bot_events SET state = ?3, updated_at = ?4
                 WHERE id = ?1 AND state IN (SELECT value FROM json_each(?2))",
                params![
                    post.event.id,
                    serde_json::to_string(from)?,
                    to,
                    now_millis()
                ],
            )?;
            if moved == 0 {
                return Ok(None);
            }
            let id = insert_bot_post(&tx, post)?;
            tx.commit()?;
            id
        };
        self.bot_post(&id)
    }

    /// Queue an undecided event's message for the lead and link the two, in one transaction: the
    /// delivery loop never sees external mail whose event does not name it, and an event is never
    /// `queued` without its mail.
    pub fn queue_bot_event_mail(
        &self,
        event_id: &str,
        new: &NewMail<'_>,
    ) -> anyhow::Result<EventQueued> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let mail = match self.admit_mail_in(
            &tx,
            new,
            crate::agent_mail::MailKind::External,
            crate::agent_mail::MailState::Queued,
        )? {
            Enqueued::New(mail) | Enqueued::Existing(mail) => mail,
            Enqueued::Refused(_) => return Ok(EventQueued::Waiting),
        };
        let linked = tx.execute(
            "UPDATE bot_events SET state = 'queued', mail_id = ?2, updated_at = ?3
             WHERE id = ?1 AND state = 'new'",
            params![event_id, mail.id, now_millis()],
        )?;
        if linked == 0 {
            // Another poll decided it first: its mail stands, this one is not kept.
            return Ok(EventQueued::Taken);
        }
        tx.commit()?;
        Ok(EventQueued::Queued)
    }

    fn bot_posts_where(
        &self,
        filter: &str,
        values: &[&dyn rusqlite::ToSql],
    ) -> anyhow::Result<Vec<BotPostRow>> {
        let conn = self.conn.lock().unwrap();
        let mut statement = conn.prepare(&format!(
            "SELECT {POST_COLUMNS} FROM bot_posts p LEFT JOIN bot_events e ON e.id = p.event_row
             WHERE {filter}"
        ))?;
        let rows = statement
            .query_map(values, post_of)?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    }

    pub fn bot_post(&self, id: &str) -> anyhow::Result<Option<BotPostRow>> {
        Ok(self.bot_posts_where("p.id = ?1", &[&id])?.pop())
    }

    /// What a bot's chat shows, oldest first: its latest `limit` posts, and every one that still waits
    /// for the person however old (held in the outbox, failed, unconfirmed, a message unresolved), so
    /// newer receipts never push a Pending decision or a Retry out of reach.
    pub fn bot_posts_shown(&self, bot_id: &str, limit: usize) -> anyhow::Result<Vec<BotPostRow>> {
        self.bot_posts_where(
            "p.bot_id = ?1 AND (p.state IN ('held', 'failed', 'unconfirmed', 'unresolved')
                OR p.id IN (SELECT id FROM bot_posts WHERE bot_id = ?1
                            ORDER BY created_at DESC, rowid DESC LIMIT ?2))
             ORDER BY p.created_at, p.rowid",
            &[&bot_id, &(limit as i64)],
        )
    }

    /// Posts queued to go that no attempt claimed (the core stopped first), oldest first: safe to
    /// send once, as nothing of them left Perch.
    pub fn queued_bot_posts(&self) -> anyhow::Result<Vec<BotPostRow>> {
        self.bot_posts_where("p.state = 'queued' ORDER BY p.created_at, p.rowid", &[])
    }

    /// `bot_id`'s posts queued since before `before` (ms) and never claimed, oldest first, at most `limit`.
    pub fn stranded_bot_posts(
        &self,
        bot_id: &str,
        before: i64,
        limit: usize,
    ) -> anyhow::Result<Vec<BotPostRow>> {
        self.bot_posts_where(
            "p.bot_id = ?1 AND p.state = 'queued' AND p.updated_at < ?2
             ORDER BY p.created_at, p.rowid LIMIT ?3",
            &[&bot_id, &before, &(limit as i64)],
        )
    }

    /// The bot's latest `limit` posts, oldest first.
    pub fn bot_posts(&self, bot_id: &str, limit: usize) -> anyhow::Result<Vec<BotPostRow>> {
        let mut rows = self.bot_posts_where(
            "p.bot_id = ?1 ORDER BY p.created_at DESC, p.rowid DESC LIMIT ?2",
            &[&bot_id, &(limit as i64)],
        )?;
        rows.reverse();
        Ok(rows)
    }

    /// Move a post from one of `from` to `to`, with its reason, and its text when it was edited.
    /// False: it was in none of `from` (another answer or attempt got there first).
    pub fn move_bot_post(
        &self,
        id: &str,
        from: &[&str],
        to: &str,
        reason: &str,
        text: Option<&str>,
    ) -> anyhow::Result<bool> {
        let from = serde_json::to_string(from)?;
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_posts SET state = ?3, reason = ?4, text = COALESCE(?5, text), updated_at = ?6
             WHERE id = ?1 AND state IN (SELECT value FROM json_each(?2))",
            params![id, from, to, reason, text, now_millis()],
        )? == 1)
    }

    /// Settle the attempt that holds a post (`posting`): its outcome, why, and how many of its parts are
    /// sent in all. False: no attempt holds it.
    pub fn finish_bot_post(
        &self,
        id: &str,
        to: &str,
        reason: &str,
        parts_sent: usize,
    ) -> anyhow::Result<bool> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_posts SET state = ?2, reason = ?3, parts_sent = MAX(parts_sent, ?4), updated_at = ?5
             WHERE id = ?1 AND state = 'posting'",
            params![id, to, reason, parts_sent as i64, now_millis()],
        )? == 1)
    }

    /// Keep the route the attempt that holds a post (`posting`) bound it to (`Source::bind`), so its Retry
    /// goes the same way. False: no attempt holds it.
    pub fn bind_bot_post_thread(&self, id: &str, thread_id: &str) -> anyhow::Result<bool> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_posts SET thread_id = ?2, updated_at = ?3 WHERE id = ?1 AND state = 'posting'",
            params![id, thread_id, now_millis()],
        )? == 1)
    }

    /// Keep that `parts_sent` parts of the post an attempt holds (`posting`) are confirmed, as each one is,
    /// so a core that stops before the attempt ends resumes after them. Never lowers the count. False: no
    /// attempt holds it.
    pub fn checkpoint_bot_post(&self, id: &str, parts_sent: usize) -> anyhow::Result<bool> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_posts SET parts_sent = MAX(parts_sent, ?2), updated_at = ?3
             WHERE id = ?1 AND state = 'posting'",
            params![id, parts_sent as i64, now_millis()],
        )? == 1)
    }

    /// Every job a bot remembered, as (key, event row), oldest first.
    #[cfg(test)]
    pub(crate) fn bot_jobs_for_test(&self, bot_id: &str) -> Vec<(String, String)> {
        let conn = self.conn.lock().unwrap();
        let mut statement = conn
            .prepare(
                "SELECT key, event_row FROM bot_jobs WHERE bot_id = ?1 ORDER BY created_at, rowid",
            )
            .unwrap();
        statement
            .query_map(params![bot_id], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    /// Run `sql` as it is: the engine's tests inject faults with triggers.
    #[cfg(test)]
    pub(crate) fn execute_batch_for_test(&self, sql: &str) {
        self.conn.lock().unwrap().execute_batch(sql).unwrap();
    }

    /// A post claimed when the core stopped may have gone out: it is unconfirmed, for a person's Retry.
    pub fn mark_posting_bot_posts_unconfirmed(&self) -> anyhow::Result<usize> {
        Ok(self.conn.lock().unwrap().execute(
            "UPDATE bot_posts SET state = 'unconfirmed',
                reason = 'Perch stopped while posting it; it may have been posted', updated_at = ?1
             WHERE state = 'posting'",
            params![now_millis()],
        )?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A bot kept before bots had a home gets one named after it when the database opens, and a new
    /// bot of the same name gets the next free one: no two bots share a home.
    #[test]
    fn every_bot_has_a_home_of_its_own_and_one_kept_before_gets_one() {
        let path = std::env::temp_dir().join(format!("perch-bot-homes-{}.sqlite", Uuid::new_v4()));
        let db = HistoryDb::open(&path).unwrap();
        let (project, _) = db
            .create_project("local", "/tmp/perch-bot-home-p", None, None)
            .unwrap();
        let first = db.save_bot(&draft(&project.id)).unwrap();
        let second = db.save_bot(&draft("")).unwrap();
        assert_eq!(db.bot(&first).unwrap().unwrap().slug, "triage");
        assert_eq!(db.bot(&second).unwrap().unwrap().slug, "triage-2");
        assert_eq!(
            db.bot(&second).unwrap().unwrap().bot.project_id,
            "",
            "no default Project"
        );
        db.conn
            .lock()
            .unwrap()
            .execute("UPDATE bots SET slug = NULL WHERE id = ?1", params![first])
            .unwrap();
        drop(db);
        let db = HistoryDb::open(&path).unwrap();
        assert_eq!(db.bot(&first).unwrap().unwrap().slug, "triage");
        assert_eq!(db.bot_by_slug("triage").unwrap().unwrap().id, first);
        let _ = std::fs::remove_file(&path);
    }

    /// A home folder Perch cannot look at may be a deleted bot's: no slug is chosen past it.
    #[test]
    fn a_home_perch_cannot_look_at_is_never_taken_for_free() {
        use std::os::unix::fs::PermissionsExt;
        let homes = std::env::temp_dir().join(format!("perch-bot-homes-{}", Uuid::new_v4()));
        std::fs::create_dir_all(homes.join("triage")).unwrap();
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE bots (slug TEXT)").unwrap();
        std::fs::set_permissions(&homes, std::fs::Permissions::from_mode(0o000)).unwrap();
        let chosen = unique_slug(&conn, Some(&homes), "Triage");
        std::fs::set_permissions(&homes, std::fs::Permissions::from_mode(0o700)).unwrap();
        assert!(chosen.is_err(), "{chosen:?}");
        assert_eq!(
            unique_slug(&conn, Some(&homes), "Triage").unwrap(),
            "triage-2"
        );
        let _ = std::fs::remove_dir_all(&homes);
    }

    fn draft(project: &str) -> BotDraft {
        crate::bots::validate(BotDraft {
            id: None,
            name: "Triage".into(),
            project_id: project.into(),
            agent: "claude".into(),
            model: None,
            effort: None,
            approval: Some("start".into()),
            posting: None,
            instructions_file: None,
            allowlist: vec![BotAllowEntry {
                source: "telegram".into(),
                user_id: "42".into(),
                name: None,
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
            conn.execute_batch(
                "DROP TABLE bots; DROP TABLE bot_secrets; DROP TABLE bot_cursors;
                 DROP TABLE bot_events; DROP TABLE bot_posts; DROP TABLE bot_jobs;",
            )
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

    /// A database whose bots have no homes yet is copied aside, checked, before the first home change;
    /// a garbled copy at the backup's name refuses the change; and a bot kept from before homes never
    /// takes a home folder already on disk.
    #[test]
    fn homes_come_after_a_checked_copy_and_never_take_a_folder_on_disk() {
        let dir = std::env::temp_dir().join(format!("perch-bot-homes-bak-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        let older = || {
            let _ = std::fs::remove_dir_all(&dir);
            let db = HistoryDb::open(&path).unwrap();
            let id = db.save_bot(&draft("")).unwrap();
            db.conn
                .lock()
                .unwrap()
                .execute_batch(
                    "ALTER TABLE bots DROP COLUMN slug; ALTER TABLE bots DROP COLUMN instructions_project",
                )
                .unwrap();
            id
        };
        let backup = dir.join("history.sqlite.pre-bot-homes.bak");
        let id = older();
        std::fs::create_dir_all(dir.join("bots").join("triage")).unwrap();
        let db = HistoryDb::open(&path).unwrap();
        assert_eq!(db.bot(&id).unwrap().unwrap().slug, "triage-2");
        let copy = Connection::open(&backup).unwrap();
        assert!(
            !HistoryDb::has_column(&copy, "bots", "slug").unwrap(),
            "copied before"
        );
        drop((copy, db));

        older();
        std::fs::write(&backup, "not a database").unwrap();
        let refused = HistoryDb::open(&path).err().expect("the change is refused");
        assert!(
            refused.to_string().contains("not a whole copy"),
            "{refused}"
        );
        let conn = Connection::open(&path).unwrap();
        assert!(!HistoryDb::has_column(&conn, "bots", "slug").unwrap());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A whole copy at the backup's name that does not hold the old instructions files bots still name (a copy of
    /// another history, or of this one from before) protects nothing: a checked copy of this history is kept
    /// beside it, and the one there is left as it is.
    #[test]
    fn a_backup_without_the_pointers_it_protects_gets_a_copy_of_its_own() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("perch-bot-homes-foreign-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        let db = HistoryDb::open(&path).unwrap();
        let id = db.save_bot(&draft("")).unwrap();
        db.set_instructions_file(&id, "BOT.md").unwrap();
        db.conn
            .lock()
            .unwrap()
            .execute_batch("ALTER TABLE bots DROP COLUMN instructions_project")
            .unwrap();
        drop(db);
        let foreign = dir.join("foreign.sqlite");
        drop(HistoryDb::open(&foreign).unwrap());
        let backup = dir.join("history.sqlite.pre-bot-homes.bak");
        std::fs::copy(&foreign, &backup).unwrap();
        let db = HistoryDb::open(&path).unwrap();
        let own = Connection::open(dir.join("history.sqlite.pre-bot-homes-2.bak")).unwrap();
        assert_eq!(
            pending_instructions(&own)
                .unwrap()
                .into_iter()
                .map(|(id, file, ..)| (id, file))
                .collect::<Vec<_>>(),
            [(id.clone(), "BOT.md".to_string())]
        );
        assert_eq!(
            std::fs::metadata(dir.join("history.sqlite.pre-bot-homes-2.bak"))
                .unwrap()
                .permissions()
                .mode()
                & 0o777,
            0o600,
            "only its owner reads the copy"
        );
        assert!(pending_instructions(&Connection::open(&backup).unwrap())
            .unwrap()
            .is_empty());
        // A later change finds its copy and makes no other.
        db.back_up_once(".pre-bot-homes.bak", "bots").unwrap();
        assert!(!dir.join("history.sqlite.pre-bot-homes-3.bak").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A copy that names the same bot and file but relative to another Project (an older history in which the bot
    /// had moved) would restore a different file: a checked copy of this history is kept beside it.
    #[test]
    fn a_backup_naming_the_file_in_another_project_gets_a_copy_of_its_own() {
        let dir = std::env::temp_dir().join(format!("perch-bot-homes-moved-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        let db = HistoryDb::open(&path).unwrap();
        let id = db.save_bot(&draft("")).unwrap();
        db.set_instructions_file(&id, "BOT.md").unwrap();
        let backup = dir.join("history.sqlite.pre-bot-homes.bak");
        db.back_up_once(".pre-bot-homes.bak", "bots").unwrap();
        assert!(backup.exists());
        // The kept copy is made to name the file in another Project; this history is as it was.
        {
            let copy = Connection::open(&backup).unwrap();
            copy.execute(
                "UPDATE bots SET instructions_project = 'elsewhere', project_id = 'elsewhere' WHERE id = ?1",
                params![id],
            )
            .unwrap();
        }
        db.back_up_once(".pre-bot-homes.bak", "bots").unwrap();
        let own = dir.join("history.sqlite.pre-bot-homes-2.bak");
        assert_eq!(
            pending_instructions(&Connection::open(&own).unwrap()).unwrap(),
            pending_instructions(&db.conn.lock().unwrap()).unwrap()
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A copy cut off midway (the process killed during it) never stands in for the backup: an
    /// unfinished sibling is replaced by a checked copy, and a backup that is not a whole database
    /// refuses the migration, leaving the history as it was.
    #[test]
    fn an_interrupted_backup_is_never_taken_for_one() {
        let dir = std::env::temp_dir().join(format!("perch-bots-backup-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        let older = || {
            let db = HistoryDb::open(&path).unwrap();
            db.create_session("old", "/tmp").unwrap();
            let conn = db.conn.lock().unwrap();
            conn.execute_batch(
                "DROP TABLE bots; DROP TABLE bot_secrets; DROP TABLE bot_cursors;
                 DROP TABLE bot_events; DROP TABLE bot_posts; DROP TABLE bot_jobs;",
            )
            .unwrap();
        };
        older();
        let backup = dir.join("history.sqlite.pre-bots.bak");
        let partial = dir.join("history.sqlite.pre-bots.bak.partial");
        let _ = std::fs::remove_file(&backup);
        // An earlier open stopped partway through its copy.
        let whole = std::fs::read(&path).unwrap();
        std::fs::write(&partial, &whole[..whole.len() / 2]).unwrap();
        let db = HistoryDb::open(&path).unwrap();
        assert!(!partial.exists());
        let copy = Connection::open(&backup).unwrap();
        let quick: String = copy
            .query_row("PRAGMA quick_check", [], |r| r.get(0))
            .unwrap();
        assert_eq!(quick, "ok");
        drop((copy, db));

        // A backup of the old kind, written in place and cut off, is not a backup.
        let _ = std::fs::remove_dir_all(&dir);
        older();
        std::fs::write(&backup, &whole[..whole.len() / 2]).unwrap();
        let refused = HistoryDb::open(&path)
            .err()
            .expect("the migration is refused");
        assert!(
            refused.to_string().contains("not a whole copy"),
            "{refused}"
        );
        let conn = Connection::open(&path).unwrap();
        let bots: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE name = 'bots'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(bots, 0, "the history is left as it was");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The copy is made where no one else reads it and no other core sharing the folder can touch it (another's
    /// copy in progress at the old shared name included), is published readable by its owner only, and leaves
    /// nothing else behind; an existing backup is one only if it is this account's own regular file (a link is
    /// refused), and one readable by others is made private.
    #[test]
    fn a_backup_is_private_and_its_own() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("perch-bots-private-{}", Uuid::new_v4()));
        let path = dir.join("history.sqlite");
        let older = || {
            let db = HistoryDb::open(&path).unwrap();
            db.create_session("old", "/tmp").unwrap();
            db.conn
                .lock()
                .unwrap()
                .execute_batch(
                    "DROP TABLE bots; DROP TABLE bot_secrets; DROP TABLE bot_cursors;
                     DROP TABLE bot_events; DROP TABLE bot_posts; DROP TABLE bot_jobs;",
                )
                .unwrap();
        };
        let backup = dir.join("history.sqlite.pre-bots.bak");
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        older();
        let _ = std::fs::remove_file(&backup);
        // Another core's copy in progress under the old shared name.
        let other = dir.join("history.sqlite.pre-bots.bak.partial");
        std::fs::create_dir(&other).unwrap();
        drop(HistoryDb::open(&path).unwrap());
        assert_eq!(mode(&backup), 0o600);
        assert!(other.is_dir(), "another core's copy is not touched");
        let left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains(".backup-"))
            .collect();
        assert!(left.is_empty(), "{left:?}");

        // Kept readable by others by an older Perch: made private.
        older();
        std::fs::set_permissions(&backup, std::fs::Permissions::from_mode(0o644)).unwrap();
        drop(HistoryDb::open(&path).unwrap());
        assert_eq!(mode(&backup), 0o600);

        // A link at the backup's name is no backup, wherever it points.
        older();
        let elsewhere = dir.join("elsewhere.bak");
        std::fs::rename(&backup, &elsewhere).unwrap();
        std::os::unix::fs::symlink(&elsewhere, &backup).unwrap();
        let refused = HistoryDb::open(&path).err().expect("refused");
        assert!(
            refused.to_string().contains("this account made"),
            "{refused}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
