//! The Telegram source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 3): a bot reached
//! by direct messages and by mentions in groups, through the Bot API's `getUpdates` (no webhook,
//! no inbound port), the same transport OpenClaw and grammY default to.
//!
//! In: `fetch` asks for what arrived after the stored offset (Telegram keeps an update 24 hours and
//! drops it once a later call passes a higher offset), so the engine's cursor is the offset and an
//! update is confirmed only by the call after the engine kept it. The cursor carries the bot's own
//! id and when it was kept (`<bot id>:<offset>:<ms>`): a token for another bot starts from that
//! bot's own pending updates, and an offset older than Telegram's 24 hours is not sent (it could only
//! confirm a fresh update with a lower id unseen; the engine's dedup covers what comes again).
//! A private chat passes every text message; a group passes only one that mentions the bot's
//! @username (Telegram's `mention` entities, checked UTF-16 spans of the original text) or replies
//! to the bot (as OpenClaw's mention gating), with the mention taken out. Messages with no text or
//! caption (stickers, bare photos) are not passed on. One Perch bot at a time reads a Telegram bot;
//! another given the same token shows a problem and does not read. A refused or failed read waits
//! (`retry_after`, else a doubling backoff) without sleeping: the next rounds skip the source.
//!
//! Out: a thread is `<telegram bot id>/<chat>:<message>[:<topic>]`, so a post goes out only through
//! the Telegram bot the message came to (a token rotated for the same bot is fine; another bot's, or
//! a thread from before the id was kept, is refused before any request). A post replies to the
//! message it answers (`reply_parameters`, kept even when that message was deleted), split at
//! Telegram's 4096-character limit (no blank pieces), then the file by `sendDocument`. Sends to one
//! chat are paced, and a 429's `retry_after` is waited out inside the post (bounded), sending again
//! only the part Telegram refused. A refusal (sent from the shared scan) never waits: it is `Failed`
//! when it would have to. It goes to the sender privately, or into the group only when Telegram says
//! the bot cannot write to them first. A post is `Failed` only when Telegram certainly took nothing;
//! a timeout, a dropped connection, a server error, an answer not of the Bot API's shape or a reply
//! cut in parts is `Unknown`, never repeated alone.
//!
//! The token is read from the core's secret store before every request (each part of a post, after any
//! wait), so a token set or cleared in Settings applies at once; one not of Telegram's shape (a numeric bot
//! id, `:`, its secret) is refused with a fixed message, never shown. After `close` (a token changed or
//! cleared, a bot or source removed) no request is made; one already in flight finishes and its outcome
//! stands. Each part Telegram confirms is reported (`Source::post_reporting`) before the next is sent. It is part of every request's path, so no error text from
//! the HTTP client or Telegram leaves here before `redact` takes it out, and nothing is logged. The
//! client follows no redirect and sends no `Referer`, so the path never reaches another origin.
//! A webhook on the token, or another program polling it, is a `problem` Settings > Bots shows.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const KIND: &str = "telegram";
/// The Bot API's address; tests and probes give another (`TelegramSource::new`).
pub const API: &str = "https://api.telegram.org";
/// The Bot API a core's source calls: `API`, and in a test build a closed local port, so a test core
/// given a made-up token never sends it to Telegram.
fn core_api() -> &'static str {
    if cfg!(test) {
        "http://127.0.0.1:9"
    } else {
        API
    }
}
/// The thread of a chat a schedule posts to (`schedules.rs`): `chat:<chat>[:<topic>]`, as the owner named it in
/// Settings. It answers no message. Its post's first attempt binds it to the Telegram bot whose token is set
/// then (`Source::bind`: `<bot id>/chat:<chat>[:<topic>]`), so a Retry after the token became another bot's
/// is refused, never finished in that bot's own chat with the same person.
pub const CHAT_THREAD: &str = "chat:";
/// The longest text one message takes, in UTF-16 units as Telegram counts.
pub const MESSAGE_LIMIT: usize = 4096;
/// How long one call may take before its outcome is unknown.
const CALL_TIMEOUT: Duration = Duration::from_secs(30);
/// How long Telegram keeps an update; an offset kept longer ago is not sent.
const RETENTION_MS: u64 = 24 * 60 * 60 * 1000;
/// A Perch bot that stopped reading a Telegram bot (deleted, its source removed) lets another
/// take it after this long.
// ponytail: an in-memory lease per core; two cores on one token still race (Telegram's 409 shows it).
const OWNER_LEASE_MS: u64 = 5 * 60 * 1000;
/// The wait after a failed read: doubling from the first, never longer than the last.
const READ_BACKOFF_MS: (u64, u64) = (2_000, 60_000);
/// The longest one wait inside a post (pacing, `retry_after`) before the rest is given up.
const MAX_SEND_WAIT_MS: u64 = 60_000;
/// How many times one part is sent again after a 429.
const MAX_RATE_LIMITED: usize = 3;
/// Why a second Perch bot with the same Telegram bot does not read it.
const SHARED_TOKEN: &str = "Another of your Perch bots already reads this Telegram bot, and two readers would take each other's messages. Give each Perch bot its own Telegram bot token.";
/// Why a token not of Telegram's shape is not used. Nothing of the value is shown: it may be another
/// service's credential pasted into the wrong field.
const MALFORMED: &str = "The Telegram bot token set is not one Telegram gives (the bot's number, a colon, then its secret). Set it again in Settings > Bots.";
/// Why a closed source sends nothing.
const CLOSED: &str = "This Telegram connection was closed (its token changed or was cleared, or its bot or source was removed), so Perch did not send it.";

