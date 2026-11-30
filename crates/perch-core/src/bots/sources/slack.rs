//! The Slack source (docs/DECISIONS.md "2026-11-22 — Perch bots"; plans/261122-1731-perch-bots phase 4): one
//! Slack app per bot, as Orca makes one per bot. People reach the bot by mentioning it in a conversation it is
//! in, or by a direct message; its replies go to that message's thread (a direct message's to the conversation).
//!
//! In: Socket Mode, the WebSocket Slack opens for the app-level token (`connections:write`), so the core needs no
//! inbound port (OpenClaw's default Slack transport). A thread of this source keeps the socket:
//! `apps.connections.open`, a handshake of Perch's own (the address carries a connection ticket, and no library
//! logs it), wait for `hello`, acknowledge each envelope once its message is held, reconnect on `disconnect`, a
//! close, an error or a silent socket, with a bounded backoff. Socket Mode drops what arrives while no socket is
//! open, so every `hello` opens a gap, which a second thread fills from `conversations.history` and
//! `conversations.replies` one call at a time, per conversation, resuming where it stopped: a conversation that
//! fails is tried again later and a rate-limited method waits its `Retry-After`, while the others and the live
//! messages go on. A message's event id is `<channel>:<ts>` live and in the catch-up alike, so the engine keeps
//! each message once however often it is fetched.
//!
//! Held messages (live or caught up) stay held until the engine says it committed the fetch that offered them
//! (`Source::kept`): a failed commit gets them offered again. Socket Mode's queue is bounded; a message past it
//! is dropped and opens a gap, so the history brings it back.
//!
//! Out: `chat.postMessage` to the thread, `files.getUploadURLExternal` then `files.completeUploadExternal` for a
//! file, `chat.postEphemeral` for the refusal. A reply longer than [`MAX_TEXT`] goes as several messages. Only
//! `apps.connections.open` uses the app-level token; every other call the bot token, in a header. An answer that
//! may have posted (a dropped connection, a timeout, a 5xx, an unreadable body, an answer without `ok`, Slack's
//! `internal_error` or `fatal_error`, a `message_truncated` warning) is `Posted::Unknown`, and nothing here sends a
//! post again.
//!
//! The cursor is JSON: `since`, when the bot first listened (the floor for a conversation it joins later),
//! `seen`, the last ts per conversation up to which nothing is missing (it never moves past a gap not yet caught
//! up), and `threads`, the threads the bot took part in with their last ts, revisited by every catch-up for
//! [`THREAD_HORIZON`]. Errors are Perch's words plus one of Slack's error codes Perch knows, or a generic phrase:
//! never a token, the socket's ticketed URL or a response body.
//!
//! A thread's replies are read one page per call, each page held at once and the next page kept for that thread, so
//! a page Slack refuses is asked again rather than the thread from its start; the thread is caught up once its pages
//! are read. The tokens are held only until `close`: after it no request is made (one in flight finishes and its
//! outcome stands). Each message of a reply Slack confirms is reported (`Source::post_reporting`) before the next.
//!
//! The threads end a minute after the engine stops fetching (a deleted bot), when the source is closed or when it
//! is dropped; the next fetch starts them again (not after a close).
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tungstenite::stream::MaybeTlsStream;
use tungstenite::Message;

/// The source's kind, as bots and the protocol spell it.
pub const KIND: &str = "slack";
/// Slack's Web API.
pub const API: &str = "https://slack.com/api/";
/// How long one Web API call or the socket's handshake may take.
const TIMEOUT: Duration = Duration::from_secs(30);
/// The threads end when nothing fetched for this long.
const IDLE: Duration = Duration::from_secs(60);
/// How often the threads look up from a read or an idle catch-up.
const TICK: Duration = Duration::from_millis(250);
/// A socket silent this long is pinged; silent twice as long, it is given up and reopened.
const QUIET: Duration = Duration::from_secs(30);
/// The longest wait between two reconnects.
const MAX_BACKOFF: Duration = Duration::from_secs(30);
/// Messages held for the engine at most; past it a live message is dropped and the history brings it back.
const MAX_QUEUE: usize = 1000;
/// A page of a listing.
const PAGE: usize = 200;
/// Pages of one conversation's history one catch-up reads.
// ponytail: a catch-up reads at most 25 pages (5,000 messages) of a conversation's history, its gap and the
// lookback together, newest first; past that the oldest of a very long outage in a busy channel are not read.
const MAX_PAGES: usize = 25;
/// Pages of one thread's replies one catch-up reads.
const MAX_REPLY_PAGES: usize = 5;
/// How far before a conversation's last seen message a catch-up looks for threads with new replies.
const LOOKBACK: Duration = Duration::from_secs(24 * 60 * 60);
/// A thread the bot took part in is revisited by every catch-up until its last message is this old ...
const THREAD_HORIZON: Duration = Duration::from_secs(7 * 24 * 60 * 60);
/// ... and only the newest this many.
const MAX_THREADS: usize = 200;
/// The longest wait before a conversation whose catch-up failed is tried again.
const MAX_RETRY: Duration = Duration::from_secs(300);
/// The longest text one message carries: Slack truncates a message past 40,000 characters.
pub const MAX_TEXT: usize = 39_000;
/// Why a closed source does nothing.
const CLOSED: &str = "this Slack connection was closed";

const LIST: &str = "users.conversations";
const HISTORY: &str = "conversations.history";
const REPLIES: &str = "conversations.replies";

/// Slack's error codes Perch passes on by name; any other is [`UNKNOWN_ERROR`].
const KNOWN_ERRORS: &[&str] = &[
    "access_denied",
    "account_inactive",
    "cannot_reply_to_message",
    "channel_not_found",
    "ekm_access_denied",
    "enterprise_is_restricted",
    "fatal_error",
    "file_not_found",
    "internal_error",
    "invalid_arguments",
    "invalid_auth",
    "invalid_blocks",
    "invalid_cursor",
    "invalid_form_data",
    "is_archived",
    "message_limit_exceeded",
    "missing_scope",
    "msg_too_long",
    "no_permission",
    "no_text",
    "not_allowed_token_type",
    "not_authed",
    "not_in_channel",
    "ratelimited",
    "rate_limited",
    "request_timeout",
    "restricted_action",
    "service_unavailable",
    "team_access_not_granted",
    "thread_not_found",
    "token_expired",
    "token_revoked",
    "too_many_attachments",
    "two_factor_setup_required",
    "user_not_found",
    "user_not_in_channel",
];
const UNKNOWN_ERROR: &str = "an error Perch does not know";
/// Errors after which Slack may have done all or part of the call.
const UNCERTAIN_ERRORS: &[&str] = &[
    "internal_error",
    "fatal_error",
    "request_timeout",
    "service_unavailable",
];

