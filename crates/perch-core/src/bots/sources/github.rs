//! The GitHub source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 6): a bot asked by a
//! mention on an issue or pull request, by a label put on one, or by a failed GitHub Actions run, and
//! answering with a comment. It polls the REST API from the last point it saw (no webhook, no
//! inbound port) with a fine-grained token the owner gives for the repositories they choose.
//!
//! In, per repository, at most once per [`READ_INTERVAL`]:
//! - issue and pull request comments since the newest one seen (`issues/comments?since=`), oldest
//!   first, a page per round, so a catch-up after sleep is the same query run until it is current;
//! - new issues and pull requests by number (their opening text), the issue events by id (a
//!   `labeled` with the bot's label), and failed workflow runs by id (when checks are on), each
//!   newest first and paged back to the last one seen.
//!
//! A comment or an opening text passes when it mentions the token's own login (taken out of the
//! text); a comment Perch posted carries [`MARKER`] and is never read back. A label passes whoever
//! put it on; the engine's allowlist then decides. A failed run passes only when the person who
//! started it is on the bot's list: the refusal note is a public comment, and a stranger's red CI is
//! not a question to the bot. The first read of a repository only notes where it is: nothing from
//! before the bot passes.
//!
//! The rate limit: a page that did not change is asked with its ETag and answered 304, which GitHub
//! does not count. An ETag is used only after the engine kept the cursor the read returned, so a
//! read whose events were not kept is asked again in full. A spent limit
//! (`x-ratelimit-remaining: 0`, `retry-after`) waits until GitHub says.
//!
//! Out: a post is an issue or pull request comment (`owner/name#12`) or a commit comment
//! (`owner/name@<sha>`). GitHub's API takes no file in a comment, so a file is named, not attached.
//! A post is `Failed` only when GitHub certainly made nothing; a timeout, a dropped connection or a
//! server error is `Unknown`, never repeated alone.
//!
//! The token is read from the core's secret store on each read and post, sent only in the
//! `Authorization` header, and taken out of every error text; nothing here logs.
use crate::bots::source::{Event, Fetched, Posted, Source};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const KIND: &str = "github";
/// The REST API's address; tests and probes give another (`GithubSource::new`).
pub const API: &str = "https://api.github.com";
/// The settings this source keeps beside its token (`crate::bots::validate` takes only these).
pub const CONFIG_FIELDS: &[&str] = &["repositories", "label", "checks"];
/// The most repositories one bot reads.
pub const MAX_REPOSITORIES: usize = 20;
/// The longest comment GitHub takes, in characters.
pub const COMMENT_LIMIT: usize = 65536;
/// What every comment Perch posts ends with, so a read never takes the bot's own words for a question.
pub const MARKER: &str = "<!-- posted by Perch -->";
/// How often the repositories are read; the engine asks every few seconds.
pub const READ_INTERVAL: Duration = Duration::from_secs(30);
/// How long one call may take before its outcome is unknown.
const CALL_TIMEOUT: Duration = Duration::from_secs(30);
const PAGE: usize = 100;
/// How far back a newest-first list is paged in one read.
// ponytail: past 10 pages (1000 new issues, events or failed runs between two reads) the oldest are
// skipped; a per-list "continue from" cursor would close it if a bot ever watches that busy a repository.
const MAX_PAGES: usize = 10;

/// What the bot asks this source for, read with its token on each round.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Settings {
    /// `owner/name` each.
    pub repositories: Vec<String>,
    /// The label that asks the bot, when there is one.
    pub label: Option<String>,
    /// Whether a failed workflow run asks the bot.
    pub checks: bool,
    /// The logins on the bot's list for this source.
    pub allowed: Vec<String>,
}

