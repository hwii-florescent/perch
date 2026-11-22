//! The GitHub source against a mock REST API on 127.0.0.1 (a random port, its address given as the
//! source's `api`), answering with responses recorded from GitHub's documented shapes (the files
//! beside this one, trimmed). The token is an obviously fake one; no test reaches GitHub unless
//! `live_check`'s variables are set.
use super::*;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::JoinHandle;

const TOKEN: &str = "github_pat_TEST_fake_token_not_real";

fn fixture(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src/bots/sources/github")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

/// What the mock does with a request.
enum Reply {
    /// An HTTP status, extra headers and a body.
    Answer(u16, Vec<(&'static str, String)>, String),
    /// Read the request, then close without a word: it may have been done.
    Drop,
    /// Read the request and say nothing until the client gives up.
    Hang,
}

fn ok(name: &str) -> Reply {
    Reply::Answer(200, Vec::new(), fixture(name))
}

fn status(code: u16, name: &str) -> Reply {
    Reply::Answer(code, Vec::new(), fixture(name))
}

fn empty(etag: &str) -> Reply {
    Reply::Answer(200, vec![("ETag", etag.to_string())], "[]".into())
}

fn unchanged() -> Reply {
    Reply::Answer(304, Vec::new(), String::new())
}

/// A request the mock took.
#[derive(Debug, Clone)]
struct Seen {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: String,
}

impl Seen {
    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or(Value::Null)
    }
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).map(String::as_str)
    }
}

/// The replies still to give: method, path start, reply.
type Script = Arc<Mutex<VecDeque<(&'static str, String, Reply)>>>;

/// A mock that answers each request with the first scripted reply whose method and path start
/// match it, and checks on drop that every reply was asked for.
struct Mock {
    url: String,
    seen: Arc<Mutex<Vec<Seen>>>,
    replies: Script,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Mock {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let replies: Script = Arc::default();
        let stop = Arc::new(AtomicBool::new(false));
        let (seen2, replies2, stop2) = (seen.clone(), replies.clone(), stop.clone());
        let thread = std::thread::spawn(move || {
            for stream in listener.incoming() {
                if stop2.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(stream) = stream else { continue };
                let Some(request) = read_request(&stream) else {
                    continue;
                };
                let reply = {
                    let mut replies = replies2.lock().unwrap();
                    let at = replies.iter().position(|(method, path, _)| {
                        *method == request.method && request.path.starts_with(path.as_str())
                    });
                    at.and_then(|at| replies.remove(at))
                        .map(|(_, _, reply)| reply)
                };
                seen2.lock().unwrap().push(request);
                respond(stream, reply);
            }
        });
        Self {
            url,
            seen,
            replies,
            stop,
            thread: Some(thread),
        }
    }

    fn on(&self, method: &'static str, path: &str, reply: Reply) -> &Self {
        self.replies
            .lock()
            .unwrap()
            .push_back((method, path.to_string(), reply));
        self
    }

    fn get(&self, path: &str, reply: Reply) -> &Self {
        self.on("GET", path, reply)
    }

    /// The requests taken so far, cleared.
    fn take(&self) -> Vec<Seen> {
        std::mem::take(&mut *self.seen.lock().unwrap())
    }

    fn source(&self, settings: Settings) -> GithubSource {
        GithubSource::new(
            &self.url,
            Box::new(|| Ok(Some(TOKEN.to_string()))),
            Box::new(move || Ok(settings.clone())),
        )
        .with_timing(Duration::from_millis(800), Duration::ZERO)
    }
}

impl Drop for Mock {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(self.url.trim_start_matches("http://"));
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
        let left: Vec<String> = self
            .replies
            .lock()
            .unwrap()
            .iter()
            .map(|(method, path, _)| format!("{method} {path}"))
            .collect();
        assert!(
            left.is_empty() || std::thread::panicking(),
            "replies never asked for: {left:?}"
        );
    }
}

fn read_request(stream: &TcpStream) -> Option<Seen> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut words = line.split_whitespace();
    let method = words.next()?.to_string();
    let path = words.next()?.to_string();
    let mut headers = HashMap::new();
    loop {
        let mut header = String::new();
        reader.read_line(&mut header).ok()?;
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        let (name, value) = header.split_once(':')?;
        headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
    }
    let length: usize = headers
        .get("content-length")
        .and_then(|length| length.parse().ok())
        .unwrap_or(0);
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some(Seen {
        method,
        path,
        headers,
        body: String::from_utf8_lossy(&body).into_owned(),
    })
}

