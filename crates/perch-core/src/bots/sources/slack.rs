//! The Slack source (docs/DECISIONS.md "2026-11-22 — Perch bots"; plans/261122-1731-perch-bots phase 4): one
//! Slack app per bot, as Orca makes one per bot. People reach the bot by mentioning it in a conversation it is
//! in, or by a direct message; its replies go to that message's thread (a direct message's to the conversation).
//!
//! In: Socket Mode, the WebSocket Slack opens for the app-level token (`connections:write`), so the core needs no
//! inbound port (OpenClaw's default Slack transport). A thread of this source keeps the socket:
//! `apps.connections.open`, wait for `hello`, acknowledge each envelope once its message is held in memory,
//! reconnect on `disconnect`, a close, an error or a silent socket, with a bounded backoff. Socket Mode drops what
//! arrives while no socket is open, so after every `hello` the next fetch reads `conversations.history` (and
//! `conversations.replies` of a thread with new replies) of every conversation the bot is in, since the last
//! `ts` seen there. A message's event id is `<channel>:<ts>` live and in the catch-up alike, so the engine keeps
//! each message once however often it is fetched.
//!
//! Out: `chat.postMessage` to the thread, `files.getUploadURLExternal` then `files.completeUploadExternal` for a
//! file, `chat.postEphemeral` for the refusal. Only `apps.connections.open` uses the app-level token; every other
//! call the bot token, in a header. An answer that may have posted (a dropped
//! connection, a timeout, a 5xx, an unreadable body) is `Posted::Unknown`, and nothing here sends a post again.
//!
//! The cursor is JSON: `since`, when the bot first listened (the floor for a conversation it joins later), and
//! `seen`, the last ts per conversation. Errors are Perch's words plus Slack's error code with anything but
//! letters, digits and `_` dropped: never a token, the socket's ticketed URL or a response body.
//!
//! The socket thread ends a minute after the engine stops fetching (a deleted bot) or when the source is dropped;
//! the next fetch starts it again.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tungstenite::Message;

/// The source's kind, as bots and the protocol spell it.
pub const KIND: &str = "slack";
/// Slack's Web API.
pub const API: &str = "https://slack.com/api/";
/// How long one Web API call or the socket's handshake may take.
const TIMEOUT: Duration = Duration::from_secs(30);
/// The socket thread ends when nothing fetched for this long.
const IDLE: Duration = Duration::from_secs(60);
/// How often the socket thread looks up from a read.
const TICK: Duration = Duration::from_millis(250);
/// A socket silent this long is pinged; silent twice as long, it is given up and reopened.
const QUIET: Duration = Duration::from_secs(30);
/// The longest wait between two reconnects.
const MAX_BACKOFF: Duration = Duration::from_secs(30);
/// Pages of one listing a catch-up reads (200 items each).
// ponytail: a catch-up reads at most 10 pages per conversation and list; a longer outage loses the oldest. Raise or
// persist the page cursor if a bot is ever away that long in a busy workspace.
const MAX_PAGES: usize = 10;

/// Now, as time since the epoch: the system clock, or a test's.
pub type Clock = Arc<dyn Fn() -> Duration + Send + Sync>;

pub struct SlackSource {
    inner: Arc<Inner>,
}

struct Inner {
    api: String,
    app_token: String,
    bot_token: String,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    timeout: Duration,
    /// Why the socket could not open, and why the last fetch failed, for Settings > Bots.
    socket_problem: Mutex<Option<String>>,
    fetch_problem: Mutex<Option<String>>,
    clock: Clock,
    /// Whether fetch keeps a socket (tests of the catch-up alone turn it off).
    socket: bool,
    bot_user: Mutex<Option<String>>,
    names: Mutex<HashMap<String, String>>,
    live: Mutex<Live>,
    stop: AtomicBool,
}

#[derive(Default)]
struct Live {
    /// Messages a socket delivered and acknowledged, not yet fetched.
    queue: Vec<Raw>,
    /// How many times a socket said hello, and up to which one the history was caught up.
    hellos: u64,
    caught_up: u64,
    running: bool,
    connected: bool,
    last_fetch: Option<Instant>,
}

#[derive(Clone)]
struct Raw {
    channel: String,
    dm: bool,
    message: Value,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    since: String,
    #[serde(default)]
    seen: BTreeMap<String, String>,
}

/// How a Web API call failed.
enum Fail {
    /// Nothing reached Slack.
    NotSent(String),
    /// Slack answered and did nothing.
    Refused(String),
    /// Slack may have done it.
    Unknown(String),
}

impl Fail {
    fn text(self) -> String {
        match self {
            Fail::NotSent(text) | Fail::Refused(text) | Fail::Unknown(text) => text,
        }
    }
}

fn posted(result: Result<Value, Fail>) -> Posted {
    match result {
        Ok(_) => Posted::Posted,
        Err(Fail::Unknown(reason)) => Posted::Unknown(reason),
        Err(Fail::NotSent(reason) | Fail::Refused(reason)) => Posted::Failed(reason),
    }
}