/// The gap kept between messages to one chat: Telegram takes about one a second in a chat and 20
/// a minute in a group (a group's id is negative).
fn chat_gap_ms(chat: i64) -> u64 {
    if chat < 0 {
        3_000
    } else {
        1_000
    }
}

/// Where the token comes from: the secret store in the running core, a fixed fake one in tests.
pub type TokenFn = dyn Fn() -> Result<Option<String>, String> + Send + Sync;
/// The time in milliseconds since 1970; a test's own clock.
pub type NowFn = dyn Fn() -> u64 + Send + Sync;
/// Waits inside a post; a test's advances its clock.
pub type SleepFn = dyn Fn(Duration) + Send + Sync;

fn wall_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|since| since.as_millis() as u64)
        .unwrap_or_default()
}

/// Which Perch bot reads each Telegram bot in this core, and when it last did.
fn owners() -> &'static Mutex<HashMap<String, (String, u64)>> {
    static OWNERS: OnceLock<Mutex<HashMap<String, (String, u64)>>> = OnceLock::new();
    OWNERS.get_or_init(Default::default)
}

/// Failed reads in a row, and the time before which the source is not read.
#[derive(Default)]
struct Reads {
    failures: u32,
    next_ms: u64,
}

pub struct TelegramSource {
    api: String,
    /// The Perch bot this source reads for (`owners`).
    owner: String,
    token: Box<TokenFn>,
    now: Box<NowFn>,
    sleep: Box<SleepFn>,
    reads: Mutex<Reads>,
    /// For each chat, the time before which nothing more is sent to it.
    chats: Mutex<HashMap<i64, u64>>,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    /// How long one call may take (a document gets four times as long).
    timeout: Duration,
    /// The bot's @username, for the token it was asked with (`getMe`, once a group message needs it).
    me: Mutex<Option<(String, String)>>,
    problem: Mutex<Option<String>>,
    /// Set by `close`: no request is made after it (one already in flight finishes, and its outcome stands).
    closed: AtomicBool,
}

/// How a Bot API call ended.
#[derive(Debug)]
enum CallError {
    /// Nothing reached Telegram (no connection, a request that could not be made).
    NotSent(String),
    /// Telegram answered and refused: nothing was done. A 429 says how long to wait.
    Refused {
        code: i64,
        description: String,
        retry_after: Option<u64>,
    },
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Refused {
                code,
                description,
                retry_after: Some(wait),
            } => format!("Telegram asks Perch to wait {wait} s ({code}: {description})"),
            Self::Refused {
                code, description, ..
            } => format!("Telegram refused it ({code}: {description})"),
        }
    }
}

/// `text` with every copy of `token` taken out.
fn redact(text: &str, token: &str) -> String {
    if token.is_empty() {
        text.to_string()
    } else {
        text.replace(token, "<token>")
    }
}

/// The numeric bot id a token starts with (`<bot id>:<secret>`); not secret, it is the bot's user id. `None` for a
/// value not of that shape, of which nothing may be shown ([`MALFORMED`]).
fn bot_id_of(token: &str) -> Option<&str> {
    let (bot, secret) = token.split_once(':')?;
    (!bot.is_empty()
        && bot.len() <= 20
        && bot.bytes().all(|b| b.is_ascii_digit())
        && !secret.is_empty())
    .then_some(bot)
}

/// Telegram said the bot cannot write to this person first (they never started a chat with it, or
/// blocked it): the only case a refusal goes into the group instead.
fn cannot_write_first(error: &CallError) -> bool {
    matches!(error, CallError::Refused { code: 403, description, .. }
        if description.contains("can't initiate conversation")
            || description.contains("bot was blocked by the user"))
}

/// A reply's place: the Telegram bot the message came to (`None` in a thread kept before it was
/// recorded), the chat, the message it answers, and the forum topic when there is one.
#[derive(Debug, PartialEq, Eq)]
struct Thread {
    bot: Option<String>,
    chat: i64,
    /// None for a schedule's chat (`CHAT_THREAD`): nothing to reply to.
    message: Option<i64>,
    topic: Option<i64>,
}

