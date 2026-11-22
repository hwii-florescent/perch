//! The Telegram source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 3): a bot reached
//! by direct messages and by mentions in groups, through the Bot API's `getUpdates` (no webhook,
//! no inbound port), the same transport OpenClaw and grammY default to.
//!
//! In: `fetch` asks for what arrived after the stored offset (Telegram keeps an update 24 hours and
//! drops it once a later call passes a higher offset), so the engine's cursor is the offset and an
//! update is confirmed only by the call after the engine kept it. The cursor carries the bot's own
//! id (`<bot id>:<offset>`): a token for another bot starts from that bot's own pending updates.
//! A private chat passes every text message; a group passes only one that mentions the bot's
//! @username or replies to the bot (as OpenClaw's mention gating), with the mention taken out.
//! Messages with no text or caption (stickers, bare photos) are not passed on.
//!
//! Out: a post replies to the message it answers (`reply_parameters`, kept even when that message
//! was deleted), split at Telegram's 4096-character limit, then the file by `sendDocument`. A
//! refusal goes to the sender privately, or into the group when Telegram does not let the bot
//! start a private chat. A post is `Failed` only when Telegram certainly took nothing; a timeout,
//! a dropped connection, a server error or a reply cut in parts is `Unknown`, never repeated alone.
//!
//! The token is read from the core's secret store on each call, so a token set or cleared in
//! Settings applies at the next round. It is part of every request's path, so no error text from
//! the HTTP client or Telegram leaves here before `redact` takes it out, and nothing is logged.
//! A webhook on the token, or another program polling it, is a `problem` Settings > Bots shows.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

pub const KIND: &str = "telegram";
/// The Bot API's address; tests and probes give another (`TelegramSource::new`).
pub const API: &str = "https://api.telegram.org";
/// The longest text one message takes, in UTF-16 units as Telegram counts.
pub const MESSAGE_LIMIT: usize = 4096;
/// How long one call may take before its outcome is unknown.
const CALL_TIMEOUT: Duration = Duration::from_secs(30);

/// Where the token comes from: the secret store in the running core, a fixed fake one in tests.
pub type TokenFn = dyn Fn() -> Result<Option<String>, String> + Send + Sync;

pub struct TelegramSource {
    api: String,
    token: Box<TokenFn>,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    /// How long one call may take (a document gets four times as long).
    timeout: Duration,
    /// The bot's @username, for the token it was asked with (`getMe`, once a group message needs it).
    me: Mutex<Option<(String, String)>>,
    problem: Mutex<Option<String>>,
}

/// How a Bot API call ended.
#[derive(Debug)]
enum CallError {
    /// Nothing reached Telegram (no connection, a request that could not be made).
    NotSent(String),
    /// Telegram answered and refused: nothing was done.
    Refused { code: i64, description: String },
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Refused { code, description } => {
                format!("Telegram refused it ({code}: {description})")
            }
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

/// The numeric bot id a token starts with (`<bot id>:<secret>`); not secret, it is the bot's user id.
fn bot_id_of(token: &str) -> &str {
    token.split(':').next().unwrap_or_default()
}

/// A reply's place: the chat, the message it answers, and the forum topic when there is one.
#[derive(Debug, PartialEq, Eq)]
struct Thread {
    chat: i64,
    message: i64,
    topic: Option<i64>,
}

fn thread_id(chat: i64, message: i64, topic: Option<i64>) -> String {
    match topic {
        Some(topic) => format!("{chat}:{message}:{topic}"),
        None => format!("{chat}:{message}"),
    }
}

fn parse_thread(thread: &str) -> Option<Thread> {
    let mut parts = thread.split(':').map(str::parse::<i64>);
    let chat = parts.next()?.ok()?;
    let message = parts.next()?.ok()?;
    let topic = match parts.next() {
        Some(topic) => Some(topic.ok()?),
        None => None,
    };
    parts.next().is_none().then_some(Thread {
        chat,
        message,
        topic,
    })
}

/// `text` cut into pieces of at most `limit` UTF-16 units: at the last line break in the second
/// half of a piece, else the last space, else where the limit falls (never inside a character).
/// The line break or space a cut is made at is dropped; nothing else is.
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
    if !rest.is_empty() || pieces.is_empty() {
        pieces.push(rest.to_string());
    }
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

/// `text` without `@username` (any case), when it names the bot: the text left, else `None`.
fn without_mention(text: &str, username: &str) -> Option<String> {
    let handle = format!("@{}", username.to_lowercase());
    let lower = text.to_lowercase();
    let mut from = 0;
    while let Some(found) = lower[from..].find(&handle) {
        let at = from + found;
        let end = at + handle.len();
        let next = lower[end..].chars().next();
        if !next.is_some_and(|c| c.is_alphanumeric() || c == '_') {
            let mut left = format!("{}{}", &text[..at], &text[end..]);
            left = left.trim().to_string();
            return Some(left);
        }
        from = end;
    }
    None
}

impl TelegramSource {
    /// A source that calls `api` (`API`, or a mock server) with the token `token` gives.
    pub fn new(api: impl Into<String>, token: Box<TokenFn>) -> Self {
        Self {
            api: api.into().trim_end_matches('/').to_string(),
            token,
            http: OnceLock::new(),
            timeout: CALL_TIMEOUT,
            me: Mutex::new(None),
            problem: Mutex::new(None),
        }
    }

