//! The Linear source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 7): a bot takes jobs
//! from one Linear team through the GraphQL API, polled from the last seen `updatedAt` (no webhook,
//! no inbound port). The API key is a personal one, read by the core from its secret store on each
//! call and sent only as Linear asks, in the `Authorization` header.
//!
//! In: one query per round asks for the key's user (`viewer`), the team, the issues of that team
//! updated since the cursor that are assigned to the bot or carry its label, and the team's comments
//! updated since then by anyone but the bot. An issue is an event once (`issue:<id>`), sent by whoever
//! assigned or labelled it (its history), else its creator; a comment is one when it mentions the
//! bot (`@<displayName>` or a link to its profile), once (`comment:<id>`). The engine keeps each event
//! once by those ids, so a boundary item read again is not delivered twice. The cursor is the key's
//! user and the newest `updatedAt` read of each kind; a key for another user starts afresh. A new bot
//! starts a few minutes back, so a clock a little off loses nothing. Linear limits each key's
//! requests per hour, so the source reads at most once per `MIN_FETCH_INTERVAL` of the engine's rounds.
//!
//! Out: a post is a comment on the issue, in the comment's thread when it answered one
//! (thread `<issue id>[:<root comment id>]`). A refusal is a comment in the same place: Linear has no
//! private message. A post is `Failed` only when Linear certainly took nothing (no connection, a refused
//! request, `success: false`); a timeout, a dropped connection, a server error or an unreadable answer is
//! `Unknown`, never repeated alone. Files are not attached (Linear's upload is a separate signed PUT):
//! a post with one fails before anything is sent.
//!
//! No error text leaves here before `redact` takes the key out of it, and nothing is logged.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const KIND: &str = "linear";
/// Linear's GraphQL endpoint; tests and probes give another (`LinearSource::new`).
pub const API: &str = "https://api.linear.app/graphql";
/// How long one call may take before its outcome is unknown.
const CALL_TIMEOUT: Duration = Duration::from_secs(30);
/// The least time between two reads: Linear allows a key a few thousand requests an hour, and the
/// engine's round is 2 s.
const MIN_FETCH_INTERVAL: Duration = Duration::from_secs(10);
/// How many issues, and how many comments, one read takes.
const PAGE: usize = 50;
/// How far back a new bot starts, against a clock that is a little off from Linear's.
const START_BACK: Duration = Duration::from_secs(5 * 60);
/// The longest team key and label name taken.
const MAX_SETTING_CHARS: usize = 80;

/// Where the key comes from: the secret store in the running core, a fixed fake one in tests.
pub type TokenFn = dyn Fn() -> Result<Option<String>, String> + Send + Sync;
/// The bot's Linear settings, read on each call so an edit in Settings applies at the next round.
pub type SettingsFn = dyn Fn() -> Result<Settings, String> + Send + Sync;

/// A bot's non-secret Linear settings: the team it reads, and the label that hands it an issue.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settings {
    pub team: String,
    pub label: Option<String>,
}

/// The setting names a Linear source takes (`crate::bots::validate`).
pub const CONFIG_FIELDS: &[&str] = &["team", "label"];

/// The settings in a source's `config`, or why they are not fit to keep. The words never repeat a value.
pub fn settings_of(config: &Value) -> Result<Settings, String> {
    let team = config["team"].as_str().unwrap_or_default().trim();
    if team.is_empty() {
        return Err(
            "The Linear source needs its team's key, as in its issue ids (ENG for ENG-123).".into(),
        );
    }
    if team.chars().count() > MAX_SETTING_CHARS || !team.chars().all(|c| c.is_ascii_alphanumeric())
    {
        return Err(
            "A Linear team key is letters and digits, as in its issue ids (ENG for ENG-123)."
                .into(),
        );
    }
    let label = match &config["label"] {
        Value::Null => None,
        Value::String(label) if label.trim().is_empty() => None,
        Value::String(label)
            if label.trim().chars().count() <= MAX_SETTING_CHARS
                && !label.chars().any(char::is_control) =>
        {
            Some(label.trim().to_string())
        }
        _ => {
            return Err(format!(
                "A Linear label is one line of at most {MAX_SETTING_CHARS} characters."
            ))
        }
    };
    Ok(Settings {
        team: team.to_string(),
        label,
    })
}