/// Now, as time since the epoch: the system clock, or a test's.
pub type Clock = Arc<dyn Fn() -> Duration + Send + Sync>;

pub struct SlackSource {
    inner: Arc<Inner>,
}

/// Which of the source's tokens a Web API call carries.
#[derive(Clone, Copy)]
enum Token {
    App,
    Bot,
}

struct Inner {
    api: String,
    /// The app-level and the bot token, held only until `close` lets them go: a call reads its own then.
    tokens: Mutex<Option<(String, String)>>,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    timeout: Duration,
    /// Why the socket could not open, why the last fetch failed, why the catch-up is stuck: for Settings > Bots.
    socket_problem: Mutex<Option<String>>,
    fetch_problem: Mutex<Option<String>>,
    catch_problem: Mutex<Option<String>>,
    clock: Clock,
    /// Whether fetch keeps a socket (tests of the catch-up alone turn it off).
    socket: bool,
    bot_user: Mutex<Option<String>>,
    names: Mutex<HashMap<String, String>>,
    /// Lock order: `live`, then `catch`.
    live: Mutex<Live>,
    catch: Mutex<CatchUp>,
    /// Until when each Web API method waits, as Slack's `Retry-After` asked.
    waits: Mutex<HashMap<String, Instant>>,
    stop: AtomicBool,
}

#[derive(Default)]
struct Live {
    /// Messages for the engine (live or caught up), oldest first, until a commit retires them.
    queue: Vec<Held>,
    next_seq: u64,
    /// How many gaps there were (a hello, a full queue): the catch-up fills the latest.
    gaps: u64,
    /// The cursor of the last fetch and the newest message it offered, retired when the engine keeps that cursor.
    offered: Option<(String, u64)>,
    /// The cursor the engine last fetched from: what is stored.
    cursor: Option<Cursor>,
    socket_running: bool,
    catching: bool,
    connected: bool,
    last_fetch: Option<Instant>,
}

impl Live {
    /// Hold a message for the engine; with the queue full, drop it and open a gap, which the history fills.
    fn hold(&mut self, raw: Raw) -> bool {
        if self.queue.len() >= MAX_QUEUE {
            self.gaps += 1;
            return false;
        }
        self.next_seq += 1;
        self.queue.push(Held {
            seq: self.next_seq,
            raw,
        });
        true
    }
}

#[derive(Clone)]
struct Held {
    seq: u64,
    raw: Raw,
}

#[derive(Clone)]
struct Raw {
    channel: String,
    dm: bool,
    message: Value,
}

/// The catch-up of one gap: the listing of conversations, then each conversation's history and threads.
#[derive(Default)]
struct CatchUp {
    gap: u64,
    /// The next page of the listing (empty: the first); `None` once listed.
    page: Option<String>,
    failures: u32,
    retry_at: Option<Instant>,
    conversations: BTreeMap<String, Conversation>,
}

#[derive(Default)]
struct Conversation {
    dm: bool,
    /// The stored `seen` when its catch-up began: everything after it is read.
    floor: String,
    /// The next page of its history (empty: the first); `None` once read.
    page: Option<String>,
    pages: usize,
    /// Every ts its history showed, and the threads still to read.
    read: HashSet<String>,
    roots: Vec<String>,
    /// For a thread whose replies are read partway: the next page, and how many pages were read.
    reply_pages: HashMap<String, (String, usize)>,
    /// The newest ts read.
    latest: String,
    done: bool,
    failures: u32,
    retry_at: Option<Instant>,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    since: String,
    #[serde(default)]
    seen: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    threads: BTreeMap<String, String>,
}

/// How a Web API call failed.
enum Fail {
    /// Nothing reached Slack.
    NotSent(String),
    /// Slack answered and did nothing: the reason, and Slack's code when it is one Perch knows.
    Refused(String, &'static str),
    /// Slack asked Perch to wait (or the method still waits); nothing was done.
    Wait(String),
    /// Slack may have done it.
    Unknown(String),
}

impl Fail {
    fn text(self) -> String {
        match self {
            Fail::NotSent(text)
            | Fail::Refused(text, _)
            | Fail::Wait(text)
            | Fail::Unknown(text) => text,
        }
    }
}

/// Whether Slack said it cut the text it took.
fn truncated(body: &Value) -> bool {
    let says = |warning: &Value| {
        warning.as_str().is_some_and(|text| {
            text.split(',')
                .any(|item| item.trim() == "message_truncated")
        })
    };
    says(&body["warning"])
        || body["response_metadata"]["warnings"]
            .as_array()
            .is_some_and(|warnings| warnings.iter().any(says))
}

fn posted(result: Result<Value, Fail>) -> Posted {
    match result {
        Ok(body) if truncated(&body) => Posted::Unknown(
            "Slack cut the text short (message_truncated), so only part of it was posted".into(),
        ),
        Ok(_) => Posted::Posted,
        Err(Fail::Unknown(reason)) => Posted::Unknown(reason),
        Err(Fail::NotSent(reason) | Fail::Refused(reason, _) | Fail::Wait(reason)) => {
            Posted::Failed(reason)
        }
    }
}

/// Slack's error code if Perch knows it, else a generic phrase: nothing else of Slack's answer is shown.
fn known_error(error: &Value) -> &'static str {
    let code = error.as_str().unwrap_or_default();
    KNOWN_ERRORS
        .iter()
        .find(|known| **known == code)
        .copied()
        .unwrap_or(UNKNOWN_ERROR)
}

fn system_now() -> Duration {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
}

/// A Slack ts (`<seconds>.<microseconds>`) for a time.
fn ts_of(time: Duration) -> String {
    format!("{}.{:06}", time.as_secs(), time.subsec_micros())
}

/// A ts as something to compare: seconds, then the fraction as six digits.
fn ts_key(ts: &str) -> (u64, u64) {
    let (seconds, fraction) = ts.split_once('.').unwrap_or((ts, ""));
    let fraction: String = fraction
        .chars()
        .chain(std::iter::repeat('0'))
        .take(6)
        .collect();
    (seconds.parse().unwrap_or(0), fraction.parse().unwrap_or(0))
}

/// A ts `by` earlier.
fn ts_back(ts: &str, by: Duration) -> String {
    let (seconds, micros) = ts_key(ts);
    format!("{}.{micros:06}", seconds.saturating_sub(by.as_secs()))
}

