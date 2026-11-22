//! A bot's messages in and its replies out (docs/DECISIONS.md "2026-11-22 — Perch bots"), the same for
//! every source: `crate::bots::source` is the seam a connector fills, this is everything after it.
//!
//! In: a poll fetches what arrived after the source's stored cursor and keeps each event once
//! (`bot_events`, unique per source id) in the same transaction that moves the cursor, so a restart or
//! a catch-up never delivers twice. A sender not on the bot's allowlist is sent the refusal note and
//! the event is a `refused` row in the bot's chat; nothing reaches the agent. Anyone else's text is
//! queued for the bot's lead as `MailKind::External` through the ordinary delivery engine
//! (`server/agent_mail.rs`), which hands it over only to an idle lead, so each turn answers one message.
//!
//! Out: the turn a message started is found in the lead's transcript by the message id its banner
//! carries; when it ends, its final reply is posted to that message's thread, or held in the outbox
//! (a Pending decision: Post, Edit, Discard) when the bot's posting is `outbox`. A job's
//! `perch report` goes to the thread of the message it was started for (`bot_jobs`), and
//! `perch reply` posts mid-turn, only from the bot's lead or its sub-sessions. Every post, refusal and
//! failure is a `bot_posts` row; one is claimed for one attempt, and a failed or unconfirmed one is
//! moved again only by a person's Retry, never by Perch alone.
//!
//! Threads, cursors and seen events are keyed by the bot, never by its lead session, so a bot whose
//! Start makes a new session keeps them. The engine (`poll`, `turn_ended`, `send`, `act`, `reply`)
//! takes the database and a source and nothing else, so it is tested with `FakeSource`; the rest of
//! this file connects it to the running core.
use super::*;
use crate::agent_mail;
use crate::bots::source::{FakeSource, Posted, Source, FAKE};
use crate::db::{BotEventRow, BotPostRow, BotRow, Enqueued, NewBotPost, NewMail};
use crate::native_ui::transcript::{self, NativeUiBlock};
use crate::protocol::{BotPost, NativeUiSnapshot};
use std::path::Path;
use std::time::Duration;

/// How often each source is read.
const POLL_INTERVAL: Duration = Duration::from_secs(2);
/// The posts a bot's chat shows, newest.
pub(super) const POSTS_SHOWN: usize = 50;
/// The largest file `perch reply --file` posts.
pub(super) const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;

fn failed(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// Text from outside as it may reach an agent: no control characters but newline and tab, within
/// the message cap, never empty.
fn clean_text(text: &str) -> String {
    let mut clean: String = text
        .chars()
        .filter(|c| !c.is_control() || matches!(c, '\n' | '\t'))
        .collect();
    if clean.len() > agent_mail::BODY_MAX_BYTES {
        let mut end = agent_mail::BODY_MAX_BYTES;
        while !clean.is_char_boundary(end) {
            end -= 1;
        }
        clean.truncate(end);
        clean.push_str("\n[Perch cut this message here: it was longer than it passes on.]");
    }
    if clean.trim().is_empty() {
        "(a message with no text)".into()
    } else {
        clean
    }
}

/// What one poll of one source did.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Polled {
    /// Events seen for the first time.
    pub fresh: usize,
    /// Queued for the lead.
    pub queued: usize,
    /// Refusal posts made (their ids).
    pub refused: Vec<String>,
    /// Allowed, but waiting for the bot to run (or for room in its queue).
    pub waiting: usize,
}

/// Read `kind` of `bot` after its cursor, keep what is new, and decide every event still undecided.
pub(super) fn poll(
    db: &HistoryDb,
    bot: &BotRow,
    kind: &str,
    source: &dyn Source,
) -> Result<Polled, String> {
    let cursor = db.bot_cursor(&bot.id, kind).map_err(failed)?;
    let fetched = source.fetch(cursor.as_deref())?;
    let fresh = db
        .record_bot_events(&bot.id, kind, &fetched.events, fetched.cursor.as_deref())
        .map_err(failed)?;
    let mut polled = Polled {
        fresh,
        ..Polled::default()
    };
    decide(db, bot, kind, source, &mut polled)?;
    Ok(polled)
}

