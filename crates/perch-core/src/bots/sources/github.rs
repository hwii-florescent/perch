//! The GitHub source (docs/DECISIONS.md "2026-11-22 — Perch bots", plan phase 6): a bot asked by a
//! mention on an issue or pull request, by a label put on one, or by a failed GitHub Actions run, and
//! answering with a comment. It polls the REST API from the last point it saw (no webhook, no
//! inbound port) with a fine-grained token the owner gives for the repositories they choose.
//!
//! In, per repository (named in lower case: GitHub's names do not tell case apart), at most once per
//! [`READ_INTERVAL`]:
//! - issue and pull request comments since the boundary (`issues/comments?since=`), oldest first.
//!   GitHub's `since` includes the boundary's own time, so the boundary is that time and the ids
//!   already seen at it; a read pages on while pages are full, so comments sharing one time across
//!   pages are all read. The first read takes the newest time and every comment at it as the
//!   boundary, so nothing from before the bot passes;
//! - new issues and pull requests by number (their opening text) and the issue events by id (a
//!   `labeled` with the bot's label), newest first and paged back to the last one seen;
//! - failed workflow runs (when checks are on) created in the last [`RUN_WINDOW`], each failing
//!   attempt once (`<run id>:<attempt>`): a slow run that fails after a newer one is still seen, and a
//!   rerun that fails again is a new job.
//!
//! Who asked is GitHub's numeric account id (a login can be renamed and taken by someone else); the
//! login is only shown. Settings takes logins: the core looks each new one up when the bot is saved
//! ([`resolve_allowlist`]). A comment or an opening text passes when it mentions the token's own login
//! (taken out of the text); a comment Perch posted carries [`MARKER`] and is never read back. A label
//! passes whoever put it on; the engine's allowlist then decides. A failed run passes only when the
//! person who started that attempt (`triggering_actor`) is on the bot's list: the refusal note is a
//! public comment, and a stranger's red CI is not a question to the bot. A pull request's run is
//! answered on its one pull request in the watched repository, a push's (or a schedule's or a manual
//! run's) on its commit; a run Perch cannot place says so and posts nothing.
//!
//! The rate limit: a page that did not change is asked with its ETag and answered 304, which GitHub
//! does not count. A read's ETags are used only once the engine says it kept that read's cursor
//! (`Source::committed`), so a read whose events were not kept is asked again in full. A spent
//! limit (`x-ratelimit-remaining: 0`, `retry-after`) waits until GitHub says; a secondary limit with
//! neither (a 403 that says so, or a 429) waits a minute, longer each time it repeats. Reads and new
//! posts both wait; a post refused by the limit is not tried again by Perch.
//!
//! Out: a post is an issue or pull request comment (`owner/name#12`) or a commit comment
//! (`owner/name@<sha>`). GitHub's API takes no file in a comment, so a file is named, not attached.
//! A write never follows a redirect, and is `Posted` only on a 201 that names the new comment. A post
//! is `Failed` only when GitHub certainly made nothing (a refusal, a redirect); a timeout, a dropped
//! connection, a server error or any other answer is `Unknown`, never repeated alone.
//!
//! The token is read from the core's secret store on each read and post, sent only in the
//! `Authorization` header, and taken out of every error text; nothing here logs.
use crate::bots::source::{Event, Fetched, Posted, Source};
use crate::protocol::BotAllowEntry;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const KIND: &str = "github";
/// The REST API's address; tests and probes give another (`GithubSource::new`).
pub const API: &str = "https://api.github.com";
/// Why a closed source asks nothing.
const CLOSED: &str = "This GitHub connection was closed (its token changed or was cleared, or its bot or source was removed), so Perch did not ask GitHub.";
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
/// How far one list is paged in one read.
// ponytail: past 10 pages (1000 new issues, events or failed runs between two reads) the oldest are
// skipped; a per-list "continue from" cursor would close it if a bot ever watches that busy a repository.
// Comments sharing one time do go on from the last page at the next read.
const MAX_PAGES: usize = 10;
/// How far back failed runs are looked at on each read.
// ponytail: a run that fails more than 3 days after it was created (a long queue, or a rerun of an older
// run) is not seen; following each run until it completes would close it.
const RUN_WINDOW: Duration = Duration::from_secs(72 * 3600);
/// The least wait after a secondary rate limit that names no time, doubled each time it comes again.
const SECONDARY_WAIT: Duration = Duration::from_secs(60);
const MAX_BACKOFF: Duration = Duration::from_secs(15 * 60);
/// The events whose run belongs to a pull request.
const PULL_EVENTS: &[&str] = &[
    "pull_request",
    "pull_request_target",
    "pull_request_review",
    "pull_request_review_comment",
];
/// The events whose run is about one commit, so it is answered on that commit.
const COMMIT_EVENTS: &[&str] = &["push", "schedule", "workflow_dispatch"];
/// How GitHub's tokens begin (personal, OAuth, user-to-server, server-to-server, refresh, fine-grained).
const TOKEN_PREFIXES: &[&str] = &["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_"];