pub struct LinearSource {
    api: String,
    token: Box<TokenFn>,
    settings: Box<SettingsFn>,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    timeout: Duration,
    min_interval: Duration,
    last_fetch: Mutex<Option<Instant>>,
}

/// How a call ended, when it did not give data.
#[derive(Debug)]
enum CallError {
    /// Nothing reached Linear (no connection, a request that could not be made).
    NotSent(String),
    /// Linear answered and refused: nothing was done. `code` is its error code when it gave one.
    Refused { code: String, message: String },
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Refused { message, .. } => format!("Linear refused it: {message}"),
        }
    }
}

/// `text` with every copy of `key` taken out.
fn redact(text: &str, key: &str) -> String {
    if key.is_empty() {
        text.to_string()
    } else {
        text.replace(key, "<key>")
    }
}

/// Where the engine keeps its place: whose key it read with, and the newest `updatedAt` of each kind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    viewer: String,
    issues: String,
    comments: String,
}

/// `at` as Linear writes a time (`2026-11-22T20:05:00.000Z`), so cursors compare as text.
fn iso_utc(at: SystemTime) -> String {
    let since = at.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = since.as_secs();
    let (days, rest) = ((secs / 86_400) as i64, secs % 86_400);
    // Days to a civil date (Howard Hinnant's algorithm, public domain).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        rest / 3600,
        rest / 60 % 60,
        rest % 60,
        since.subsec_millis()
    )
}

/// Whether `body` mentions the user `handle` (their display name): `@handle`, not part of a longer
/// name, or a link to their profile, as Linear writes a mention.
fn mentions(body: &str, handle: &str) -> bool {
    if handle.is_empty() {
        return false;
    }
    let body = body.to_lowercase();
    let handle = handle.to_lowercase();
    if body.contains(&format!("/profiles/{handle}")) {
        return true;
    }
    let at = format!("@{handle}");
    body.match_indices(&at).any(|(start, _)| {
        let next = body[start + at.len()..].chars().next();
        !next.is_some_and(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '.'))
    })
}

/// A user's id and the name an outside sender is shown by.
fn person(user: &Value) -> Option<(String, String)> {
    let id = user["id"].as_str()?.to_string();
    let name = [user["name"].as_str(), user["displayName"].as_str()]
        .into_iter()
        .flatten()
        .find(|name| !name.trim().is_empty())
        .unwrap_or(&id)
        .to_string();
    Some((id, name))
}

fn nodes(value: &Value) -> &[Value] {
    value["nodes"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
}

const POLL: &str = "query PerchPoll($team: TeamFilter, $issues: IssueFilter, $comments: CommentFilter, $page: Int) {
  viewer { id name displayName }
  teams(filter: $team, first: 1) { nodes { id key } }
  issues(filter: $issues, last: $page, orderBy: updatedAt) {
    nodes {
      id identifier title description url updatedAt
      creator { id name displayName }
      assignee { id }
      labels { nodes { name } }
      history(first: 10) { nodes { actor { id name displayName } toAssigneeId addedLabels { name } } }
    }
  }
  comments(filter: $comments, last: $page, orderBy: updatedAt) {
    nodes {
      id body url updatedAt
      user { id name displayName }
      parent { id }
      issue { id identifier title url }
    }
  }
}";

const COMMENT: &str = "mutation PerchComment($input: CommentCreateInput!) {
  commentCreate(input: $input) { success comment { id } }
}";

impl LinearSource {
    /// A source that calls `api` (`API`, or a mock server) with the key `token` gives and the
    /// settings `settings` gives.
    pub fn new(api: impl Into<String>, token: Box<TokenFn>, settings: Box<SettingsFn>) -> Self {
        Self {
            api: api.into(),
            token,
            settings,
            http: OnceLock::new(),
            timeout: CALL_TIMEOUT,
            min_interval: MIN_FETCH_INTERVAL,
            last_fetch: Mutex::new(None),
        }
    }

