//! The Linear source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 7): a bot takes jobs
//! from one Linear team through the GraphQL API, polled from the last seen `updatedAt` (no webhook,
//! no inbound port). The API key is a personal one, read by the core from its secret store on each
//! call and sent only as Linear asks, in the `Authorization` header.
//!
//! In: one query per round asks for the key's user (`viewer`), the team, the issues of that team
//! updated since the cursor that are assigned to the bot or carry its label, and the team's comments
//! updated since then by anyone but the bot. An issue is an event once (`issue:<id>`), sent by whoever
//! made the newest assignment or label that handed it over (`actorId` in its history, read page by
//! page); the creator only when the whole history shows no such change, so the creation handed it
//! over. A handoff whose actor Linear does not name, or a history too long to read, is not delivered:
//! nobody stands in for an unknown sender. A comment is an event when it mentions the bot (a link to
//! its own profile, `viewer.url`, or `@<displayName>` standing alone), once (`comment:<id>`). The
//! engine keeps each event once by those ids, so a boundary item read again is not delivered twice.
//! Each event carries its issue's link, which a job started for it gets in its task.
//!
//! The cursor is the key's user, the team's id, the label, and per kind the oldest `updatedAt` still
//! to read; a full page is drained with Linear's `endCursor` under the same filter before that time
//! moves, so many items at one time never stall the stream, and a restart resumes mid-drain. A key for
//! another user or another team starts afresh at the lookback, and so does the issue stream when the
//! label changes. A new bot starts a few minutes back, so a clock a little off loses nothing.
//!
//! Linear limits each user's requests per hour, so the source reads at most once per
//! `MIN_FETCH_INTERVAL`. A rate-limited answer (HTTP 429 or `RATELIMITED`) stops every call for that
//! Linear user, from every bot of this core (`Limiter::shared`), until `Retry-After` or the reset
//! time, else a bounded backoff; the clock is injected, so tests show no call goes out early.
//!
//! Out: a post is a comment on the issue, in the comment's thread when it answered one
//! (thread `<issue id>[:<root comment id>]`). A refusal is a comment in the same place: Linear has no
//! private message. A post is `Failed` only when Linear certainly took nothing: nothing was sent, a
//! rejection before the mutation ran (no `path`, no `data`, a code Linear refuses before running), or
//! a well-formed `success: false`. An execution error, a timeout, a dropped connection, a server
//! error, a missing or malformed answer is `Unknown`, never repeated alone. Files are not attached
//! (Linear's upload is a separate signed PUT): a post with one fails before anything is sent.
//!
//! No error text leaves here before `redact` takes the key out of it, and nothing is logged.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const KIND: &str = "linear";
/// Why a closed source asks nothing.
const CLOSED: &str = "This Linear connection was closed (its API key changed or was cleared, or its bot or source was removed), so Perch did not ask Linear.";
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
/// How many of an issue's newest history entries the poll reads, and each further page.
const HISTORY_FIRST: usize = 20;
const HISTORY_PAGE: usize = 50;
/// The most further history pages read for one issue; past them the handoff is unknown.
const HISTORY_PAGES: usize = 6;
/// The wait after a rate limit that names none, doubled on each one in a row up to the most.
const BACKOFF_FIRST: Duration = Duration::from_secs(30);
const BACKOFF_MOST: Duration = Duration::from_secs(10 * 60);
/// The longest wait taken from Linear's own words.
const COOLDOWN_MOST: Duration = Duration::from_secs(60 * 60);
/// The codes of an error Linear gives before a mutation runs (with no `path`): it certainly did nothing.
const BEFORE_RUNNING: &[&str] = &[
    "AUTHENTICATION_ERROR",
    "FORBIDDEN",
    "RATELIMITED",
    "INVALID_INPUT",
    "BAD_USER_INPUT",
    "GRAPHQL_PARSE_FAILED",
    "GRAPHQL_VALIDATION_FAILED",
];