fn thread_id(bot: &str, chat: i64, message: i64, topic: Option<i64>) -> String {
    match topic {
        Some(topic) => format!("{bot}/{chat}:{message}:{topic}"),
        None => format!("{bot}/{chat}:{message}"),
    }
}

/// A schedule's chat (`CHAT_THREAD` taken off), through `bot` once bound.
fn chat_thread(chat: &str, bot: Option<String>) -> Option<Thread> {
    let mut parts = chat.split(':').map(str::parse::<i64>);
    let chat = parts.next()?.ok()?;
    let topic = match parts.next() {
        Some(topic) => Some(topic.ok()?),
        None => None,
    };
    parts.next().is_none().then_some(Thread {
        bot,
        chat,
        message: None,
        topic,
    })
}

fn parse_thread(thread: &str) -> Option<Thread> {
    if let Some(chat) = thread.strip_prefix(CHAT_THREAD) {
        return chat_thread(chat, None);
    }
    let (bot, place) = match thread.split_once('/') {
        Some((bot, place)) => {
            if bot.is_empty() || !bot.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            (Some(bot.to_string()), place)
        }
        None => (None, thread),
    };
    if let Some(chat) = place.strip_prefix(CHAT_THREAD) {
        return chat_thread(chat, bot);
    }
    let mut parts = place.split(':').map(str::parse::<i64>);
    let chat = parts.next()?.ok()?;
    let message = parts.next()?.ok()?;
    let topic = match parts.next() {
        Some(topic) => Some(topic.ok()?),
        None => None,
    };
    parts.next().is_none().then_some(Thread {
        bot,
        chat,
        message: Some(message),
        topic,
    })
}

/// `text` cut into pieces of at most `limit` UTF-16 units: at the last line break in the second
/// half of a piece, else the last space, else where the limit falls (never inside a character).
/// The line break or space a cut is made at is dropped, and so is a piece of only white space;
/// nothing else is. Blank text has no pieces.
pub fn split_message(text: &str, limit: usize) -> Vec<String> {
    let mut pieces = Vec::new();
    let mut rest = text;
    while rest.encode_utf16().count() > limit {
        let mut end = 0;
        let mut units = 0;
        for (at, c) in rest.char_indices() {
            units += c.len_utf16();
            if units > limit {
                break;
            }
            end = at + c.len_utf8();
        }
        let head = &rest[..end];
        let half = head.len() / 2;
        let cut = head
            .rfind('\n')
            .filter(|at| *at >= half)
            .or_else(|| head.rfind(' ').filter(|at| *at > 0));
        match cut {
            Some(at) => {
                pieces.push(rest[..at].to_string());
                rest = &rest[at + 1..];
            }
            None => {
                pieces.push(head.to_string());
                rest = &rest[end..];
            }
        }
    }
    pieces.push(rest.to_string());
    // A long run of spaces can be a piece of its own, which Telegram refuses as empty.
    pieces.retain(|piece| !piece.trim().is_empty());
    pieces
}

/// The person's name as Telegram gives it: first and last name, else the username, else the id.
fn name_of(from: &Value) -> String {
    let full = [from["first_name"].as_str(), from["last_name"].as_str()]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" ");
    if !full.trim().is_empty() {
        return full.trim().to_string();
    }
    from["username"]
        .as_str()
        .map(str::to_string)
        .unwrap_or_else(|| from["id"].to_string())
}

/// `text` without its mentions of `username`, when Telegram marked one: `entities` are the message's
/// (`entities`, or `caption_entities` for a caption), whose `mention` spans are UTF-16 units of the
/// original text. A span that does not fit the text, or splits a character, is not a mention; a
/// handle Telegram did not mark (inside a link, say) is not one either. `None`: no mention of the bot.
fn without_mention(text: &str, entities: &Value, username: &str) -> Option<String> {
    if username.is_empty() {
        return None;
    }
    let units: Vec<u16> = text.encode_utf16().collect();
    let mut spans: Vec<(usize, usize)> = entities
        .as_array()?
        .iter()
        .filter(|entity| entity["type"].as_str() == Some("mention"))
        .filter_map(|entity| {
            let start = usize::try_from(entity["offset"].as_u64()?).ok()?;
            let length = usize::try_from(entity["length"].as_u64()?).ok()?;
            let end = start
                .checked_add(length)
                .filter(|end| *end <= units.len())?;
            let handle = String::from_utf16(&units[start..end]).ok()?;
            let name = handle.strip_prefix('@')?;
            name.eq_ignore_ascii_case(username).then_some((start, end))
        })
        .collect();
    if spans.is_empty() {
        return None;
    }
    spans.sort_unstable();
    let mut left = Vec::with_capacity(units.len());
    let mut at = 0;
    for (start, end) in spans {
        if start >= at {
            left.extend_from_slice(&units[at..start]);
            at = end;
        }
    }
    left.extend_from_slice(&units[at..]);
    String::from_utf16(&left)
        .ok()
        .map(|left| left.trim().to_string())
}