    /// The source of bot `bot_id`, its token read from `secrets` on each call.
    pub fn for_bot(secrets: Arc<crate::secrets::SecretStore>, bot_id: &str) -> Self {
        let account = crate::secrets::account(bot_id, KIND, "botToken");
        Self::new(
            API,
            Box::new(move || {
                secrets.get(&account).map_err(|error| {
                    format!("Perch could not read the Telegram bot token: {error}")
                })
            }),
        )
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

    /// One Bot API call: its `result`, or how it failed, with the token taken out of every word.
    fn call(&self, token: &str, method: &str, body: Body) -> Result<Value, CallError> {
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
        let answer: Option<Value> = response.json().ok();
        let Some(answer) = answer else {
            return Err(CallError::Unknown(format!(
                "Telegram's answer could not be read (HTTP {})",
                status.as_u16()
            )));
        };
        if answer["ok"].as_bool() == Some(true) {
            return Ok(answer["result"].clone());
        }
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
        Err(CallError::Refused { code, description })
    }

    /// The bot's @username, asked once per token.
    fn username(&self, token: &str) -> Result<String, String> {
        let bot = bot_id_of(token).to_string();
        if let Some((kept, name)) = self.me.lock().unwrap().as_ref() {
            if *kept == bot {
                return Ok(name.clone());
            }
        }
        let me = self
            .call(token, "getMe", Body::Json(json!({})))
            .map_err(|error| self.fetch_error(&error))?;
        let name = me["username"].as_str().unwrap_or_default().to_string();
        *self.me.lock().unwrap() = Some((bot, name.clone()));
        Ok(name)
    }

    /// What a failed read tells the person, in Settings and the log.
    fn fetch_error(&self, error: &CallError) -> String {
        match error {
            CallError::Refused { code: 401, .. } | CallError::Refused { code: 404, .. } => {
                "Telegram did not accept the bot token. Set it again in Settings > Bots.".into()
            }
            CallError::Refused { code: 409, description } if description.contains("webhook") => {
                "This bot token has a webhook set, so Telegram sends its messages there and Perch cannot read them. Remove the webhook (the Bot API's deleteWebhook) to use this bot with Perch.".into()
            }
            CallError::Refused { code: 409, .. } => {
                "Another program is reading this bot's messages. Stop it, or give Perch its own bot token.".into()
            }
            other => other.reason(),
        }
    }

    /// The event an update is, when it is a text message for the bot.
    fn event_of(&self, update: &Value, token: &str) -> Result<Option<Event>, String> {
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
        let Some(text) = message["text"].as_str().or(message["caption"].as_str()) else {
            return Ok(None);
        };
        let text = match message["chat"]["type"].as_str() {
            Some("private") => text.to_string(),
            Some("group") | Some("supergroup") => {
                let username = self.username(token)?;
                let to_bot = message["reply_to_message"]["from"]["id"]
                    .as_i64()
                    .map(|id| id.to_string())
                    == Some(bot_id_of(token).to_string());
                match without_mention(text, &username) {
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
            event_id: format!("{}:{update_id}", bot_id_of(token)),
            thread_id: thread_id(chat, message_id, topic),
            sender_id: sender.to_string(),
            sender_name: name_of(from),
            text,
        }))
    }

    fn fetch_updates(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let token = self.token()?;
        let bot = bot_id_of(&token);
        let offset = match cursor.and_then(|cursor| cursor.split_once(':')) {
            Some((kept, offset)) if kept == bot => Some(
                offset
                    .parse::<i64>()
                    .map_err(|_| format!("Perch cannot read the Telegram cursor {cursor:?}"))?,
            ),
            // A token for another bot, or a cursor from before: that bot's own pending updates.
            _ => None,
        };
        let mut request = json!({"timeout": 0, "limit": 100, "allowed_updates": ["message"]});
        if let Some(offset) = offset {
            request["offset"] = json!(offset);
        }
        let updates = self
            .call(&token, "getUpdates", Body::Json(request))
            .map_err(|error| self.fetch_error(&error))?;
        let updates = updates.as_array().cloned().unwrap_or_default();
        let mut events = Vec::new();
        let mut last = None;
        for update in &updates {
            if let Some(event) = self.event_of(update, &token)? {
                events.push(event);
            }
            last = last.max(update["update_id"].as_i64());
        }
        Ok(Fetched {
            events,
            cursor: last.map(|last| format!("{bot}:{}", last + 1)),
        })
    }

    /// Send `text` (in pieces) and then `file` to `chat`, replying to `reply_to` when given.
    fn send_to(
        &self,
        chat: i64,
        reply_to: Option<&Thread>,
        text: &str,
        file: Option<&Path>,
    ) -> Posted {
        let token = match self.token() {
            Ok(token) => token,
            Err(reason) => return Posted::Failed(reason),
        };
        let mut base = json!({"chat_id": chat});
        if let Some(thread) = reply_to {
            base["reply_parameters"] =
                json!({"message_id": thread.message, "allow_sending_without_reply": true});
            if let Some(topic) = thread.topic {
                base["message_thread_id"] = json!(topic);
            }
        }
        let pieces: Vec<String> = if text.trim().is_empty() {
            Vec::new()
        } else {
            split_message(text, MESSAGE_LIMIT)
        };
        let parts = pieces.len() + usize::from(file.is_some());
        if parts == 0 {
            return Posted::Failed("There was nothing to post.".into());
        }
        let mut sent = 0;
        for piece in &pieces {
            let mut body = base.clone();
            body["text"] = json!(piece);
            if let Err(error) = self.call(&token, "sendMessage", Body::Json(body)) {
                return settled(sent, parts, error);
            }
            sent += 1;
        }
        if let Some(path) = file {
            let form = match document_form(&base, path) {
                Ok(form) => form,
                Err(reason) => return settled(sent, parts, CallError::NotSent(reason)),
            };
            if let Err(error) = self.call(&token, "sendDocument", Body::Form(form)) {
                return settled(sent, parts, error);
            }
        }
        Posted::Posted
    }
}

/// A request body: JSON, or a form with a file.
enum Body {
    Json(Value),
    Form(reqwest::blocking::multipart::Form),
}

/// How a post ended after `sent` of its `parts` went out and then `error` came: certainly
/// failed only when nothing went out and Telegram took nothing; else it may be (partly) posted.
fn settled(sent: usize, parts: usize, error: CallError) -> Posted {
    match error {
        CallError::NotSent(_) | CallError::Refused { .. } if sent == 0 => {
            Posted::Failed(error.reason())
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
        let fetched = self.fetch_updates(cursor);
        *self.problem.lock().unwrap() = fetched.as_ref().err().cloned();
        fetched
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        let Some(thread) = parse_thread(thread_id) else {
            return Posted::Failed(format!("{thread_id:?} is not a Telegram chat and message"));
        };
        self.send_to(thread.chat, Some(&thread), text, file)
    }

    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        let Some(thread) = parse_thread(thread_id) else {
            return Posted::Failed(format!("{thread_id:?} is not a Telegram chat and message"));
        };
        // A private chat's id is the person's own id: the reply is already private.
        if sender_id.parse::<i64>().ok() == Some(thread.chat) {
            return self.send_to(thread.chat, Some(&thread), note, None);
        }
        let Ok(person) = sender_id.parse::<i64>() else {
            return self.send_to(thread.chat, Some(&thread), note, None);
        };
        match self.send_to(person, None, note, None) {
            // Telegram lets a bot write first only to someone who started a chat with it.
            Posted::Failed(_) => self.send_to(thread.chat, Some(&thread), note, None),
            other => other,
        }
    }

    fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }
}

#[cfg(test)]
mod tests;