/// The time now, injected so tests move it.
pub type ClockFn = dyn Fn() -> Instant + Send + Sync;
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
    limiter: Arc<Limiter>,
    /// The Linear user behind the key last read with (a fingerprint of the key, the user's id), so a
    /// rate limit is kept per user.
    user: Mutex<Option<(u64, String)>>,
    /// Why the last read failed, for Settings > Bots (`Source::problem`); `None` once one worked.
    problem: Mutex<Option<String>>,
    /// Set by `close`: no request is made after it.
    closed: AtomicBool,
}

/// When Linear may be asked again, per Linear user (per key before its user is known). One is
/// shared by every bot of a core (`Limiter::shared`): Linear counts a user's requests across keys.
pub struct Limiter {
    clock: Box<ClockFn>,
    /// Who waits: until when, and how many limits in a row.
    until: Mutex<HashMap<String, (Instant, u32)>>,
}

impl Limiter {
    pub fn new(clock: Box<ClockFn>) -> Self {
        Self {
            clock,
            until: Mutex::new(HashMap::new()),
        }
    }

    /// The one every bot of this core uses.
    pub fn shared() -> Arc<Self> {
        static SHARED: OnceLock<Arc<Limiter>> = OnceLock::new();
        SHARED
            .get_or_init(|| Arc::new(Limiter::new(Box::new(Instant::now))))
            .clone()
    }

    fn now(&self) -> Instant {
        (self.clock)()
    }

    /// How long `who` must still wait before asking Linear anything.
    fn wait(&self, who: &str) -> Option<Duration> {
        let now = self.now();
        let until = self.until.lock().unwrap();
        let (until, _) = until.get(who)?;
        until
            .checked_duration_since(now)
            .filter(|left| !left.is_zero())
    }

    /// Linear limited `who`, asking for `asked` when it said: the wait now set.
    fn limited(&self, who: &str, asked: Option<Duration>) -> Duration {
        let now = self.now();
        let mut until = self.until.lock().unwrap();
        let entry = until.entry(who.to_string()).or_insert((now, 0));
        entry.1 = entry.1.saturating_add(1);
        let backoff = BACKOFF_FIRST
            .saturating_mul(1 << (entry.1 - 1).min(8))
            .min(BACKOFF_MOST);
        let wait = asked
            .unwrap_or(backoff)
            .clamp(Duration::from_secs(1), COOLDOWN_MOST);
        entry.0 = now + wait;
        wait
    }

    /// Linear answered `who` without a limit: the backoff starts over.
    fn answered(&self, who: &str) {
        self.until.lock().unwrap().remove(who);
    }
}

/// The wait Linear asked for: `Retry-After` seconds, else the latest of its reset times (epoch ms).
fn asked_wait(headers: &reqwest::header::HeaderMap) -> Option<Duration> {
    let number = |name: &str| headers.get(name)?.to_str().ok()?.trim().parse::<u64>().ok();
    if let Some(secs) = number("retry-after") {
        return Some(Duration::from_secs(secs));
    }
    let reset = ["x-ratelimit-requests-reset", "x-ratelimit-complexity-reset"]
        .into_iter()
        .filter_map(number)
        .max()?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis() as u64;
    Some(Duration::from_millis(reset.saturating_sub(now)))
}

/// A key's fingerprint, kept in memory only, to tell keys apart without keeping one.
fn fingerprint(key: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    key.hash(&mut hasher);
    hasher.finish()
}

/// What Linear answered: its HTTP status and its body, when that was JSON.
struct Answer {
    status: u16,
    body: Option<Value>,
}

/// How a call ended, when it did not give data.
#[derive(Debug)]
enum CallError {
    /// Nothing reached Linear (no connection, a request that could not be made).
    NotSent(String),
    /// Nothing was sent: Linear asked this user to wait, this much longer.
    Waiting(Duration),
    /// Linear answered and refused: nothing was done. `code` is its error code when it gave one.
    Refused { code: String, message: String },
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Waiting(left) => format!(
                "Linear is limiting how often Perch asks for this user; Perch asks again in {} s.",
                left.as_secs().max(1)
            ),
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

/// Where the engine keeps its place: whose key read for which team and label, and each kind's stream.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    viewer: String,
    /// Linear's id of the team read; another team starts afresh.
    #[serde(default)]
    team: String,
    /// The label the issue stream was read with (lower case); another label restarts that stream.
    #[serde(default)]
    label: Option<String>,
    issues: Stream,
    comments: Stream,
}