fn repository_ok(repo: &str) -> bool {
    let part = |text: &str, max: usize| {
        !text.is_empty()
            && text.len() <= max
            && text
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    matches!(repo.split_once('/'), Some((owner, name)) if part(owner, 39) && part(name, 100) && name != "." && name != "..")
}

/// Whether `config` is a GitHub source's settings. The refusal never repeats a value: a token
/// pasted in the wrong field stays unshown.
pub fn check_config(config: &Map<String, Value>) -> Result<(), String> {
    if let Some(repos) = config.get("repositories") {
        let Some(repos) = repos.as_array() else {
            return Err("The GitHub source's repositories are a list of owner/name.".into());
        };
        if repos.len() > MAX_REPOSITORIES {
            return Err(format!(
                "A bot reads at most {MAX_REPOSITORIES} GitHub repositories."
            ));
        }
        for (at, repo) in repos.iter().enumerate() {
            if !repo.as_str().is_some_and(repository_ok) {
                return Err(format!(
                    "GitHub repository {} is not written owner/name.",
                    at + 1
                ));
            }
        }
    }
    if let Some(label) = config.get("label") {
        let ok = label.as_str().is_some_and(|label| {
            label.chars().count() <= 50 && !label.chars().any(char::is_control)
        });
        if !ok {
            return Err("A GitHub label is one line of at most 50 characters.".into());
        }
    }
    if config
        .get("checks")
        .is_some_and(|checks| !checks.is_boolean())
    {
        return Err("The GitHub source's failed checks setting is on or off.".into());
    }
    Ok(())
}

/// The settings in a bot's GitHub source `config`, with its `allowed` logins.
pub fn settings_of(config: Option<&Value>, allowed: Vec<String>) -> Settings {
    let config = config.cloned().unwrap_or_else(|| json!({}));
    Settings {
        repositories: config["repositories"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter(|repo| repository_ok(repo))
            .map(str::to_string)
            .collect(),
        label: config["label"]
            .as_str()
            .map(str::trim)
            .filter(|label| !label.is_empty())
            .map(str::to_string),
        checks: config["checks"].as_bool().unwrap_or(false),
        allowed,
    }
}

/// Where the token comes from: the secret store in the running core, a fixed fake one in tests.
pub type TokenFn = dyn Fn() -> Result<Option<String>, String> + Send + Sync;
/// Where the settings come from: the bot's record in the running core, fixed ones in tests.
pub type SettingsFn = dyn Fn() -> Result<Settings, String> + Send + Sync;

/// Where one repository was read up to. `None`: not read yet, so the next read only notes it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct RepoCursor {
    /// The newest comment's `updated_at` (empty: there were none).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    comments: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    issue: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    event: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    run: Option<u64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    repos: BTreeMap<String, RepoCursor>,
}

/// ETags by request path. A read's new ones wait in `pending` until the engine shows it kept the
/// cursor that read returned (`returned`); only then are they used.
#[derive(Default)]
struct Tags {
    active: HashMap<String, String>,
    pending: Vec<(String, String)>,
    returned: Option<String>,
}

pub struct GithubSource {
    api: String,
    token: Box<TokenFn>,
    settings: Box<SettingsFn>,
    http: OnceLock<Result<reqwest::blocking::Client, String>>,
    timeout: Duration,
    interval: Duration,
    /// The token's own login, by a hash of the token it was asked with.
    login: Mutex<Option<(u64, String)>>,
    tags: Mutex<Tags>,
    next_read: Mutex<Option<Instant>>,
    problem: Mutex<Option<String>>,
}

/// How an API call ended.
#[derive(Debug)]
enum CallError {
    /// Nothing reached GitHub.
    NotSent(String),
    /// GitHub answered and refused: nothing was made.
    Refused { status: u16, message: String },
    /// The rate limit is spent: nothing was made; ask again after this long.
    Limited(Duration),
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Refused { status, message } => format!("GitHub refused it ({status}: {message})"),
            Self::Limited(wait) => format!(
                "GitHub's rate limit for this token is spent; Perch asks again in {} min.",
                wait.as_secs().div_ceil(60).max(1)
            ),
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

fn hash_of(text: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    text.hash(&mut hasher);
    hasher.finish()
}

/// `text` without `@login` (any case) when it mentions it: the text left, else `None`.
fn without_mention(text: &str, login: &str) -> Option<String> {
    if login.is_empty() {
        return None;
    }
    let handle = format!("@{}", login.to_ascii_lowercase());
    let lower = text.to_ascii_lowercase();
    let login_char = |c: char| c.is_ascii_alphanumeric() || c == '-';
    let mut from = 0;
    while let Some(found) = lower[from..].find(&handle) {
        let at = from + found;
        let end = at + handle.len();
        let before = lower[..at].chars().next_back();
        let after = lower[end..].chars().next();
        if !before.is_some_and(|c| login_char(c) || c == '@') && !after.is_some_and(login_char) {
            return Some(
                format!("{}{}", &text[..at], &text[end..])
                    .trim()
                    .to_string(),
            );
        }
        from = end;
    }
    None
}

/// A reply's place: an issue or pull request, or a commit.
#[derive(Debug, PartialEq, Eq)]
enum Thread<'a> {
    Issue { repo: &'a str, number: u64 },
    Commit { repo: &'a str, sha: &'a str },
}

fn parse_thread(thread: &str) -> Option<Thread<'_>> {
    if let Some((repo, number)) = thread.split_once('#') {
        let number = number.parse().ok()?;
        return repository_ok(repo).then_some(Thread::Issue { repo, number });
    }
    let (repo, sha) = thread.split_once('@')?;
    (repository_ok(repo) && !sha.is_empty() && sha.chars().all(|c| c.is_ascii_hexdigit()))
        .then_some(Thread::Commit { repo, sha })
}

/// How the bot's lead names a job's worktree for this thread: a branch named for the issue.
fn job_hint(repo: &str, tail: &str) -> String {
    let name = repo.rsplit('/').next().unwrap_or(repo);
    format!(
        "\n\nFor a job on this, start it with `perch spawn --name gh-{name}-{tail}` so its worktree's branch is named for it."
    )
}

/// A person's login: `None` for an app's bot account.
fn login_of(user: &Value) -> Option<&str> {
    if user["type"].as_str() == Some("Bot") {
        return None;
    }
    user["login"].as_str()
}

fn comment_event(repo: &str, comment: &Value, login: &str) -> Option<Event> {
    let body = comment["body"].as_str()?;
    if body.contains(MARKER) {
        return None;
    }
    let sender = login_of(&comment["user"])?;
    let text = without_mention(body, login)?;
    let number: u64 = comment["issue_url"]
        .as_str()?
        .rsplit('/')
        .next()?
        .parse()
        .ok()?;
    let url = comment["html_url"].as_str().unwrap_or_default();
    Some(Event {
        link: None,
        event_id: format!("{repo}:comment:{}", comment["id"].as_u64()?),
        thread_id: format!("{repo}#{number}"),
        sender_id: sender.into(),
        sender_name: sender.into(),
        text: format!(
            "{text}\n\n(A comment on {repo}#{number}: {url}){}",
            job_hint(repo, &number.to_string())
        ),
    })
}

fn kind_of(issue: &Value) -> &'static str {
    if issue.get("pull_request").is_some() {
        "pull request"
    } else {
        "issue"
    }
}