/// What the bot asks this source for, read with its token on each round.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Settings {
    /// `owner/name` each, in lower case, each once.
    pub repositories: Vec<String>,
    /// The label that asks the bot, when there is one.
    pub label: Option<String>,
    /// Whether a failed workflow run asks the bot.
    pub checks: bool,
    /// The GitHub account ids on the bot's list for this source.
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

/// The repositories as Perch keys them: in lower case (GitHub's names do not tell case apart), each once.
fn canonical(repos: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut kept: Vec<String> = Vec::new();
    for repo in repos {
        let repo = repo.to_ascii_lowercase();
        if !kept.contains(&repo) {
            kept.push(repo);
        }
    }
    kept
}

/// Whether `text` has a word shaped like one of GitHub's tokens.
fn looks_like_token(text: &str) -> bool {
    text.split(char::is_whitespace).any(|word| {
        TOKEN_PREFIXES
            .iter()
            .any(|prefix| word.starts_with(prefix) && word.len() >= prefix.len() + 20)
    })
}

/// Whether `login` is written as a GitHub login: letters, digits and hyphens, at most 39.
fn login_ok(login: &str) -> bool {
    !login.is_empty()
        && login.len() <= 39
        && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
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
        if label.as_str().is_some_and(looks_like_token) {
            return Err(
                "That GitHub label looks like a token. Tokens go in the token field, which Perch keeps in its secret store."
                    .into(),
            );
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

/// The settings in a bot's GitHub source `config`, with the account ids `allowed`.
pub fn settings_of(config: Option<&Value>, allowed: Vec<String>) -> Settings {
    let config = config.cloned().unwrap_or_else(|| json!({}));
    Settings {
        repositories: canonical(
            config["repositories"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .filter(|repo| repository_ok(repo))
                .map(str::to_string),
        ),
        label: config["label"]
            .as_str()
            .map(str::trim)
            .filter(|label| !label.is_empty())
            .map(str::to_string),
        checks: config["checks"].as_bool().unwrap_or(false),
        allowed,
    }
}

/// Whether `entry` names a GitHub account by its id: kept with the login it had when it was added.
/// An entry kept by login alone (saved before Perch kept ids) names no one: a login can be renamed and
/// taken by someone else.
pub fn by_id(entry: &BotAllowEntry) -> bool {
    entry.name.is_some() && entry.user_id.chars().all(|c| c.is_ascii_digit())
}

/// The bot's list as it is kept, its GitHub entries by account id. An entry already kept by its id
/// stays; an entry kept by login alone (`kept` has it the same) stays as it was, matching no one,
/// and is never looked up again on its own (Settings says to add it again); any other GitHub entry is a
/// login typed in Settings, looked up now with `lookup` (its id and its login as GitHub spells it).
pub fn resolve_allowlist(
    kept: &[BotAllowEntry],
    entries: Vec<BotAllowEntry>,
    mut lookup: impl FnMut(&str) -> Result<(u64, String), String>,
) -> Result<Vec<BotAllowEntry>, String> {
    let mut resolved: Vec<BotAllowEntry> = Vec::new();
    for entry in entries {
        let entry = if entry.source != KIND || by_id(&entry) || kept.contains(&entry) {
            entry
        } else if entry.name.is_some() {
            return Err("A GitHub account on the list is kept by its number.".into());
        } else if !login_ok(&entry.user_id) {
            return Err(
                "A GitHub login is letters, digits and hyphens, at most 39 characters.".into(),
            );
        } else {
            let (id, login) = lookup(&entry.user_id)?;
            BotAllowEntry {
                source: KIND.into(),
                user_id: id.to_string(),
                name: Some(login),
            }
        };
        if !resolved
            .iter()
            .any(|kept| kept.source == entry.source && kept.user_id == entry.user_id)
        {
            resolved.push(entry);
        }
    }
    Ok(resolved)
}

/// The account id and login GitHub has for the person `login`, asked at `api` with `token`.
pub fn lookup_login(api: &str, token: &str, login: &str) -> Result<(u64, String), String> {
    let given = token.to_string();
    let source = GithubSource::new(
        api,
        Box::new(move || Ok(Some(given.clone()))),
        Box::new(|| Ok(Settings::default())),
    );
    let token = source.token()?;
    let unreadable = || format!("GitHub's answer about {login} could not be read.");
    match source.get(&token, &format!("/users/{login}"), false, &mut Vec::new()) {
        Ok(Some(user)) => {
            if user["type"].as_str() != Some("User") {
                return Err(format!("{login} is not a person's GitHub account."));
            }
            match (user["id"].as_u64(), user["login"].as_str()) {
                (Some(id), Some(name)) => Ok((id, name.to_string())),
                _ => Err(unreadable()),
            }
        }
        Ok(None) => Err(unreadable()),
        Err(CallError::Refused { status: 404, .. }) => {
            Err(format!("GitHub has no account {login}."))
        }
        Err(error) => Err(format!(
            "Perch could not look up the GitHub login {login}: {}",
            GithubSource::read_error(&error)
        )),
    }
}

/// Where the token comes from: the secret store in the running core, a fixed fake one in tests.
pub type TokenFn = dyn Fn() -> Result<Option<String>, String> + Send + Sync;
/// Where the settings come from: the bot's record in the running core, fixed ones in tests.
pub type SettingsFn = dyn Fn() -> Result<Settings, String> + Send + Sync;

/// Where one repository's comments were read up to: the newest `updated_at` seen (empty: there were
/// none), and the ids seen at exactly that time, which GitHub's `since` still returns.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct CommentCursor {
    since: String,
    #[serde(default)]
    ids: Vec<u64>,
    /// The page the next read starts from (asked again, in case a comment moved) when the last read
    /// stopped at its page limit inside comments sharing the boundary's time; 0 for the first.
    #[serde(default, skip_serializing_if = "is_zero")]
    page: usize,
}

fn is_zero(page: &usize) -> bool {
    *page == 0
}

/// The failing attempts already seen in the run window, `<run id>:<attempt>`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct RunCursor {
    #[serde(default)]
    seen: Vec<String>,
}

/// Where one repository was read up to. A list with `None` was not read yet, so the next read only
/// notes where it is.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct RepoCursor {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    comments: Option<CommentCursor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    issue: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    event: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    runs: Option<RunCursor>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Cursor {
    repos: BTreeMap<String, RepoCursor>,
}