    /// The source of bot `bot_id`: its key read from `secrets`, its settings from `db`, on each call.
    pub fn for_bot(
        secrets: Arc<crate::secrets::SecretStore>,
        db: Arc<crate::db::HistoryDb>,
        bot_id: &str,
    ) -> Self {
        let account = crate::secrets::account(bot_id, KIND, "apiKey");
        let bot_id = bot_id.to_string();
        Self::new(
            API,
            Box::new(move || {
                secrets
                    .get(&account)
                    .map_err(|error| format!("Perch could not read the Linear API key: {error}"))
            }),
            Box::new(move || {
                let bot = db
                    .bot(&bot_id)
                    .map_err(|_| "Perch could not read this bot's Linear settings.".to_string())?
                    .ok_or("This bot no longer exists.")?;
                let config = bot
                    .bot
                    .sources
                    .iter()
                    .find(|source| source.kind == KIND)
                    .and_then(|source| source.config.clone())
                    .unwrap_or_default();
                settings_of(&config)
            }),
        )
    }

    /// The same source with other limits (tests: a server that never answers, reads back to back).
    #[cfg(test)]
    fn with_limits(mut self, timeout: Duration, min_interval: Duration) -> Self {
        self.timeout = timeout;
        self.min_interval = min_interval;
        self
    }