impl TelegramSource {
    /// A source that calls `api` (`API`, or a mock server) with the token `token` gives.
    pub fn new(api: impl Into<String>, token: Box<TokenFn>) -> Self {
        Self {
            api: api.into().trim_end_matches('/').to_string(),
            owner: String::new(),
            token,
            now: Box::new(wall_ms),
            sleep: Box::new(std::thread::sleep),
            reads: Mutex::new(Reads::default()),
            chats: Mutex::new(HashMap::new()),
            http: OnceLock::new(),
            timeout: CALL_TIMEOUT,
            me: Mutex::new(None),
            problem: Mutex::new(None),
            closed: AtomicBool::new(false),
        }
    }

    /// The source of bot `bot_id`, its token read from `secrets` on each call.
    pub fn for_bot(secrets: Arc<crate::secrets::SecretStore>, bot_id: &str) -> Self {
        let account = crate::secrets::account(bot_id, KIND, "botToken");
        Self::new(
            core_api(),
            Box::new(move || {
                secrets.get(&account).map_err(|error| {
                    format!("Perch could not read the Telegram bot token: {error}")
                })
            }),
        )
        .owned_by(bot_id)
    }

    /// The same source reading for the Perch bot `owner`: one reader per Telegram bot.
    pub fn owned_by(mut self, owner: &str) -> Self {
        self.owner = owner.to_string();
        self
    }

    /// The same source on a test's clock: `now` in milliseconds, `sleep` advancing it.
    #[cfg(test)]
    fn with_clock(mut self, now: Box<NowFn>, sleep: Box<SleepFn>) -> Self {
        self.now = now;
        self.sleep = sleep;
        self
    }

    /// Take `telegram_bot` for this Perch bot (letting go of any other it held), unless another Perch
    /// bot read it within the lease.
    fn claim(&self, telegram_bot: &str) -> Result<(), String> {
        let now = (self.now)();
        let mut owners = owners().lock().unwrap();
        owners.retain(|bot, (owner, _)| *owner != self.owner || bot == telegram_bot);
        match owners.get(telegram_bot) {
            Some((owner, at))
                if *owner != self.owner && now.saturating_sub(*at) < OWNER_LEASE_MS =>
            {
                Err(SHARED_TOKEN.into())
            }
            _ => {
                owners.insert(telegram_bot.to_string(), (self.owner.clone(), now));
                Ok(())
            }
        }
    }

    /// The same source with another time limit per call (tests: a server that never answers).
    #[cfg(test)]
    fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    fn token(&self) -> Result<String, String> {
        match (self.token)()? {
            Some(token) if !token.trim().is_empty() => Ok(token.trim().to_string()),
            _ => Err("No Telegram bot token is set. Add it in Settings > Bots.".into()),
        }
    }