/// Refuse a stranger's event, queue an allowed one for the lead. An event that cannot be queued yet
/// (no lead running, a full queue) stays undecided and is tried on the next poll.
fn decide(
    db: &HistoryDb,
    bot: &BotRow,
    kind: &str,
    source: &dyn Source,
    polled: &mut Polled,
) -> Result<(), String> {
    db.requeue_stale_bot_events(&bot.id).map_err(failed)?;
    let undecided = db.bot_events_in_state(&bot.id, "new").map_err(failed)?;
    for event in undecided.iter().filter(|event| event.source == kind) {
        if !crate::bots::allowed(&bot.bot, kind, &event.event.sender_id) {
            // Moved first: a second poll racing this one finds it decided and sends nothing.
            if db
                .move_bot_event(&event.id, "new", "refused", None)
                .map_err(failed)?
            {
                let post = db
                    .add_bot_post(&NewBotPost {
                        bot_id: &bot.id,
                        event,
                        kind: "refusal",
                        text: crate::bots::REFUSAL_NOTE,
                        file: None,
                        state: "queued",
                        reason: "",
                    })
                    .map_err(failed)?;
                send(db, source, &post.id);
                polled.refused.push(post.id);
            }
            continue;
        }
        let Some(lead) = bot.lead_session_id.as_deref() else {
            polled.waiting += 1;
            continue;
        };
        let provider = db
            .get_session(lead)
            .map_err(failed)?
            .and_then(|row| row.cli_provider_id)
            .unwrap_or_default();
        let label = agent_mail::clean_label(&event.event.sender_name, &event.event.sender_id);
        let body = clean_text(&event.event.text);
        let key = format!("bot-event-{}-{}", event.id, event.attempt);
        let queued = db
            .record_external_mail(&NewMail {
                sender_session_id: crate::bots::EXTERNAL_SENDER,
                sender_provider: kind,
                sender_label: &label,
                target_session_id: lead,
                target_provider: &provider,
                target_is_agent: true,
                body: &body,
                key: &key,
            })
            .map_err(failed)?;
        match queued {
            Enqueued::New(mail) | Enqueued::Existing(mail) => {
                if db
                    .move_bot_event(&event.id, "new", "queued", Some(&mail.id))
                    .map_err(failed)?
                {
                    polled.queued += 1;
                }
            }
            Enqueued::Refused(_) => polled.waiting += 1,
        }
    }
    Ok(())
}

/// Post one queued post (or refusal) once: claimed, sent, settled from what the source says. A post
/// another attempt holds, or one in any other state, is left alone. Returns the state it ended in.
pub(super) fn send(db: &HistoryDb, source: &dyn Source, post_id: &str) -> Option<String> {
    let post = db.bot_post(post_id).ok().flatten()?;
    if !db
        .move_bot_post(post_id, &["queued"], "posting", "", None)
        .unwrap_or(false)
    {
        return None;
    }
    let outcome = if post.kind == "refusal" {
        source.refuse(&post.thread_id, &post.sender_id, &post.text)
    } else {
        source.post(
            &post.thread_id,
            &post.text,
            post.file.as_deref().map(Path::new),
        )
    };
    let (state, reason) = match outcome {
        Posted::Posted => ("posted", String::new()),
        Posted::Failed(reason) => ("failed", reason),
        Posted::Unknown(reason) => ("unconfirmed", reason),
    };
    if let Err(error) = db.move_bot_post(post_id, &["posting"], state, &reason, None) {
        // The row stays `posting`, which the next start reads as unconfirmed: never posted again alone.
        tracing::error!(%error, "could not record what became of a bot's post");
    }
    Some(state.to_string())
}

/// A post as the bot's setting has it: held in the outbox, or queued to go now.
fn keep_post(
    db: &HistoryDb,
    bot: &BotRow,
    event: &BotEventRow,
    kind: &str,
    text: &str,
    file: Option<&str>,
) -> Result<BotPostRow, String> {
    let state = if bot.bot.posting.as_deref() == Some("outbox") {
        "held"
    } else {
        "queued"
    };
    db.add_bot_post(&NewBotPost {
        bot_id: &bot.id,
        event,
        kind,
        text,
        file,
        state,
        reason: "",
    })
    .map_err(failed)
}