/// One kind's place: the oldest `updatedAt` still to read (with `gte`), and mid-drain of a full page,
/// Linear's `endCursor` to read on from under the same filter and the newest time read so far.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "StreamText")]
struct Stream {
    since: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    page: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    newest: String,
}

/// A stream as kept: an earlier cursor kept the time alone.
#[derive(Deserialize)]
#[serde(untagged)]
enum StreamText {
    Since(String),
    Full {
        since: String,
        #[serde(default)]
        page: Option<String>,
        #[serde(default)]
        newest: String,
    },
}

impl From<StreamText> for Stream {
    fn from(text: StreamText) -> Self {
        match text {
            StreamText::Since(since) => Self::at(since),
            StreamText::Full {
                since,
                page,
                newest,
            } => Self {
                since,
                page,
                newest,
            },
        }
    }
}

impl Stream {
    fn at(since: String) -> Self {
        Self {
            since,
            ..Self::default()
        }
    }

    /// The place after reading `read` from here: a full page with an `endCursor` is drained on at the
    /// same `since`; a partial one ends the drain at the newest time read.
    fn after(&self, read: &[&Value], end: Option<&str>) -> Self {
        let newest = read
            .iter()
            .filter_map(|node| node["updatedAt"].as_str())
            .map(str::to_string)
            .chain([self.newest.clone(), self.since.clone()])
            .max()
            .unwrap_or_default();
        match end {
            Some(end) if read.len() >= PAGE => Self {
                since: self.since.clone(),
                page: Some(end.to_string()),
                newest,
            },
            _ => Self::at(newest),
        }
    }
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

/// Whether what follows a name or link ends it: the end, a space or punctuation (a full stop too,
/// unless more of a word follows it).
fn ends_here(rest: &str) -> bool {
    let mut chars = rest.chars();
    match chars.next() {
        None => true,
        Some('.') => !chars.next().is_some_and(char::is_alphanumeric),
        Some(c) => !(c.is_alphanumeric() || matches!(c, '_' | '-' | '%' | '~')),
    }
}

/// Whether `body` mentions the bot: a link to its own profile (`profile`, Linear's `viewer.url`) that
/// is not inside another URL and ends there, or `@handle` (its display name) standing alone, as
/// Linear writes a mention.
fn mentions(body: &str, handle: &str, profile: &str) -> bool {
    let body = body.to_lowercase();
    let found = |needle: &str, starts: &dyn Fn(char) -> bool| {
        !needle.is_empty()
            && body.match_indices(needle).any(|(at, _)| {
                body[..at].chars().next_back().is_none_or(starts)
                    && ends_here(&body[at + needle.len()..])
            })
    };
    let profile = profile.trim().trim_end_matches('/').to_lowercase();
    let in_url = |c: char| c.is_alphanumeric() || "/.?=&%:-_#+@~".contains(c);
    if found(&profile, &|c| !in_url(c)) {
        return true;
    }
    let handle = handle.trim().to_lowercase();
    !handle.is_empty()
        && found(&format!("@{handle}"), &|c| {
            !(c.is_alphanumeric() || matches!(c, '_' | '.' | '-' | '@' | '/'))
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

const POLL: &str = "query PerchPoll($team: TeamFilter, $issues: IssueFilter, $comments: CommentFilter, $page: Int, $issuesBefore: String, $commentsBefore: String, $history: Int) {
  viewer { id name displayName url }
  teams(filter: $team, first: 1) { nodes { id key } }
  issues(filter: $issues, last: $page, before: $issuesBefore, orderBy: updatedAt) {
    nodes {
      id identifier title description url updatedAt
      creator { id name displayName }
      assignee { id }
      labels { nodes { name } }
      history(first: $history) {
        nodes { actorId actor { id name displayName } toAssigneeId addedLabels { name } }
        pageInfo { hasNextPage endCursor }
      }
    }
    pageInfo { endCursor }
  }
  comments(filter: $comments, last: $page, before: $commentsBefore, orderBy: updatedAt) {
    nodes {
      id body url updatedAt
      user { id name displayName }
      parent { id }
      issue { id identifier title url }
    }
    pageInfo { endCursor }
  }
}";

const HISTORY: &str = "query PerchHistory($id: String!, $after: String, $page: Int) {
  issue(id: $id) {
    history(first: $page, after: $after) {
      nodes { actorId actor { id name displayName } toAssigneeId addedLabels { name } }
      pageInfo { hasNextPage endCursor }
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
            limiter: Arc::new(Limiter::new(Box::new(Instant::now))),
            user: Mutex::new(None),
            problem: Mutex::new(None),
            closed: AtomicBool::new(false),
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
        let mut source = Self::new(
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
        );
        source.limiter = Limiter::shared();
        source
    }

    /// The same source with other limits (tests: a server that never answers, reads back to back).
    #[cfg(test)]
    fn with_limits(mut self, timeout: Duration, min_interval: Duration) -> Self {
        self.timeout = timeout;
        self.min_interval = min_interval;
        self
    }

    /// The same source sharing `limiter` (tests: an injected clock, two bots of one Linear user).
    #[cfg(test)]
    fn with_limiter(mut self, limiter: Arc<Limiter>) -> Self {
        self.limiter = limiter;
        self
    }

    /// Whom a rate limit is kept for: the key's Linear user once a read named it, else the key.
    fn who(&self, key: &str) -> String {
        let print = fingerprint(key);
        match &*self.user.lock().unwrap() {
            Some((known, user)) if *known == print => format!("user:{user}"),
            _ => format!("key:{print:x}"),
        }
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

    /// One GraphQL request, unless Linear asked this user to wait: what Linear answered, or how the
    /// request failed, with the key taken out of every word. A rate limit sets the wait. Every request
    /// goes through here, so a closed source asks nothing more, whichever page is next.
    fn send(&self, key: &str, query: &str, variables: Value) -> Result<Answer, CallError> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CallError::NotSent(CLOSED.into()));
        }
        let who = self.who(key);
        if let Some(left) = self.limiter.wait(&who) {
            return Err(CallError::Waiting(left));
        }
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
        let status = response.status().as_u16();
        let asked = asked_wait(response.headers());
        let body: Option<Value> = response.json().ok();
        let code = body
            .as_ref()
            .and_then(|body| body["errors"][0]["extensions"]["code"].as_str());
        if status == 429 || code == Some("RATELIMITED") {
            let wait = self.limiter.limited(&who, asked);
            return Err(CallError::Refused {
                code: "RATELIMITED".into(),
                message: format!("rate limited for {} s", wait.as_secs()),
            });
        }
        if (200..300).contains(&status) {
            self.limiter.answered(&who);
        }
        Ok(Answer { status, body })
    }

    /// One GraphQL read: its `data`, or how it failed.
    fn call(&self, key: &str, query: &str, variables: Value) -> Result<Value, CallError> {
        let Answer { status, body } = self.send(key, query, variables)?;
        if status >= 500 {
            return Err(CallError::Unknown(format!("Linear failed (HTTP {status})")));
        }
        let Some(answer) = body else {
            return Err(CallError::Unknown(format!(
                "Linear's answer could not be read (HTTP {status})"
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
        if !(200..300).contains(&status) || !answer["data"].is_object() {
            return Err(CallError::Refused {
                code: String::new(),
                message: format!("HTTP {status}"),
            });
        }
        Ok(answer["data"].clone())
    }

    /// What a failed read tells the person, in Settings > Bots and the log.
    fn fetch_error(error: &CallError) -> String {
        match error {
            CallError::Refused { code, .. } if code == "AUTHENTICATION_ERROR" => {
                "Linear did not accept the API key. Set it again in Settings > Bots.".into()
            }
            CallError::Refused { message, .. } if message == "HTTP 401" => {
                "Linear did not accept the API key. Set it again in Settings > Bots.".into()
            }
            CallError::Refused { code, message } if code == "RATELIMITED" => format!(
                "Linear is limiting how often Perch asks for this user ({message}); Perch waits, then asks again."
            ),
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
        let start = Stream::at(iso_utc(SystemTime::now() - START_BACK));
        let label = settings.label.as_deref().map(str::to_lowercase);
        // A cursor read with another person's key or for another team would skip what this one
        // should see: run the query from the stored place, then start afresh when either differs. A
        // label changed in Settings restarts the issue stream now.
        let (issues_from, comments_from) = match &kept {
            Some(cursor) if cursor.label == label => {
                (cursor.issues.clone(), cursor.comments.clone())
            }
            Some(cursor) => (start.clone(), cursor.comments.clone()),
            None => (start.clone(), start.clone()),
        };
        let team = json!({"key": {"eqIgnoreCase": settings.team}});
        let mut handed = vec![json!({"assignee": {"isMe": {"eq": true}}})];
        if let Some(label) = &settings.label {
            handed.push(json!({"labels": {"some": {"name": {"eqIgnoreCase": label}}}}));
        }
        let variables = json!({
            "team": team,
            "issues": {"team": team, "updatedAt": {"gte": issues_from.since}, "or": handed},
            "comments": {
                "issue": {"team": team},
                "updatedAt": {"gte": comments_from.since},
                "user": {"isMe": {"eq": false}}
            },
            "page": PAGE,
            "issuesBefore": issues_from.page,
            "commentsBefore": comments_from.page,
            "history": HISTORY_FIRST,
        });
        let data = self
            .call(&key, POLL, variables)
            .map_err(|error| Self::fetch_error(&error))?;
        let Some(viewer) = data["viewer"]["id"].as_str() else {
            return Err("Linear did not say whose API key this is.".into());
        };
        let Some(team_id) = nodes(&data["teams"]).first().and_then(|t| t["id"].as_str()) else {
            return Err(format!(
                "Linear has no team {} that this API key can see. Check the team key in Settings > Bots.",
                settings.team
            ));
        };
        *self.user.lock().unwrap() = Some((fingerprint(&key), viewer.to_string()));
        let place = |issues: Stream, comments: Stream| {
            Some(cursor_text(&Cursor {
                viewer: viewer.to_string(),
                team: team_id.to_string(),
                label: label.clone(),
                issues,
                comments,
            }))
        };
        if kept
            .as_ref()
            .is_some_and(|cursor| cursor.viewer != viewer || cursor.team != team_id)
        {
            return Ok(Fetched {
                events: Vec::new(),
                cursor: place(start.clone(), start),
            });
        }
        let handle = data["viewer"]["displayName"].as_str().unwrap_or_default();
        let profile = data["viewer"]["url"].as_str().unwrap_or_default();
        let issues: Vec<&Value> = nodes(&data["issues"]).iter().collect();
        let comments: Vec<&Value> = nodes(&data["comments"]).iter().collect();
        let at = |node: &&Value| node["updatedAt"].as_str().unwrap_or_default().to_string();
        let (mut by_time, mut comments_by_time) = (issues.clone(), comments.clone());
        by_time.sort_by_key(at);
        comments_by_time.sort_by_key(at);
        let mut events = Vec::new();
        for issue in &by_time {
            events.extend(self.issue_event(&key, issue, viewer, settings.label.as_deref())?);
        }
        for comment in &comments_by_time {
            events.extend(comment_event(comment, viewer, handle, profile));
        }
        let end = |kind: &str| data[kind]["pageInfo"]["endCursor"].as_str();
        Ok(Fetched {
            events,
            cursor: place(
                issues_from.after(&issues, end("issues")),
                comments_from.after(&comments, end("comments")),
            ),
        })
    }

    /// The event `issue` is, when it was handed to the bot and Linear says by whom: the newest
    /// handoff in its history, read on page by page as far as needed. Not an event when the handoff's
    /// actor is not named or the history is too long to read; an error when a page cannot be read.
    fn issue_event(
        &self,
        key: &str,
        issue: &Value,
        viewer: &str,
        label: Option<&str>,
    ) -> Result<Option<Event>, String> {
        let Some(handed) = handed_over(issue, viewer, label) else {
            return Ok(None);
        };
        let mut history = issue["history"].clone();
        let mut pages = 0;
        let sender = loop {
            match handoff(nodes(&history), &handed, viewer, label) {
                Handoff::By(sender) => break Some(sender),
                Handoff::Unnamed => break None,
                Handoff::NotHere => {}
            }
            let info = &history["pageInfo"];
            match (info["hasNextPage"].as_bool(), info["endCursor"].as_str()) {
                // The whole history shows no handoff: the issue was created handed over.
                (Some(false), _) => break person(&issue["creator"]),
                (Some(true), Some(after)) if pages < HISTORY_PAGES => {
                    pages += 1;
                    let id = issue["id"].as_str().unwrap_or_default();
                    let variables = json!({"id": id, "after": after, "page": HISTORY_PAGE});
                    let data = self
                        .call(key, HISTORY, variables)
                        .map_err(|error| Self::fetch_error(&error))?;
                    history = data["issue"]["history"].clone();
                }
                _ => break None,
            }
        };
        Ok(sender.and_then(|sender| issue_event(issue, &handed, label, sender)))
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
        comment_outcome(self.send(&key, COMMENT, json!({"input": input})), &key)
    }
}

fn cursor_text(cursor: &Cursor) -> String {
    serde_json::to_string(cursor).unwrap_or_default()
}

/// What `commentCreate` came to. `Failed` only when Linear certainly made nothing: nothing was sent, it
/// refused before running (errors with no `path`, no `data`, a code it refuses before running), or a
/// well-formed `success: false`. Everything else that is not a clear `success: true` is `Unknown`.
fn comment_outcome(sent: Result<Answer, CallError>, key: &str) -> Posted {
    const UNSURE: &str = "Linear's answer did not say whether the comment was made.";
    let Answer { status, body } = match sent {
        Ok(answer) => answer,
        Err(
            error @ (CallError::NotSent(_) | CallError::Waiting(_) | CallError::Refused { .. }),
        ) => return Posted::Failed(LinearSource::fetch_error(&error)),
        Err(error) => return Posted::Unknown(error.reason()),
    };
    let Some(body) = body.filter(|_| status < 500) else {
        return Posted::Unknown(format!("{UNSURE} (HTTP {status})"));
    };
    if let Some(errors) = body["errors"].as_array().filter(|e| !e.is_empty()) {
        let before_running = body["data"].is_null()
            && errors.iter().all(|error| {
                error["path"].is_null()
                    && error["extensions"]["code"]
                        .as_str()
                        .is_some_and(|code| BEFORE_RUNNING.contains(&code))
            });
        let error = &errors[0];
        let message = error["extensions"]["userPresentableMessage"]
            .as_str()
            .or(error["message"].as_str())
            .unwrap_or("no reason given");
        let message = redact(message, key);
        return if before_running {
            let code = error["extensions"]["code"].as_str().unwrap_or_default();
            Posted::Failed(LinearSource::fetch_error(&CallError::Refused {
                code: code.into(),
                message,
            }))
        } else {
            Posted::Unknown(format!("{UNSURE} Linear said: {message}"))
        };
    }
    let made = &body["data"]["commentCreate"];
    match made["success"].as_bool() {
        Some(true) => Posted::Posted,
        Some(false) if (200..300).contains(&status) && made["comment"].is_object() => {
            Posted::Failed("Linear did not create the comment.".into())
        }
        _ => Posted::Unknown(UNSURE.into()),
    }
}

/// How an issue was handed to the bot: assigned to it, carrying its label, or both.
struct Handed {
    assigned: bool,
    labelled: bool,
}

/// Whether `labels` (a connection or a list) holds `label`, in any case.
fn has_label(labels: &Value, label: Option<&str>) -> bool {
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
}

fn handed_over(issue: &Value, viewer: &str, label: Option<&str>) -> Option<Handed> {
    let handed = Handed {
        assigned: issue["assignee"]["id"].as_str() == Some(viewer),
        labelled: has_label(&issue["labels"], label),
    };
    (handed.assigned || handed.labelled).then_some(handed)
}

/// What one page of history, newest first, says about who handed the issue over.
#[derive(Debug, PartialEq, Eq)]
enum Handoff {
    /// The newest handoff, and its actor's id and name.
    By((String, String)),
    /// The newest handoff names no actor (an automation, a deleted user): nobody is put in its place.
    Unnamed,
    /// No handoff on this page.
    NotHere,
}

fn handoff(entries: &[Value], handed: &Handed, viewer: &str, label: Option<&str>) -> Handoff {
    let Some(entry) = entries.iter().find(|entry| {
        (handed.assigned && entry["toAssigneeId"].as_str() == Some(viewer))
            || (handed.labelled && has_label(&entry["addedLabels"], label))
    }) else {
        return Handoff::NotHere;
    };
    let actor = &entry["actor"];
    let id = entry["actorId"]
        .as_str()
        .or(actor["id"].as_str())
        .filter(|id| !id.trim().is_empty());
    match id {
        Some(id) if actor["id"].as_str().is_none_or(|named| named == id) => match person(actor) {
            Some(named) => Handoff::By(named),
            None => Handoff::By((id.to_string(), id.to_string())),
        },
        _ => Handoff::Unnamed,
    }
}

/// The event an issue handed to the bot by `sender` is.
fn issue_event(
    issue: &Value,
    handed: &Handed,
    label: Option<&str>,
    sender: (String, String),
) -> Option<Event> {
    let id = issue["id"].as_str()?;
    let (sender_id, sender_name) = sender;
    let how = if handed.assigned {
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
        link: issue_link(issue),
    })
}

/// An issue's own link, when it is one on Linear.
fn issue_link(issue: &Value) -> Option<String> {
    issue["url"]
        .as_str()
        .filter(|url| url.starts_with("https://linear.app/"))
        .map(str::to_string)
}

/// The event a comment is, when someone other than the bot mentions it.
fn comment_event(comment: &Value, viewer: &str, handle: &str, profile: &str) -> Option<Event> {
    let id = comment["id"].as_str()?;
    let issue = &comment["issue"];
    let issue_id = issue["id"].as_str()?;
    let (sender_id, sender_name) = person(&comment["user"])?;
    let body = comment["body"].as_str().unwrap_or_default();
    if sender_id == viewer || !mentions(body, handle, profile) {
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
        link: issue_link(issue),
    })
}

impl Source for LinearSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CLOSED.into());
        }
        {
            let now = self.limiter.now();
            let mut last = self.last_fetch.lock().unwrap();
            if last.is_some_and(|last| now.saturating_duration_since(last) < self.min_interval) {
                return Ok(Fetched::default());
            }
            *last = Some(now);
        }
        // While Linear asks this user to wait, nothing is asked and the place is kept, quietly: the
        // read that met the limit said so.
        if let Ok(key) = self.token() {
            if self.limiter.wait(&self.who(&key)).is_some() {
                return Ok(Fetched::default());
            }
        }
        // Skipped reads above keep the last problem; a read says what is wrong now, or that nothing is.
        let read = self.read(cursor);
        *self.problem.lock().unwrap() = read.as_ref().err().cloned();
        read
    }

    fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.comment(thread_id, text, file)
    }

    fn refuse(&self, thread_id: &str, _sender_id: &str, note: &str) -> Posted {
        self.comment(thread_id, note, None)
    }

    /// No request is made after this; one in flight finishes and its outcome stands.
    fn close(&self) {
        self.closed.store(true, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests;
