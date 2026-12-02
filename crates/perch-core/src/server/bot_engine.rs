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
//! carries, never as "the latest open message"; every round (`settle`) a turn that ended is read
//! from the lead's transcript and lifecycle, so a restart, a lost turn-end signal or a late
//! confirmation still answers it once. Its final reply is posted to that message's thread, or held in
//! the outbox (a Pending decision: Post, Edit, Discard) when the bot's posting is `outbox`. A message
//! handed over that the lead's whole transcript never shows is `unresolved`: a receipt with the
//! person's Deliver again or Dismiss, never a resend. A job's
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
use crate::bots::sources::schedules;
use crate::db::{BotEventRow, BotPostRow, BotRow, EventQueued, NewBotPost, NewMail};
use crate::native_ui::transcript::{self, NativeUiBlock};
use crate::protocol::{BotPost, NativeUiSnapshot};
use std::path::Path;
use std::time::Duration;

/// How often each source is read, and each lead's open messages looked at: each on its own cadence.
const POLL_INTERVAL: Duration = Duration::from_secs(2);
/// How long one poll may take before Perch says its source has stalled. Its next poll still waits for it.
const POLL_STALLED: Duration = Duration::from_secs(60);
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

impl Polled {
    /// Whether what a bot's chat and Settings show changed: a new event (a schedule's last trigger
    /// among them), a queued one or a refusal.
    pub(super) fn shows(&self) -> bool {
        self.fresh > 0 || self.queued > 0 || !self.refused.is_empty()
    }
}

/// Whether what a connector did may be kept: the generation it was made in (`AppState::bot_generations`)
/// is still its source's. A configuration writer moves it on (`retire`), holding the bot's lock
/// (`server/bots.rs` `bot_lock`), as it changes or clears a token, takes the source off or deletes the bot.
/// `hold` takes that lock for a fetch's commit or a post's claim, so either the writer finished first and
/// nothing is kept, or it waits for the commit and then retires what was kept with the rest.
pub(super) struct Fence<'a> {
    lock: Option<Arc<Mutex<()>>>,
    current: Box<dyn Fn() -> bool + 'a>,
}

impl<'a> Fence<'a> {
    /// A connector nothing retires: the engine's tests with no core.
    #[cfg(test)]
    pub(super) fn open() -> Self {
        Self {
            lock: None,
            current: Box::new(|| true),
        }
    }

    /// Current while each of `bot_id`'s sources named (by kind, with the generation its connector was made in)
    /// is still at that generation: a schedule's reply is fenced on its schedule and on its target.
    fn live(app: &'a AppState, bot_id: &str, kinds: Vec<(String, u64)>) -> Self {
        let keys: Vec<(String, u64)> = kinds
            .into_iter()
            .map(|(kind, generation)| (format!("{bot_id}/{kind}"), generation))
            .collect();
        Self {
            lock: Some(super::bots::bot_lock(app, bot_id)),
            current: Box::new(move || {
                keys.iter().all(|(key, generation)| {
                    generation_of(&app.bot_generations, key) == *generation
                })
            }),
        }
    }

    /// `keep`, run with the bot's writers held off while the connector is current; `None` once retired.
    pub(super) fn hold<R>(&self, keep: impl FnOnce() -> R) -> Option<R> {
        let _held = self.lock.as_ref().map(|lock| lock.lock().unwrap());
        (self.current)().then(keep)
    }

    /// Whether the connector is still current (between a post's parts, where nothing is committed).
    pub(super) fn current(&self) -> bool {
        (self.current)()
    }
}

/// `poll_in` with a connector nothing retires.
#[cfg(test)]
pub(super) fn poll(
    db: &HistoryDb,
    bot: &BotRow,
    kind: &str,
    source: &dyn Source,
) -> Result<Polled, String> {
    poll_in(db, bot, kind, source, &Fence::open())
}

/// Read `kind` of `bot` after its cursor, keep what is new, and decide every event still undecided. A fetch
/// whose connector was retired while it ran (`fence`) keeps nothing and decides nothing.
pub(super) fn poll_in(
    db: &HistoryDb,
    bot: &BotRow,
    kind: &str,
    source: &dyn Source,
    fence: &Fence,
) -> Result<Polled, String> {
    let cursor = db.bot_cursor(&bot.id, kind).map_err(failed)?;
    let fetched = source.fetch(cursor.as_deref())?;
    let kept = fence.hold(|| {
        let fresh = db
            .record_bot_events(&bot.id, kind, &fetched.events, fetched.cursor.as_deref())
            .map_err(failed)?;
        // Only a commit lets the source forget what it fetched: a failed one gets it offered again.
        source.kept(fetched.cursor.as_deref());
        Ok::<_, String>(fresh)
    });
    let Some(fresh) = kept else {
        return Ok(Polled::default());
    };
    let fresh = fresh?;
    let mut polled = Polled {
        fresh,
        ..Polled::default()
    };
    // Decided by the bot as it is now: a Save while the fetch was blocked (a sender or the source
    // taken off) is what decides, never the bot as it was when the fetch began.
    let Some(bot) = db.bot(&bot.id).map_err(failed)? else {
        return Ok(polled);
    };
    if bot.bot.sources.iter().any(|source| source.kind == kind) {
        decide(db, &bot, kind, source, fence, &mut polled)?;
    }
    Ok(polled)
}