    fn token(&self) -> Result<String, String> {
        match (self.token)()? {
            Some(key) if !key.trim().is_empty() => Ok(key.trim().to_string()),
            _ => Err("No Linear API key is set. Add it in Settings > Bots.".into()),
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
                            "Perch could not set up its Linear client: {}",
                            error.without_url()
                        )
                    })
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// One GraphQL request: its `data`, or how it failed, with the key taken out of every word.
    fn call(&self, key: &str, query: &str, variables: Value) -> Result<Value, CallError> {
        let http = self.http().map_err(CallError::NotSent)?;
        let response = http
            .post(&self.api)
            .header(reqwest::header::AUTHORIZATION, key)
            .json(&json!({"query": query, "variables": variables}))
            .send()
            .map_err(|error| {
                let not_sent = error.is_connect() || error.is_builder();
                let reason = redact(&error.without_url().to_string(), key);
                if not_sent {
                    CallError::NotSent(format!("Perch could not reach Linear: {reason}"))
                } else {
                    CallError::Unknown(format!("Linear did not answer in time: {reason}"))
                }
            })?;
        let status = response.status();
        let answer: Option<Value> = response.json().ok();
        if status.is_server_error() {
            return Err(CallError::Unknown(format!(
                "Linear failed (HTTP {})",
                status.as_u16()
            )));
        }
        let Some(answer) = answer else {
            return Err(CallError::Unknown(format!(
                "Linear's answer could not be read (HTTP {})",
                status.as_u16()
            )));
        };
        if let Some(error) = answer["errors"]
            .as_array()
            .and_then(|errors| errors.first())
        {
            let code = error["extensions"]["code"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            let message = error["extensions"]["userPresentableMessage"]
                .as_str()
                .or(error["message"].as_str())
                .unwrap_or("no reason given");
            let message = redact(message, key);
            if code == "INTERNAL_SERVER_ERROR" || code == "INTERNAL_ERROR" {
                return Err(CallError::Unknown(format!("Linear failed: {message}")));
            }
            return Err(CallError::Refused { code, message });
        }
        if !status.is_success() || !answer["data"].is_object() {
            return Err(CallError::Refused {
                code: String::new(),
                message: format!("HTTP {}", status.as_u16()),
            });
        }
        Ok(answer["data"].clone())
    }

    /// What a failed read tells the person, in the log (and Settings, once sources can say).
    fn fetch_error(error: &CallError) -> String {
        match error {
            CallError::Refused { code, .. } if code == "AUTHENTICATION_ERROR" => {
                "Linear did not accept the API key. Set it again in Settings > Bots.".into()
            }
            CallError::Refused { message, .. } if message == "HTTP 401" => {
                "Linear did not accept the API key. Set it again in Settings > Bots.".into()
            }
            CallError::Refused { code, .. } if code == "RATELIMITED" => {
                "Linear is limiting how often Perch asks with this key; Perch tries again shortly."
                    .into()
            }
            other => other.reason(),
        }
    }

    fn read(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let key = self.token()?;
        let settings = (self.settings)()?;
        let kept = match cursor {
            Some(cursor) => Some(
                serde_json::from_str::<Cursor>(cursor)
                    .map_err(|_| format!("Perch cannot read the Linear cursor {cursor:?}"))?,
            ),
            None => None,
        };
        let start = iso_utc(SystemTime::now() - START_BACK);
        // A cursor read with another person's key would skip what this one should see: run the
        // query from the stored place, then start afresh when the key's user is someone else.
        let (issues_since, comments_since) = match &kept {
            Some(cursor) => (cursor.issues.clone(), cursor.comments.clone()),
            None => (start.clone(), start.clone()),
        };
        let team = json!({"key": {"eqIgnoreCase": settings.team}});
        let mut handed = vec![json!({"assignee": {"isMe": {"eq": true}}})];
        if let Some(label) = &settings.label {
            handed.push(json!({"labels": {"some": {"name": {"eqIgnoreCase": label}}}}));
        }
        let variables = json!({
            "team": team,
            "issues": {"team": team, "updatedAt": {"gte": issues_since}, "or": handed},
            "comments": {
                "issue": {"team": team},
                "updatedAt": {"gte": comments_since},
                "user": {"isMe": {"eq": false}}
            },
            "page": PAGE,
        });
        let data = self
            .call(&key, POLL, variables)
            .map_err(|error| Self::fetch_error(&error))?;
        let Some(viewer) = data["viewer"]["id"].as_str() else {
            return Err("Linear did not say whose API key this is.".into());
        };
        if nodes(&data["teams"]).is_empty() {
            return Err(format!(
                "Linear has no team {} that this API key can see. Check the team key in Settings > Bots.",
                settings.team
            ));
        }
        if kept.as_ref().is_some_and(|cursor| cursor.viewer != viewer) {
            return Ok(Fetched {
                events: Vec::new(),
                cursor: Some(cursor_text(&Cursor {
                    viewer: viewer.to_string(),
                    issues: start.clone(),
                    comments: start,
                })),
            });
        }
        let handle = data["viewer"]["displayName"].as_str().unwrap_or_default();
        let mut issues: Vec<&Value> = nodes(&data["issues"]).iter().collect();
        let mut comments: Vec<&Value> = nodes(&data["comments"]).iter().collect();
        let at = |node: &&Value| node["updatedAt"].as_str().unwrap_or_default().to_string();
        issues.sort_by_key(at);
        comments.sort_by_key(at);
        let mut events = Vec::new();
        for issue in &issues {
            events.extend(issue_event(issue, viewer, settings.label.as_deref()));
        }
        for comment in &comments {
            events.extend(comment_event(comment, viewer, handle));
        }
        // ponytail: a page whose every item has the same updatedAt cannot move the cursor past it;
        // Linear's millisecond times make that a burst of 50 edits in one millisecond.
        let newest = |list: &[&Value], since: String| {
            list.iter().map(at).chain([since]).max().unwrap_or_default()
        };
        Ok(Fetched {
            events,
            cursor: Some(cursor_text(&Cursor {
                viewer: viewer.to_string(),
                issues: newest(&issues, issues_since),
                comments: newest(&comments, comments_since),
            })),
        })
    }

    /// Comment `body` on `thread` once.
    fn comment(&self, thread: &str, body: &str, file: Option<&Path>) -> Posted {
        if file.is_some() {
            return Posted::Failed(
                "Perch cannot attach a file to a Linear comment yet, so nothing was posted. Post the text without the file.".into(),
            );
        }
        if body.trim().is_empty() {
            return Posted::Failed("There was nothing to post.".into());
        }
        let (issue, parent) = match thread.split_once(':') {
            Some((issue, parent)) => (issue, Some(parent)),
            None => (thread, None),
        };
        if issue.is_empty() || parent.is_some_and(str::is_empty) {
            return Posted::Failed(format!(
                "{thread:?} is not a Linear issue or comment thread"
            ));
        }
        let key = match self.token() {
            Ok(key) => key,
            Err(reason) => return Posted::Failed(reason),
        };
        let mut input = json!({"issueId": issue, "body": body});
        if let Some(parent) = parent {
            input["parentId"] = json!(parent);
        }
        match self.call(&key, COMMENT, json!({"input": input})) {
            Ok(data) if data["commentCreate"]["success"].as_bool() == Some(true) => Posted::Posted,
            Ok(data) if data["commentCreate"]["success"].as_bool() == Some(false) => {
                Posted::Failed("Linear did not create the comment.".into())
            }
            Ok(_) => {
                Posted::Unknown("Linear's answer did not say whether the comment was made.".into())
            }
            Err(error @ (CallError::NotSent(_) | CallError::Refused { .. })) => {
                Posted::Failed(Self::fetch_error(&error))
            }
            Err(error) => Posted::Unknown(error.reason()),
        }
    }
}