    /// The token to send the next request with, read now, and its bot's id: refused (nothing is sent) once
    /// the source is closed, with no token set, with one not of Telegram's shape, or with one of another
    /// Telegram bot than `bot` (a rotated token of the same bot is fine).
    fn token_for(&self, bot: Option<&str>) -> Result<(String, String), String> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CLOSED.into());
        }
        let token = self.token()?;
        let current = bot_id_of(&token).ok_or(MALFORMED)?.to_string();
        match bot {
            Some(bot) if bot != current => Err(format!(
                "This goes through the Telegram bot {bot}, but the token now set is for the bot {current}, so Perch does not send it: it would reach another chat. Set that bot's token again to send it, or Discard it."
            )),
            _ => Ok((token, current)),
        }
    }

    /// Built on first use, inside a call: the blocking client must not be made on the async runtime.
    fn http(&self) -> Result<&reqwest::blocking::Client, String> {
        self.http
            .get_or_init(|| {
                let provider = Arc::new(rustls::crypto::ring::default_provider());
                let mut roots = rustls::RootCertStore::empty();
                roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
                let tls = rustls::ClientConfig::builder_with_provider(provider)
                    .with_safe_default_protocol_versions()
                    .map_err(|error| error.to_string())?
                    .with_root_certificates(roots)
                    .with_no_client_auth();
                reqwest::blocking::Client::builder()
                    .tls_backend_preconfigured(tls)
                    // The token is in the path: never carried to another address.
                    .redirect(reqwest::redirect::Policy::none())
                    .referer(false)
                    .connect_timeout(Duration::from_secs(10))
                    .timeout(self.timeout)
                    .build()
                    .map_err(|error| {
                        format!(
                            "Perch could not set up its Telegram client: {}",
                            error.without_url()
                        )
                    })
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// One Bot API call: its `result` when Telegram answered `ok` with a successful status and a
    /// result `valid` takes, else how it failed, with the token taken out of every word. An answer
    /// of any other shape is `Unknown`: it may have been done.
    fn call(
        &self,
        token: &str,
        method: &str,
        body: Body,
        valid: fn(&Value) -> bool,
    ) -> Result<Value, CallError> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CallError::NotSent(CLOSED.into()));
        }
        let http = self.http().map_err(CallError::NotSent)?;
        let url = format!("{}/bot{}/{}", self.api, token, method);
        let request = match body {
            Body::Json(value) => http.post(url).json(&value),
            Body::Form(form) => http.post(url).timeout(self.timeout * 4).multipart(form),
        };
        let response = request.send().map_err(|error| {
            let not_sent = error.is_connect() || error.is_builder();
            let reason = redact(&error.without_url().to_string(), token);
            if not_sent {
                CallError::NotSent(format!("Perch could not reach Telegram: {reason}"))
            } else {
                CallError::Unknown(format!("Telegram did not answer in time: {reason}"))
            }
        })?;
        let status = response.status();
        let unreadable = || {
            CallError::Unknown(format!(
                "Telegram's answer to {method} was not one Perch can read (HTTP {})",
                status.as_u16()
            ))
        };
        let answer: Value = response.json().map_err(|_| unreadable())?;
        match answer.get("ok").and_then(Value::as_bool) {
            Some(true) if status.is_success() => answer
                .get("result")
                .filter(|result| valid(result))
                .cloned()
                .ok_or_else(unreadable),
            Some(false) if status.is_client_error() || status.is_server_error() => {
                let code = answer["error_code"]
                    .as_i64()
                    .unwrap_or(status.as_u16() as i64);
                let description = redact(
                    answer["description"].as_str().unwrap_or("no reason given"),
                    token,
                );
                if status.is_server_error() {
                    return Err(CallError::Unknown(format!(
                        "Telegram failed ({code}: {description})"
                    )));
                }
                Err(CallError::Refused {
                    code,
                    description,
                    retry_after: answer["parameters"]["retry_after"].as_u64(),
                })
            }
            _ => Err(unreadable()),
        }
    }

    /// A read (`getUpdates`, `getMe`): its result, or the words for Settings. A failure holds off
    /// the next reads for Telegram's `retry_after`, else a backoff doubling with each failure.
    fn read(
        &self,
        token: &str,
        method: &str,
        body: Value,
        valid: fn(&Value) -> bool,
    ) -> Result<Value, String> {
        let answer = self.call(token, method, Body::Json(body), valid);
        let mut reads = self.reads.lock().unwrap();
        match answer {
            Ok(value) => {
                *reads = Reads::default();
                Ok(value)
            }
            Err(error) => {
                reads.failures = reads.failures.saturating_add(1);
                let backoff =
                    (READ_BACKOFF_MS.0 << (reads.failures - 1).min(8)).min(READ_BACKOFF_MS.1);
                let wait = match &error {
                    CallError::Refused {
                        retry_after: Some(wait),
                        ..
                    } => wait.saturating_mul(1000),
                    _ => backoff,
                };
                reads.next_ms = (self.now)().saturating_add(wait);
                Err(self.fetch_error(&error))
            }
        }
    }

    /// The bot's @username, asked once per bot.
    fn username(&self, token: &str, bot: &str) -> Result<String, String> {
        let bot = bot.to_string();
        if let Some((kept, name)) = self.me.lock().unwrap().as_ref() {
            if *kept == bot {
                return Ok(name.clone());
            }
        }
        let me = self.read(token, "getMe", json!({}), |me| me["username"].is_string())?;
        let name = me["username"].as_str().unwrap_or_default().to_string();
        *self.me.lock().unwrap() = Some((bot, name.clone()));
        Ok(name)
    }

    /// What a failed read tells the person, in Settings and the log.
    fn fetch_error(&self, error: &CallError) -> String {
        match error {
            CallError::Refused {
                code: 429,
                retry_after: Some(wait),
                ..
            } => format!("Telegram asks Perch to wait {wait} s before reading this bot again; Perch will."),
            CallError::Refused { code: 401, .. } | CallError::Refused { code: 404, .. } => {
                "Telegram did not accept the bot token. Set it again in Settings > Bots.".into()
            }
            CallError::Refused {
                code: 409,
                description,
                ..
            } if description.contains("webhook") => {
                "This bot token has a webhook set, so Telegram sends its messages there and Perch cannot read them. Remove the webhook (the Bot API's deleteWebhook) to use this bot with Perch.".into()
            }
            CallError::Refused { code: 409, .. } => {
                "Another program is reading this bot's messages. Stop it, or give Perch its own bot token.".into()
            }
            other => other.reason(),
        }
    }

    /// The event an update is, when it is a text message for the bot.
    fn event_of(&self, update: &Value, token: &str, bot: &str) -> Result<Option<Event>, String> {
        let message = &update["message"];
        let from = &message["from"];
        let (Some(update_id), Some(chat), Some(message_id), Some(sender)) = (
            update["update_id"].as_i64(),
            message["chat"]["id"].as_i64(),
            message["message_id"].as_i64(),
            from["id"].as_i64(),
        ) else {
            return Ok(None);
        };
        if from["is_bot"].as_bool() == Some(true) {
            return Ok(None);
        }
        let (text, entities) = match (message["text"].as_str(), message["caption"].as_str()) {
            (Some(text), _) => (text, &message["entities"]),
            (None, Some(caption)) => (caption, &message["caption_entities"]),
            (None, None) => return Ok(None),
        };
        let text = match message["chat"]["type"].as_str() {
            Some("private") => text.to_string(),
            Some("group") | Some("supergroup") => {
                let username = self.username(token, bot)?;
                let to_bot = message["reply_to_message"]["from"]["id"]
                    .as_i64()
                    .map(|id| id.to_string())
                    .as_deref()
                    == Some(bot);
                match without_mention(text, entities, &username) {
                    Some(left) => left,
                    None if to_bot => text.to_string(),
                    None => return Ok(None),
                }
            }
            _ => return Ok(None),
        };
        let topic = (message["is_topic_message"].as_bool() == Some(true))
            .then(|| message["message_thread_id"].as_i64())
            .flatten();
        Ok(Some(Event {
            link: None,
            event_id: format!("{bot}:{update_id}"),
            thread_id: thread_id(bot, chat, message_id, topic),
            sender_id: sender.to_string(),
            sender_name: name_of(from),
            text,
        }))
    }

    /// The offset to send for `cursor` with the token of `bot`: none for another bot's cursor, or one
    /// kept before Telegram's retention (or before Perch kept the time).
    fn offset_of(&self, cursor: Option<&str>, bot: &str) -> Result<Option<i64>, String> {
        let Some(cursor) = cursor else {
            return Ok(None);
        };
        let mut parts = cursor.split(':');
        if parts.next() != Some(bot) {
            return Ok(None);
        }
        let bad = || format!("Perch cannot read the Telegram cursor {cursor:?}");
        let offset = parts
            .next()
            .and_then(|offset| offset.parse::<i64>().ok())
            .ok_or_else(bad)?;
        let kept = match parts.next() {
            Some(at) => Some(at.parse::<u64>().map_err(|_| bad())?),
            None => None,
        };
        if parts.next().is_some() {
            return Err(bad());
        }
        let now = (self.now)();
        Ok(kept
            .filter(|at| now.saturating_sub(*at) < RETENTION_MS)
            .map(|_| offset))
    }

    fn fetch_updates(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let (token, bot) = self.token_for(None)?;
        let offset = self.offset_of(cursor, &bot)?;
        self.claim(&bot)?;
        let mut request = json!({"timeout": 0, "limit": 100, "allowed_updates": ["message"]});
        if let Some(offset) = offset {
            request["offset"] = json!(offset);
        }
        let updates = self.read(&token, "getUpdates", request, Value::is_array)?;
        let updates = updates.as_array().cloned().unwrap_or_default();
        let mut events = Vec::new();
        let mut last = None;
        for update in &updates {
            if let Some(event) = self.event_of(update, &token, &bot)? {
                events.push(event);
            }
            last = last.max(update["update_id"].as_i64());
        }
        Ok(Fetched {
            events,
            cursor: last.map(|last| format!("{bot}:{}:{}", last + 1, (self.now)())),
        })
    }

    /// Wait for `chat`'s turn: `Err` with the wait left when it is longer than a post waits, or when
    /// `may_wait` is false (a refusal from the shared scan) and there is any wait at all.
    fn turn_for(&self, chat: i64, may_wait: bool) -> Result<(), u64> {
        let next = self
            .chats
            .lock()
            .unwrap()
            .get(&chat)
            .copied()
            .unwrap_or_default();
        let wait = next.saturating_sub((self.now)());
        if wait == 0 {
            return Ok(());
        }
        if !may_wait || wait > MAX_SEND_WAIT_MS {
            return Err(wait);
        }
        (self.sleep)(Duration::from_millis(wait));
        Ok(())
    }

    /// Nothing more goes to `chat` for `wait_ms`.
    fn hold_chat(&self, chat: i64, wait_ms: u64) {
        let until = (self.now)().saturating_add(wait_ms);
        let mut chats = self.chats.lock().unwrap();
        let next = chats.entry(chat).or_default();
        *next = (*next).max(until);
    }

    /// Send `text` (in pieces) and then `file` to `chat` through the Telegram bot `bot` (`None`: the one whose
    /// token is set), replying to `reply_to` when given, from part `from` on (the ones before it went in an
    /// earlier attempt): `Ok` with how many parts there are, all sent, or `Err` with how many of how many
    /// parts are sent in all before what stopped it. Each part Telegram confirms is told to `confirmed` (the
    /// parts sent in all) before the next begins.
    /// A part Telegram refused with a 429 is sent again after its wait (it was not taken); nothing
    /// that was taken, or may have been, is. The token is read again before every request, after any wait,
    /// so one cleared, changed to another bot's or closed meanwhile stops the rest before it is asked.
    // ponytail: pacing is per source instance; two posts to one chat at once may both go.
    #[allow(clippy::too_many_arguments)]
    fn send_to(
        &self,
        bot: Option<&str>,
        chat: i64,
        reply_to: Option<&Thread>,
        text: &str,
        file: Option<&Path>,
        may_wait: bool,
        from: usize,
        confirmed: &dyn Fn(usize) -> bool,
    ) -> Result<usize, (usize, usize, CallError)> {
        let (_, bot) = self
            .token_for(bot)
            .map_err(|reason| (from, from + 1, CallError::NotSent(reason)))?;
        let mut base = json!({"chat_id": chat});
        if let Some(thread) = reply_to {
            if let Some(message) = thread.message {
                base["reply_parameters"] =
                    json!({"message_id": message, "allow_sending_without_reply": true});
            }
            if let Some(topic) = thread.topic {
                base["message_thread_id"] = json!(topic);
            }
        }
        let pieces = split_message(text, MESSAGE_LIMIT);
        let parts = pieces.len() + usize::from(file.is_some());
        if parts == 0 {
            return Err((
                0,
                1,
                CallError::NotSent("There was nothing to post.".into()),
            ));
        }
        if from >= parts {
            return Ok(parts);
        }
        for sent in from..parts {
            let mut tries = 0;
            loop {
                if let Err(wait) = self.turn_for(chat, may_wait) {
                    let reason = format!(
                        "Telegram takes only so many messages a minute in a chat, and this one would have to wait {} s, so Perch did not send it now. Retry sends it.",
                        wait.div_ceil(1000)
                    );
                    return Err((sent, parts, CallError::NotSent(reason)));
                }
                let token = match self.token_for(Some(&bot)) {
                    Ok((token, _)) => token,
                    Err(reason) => return Err((sent, parts, CallError::NotSent(reason))),
                };
                let answer = match pieces.get(sent) {
                    Some(piece) => {
                        let mut body = base.clone();
                        body["text"] = json!(piece);
                        self.call(&token, "sendMessage", Body::Json(body), is_message)
                    }
                    None => match document_form(&base, file.unwrap_or(Path::new(""))) {
                        Ok(form) => self.call(&token, "sendDocument", Body::Form(form), is_message),
                        Err(reason) => Err(CallError::NotSent(reason)),
                    },
                };
                match answer {
                    Ok(_) => {
                        self.hold_chat(chat, chat_gap_ms(chat));
                        if !confirmed(sent + 1) && sent + 1 < parts {
                            let not_kept = CallError::NotSent(crate::bots::source::NOT_KEPT.into());
                            return Err((sent + 1, parts, not_kept));
                        }
                        break;
                    }
                    Err(CallError::Refused {
                        code: 429,
                        retry_after: Some(wait),
                        ..
                    }) if tries < MAX_RATE_LIMITED
                        && may_wait
                        && wait * 1000 <= MAX_SEND_WAIT_MS =>
                    {
                        tries += 1;
                        self.hold_chat(chat, wait.saturating_mul(1000));
                    }
                    Err(error) => {
                        if let CallError::Refused {
                            retry_after: Some(wait),
                            ..
                        } = &error
                        {
                            self.hold_chat(chat, wait.saturating_mul(1000));
                        }
                        return Err((sent, parts, error));
                    }
                }
            }
        }
        Ok(parts)
    }

    /// A post's outcome from `send_to`, which began at part `from`, and how many parts are sent in all.
    fn posted(
        &self,
        sent: Result<usize, (usize, usize, CallError)>,
        from: usize,
    ) -> (Posted, usize) {
        match sent {
            Ok(parts) => (Posted::Posted, parts),
            Err((sent, parts, error)) => (settled(from, sent, parts, error), sent),
        }
    }

    /// The Telegram bot `thread` came to, or a schedule's chat was bound to (`Source::bind`): `Err` for a thread
    /// with no bot kept (a message's thread kept before Perch recorded it, a schedule's chat not bound), so
    /// nothing goes through whichever bot's token is set now.
    fn bot_of(thread: &Thread) -> Result<&str, Posted> {
        match (&thread.bot, thread.message) {
            (Some(bot), _) => Ok(bot),
            (None, Some(_)) => Err(Posted::Failed(
                "Perch kept this before it recorded which Telegram bot the message came to, so it does not send it: another bot's token could take it to another chat.".into(),
            )),
            (None, None) => Err(Posted::Failed(
                "Perch has not kept which Telegram bot this chat goes through, so it does not send it: another bot's token could take it to another chat.".into(),
            )),
        }
    }
}