/// What a turn's end came to.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum TurnEnd {
    /// No message from outside waits for an answer.
    Nothing,
    /// The transcript does not show the turn's end yet: look again.
    NotYet,
    /// The message was answered: this post holds the reply, or says there was none.
    Answered(Box<BotPostRow>),
}

/// The final reply of the turn that `mail_id`'s banner started, from the lead's transcript: `None`
/// while that turn is not there or still runs, else the last text the agent wrote in it (empty when
/// it wrote none).
pub(super) fn reply_of_turn(snapshot: &NativeUiSnapshot, mail_id: &str) -> Option<String> {
    let projected = transcript::project(snapshot);
    let text_of = |id: &str| {
        snapshot
            .messages
            .iter()
            .find(|message| message.id == id)
            .map(|message| (message.role.as_str(), message.text.as_str()))
    };
    let turn = projected.blocks.iter().find_map(|block| match block {
        NativeUiBlock::Message {
            id,
            turn,
            sender: Some(sender),
            ..
        } if id == turn
            && sender.kind == "external"
            && sender.message_id.as_deref() == Some(mail_id) =>
        {
            Some(turn.clone())
        }
        _ => None,
    })?;
    let last_turn = projected.blocks.last().map(|block| match block {
        NativeUiBlock::Message { turn, .. } | NativeUiBlock::Run { turn, .. } => turn.clone(),
    });
    if snapshot.running && last_turn.as_deref() == Some(turn.as_str()) {
        return None;
    }
    let reply = projected
        .blocks
        .iter()
        .filter_map(|block| match block {
            NativeUiBlock::Message { id, turn: of, .. } if *of == turn => match text_of(id) {
                Some(("assistant", text)) if !text.trim().is_empty() => Some(text.trim()),
                _ => None,
            },
            _ => None,
        })
        .next_back()
        .unwrap_or_default();
    Some(reply.to_string())
}

/// The lead of `bot` ended a turn: answer the message it was answering from `snapshot`. `last_try`
/// says the transcript will not be read again, so a turn it still does not show is answered with
/// "no reply" rather than waited for.
pub(super) fn turn_ended(
    db: &HistoryDb,
    bot: &BotRow,
    snapshot: Option<&NativeUiSnapshot>,
    last_try: bool,
) -> Result<TurnEnd, String> {
    let Some(event) = db.open_bot_event(&bot.id).map_err(failed)? else {
        return Ok(TurnEnd::Nothing);
    };
    let mail_id = event.mail_id.clone().unwrap_or_default();
    let reply = snapshot.and_then(|snapshot| reply_of_turn(snapshot, &mail_id));
    let reply = match reply {
        Some(reply) if !reply.is_empty() => reply,
        // The transcript trails the hook that ended the turn.
        _ if !last_try => return Ok(TurnEnd::NotYet),
        _ => String::new(),
    };
    if !db
        .move_bot_event(&event.id, "queued", "answered", None)
        .map_err(failed)?
    {
        return Ok(TurnEnd::Nothing);
    }
    let post = if reply.is_empty() {
        db.add_bot_post(&NewBotPost {
            bot_id: &bot.id,
            event: &event,
            kind: "reply",
            text: "",
            file: None,
            state: "empty",
            reason: "The turn ended without a reply, so nothing was posted.",
        })
        .map_err(failed)?
    } else {
        keep_post(db, bot, &event, "reply", &reply, None)?
    };
    Ok(TurnEnd::Answered(Box::new(post)))
}