fn issue_event(repo: &str, issue: &Value, login: &str) -> Option<Event> {
    let sender = login_of(&issue["user"])?;
    let body = issue["body"].as_str().unwrap_or_default();
    if body.contains(MARKER) {
        return None;
    }
    let text = without_mention(body, login)?;
    let title = issue["title"].as_str().unwrap_or_default();
    let number = issue["number"].as_u64()?;
    let url = issue["html_url"].as_str().unwrap_or_default();
    Some(Event {
        link: None,
        event_id: format!("{repo}:issue:{number}"),
        thread_id: format!("{repo}#{number}"),
        sender_id: sender.into(),
        sender_name: sender.into(),
        text: format!(
            "{title}\n\n{text}\n\n(A new {} {repo}#{number}: {url}){}",
            kind_of(issue),
            job_hint(repo, &number.to_string())
        ),
    })
}

fn label_event(repo: &str, event: &Value, label: &str) -> Option<Event> {
    let named = event["label"]["name"]
        .as_str()
        .is_some_and(|name| name.eq_ignore_ascii_case(label));
    if event["event"].as_str() != Some("labeled") || !named {
        return None;
    }
    let sender = login_of(&event["actor"])?;
    let issue = &event["issue"];
    let number = issue["number"].as_u64()?;
    let title = issue["title"].as_str().unwrap_or_default();
    let body = issue["body"].as_str().unwrap_or_default().trim();
    let url = issue["html_url"].as_str().unwrap_or_default();
    let body = if body.is_empty() {
        String::new()
    } else {
        format!("\n\n{body}")
    };
    Some(Event {
        link: None,
        event_id: format!("{repo}:event:{}", event["id"].as_u64()?),
        thread_id: format!("{repo}#{number}"),
        sender_id: sender.into(),
        sender_name: sender.into(),
        text: format!(
            "Labelled \"{label}\": {title}{body}\n\n(The {} {repo}#{number}: {url}){}",
            kind_of(issue),
            job_hint(repo, &number.to_string())
        ),
    })
}