/// ETags by request path. A read's new ones wait in `pending` with the cursor it returned until the
/// engine says it kept that cursor; only then are they used.
#[derive(Default)]
struct Tags {
    active: HashMap<String, String>,
    pending: Option<(String, Vec<(String, String)>)>,
}

/// The wait GitHub's limits asked for, shared by reads and posts.
#[derive(Default)]
struct Cooldown {
    until: Option<Instant>,
    /// Secondary limits with no time named, one after another.
    strikes: u32,
}

pub struct GithubSource {
    api: String,
    token: Box<TokenFn>,
    settings: Box<SettingsFn>,
    /// Reads (which follow a moved repository's redirect) and writes (which never follow one).
    http: OnceLock<Result<(reqwest::blocking::Client, reqwest::blocking::Client), String>>,
    timeout: Duration,
    interval: Duration,
    /// The token's own login, by a hash of the token it was asked with.
    login: Mutex<Option<(u64, String)>>,
    tags: Mutex<Tags>,
    next_read: Mutex<Option<Instant>>,
    cooldown: Mutex<Cooldown>,
    problem: Mutex<Option<String>>,
    /// Set by `close`: no request is made after it.
    closed: AtomicBool,
}

/// How an API call ended, when it did not end in an answer.
#[derive(Debug)]
enum CallError {
    /// Nothing reached GitHub.
    NotSent(String),
    /// GitHub answered and refused: nothing was made.
    Refused { status: u16, message: String },
    /// A rate limit: nothing was made; ask again after this long.
    Limited(Duration),
    /// It may have been done: a timeout, a dropped connection, a server error, an unreadable answer.
    Unknown(String),
}

fn minutes(wait: Duration) -> u64 {
    wait.as_secs().div_ceil(60).max(1)
}

impl CallError {
    fn reason(&self) -> String {
        match self {
            Self::NotSent(reason) | Self::Unknown(reason) => reason.clone(),
            Self::Refused { status, message } => format!("GitHub refused it ({status}: {message})"),
            Self::Limited(wait) => format!(
                "GitHub's rate limit for this token is spent; Perch asks again in {} min.",
                minutes(*wait)
            ),
        }
    }
}

