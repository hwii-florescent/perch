//! The one seam between a bot and the places people message it from (docs/DECISIONS.md "2026-11-22 —
//! Perch bots"). A source fetches what arrived after a stored cursor, posts text or a file to a
//! thread, and turns someone away with a note. Everything else (who may ask, what reaches the agent,
//! which reply goes where, the outbox, receipts and Retry) is the source-independent engine,
//! `server/bot_engine.rs`, so each connector (Telegram, Slack, a schedule, GitHub, Linear) is only
//! these three calls. Kept to what all of them share: reactions, edits and formatting stay per source.
//!
//! A connector holds its own token, read by the core from `crate::secrets`; nothing here carries
//! one. Every call may block (a connector does network I/O), so the engine calls it off the async
//! runtime, and each call bounds its own time: a post whose outcome it cannot tell is
//! [`Posted::Unknown`], which the engine never repeats by itself.
//!
//! [`FakeSource`] is the source the engine's tests and the isolated end-to-end probe use. It is
//! never offered to a person: a bot can have the `fake` source only in a test build or a core
//! started with `PERCH_BOTS_FAKE_DIR` (`fake_dir`).
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// One thing someone sent a bot. `event_id` is the source's own id for it, unique per source, so
/// an event fetched twice (a restart, a catch-up) is recognised.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub event_id: String,
    /// Where a reply goes back to: a chat, a channel thread, an issue.
    pub thread_id: String,
    /// The sender's stable id there, which the allowlist names.
    pub sender_id: String,
    pub sender_name: String,
    pub text: String,
    /// What the event is about, when the source has a link for it (a Linear issue): a job started
    /// for it gets the link in its task (`server/bot_engine.rs` `job_task`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
}

/// What a fetch found, and the cursor to fetch after next time (`None`: keep the current one).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Fetched {
    pub events: Vec<Event>,
    pub cursor: Option<String>,
}

/// Why a post in parts stopped when Perch could not keep how many of its parts went (`Source::post_reporting`).
pub const NOT_KEPT: &str = "Perch could not keep how much of it was sent, so it sent no more of it";

/// How a post ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Posted {
    Posted,
    /// Certainly not posted (refused before anything was sent): the reason.
    Failed(String),
    /// It may have been posted (a timeout, a dropped connection): the reason. Never repeated alone.
    Unknown(String),
}

pub trait Source: Send + Sync {
    /// Events that arrived after `cursor` (`None`: from where the source starts a new bot).
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String>;
    /// Post `text`, and `file` when there is one, to `thread_id`.
    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted;
    /// Tell `sender_id`, who wrote in `thread_id`, that this bot does not take their messages:
    /// privately where the source can.
    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted;
    /// Why the last fetch failed, in words for Settings > Bots (a webhook on the token, a refused
    /// token), or `None` when it worked. Never carries a token.
    fn problem(&self) -> Option<String> {
        None
    }
    /// `post`, resumed at part `sent`: a source that cuts a long reply into several messages (Telegram,
    /// Slack) sends only the parts from `sent` on, so a Retry after a post that stopped partway sends the
    /// rest, never again what went. Returns how it ended and how many parts are now sent in all (the post
    /// keeps it for the next Retry). A source that posts in one part has nothing to resume: `sent` is 0.
    fn post_from(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        _sent: usize,
    ) -> (Posted, usize) {
        (self.post(thread_id, text, file), 0)
    }
    /// `post_from`, calling `confirmed` with how many parts are sent in all each time the source has one more
    /// confirmed, before it begins the next, so the engine can keep the count should the core stop partway
    /// (a Retry then begins after the parts already taken). `confirmed` answers whether the count is kept:
    /// when it is not, the source asks for no further part and ends `Unknown` ([`NOT_KEPT`]), so a Retry is the
    /// person's to make, never one that repeats a part Perch knew was taken. A source that posts in one part
    /// says nothing before it returns: the default.
    fn post_reporting(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
        _confirmed: &dyn Fn(usize) -> bool,
    ) -> (Posted, usize) {
        self.post_from(thread_id, text, file, sent)
    }
    /// The thread a post to `thread_id` keeps once its first attempt begins: bound to what the source would
    /// send it through now, by a non-secret identity (a schedule's Telegram chat to the Telegram bot whose
    /// token is set), so a Retry never finishes it somewhere else. `thread_id` itself when there is nothing to
    /// bind or it is bound already; `Err`, why it cannot go now (nothing was sent).
    fn bind(&self, thread_id: &str) -> Result<String, String> {
        Ok(thread_id.to_string())
    }
    /// The engine committed what the fetch that returned `cursor` found (its events and that cursor, in one
    /// transaction). A source that holds events in memory (a socket's) lets them go only now, so a fetch whose
    /// commit failed is offered again by the next one.
    fn kept(&self, _cursor: Option<&str>) {}
    /// Stop using this connector for good: its socket or worker ends, and later calls do nothing (a fetch
    /// errs, a post fails as not sent). For a token changed or cleared, a source taken off, or a bot removed.
    ///
    /// The contract every connector keeps: after `close()`, make no new network request (check before each
    /// one, between a post's parts and after any wait); a request already in flight finishes and its result
    /// stands, reported as it ended (a part it confirmed is confirmed, an unanswered one `Unknown`). The
    /// engine fences too: what a fetch from a retired connector found is never kept, and no post is claimed
    /// through one (`server/bot_engine.rs` `Fence`).
    fn close(&self) {}
}