/// Move `key`'s ts in `map` forward to `ts`.
fn advance(map: &mut BTreeMap<String, String>, key: &str, ts: &str) {
    let entry = map.entry(key.to_string()).or_default();
    if ts_key(ts) > ts_key(entry) {
        *entry = ts.to_string();
    }
}

/// The oldest ts a thread the bot took part in may have last and still be revisited.
fn thread_horizon(now: Duration) -> (u64, u64) {
    ts_key(&ts_of(now.saturating_sub(THREAD_HORIZON)))
}

/// Forget threads past [`THREAD_HORIZON`], and all but the newest [`MAX_THREADS`].
fn prune_threads(threads: &mut BTreeMap<String, String>, now: Duration) {
    let horizon = thread_horizon(now);
    threads.retain(|_, last| ts_key(last) >= horizon);
    if threads.len() > MAX_THREADS {
        let mut by_age: Vec<((u64, u64), String)> = threads
            .iter()
            .map(|(thread, last)| (ts_key(last), thread.clone()))
            .collect();
        by_age.sort();
        let extra = threads.len() - MAX_THREADS;
        for (_, thread) in by_age.into_iter().take(extra) {
            threads.remove(&thread);
        }
    }
}

/// A thread id: `<channel>` or `<channel>/<thread ts>`.
fn split_thread(thread_id: &str) -> (&str, Option<&str>) {
    match thread_id.split_once('/') {
        Some((channel, ts)) => (channel, Some(ts)),
        None => (thread_id, None),
    }
}

/// Slack reads `&`, `<` and `>` as markup (`<!channel>` notifies a whole channel, `<@U1>` a person),
/// so text to show as written goes with them escaped, as Slack's formatting guide asks.
fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// What [`escape`] did to a message's text, undone, so an agent reads `a < b` as the person wrote it.
fn unescape(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

/// `text` (escaped) in pieces of at most `max` characters, each cut after a line break when one is in its
/// second half, and never inside an escape such as `&amp;`.
fn pieces(text: &str, max: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some((cut, _)) = rest.char_indices().nth(max) {
        let at = match rest[..cut].rfind('\n') {
            Some(line) if line >= cut / 2 => line + 1,
            _ => match rest[..cut].rfind('&') {
                Some(amp) if cut - amp < "&amp;".len() && !rest[amp..cut].contains(';') => amp,
                _ => cut,
            },
        };
        out.push(&rest[..at]);
        rest = &rest[at..];
    }
    out.push(rest);
    out
}

fn next_page(body: &Value) -> String {
    body["response_metadata"]["next_cursor"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}

/// Rustls with ring and the webpki roots, as the Telegram source's.
fn tls_config() -> Result<rustls::ClientConfig, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    Ok(rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|error| error.to_string())?
        .with_root_certificates(roots)
        .with_no_client_auth())
}

impl SlackSource {
    /// The source of `bot_id`, with both its tokens from the core's store; `None` until both are set.
    pub fn from_secrets(store: &crate::secrets::SecretStore, bot_id: &str) -> Option<Self> {
        let token = |slot: &str| {
            store
                .get(&crate::secrets::account(bot_id, KIND, slot))
                .ok()
                .flatten()
        };
        Some(Self::new(
            API,
            token("appToken")?,
            token("botToken")?,
            Arc::new(system_now),
            TIMEOUT,
        ))
    }

    /// A source talking to the Web API at `api` (ending in `/`); tests pass a local mock's.
    pub fn new(
        api: &str,
        app_token: String,
        bot_token: String,
        clock: Clock,
        timeout: Duration,
    ) -> Self {
        Self {
            inner: Arc::new(Inner {
                api: api.to_string(),
                tokens: Mutex::new(Some((app_token, bot_token))),
                http: OnceLock::new(),
                timeout,
                clock,
                socket: true,
                socket_problem: Mutex::new(None),
                fetch_problem: Mutex::new(None),
                catch_problem: Mutex::new(None),
                bot_user: Mutex::new(None),
                names: Mutex::new(HashMap::new()),
                live: Mutex::new(Live::default()),
                catch: Mutex::new(CatchUp::default()),
                waits: Mutex::new(HashMap::new()),
                stop: AtomicBool::new(false),
            }),
        }
    }

    /// Whether a socket is open and greeted (the live check reads it).
    pub fn connected(&self) -> bool {
        self.inner.live.lock().unwrap().connected
    }
}

impl Drop for SlackSource {
    fn drop(&mut self) {
        self.inner.stop.store(true, Ordering::SeqCst);
    }
}