fn respond(mut stream: TcpStream, reply: Option<Reply>) {
    let reply = reply.unwrap_or_else(|| {
        Reply::Answer(500, Vec::new(), r#"{"message":"no reply scripted"}"#.into())
    });
    match reply {
        Reply::Answer(code, headers, body) => {
            let extra: String = headers
                .iter()
                .map(|(name, value)| format!("{name}: {value}\r\n"))
                .collect();
            let _ = write!(
                stream,
                "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\n{extra}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
        Reply::Drop => {}
        Reply::Hang => {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
            let _ = stream.read(&mut [0u8; 16]);
        }
    }
}

fn settings(repos: &[&str]) -> Settings {
    Settings {
        repositories: repos.iter().map(|repo| repo.to_string()).collect(),
        label: Some("perch".into()),
        checks: true,
        allowed: vec!["alice".into()],
    }
}

const APP: &str = "/repos/octo/app";

fn cursor_of(fetched: &Fetched) -> Cursor {
    serde_json::from_str(fetched.cursor.as_deref().unwrap()).unwrap()
}

#[test]
fn a_first_read_only_notes_where_a_repository_is_then_passes_mentions_labels_and_failed_runs() {
    let mock = Mock::start();
    mock.get("/user", ok("user.json"))
        .get(
            &format!("{APP}/issues/comments?sort=updated&direction=desc&per_page=1"),
            ok("comments_newest.json"),
        )
        .get(&format!("{APP}/issues?state=all"), ok("issues_init.json"))
        .get(&format!("{APP}/issues/events?"), ok("events_init.json"))
        .get(
            &format!("{APP}/actions/runs?status=failure"),
            ok("runs_init.json"),
        );
    let source = mock.source(settings(&["octo/app"]));
    let first = source.fetch(None).unwrap();
    assert!(
        first.events.is_empty(),
        "nothing from before the bot passes"
    );
    let kept = cursor_of(&first).repos["octo/app"].clone();
    assert_eq!(
        kept,
        RepoCursor {
            comments: Some("2026-11-22T10:00:00Z".into()),
            issue: Some(12),
            event: Some(500),
            run: Some(900),
        }
    );
    let seen = mock.take();
    for request in &seen {
        assert_eq!(
            request.header("authorization"),
            Some(format!("Bearer {TOKEN}").as_str())
        );
        assert_eq!(request.header("x-github-api-version"), Some("2022-11-28"));
        assert_eq!(request.header("user-agent"), Some("perch-bots"));
        assert!(
            !request.path.contains(TOKEN),
            "the token is only in the header"
        );
    }

    mock.get(
        &format!("{APP}/issues/comments?sort=updated&direction=asc"),
        ok("comments.json"),
    )
    .get(&format!("{APP}/issues?state=all"), ok("issues.json"))
    .get(&format!("{APP}/issues/events?"), ok("events.json"))
    .get(
        &format!("{APP}/actions/runs?status=failure"),
        ok("runs.json"),
    );
    let second = source.fetch(first.cursor.as_deref()).unwrap();
    let seen = mock.take();
    assert!(
        seen.iter().all(|request| request.path != "/user"),
        "the login is asked once"
    );
    assert!(
        seen[0].path.ends_with("&since=2026-11-22T10:00:00Z"),
        "{}",
        seen[0].path
    );
    let got: Vec<(&str, &str, &str)> = second
        .events
        .iter()
        .map(|e| {
            (
                e.event_id.as_str(),
                e.thread_id.as_str(),
                e.sender_id.as_str(),
            )
        })
        .collect();
    assert_eq!(
        got,
        [
            ("octo/app:comment:11", "octo/app#12", "alice"),
            ("octo/app:comment:15", "octo/app#12", "bob"),
            ("octo/app:issue:14", "octo/app#14", "alice"),
            ("octo/app:event:503", "octo/app#12", "alice"),
            ("octo/app:run:902", "octo/app#13", "alice"),
            ("octo/app:run:903", "octo/app@abc1234def5678", "alice"),
        ],
        "Perch's own comment, a bot account, a comment with no mention, another label and a \
         stranger's failed run do not pass"
    );
    let text = |at: usize| second.events[at].text.as_str();
    assert!(
        text(0).starts_with("please look at the flaky test\n"),
        "{}",
        text(0)
    );
    assert!(
        text(0).contains("perch spawn --name gh-app-12"),
        "{}",
        text(0)
    );
    assert!(text(1).starts_with("can you fix it?"), "{}", text(1));
    assert!(
        text(2).starts_with("Crash on start\n\ntriage this, please"),
        "{}",
        text(2)
    );
    assert!(
        text(3).starts_with("Labelled \"perch\": Flaky test\n\nIt fails one run in ten."),
        "{}",
        text(3)
    );
    assert!(
        text(4).starts_with("Check failed: CI on fix-flaky in octo/app."),
        "{}",
        text(4)
    );
    assert!(
        text(5).contains("perch spawn --name gh-app-abc1234"),
        "{}",
        text(5)
    );
    assert_eq!(
        cursor_of(&second).repos["octo/app"],
        RepoCursor {
            comments: Some("2026-11-22T10:09:00Z".into()),
            issue: Some(14),
            event: Some(503),
            run: Some(903),
        }
    );
    assert_eq!(source.problem(), None);
}

/// A cursor past the first read of octo/app, with no label and no checks: comments and issues only.
fn quiet() -> (Settings, String) {
    let settings = Settings {
        repositories: vec!["octo/app".into()],
        ..Settings::default()
    };
    let mut cursor = Cursor::default();
    cursor.repos.insert(
        "octo/app".into(),
        RepoCursor {
            comments: Some("2026-11-22T10:00:00Z".into()),
            issue: Some(12),
            ..RepoCursor::default()
        },
    );
    (settings, serde_json::to_string(&cursor).unwrap())
}

#[test]
fn an_unchanged_page_is_asked_with_its_etag_only_once_the_engine_kept_the_cursor() {
    let mock = Mock::start();
    let (settings, cursor) = quiet();
    let comments = format!("{APP}/issues/comments?");
    let issues = format!("{APP}/issues?");
    mock.get("/user", ok("user.json"))
        .get(&comments, empty("\"c1\""))
        .get(&issues, empty("\"i1\""));
    let source = mock.source(settings);
    let first = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(
        first.cursor.as_deref(),
        Some(cursor.as_str()),
        "nothing moved"
    );
    assert!(mock
        .take()
        .iter()
        .all(|r| r.header("if-none-match").is_none()));

    // The engine kept it: the same pages are asked with their ETags, and 304 is nothing new.
    mock.get(&comments, unchanged()).get(&issues, unchanged());
    let again = source.fetch(first.cursor.as_deref()).unwrap();
    assert!(again.events.is_empty());
    let tags: Vec<Option<String>> = mock
        .take()
        .iter()
        .map(|r| r.header("if-none-match").map(str::to_string))
        .collect();
    assert_eq!(
        tags,
        [Some("\"c1\"".to_string()), Some("\"i1\"".to_string())]
    );

    // A read the engine did not keep (it hands back an older cursor) is asked again in full.
    mock.get(&comments, ok("comments.json"))
        .get(&issues, ok("issues.json"));
    let read = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(read.events.len(), 3, "{:?}", read.events);
    assert_ne!(read.cursor.as_deref(), Some(cursor.as_str()));
    mock.take();
    mock.get(&comments, ok("comments.json"))
        .get(&issues, ok("issues.json"));
    let lost = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(lost.events, read.events, "the events not kept come again");
    assert!(mock
        .take()
        .iter()
        .all(|r| r.header("if-none-match").is_none()));
}

#[test]
fn reads_wait_their_interval_and_a_spent_rate_limit_waits_until_github_says() {
    let mock = Mock::start();
    let (settings, cursor) = quiet();
    mock.get("/user", ok("user.json"))
        .get(&format!("{APP}/issues/comments?"), empty("\"c\""))
        .get(&format!("{APP}/issues?"), empty("\"i\""));
    let source = mock
        .source(settings.clone())
        .with_timing(Duration::from_millis(800), Duration::from_secs(60));
    source.fetch(Some(&cursor)).unwrap();
    assert_eq!(mock.take().len(), 3);
    assert_eq!(
        source.fetch(Some(&cursor)).unwrap(),
        Fetched::default(),
        "not yet"
    );
    assert!(mock.take().is_empty());

    let reset = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs()
        + 600;
    mock.get(
        "/user",
        Reply::Answer(
            403,
            vec![
                ("x-ratelimit-remaining", "0".into()),
                ("x-ratelimit-reset", reset.to_string()),
            ],
            fixture("rate_limited.json"),
        ),
    );
    let limited = mock.source(settings);
    let error = limited.fetch(Some(&cursor)).unwrap_err();
    assert!(
        error.contains("rate limit") && error.contains("10 min"),
        "{error}"
    );
    assert_eq!(limited.problem().as_deref(), Some(error.as_str()));
    assert_eq!(limited.fetch(Some(&cursor)).unwrap(), Fetched::default());
    assert_eq!(
        mock.take().len(),
        1,
        "nothing is asked while the limit is spent"
    );
}

#[test]
fn a_repository_the_token_cannot_see_is_named_and_does_not_stop_the_others() {
    let mock = Mock::start();
    let (mut settings, cursor) = quiet();
    settings.repositories.push("octo/secret".into());
    mock.get("/user", ok("user.json"))
        .get(&format!("{APP}/issues/comments?"), ok("comments.json"))
        .get(&format!("{APP}/issues?"), empty("\"i\""))
        .get(
            "/repos/octo/secret/issues/comments?",
            status(404, "not_found.json"),
        );
    let source = mock.source(settings);
    let read = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(read.events.len(), 2);
    let kept = cursor_of(&read);
    assert!(kept.repos.contains_key("octo/app") && !kept.repos.contains_key("octo/secret"));
    let problem = source.problem().unwrap();
    assert!(problem.contains("octo/secret"), "{problem}");
}

#[test]
fn a_refused_token_says_so_and_no_error_carries_the_token() {
    let mock = Mock::start();
    let (settings, cursor) = quiet();
    mock.get("/user", status(401, "unauthorized.json"));
    let source = mock.source(settings.clone());
    let error = source.fetch(Some(&cursor)).unwrap_err();
    assert_eq!(
        error,
        "GitHub did not accept the token. Set it again in Settings > Bots."
    );

    let echoed = format!(r#"{{"message":"Body mentions {TOKEN}"}}"#);
    mock.on(
        "POST",
        &format!("{APP}/issues/12/comments"),
        Reply::Answer(422, Vec::new(), echoed),
    );
    let Posted::Failed(reason) = source.post("octo/app#12", "hi", None) else {
        panic!("a 422 made nothing");
    };
    assert!(
        !reason.contains(TOKEN) && reason.contains("<token>"),
        "{reason}"
    );

    let none = GithubSource::new(
        &mock.url,
        Box::new(|| Ok(None)),
        Box::new(move || Ok(settings.clone())),
    );
    assert!(none.fetch(None).unwrap_err().contains("No GitHub token"));
    assert!(matches!(
        none.post("octo/app#12", "hi", None),
        Posted::Failed(_)
    ));
}

#[test]
fn a_post_is_a_comment_marked_as_perch_and_failed_only_when_github_made_nothing() {
    let mock = Mock::start();
    let source = mock.source(settings(&["octo/app"]));
    let created = || Reply::Answer(201, Vec::new(), fixture("comment_created.json"));
    mock.on("POST", &format!("{APP}/issues/12/comments"), created());
    assert_eq!(
        source.post("octo/app#12", "Fixed in #13", None),
        Posted::Posted
    );
    let seen = mock.take();
    assert_eq!(seen[0].json()["body"], format!("Fixed in #13\n\n{MARKER}"));

    mock.on(
        "POST",
        &format!("{APP}/commits/abc1234/comments"),
        created(),
    );
    let file = Path::new("/tmp/report.txt");
    assert_eq!(
        source.post("octo/app@abc1234", "Done", Some(file)),
        Posted::Posted
    );
    let body = mock.take()[0].json()["body"].as_str().unwrap().to_string();
    assert!(body.contains("did not attach report.txt"), "{body}");

    mock.on("POST", &format!("{APP}/issues/12/comments"), created());
    let long = "x".repeat(COMMENT_LIMIT + 10);
    assert_eq!(source.post("octo/app#12", &long, None), Posted::Posted);
    let body = mock.take()[0].json()["body"].as_str().unwrap().to_string();
    assert_eq!(body.chars().count(), COMMENT_LIMIT);
    assert!(body.ends_with(MARKER));

    mock.on("POST", &format!("{APP}/issues/12/comments"), created());
    assert_eq!(
        source.refuse("octo/app#12", "bob", crate::bots::REFUSAL_NOTE),
        Posted::Posted
    );
    assert!(mock.take()[0].json()["body"]
        .as_str()
        .unwrap()
        .starts_with(crate::bots::REFUSAL_NOTE));

    mock.on(
        "POST",
        &format!("{APP}/issues/12/comments"),
        status(422, "validation_failed.json"),
    )
    .on(
        "POST",
        &format!("{APP}/issues/12/comments"),
        status(500, "not_found.json"),
    )
    .on("POST", &format!("{APP}/issues/12/comments"), Reply::Drop)
    .on("POST", &format!("{APP}/issues/12/comments"), Reply::Hang);
    assert!(matches!(
        source.post("octo/app#12", "a", None),
        Posted::Failed(_)
    ));
    for _ in 0..3 {
        let outcome = source.post("octo/app#12", "a", None);
        assert!(matches!(outcome, Posted::Unknown(_)), "{outcome:?}");
    }
    for thread in ["nope", "octo/app#x", "octo#1", "octo/app@xyz", "../x/y#1"] {
        assert!(
            matches!(source.post(thread, "a", None), Posted::Failed(_)),
            "{thread}"
        );
    }
    assert!(
        mock.take().len() == 4,
        "a thread that is not one is never asked"
    );
}

#[test]
fn a_mention_is_the_login_alone_in_any_case() {
    assert_eq!(
        without_mention("@perch-bot hi", "perch-bot").as_deref(),
        Some("hi")
    );
    assert_eq!(
        without_mention("hi @PERCH-BOT.", "perch-bot").as_deref(),
        Some("hi .")
    );
    assert_eq!(without_mention("hi @perch-botty", "perch-bot"), None);
    assert_eq!(without_mention("me@perch-bot.dev", "perch-bot"), None);
    assert_eq!(without_mention("@@perch-bot", "perch-bot"), None);
    assert_eq!(
        without_mention("@x then @perch-bot", "perch-bot").as_deref(),
        Some("@x then")
    );
    assert_eq!(without_mention("@anything", ""), None);
}

#[test]
fn a_bot_takes_only_the_github_settings_it_knows_and_never_repeats_a_value() {
    let bot = |config: Value| crate::protocol::BotDraft {
        id: None,
        name: "Triage".into(),
        project_id: "p1".into(),
        agent: "claude".into(),
        model: None,
        effort: None,
        instructions_file: None,
        approval: None,
        posting: None,
        allowlist: vec![crate::protocol::BotAllowEntry {
            source: KIND.into(),
            user_id: "alice".into(),
        }],
        sources: vec![crate::protocol::BotSource {
            kind: KIND.into(),
            config: Some(config),
        }],
    };
    let kept = crate::bots::validate(bot(json!({
        "repositories": ["octo/app", "octo/site.github.io"],
        "label": "perch",
        "checks": true
    })))
    .unwrap();
    assert_eq!(
        settings_of(kept.sources[0].config.as_ref(), vec!["alice".into()]),
        Settings {
            repositories: vec!["octo/app".into(), "octo/site.github.io".into()],
            label: Some("perch".into()),
            checks: true,
            allowed: vec!["alice".into()],
        }
    );
    for config in [
        json!({"token": TOKEN}),
        json!({"repositories": [TOKEN]}),
        json!({"repositories": "octo/app"}),
        json!({"repositories": ["octo/../x"]}),
        json!({"label": format!("{TOKEN}{TOKEN}")}),
        json!({"checks": "yes"}),
    ] {
        let refused = crate::bots::validate(bot(config.clone())).unwrap_err();
        assert!(!refused.contains(TOKEN), "{config}: {refused}");
    }
    assert!(crate::bots::validate(bot(json!({
        "repositories": (0..=MAX_REPOSITORIES).map(|n| format!("octo/r{n}")).collect::<Vec<_>>()
    })))
    .is_err());
}

/// The opt-in check against the real API with the owner's token, skipped unless set:
/// `PERCH_BOTS_LIVE_SECRETS` (an isolated probe's `bot-secrets.json`), `PERCH_BOTS_LIVE_GITHUB` (the
/// account in it, `<bot id>/github.token`), `PERCH_BOTS_LIVE_GITHUB_REPO` (`owner/name`) and, to post
/// one comment, `PERCH_BOTS_LIVE_GITHUB_ISSUE` (its number).
#[test]
fn live_check() {
    let (Ok(store), Ok(account), Ok(repo)) = (
        std::env::var("PERCH_BOTS_LIVE_SECRETS"),
        std::env::var("PERCH_BOTS_LIVE_GITHUB"),
        std::env::var("PERCH_BOTS_LIVE_GITHUB_REPO"),
    ) else {
        return;
    };
    let secrets = Arc::new(crate::secrets::SecretStore::file(store.into()));
    let settings = Settings {
        repositories: vec![repo.clone()],
        label: Some("perch".into()),
        checks: true,
        allowed: Vec::new(),
    };
    let source = GithubSource::new(
        API,
        Box::new(move || secrets.get(&account).map_err(|e| e.to_string())),
        Box::new(move || Ok(settings.clone())),
    )
    .with_timing(CALL_TIMEOUT, Duration::ZERO);
    let first = source.fetch(None).unwrap();
    assert_eq!(source.problem(), None);
    source.fetch(first.cursor.as_deref()).unwrap();
    if let Ok(issue) = std::env::var("PERCH_BOTS_LIVE_GITHUB_ISSUE") {
        assert_eq!(
            source.post(
                &format!("{repo}#{issue}"),
                "Perch live check: the GitHub source can post.",
                None
            ),
            Posted::Posted
        );
    }
}