/// A sent message, as `sendMessage` and `sendDocument` answer.
fn is_message(result: &Value) -> bool {
    result["message_id"].is_i64()
}

/// A request body: JSON, or a form with a file.
enum Body {
    Json(Value),
    Form(reqwest::blocking::multipart::Form),
}

/// How a post ended after it began at part `from`, `sent` of its `parts` are out, and then `error` came:
/// certainly failed only when nothing more went out and Telegram took nothing; else it may be (partly)
/// posted.
fn settled(from: usize, sent: usize, parts: usize, error: CallError) -> Posted {
    match error {
        CallError::NotSent(_) | CallError::Refused { .. } if sent == from && from == 0 => {
            Posted::Failed(error.reason())
        }
        CallError::NotSent(_) | CallError::Refused { .. } if sent == from => {
            Posted::Failed(format!(
                "Telegram has {sent} of {parts} parts; the rest did not go: {}. Retry sends only the rest.",
                error.reason()
            ))
        }
        error if sent == 0 => Posted::Unknown(error.reason()),
        error => Posted::Unknown(format!(
            "Telegram took {sent} of {parts} parts, then: {}",
            error.reason()
        )),
    }
}

/// The `sendDocument` form: the chat, the reply, and the file under its own name.
fn document_form(base: &Value, path: &Path) -> Result<reqwest::blocking::multipart::Form, String> {
    let mut form = reqwest::blocking::multipart::Form::new();
    for (key, value) in base.as_object().into_iter().flatten() {
        let value = match value {
            Value::String(text) => text.clone(),
            other => other.to_string(),
        };
        form = form.text(key.clone(), value);
    }
    let bytes = std::fs::read(path)
        .map_err(|error| format!("Perch could not read the file: {}", error.kind()))?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".into());
    Ok(form.part(
        "document",
        reqwest::blocking::multipart::Part::bytes(bytes).file_name(name),
    ))
}