/// Refuse a stranger's event, queue an allowed one for the lead. An event that cannot be queued yet
/// (no lead running, a full queue) stays undecided and is tried on the next poll.
fn decide(
    db: &HistoryDb,
    bot: &BotRow,
    kind: &str,
    source: &dyn Source,
    fence: &Fence,
    polled: &mut Polled,
) -> Result<(), String> {
    db.requeue_stale_bot_events(&bot.id).map_err(failed)?;
    let undecided = db.bot_events_in_state(&bot.id, "new").map_err(failed)?;
    for event in undecided.iter().filter(|event| event.source == kind) {
        if !crate::bots::allowed(&bot.bot, kind, &event.event.sender_id) {
            // Decided with its note claimed for this attempt, in one step under the fence: a second poll
            // racing this one finds it decided and sends nothing, a crash between the two leaves it
            // undecided, never noteless, and a connector retired first decides nothing (the next one
            // does), so a refusal is never left queued with no one to send it.
            let refusal = NewBotPost {
                bot_id: &bot.id,
                event,
                kind: "refusal",
                text: crate::bots::REFUSAL_NOTE,
                file: None,
                state: "posting",
                reason: "",
            };
            let Some(admitted) = fence.hold(|| db.settle_bot_event(&["new"], "refused", &refusal))
            else {
                continue;
            };
            if let Some(post) = admitted.map_err(failed)? {
                let id = post.id.clone();
                attempt(db, source, post);
                polled.refused.push(id);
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
        let mail = NewMail {
            sender_session_id: crate::bots::EXTERNAL_SENDER,
            sender_provider: kind,
            sender_label: &label,
            target_session_id: lead,
            target_provider: &provider,
            target_is_agent: true,
            body: &body,
            key: &key,
        };
        match db.queue_bot_event_mail(&event.id, &mail).map_err(failed)? {
            EventQueued::Queued => polled.queued += 1,
            EventQueued::Waiting => polled.waiting += 1,
            EventQueued::Taken => {}
        }
    }
    Ok(())
}

/// `send_in` with a connector nothing retires.
#[cfg(test)]
pub(super) fn send(db: &HistoryDb, source: &dyn Source, post_id: &str) -> Option<String> {
    send_in(db, source, &Fence::open(), post_id)
}

/// Post one queued post (or refusal) once: claimed, sent, settled from what the source says. A post
/// another attempt holds, or one in any other state, is left alone, and so is one whose connector was
/// retired before the claim (`fence`): it stays queued for the connector made after. Returns the state it
/// ended in.
pub(super) fn send_in(
    db: &HistoryDb,
    source: &dyn Source,
    fence: &Fence,
    post_id: &str,
) -> Option<String> {
    let post = db.bot_post(post_id).ok().flatten()?;
    let claimed = fence.hold(|| {
        if post.state == "queued" {
            if let Err(reason) = sendable(db, &post) {
                let failed = db
                    .move_bot_post(post_id, &["queued"], "failed", &reason, None)
                    .unwrap_or(false);
                return Err(failed.then(|| "failed".to_string()));
            }
        }
        Ok(db
            .move_bot_post(post_id, &["queued"], "posting", "", None)
            .unwrap_or(false))
    })?;
    match claimed {
        Err(state) => return state,
        Ok(false) => return None,
        Ok(true) => {}
    }
    attempt(db, source, post)
}

/// One attempt at a post its caller claimed (`posting`): bound, sent, and settled from what the source says.
/// Returns the state it ended in.
fn attempt(db: &HistoryDb, source: &dyn Source, mut post: BotPostRow) -> Option<String> {
    let post_id = post.id.clone();
    let post_id = post_id.as_str();
    // Its first attempt binds a reply's route to what it goes through now (a schedule's Telegram chat to the
    // bot set now), kept before anything is sent, so a Retry never finishes it through another.
    if post.kind != "refusal" {
        let bound = source.bind(&post.thread_id).and_then(|bound| {
            if bound == post.thread_id {
                return Ok(bound);
            }
            // Parts that went before Perch kept a route (a post kept before routes were) went through a bot
            // nobody recorded: the rest is never bound to the one set now, which could take it to another chat.
            if post.parts_sent > 0 {
                return Err(UNBOUND_PARTS.to_string());
            }
            match db.bind_bot_post_thread(post_id, &bound) {
                Ok(true) => Ok(bound),
                _ => {
                    Err("Perch could not keep where this goes, so it did not send it.".to_string())
                }
            }
        });
        match bound {
            Ok(bound) => post.thread_id = bound,
            Err(reason) => {
                if let Err(error) = db.finish_bot_post(post_id, "failed", &reason, post.parts_sent)
                {
                    tracing::error!(%error, "could not record what became of a bot's post");
                }
                return Some("failed".to_string());
            }
        }
    }
    // A reply cut in parts that stopped partway goes on from its first part not sent; each part is kept
    // as it is confirmed, so a core that stops partway resumes after it.
    let (outcome, parts) = if post.kind == "refusal" {
        (
            source.refuse(&post.thread_id, &post.sender_id, &post.text),
            0,
        )
    } else {
        source.post_reporting(
            &post.thread_id,
            &post.text,
            post.file.as_deref().map(Path::new),
            post.parts_sent,
            &|sent| match db.checkpoint_bot_post(post_id, sent) {
                Ok(true) => true,
                // Not kept: the source stops before its next part, and the post ends unconfirmed.
                Ok(false) => false,
                Err(error) => {
                    tracing::error!(%error, "could not keep how much of a bot's post was sent");
                    false
                }
            },
        )
    };
    let (state, reason) = match outcome {
        Posted::Posted => ("posted", String::new()),
        Posted::Failed(reason) => ("failed", reason),
        Posted::Unknown(reason) => ("unconfirmed", reason),
    };
    let parts = parts.max(post.parts_sent);
    if let Err(error) = db.finish_bot_post(post_id, state, &reason, parts) {
        // The row stays `posting`, which the next start reads as unconfirmed: never posted again alone.
        tracing::error!(%error, "could not record what became of a bot's post");
    }
    Some(state.to_string())
}

/// Why the rest of a post whose first parts went with no route kept is not sent.
const UNBOUND_PARTS: &str = "Perch sent part of this before it kept which bot it goes through, so it does not send the rest: the bot set now could take it to another chat.";

/// The source a schedule's reply posts to (`<kind>:<thread>`), none for any other post.
fn schedule_target(post: &BotPostRow) -> Option<&str> {
    if post.source != schedules::KIND {
        return None;
    }
    post.thread_id
        .split_once(':')
        .map(|(target, _)| target)
        .filter(|target| *target != schedules::KIND)
}

/// Whether `post` may still go: its source, and for a schedule's reply the source it posts to, is still
/// one of its bot's, with every token that source needs set. A post queued, held or retried before the
/// person took the source off or cleared its token is then failed with the reason, and nothing is sent.
pub(super) fn sendable(db: &HistoryDb, post: &BotPostRow) -> Result<(), String> {
    let bot = db
        .bot(&post.bot_id)
        .map_err(failed)?
        .ok_or("Its bot no longer exists, so Perch did not send it.")?;
    let mut kinds = vec![post.source.as_str()];
    kinds.extend(schedule_target(post));
    for kind in kinds {
        if !bot.bot.sources.iter().any(|source| source.kind == kind) {
            return Err(format!(
                "The bot no longer has its {kind} source, so Perch did not send this."
            ));
        }
        let unset = crate::bots::slots_of(kind)
            .unwrap_or_default()
            .iter()
            .any(|slot| {
                !bot.secrets_set
                    .iter()
                    .any(|(source, set)| source == kind && set == slot)
            });
        if unset {
            return Err(format!(
                "The bot's {kind} token is not set, so Perch did not send this. Set it in Settings > Bots, then Retry."
            ));
        }
    }
    Ok(())
}

/// A post as the bot's setting has it: held in the outbox, or queued to go now.
fn new_post<'a>(
    bot: &'a BotRow,
    event: &'a BotEventRow,
    kind: &'a str,
    text: &'a str,
    file: Option<&'a str>,
) -> NewBotPost<'a> {
    let state = if bot.bot.posting.as_deref() == Some("outbox") {
        "held"
    } else {
        "queued"
    };
    NewBotPost {
        bot_id: &bot.id,
        event,
        kind,
        text,
        file,
        state,
        reason: "",
    }
}