fn run_event(repo: &str, run: &Value, allowed: &[String]) -> Option<Event> {
    let actor = if run["triggering_actor"].is_object() {
        &run["triggering_actor"]
    } else {
        &run["actor"]
    };
    let sender = login_of(actor)?;
    if !allowed.iter().any(|login| login == sender) {
        return None;
    }
    let sha = run["head_sha"].as_str()?;
    let (thread_id, tail) = match run["pull_requests"][0]["number"].as_u64() {
        Some(number) => (format!("{repo}#{number}"), number.to_string()),
        None => (format!("{repo}@{sha}"), sha.chars().take(7).collect()),
    };
    let name = run["name"].as_str().unwrap_or("A workflow");
    let branch = run["head_branch"].as_str().unwrap_or_default();
    let url = run["html_url"].as_str().unwrap_or_default();
    Some(Event {
        link: None,
        event_id: format!("{repo}:run:{}", run["id"].as_u64()?),
        thread_id,
        sender_id: sender.into(),
        sender_name: sender.into(),
        text: format!(
            "Check failed: {name} on {branch} in {repo}.\n\n({url}){}",
            job_hint(repo, &tail)
        ),
    })
}

/// How long the response's rate-limit headers say to wait, when the limit is spent.
fn limit_wait(headers: &reqwest::header::HeaderMap) -> Option<Duration> {
    let header = |name: &str| headers.get(name)?.to_str().ok()?.trim().parse::<u64>().ok();
    if let Some(seconds) = header("retry-after") {
        return Some(Duration::from_secs(seconds.max(1)));
    }
    if header("x-ratelimit-remaining") != Some(0) {
        return None;
    }
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    Some(Duration::from_secs(
        header("x-ratelimit-reset")?.saturating_sub(now).max(1),
    ))
}

impl GithubSource {
    /// A source that calls `api` (`API`, or a mock server) with the token and settings given.
    pub fn new(api: impl Into<String>, token: Box<TokenFn>, settings: Box<SettingsFn>) -> Self {
        Self {
            api: api.into().trim_end_matches('/').to_string(),
            token,
            settings,
            http: OnceLock::new(),
            timeout: CALL_TIMEOUT,
            interval: READ_INTERVAL,
            login: Mutex::new(None),
            tags: Mutex::new(Tags::default()),
            next_read: Mutex::new(None),
            problem: Mutex::new(None),
        }
    }

    /// The source of bot `bot_id`: its token read from `secrets`, its repositories, label and list
    /// from its record in `db`, on each round, so a change in Settings applies at the next one.
    pub fn for_bot(
        secrets: Arc<crate::secrets::SecretStore>,
        db: Arc<crate::db::HistoryDb>,
        bot_id: &str,
    ) -> Self {
        let account = crate::secrets::account(bot_id, KIND, "token");
        let bot_id = bot_id.to_string();
        Self::new(
            API,
            Box::new(move || {
                secrets
                    .get(&account)
                    .map_err(|error| format!("Perch could not read the GitHub token: {error}"))
            }),
            Box::new(move || {
                let bot = db
                    .bot(&bot_id)
                    .map_err(|error| error.to_string())?
                    .ok_or("the bot no longer exists")?
                    .bot;
                let config = bot.sources.iter().find(|source| source.kind == KIND);
                let allowed = bot
                    .allowlist
                    .iter()
                    .filter(|entry| entry.source == KIND)
                    .map(|entry| entry.user_id.clone())
                    .collect();
                Ok(settings_of(
                    config.and_then(|source| source.config.as_ref()),
                    allowed,
                ))
            }),
        )
    }

    #[cfg(test)]
    fn with_timing(mut self, timeout: Duration, interval: Duration) -> Self {
        self.timeout = timeout;
        self.interval = interval;
        self
    }