/// A person's answer to one of a bot's posts: `post` (from the outbox, with `text` when they edited
/// it), `discard_post` (from the outbox), `retry_post` (a failed or unconfirmed one, once). Returns
/// the post to send now, if any.
pub(super) fn act(
    db: &HistoryDb,
    bot_id: &str,
    post_id: &str,
    action: &str,
    text: Option<&str>,
) -> Result<Option<String>, String> {
    let post = db
        .bot_post(post_id)
        .map_err(failed)?
        .filter(|post| post.bot_id == bot_id)
        .ok_or("that post is not this bot's")?;
    let text = match text.map(str::trim) {
        Some("") => return Err("an edited reply needs text; Discard posts nothing".into()),
        Some(text) => Some(clean_text(text)),
        None => None,
    };
    let (from, to): (&[&str], &str) = match action {
        "post" => (&["held"], "queued"),
        "discard_post" => (&["held"], "discarded"),
        "retry_post" if post.state == "unconfirmed" || post.state == "failed" => {
            (&["failed", "unconfirmed"], "queued")
        }
        "retry_post" => {
            return Err("only a post that failed or is unconfirmed can be retried".into())
        }
        _ => return Err("unknown action".into()),
    };
    let text = if action == "post" {
        text.as_deref()
    } else {
        None
    };
    if !db
        .move_bot_post(post_id, from, to, "", text)
        .map_err(failed)?
    {
        return Err("that post was already answered".into());
    }
    Ok((to == "queued").then(|| post_id.to_string()))
}

/// Why `perch reply` is refused to a session that is neither a bot's lead nor one of its jobs.
pub(super) const NOT_A_BOT: &str =
    "only a bot's session or its sub-sessions can reply, and this session is neither";

/// `perch reply`: keep a post of `text` (and `file`) for the thread the caller answers: the bot's
/// lead, the message its turn started from; a job, the message it was started for.
pub(super) fn reply(
    db: &HistoryDb,
    caller_session: &str,
    text: &str,
    file: Option<&str>,
) -> Result<(BotRow, BotPostRow), String> {
    let (bot, event) = match db.bot_for_lead(caller_session).map_err(failed)? {
        Some(bot) => {
            let event = db.open_bot_event(&bot.id).map_err(failed)?.ok_or(
                "there is no message to reply to: perch reply answers the message this turn \
                 started from",
            )?;
            (bot, event)
        }
        None => {
            let event = db
                .bot_job_event(caller_session)
                .map_err(failed)?
                .ok_or(NOT_A_BOT)?;
            let bot = db
                .bot(&event.bot_id)
                .map_err(failed)?
                .ok_or("that bot no longer exists")?;
            // A job is its bot's while it is a sub-session of the bot's lead, current or not.
            if db.parent_of(caller_session).map_err(failed)?.is_none() {
                return Err(NOT_A_BOT.into());
            }
            (bot, event)
        }
    };
    let text = agent_mail::check_body(text).map_err(|_| {
        "a reply is plain text of at most 64 KiB: perch reply [--file <path>] <text>".to_string()
    })?;
    let file = match file {
        Some(path) => {
            let path = Path::new(path);
            let meta = std::fs::metadata(path)
                .map_err(|_| format!("there is no file at {}", path.display()))?;
            if !path.is_absolute() || !meta.is_file() {
                return Err("--file takes the absolute path of a file".into());
            }
            if meta.len() > MAX_FILE_BYTES {
                return Err("a file to post is limited to 20 MiB".into());
            }
            Some(path.display().to_string())
        }
        None => None,
    };
    let post = keep_post(db, &bot, &event, "reply", text, file.as_deref())?;
    Ok((bot, post))
}

/// A job's `perch report`: a post to the thread of the message it was started for, when it was one.
pub(super) fn job_report(
    db: &HistoryDb,
    child_session: &str,
    text: &str,
) -> Result<Option<(BotRow, BotPostRow)>, String> {
    let Some(event) = db.bot_job_event(child_session).map_err(failed)? else {
        return Ok(None);
    };
    let Some(bot) = db.bot(&event.bot_id).map_err(failed)? else {
        return Ok(None);
    };
    let post = keep_post(db, &bot, &event, "report", &clean_text(text), None)?;
    Ok(Some((bot, post)))
}

/// A bot's lead started a job (`key`: the sub-session, or the card that may start one) while
/// answering a message: remember the message for the job's report and `perch reply`.
pub(super) fn remember_job(db: &HistoryDb, lead: &str, key: &str) {
    let Ok(Some(bot)) = db.bot_for_lead(lead) else {
        return;
    };
    if let Ok(Some(event)) = db.open_bot_event(&bot.id) {
        if let Err(error) = db.remember_bot_job(key, &bot.id, &event.id) {
            tracing::warn!(%error, "could not remember which message a bot's job answers");
        }
    }
}