impl Source for TelegramSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CLOSED.into());
        }
        // Waiting out a 429 or a backoff: nothing read, the problem kept, the cursor kept.
        if (self.now)() < self.reads.lock().unwrap().next_ms {
            return Ok(Fetched::default());
        }
        let fetched = self.fetch_updates(cursor);
        *self.problem.lock().unwrap() = fetched.as_ref().err().cloned();
        fetched
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.post_from(thread_id, text, file, 0).0
    }

    fn post_from(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
    ) -> (Posted, usize) {
        self.post_reporting(thread_id, text, file, sent, &|_| true)
    }

    /// A long reply goes in parts; one that stopped partway is resumed at its first part not sent. Each part
    /// is told to `confirmed` once Telegram took it.
    fn post_reporting(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
        confirmed: &dyn Fn(usize) -> bool,
    ) -> (Posted, usize) {
        let Some(thread) = parse_thread(thread_id) else {
            let refused = format!("{thread_id:?} is not a Telegram chat and message");
            return (Posted::Failed(refused), sent);
        };
        let bot = match Self::bot_of(&thread) {
            Ok(bot) => bot,
            Err(refused) => return (refused, sent),
        };
        self.posted(
            self.send_to(
                Some(bot),
                thread.chat,
                Some(&thread),
                text,
                file,
                true,
                sent,
                confirmed,
            ),
            sent,
        )
    }

    /// A schedule's chat not bound yet is bound to the Telegram bot whose token is set now.
    fn bind(&self, thread_id: &str) -> Result<String, String> {
        match parse_thread(thread_id) {
            Some(Thread {
                bot: None,
                message: None,
                ..
            }) => {
                let (_, bot) = self.token_for(None)?;
                Ok(format!("{bot}/{thread_id}"))
            }
            _ => Ok(thread_id.to_string()),
        }
    }

    /// No request is made after this; one in flight finishes and its outcome stands.
    fn close(&self) {
        self.closed.store(true, Ordering::SeqCst);
    }

    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        let Some(thread) = parse_thread(thread_id) else {
            return Posted::Failed(format!("{thread_id:?} is not a Telegram chat and message"));
        };
        let bot = match Self::bot_of(&thread) {
            Ok(bot) => bot,
            Err(refused) => return refused,
        };
        let bot = Some(bot);
        let in_thread = || {
            let sent = self.send_to(
                bot,
                thread.chat,
                Some(&thread),
                note,
                None,
                false,
                0,
                &|_| true,
            );
            self.posted(sent, 0).0
        };
        // A private chat's id is the person's own id: the reply is already private.
        let person = match sender_id.parse::<i64>() {
            Ok(person) if person != thread.chat => person,
            _ => return in_thread(),
        };
        match self.send_to(bot, person, None, note, None, false, 0, &|_| true) {
            // Telegram lets a bot write first only to someone who started a chat with it.
            Err((0, _, error)) if cannot_write_first(&error) => in_thread(),
            sent => self.posted(sent, 0).0,
        }
    }

    fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }
}

impl Drop for TelegramSource {
    fn drop(&mut self) {
        if let Ok(mut owners) = owners().lock() {
            owners.retain(|_, (owner, _)| *owner != self.owner);
        }
    }
}

#[cfg(test)]
pub(crate) mod tests;