/// `new_post`, kept.
fn keep_post(
    db: &HistoryDb,
    bot: &BotRow,
    event: &BotEventRow,
    kind: &str,
    text: &str,
    file: Option<&str>,
) -> Result<BotPostRow, String> {
    db.add_bot_post(&new_post(bot, event, kind, text, file))
        .map_err(failed)
}

/// Where a lead's transcript has the turn a message from outside started, found by the message id
/// its banner carries.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Turn {
    /// The banner is not in this snapshot: not written yet, or before the snapshot's window.
    Absent,
    Running,
    /// It ended: the last text the agent wrote in it (empty when none). `last`: no turn came after it,
    /// so a transcript that trails the turn's end may not hold its final text yet.
    Ended {
        reply: String,
        last: bool,
    },
}

/// The turn `mail_id`'s banner started in `snapshot`.
pub(super) fn turn_of(snapshot: &NativeUiSnapshot, mail_id: &str) -> Turn {
    let projected = transcript::project(snapshot);
    let text_of = |id: &str| {
        snapshot
            .messages
            .iter()
            .find(|message| message.id == id)
            .map(|message| (message.role.as_str(), message.text.as_str()))
    };
    let Some(turn) = projected.blocks.iter().find_map(|block| match block {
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
    }) else {
        return Turn::Absent;
    };
    let last = projected.blocks.last().map(block_turn) == Some(turn.as_str());
    if snapshot.running && last {
        return Turn::Running;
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
    Turn::Ended {
        reply: reply.to_string(),
        last,
    }
}

fn block_turn(block: &NativeUiBlock) -> &str {
    match block {
        NativeUiBlock::Message { turn, .. } | NativeUiBlock::Run { turn, .. } => turn,
    }
}

/// What the lead's latest turn in `snapshot` answers.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Current {
    /// The message from outside whose banner opened it.
    Message(String),
    /// Something else opened it (the person, another session), or there is no turn.
    Ordinary,
    /// Its start is before the snapshot's window.
    Unknown,
}

pub(super) fn current_turn(snapshot: &NativeUiSnapshot) -> Current {
    let projected = transcript::project(snapshot);
    let Some(turn) = projected.blocks.last().map(block_turn) else {
        return Current::Ordinary;
    };
    let opener = projected.blocks.iter().find_map(|block| match block {
        NativeUiBlock::Message { id, sender, .. } if id == turn => Some(sender),
        _ => None,
    });
    match opener {
        Some(Some(sender)) if sender.kind == "external" => sender
            .message_id
            .clone()
            .map_or(Current::Ordinary, Current::Message),
        Some(_) => Current::Ordinary,
        None if snapshot.truncated => Current::Unknown,
        None => Current::Ordinary,
    }
}

/// How long the lead must have been idle before a turn that is the transcript's last is read as
/// ended: the transcript trails the hook that ended it.
pub(super) const SETTLE_MS: u64 = 3_000;
/// How long a handed-over message may be missing from an idle lead's whole transcript before it is
/// unresolved.
pub(super) const UNSEEN_MS: u64 = 30_000;

/// What one look at a lead's open messages did.
#[derive(Debug, Default)]
pub(super) struct Settled {
    /// Answered now: each post holds the reply, or says there was none.
    pub answered: Vec<BotPostRow>,
    /// Marked unresolved: Perch cannot show the lead read them.
    pub unresolved: usize,
    /// A banner may be before the snapshot's window: read further back and look again.
    pub older: bool,
}

/// The receipt of a message Perch cannot show reached the bot's agent. Never sent again by Perch:
/// the person chooses (`deliver_again`, `dismiss_post`).
const UNRESOLVED: &str =
    "Perch handed this message over but cannot tell whether the bot read it; it was not sent again";

/// Settle the messages from outside that `bot`'s lead `lead` was handed and has not answered, each
/// from its own turn in `snapshot` (the lead's transcript) and the lead's lifecycle (`idle_for_ms`:
/// how long it has been idle, `None` while it works or its state is unknown), never from whichever
/// turn is latest. A turn that ended is answered with its final reply; a running one is left; a
/// message whose turn cannot be found in the `whole` transcript of a lead idle for long enough, or
/// whose lead is gone, is unresolved: a receipt for the person, never a resend. Runs at boot, every
/// round and after a turn ends, so a lost turn-end signal, a late confirmation or a reattach is
/// caught up.
pub(super) fn settle(
    db: &HistoryDb,
    bot: &BotRow,
    snapshot: Option<&NativeUiSnapshot>,
    idle_for_ms: Option<u64>,
    whole: bool,
) -> Result<Settled, String> {
    let mut settled = Settled::default();
    let now = crate::agent_fleet::now_millis();
    for open in db.open_bot_events(&bot.id).map_err(failed)? {
        let event = &open.event;
        let mail_id = event.mail_id.clone().unwrap_or_default();
        let unresolved = || NewBotPost {
            bot_id: &bot.id,
            event,
            kind: "delivery",
            text: "",
            file: None,
            state: "unresolved",
            reason: UNRESOLVED,
        };
        let Some(mail) = open
            .mail
            .as_ref()
            .filter(|mail| bot.lead_session_id.as_deref() == Some(mail.target_session_id.as_str()))
        else {
            // Its mail or its lead is gone: there is no transcript left to read it from.
            if db
                .settle_bot_event(&["queued"], "unresolved", &unresolved())
                .map_err(failed)?
                .is_some()
            {
                settled.unresolved += 1;
            }
            continue;
        };
        if mail.state == "delivering" {
            continue;
        }
        let Some(snapshot) = snapshot else {
            continue;
        };
        let settled_lead = idle_for_ms.is_some_and(|idle| idle >= SETTLE_MS);
        let reply = match turn_of(snapshot, &mail_id) {
            Turn::Running => continue,
            Turn::Ended { last: true, .. } if !settled_lead => continue,
            Turn::Ended { reply, .. } => reply,
            Turn::Absent if !settled_lead => continue,
            Turn::Absent if !whole => {
                settled.older = true;
                continue;
            }
            Turn::Absent => {
                let quiet = idle_for_ms.is_some_and(|idle| idle >= UNSEEN_MS)
                    && now.saturating_sub(mail.updated_at.max(0) as u64) >= UNSEEN_MS;
                if quiet
                    && db
                        .settle_bot_event(&["queued"], "unresolved", &unresolved())
                        .map_err(failed)?
                        .is_some()
                {
                    settled.unresolved += 1;
                }
                continue;
            }
        };
        let post = if reply.is_empty() {
            NewBotPost {
                bot_id: &bot.id,
                event,
                kind: "reply",
                text: "",
                file: None,
                state: "empty",
                reason: "The turn ended without a reply, so nothing was posted.",
            }
        } else {
            new_post(bot, event, "reply", &reply, None)
        };
        if let Some(post) = db
            .settle_bot_event(&["queued"], "answered", &post)
            .map_err(failed)?
        {
            settled.answered.push(post);
        }
    }
    Ok(settled)
}