/// Every `log` record of this test process, as text, each also handed to tracing as the core's own bridge
/// does (`boot::init_logging`), so a test can read either. A process has one `log` logger: every test that
/// needs one takes this.
#[cfg(test)]
pub(crate) fn captured_logs() -> &'static Mutex<String> {
    static LOGS: std::sync::OnceLock<Mutex<String>> = std::sync::OnceLock::new();
    struct Capture;
    impl log::Log for Capture {
        fn enabled(&self, _: &log::Metadata) -> bool {
            true
        }
        fn log(&self, record: &log::Record) {
            let line = format!("{} {}\n", record.target(), record.args());
            captured_logs().lock().unwrap().push_str(&line);
            let _ = tracing_log::format_trace(record);
        }
        fn flush(&self) {}
    }
    LOGS.get_or_init(|| {
        if log::set_boxed_logger(Box::new(Capture)).is_ok() {
            log::set_max_level(log::LevelFilter::Trace);
        }
        Mutex::new(String::new())
    })
}

/// The `fake` source's kind.
pub const FAKE: &str = "fake";

/// The folder fake sources live under, when this core may have them: a test build, or
/// `PERCH_BOTS_FAKE_DIR` (an isolated probe). Never in a person's ordinary core.
pub fn fake_dir() -> Option<PathBuf> {
    match std::env::var_os("PERCH_BOTS_FAKE_DIR") {
        Some(dir) if !dir.is_empty() => Some(PathBuf::from(dir)),
        _ if cfg!(test) => Some(std::env::temp_dir().join("perch-bots-fake")),
        _ => None,
    }
}

/// One post a fake source took, as a probe reads it back from `posts.jsonl`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FakePost {
    pub thread_id: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    /// The file's text as it was posted, so a test sees which bytes went, not only a path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file_text: Option<String>,
    /// For a refusal: whom it was for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refused: Option<String>,
}

/// A source with nothing behind it. In memory (`FakeSource::new`), events are what a test
/// [`push`](FakeSource::push)es and posts are kept in [`posts`](FakeSource::posts); in a folder
/// (`FakeSource::in_dir`), events are the lines of `events.jsonl` (a probe appends them) and each
/// post is appended to `posts.jsonl`. The cursor is how many events were read. A test can make the
/// next posts fail or time out ([`outcome`](FakeSource::outcome)).
#[derive(Default)]
pub struct FakeSource {
    dir: Option<PathBuf>,
    events: Mutex<Vec<Event>>,
    posts: Mutex<Vec<FakePost>>,
    outcomes: Mutex<VecDeque<Posted>>,
}

impl FakeSource {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn in_dir(dir: PathBuf) -> Self {
        Self {
            dir: Some(dir),
            ..Self::default()
        }
    }