impl Inner {
    /// Built on first use, inside a call: the blocking client must not be made on the async runtime.
    fn http(&self) -> Result<&reqwest::blocking::Client, String> {
        self.http
            .get_or_init(|| {
                reqwest::blocking::Client::builder()
                    .tls_backend_preconfigured(tls_config()?)
                    .connect_timeout(Duration::from_secs(10).min(self.timeout))
                    .timeout(self.timeout)
                    .build()
                    .map_err(|_| "Perch could not set up its Slack client".to_string())
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// Whether `method` still waits out a `Retry-After`.
    fn waiting(&self, method: &str) -> bool {
        self.waits
            .lock()
            .unwrap()
            .get(method)
            .is_some_and(|until| Instant::now() < *until)
    }

    fn wait(&self, method: &str, seconds: u64) {
        self.waits.lock().unwrap().insert(
            method.to_string(),
            Instant::now() + Duration::from_secs(seconds.clamp(1, 600)),
        );
    }

    /// One Web API call, a form POST with `token`: none once the source is closed (one already in flight
    /// finishes, and its outcome stands).
    fn call(&self, method: &str, token: Token, form: &[(&str, &str)]) -> Result<Value, Fail> {
        if self.stop.load(Ordering::SeqCst) {
            return Err(Fail::NotSent(CLOSED.into()));
        }
        if self.waiting(method) {
            return Err(Fail::Wait(format!(
                "Slack asked Perch to wait before calling {method} again"
            )));
        }
        let token = match (self.tokens.lock().unwrap().as_ref(), token) {
            (Some((app, _)), Token::App) => app.clone(),
            (Some((_, bot)), Token::Bot) => bot.clone(),
            (None, _) => return Err(Fail::NotSent(CLOSED.into())),
        };
        let http = self.http().map_err(Fail::NotSent)?;
        let response = http
            .post(format!("{}{method}", self.api))
            .bearer_auth(token)
            .form(form)
            .send()
            .map_err(|error| {
                if error.is_connect() || error.is_builder() {
                    Fail::NotSent(format!("Perch could not reach Slack for {method}"))
                } else {
                    Fail::Unknown(format!("the connection to Slack broke during {method}"))
                }
            })?;
        let status = response.status();
        if status.as_u16() == 429 {
            let seconds = response
                .headers()
                .get("retry-after")
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.trim().parse().ok())
                .unwrap_or(30);
            self.wait(method, seconds);
            return Err(Fail::Wait(format!(
                "Slack asked Perch to slow down on {method}"
            )));
        }
        if status.is_server_error() {
            return Err(Fail::Unknown(format!(
                "Slack answered {method} with HTTP {}",
                status.as_u16()
            )));
        }
        if !status.is_success() {
            return Err(Fail::Refused(
                format!("Slack refused {method} (HTTP {})", status.as_u16()),
                UNKNOWN_ERROR,
            ));
        }
        let body: Value = response
            .json()
            .map_err(|_| Fail::Unknown(format!("Slack's answer to {method} was unreadable")))?;
        match body["ok"].as_bool() {
            Some(true) => Ok(body),
            None => Err(Fail::Unknown(format!(
                "Slack's answer to {method} did not say whether it worked"
            ))),
            Some(false) => match known_error(&body["error"]) {
                "ratelimited" | "rate_limited" => {
                    self.wait(method, 30);
                    Err(Fail::Wait(format!(
                        "Slack asked Perch to slow down on {method}"
                    )))
                }
                code if UNCERTAIN_ERRORS.contains(&code) => Err(Fail::Unknown(format!(
                    "Slack answered {method} with {code}, so it may have been done"
                ))),
                code => Err(Fail::Refused(
                    format!("Slack refused {method}: {code}"),
                    code,
                )),
            },
        }
    }

    /// The bot's own Slack user id (`auth.test`), asked once.
    fn bot_user(&self) -> Result<String, String> {
        if let Some(user) = self.bot_user.lock().unwrap().clone() {
            return Ok(user);
        }
        let me = self
            .call("auth.test", Token::Bot, &[])
            .map_err(Fail::text)?;
        let user = me["user_id"]
            .as_str()
            .ok_or("Slack did not say who the bot is")?
            .to_string();
        *self.bot_user.lock().unwrap() = Some(user.clone());
        Ok(user)
    }

    /// A person's name as Slack shows it (`users.info`), asked once; their id when Slack will not say.
    fn name_of(&self, user: &str) -> String {
        if let Some(name) = self.names.lock().unwrap().get(user) {
            return name.clone();
        }
        let found = self
            .call("users.info", Token::Bot, &[("user", user)])
            .ok()
            .and_then(|info| {
                let person = &info["user"];
                [
                    &person["profile"]["display_name"],
                    &person["real_name"],
                    &person["name"],
                ]
                .into_iter()
                .filter_map(Value::as_str)
                .find(|name| !name.trim().is_empty())
                .map(str::to_string)
            })
            .unwrap_or_else(|| user.to_string());
        self.names
            .lock()
            .unwrap()
            .insert(user.to_string(), found.clone());
        found
    }

    /// The event a message is for the bot, with its ts: a person's message in a direct message, or one that
    /// mentions the bot elsewhere. Edits, deletions, joins and bots' messages are not.
    fn event_of(&self, bot_user: &str, raw: &Raw) -> Option<(String, Event)> {
        let message = &raw.message;
        if message["subtype"]
            .as_str()
            .is_some_and(|subtype| subtype != "thread_broadcast" && subtype != "file_share")
        {
            return None;
        }
        if !message["bot_id"].is_null() {
            return None;
        }
        let user = message["user"].as_str().filter(|user| *user != bot_user)?;
        let ts = message["ts"].as_str()?;
        let text = message["text"].as_str().unwrap_or_default();
        let mention =
            regex::Regex::new(&format!(r"<@{}(\|[^>]*)?>", regex::escape(bot_user))).ok()?;
        if !raw.dm && !mention.is_match(text) {
            return None;
        }
        let text = unescape(mention.replace_all(text, "").trim());
        let thread_id = match (raw.dm, message["thread_ts"].as_str()) {
            (true, None) => raw.channel.clone(),
            (_, thread) => format!("{}/{}", raw.channel, thread.unwrap_or(ts)),
        };
        Some((
            ts.to_string(),
            Event {
                link: None,
                event_id: format!("{}:{ts}", raw.channel),
                thread_id,
                sender_id: user.to_string(),
                sender_name: self.name_of(user),
                text,
            },
        ))
    }

    // ---- The catch-up ----------------------------------------------------------------------------

    /// Fill the latest gap until done, one call at a time.
    fn keep_catching_up(&self) {
        while !self.done() {
            if !self.catch_up_step() {
                std::thread::sleep(TICK);
            }
        }
    }

    /// The next call of the latest gap's catch-up: whether there was one to make.
    fn catch_up_step(&self) -> bool {
        let (gap, cursor, room) = {
            let live = self.live.lock().unwrap();
            (
                live.gaps,
                live.cursor.clone(),
                live.queue.len() + PAGE <= MAX_QUEUE,
            )
        };
        let Some(cursor) = cursor else {
            return false;
        };
        if gap == 0 || !room {
            return false;
        }
        let now = Instant::now();
        enum Step {
            List(String),
            History(String, String),
            Replies(String, String, String),
        }
        let (step, floor, dm) = {
            let mut catch = self.catch.lock().unwrap();
            if catch.gap != gap {
                *catch = CatchUp {
                    gap,
                    page: Some(String::new()),
                    ..CatchUp::default()
                };
            }
            if let Some(page) = catch.page.clone() {
                if catch.retry_at.is_some_and(|at| now < at) || self.waiting(LIST) {
                    return false;
                }
                (Step::List(page), String::new(), false)
            } else {
                let next = catch.conversations.iter().find(|(_, conversation)| {
                    !conversation.done
                        && !conversation.retry_at.is_some_and(|at| now < at)
                        && !self.waiting(if conversation.page.is_some() {
                            HISTORY
                        } else {
                            REPLIES
                        })
                });
                let Some((id, conversation)) = next else {
                    return false;
                };
                let step = match (&conversation.page, conversation.roots.first()) {
                    (Some(page), _) => Step::History(id.clone(), page.clone()),
                    (None, Some(root)) => Step::Replies(
                        id.clone(),
                        root.clone(),
                        conversation
                            .reply_pages
                            .get(root)
                            .map(|(page, _)| page.clone())
                            .unwrap_or_default(),
                    ),
                    (None, None) => return false,
                };
                (step, conversation.floor.clone(), conversation.dm)
            }
        };
        match step {
            Step::List(page) => self.list_step(gap, &cursor, &page),
            Step::History(id, page) => self.history_step(gap, &cursor, &id, &page, &floor, dm),
            Step::Replies(id, root, page) => self.replies_step(gap, &id, &root, &page, &floor, dm),
        }
        true
    }

    /// A catch-up call failed: wait longer before the next try, and say why, unless Slack only asked to wait.
    fn failed(&self, fail: Fail, failures: &mut u32, retry_at: &mut Option<Instant>) {
        if matches!(fail, Fail::Wait(_)) {
            return;
        }
        *failures += 1;
        *retry_at =
            Some(Instant::now() + Duration::from_secs(1u64 << (*failures).min(9)).min(MAX_RETRY));
        *self.catch_problem.lock().unwrap() = Some(format!(
            "Perch could not yet read what Slack sent while it was away: {}",
            fail.text()
        ));
    }

    fn failed_in(&self, gap: u64, id: &str, fail: Fail) {
        let mut catch = self.catch.lock().unwrap();
        if catch.gap != gap {
            return;
        }
        if let Some(conversation) = catch.conversations.get_mut(id) {
            self.failed(fail, &mut conversation.failures, &mut conversation.retry_at);
        }
    }

    /// When the whole gap is read, its problem is over.
    fn finish_if_done(&self, catch: &CatchUp) {
        if catch.page.is_none() && catch.conversations.values().all(|c| c.done) {
            *self.catch_problem.lock().unwrap() = None;
        }
    }

    fn list_step(&self, gap: u64, cursor: &Cursor, page: &str) {
        let limit = PAGE.to_string();
        let mut form = vec![
            ("types", "public_channel,private_channel,mpim,im"),
            ("exclude_archived", "true"),
            ("limit", limit.as_str()),
        ];
        if !page.is_empty() {
            form.push(("cursor", page));
        }
        let result = self.call(LIST, Token::Bot, &form);
        let mut guard = self.catch.lock().unwrap();
        let catch = &mut *guard;
        if catch.gap != gap {
            return;
        }
        match result {
            Ok(body) => {
                for listed in body["channels"].as_array().into_iter().flatten() {
                    let Some(id) = listed["id"].as_str() else {
                        continue;
                    };
                    let floor = cursor.seen.get(id).unwrap_or(&cursor.since).clone();
                    catch
                        .conversations
                        .entry(id.to_string())
                        .or_insert_with(|| Conversation {
                            dm: listed["is_im"].as_bool() == Some(true),
                            latest: floor.clone(),
                            floor,
                            page: Some(String::new()),
                            ..Conversation::default()
                        });
                }
                let next = next_page(&body);
                catch.page = (!next.is_empty()).then_some(next);
                catch.failures = 0;
                catch.retry_at = None;
            }
            Err(fail) => self.failed(fail, &mut catch.failures, &mut catch.retry_at),
        }
        self.finish_if_done(catch);
    }

    /// The messages among `messages` that are for the bot, as held messages of `id`.
    fn for_bot(&self, bot_user: &str, id: &str, dm: bool, messages: Vec<&Value>) -> Vec<Raw> {
        messages
            .into_iter()
            .map(|message| Raw {
                channel: id.to_string(),
                dm,
                message: message.clone(),
            })
            .filter(|raw| self.event_of(bot_user, raw).is_some())
            .collect()
    }

    /// One page of a conversation's history, from [`LOOKBACK`] before its floor: what is after the floor is read,
    /// and a thread with a reply after it is to be read too. With the last page, the threads the bot took part
    /// in that the history did not show are added.
    fn history_step(&self, gap: u64, cursor: &Cursor, id: &str, page: &str, floor: &str, dm: bool) {
        let oldest = ts_back(floor, LOOKBACK);
        let limit = PAGE.to_string();
        let mut form = vec![
            ("channel", id),
            ("oldest", oldest.as_str()),
            ("limit", limit.as_str()),
        ];
        if !page.is_empty() {
            form.push(("cursor", page));
        }
        let result = self
            .call(HISTORY, Token::Bot, &form)
            .and_then(|body| Ok((body, self.bot_user().map_err(Fail::NotSent)?)));
        let (body, bot_user) = match result {
            Ok(answer) => answer,
            Err(fail) => return self.failed_in(gap, id, fail),
        };
        let messages = body["messages"].as_array().cloned().unwrap_or_default();
        let (mut after, mut read, mut roots) = (Vec::new(), Vec::new(), Vec::new());
        let mut latest = floor.to_string();
        for message in &messages {
            let Some(ts) = message["ts"].as_str() else {
                continue;
            };
            read.push(ts.to_string());
            if ts_key(ts) > ts_key(floor) {
                after.push(message);
                if ts_key(ts) > ts_key(&latest) {
                    latest = ts.to_string();
                }
            }
            if message["latest_reply"]
                .as_str()
                .is_some_and(|reply| ts_key(reply) > ts_key(floor))
            {
                roots.push(ts.to_string());
            }
        }
        let found = self.for_bot(&bot_user, id, dm, after);
        let next = next_page(&body);
        let horizon = thread_horizon((self.clock)());
        let mut live = self.live.lock().unwrap();
        let mut catch = self.catch.lock().unwrap();
        if catch.gap != gap {
            return;
        }
        let Some(conversation) = catch.conversations.get_mut(id) else {
            return;
        };
        for raw in found {
            live.hold(raw);
        }
        conversation.read.extend(read);
        for root in roots {
            if !conversation.roots.contains(&root) {
                conversation.roots.push(root);
            }
        }
        if ts_key(&latest) > ts_key(&conversation.latest) {
            conversation.latest = latest;
        }
        conversation.pages += 1;
        conversation.failures = 0;
        conversation.retry_at = None;
        if next.is_empty() || conversation.pages >= MAX_PAGES {
            conversation.page = None;
            let prefix = format!("{id}/");
            for (thread, last) in &cursor.threads {
                let Some(root) = thread.strip_prefix(&prefix) else {
                    continue;
                };
                if ts_key(last) >= horizon
                    && !conversation.read.contains(root)
                    && !conversation.roots.iter().any(|known| known == root)
                {
                    conversation.roots.push(root.to_string());
                }
            }
            conversation.done = conversation.roots.is_empty();
        } else {
            conversation.page = Some(next);
        }
        self.finish_if_done(&catch);
    }

    /// One page of the replies after the floor in one thread of a conversation. Each page read is held at once and
    /// the next is kept for the thread, so a page refused (a 429) is asked again, not the thread from its start; the
    /// thread is caught up once its last page, or [`MAX_REPLY_PAGES`] of them, are read.
    fn replies_step(&self, gap: u64, id: &str, root: &str, page: &str, floor: &str, dm: bool) {
        let limit = PAGE.to_string();
        let mut form = vec![
            ("channel", id),
            ("ts", root),
            ("oldest", floor),
            ("limit", limit.as_str()),
        ];
        if !page.is_empty() {
            form.push(("cursor", page));
        }
        let result = self
            .call(REPLIES, Token::Bot, &form)
            .and_then(|body| Ok((body, self.bot_user().map_err(Fail::NotSent)?)));
        let (replies, next, bot_user) = match result {
            Ok((body, bot_user)) => (
                body["messages"].as_array().cloned().unwrap_or_default(),
                next_page(&body),
                bot_user,
            ),
            // A thread deleted since has nothing left to miss.
            Err(Fail::Refused(_, "thread_not_found")) => (Vec::new(), String::new(), String::new()),
            Err(fail) => return self.failed_in(gap, id, fail),
        };
        let mut latest = floor.to_string();
        let after: Vec<&Value> = replies
            .iter()
            .filter(|reply| {
                reply["ts"].as_str().is_some_and(|ts| {
                    let new = ts != root && ts_key(ts) > ts_key(floor);
                    if new && ts_key(ts) > ts_key(&latest) {
                        latest = ts.to_string();
                    }
                    new
                })
            })
            .collect();
        let found = self.for_bot(&bot_user, id, dm, after);
        let mut live = self.live.lock().unwrap();
        let mut catch = self.catch.lock().unwrap();
        if catch.gap != gap {
            return;
        }
        let Some(conversation) = catch.conversations.get_mut(id) else {
            return;
        };
        for raw in found {
            live.hold(raw);
        }
        let pages = conversation
            .reply_pages
            .get(root)
            .map_or(0, |(_, pages)| *pages)
            + 1;
        if next.is_empty() || pages >= MAX_REPLY_PAGES {
            conversation.reply_pages.remove(root);
            conversation.roots.retain(|known| known != root);
        } else {
            conversation
                .reply_pages
                .insert(root.to_string(), (next, pages));
        }
        if ts_key(&latest) > ts_key(&conversation.latest) {
            conversation.latest = latest;
        }
        conversation.failures = 0;
        conversation.retry_at = None;
        conversation.done = conversation.page.is_none() && conversation.roots.is_empty();
        self.finish_if_done(&catch);
    }

    // ---- The socket ---------------------------------------------------------------------------------

    fn done(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
            || self
                .live
                .lock()
                .unwrap()
                .last_fetch
                .is_some_and(|at| at.elapsed() > IDLE)
    }

    /// Note a fetch from `cursor`, and start the socket and catch-up threads where none runs.
    fn start_threads(self: &Arc<Self>, cursor: &Cursor) {
        let mut live = self.live.lock().unwrap();
        live.last_fetch = Some(Instant::now());
        live.cursor = Some(cursor.clone());
        if self.stop.load(Ordering::SeqCst) {
            return;
        }
        let socket = self.socket && !live.socket_running;
        let catching = !live.catching;
        live.socket_running |= socket;
        live.catching |= catching;
        drop(live);
        if socket {
            self.spawn("perch-slack-socket", Inner::keep_socket, |live| {
                live.socket_running = false;
                live.connected = false;
            });
        }
        if catching {
            self.spawn("perch-slack-catch-up", Inner::keep_catching_up, |live| {
                live.catching = false;
            });
        }
    }

    fn spawn(self: &Arc<Self>, name: &str, work: fn(&Inner), ended: fn(&mut Live)) {
        let inner = self.clone();
        let spawned = std::thread::Builder::new()
            .name(name.into())
            .spawn(move || {
                work(&inner);
                ended(&mut inner.live.lock().unwrap());
            });
        if spawned.is_err() {
            ended(&mut self.live.lock().unwrap());
        }
    }

    /// Keep a socket open until done: reopen at once after a greeted socket ends, else after a backoff that
    /// doubles to [`MAX_BACKOFF`].
    fn keep_socket(&self) {
        let mut failures = 0u32;
        while !self.done() {
            match self.one_socket() {
                Ok(true) => failures = 0,
                Ok(false) => failures += 1,
                Err(error) => {
                    *self.socket_problem.lock().unwrap() = Some(error.clone());
                    failures += 1;
                    if failures == 1 || failures.is_multiple_of(10) {
                        tracing::warn!(%error, "the Slack source could not open its socket");
                    }
                }
            }
            let wait = if failures == 0 {
                Duration::ZERO
            } else {
                Duration::from_secs(1u64 << failures.min(5)).min(MAX_BACKOFF)
            };
            let until = Instant::now() + wait;
            while Instant::now() < until && !self.done() {
                std::thread::sleep(TICK);
            }
        }
    }

    /// One socket, from `apps.connections.open` to its end. Whether Slack greeted it.
    fn one_socket(&self) -> Result<bool, String> {
        let opened = self
            .call("apps.connections.open", Token::App, &[])
            .map_err(Fail::text)?;
        let url = opened["url"]
            .as_str()
            .ok_or("Slack gave no socket address")?;
        if self.done() {
            return Ok(false);
        }
        let (mut socket, ticks) = self.open_socket(url)?;
        let _ = ticks.set_read_timeout(Some(TICK));
        let mut greeted = false;
        let mut heard = Instant::now();
        let mut pinged = false;
        let ended = loop {
            if self.done() {
                let _ = socket.close(None);
                break greeted;
            }
            match socket.read() {
                Ok(Message::Text(text)) => {
                    heard = Instant::now();
                    pinged = false;
                    let Ok(frame) = serde_json::from_str::<Value>(&text) else {
                        continue;
                    };
                    match frame["type"].as_str() {
                        Some("hello") => {
                            greeted = true;
                            *self.socket_problem.lock().unwrap() = None;
                            // What Slack sent while no socket was open is in the history: a gap to catch up.
                            let mut live = self.live.lock().unwrap();
                            live.gaps += 1;
                            live.connected = true;
                        }
                        Some("disconnect") => break greeted,
                        _ => {
                            if let Some(envelope) = frame["envelope_id"].as_str() {
                                self.hold(&frame);
                                let ack = json!({ "envelope_id": envelope }).to_string();
                                if socket.send(Message::Text(ack)).is_err() {
                                    break greeted;
                                }
                            }
                        }
                    }
                }
                Ok(Message::Close(_)) => break greeted,
                Ok(_) => {
                    heard = Instant::now();
                    pinged = false;
                }
                Err(tungstenite::Error::Io(error))
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    // Sends a pong the read queued, and finds a socket a sleep left half open.
                    if socket.flush().is_err() || heard.elapsed() > QUIET * 2 {
                        break greeted;
                    }
                    if heard.elapsed() > QUIET && !pinged {
                        pinged = true;
                        if socket.send(Message::Ping(Vec::new())).is_err() {
                            break greeted;
                        }
                    }
                }
                Err(_) => break greeted,
            }
        };
        self.live.lock().unwrap().connected = false;
        Ok(ended)
    }

    /// A WebSocket to Slack's ticketed `url`, by a handshake of Perch's own: the address carries the connection's
    /// ticket, and tungstenite's own handshake writes its request to the trace log. With the TCP stream under it,
    /// to set its read timeout.
    fn open_socket(
        &self,
        url: &str,
    ) -> Result<(tungstenite::WebSocket<MaybeTlsStream<TcpStream>>, TcpStream), String> {
        const REFUSED: &str = "Perch could not open Slack's socket";
        let uri: tungstenite::http::Uri = url
            .parse()
            .map_err(|_| "Slack's socket address is not one".to_string())?;
        let tls = match uri.scheme_str() {
            Some("wss") => true,
            Some("ws") => false,
            _ => return Err("Slack's socket address is not one".into()),
        };
        let host = uri
            .host()
            .ok_or("Slack's socket address has no host")?
            .to_string();
        let port = uri.port_u16().unwrap_or(if tls { 443 } else { 80 });
        let address = (host.as_str(), port)
            .to_socket_addrs()
            .ok()
            .and_then(|mut addresses| addresses.next())
            .ok_or("Perch could not find Slack's socket host")?;
        let stream = TcpStream::connect_timeout(&address, TIMEOUT)
            .map_err(|_| "Perch could not reach Slack's socket".to_string())?;
        let ticks = stream.try_clone().map_err(|_| REFUSED.to_string())?;
        let _ = stream.set_read_timeout(Some(TIMEOUT));
        let _ = stream.set_write_timeout(Some(TIMEOUT));
        let mut stream = if tls {
            let name = rustls::pki_types::ServerName::try_from(host.clone())
                .map_err(|_| "Slack's socket host is not one".to_string())?;
            let connection = rustls::ClientConnection::new(Arc::new(tls_config()?), name)
                .map_err(|_| REFUSED.to_string())?;
            MaybeTlsStream::Rustls(rustls::StreamOwned::new(connection, stream))
        } else {
            MaybeTlsStream::Plain(stream)
        };
        let key = tungstenite::handshake::client::generate_key();
        let target = uri.path_and_query().map_or("/", |target| target.as_str());
        let authority = uri
            .authority()
            .map_or(host.as_str(), |authority| authority.as_str());
        let request = format!(
            "GET {target} HTTP/1.1\r\nHost: {authority}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\
             Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n\r\n"
        );
        stream
            .write_all(request.as_bytes())
            .and_then(|_| stream.flush())
            .map_err(|_| REFUSED.to_string())?;
        // The answer's head byte by byte, so nothing of the first frame is read past it.
        let mut head = Vec::new();
        let mut byte = [0u8; 1];
        while !head.ends_with(b"\r\n\r\n") {
            if head.len() > 16 * 1024
                || stream.read(&mut byte).map_err(|_| REFUSED.to_string())? == 0
            {
                return Err(REFUSED.into());
            }
            head.push(byte[0]);
        }
        let head = String::from_utf8_lossy(&head);
        let mut lines = head.split("\r\n");
        let switched = lines
            .next()
            .and_then(|status| status.split_whitespace().nth(1))
            == Some("101");
        let accept = tungstenite::handshake::derive_accept_key(key.as_bytes());
        let accepted = lines
            .filter_map(|line| line.split_once(':'))
            .any(|(name, value)| {
                name.trim().eq_ignore_ascii_case("sec-websocket-accept") && value.trim() == accept
            });
        if !switched || !accepted {
            return Err("Slack would not open the socket".into());
        }
        Ok((
            tungstenite::WebSocket::from_raw_socket(
                stream,
                tungstenite::protocol::Role::Client,
                None,
            ),
            ticks,
        ))
    }

    /// Hold an envelope's message for the engine: an `events_api` message or mention, nothing else.
    fn hold(&self, frame: &Value) {
        if frame["type"].as_str() != Some("events_api") {
            return;
        }
        let event = &frame["payload"]["event"];
        if !matches!(event["type"].as_str(), Some("message" | "app_mention")) {
            return;
        }
        let Some(channel) = event["channel"].as_str() else {
            return;
        };
        self.live.lock().unwrap().hold(Raw {
            channel: channel.to_string(),
            dm: event["channel_type"].as_str() == Some("im"),
            message: event.clone(),
        });
    }

    fn post_file(&self, channel: &str, thread: Option<&str>, text: &str, path: &Path) -> Posted {
        let bytes = match std::fs::read(path) {
            Ok(bytes) => bytes,
            Err(error) => {
                return Posted::Failed(format!(
                    "Perch could not read the file to post ({})",
                    error.kind()
                ))
            }
        };
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "file".into());
        let length = bytes.len().to_string();
        // Until the upload is completed nothing is shared, so every failure before that posted nothing.
        let upload = match self.call(
            "files.getUploadURLExternal",
            Token::Bot,
            &[("filename", &name), ("length", &length)],
        ) {
            Ok(upload) => upload,
            Err(fail) => return Posted::Failed(fail.text()),
        };
        let (Some(url), Some(file_id)) =
            (upload["upload_url"].as_str(), upload["file_id"].as_str())
        else {
            return Posted::Failed("Slack gave no address to upload the file to".into());
        };
        if self.stop.load(Ordering::SeqCst) {
            return Posted::Failed(CLOSED.into());
        }
        let uploaded = self
            .http()
            .ok()
            .and_then(|http| http.post(url).body(bytes).send().ok());
        if !uploaded.is_some_and(|response| response.status().is_success()) {
            return Posted::Failed("Perch could not upload the file to Slack".into());
        }
        let files = json!([{ "id": file_id, "title": name }]).to_string();
        let mut form = vec![("files", files.as_str()), ("channel_id", channel)];
        if !text.trim().is_empty() {
            form.push(("initial_comment", text));
        }
        if let Some(thread) = thread {
            form.push(("thread_ts", thread));
        }
        posted(self.call("files.completeUploadExternal", Token::Bot, &form))
    }
}