/// A post as a chat is shown it.
pub(super) fn post_info(row: &BotPostRow) -> BotPost {
    BotPost {
        id: row.id.clone(),
        source: row.source.clone(),
        thread_id: row.thread_id.clone(),
        sender_name: row.sender_name.clone(),
        sender_id: row.sender_id.clone(),
        kind: row.kind.clone(),
        text: row.text.clone(),
        file: row.file.clone(),
        state: row.state.clone(),
        reason: row.reason.clone(),
        mail_id: row.mail_id.clone(),
        at: row.created_at,
    }
}

// ---- The running core ---------------------------------------------------------------------------

/// The connector for `kind` of `bot_id`, made once and kept. Only the fake source has one in this
/// phase; a real source is listed but not read until its connector exists.
pub(super) fn source_for(app: &AppState, bot_id: &str, kind: &str) -> Option<Arc<dyn Source>> {
    let key = format!("{bot_id}/{kind}");
    let mut sources = app.bot_sources.lock().unwrap();
    if let Some(source) = sources.get(&key) {
        return Some(source.clone());
    }
    let made: Arc<dyn Source> = match kind {
        FAKE => {
            let dir = crate::bots::source::fake_dir()?.join(bot_id);
            std::fs::create_dir_all(&dir).ok()?;
            Arc::new(FakeSource::in_dir(dir))
        }
        crate::bots::sources::telegram::KIND => Arc::new(
            crate::bots::sources::telegram::TelegramSource::for_bot(app.secrets.clone(), bot_id),
        ),
        _ => return None,
    };
    sources.insert(key, made.clone());
    Some(made)
}

/// What each of `bot_id`'s sources says is wrong with it, by kind, for Settings > Bots.
// TODO(bots-merge): the Telegram connector's way to show a webhook or a refused token.
pub(super) fn source_problems(
    app: &AppState,
    bot_id: &str,
    kinds: impl Iterator<Item = String>,
) -> std::collections::BTreeMap<String, String> {
    let sources = app.bot_sources.lock().unwrap();
    kinds
        .filter_map(|kind| {
            let problem = sources.get(&format!("{bot_id}/{kind}"))?.problem()?;
            Some((kind, problem))
        })
        .collect()
}

/// Tell the bot's chat that its posts changed.
fn announce(app: &AppState, bot: &BotRow) {
    if let Some(lead) = &bot.lead_session_id {
        let _ = app
            .hub
            .hub_events_tx
            .send(Arc::new(ServerMessage::InboundChanged {
                session_id: lead.clone(),
            }));
    }
}

/// Send a queued post through its bot's source, off the async runtime. Blocking.
pub(super) fn send_now(app: &AppState, bot: &BotRow, post_id: &str) {
    let Ok(Some(post)) = app.db.bot_post(post_id) else {
        return;
    };
    match source_for(app, &bot.id, &post.source) {
        Some(source) => {
            send(&app.db, source.as_ref(), post_id);
        }
        None => {
            let reason = format!("Perch cannot post to {} yet", post.source);
            let _ = app
                .db
                .move_bot_post(post_id, &["queued"], "failed", &reason, None);
        }
    }
    announce(app, bot);
}

/// The posts of the bot `session_id` leads, for its chat; empty for any other session.
pub(super) fn posts_for_lead(app: &AppState, session_id: &str) -> Vec<BotPost> {
    let Ok(Some(bot)) = app.db.bot_for_lead(session_id) else {
        return Vec::new();
    };
    app.db
        .bot_posts(&bot.id, POSTS_SHOWN)
        .unwrap_or_default()
        .iter()
        .map(post_info)
        .collect()
}

/// A person's Post, Edit, Discard or Retry from the bot's chat. Blocking.
pub(super) fn act_for_lead(
    app: &AppState,
    session_id: &str,
    post_id: &str,
    action: &str,
    text: Option<&str>,
) -> Result<u32, String> {
    let bot = app
        .db
        .bot_for_lead(session_id)
        .map_err(failed)?
        .ok_or("that session is not a bot's")?;
    if let Some(post) = act(&app.db, &bot.id, post_id, action, text)? {
        send_now(app, &bot, &post);
    }
    announce(app, &bot);
    Ok(1)
}