    pub fn push(&self, event: Event) {
        self.events.lock().unwrap().push(event);
    }

    /// What the next post or refusal comes to, instead of `Posted`.
    pub fn outcome(&self, outcome: Posted) {
        self.outcomes.lock().unwrap().push_back(outcome);
    }

    /// Everything posted so far, refusals included, oldest first.
    pub fn posts(&self) -> Vec<FakePost> {
        match &self.dir {
            Some(dir) => read_lines(&dir.join("posts.jsonl")),
            None => self.posts.lock().unwrap().clone(),
        }
    }

    fn take(&self, post: FakePost) -> Posted {
        let outcome = self
            .outcomes
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or(Posted::Posted);
        // A failed post sent nothing; an unknown one may have, as a real timeout may.
        if outcome == Posted::Posted || matches!(outcome, Posted::Unknown(_)) {
            match &self.dir {
                Some(dir) => {
                    if let Err(error) = append_line(&dir.join("posts.jsonl"), &post) {
                        return Posted::Failed(format!("the fake source could not write: {error}"));
                    }
                }
                None => self.posts.lock().unwrap().push(post),
            }
        }
        outcome
    }
}

fn read_lines<T: for<'de> Deserialize<'de>>(path: &Path) -> Vec<T> {
    std::fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect()
}

fn append_line(path: &Path, value: &impl Serialize) -> std::io::Result<()> {
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    writeln!(file, "{}", serde_json::to_string(value).unwrap_or_default())
}

impl Source for FakeSource {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let events = match &self.dir {
            Some(dir) => read_lines(&dir.join("events.jsonl")),
            None => self.events.lock().unwrap().clone(),
        };
        let from = match cursor {
            Some(cursor) => cursor
                .parse::<usize>()
                .map_err(|_| format!("the fake source cannot read the cursor {cursor:?}"))?,
            None => 0,
        };
        Ok(Fetched {
            events: events.iter().skip(from).cloned().collect(),
            cursor: Some(events.len().max(from).to_string()),
        })
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.take(FakePost {
            thread_id: thread_id.into(),
            text: text.into(),
            file: file.map(|path| path.display().to_string()),
            file_text: file
                .and_then(|path| std::fs::read(path).ok())
                .map(|bytes| String::from_utf8_lossy(&bytes).into_owned()),
            refused: None,
        })
    }

    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        self.take(FakePost {
            thread_id: thread_id.into(),
            text: note.into(),
            file: None,
            file_text: None,
            refused: Some(sender_id.into()),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(id: &str) -> Event {
        Event {
            event_id: id.into(),
            thread_id: "t".into(),
            sender_id: "42".into(),
            sender_name: "Ana".into(),
            text: "hi".into(),
            link: None,
        }
    }

    #[test]
    fn a_fake_source_fetches_after_its_cursor_and_keeps_what_it_posts() {
        let dir = std::env::temp_dir().join(format!("perch-fake-source-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        for source in [FakeSource::new(), FakeSource::in_dir(dir.clone())] {
            match &source.dir {
                Some(dir) => {
                    for id in ["a", "b"] {
                        append_line(&dir.join("events.jsonl"), &event(id)).unwrap();
                    }
                }
                None => {
                    source.push(event("a"));
                    source.push(event("b"));
                }
            }
            let first = source.fetch(None).unwrap();
            assert_eq!(first.events.len(), 2);
            let again = source.fetch(first.cursor.as_deref()).unwrap();
            assert!(again.events.is_empty());
            assert_eq!(again.cursor.as_deref(), Some("2"));
            assert!(source.fetch(Some("x")).is_err());

            source.outcome(Posted::Failed("no".into()));
            assert_eq!(source.post("t", "one", None), Posted::Failed("no".into()));
            assert_eq!(source.post("t", "two", None), Posted::Posted);
            assert_eq!(source.refuse("t", "7", "ask the owner"), Posted::Posted);
            let posts = source.posts();
            assert_eq!(posts.len(), 2, "a failed post sent nothing");
            assert_eq!(posts[0].text, "two");
            assert_eq!(posts[1].refused.as_deref(), Some("7"));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