impl SlackSource {
    fn fetch_now(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let inner = &self.inner;
        if inner.stop.load(Ordering::SeqCst) {
            return Err(CLOSED.into());
        }
        let mut cursor = match cursor {
            Some(text) => serde_json::from_str::<Cursor>(text)
                .map_err(|_| "Perch cannot read the Slack source's cursor".to_string())?,
            None => Cursor {
                since: ts_of((inner.clock)()),
                ..Cursor::default()
            },
        };
        inner.start_threads(&cursor);
        // What is held, and which conversations have nothing missing: a conversation of a gap not yet read
        // keeps its `seen`, so a live message there never carries the cursor past what the gap may hold.
        let (held, gap, current, listed, caught_up) = {
            let live = inner.live.lock().unwrap();
            let catch = inner.catch.lock().unwrap();
            let current = live.gaps > 0 && catch.gap == live.gaps;
            let caught_up: HashMap<String, String> = catch
                .conversations
                .iter()
                .filter(|(_, conversation)| current && conversation.done)
                .map(|(id, conversation)| (id.clone(), conversation.latest.clone()))
                .collect();
            let listed: HashSet<String> = if current && catch.page.is_none() {
                catch.conversations.keys().cloned().collect()
            } else {
                HashSet::new()
            };
            (
                live.queue.clone(),
                live.gaps,
                current && catch.page.is_none(),
                listed,
                caught_up,
            )
        };
        // A conversation the finished listing did not have was joined after the gap: nothing of it is missing.
        let missing = |channel: &str| {
            gap > 0 && !caught_up.contains_key(channel) && !(current && !listed.contains(channel))
        };
        let mut events: Vec<(String, String, Event)> = Vec::new();
        if !held.is_empty() {
            let bot_user = inner.bot_user()?;
            let mut kept = HashSet::new();
            for held in &held {
                if let Some((ts, event)) = inner.event_of(&bot_user, &held.raw) {
                    if kept.insert(event.event_id.clone()) {
                        events.push((ts, held.raw.channel.clone(), event));
                    }
                }
            }
        }
        events.sort_by_key(|(ts, _, _)| ts_key(ts));
        for (channel, latest) in &caught_up {
            advance(&mut cursor.seen, channel, latest);
        }
        for (ts, channel, event) in &events {
            if !missing(channel) {
                advance(&mut cursor.seen, channel, ts);
            }
            if event.thread_id.contains('/') {
                advance(&mut cursor.threads, &event.thread_id, ts);
            }
        }
        prune_threads(&mut cursor.threads, (inner.clock)());
        let text = serde_json::to_string(&cursor).unwrap_or_default();
        inner.live.lock().unwrap().offered = held.last().map(|last| (text.clone(), last.seq));
        Ok(Fetched {
            events: events.into_iter().map(|(_, _, event)| event).collect(),
            cursor: Some(text),
        })
    }