fn cursor_text(cursor: &Cursor) -> String {
    serde_json::to_string(cursor).unwrap_or_default()
}

/// The event an issue is, when it is handed to the bot: assigned to it, or carrying its label.
fn issue_event(issue: &Value, viewer: &str, label: Option<&str>) -> Option<Event> {
    let id = issue["id"].as_str()?;
    let assigned = issue["assignee"]["id"].as_str() == Some(viewer);
    let has_label = |labels: &Value| {
        label.is_some_and(|label| {
            nodes(labels)
                .iter()
                .chain(labels.as_array().into_iter().flatten())
                .any(|found| {
                    found["name"]
                        .as_str()
                        .is_some_and(|name| name.eq_ignore_ascii_case(label))
                })
        })
    };
    let labelled = has_label(&issue["labels"]);
    if !assigned && !labelled {
        return None;
    }
    // Whoever handed it over, newest first; the creator when the history does not say.
    let handed_by = nodes(&issue["history"]).iter().find_map(|entry| {
        let handed = (assigned && entry["toAssigneeId"].as_str() == Some(viewer))
            || (labelled && has_label(&entry["addedLabels"]));
        handed.then(|| person(&entry["actor"])).flatten()
    });
    let (sender_id, sender_name) = handed_by
        .or_else(|| person(&issue["creator"]))
        .unwrap_or_else(|| ("unknown".into(), "someone Linear does not name".into()));
    let how = if assigned {
        "assigned to you".to_string()
    } else {
        format!("labelled {}", label.unwrap_or_default())
    };
    let mut text = format!(
        "Linear issue {}, {how}: {}\n{}",
        issue["identifier"].as_str().unwrap_or_default(),
        issue["title"].as_str().unwrap_or_default(),
        issue["url"].as_str().unwrap_or_default(),
    );
    if let Some(description) = issue["description"]
        .as_str()
        .filter(|d| !d.trim().is_empty())
    {
        text.push_str("\n\n");
        text.push_str(description.trim());
    }
    Some(Event {
        event_id: format!("issue:{id}"),
        thread_id: id.to_string(),
        sender_id,
        sender_name,
        text,
    })
}

/// The event a comment is, when someone other than the bot mentions it.
fn comment_event(comment: &Value, viewer: &str, handle: &str) -> Option<Event> {
    let id = comment["id"].as_str()?;
    let issue = &comment["issue"];
    let issue_id = issue["id"].as_str()?;
    let (sender_id, sender_name) = person(&comment["user"])?;
    let body = comment["body"].as_str().unwrap_or_default();
    if sender_id == viewer || !mentions(body, handle) {
        return None;
    }
    let root = comment["parent"]["id"].as_str().unwrap_or(id);
    Some(Event {
        event_id: format!("comment:{id}"),
        thread_id: format!("{issue_id}:{root}"),
        sender_id,
        sender_name,
        text: format!(
            "Linear comment on {}: {}\n{}\n\n{}",
            issue["identifier"].as_str().unwrap_or_default(),
            issue["title"].as_str().unwrap_or_default(),
            issue["url"].as_str().unwrap_or_default(),
            body.trim()
        ),
    })
}

impl Source for LinearSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        {
            let mut last = self.last_fetch.lock().unwrap();
            if last.is_some_and(|last| last.elapsed() < self.min_interval) {
                return Ok(Fetched::default());
            }
            *last = Some(Instant::now());
        }
        self.read(cursor)
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.comment(thread_id, text, file)
    }

    fn refuse(&self, thread_id: &str, _sender_id: &str, note: &str) -> Posted {
        self.comment(thread_id, note, None)
    }
}

#[cfg(test)]
mod tests;