/// Slack's error code as it may be shown: letters, digits and `_`, at most 64.
fn code(error: &Value) -> String {
    let code: String = error
        .as_str()
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .take(64)
        .collect();
    if code.is_empty() {
        "no reason given".into()
    } else {
        code
    }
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

/// A thread id: `<channel>` or `<channel>/<thread ts>`.
fn split_thread(thread_id: &str) -> (&str, Option<&str>) {
    match thread_id.split_once('/') {
        Some((channel, ts)) => (channel, Some(ts)),
        None => (thread_id, None),
    }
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
                app_token,
                bot_token,
                http: OnceLock::new(),
                timeout,
                clock,
                socket: true,
                socket_problem: Mutex::new(None),
                fetch_problem: Mutex::new(None),
                bot_user: Mutex::new(None),
                names: Mutex::new(HashMap::new()),
                live: Mutex::new(Live::default()),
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
    /// Built on first use, inside a call: the blocking client must not be made on the async runtime. Rustls with
    /// ring and the webpki roots, as the Telegram source's.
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
                    .connect_timeout(Duration::from_secs(10).min(self.timeout))
                    .timeout(self.timeout)
                    .build()
                    .map_err(|_| "Perch could not set up its Slack client".to_string())
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// One Web API call, a form POST with `token`.
    fn call(&self, method: &str, token: &str, form: &[(&str, &str)]) -> Result<Value, Fail> {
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
        if status.is_server_error() {
            return Err(Fail::Unknown(format!(
                "Slack answered {method} with HTTP {}",
                status.as_u16()
            )));
        }
        if !status.is_success() {
            return Err(Fail::Refused(format!(
                "Slack refused {method} (HTTP {})",
                status.as_u16()
            )));
        }
        let body: Value = response
            .json()
            .map_err(|_| Fail::Unknown(format!("Slack's answer to {method} was unreadable")))?;
        if body["ok"].as_bool() == Some(true) {
            Ok(body)
        } else {
            Err(Fail::Refused(format!(
                "Slack refused {method}: {}",
                code(&body["error"])
            )))
        }
    }

    /// Every item under `key` of a paged listing, up to [`MAX_PAGES`].
    fn pages(&self, method: &str, form: &[(&str, &str)], key: &str) -> Result<Vec<Value>, String> {
        let mut items = Vec::new();
        let mut next = String::new();
        for _ in 0..MAX_PAGES {
            let mut page_form = form.to_vec();
            page_form.push(("limit", "200"));
            if !next.is_empty() {
                page_form.push(("cursor", &next));
            }
            let page = self
                .call(method, &self.bot_token, &page_form)
                .map_err(Fail::text)?;
            items.extend(page[key].as_array().cloned().unwrap_or_default());
            next = page["response_metadata"]["next_cursor"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            if next.is_empty() {
                break;
            }
        }
        Ok(items)
    }

    /// The bot's own Slack user id (`auth.test`), asked once.
    fn bot_user(&self) -> Result<String, String> {
        if let Some(user) = self.bot_user.lock().unwrap().clone() {
            return Ok(user);
        }
        let me = self
            .call("auth.test", &self.bot_token, &[])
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
            .call("users.info", &self.bot_token, &[("user", user)])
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
        let text = mention.replace_all(text, "").trim().to_string();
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

    /// What arrived in every conversation the bot is in since the cursor's last ts there.
    fn catch_up(&self, cursor: &Cursor) -> Result<Vec<Raw>, String> {
        let conversations = self.pages(
            "users.conversations",
            &[
                ("types", "public_channel,private_channel,mpim,im"),
                ("exclude_archived", "true"),
            ],
            "channels",
        )?;
        let mut found = Vec::new();
        for conversation in &conversations {
            let Some(channel) = conversation["id"].as_str() else {
                continue;
            };
            let dm = conversation["is_im"].as_bool() == Some(true);
            let oldest = cursor.seen.get(channel).unwrap_or(&cursor.since);
            let raw = |message: &Value| Raw {
                channel: channel.to_string(),
                dm,
                message: message.clone(),
            };
            // ponytail: a reply in a thread whose first message is older than `oldest` is not in the history, so
            // a mention there during an outage is missed; reading every recent thread would find it.
            let history = self.pages(
                "conversations.history",
                &[("channel", channel), ("oldest", oldest)],
                "messages",
            )?;
            for message in &history {
                found.push(raw(message));
                let (Some(ts), Some(latest)) =
                    (message["ts"].as_str(), message["latest_reply"].as_str())
                else {
                    continue;
                };
                if ts_key(latest) <= ts_key(oldest) {
                    continue;
                }
                let replies = self.pages(
                    "conversations.replies",
                    &[("channel", channel), ("ts", ts), ("oldest", oldest)],
                    "messages",
                )?;
                found.extend(
                    replies
                        .iter()
                        .filter(|reply| reply["ts"].as_str() != Some(ts))
                        .map(raw),
                );
            }
        }
        Ok(found)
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

    /// Note a fetch, and start the socket thread when none runs.
    fn start_socket(self: &Arc<Self>) {
        let mut live = self.live.lock().unwrap();
        live.last_fetch = Some(Instant::now());
        if !self.socket || live.running || self.stop.load(Ordering::SeqCst) {
            return;
        }
        live.running = true;
        drop(live);
        let inner = self.clone();
        let spawned = std::thread::Builder::new()
            .name("perch-slack-socket".into())
            .spawn(move || {
                inner.keep_socket();
                let mut live = inner.live.lock().unwrap();
                live.running = false;
                live.connected = false;
            });
        if spawned.is_err() {
            self.live.lock().unwrap().running = false;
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
            .call("apps.connections.open", &self.app_token, &[])
            .map_err(Fail::text)?;
        let url = opened["url"]
            .as_str()
            .ok_or("Slack gave no socket address")?;
        let uri: tungstenite::http::Uri = url
            .parse()
            .map_err(|_| "Slack's socket address is not one".to_string())?;
        let host = uri.host().ok_or("Slack's socket address has no host")?;
        let port = uri
            .port_u16()
            .unwrap_or(if uri.scheme_str() == Some("wss") {
                443
            } else {
                80
            });
        let address = (host, port)
            .to_socket_addrs()
            .ok()
            .and_then(|mut addresses| addresses.next())
            .ok_or("Perch could not find Slack's socket host")?;
        let stream = TcpStream::connect_timeout(&address, TIMEOUT)
            .map_err(|_| "Perch could not reach Slack's socket".to_string())?;
        let ticks = stream
            .try_clone()
            .map_err(|_| "Perch could not open Slack's socket".to_string())?;
        let _ = ticks.set_read_timeout(Some(TIMEOUT));
        let (mut socket, _) = tungstenite::client_tls(url, stream)
            .map_err(|_| "Perch could not open Slack's socket".to_string())?;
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
                            let mut live = self.live.lock().unwrap();
                            live.hellos += 1;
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

    /// Keep an envelope's message for the next fetch: an `events_api` message or mention, nothing else.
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
        self.live.lock().unwrap().queue.push(Raw {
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
            &self.bot_token,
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
        posted(self.call("files.completeUploadExternal", &self.bot_token, &form))
    }
}

impl SlackSource {
    fn fetch_now(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let inner = &self.inner;
        inner.start_socket();
        let new_bot = cursor.is_none();
        let mut cursor = match cursor {
            Some(text) => serde_json::from_str::<Cursor>(text)
                .map_err(|_| "Perch cannot read the Slack source's cursor".to_string())?,
            None => Cursor {
                since: ts_of((inner.clock)()),
                seen: BTreeMap::new(),
            },
        };
        // Taken from the queue only once everything worked, so a failed fetch loses nothing.
        let (mut raws, held, hellos, behind) = {
            let live = inner.live.lock().unwrap();
            (
                live.queue.clone(),
                live.queue.len(),
                live.hellos,
                live.hellos > live.caught_up,
            )
        };
        if behind && !new_bot {
            let mut found = inner.catch_up(&cursor)?;
            found.append(&mut raws);
            raws = found;
        }
        let mut events: Vec<(String, Event)> = Vec::new();
        if !raws.is_empty() {
            let bot_user = inner.bot_user()?;
            let mut kept = HashSet::new();
            for raw in &raws {
                if let Some((ts, event)) = inner.event_of(&bot_user, raw) {
                    if kept.insert(event.event_id.clone()) {
                        events.push((ts, event));
                    }
                }
            }
        }
        {
            let mut live = inner.live.lock().unwrap();
            live.queue.drain(..held);
            live.caught_up = live.caught_up.max(hellos);
        }
        events.sort_by_key(|(ts, _)| ts_key(ts));
        for (ts, event) in &events {
            let channel = event.event_id.split(':').next().unwrap_or_default();
            let seen = cursor.seen.entry(channel.to_string()).or_default();
            if ts_key(ts) > ts_key(seen) {
                *seen = ts.clone();
            }
        }
        Ok(Fetched {
            events: events.into_iter().map(|(_, event)| event).collect(),
            cursor: Some(serde_json::to_string(&cursor).unwrap_or_default()),
        })
    }
}

impl Source for SlackSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let fetched = self.fetch_now(cursor);
        *self.inner.fetch_problem.lock().unwrap() = fetched.as_ref().err().cloned();
        fetched
    }

    fn problem(&self) -> Option<String> {
        let fetch = self.inner.fetch_problem.lock().unwrap().clone();
        fetch.or_else(|| self.inner.socket_problem.lock().unwrap().clone())
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        let (channel, thread) = split_thread(thread_id);
        if let Some(path) = file {
            return self.inner.post_file(channel, thread, text, path);
        }
        let mut form = vec![("channel", channel), ("text", text)];
        if let Some(thread) = thread {
            form.push(("thread_ts", thread));
        }
        posted(
            self.inner
                .call("chat.postMessage", &self.inner.bot_token, &form),
        )
    }

    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        let (channel, thread) = split_thread(thread_id);
        let mut form = vec![("channel", channel), ("user", sender_id), ("text", note)];
        if let Some(thread) = thread {
            form.push(("thread_ts", thread));
        }
        posted(
            self.inner
                .call("chat.postEphemeral", &self.inner.bot_token, &form),
        )
    }
}

#[cfg(test)]
mod tests;