/// `perch reply` from `caller`, posted now or held. Blocking.
pub(super) fn reply_now(
    app: &AppState,
    caller: &str,
    text: &str,
    file: Option<&str>,
) -> Result<BotPost, String> {
    let (bot, post) = reply(&app.db, caller, text, file)?;
    if post.state == "queued" {
        send_now(app, &bot, &post.id);
    } else {
        announce(app, &bot);
    }
    Ok(app
        .db
        .bot_post(&post.id)
        .ok()
        .flatten()
        .map(|row| post_info(&row))
        .unwrap_or_else(|| post_info(&post)))
}

/// A sub-session reported: post it to its job's thread when it was started for a message. Blocking.
pub(super) fn on_report(app: &AppState, child_session: &str, text: &str) {
    match job_report(&app.db, child_session, text) {
        Ok(Some((bot, post))) if post.state == "queued" => send_now(app, &bot, &post.id),
        Ok(Some((bot, _))) => announce(app, &bot),
        Ok(None) => {}
        Err(error) => tracing::warn!(%error, "could not keep a bot job's report"),
    }
}

/// A turn of `key` ended: when it leads a bot, answer the message the turn was for. The transcript
/// trails the hook that ended the turn, so it is read a few times before Perch says no reply.
pub(super) async fn on_turn_finished(app: AppState, key: AgentKey) {
    let lookup = app.clone();
    let session = key.session_id.clone();
    let bot = tokio::task::spawn_blocking(move || lookup.db.bot_for_lead(&session))
        .await
        .ok()
        .and_then(Result::ok)
        .flatten();
    let Some(bot) = bot else {
        return;
    };
    for (attempt, wait_ms) in [1500u64, 3000, 6000].into_iter().enumerate() {
        tokio::time::sleep(Duration::from_millis(wait_ms)).await;
        let snapshot = app.native_bridge(&key).and_then(|bridge| bridge.latest());
        let (worker, bot) = (app.clone(), bot.clone());
        let ended = tokio::task::spawn_blocking(move || {
            let outcome = turn_ended(&worker.db, &bot, snapshot.as_ref(), attempt == 2);
            if let Ok(TurnEnd::Answered(post)) = &outcome {
                if post.state == "queued" {
                    send_now(&worker, &bot, &post.id);
                } else {
                    announce(&worker, &bot);
                }
            }
            outcome
        })
        .await;
        match ended {
            Ok(Ok(TurnEnd::NotYet)) => continue,
            Ok(Err(error)) => tracing::warn!(%error, "could not answer a bot's message"),
            _ => {}
        }
        return;
    }
}

/// Read every bot's sources: what is new is kept and decided, and the delivery loop is woken when
/// something was queued. A source that fails is tried again on the next round, from the same cursor.
pub(super) async fn run_bot_sources(app: AppState) {
    loop {
        tokio::time::sleep(POLL_INTERVAL).await;
        let worker = app.clone();
        let _ = tokio::task::spawn_blocking(move || {
            let Ok(bots) = worker.db.bots() else {
                return;
            };
            let mut problems_changed = false;
            for bot in bots {
                for kind in bot.bot.sources.iter().map(|source| source.kind.clone()) {
                    let Some(source) = source_for(&worker, &bot.id, &kind) else {
                        continue;
                    };
                    let problem = source.problem();
                    let polled = poll(&worker.db, &bot, &kind, source.as_ref());
                    problems_changed |= source.problem() != problem;
                    match polled {
                        Ok(polled) => {
                            if polled.queued > 0 {
                                worker.mail_notify.notify_one();
                            }
                            if polled.queued > 0 || !polled.refused.is_empty() {
                                announce(&worker, &bot);
                                if let Some(lead) = &bot.lead_session_id {
                                    notify_session_updated(&worker, lead);
                                }
                            }
                        }
                        Err(error) => {
                            tracing::warn!(bot = %bot.id, source = %kind, %error, "could not read a bot's source")
                        }
                    }
                }
            }
            if problems_changed {
                let _ = worker
                    .hub
                    .hub_events_tx
                    .send(Arc::new(ServerMessage::BotsChanged {}));
            }
        })
        .await;
    }
}

#[cfg(test)]
mod tests;