/// A call GitHub answered without refusing: its status, its body when it was JSON, its ETag.
struct Answer {
    status: u16,
    body: Option<Value>,
    etag: Option<String>,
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

/// `text` as one query value.
fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// `secs` since 1970 as GitHub writes a time (UTC, to the second).
fn utc_time(secs: u64) -> String {
    // Howard Hinnant's days-to-civil.
    let days = (secs / 86_400) as i64 + 719_468;
    let (era, day) = (days.div_euclid(146_097), days.rem_euclid(146_097));
    let year_of_era = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day_of_year = day - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted = (5 * day_of_year + 2) / 153;
    let date = day_of_year - (153 * shifted + 2) / 5 + 1;
    let month = if shifted < 10 {
        shifted + 3
    } else {
        shifted - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    let rest = secs % 86_400;
    format!(
        "{year:04}-{month:02}-{date:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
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

/// A reply's place: an issue or pull request, a commit, or a run Perch could not place.
#[derive(Debug, PartialEq, Eq)]
enum Thread<'a> {
    Issue { repo: &'a str, number: u64 },
    Commit { repo: &'a str, sha: &'a str },
    Unplaced,
}

fn parse_thread(thread: &str) -> Option<Thread<'_>> {
    if let Some((repo, number)) = thread.split_once('#') {
        let number = number.parse().ok()?;
        return repository_ok(repo).then_some(Thread::Issue { repo, number });
    }
    if let Some((repo, _)) = thread.split_once('!') {
        return repository_ok(repo).then_some(Thread::Unplaced);
    }
    let (repo, sha) = thread.split_once('@')?;
    (repository_ok(repo) && !sha.is_empty() && sha.chars().all(|c| c.is_ascii_hexdigit()))
        .then_some(Thread::Commit { repo, sha })
}

/// How the bot's lead names a job's worktree for this thread: a branch named for the issue, its number
/// first so a long repository name cut at the branch's length keeps it.
fn job_hint(repo: &str, tail: &str) -> String {
    let name = repo.rsplit('/').next().unwrap_or(repo);
    format!(
        "\n\nFor a job on this, start it with `perch spawn --name gh-{tail}-{name}` so its worktree's branch is named for it."
    )
}

/// A person's account id and login: `None` for an app's bot account.
fn person_of(user: &Value) -> Option<(String, &str)> {
    if user["type"].as_str() == Some("Bot") {
        return None;
    }
    Some((user["id"].as_u64()?.to_string(), user["login"].as_str()?))
}

fn comment_event(repo: &str, comment: &Value, login: &str) -> Option<Event> {
    let body = comment["body"].as_str()?;
    if body.contains(MARKER) {
        return None;
    }
    let (sender_id, sender) = person_of(&comment["user"])?;
    let text = without_mention(body, login)?;
    let number: u64 = comment["issue_url"]
        .as_str()?
        .rsplit('/')
        .next()?
        .parse()
        .ok()?;
    let url = comment["html_url"].as_str().unwrap_or_default();
    Some(Event {
        link: link_of(url),
        event_id: format!("{repo}:comment:{}", comment["id"].as_u64()?),
        thread_id: format!("{repo}#{number}"),
        sender_id,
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
    let (sender_id, sender) = person_of(&issue["user"])?;
    let body = issue["body"].as_str().unwrap_or_default();
    if body.contains(MARKER) {
        return None;
    }
    let text = without_mention(body, login)?;
    let title = issue["title"].as_str().unwrap_or_default();
    let number = issue["number"].as_u64()?;
    let url = issue["html_url"].as_str().unwrap_or_default();
    Some(Event {
        link: link_of(url),
        event_id: format!("{repo}:issue:{number}"),
        thread_id: format!("{repo}#{number}"),
        sender_id,
        sender_name: sender.into(),
        text: format!(
            "{title}\n\n{text}\n\n(A new {} {repo}#{number}: {url}){}",
            kind_of(issue),
            job_hint(repo, &number.to_string())
        ),
    })
}

/// The issue, pull request or run an event is about, for its job's task (`Event::link`): its GitHub page
/// (a comment's without its `#issuecomment` part), only when it is an https address.
fn link_of(url: &str) -> Option<String> {
    let page = url.split('#').next().unwrap_or_default();
    page.starts_with("https://").then(|| page.to_string())
}

fn label_event(repo: &str, event: &Value, label: &str) -> Option<Event> {
    let named = event["label"]["name"]
        .as_str()
        .is_some_and(|name| name.eq_ignore_ascii_case(label));
    if event["event"].as_str() != Some("labeled") || !named {
        return None;
    }
    let (sender_id, sender) = person_of(&event["actor"])?;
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
        link: link_of(url),
        event_id: format!("{repo}:event:{}", event["id"].as_u64()?),
        thread_id: format!("{repo}#{number}"),
        sender_id,
        sender_name: sender.into(),
        text: format!(
            "Labelled \"{label}\": {title}{body}\n\n(The {} {repo}#{number}: {url}){}",
            kind_of(issue),
            job_hint(repo, &number.to_string())
        ),
    })
}

/// A failing attempt's key: `<run id>:<attempt>`.
fn run_key(run: &Value) -> Option<String> {
    Some(format!(
        "{}:{}",
        run["id"].as_u64()?,
        run["run_attempt"].as_u64().unwrap_or(1)
    ))
}

/// Where a failed run is answered.
#[derive(Debug, PartialEq, Eq)]
enum RunPlace {
    Pull(u64),
    Commit(String),
    /// Nowhere Perch can tell: why.
    Unknown(String),
}

/// How long the response's rate-limit headers say to wait, when they say.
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
            cooldown: Mutex::new(Cooldown::default()),
            problem: Mutex::new(None),
            closed: AtomicBool::new(false),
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
                    .filter(|entry| entry.source == KIND && by_id(entry))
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

    fn token(&self) -> Result<String, String> {
        match (self.token)()? {
            Some(token) if !token.trim().is_empty() => Ok(token.trim().to_string()),
            _ => Err("No GitHub token is set. Add it in Settings > Bots.".into()),
        }
    }

    /// Built on first use, inside a call: the blocking client must not be made on the async runtime.
    fn http(&self) -> Result<&(reqwest::blocking::Client, reqwest::blocking::Client), String> {
        self.http
            .get_or_init(|| {
                let client = |redirects: reqwest::redirect::Policy| {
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
                        .redirect(redirects)
                        .build()
                        .map_err(|error| {
                            format!(
                                "Perch could not set up its GitHub client: {}",
                                error.without_url()
                            )
                        })
                };
                Ok((
                    client(reqwest::redirect::Policy::default())?,
                    client(reqwest::redirect::Policy::none())?,
                ))
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// How long reads and posts still wait for GitHub's limit, if they do.
    fn cooling(&self) -> Option<Duration> {
        let until = self.cooldown.lock().unwrap().until?;
        until
            .checked_duration_since(Instant::now())
            .filter(|left| !left.is_zero())
    }

    /// A rate limit was hit: wait `named`, or (a secondary limit that names no time) a minute, twice as
    /// long each time it comes again before a call goes through.
    fn slow_down(&self, named: Option<Duration>) -> Duration {
        let mut cooldown = self.cooldown.lock().unwrap();
        let wait = named.unwrap_or_else(|| {
            cooldown.strikes += 1;
            SECONDARY_WAIT
                .saturating_mul(1 << (cooldown.strikes - 1).min(10))
                .min(MAX_BACKOFF)
        });
        let until = Instant::now() + wait;
        cooldown.until = Some(cooldown.until.map_or(until, |kept| kept.max(until)));
        wait
    }

    /// One call: the answer, or how it failed, with the token taken out of every word. A read follows
    /// a redirect (a renamed repository); a write never does, so its method is never changed. Every
    /// request goes through here, so a closed source asks nothing more, whichever page or repository is next.
    fn call(
        &self,
        token: &str,
        method: reqwest::Method,
        path: &str,
        body: Option<&Value>,
        if_none_match: Option<String>,
    ) -> Result<Answer, CallError> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CallError::NotSent(CLOSED.into()));
        }
        let (reads, writes) = self.http().map_err(CallError::NotSent)?;
        let http = if method == reqwest::Method::GET {
            reads
        } else {
            writes
        };
        let mut request = http
            .request(method, format!("{}{path}", self.api))
            .bearer_auth(token)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(tag) = if_none_match {
            request = request.header("If-None-Match", tag);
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
        let status = response.status().as_u16();
        let headers = response.headers().clone();
        let answer: Option<Value> = response.json().ok();
        let message = answer
            .as_ref()
            .and_then(|answer| answer["message"].as_str())
            .unwrap_or("no reason given");
        if matches!(status, 403 | 429) {
            let named = limit_wait(&headers);
            let lower = message.to_ascii_lowercase();
            // A 403 is a limit only when GitHub says so; otherwise it is the token's permissions.
            if named.is_some()
                || status == 429
                || lower.contains("rate limit")
                || lower.contains("abuse")
            {
                return Err(CallError::Limited(self.slow_down(named)));
            }
        }
        if status >= 500 {
            return Err(CallError::Unknown(format!("GitHub failed (HTTP {status})")));
        }
        if status >= 400 {
            return Err(CallError::Refused {
                status,
                message: redact(message, token),
            });
        }
        self.cooldown.lock().unwrap().strikes = 0;
        let etag = headers
            .get("etag")
            .and_then(|tag| tag.to_str().ok())
            .map(str::to_string);
        Ok(Answer {
            status,
            body: answer,
            etag,
        })
    }

    /// A GET, asked with its ETag when `conditional`: `None` when unchanged (304). A conditional GET's new
    /// ETag goes in `tags`.
    fn get(
        &self,
        token: &str,
        path: &str,
        conditional: bool,
        tags: &mut Vec<(String, String)>,
    ) -> Result<Option<Value>, CallError> {
        let tag = conditional
            .then(|| self.tags.lock().unwrap().active.get(path).cloned())
            .flatten();
        let answer = self.call(token, reqwest::Method::GET, path, None, tag)?;
        if answer.status == 304 {
            return Ok(None);
        }
        let Some(body) = answer.body.filter(|_| (200..300).contains(&answer.status)) else {
            return Err(CallError::Unknown(format!(
                "GitHub's answer could not be read (HTTP {})",
                answer.status
            )));
        };
        if let (true, Some(etag)) = (conditional, answer.etag) {
            tags.push((path.to_string(), etag));
        }
        Ok(Some(body))
    }

    /// A page of a list, asked with its ETag when `conditional`: `None` when unchanged. With
    /// `short_only`, an ETag is kept only for a page that held the rest of the list, since a later
    /// page can change while a full first one does not.
    fn list(
        &self,
        token: &str,
        path: &str,
        conditional: bool,
        short_only: bool,
        tags: &mut Vec<(String, String)>,
    ) -> Result<Option<Vec<Value>>, CallError> {
        let mut tag = Vec::new();
        let Some(answer) = self.get(token, path, conditional, &mut tag)? else {
            return Ok(None);
        };
        // The workflow runs list is wrapped; the others are bare lists.
        let items = answer
            .get("workflow_runs")
            .unwrap_or(&answer)
            .as_array()
            .cloned()
            .ok_or_else(|| CallError::Unknown("GitHub's answer was not a list".into()))?;
        if !short_only || items.len() < PAGE {
            tags.extend(tag);
        }
        Ok(Some(items))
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
            let conditional = page == 1 && last.is_some();
            let Some(items) = self.list(token, &path, conditional, false, tags)? else {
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
            .get(token, "/user", false, &mut Vec::new())?
            .unwrap_or_default();
        let login = user["login"].as_str().unwrap_or_default().to_string();
        *self.login.lock().unwrap() = Some((hash, login.clone()));
        Ok(login)
    }

    /// The comments past `kept` that mention `login` go in `events`; returns the new boundary. With no
    /// `kept` (the first read) the boundary is the newest comment's time and every comment at it.
    fn read_comments(
        &self,
        token: &str,
        login: &str,
        repo: &str,
        kept: Option<&CommentCursor>,
        events: &mut Vec<Event>,
        tags: &mut Vec<(String, String)>,
    ) -> Result<CommentCursor, CallError> {
        let path = format!("/repos/{repo}/issues/comments?sort=updated&per_page={PAGE}");
        let Some(kept) = kept else {
            let mut baseline = CommentCursor::default();
            for page in 1..=MAX_PAGES {
                let path = format!("{path}&direction=desc&page={page}");
                let items = self
                    .list(token, &path, false, false, tags)?
                    .unwrap_or_default();
                for item in &items {
                    let (Some(at), Some(id)) = (item["updated_at"].as_str(), item["id"].as_u64())
                    else {
                        continue;
                    };
                    if baseline.since.is_empty() {
                        baseline.since = at.to_string();
                    }
                    if at != baseline.since {
                        return Ok(baseline);
                    }
                    baseline.ids.push(id);
                }
                if items.len() < PAGE {
                    break;
                }
            }
            return Ok(baseline);
        };
        let since = if kept.since.is_empty() {
            String::new()
        } else {
            format!("&since={}", kept.since)
        };
        let mut next = CommentCursor {
            page: 0,
            ..kept.clone()
        };
        let first = kept.page.max(1);
        let mut full_to = None;
        for page in first..first + MAX_PAGES {
            let path = format!("{path}&direction=asc{since}&page={page}");
            let Some(items) = self.list(token, &path, page == first, true, tags)? else {
                return Ok(kept.clone());
            };
            for item in &items {
                let (Some(at), Some(id)) = (item["updated_at"].as_str(), item["id"].as_u64())
                else {
                    continue;
                };
                if at < kept.since.as_str() || (at == kept.since && kept.ids.contains(&id)) {
                    continue;
                }
                if at > next.since.as_str() {
                    next.since = at.to_string();
                    next.ids.clear();
                }
                if at == next.since && !next.ids.contains(&id) {
                    next.ids.push(id);
                }
                events.extend(comment_event(repo, item, login));
            }
            if items.len() < PAGE {
                full_to = None;
                break;
            }
            full_to = Some(page);
        }
        // Stopped at the page limit inside comments that share the boundary's time: the next read goes
        // on from there.
        if let (Some(page), true) = (full_to, next.since == kept.since) {
            next.page = page;
        }
        Ok(next)
    }

    /// Where the failed `run` is answered: its one pull request in `repo` for a pull request's run
    /// (a fork's run lists none, so it is looked for by its head), its commit for a push's.
    fn run_place(&self, token: &str, repo: &str, run: &Value) -> Result<RunPlace, CallError> {
        let event = run["event"].as_str().unwrap_or_default();
        let sha = run["head_sha"].as_str().unwrap_or_default();
        if COMMIT_EVENTS.contains(&event) {
            let commit = !sha.is_empty() && sha.chars().all(|c| c.is_ascii_hexdigit());
            return Ok(if commit {
                RunPlace::Commit(sha.to_string())
            } else {
                RunPlace::Unknown("the run names no commit".into())
            });
        }
        if !PULL_EVENTS.contains(&event) {
            return Ok(RunPlace::Unknown(format!(
                "a {} run is on no pull request or commit",
                if event.is_empty() { "workflow" } else { event }
            )));
        }
        let repo_id = run["repository"]["id"].as_u64();
        let mut numbers: Vec<u64> = run["pull_requests"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|pull| repo_id.is_some() && pull["base"]["repo"]["id"].as_u64() == repo_id)
            .filter(|pull| pull["head"]["sha"].as_str().is_none_or(|head| head == sha))
            .filter_map(|pull| pull["number"].as_u64())
            .collect();
        let owner = run["head_repository"]["owner"]["login"].as_str();
        let branch = run["head_branch"].as_str();
        if let (true, Some(owner), Some(branch)) = (numbers.is_empty(), owner, branch) {
            let path = format!(
                "/repos/{repo}/pulls?state=all&head={}&per_page={PAGE}",
                encode(&format!("{owner}:{branch}"))
            );
            let pulls = self
                .list(token, &path, false, false, &mut Vec::new())?
                .unwrap_or_default();
            let based: Vec<&Value> = pulls
                .iter()
                .filter(|pull| {
                    pull["base"]["repo"]["full_name"]
                        .as_str()
                        .is_some_and(|name| name.eq_ignore_ascii_case(repo))
                })
                .collect();
            let same: Vec<&&Value> = based
                .iter()
                .filter(|pull| pull["head"]["sha"].as_str() == Some(sha))
                .collect();
            let chosen: Vec<&Value> = if same.is_empty() {
                based
            } else {
                same.into_iter().copied().collect()
            };
            numbers = chosen
                .iter()
                .filter_map(|pull| pull["number"].as_u64())
                .collect();
        }
        Ok(match numbers.as_slice() {
            [number] => RunPlace::Pull(*number),
            [] => RunPlace::Unknown(format!("no pull request in {repo} matches it")),
            several => RunPlace::Unknown(format!(
                "it matches pull requests {}",
                several
                    .iter()
                    .map(|number| format!("#{number}"))
                    .collect::<Vec<_>>()
                    .join(", ")
            )),
        })
    }

    /// The event of a failed `run`, when the person who started this attempt is `allowed`.
    fn run_event(
        &self,
        token: &str,
        repo: &str,
        run: &Value,
        allowed: &[String],
    ) -> Result<Option<Event>, CallError> {
        let actor = if run["triggering_actor"].is_object() {
            &run["triggering_actor"]
        } else {
            &run["actor"]
        };
        let (Some((sender_id, sender)), Some(id)) = (person_of(actor), run["id"].as_u64()) else {
            return Ok(None);
        };
        if !allowed.contains(&sender_id) {
            return Ok(None);
        }
        let attempt = run["run_attempt"].as_u64().unwrap_or(1);
        let (thread_id, tail, note) = match self.run_place(token, repo, run)? {
            RunPlace::Pull(number) => (format!("{repo}#{number}"), number.to_string(), String::new()),
            RunPlace::Commit(sha) => (
                format!("{repo}@{sha}"),
                sha.chars().take(7).collect(),
                String::new(),
            ),
            RunPlace::Unknown(why) => (
                format!("{repo}!run-{id}"),
                format!("run-{id}"),
                format!(
                    "\n\nPerch could not tell where on GitHub this run belongs ({why}), so a reply to it is not posted there."
                ),
            ),
        };
        let name = run["name"].as_str().unwrap_or("A workflow");
        let branch = run["head_branch"].as_str().unwrap_or_default();
        let url = run["html_url"].as_str().unwrap_or_default();
        let again = if attempt > 1 {
            format!(" (attempt {attempt})")
        } else {
            String::new()
        };
        Ok(Some(Event {
            link: link_of(url),
            event_id: format!("{repo}:run:{id}:{attempt}"),
            thread_id,
            sender_id,
            sender_name: sender.into(),
            text: format!(
                "Check failed: {name} on {branch} in {repo}{again}.\n\n({url}){note}{}",
                job_hint(repo, &tail)
            ),
        }))
    }

    /// The failed runs of the last `RUN_WINDOW` not in `kept` go in `events` (oldest first); returns the
    /// attempts seen. With no `kept` (the first read) only notes them.
    fn read_runs(
        &self,
        token: &str,
        repo: &str,
        allowed: &[String],
        kept: Option<&RunCursor>,
        events: &mut Vec<Event>,
        tags: &mut Vec<(String, String)>,
    ) -> Result<RunCursor, CallError> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_secs());
        // On the hour, so the page asked (and its ETag) stays the same for an hour.
        let from = utc_time(now.saturating_sub(RUN_WINDOW.as_secs()) / 3600 * 3600);
        let path = format!(
            "/repos/{repo}/actions/runs?status=failure&created=%3E%3D{from}&per_page={PAGE}"
        );
        let mut runs = Vec::new();
        let mut whole = false;
        for page in 1..=MAX_PAGES {
            let path = format!("{path}&page={page}");
            let conditional = page == 1 && kept.is_some();
            let Some(items) = self.list(token, &path, conditional, true, tags)? else {
                return Ok(kept.cloned().unwrap_or_default());
            };
            let short = items.len() < PAGE;
            runs.extend(items);
            if short {
                whole = true;
                break;
            }
        }
        let mut seen = Vec::new();
        for run in runs.iter().rev() {
            let Some(key) = run_key(run) else { continue };
            if kept.is_some_and(|kept| !kept.seen.contains(&key)) {
                events.extend(self.run_event(token, repo, run, allowed)?);
            }
            seen.push(key);
        }
        // A window read in part keeps what it saw before; a whole one is the window itself.
        if let (false, Some(kept)) = (whole, kept) {
            for key in &kept.seen {
                if !seen.contains(key) {
                    seen.push(key.clone());
                }
            }
        }
        Ok(RunCursor { seen })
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
        next.comments = Some(self.read_comments(
            token,
            login,
            repo,
            kept.comments.as_ref(),
            &mut events,
            tags,
        )?);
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
            next.runs = Some(self.read_runs(
                token,
                repo,
                &settings.allowed,
                kept.runs.as_ref(),
                &mut events,
                tags,
            )?);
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
        if waiting || self.cooling().is_some() {
            return Ok(Fetched::default());
        }
        // A read the engine did not say it kept: its ETags never count, and the older ones are
        // dropped with them, so everything is asked again in full.
        {
            let mut tags = self.tags.lock().unwrap();
            if tags.pending.take().is_some() {
                tags.active.clear();
            }
        }
        let read = self.read_all(cursor);
        *self.next_read.lock().unwrap() = Some(Instant::now() + self.interval);
        read
    }

    fn read_all(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let settings = (self.settings)()?;
        let repositories = canonical(settings.repositories.iter().cloned());
        if repositories.is_empty() {
            return Err("Choose the GitHub repositories this bot reads in Settings > Bots.".into());
        }
        let token = self.token()?;
        let kept: Cursor = match cursor {
            Some(cursor) => serde_json::from_str(cursor)
                .map_err(|_| "Perch cannot read its GitHub cursor".to_string())?,
            None => Cursor::default(),
        };
        // One position per repository, however its name was written.
        let mut state = Cursor::default();
        for (repo, at) in kept.repos {
            let repo = repo.to_ascii_lowercase();
            if repositories.contains(&repo) {
                state.repos.entry(repo).or_insert(at);
            }
        }
        let login = self
            .login(&token)
            .map_err(|error| Self::read_error(&error))?;
        let mut events = Vec::new();
        let mut problems = Vec::new();
        let mut kept_tags = Vec::new();
        // Each repository moves on its own: one that fails keeps its position and does not hold back
        // the others; a rate limit stops the calls but keeps what was read.
        for repo in &repositories {
            let kept = state.repos.get(repo).cloned().unwrap_or_default();
            let mut tags = Vec::new();
            match self.read_repo(&token, &login, repo, &settings, &kept, &mut tags) {
                Ok((found, next)) => {
                    events.extend(found);
                    state.repos.insert(repo.clone(), next);
                    kept_tags.extend(tags);
                }
                Err(CallError::Refused {
                    status: 403 | 404, ..
                }) => problems.push(format!(
                    "GitHub does not let this token read {repo}. Give the token access to it (Issues, Pull requests, Contents and Actions)."
                )),
                Err(error @ CallError::Limited(_)) => {
                    problems.push(Self::read_error(&error));
                    break;
                }
                Err(error) => problems.push(format!(
                    "Perch could not read {repo}: {}",
                    Self::read_error(&error)
                )),
            }
        }
        let cursor = serde_json::to_string(&state).unwrap_or_default();
        self.tags.lock().unwrap().pending = Some((cursor.clone(), kept_tags));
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
        if thread == Thread::Unplaced {
            return Posted::Failed(
                "Perch could not tell where on GitHub this run belongs, so nothing was posted."
                    .into(),
            );
        }
        if let Some(wait) = self.cooling() {
            return Posted::Failed(format!(
                "GitHub's rate limit for this token is spent, so nothing was posted. Retry in {} min.",
                minutes(wait)
            ));
        }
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
            Thread::Unplaced => unreachable!("refused above"),
        };
        let made = self.call(
            &token,
            reqwest::Method::POST,
            &path,
            Some(&json!({ "body": body })),
            None,
        );
        match made {
            Ok(Answer {
                status: 201,
                body: Some(made),
                ..
            }) if made["id"].as_u64().is_some() => Posted::Posted,
            Ok(Answer { status, .. }) if (300..400).contains(&status) => Posted::Failed(format!(
                "GitHub answered with a redirect (HTTP {status}), so nothing was posted. The repository may have moved: check its name in Settings > Bots."
            )),
            Ok(Answer { status, .. }) => Posted::Unknown(format!(
                "GitHub answered HTTP {status} without the new comment, so Perch cannot tell whether it was posted."
            )),
            Err(error @ CallError::Unknown(_)) => Posted::Unknown(error.reason()),
            Err(CallError::Limited(wait)) => Posted::Failed(format!(
                "GitHub's rate limit for this token is spent, so nothing was posted. Retry in {} min.",
                minutes(wait)
            )),
            Err(error) => Posted::Failed(error.reason()),
        }
    }
}

impl Source for GithubSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        if self.closed.load(Ordering::SeqCst) {
            return Err(CLOSED.into());
        }
        let read = self.read(cursor);
        if let Err(error) = &read {
            *self.problem.lock().unwrap() = Some(error.clone());
        }
        read
    }

    /// The engine kept `cursor`: when it is the last read's, that read's ETags count from now on.
    fn kept(&self, cursor: Option<&str>) {
        let mut tags = self.tags.lock().unwrap();
        if tags
            .pending
            .as_ref()
            .is_some_and(|(returned, _)| Some(returned.as_str()) == cursor)
        {
            let (_, new) = tags.pending.take().unwrap_or_default();
            tags.active.extend(new);
        }
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.comment(thread_id, text, file)
    }

    /// GitHub has no private message: the note is a comment where they wrote, so it stays short.
    fn refuse(&self, thread_id: &str, _sender_id: &str, note: &str) -> Posted {
        self.comment(thread_id, note, None)
    }

    /// What the last read found wrong (a refused token, a repository the token cannot see, a spent
    /// rate limit), for Settings > Bots; `None` when it worked.
    fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }

    /// No request is made after this; one in flight finishes and its outcome stands.
    fn close(&self) {
        self.closed.store(true, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests;