/// A person's answer to one of a bot's posts: `post` (from the outbox, with `text` when they edited
/// it), `discard_post` (from the outbox), `retry_post` (a failed or unconfirmed one, once), and for a
/// message that is unresolved, `deliver_again` (queued once more, for the next turn) or
/// `dismiss_post`. Returns the post to send now, if any.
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
    if post.state == "unresolved" || matches!(action, "deliver_again" | "dismiss_post") {
        return match action {
            // The person, never Perch, hands a message that may not have arrived over once more.
            "deliver_again" if db.redeliver_bot_event(post_id).map_err(failed)? => Ok(None),
            "dismiss_post"
                if db
                    .move_bot_post(
                        post_id,
                        &["unresolved", "failed", "unconfirmed"],
                        "dismissed",
                        "",
                        None,
                    )
                    .map_err(failed)? =>
            {
                Ok(None)
            }
            "deliver_again" | "dismiss_post" => Err("that message was already answered".into()),
            _ => Err("a message Perch cannot show arrived is delivered again or dismissed".into()),
        };
    }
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
    current: &Current,
    text: &str,
    file: Option<&str>,
    files: &Path,
) -> Result<(BotRow, BotPostRow), String> {
    let (bot, event) = match db.bot_for_lead(caller_session).map_err(failed)? {
        Some(bot) => {
            let event = answering(db, &bot, current)?.ok_or(
                "there is no message to reply to: perch reply answers the message this turn \
                 started from",
            )?;
            (bot, event)
        }
        None => job_of(db, caller_session)?.ok_or(NOT_A_BOT)?,
    };
    let text = agent_mail::check_body(text).map_err(|_| {
        "a reply is plain text of at most 64 KiB: perch reply [--file <path>] <text>".to_string()
    })?;
    // The file is copied now, bounded: what is posted, held or retried later is what was checked.
    let file = match file {
        Some(path) => {
            let path = Path::new(path);
            if !path.is_absolute() {
                return Err("--file takes the absolute path of a file".into());
            }
            let staged = crate::uploads::stage_copy(files, &bot.id, path, MAX_FILE_BYTES).map_err(
                |error| match error.kind() {
                    std::io::ErrorKind::NotFound => {
                        format!("there is no file at {}", path.display())
                    }
                    std::io::ErrorKind::FileTooLarge => {
                        "a file to post is limited to 20 MiB".into()
                    }
                    _ => "--file takes the absolute path of a file".into(),
                },
            )?;
            Some(staged.display().to_string())
        }
        None => None,
    };
    let post = keep_post(db, &bot, &event, "reply", text, file.as_deref())?;
    Ok((bot, post))
}

/// The bot and message of the job `child_session`, the one check `perch reply` and a report share:
/// a job is its bot's only while it is still a sub-session of the lead that started it, and only
/// for the message it was started for.
fn job_of(db: &HistoryDb, child_session: &str) -> Result<Option<(BotRow, BotEventRow)>, String> {
    let Some((bot_id, event)) = db.bot_job(child_session).map_err(failed)? else {
        return Ok(None);
    };
    Ok(db.bot(&bot_id).map_err(failed)?.map(|bot| (bot, event)))
}

/// A job's `perch report`: a post to the thread of the message it was started for, when it was one.
pub(super) fn job_report(
    db: &HistoryDb,
    child_session: &str,
    text: &str,
) -> Result<Option<(BotRow, BotPostRow)>, String> {
    let Some((bot, event)) = job_of(db, child_session)? else {
        return Ok(None);
    };
    let post = keep_post(db, &bot, &event, "report", &clean_text(text), None)?;
    Ok(Some((bot, post)))
}

/// The message `bot`'s lead is answering in the turn `current` names: one handed to it whose turn
/// has not been settled. Never the latest open message: a turn the person or another session
/// started answers none.
fn answering(
    db: &HistoryDb,
    bot: &BotRow,
    current: &Current,
) -> Result<Option<BotEventRow>, String> {
    let Current::Message(mail_id) = current else {
        return Ok(None);
    };
    Ok(db
        .bot_event_by_mail(mail_id)
        .map_err(failed)?
        .filter(|event| event.bot_id == bot.id && event.state == "queued"))
}

/// The message a bot's lead answers in the turn it asks for a job in, and the lead and bot: what the job is
/// for. Resolved once when the job is asked for (`origin_now`, from the turn read back to its start), and
/// that one answer gives both the job's task its link (`job_task`) and the job or card its binding
/// (`remember_job`: where its report and `perch reply` go), so the two never disagree.
#[derive(Debug, Clone)]
pub(super) struct Origin {
    /// The lead's run when the job was asked for: an origin read across a reset is none.
    pub(super) run: String,
    bot_id: String,
    lead: String,
    event: BotEventRow,
}

/// The origin of a job `lead` asks for in the turn `current` names: none for a lead that is not a bot's,
/// or a turn that answers no message of its.
pub(super) fn origin(db: &HistoryDb, lead: &str, current: &Current) -> Option<Origin> {
    let bot = db.bot_for_lead(lead).ok().flatten()?;
    let event = answering(db, &bot, current).ok().flatten()?;
    Some(Origin {
        run: db.run_of(lead).ok().flatten()?,
        bot_id: bot.id,
        lead: lead.to_string(),
        event,
    })
}