    /// What the last read found wrong (a refused token, a repository the token cannot see, a spent
    /// rate limit), for Settings > Bots; `None` when it worked.
    // TODO(bots-merge): this is `Source::problem` once the Telegram connector's trait method lands;
    // move it into the impl below.
    #[allow(dead_code)]
    pub fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }

    fn token(&self) -> Result<String, String> {
        match (self.token)()? {
            Some(token) if !token.trim().is_empty() => Ok(token.trim().to_string()),
            _ => Err("No GitHub token is set. Add it in Settings > Bots.".into()),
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
                    .user_agent("perch-bots")
                    .connect_timeout(Duration::from_secs(10))
                    .timeout(self.timeout)
                    .build()
                    .map_err(|error| {
                        format!(
                            "Perch could not set up its GitHub client: {}",
                            error.without_url()
                        )
                    })
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// One call: `Ok(None)` when a conditional GET came back unchanged (304), else the answer, or
    /// how it failed, with the token taken out of every word. A conditional GET's new ETag goes in
    /// `tags`.
    fn call(
        &self,
        token: &str,
        method: reqwest::Method,
        path: &str,
        body: Option<&Value>,
        tags: Option<&mut Vec<(String, String)>>,
    ) -> Result<Option<Value>, CallError> {
        let http = self.http().map_err(CallError::NotSent)?;
        let mut request = http
            .request(method, format!("{}{path}", self.api))
            .bearer_auth(token)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if tags.is_some() {
            if let Some(tag) = self.tags.lock().unwrap().active.get(path) {
                request = request.header("If-None-Match", tag);
            }
        }
        if let Some(body) = body {
            request = request.json(body);
        }
        let response = request.send().map_err(|error| {
            let not_sent = error.is_connect() || error.is_builder();
            let reason = redact(&error.without_url().to_string(), token);
            if not_sent {
                CallError::NotSent(format!("Perch could not reach GitHub: {reason}"))
            } else {
                CallError::Unknown(format!("GitHub did not answer in time: {reason}"))
            }
        })?;
        let status = response.status();
        if status == reqwest::StatusCode::NOT_MODIFIED {
            return Ok(None);
        }
        let headers = response.headers().clone();
        if matches!(status.as_u16(), 403 | 429) {
            if let Some(wait) = limit_wait(&headers) {
                return Err(CallError::Limited(wait));
            }
        }
        let answer: Option<Value> = response.json().ok();
        if status.is_server_error() {
            return Err(CallError::Unknown(format!(
                "GitHub failed (HTTP {})",
                status.as_u16()
            )));
        }
        if !status.is_success() {
            let message = answer
                .as_ref()
                .and_then(|answer| answer["message"].as_str())
                .unwrap_or("no reason given");
            return Err(CallError::Refused {
                status: status.as_u16(),
                message: redact(message, token),
            });
        }
        let Some(answer) = answer else {
            return Err(CallError::Unknown(format!(
                "GitHub's answer could not be read (HTTP {})",
                status.as_u16()
            )));
        };
        let etag = headers.get("etag").and_then(|tag| tag.to_str().ok());
        if let (Some(tags), Some(tag)) = (tags, etag) {
            tags.push((path.to_string(), tag.to_string()));
        }
        Ok(Some(answer))
    }

    /// A GET of a list, asked with its ETag when `conditional`: `None` when unchanged.
    fn list(
        &self,
        token: &str,
        path: &str,
        conditional: bool,
        tags: &mut Vec<(String, String)>,
    ) -> Result<Option<Vec<Value>>, CallError> {
        let answer = self.call(
            token,
            reqwest::Method::GET,
            path,
            None,
            conditional.then_some(tags),
        )?;
        let Some(answer) = answer else {
            return Ok(None);
        };
        // The workflow runs list is wrapped; the others are bare lists.
        let items = answer.get("workflow_runs").unwrap_or(&answer);
        items
            .as_array()
            .cloned()
            .map(Some)
            .ok_or_else(|| CallError::Unknown("GitHub's answer was not a list".into()))
    }

    /// The items of the newest-first list at `path` past `last` (by `id_of`), oldest first, and the
    /// newest id seen. With no `last` (the first read) nothing is new: only the newest id is noted.
    fn newer(
        &self,
        token: &str,
        path: &str,
        last: Option<u64>,
        id_of: fn(&Value) -> Option<u64>,
        tags: &mut Vec<(String, String)>,
    ) -> Result<(Vec<Value>, u64), CallError> {
        let mut found = Vec::new();
        let mut top = last.unwrap_or(0);
        for page in 1..=MAX_PAGES {
            let path = format!("{path}&per_page={PAGE}&page={page}");
            let Some(items) = self.list(token, &path, page == 1, tags)? else {
                break;
            };
            let mut reached = items.len() < PAGE;
            for item in items {
                let Some(id) = id_of(&item) else { continue };
                top = top.max(id);
                match last {
                    Some(last) if id <= last => reached = true,
                    Some(_) => found.push(item),
                    None => {}
                }
            }
            if last.is_none() || reached {
                break;
            }
        }
        found.reverse();
        Ok((found, top))
    }

    /// The token's own login, asked once per token.
    fn login(&self, token: &str) -> Result<String, CallError> {
        let hash = hash_of(token);
        if let Some((kept, login)) = self.login.lock().unwrap().as_ref() {
            if *kept == hash {
                return Ok(login.clone());
            }
        }
        let user = self
            .call(token, reqwest::Method::GET, "/user", None, None)?
            .unwrap_or_default();
        let login = user["login"].as_str().unwrap_or_default().to_string();
        *self.login.lock().unwrap() = Some((hash, login.clone()));
        Ok(login)
    }

    /// One repository's new events and where it is read up to now.
    fn read_repo(
        &self,
        token: &str,
        login: &str,
        repo: &str,
        settings: &Settings,
        kept: &RepoCursor,
        tags: &mut Vec<(String, String)>,
    ) -> Result<(Vec<Event>, RepoCursor), CallError> {
        let mut next = kept.clone();
        let mut events = Vec::new();
        let base = format!("/repos/{repo}");
        match &kept.comments {
            None => {
                let path = format!("{base}/issues/comments?sort=updated&direction=desc&per_page=1");
                let newest = self.list(token, &path, false, tags)?.unwrap_or_default();
                let since = newest
                    .first()
                    .and_then(|comment| comment["updated_at"].as_str());
                next.comments = Some(since.unwrap_or_default().to_string());
            }
            Some(since) => {
                let since_query = if since.is_empty() {
                    String::new()
                } else {
                    format!("&since={since}")
                };
                // ponytail: one page per read; more than 100 comments with one `updated_at` would hold
                // the read there. Paging within a timestamp would close it.
                let path = format!(
                    "{base}/issues/comments?sort=updated&direction=asc&per_page={PAGE}{since_query}"
                );
                for comment in self.list(token, &path, true, tags)?.unwrap_or_default() {
                    if let Some(updated) = comment["updated_at"].as_str() {
                        if next.comments.as_deref().is_none_or(|kept| updated > kept) {
                            next.comments = Some(updated.to_string());
                        }
                    }
                    events.extend(comment_event(repo, &comment, login));
                }
            }
        }
        let (issues, top) = self.newer(
            token,
            &format!("{base}/issues?state=all&sort=created&direction=desc"),
            kept.issue,
            |issue| issue["number"].as_u64(),
            tags,
        )?;
        next.issue = Some(top);
        events.extend(
            issues
                .iter()
                .filter_map(|issue| issue_event(repo, issue, login)),
        );
        if let Some(label) = &settings.label {
            let (found, top) = self.newer(
                token,
                &format!("{base}/issues/events?"),
                kept.event,
                |event| event["id"].as_u64(),
                tags,
            )?;
            next.event = Some(top);
            events.extend(
                found
                    .iter()
                    .filter_map(|event| label_event(repo, event, label)),
            );
        }
        if settings.checks {
            let (found, top) = self.newer(
                token,
                &format!("{base}/actions/runs?status=failure"),
                kept.run,
                |run| run["id"].as_u64(),
                tags,
            )?;
            next.run = Some(top);
            events.extend(
                found
                    .iter()
                    .filter_map(|run| run_event(repo, run, &settings.allowed)),
            );
        }
        Ok((events, next))
    }

    /// What a failed read tells the person, in Settings and the log.
    fn read_error(error: &CallError) -> String {
        match error {
            CallError::Refused { status: 401, .. } => {
                "GitHub did not accept the token. Set it again in Settings > Bots.".into()
            }
            other => other.reason(),
        }
    }

    fn read(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let waiting = self
            .next_read
            .lock()
            .unwrap()
            .is_some_and(|at| Instant::now() < at);
        if waiting {
            return Ok(Fetched::default());
        }
        // The ETags of the last read count only once the engine kept the cursor it returned.
        {
            let mut tags = self.tags.lock().unwrap();
            let pending = std::mem::take(&mut tags.pending);
            if tags.returned.is_some() && tags.returned.as_deref() == cursor {
                tags.active.extend(pending);
            } else {
                tags.active.clear();
            }
            tags.returned = None;
        }
        let mut wait = self.interval;
        let read = self.read_all(cursor, &mut wait);
        *self.next_read.lock().unwrap() = Some(Instant::now() + wait);
        read
    }

    fn read_all(&self, cursor: Option<&str>, wait: &mut Duration) -> Result<Fetched, String> {
        let settings = (self.settings)()?;
        if settings.repositories.is_empty() {
            return Err("Choose the GitHub repositories this bot reads in Settings > Bots.".into());
        }
        let token = self.token()?;
        let mut state: Cursor = match cursor {
            Some(cursor) => serde_json::from_str(cursor)
                .map_err(|_| "Perch cannot read its GitHub cursor".to_string())?,
            None => Cursor::default(),
        };
        let failed = |error: CallError, wait: &mut Duration| {
            if let CallError::Limited(limit) = &error {
                *wait = (*limit).max(*wait);
            }
            Self::read_error(&error)
        };
        let login = self.login(&token).map_err(|error| failed(error, wait))?;
        let mut events = Vec::new();
        let mut problems = Vec::new();
        let mut kept_tags = Vec::new();
        state
            .repos
            .retain(|repo, _| settings.repositories.contains(repo));
        for repo in &settings.repositories {
            let kept = state.repos.get(repo).cloned().unwrap_or_default();
            let mut tags = Vec::new();
            match self.read_repo(&token, &login, repo, &settings, &kept, &mut tags) {
                Ok((found, next)) => {
                    events.extend(found);
                    state.repos.insert(repo.clone(), next);
                    kept_tags.extend(tags);
                }
                // One repository the token cannot see does not stop the others.
                Err(CallError::Refused {
                    status: 403 | 404, ..
                }) => problems.push(format!(
                    "GitHub does not let this token read {repo}. Give the token access to it (Issues, Pull requests and Actions)."
                )),
                Err(error) => return Err(failed(error, wait)),
            }
        }
        let cursor = serde_json::to_string(&state).unwrap_or_default();
        {
            let mut tags = self.tags.lock().unwrap();
            tags.pending = kept_tags;
            tags.returned = Some(cursor.clone());
        }
        *self.problem.lock().unwrap() = (!problems.is_empty()).then(|| problems.join(" "));
        Ok(Fetched {
            events,
            cursor: Some(cursor),
        })
    }

    fn comment(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        let Some(thread) = parse_thread(thread_id) else {
            return Posted::Failed(format!("{thread_id:?} is not a GitHub issue or commit"));
        };
        let token = match self.token() {
            Ok(token) => token,
            Err(reason) => return Posted::Failed(reason),
        };
        let mut body = text.trim().to_string();
        if let Some(name) = file.and_then(Path::file_name) {
            body.push_str(&format!(
                "\n\n(Perch did not attach {}: GitHub comments take no files.)",
                name.to_string_lossy()
            ));
        }
        if body.trim().is_empty() {
            return Posted::Failed("There was nothing to post.".into());
        }
        let room = COMMENT_LIMIT - MARKER.chars().count() - 2;
        if body.chars().count() > room {
            body = body.chars().take(room - 1).collect::<String>() + "…";
        }
        body.push_str("\n\n");
        body.push_str(MARKER);
        let path = match thread {
            Thread::Issue { repo, number } => format!("/repos/{repo}/issues/{number}/comments"),
            Thread::Commit { repo, sha } => format!("/repos/{repo}/commits/{sha}/comments"),
        };
        let made = self.call(
            &token,
            reqwest::Method::POST,
            &path,
            Some(&json!({ "body": body })),
            None,
        );
        match made {
            Ok(_) => Posted::Posted,
            Err(error @ CallError::Unknown(_)) => Posted::Unknown(error.reason()),
            Err(error) => Posted::Failed(error.reason()),
        }
    }
}

impl Source for GithubSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let read = self.read(cursor);
        if let Err(error) = &read {
            *self.problem.lock().unwrap() = Some(error.clone());
        }
        read
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.comment(thread_id, text, file)
    }

    /// GitHub has no private message: the note is a comment where they wrote, so it stays short.
    fn refuse(&self, thread_id: &str, _sender_id: &str, note: &str) -> Posted {
        self.comment(thread_id, note, None)
    }
}

#[cfg(test)]
mod tests;