    /// One message, or with `file` the file and its comment.
    fn post_one(
        &self,
        channel: &str,
        thread: Option<&str>,
        text: &str,
        file: Option<&Path>,
    ) -> Posted {
        if let Some(path) = file {
            return self.inner.post_file(channel, thread, text, path);
        }
        let mut form = vec![("channel", channel), ("text", text)];
        if let Some(thread) = thread {
            form.push(("thread_ts", thread));
        }
        posted(self.inner.call("chat.postMessage", Token::Bot, &form))
    }
}

impl Source for SlackSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let fetched = self.fetch_now(cursor);
        *self.inner.fetch_problem.lock().unwrap() = fetched.as_ref().err().cloned();
        fetched
    }

    /// The engine committed the fetch that gave `cursor`: what that fetch offered is let go.
    fn kept(&self, cursor: Option<&str>) {
        let mut live = self.inner.live.lock().unwrap();
        let Some((offered, seq)) = live.offered.clone() else {
            return;
        };
        if cursor == Some(offered.as_str()) {
            live.queue.retain(|held| held.seq > seq);
            live.offered = None;
        }
    }

    /// No request is made after this, and the tokens are let go; one in flight finishes and its outcome stands.
    fn close(&self) {
        self.inner.stop.store(true, Ordering::SeqCst);
        *self.inner.tokens.lock().unwrap() = None;
    }

    fn problem(&self) -> Option<String> {
        let fetch = self.inner.fetch_problem.lock().unwrap().clone();
        fetch
            .or_else(|| self.inner.catch_problem.lock().unwrap().clone())
            .or_else(|| self.inner.socket_problem.lock().unwrap().clone())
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

    /// Text past [`MAX_TEXT`] goes as several messages, the file (if any) with the last. Once one has gone, a
    /// later one that does not leaves the post partly made: unconfirmed, never sent again alone. A Retry
    /// resumes at the first message not sent (`sent`), so none goes twice. Each message Slack confirms is
    /// told to `confirmed` before the next is sent.
    fn post_reporting(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
        confirmed: &dyn Fn(usize) -> bool,
    ) -> (Posted, usize) {
        let (channel, thread) = split_thread(thread_id);
        let text = escape(text);
        let pieces = pieces(&text, MAX_TEXT);
        let count = pieces.len();
        for (done, piece) in pieces.into_iter().enumerate().skip(sent) {
            let last = done + 1 == count;
            match self.post_one(channel, thread, piece, file.filter(|_| last)) {
                Posted::Posted if !confirmed(done + 1) && done + 1 < count => {
                    return (
                        Posted::Unknown(format!(
                            "Slack took {} of the {count} messages of this reply, then: {}",
                            done + 1,
                            crate::bots::source::NOT_KEPT
                        )),
                        done + 1,
                    )
                }
                Posted::Posted => {}
                outcome if done == 0 => return (outcome, 0),
                Posted::Failed(reason) if done == sent => {
                    return (
                        Posted::Failed(format!(
                            "Slack has {done} of the {count} messages of this reply; the rest did not go: {reason}. Retry sends only the rest."
                        )),
                        done,
                    )
                }
                Posted::Failed(reason) | Posted::Unknown(reason) => {
                    return (
                        Posted::Unknown(format!(
                            "Slack took {done} of the {count} messages of this reply, then: {reason}"
                        )),
                        done,
                    )
                }
            }
        }
        (Posted::Posted, count)
    }

    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        let (channel, thread) = split_thread(thread_id);
        let note = escape(note);
        let mut form = vec![("channel", channel), ("user", sender_id), ("text", &note)];
        if let Some(thread) = thread {
            form.push(("thread_ts", thread));
        }
        posted(self.inner.call("chat.postEphemeral", Token::Bot, &form))
    }
}

#[cfg(test)]
mod tests;