/// The origin of a job `lead` asks for now, from the turn it runs, read back as far as that turn's start.
pub(super) async fn origin_now(app: &AppState, lead: &str) -> Option<Origin> {
    if !super::sub_sessions::leads_a_bot(app, lead) {
        return None;
    }
    let run = app.db.run_of(lead).ok().flatten()?;
    let current = current_of(app, lead).await;
    // A reset while the transcript was read: what it found may be the next run's turn, never this request's.
    origin(&app.db, lead, &current).filter(|origin| origin.run == run)
}

/// A bot's lead started a job (`key`: the sub-session, or the card that may start one) for `origin`:
/// remember its message for the job's report and `perch reply`.
pub(super) fn remember_job(db: &HistoryDb, origin: Option<&Origin>, key: &str) {
    let Some(origin) = origin else {
        return;
    };
    if let Err(error) = db.remember_bot_job(key, &origin.bot_id, &origin.event.id, &origin.lead) {
        tracing::warn!(%error, "could not remember which message a bot's job answers");
    }
}

/// The longest link a job's task is given.
const MAX_LINK_CHARS: usize = 500;

/// `task` for a job started for `origin`: when its message's source gave a link (an https URL of one
/// line), the link is added, so the job has it whatever the lead wrote. Unchanged otherwise, and when the
/// task already holds the link.
pub(super) fn job_task(origin: Option<&Origin>, task: &str) -> String {
    let link = origin
        .and_then(|origin| origin.event.event.link.clone())
        .filter(|link| {
            link.starts_with("https://")
                && link.chars().count() <= MAX_LINK_CHARS
                && !link.chars().any(|c| c.is_whitespace() || c.is_control())
        });
    match link {
        Some(link) if !task.contains(&link) => format!("{task}\n\n{link}"),
        _ => task.to_string(),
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

/// The connector for `kind` of `bot_id`, made once and kept until `retire` lets it go. None for a
/// source the bot does not have (now): a round that read the bot before a Save took it off makes none.
pub(super) fn source_for(app: &AppState, bot_id: &str, kind: &str) -> Option<Arc<dyn Source>> {
    kept_source(app, bot_id, kind).map(|(source, _)| source)
}

/// `source_for`, with the generation the connector belongs to (`Fence`).
pub(super) fn kept_source(
    app: &AppState,
    bot_id: &str,
    kind: &str,
) -> Option<(Arc<dyn Source>, u64)> {
    connector(
        &app.bot_sources,
        &app.bot_generations,
        bot_id,
        kind,
        |kind| {
            let on_bot = app
                .db
                .bot(bot_id)
                .ok()
                .flatten()
                .is_some_and(|bot| bot.bot.sources.iter().any(|source| source.kind == kind));
            if !on_bot {
                return None;
            }
            make_connector(app, bot_id, kind)
        },
    )
}

fn make_connector(app: &AppState, bot_id: &str, kind: &str) -> Option<Arc<dyn Source>> {
    match kind {
        FAKE => {
            let dir = crate::bots::source::fake_dir()?.join(bot_id);
            std::fs::create_dir_all(&dir).ok()?;
            Some(Arc::new(FakeSource::in_dir(dir)))
        }
        crate::bots::sources::telegram::KIND => Some(Arc::new(
            crate::bots::sources::telegram::TelegramSource::for_bot(app.secrets.clone(), bot_id),
        )),
        crate::bots::sources::slack::KIND => Some(Arc::new(
            crate::bots::sources::slack::SlackSource::from_secrets(&app.secrets, bot_id)?,
        )),
        crate::bots::sources::github::KIND => Some(Arc::new(
            crate::bots::sources::github::GithubSource::for_bot(
                app.secrets.clone(),
                app.db.clone(),
                bot_id,
            ),
        )),
        crate::bots::sources::linear::KIND => Some(Arc::new(
            crate::bots::sources::linear::LinearSource::for_bot(
                app.secrets.clone(),
                app.db.clone(),
                bot_id,
            ),
        )),
        schedules::KIND => Some(Arc::new(schedules::ScheduleSource::new(
            schedule_host::Live {
                app: app.clone(),
                bot_id: bot_id.into(),
            },
        ))),
        _ => None,
    }
}

/// Let go of `bot_id`'s kept connectors: the one of `kind`, or all of them. Each is closed (`Source::close`:
/// its socket or worker ends, a later call does nothing), so a token changed or cleared, a source taken off
/// or a deleted bot is never used again with the old credentials; the next use makes a new connector from
/// the store. Called with the bot's lock held (`server/bots.rs` `bot_lock`), after the store and the bot
/// changed, so no connector made meanwhile is left with the old ones. The source's generation moves on
/// too, made or not, so nothing a retired connector is still doing is kept (`Fence`).
pub(super) fn retire(app: &AppState, bot_id: &str, kind: Option<&str>) {
    retire_in(&app.bot_sources, &app.bot_generations, bot_id, kind);
}

fn generation_of(generations: &Mutex<HashMap<String, u64>>, key: &str) -> u64 {
    generations.lock().unwrap().get(key).copied().unwrap_or(0)
}

fn retire_in(
    sources: &Mutex<HashMap<String, Arc<dyn Source>>>,
    generations: &Mutex<HashMap<String, u64>>,
    bot_id: &str,
    kind: Option<&str>,
) {
    let prefix = format!("{bot_id}/");
    let retired: Vec<Arc<dyn Source>> = {
        let mut sources = sources.lock().unwrap();
        {
            // ponytail: one small entry per bot source ever used stays here, as `bot_locks` keeps its own.
            let mut generations = generations.lock().unwrap();
            let mut kinds: Vec<String> = match kind {
                Some(kind) => vec![kind.to_string()],
                None => crate::bots::SOURCES
                    .iter()
                    .map(|(kind, _)| kind.to_string())
                    .chain([FAKE.to_string()])
                    .chain(
                        sources
                            .keys()
                            .chain(generations.keys())
                            .filter_map(|key| key.strip_prefix(&prefix))
                            .map(str::to_string),
                    )
                    .collect(),
            };
            kinds.sort_unstable();
            kinds.dedup();
            for kind in kinds {
                *generations.entry(format!("{prefix}{kind}")).or_default() += 1;
            }
        }
        let keys: Vec<String> = sources
            .keys()
            .filter(|key| {
                key.strip_prefix(&prefix)
                    .is_some_and(|rest| kind.is_none_or(|kind| rest == kind))
            })
            .cloned()
            .collect();
        keys.iter().filter_map(|key| sources.remove(key)).collect()
    };
    if retired.is_empty() {
        return;
    }
    for source in &retired {
        source.close();
    }
    // A connector's reqwest blocking client joins its own thread when dropped, which must not happen on
    // an async worker: the last of these is dropped on a thread of its own (an attempt still using one
    // drops it on its blocking worker).
    let _ = std::thread::Builder::new()
        .name("perch-bot-retire".into())
        .spawn(move || drop(retired));
}

/// The kept connector for `kind` of `bot_id`, or `make`'s, kept. The schedule adapter keeps nothing of
/// its own and holds the app, which holds this map: it is made on each use, never kept, so a deleted
/// bot leaves none behind and none keeps the core's state alive.
fn connector(
    sources: &Mutex<HashMap<String, Arc<dyn Source>>>,
    generations: &Mutex<HashMap<String, u64>>,
    bot_id: &str,
    kind: &str,
    make: impl FnOnce(&str) -> Option<Arc<dyn Source>>,
) -> Option<(Arc<dyn Source>, u64)> {
    let key = format!("{bot_id}/{kind}");
    // Read with the connectors held: `retire_in` moves the generation on with them held too.
    let mut sources = sources.lock().unwrap();
    let generation = generation_of(generations, &key);
    if let Some(source) = sources.get(&key) {
        return Some((source.clone(), generation));
    }
    let made = make(kind)?;
    if kind != schedules::KIND {
        sources.insert(key, made.clone());
    }
    Some((made, generation))
}

/// What each of `bot_id`'s sources says is wrong with it, by kind, for Settings > Bots.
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

/// Tell the bot's chat that its posts changed, and its row what waits there now.
fn announce(app: &AppState, bot: &BotRow) {
    attention::broadcast(app);
    if let Some(lead) = &bot.lead_session_id {
        super::inbound::announce(app, lead);
    }
}

/// Send a queued post through its bot's source, off the async runtime. Blocking.
pub(super) fn send_now(app: &AppState, bot: &BotRow, post_id: &str) {
    let Ok(Some(post)) = app.db.bot_post(post_id) else {
        return;
    };
    // Checked before a connector is made: a source taken off gets none.
    if let Err(reason) = sendable(&app.db, &post) {
        let _ = app
            .db
            .move_bot_post(post_id, &["queued"], "failed", &reason, None);
        announce(app, bot);
        return;
    }
    // A connector retired between being found and the claim (a token changed meanwhile) leaves the post
    // queued: it goes through the one made after, a few times at most.
    for _ in 0..3 {
        let Some((source, generation)) = kept_source(app, &bot.id, &post.source) else {
            let reason = format!("Perch cannot post to {} yet", post.source);
            let _ = app
                .db
                .move_bot_post(post_id, &["queued"], "failed", &reason, None);
            break;
        };
        let mut fenced = vec![(post.source.clone(), generation)];
        // A schedule's reply goes through its target's connector, found now and fenced with the claim: its bind
        // and every part go through that one, never one found later.
        let source = match schedule_target(&post) {
            Some(kind) => {
                let Some((target, target_generation)) = kept_source(app, &bot.id, kind) else {
                    let reason = format!("Perch cannot post to {kind} yet");
                    let _ = app
                        .db
                        .move_bot_post(post_id, &["queued"], "failed", &reason, None);
                    break;
                };
                fenced.push((kind.to_string(), target_generation));
                Arc::new(schedules::ScheduleSource::new(schedules::Through::new(
                    kind, target,
                ))) as Arc<dyn Source>
            }
            None => source,
        };
        let fence = Fence::live(app, &bot.id, fenced);
        send_in(&app.db, source.as_ref(), &fence, post_id);
        let queued = app
            .db
            .bot_post(post_id)
            .ok()
            .flatten()
            .is_some_and(|post| post.state == "queued");
        if !queued || fence.current() {
            break;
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
        .bot_posts_shown(&bot.id, POSTS_SHOWN)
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
    leased: bool,
) -> Result<u32, String> {
    let bot = app
        .db
        .bot_for_lead(session_id)
        .map_err(failed)?
        .ok_or("that session is not a bot's")?;
    let decide = || act(&app.db, &bot.id, post_id, action, text);
    let decided = if leased {
        Some(decide())
    } else {
        super::bots::while_stopped(app, session_id, decide)
    };
    if let Some(post) = decided.ok_or(super::inbound::NO_LEASE)?? {
        send_now(app, &bot, &post);
    }
    announce(app, &bot);
    Ok(1)
}

/// The key, bridge and lifecycle of `session`'s agent, as the bot engine reads them.
fn lead_key(app: &AppState, session: &str) -> Option<AgentKey> {
    let provider = app
        .db
        .get_session(session)
        .ok()
        .flatten()?
        .cli_provider_id?;
    super::sub_sessions::key_of(app, session, &provider).ok()
}

/// How long the agent of `key` has been idle: `None` while it works, or when its state or its
/// transcript's says otherwise or cannot be read.
fn idle_for(app: &AppState, key: &AgentKey, snapshot: Option<&NativeUiSnapshot>) -> Option<u64> {
    use crate::agent_fleet::AgentState;
    let lifecycle = app.agent_runtime.snapshot(key).ok()?;
    if !matches!(lifecycle.state, AgentState::Idle | AgentState::Done)
        || snapshot.is_none_or(|snapshot| snapshot.running)
    {
        return None;
    }
    Some(crate::agent_fleet::now_millis().saturating_sub(lifecycle.last_transition_ms))
}

/// The transcript `latest` has, read further back (`older`) while `more` says what is looked for
/// may be before its window. The flag: it is the whole transcript Perch can read.
pub(super) async fn read_back<O, F>(
    latest: impl Fn() -> Option<NativeUiSnapshot>,
    mut older: O,
    more: impl Fn(&NativeUiSnapshot) -> bool,
) -> (Option<NativeUiSnapshot>, bool)
where
    O: FnMut() -> F,
    F: std::future::Future<Output = crate::protocol::OlderPageOutcome>,
{
    use crate::protocol::OlderPageOutcome;
    // Every page is of the transcript the first one was: a conversation reset while Perch reads back (another
    // provider session) is another transcript, and nothing read across it is answered from.
    let mut first: Option<String> = None;
    let mut same = |snapshot: &NativeUiSnapshot| {
        *first.get_or_insert_with(|| snapshot.provider_session_id.clone())
            == snapshot.provider_session_id
    };
    loop {
        let Some(snapshot) = latest() else {
            return (None, false);
        };
        if !same(&snapshot) {
            return (None, false);
        }
        if !snapshot.truncated {
            return (Some(snapshot), true);
        }
        if !more(&snapshot) {
            return (Some(snapshot), false);
        }
        match older().await {
            OlderPageOutcome::Applied => continue,
            OlderPageOutcome::Exhausted => {
                let whole = latest().unwrap_or(snapshot);
                return if same(&whole) {
                    (Some(whole), true)
                } else {
                    (None, false)
                };
            }
            _ => return (Some(snapshot), false),
        }
    }
}

/// The transcript of `key`'s agent, read back while `more` asks.
async fn transcript_of(
    app: &AppState,
    key: &AgentKey,
    more: impl Fn(&NativeUiSnapshot) -> bool,
) -> (Option<NativeUiSnapshot>, bool) {
    #[cfg(test)]
    if let Some(pages) = tests::planted_transcript(key) {
        // The newest page first; each read back shows the next.
        use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
        let shown = AtomicUsize::new(0);
        let parked = tests::parked_transcript(key);
        return read_back(
            || pages.get(shown.load(SeqCst)).cloned(),
            || {
                let parked = parked.clone();
                let next = shown.load(SeqCst) + 1;
                let outcome = if next < pages.len() {
                    shown.store(next, SeqCst);
                    crate::protocol::OlderPageOutcome::Applied
                } else {
                    crate::protocol::OlderPageOutcome::Exhausted
                };
                async move {
                    if let Some(park) = parked {
                        park.0.notify_one();
                        park.1.notified().await;
                    }
                    outcome
                }
            },
            more,
        )
        .await;
    }
    let Some(bridge) = app.native_bridge(key) else {
        return (None, false);
    };
    read_back(|| bridge.latest(), || bridge.load_older(), more).await
}

/// What the turn `lead` runs now answers, from its transcript.
async fn current_of(app: &AppState, lead: &str) -> Current {
    let Some(key) = lead_key(app, lead) else {
        return Current::Ordinary;
    };
    match transcript_of(app, &key, |snapshot| {
        current_turn(snapshot) == Current::Unknown
    })
    .await
    {
        (Some(snapshot), _) => current_turn(&snapshot),
        (None, _) => Current::Ordinary,
    }
}

/// `perch reply` from `caller`, posted now or held.
pub(super) async fn reply_now(
    app: &AppState,
    caller: &str,
    text: String,
    file: Option<String>,
) -> Result<BotPost, String> {
    let current = if super::sub_sessions::leads_a_bot(app, caller) {
        current_of(app, caller).await
    } else {
        Current::Ordinary
    };
    let (app, caller) = (app.clone(), caller.to_string());
    tokio::task::spawn_blocking(move || {
        let files = crate::bots::files_root();
        let (bot, post) = reply(&app.db, &caller, &current, &text, file.as_deref(), &files)?;
        if post.state == "queued" {
            send_now(&app, &bot, &post.id);
        } else {
            announce(&app, &bot);
        }
        Ok(app
            .db
            .bot_post(&post.id)
            .ok()
            .flatten()
            .map(|row| post_info(&row))
            .unwrap_or_else(|| post_info(&post)))
    })
    .await
    .map_err(|_| "Perch could not post the reply".to_string())?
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

/// At boot: a post queued when the last core stopped was never claimed, so nothing of it left Perch:
/// it is sent now, once. (One claimed then is unconfirmed, `mark_posting_bot_posts_unconfirmed`, and
/// waits for a person's Retry.) Blocking.
pub(super) fn drain_queued_posts(app: &AppState) {
    let posts = match app.db.queued_bot_posts() {
        Ok(posts) => posts,
        Err(error) => {
            tracing::error!(%error, "could not read a bot's posts left queued");
            return;
        }
    };
    for post in posts {
        if let Ok(Some(bot)) = app.db.bot(&post.bot_id) {
            send_now(app, &bot, &post.id);
        }
    }
}

/// How long a post may stay queued before a round sends it: the attempt that queued it has had its go.
const STRANDED_MS: i64 = 30_000;
/// The most of one bot's stranded posts a round sends.
const STRANDED_PER_ROUND: usize = 5;

/// Send `bot`'s posts queued since before `before` (ms) that no attempt claimed (one whose connector was
/// retired at its claim, again and again), a few each round: nothing of a queued post left Perch, so the
/// connector made after sends it once. Blocking.
pub(super) fn send_stranded(app: &AppState, bot: &BotRow, before: i64) {
    match app
        .db
        .stranded_bot_posts(&bot.id, before, STRANDED_PER_ROUND)
    {
        Ok(posts) => {
            for post in posts {
                send_now(app, bot, &post.id);
            }
        }
        Err(error) => tracing::warn!(%error, "could not read a bot's posts left queued"),
    }
}

/// Settle what `bot`'s lead was handed and has not answered (`settle`), from its transcript, read
/// back when a banner may be before its window, and its lifecycle; then post or hold each answer.
async fn settle_lead(app: &AppState, bot: &BotRow) {
    let (db, id) = (app.clone(), bot.id.clone());
    let open = tokio::task::spawn_blocking(move || db.db.open_bot_events(&id))
        .await
        .ok()
        .and_then(Result::ok)
        .unwrap_or_default();
    if open.is_empty() {
        return;
    }
    let key = bot
        .lead_session_id
        .as_deref()
        .and_then(|lead| lead_key(app, lead));
    let (snapshot, whole, idle) = match &key {
        Some(key) => {
            let latest = app.native_bridge(key).and_then(|bridge| bridge.latest());
            let idle = idle_for(app, key, latest.as_ref());
            // Only an idle lead's transcript is read back: a banner missing while it works is not
            // written yet.
            let mail: Vec<String> = open
                .iter()
                .filter_map(|open| open.event.mail_id.clone())
                .collect();
            let (snapshot, whole) = transcript_of(app, key, |snapshot| {
                idle.is_some_and(|idle| idle >= SETTLE_MS)
                    && mail
                        .iter()
                        .any(|mail| turn_of(snapshot, mail) == Turn::Absent)
            })
            .await;
            (snapshot, whole, idle)
        }
        None => (None, false, None),
    };
    let (worker, bot) = (app.clone(), bot.clone());
    let _ = tokio::task::spawn_blocking(move || {
        match settle(&worker.db, &bot, snapshot.as_ref(), idle, whole) {
            Ok(settled) => {
                for post in &settled.answered {
                    if post.state == "queued" {
                        send_now(&worker, &bot, &post.id);
                    }
                }
                if !settled.answered.is_empty() || settled.unresolved > 0 {
                    announce(&worker, &bot);
                    // The bot's next message may go now.
                    worker.mail_notify.notify_one();
                }
            }
            Err(error) => tracing::warn!(%error, "could not answer a bot's message"),
        }
    })
    .await;
}

/// One poll of `kind` of `bot` through its connector as it is now: what is new is kept and decided, and
/// the delivery loop is woken when something was queued. A source that fails is tried again on its next
/// poll, from the same cursor. Blocking.
fn poll_now(app: &AppState, bot: &BotRow, kind: &str) {
    let Some((source, generation)) = kept_source(app, &bot.id, kind) else {
        return;
    };
    let fence = Fence::live(app, &bot.id, vec![(kind.to_string(), generation)]);
    match poll_in(&app.db, bot, kind, source.as_ref(), &fence) {
        Ok(polled) => {
            if polled.queued > 0 {
                app.mail_notify.notify_one();
            }
            // A new event changes Settings too (a schedule's last trigger).
            if polled.fresh > 0 {
                let _ = app
                    .hub
                    .hub_events_tx
                    .send(Arc::new(ServerMessage::BotsChanged {}));
            }
            if polled.shows() {
                announce(app, bot);
                if let Some(lead) = &bot.lead_session_id {
                    notify_session_updated(app, lead);
                }
            }
        }
        Err(error) => {
            tracing::warn!(bot = %bot.id, source = %kind, %error, "could not read a bot's source")
        }
    }
}

/// `work` on a task of its own, unless the one named `key` is still running (`AppState::bot_rounds`).
fn start_once(
    app: &AppState,
    key: String,
    work: impl std::future::Future<Output = ()> + Send + 'static,
) {
    if !app.bot_rounds.lock().unwrap().insert(key.clone()) {
        return;
    }
    /// Lets the key go however the work ends, a panic included.
    struct Done(Arc<Mutex<HashSet<String>>>, String);
    impl Drop for Done {
        fn drop(&mut self) {
            self.0.lock().unwrap().remove(&self.1);
        }
    }
    let done = Done(app.bot_rounds.clone(), key);
    tokio::spawn(async move {
        let _done = done;
        work.await;
    });
}

/// Start what every bot needs this round: a poll of each of its sources, and a look at its lead's open
/// messages (`settle_lead`, which posts their answers), each on its own task and each at most once at a
/// time. One still running (a source that stalls, a slow post) is left to finish and holds up nothing
/// else: not another source of the bot's, not another bot's, not a lead's settling. Each so keeps its own
/// cadence, started again on the first round after it ends; at most one blocking thread per source and
/// per bot is ever busy with it.
pub(super) async fn round(app: &AppState) {
    let worker = app.clone();
    let Ok(Ok(bots)) = tokio::task::spawn_blocking(move || worker.db.bots()).await else {
        return;
    };
    for bot in bots {
        for kind in bot.bot.sources.iter().map(|source| source.kind.clone()) {
            let (worker, bot) = (app.clone(), bot.clone());
            start_once(app, format!("poll/{}/{kind}", bot.id), async move {
                let (id, source) = (bot.id.clone(), kind.clone());
                let mut polling =
                    tokio::task::spawn_blocking(move || poll_now(&worker, &bot, &kind));
                if tokio::time::timeout(POLL_STALLED, &mut polling)
                    .await
                    .is_err()
                {
                    tracing::warn!(bot = %id, %source, "a bot's source has not answered for a minute; its next poll waits for it");
                    let _ = polling.await;
                }
            });
        }
        let (worker, stranded) = (app.clone(), bot.clone());
        start_once(app, format!("settle/{}", bot.id), async move {
            settle_lead(&worker, &bot).await;
        });
        let worker = app.clone();
        start_once(app, format!("stranded/{}", stranded.id), async move {
            let before = crate::agent_fleet::now_millis() as i64 - STRANDED_MS;
            let _ = tokio::task::spawn_blocking(move || send_stranded(&worker, &stranded, before))
                .await;
        });
    }
}

/// Every source's problem as clients were last told it (`shown`, by `<bot id>/<source>`), against what each
/// kept connector says now: when they differ, `bots.changed` goes out and `shown` becomes what it says.
/// A background worker's change between polls (Slack's socket refused, then greeted) is caught so, and a
/// retired connector's problem goes with it. Blocking: a connector's `problem` reads its own state.
pub(super) fn publish_problems(app: &AppState, shown: &mut HashMap<String, String>) -> bool {
    let kept: Vec<(String, Arc<dyn Source>)> = app
        .bot_sources
        .lock()
        .unwrap()
        .iter()
        .map(|(key, source)| (key.clone(), source.clone()))
        .collect();
    let now: HashMap<String, String> = kept
        .into_iter()
        .filter_map(|(key, source)| Some((key, source.problem()?)))
        .collect();
    if now == *shown {
        return false;
    }
    *shown = now;
    let _ = app
        .hub
        .hub_events_tx
        .send(Arc::new(ServerMessage::BotsChanged {}));
    true
}

/// `publish_problems` every poll interval, on a task of its own so a connector slow to answer holds up
/// nothing else.
async fn watch_problems(app: AppState) {
    let mut shown = HashMap::new();
    loop {
        tokio::time::sleep(POLL_INTERVAL).await;
        let worker = app.clone();
        let mut before = std::mem::take(&mut shown);
        shown = tokio::task::spawn_blocking(move || {
            publish_problems(&worker, &mut before);
            before
        })
        .await
        .unwrap_or_default();
    }
}

/// Every round, each bot's sources are polled and its lead's open messages settled from its transcript
/// (`settle_lead`), so a turn's end is read however its signal was lost; each on its own (`round`).
pub(super) async fn run_bot_sources(app: AppState) {
    tokio::spawn(watch_problems(app.clone()));
    loop {
        tokio::time::sleep(POLL_INTERVAL).await;
        round(&app).await;
    }
}

mod schedule_host;
#[cfg(test)]
mod tests;
