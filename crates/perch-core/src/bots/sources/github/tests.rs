//! The GitHub source against a mock REST API on 127.0.0.1 (a random port, its address given as the
//! source's `api`), answering with responses recorded from GitHub's documented shapes (the files
//! beside this one, trimmed). The token is an obviously fake one; no test reaches GitHub unless
//! `live_check`'s variables are set.
use super::*;
use crate::protocol::BotAllowEntry;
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
    /// Hold the request until the test says go, then reply.
    When(std::sync::mpsc::Receiver<()>, Box<Reply>),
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
        Reply::When(go, then) => {
            let _ = go.recv();
            respond(stream, Some(*then));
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
        allowed: vec!["11".into()],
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
            &format!("{APP}/issues/comments?sort=updated&per_page=100&direction=desc"),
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
            comments: Some(CommentCursor {
                since: "2026-11-22T10:00:00Z".into(),
                ids: vec![10],
                page: 0,
            }),
            issue: Some(12),
            event: Some(500),
            runs: Some(RunCursor {
                seen: vec!["900:1".into()],
            }),
        }
    );
    source.kept(first.cursor.as_deref());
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
        &format!("{APP}/issues/comments?sort=updated&per_page=100&direction=asc"),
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
        seen[0].path.ends_with("&since=2026-11-22T10:00:00Z&page=1"),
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
            ("octo/app:comment:11", "octo/app#12", "11"),
            ("octo/app:comment:15", "octo/app#12", "22"),
            ("octo/app:issue:14", "octo/app#14", "11"),
            ("octo/app:event:503", "octo/app#12", "11"),
            ("octo/app:run:902:1", "octo/app#13", "11"),
            ("octo/app:run:903:1", "octo/app@abc1234def5678", "11"),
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
        text(0).contains("perch spawn --name gh-12-app"),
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
        text(5).contains("perch spawn --name gh-abc1234-app"),
        "{}",
        text(5)
    );
    assert_eq!(
        cursor_of(&second).repos["octo/app"],
        RepoCursor {
            comments: Some(CommentCursor {
                since: "2026-11-22T10:09:00Z".into(),
                ids: vec![16],
                page: 0,
            }),
            issue: Some(14),
            event: Some(503),
            runs: Some(RunCursor {
                seen: ["900:1", "901:1", "902:1", "903:1"]
                    .map(String::from)
                    .to_vec(),
            }),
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
            comments: Some(CommentCursor {
                since: "2026-11-22T10:00:00Z".into(),
                ..CommentCursor::default()
            }),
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
    source.kept(first.cursor.as_deref());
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
    for thread in [
        "nope",
        "octo/app#x",
        "octo#1",
        "octo/app@xyz",
        "../x/y#1",
        "octo/app!run-9",
    ] {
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
        approval: None,
        posting: None,
        allowlist: vec![crate::protocol::BotAllowEntry {
            source: KIND.into(),
            user_id: "11".into(),
            name: Some("alice".into()),
        }],
        sources: vec![crate::protocol::BotSource {
            kind: KIND.into(),
            config: Some(config),
        }],
        instructions_file: None,
    };
    let kept = crate::bots::validate(bot(json!({
        "repositories": ["octo/app", "octo/site.github.io"],
        "label": "perch",
        "checks": true
    })))
    .unwrap();
    assert_eq!(
        settings_of(kept.sources[0].config.as_ref(), vec!["11".into()]),
        Settings {
            repositories: vec!["octo/app".into(), "octo/site.github.io".into()],
            label: Some("perch".into()),
            checks: true,
            allowed: vec!["11".into()],
        }
    );
    for config in [
        json!({"token": TOKEN}),
        json!({"repositories": [TOKEN]}),
        json!({"repositories": "octo/app"}),
        json!({"repositories": ["octo/../x"]}),
        json!({"label": format!("{TOKEN}{TOKEN}")}),
        json!({"label": format!("ghp_{}", "a1".repeat(18))}),
        json!({"label": format!("ask ghp_{}", "Z9".repeat(18))}),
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

fn person(login: &str, id: u64) -> Value {
    json!({"login": login, "id": id, "type": "User"})
}

fn comment(id: u64, at: &str, body: &str, who: &Value) -> Value {
    json!({
        "id": id,
        "issue_url": "https://api.github.com/repos/octo/app/issues/12",
        "html_url": format!("https://github.com/octo/app/issues/12#issuecomment-{id}"),
        "body": body,
        "user": who,
        "created_at": at,
        "updated_at": at
    })
}

fn answer(value: Value) -> Reply {
    Reply::Answer(200, Vec::new(), value.to_string())
}

/// A failed run of octo/app (repository id 7) started by `actor`, this attempt by `by`.
fn run(id: u64, attempt: u64, actor: &Value, by: &Value, event: &str) -> Value {
    json!({
        "id": id,
        "run_attempt": attempt,
        "name": "CI",
        "status": "completed",
        "conclusion": "failure",
        "event": event,
        "head_branch": "main",
        "head_sha": format!("{id:07x}"),
        "actor": actor,
        "triggering_actor": by,
        "pull_requests": [],
        "repository": {"id": 7, "full_name": "octo/app"},
        "html_url": format!("https://github.com/octo/app/actions/runs/{id}")
    })
}

fn runs(list: &[Value]) -> Reply {
    answer(json!({"total_count": list.len(), "workflow_runs": list}))
}

fn ids_of(fetched: &Fetched) -> Vec<&str> {
    fetched.events.iter().map(|e| e.event_id.as_str()).collect()
}

/// A cursor of `repos` past their first read: no comment yet, no issue, failed runs none seen.
fn later(repos: &[&str]) -> String {
    let mut cursor = Cursor::default();
    for repo in repos {
        cursor.repos.insert(
            repo.to_string(),
            RepoCursor {
                comments: Some(CommentCursor::default()),
                issue: Some(0),
                runs: Some(RunCursor::default()),
                ..RepoCursor::default()
            },
        );
    }
    serde_json::to_string(&cursor).unwrap()
}

const COMMENTS: &str = "/repos/octo/app/issues/comments?";
const ISSUES: &str = "/repos/octo/app/issues?";
const RUNS: &str = "/repos/octo/app/actions/runs?";

fn allow(user_id: &str, name: Option<&str>) -> BotAllowEntry {
    BotAllowEntry {
        source: KIND.into(),
        user_id: user_id.into(),
        name: name.map(str::to_string),
    }
}

#[test]
fn a_sender_is_their_account_id_so_a_renamed_login_keeps_its_place_and_a_reused_one_does_not() {
    let bot = crate::protocol::BotDraft {
        id: None,
        name: "Triage".into(),
        project_id: "p1".into(),
        agent: "claude".into(),
        model: None,
        effort: None,
        approval: None,
        posting: None,
        allowlist: vec![allow("11", Some("alice")), allow("12345", None)],
        sources: vec![crate::protocol::BotSource {
            kind: KIND.into(),
            config: None,
        }],
        instructions_file: None,
    };
    let at = "2026-11-22T10:00:00Z";
    let renamed = comment(40, at, "@perch-bot hi", &person("alice-new", 11));
    let renamed = comment_event("octo/app", &renamed, "perch-bot").unwrap();
    assert_eq!(
        (renamed.sender_id.as_str(), renamed.sender_name.as_str()),
        ("11", "alice-new")
    );
    assert!(crate::bots::allowed(&bot, KIND, &renamed.sender_id));
    let reused = comment(41, at, "@perch-bot hi", &person("alice", 99));
    let reused = comment_event("octo/app", &reused, "perch-bot").unwrap();
    assert_eq!(reused.sender_id, "99");
    assert!(!crate::bots::allowed(&bot, KIND, &reused.sender_id));
    assert!(
        !crate::bots::allowed(&bot, KIND, "12345"),
        "a login kept from before ids matches no one, even an id it spells"
    );
    // A failed run is let in by the same id.
    let source = GithubSource::new(
        "http://127.0.0.1:9",
        Box::new(|| Ok(None)),
        Box::new(|| Ok(Settings::default())),
    );
    let allowed = ["11".to_string()];
    let by = |who: &Value| {
        source
            .run_event(TOKEN, "octo/app", &run(70, 1, who, who, "push"), &allowed)
            .unwrap()
    };
    assert!(by(&person("alice-new", 11)).is_some());
    assert!(by(&person("alice", 99)).is_none());
}

#[test]
fn a_login_typed_in_settings_is_kept_by_its_account_id_and_a_kept_one_is_never_looked_up_again() {
    let mock = Mock::start();
    mock.get(
        "/users/alice",
        answer(json!({"login": "Alice", "id": 11, "type": "User"})),
    )
    .get("/users/ghost", status(404, "not_found.json"))
    .get(
        "/users/octo",
        answer(json!({"login": "octo", "id": 5, "type": "Organization"})),
    );
    let telegram = BotAllowEntry {
        source: "telegram".into(),
        user_id: "7".into(),
        name: None,
    };
    let kept = vec![allow("bob", None), allow("22", Some("carol"))];
    let mut asked = Vec::new();
    let list = resolve_allowlist(
        &kept,
        vec![
            allow("alice", None),
            allow("bob", None),
            allow("22", Some("carol")),
            telegram.clone(),
        ],
        |login| {
            asked.push(login.to_string());
            lookup_login(&mock.url, TOKEN, login)
        },
    )
    .unwrap();
    assert_eq!(
        list,
        [
            allow("11", Some("Alice")),
            allow("bob", None),
            allow("22", Some("carol")),
            telegram
        ]
    );
    assert_eq!(
        asked,
        ["alice"],
        "the old login-only entry is not looked up"
    );
    let lookup = |login: &str| lookup_login(&mock.url, TOKEN, login);
    let refused = resolve_allowlist(&[], vec![allow("ghost", None)], lookup).unwrap_err();
    assert_eq!(refused, "GitHub has no account ghost.");
    let refused = resolve_allowlist(&[], vec![allow("octo", None)], lookup).unwrap_err();
    assert!(refused.contains("not a person's"), "{refused}");
    let refused = resolve_allowlist(&[], vec![allow(TOKEN, None)], |_| unreachable!()).unwrap_err();
    assert!(!refused.contains(TOKEN), "{refused}");
    let seen = mock.take();
    assert!(seen
        .iter()
        .all(|r| r.header("authorization") == Some(format!("Bearer {TOKEN}").as_str())));
}

#[test]
fn the_comment_at_the_enrollment_boundary_is_not_passed_and_a_time_shared_across_pages_is_read_through(
) {
    let mock = Mock::start();
    let alice = person("alice", 11);
    let settings = Settings {
        repositories: vec!["octo/app".into()],
        ..Settings::default()
    };
    let (t1, t2, t3) = (
        "2026-11-22T10:00:00Z",
        "2026-11-22T11:00:00Z",
        "2026-11-22T12:00:00Z",
    );
    let old = comment(10, t1, "@perch-bot an old question", &alice);
    mock.get("/user", ok("user.json"))
        .get(
            COMMENTS,
            answer(json!([
                old,
                comment(9, "2026-11-22T09:00:00Z", "older", &alice)
            ])),
        )
        .get(ISSUES, answer(json!([])));
    let source = mock.source(settings);
    let first = source.fetch(None).unwrap();
    assert!(first.events.is_empty());
    assert_eq!(
        cursor_of(&first).repos["octo/app"].comments,
        Some(CommentCursor {
            since: t1.into(),
            ids: vec![10],
            page: 0
        })
    );
    source.kept(first.cursor.as_deref());
    mock.take();

    // GitHub's since takes in the boundary's own time, so the old mention comes back: it is not
    // passed. A full page of comments sharing one time goes on to the next page.
    let tied: Vec<Value> = (100..199)
        .map(|id| comment(id, t2, "no mention", &alice))
        .collect();
    let page1: Vec<Value> = std::iter::once(old.clone()).chain(tied.clone()).collect();
    let asked = comment(300, t2, "@perch-bot please look", &alice);
    mock.get(COMMENTS, answer(json!(page1)))
        .get(COMMENTS, answer(json!([asked])))
        .get(ISSUES, answer(json!([])));
    let second = source.fetch(first.cursor.as_deref()).unwrap();
    assert_eq!(ids_of(&second), ["octo/app:comment:300"]);
    let paths: Vec<String> = mock.take().into_iter().map(|r| r.path).collect();
    assert!(
        paths[0].ends_with(&format!("since={t1}&page=1")),
        "{paths:?}"
    );
    assert!(
        paths[1].ends_with(&format!("since={t1}&page=2")),
        "{paths:?}"
    );
    let boundary = cursor_of(&second).repos["octo/app"]
        .comments
        .clone()
        .unwrap();
    assert_eq!(boundary.since, t2);
    assert_eq!(boundary.ids.len(), 100);
    source.kept(second.cursor.as_deref());

    // The next read starts at that time: the hundred already seen fill page 1, and what is new
    // after them on page 2 passes.
    let mut seen_again = tied;
    seen_again.push(asked.clone());
    mock.get(COMMENTS, answer(json!(seen_again)))
        .get(
            COMMENTS,
            answer(json!([comment(301, t3, "@perch-bot and this", &alice)])),
        )
        .get(ISSUES, answer(json!([])));
    let third = source.fetch(second.cursor.as_deref()).unwrap();
    assert_eq!(ids_of(&third), ["octo/app:comment:301"]);
    assert_eq!(
        cursor_of(&third).repos["octo/app"].comments,
        Some(CommentCursor {
            since: t3.into(),
            ids: vec![301],
            page: 0
        })
    );
    let paths: Vec<String> = mock.take().into_iter().map(|r| r.path).collect();
    assert!(
        paths[0].contains(&format!("since={t2}&page=1")),
        "{paths:?}"
    );
}

#[test]
fn a_failed_run_is_seen_whenever_it_fails_each_failing_attempt_once_and_gated_on_who_started_it() {
    let mock = Mock::start();
    let (alice, mallory) = (person("alice", 11), person("mallory", 66));
    let settings = Settings {
        repositories: vec!["octo/app".into()],
        checks: true,
        allowed: vec!["11".into()],
        ..Settings::default()
    };
    let source = mock.source(settings);
    let read = |cursor: Option<&str>, failed: &[Value]| {
        mock.get(COMMENTS, answer(json!([])))
            .get(ISSUES, answer(json!([])))
            .get(RUNS, runs(failed));
        let fetched = source.fetch(cursor).unwrap();
        source.kept(fetched.cursor.as_deref());
        let runs_asked = mock
            .take()
            .into_iter()
            .find(|r| r.path.starts_with(RUNS))
            .unwrap();
        assert!(
            runs_asked.path.contains("status=failure&created=%3E%3D"),
            "{}",
            runs_asked.path
        );
        fetched
    };
    mock.get("/user", ok("user.json"));
    // Enrolled while runs A (901) and B (902) still run.
    let first = read(None, &[]);
    assert!(first.events.is_empty());
    let b = run(902, 1, &alice, &alice, "push");
    let second = read(first.cursor.as_deref(), std::slice::from_ref(&b));
    assert_eq!(ids_of(&second), ["octo/app:run:902:1"]);
    // The older run A fails after the newer B: still seen.
    let a = run(901, 1, &alice, &alice, "push");
    let third = read(second.cursor.as_deref(), &[b.clone(), a]);
    assert_eq!(ids_of(&third), ["octo/app:run:901:1"]);
    // A rerun of A that fails again is a new job. A run alice started but mallory reran is
    // mallory's attempt and does not pass; one mallory started and alice reran does.
    let fourth = read(
        third.cursor.as_deref(),
        &[
            run(904, 2, &mallory, &alice, "push"),
            run(903, 2, &alice, &mallory, "push"),
            b,
            run(901, 2, &alice, &alice, "push"),
        ],
    );
    assert_eq!(
        ids_of(&fourth),
        ["octo/app:run:901:2", "octo/app:run:904:2"]
    );
    assert!(fourth.events[0].text.contains("(attempt 2)"));
}

#[test]
fn a_pull_requests_failed_run_is_answered_on_its_one_pull_request_or_nowhere() {
    let mock = Mock::start();
    let alice = person("alice", 11);
    let settings = Settings {
        repositories: vec!["octo/app".into()],
        checks: true,
        allowed: vec!["11".into()],
        ..Settings::default()
    };
    // A fork's run lists no pull request: it is found by its head in the watched repository.
    let mut fork = run(910, 1, &alice, &alice, "pull_request");
    fork["head_branch"] = json!("patch 1");
    fork["head_repository"] = json!({"owner": {"login": "forker"}});
    // Two pull requests of the watched repository with the same head: Perch does not pick one.
    let mut ambiguous = run(911, 1, &alice, &alice, "pull_request");
    let sha = ambiguous["head_sha"].clone();
    ambiguous["pull_requests"] = json!([
        {"number": 30, "head": {"sha": sha}, "base": {"repo": {"id": 7}}},
        {"number": 31, "head": {"sha": sha}, "base": {"repo": {"id": 7}}},
        {"number": 32, "head": {"sha": sha}, "base": {"repo": {"id": 8}}}
    ]);
    mock.get("/user", ok("user.json"))
        .get(COMMENTS, answer(json!([])))
        .get(ISSUES, answer(json!([])))
        .get(RUNS, runs(&[ambiguous, fork.clone()]))
        .get(
            "/repos/octo/app/pulls?state=all&head=forker%3Apatch%201",
            answer(json!([
                {"number": 21, "head": {"sha": fork["head_sha"]}, "base": {"repo": {"full_name": "Octo/App"}}},
                {"number": 22, "head": {"sha": fork["head_sha"]}, "base": {"repo": {"full_name": "forker/app"}}}
            ])),
        );
    let source = mock.source(settings);
    let read = source.fetch(Some(&later(&["octo/app"]))).unwrap();
    let threads: Vec<&str> = read.events.iter().map(|e| e.thread_id.as_str()).collect();
    assert_eq!(threads, ["octo/app#21", "octo/app!run-911"]);
    assert!(
        read.events[1]
            .text
            .contains("matches pull requests #30, #31"),
        "{}",
        read.events[1].text
    );
    mock.take();
    let Posted::Failed(reason) = source.post("octo/app!run-911", "the fix", None) else {
        panic!("a run Perch could not place is posted nowhere");
    };
    assert!(reason.contains("could not tell where"), "{reason}");
    assert!(mock.take().is_empty());
}

#[test]
fn a_write_never_follows_a_redirect_and_is_posted_only_when_github_made_the_comment() {
    let mock = Mock::start();
    let source = mock.source(settings(&["octo/app"]));
    let path = format!("{APP}/issues/12/comments");
    mock.on(
        "POST",
        &path,
        Reply::Answer(
            301,
            vec![(
                "Location",
                format!("{}/repos/octo/moved/issues/12/comments", mock.url),
            )],
            r#"{"message":"Moved Permanently"}"#.into(),
        ),
    )
    .get("/repos/octo/moved/issues/12/comments", answer(json!([])));
    let Posted::Failed(reason) = source.post("octo/app#12", "hi", None) else {
        panic!("a redirect made nothing");
    };
    assert!(reason.contains("redirect"), "{reason}");
    let seen = mock.take();
    assert_eq!(seen.len(), 1, "{seen:?}");
    assert_eq!(seen[0].method, "POST");
    mock.replies.lock().unwrap().clear();

    // A success that is not a new comment cannot say it was posted.
    mock.on("POST", &path, answer(json!([]))).on(
        "POST",
        &path,
        Reply::Answer(201, Vec::new(), "{}".into()),
    );
    for _ in 0..2 {
        let outcome = source.post("octo/app#12", "hi", None);
        assert!(matches!(outcome, Posted::Unknown(_)), "{outcome:?}");
    }
}

#[test]
fn a_secondary_limit_waits_a_minute_and_longer_for_reads_and_posts_alike() {
    let mock = Mock::start();
    let (settings, cursor) = quiet();
    let secondary = Reply::Answer(
        403,
        Vec::new(),
        json!({"message": "You have exceeded a secondary rate limit. Please wait a few minutes before you try again."})
            .to_string(),
    );
    mock.get("/user", ok("user.json")).get(COMMENTS, secondary);
    let source = mock.source(settings.clone());
    let read = source.fetch(Some(&cursor)).unwrap();
    assert!(read.events.is_empty());
    assert_eq!(
        read.cursor.as_deref(),
        Some(cursor.as_str()),
        "nothing moved"
    );
    let problem = source.problem().unwrap();
    assert!(
        problem.contains("rate limit") && problem.contains("1 min"),
        "{problem}"
    );
    assert!(source.cooling().unwrap() > Duration::from_secs(55));
    assert_eq!(source.fetch(Some(&cursor)).unwrap(), Fetched::default());
    assert!(matches!(
        source.post("octo/app#12", "hi", None),
        Posted::Failed(reason) if reason.contains("rate limit")
    ));
    assert_eq!(mock.take().len(), 2, "nothing is asked while it waits");
    assert_eq!(
        source.slow_down(None),
        Duration::from_secs(120),
        "again: twice as long"
    );

    // A 403 that is the token's permissions is not a limit: no wait.
    let other = mock.source(settings);
    mock.get("/user", ok("user.json")).get(
        COMMENTS,
        Reply::Answer(
            403,
            Vec::new(),
            json!({"message": "Resource not accessible by personal access token"}).to_string(),
        ),
    );
    other.fetch(Some(&cursor)).unwrap();
    assert!(other
        .problem()
        .unwrap()
        .contains("does not let this token read octo/app"));
    assert_eq!(other.cooling(), None);
    // A post GitHub throttles is not posted nor tried again, and reads wait for it too.
    mock.on(
        "POST",
        &format!("{APP}/issues/12/comments"),
        Reply::Answer(429, Vec::new(), "{}".into()),
    );
    assert!(matches!(
        other.post("octo/app#12", "hi", None),
        Posted::Failed(_)
    ));
    assert_eq!(other.fetch(Some(&cursor)).unwrap(), Fetched::default());
    assert_eq!(mock.take().len(), 3);
}

#[test]
fn a_repository_is_one_whatever_case_it_is_written_in() {
    assert_eq!(
        settings_of(
            Some(&json!({"repositories": ["Octo/App", "octo/app"]})),
            Vec::new()
        )
        .repositories,
        ["octo/app"]
    );
    let mock = Mock::start();
    let (mut settings, _) = quiet();
    settings.repositories = vec!["Octo/App".into(), "octo/APP".into()];
    let mut cursor = Cursor::default();
    cursor.repos.insert(
        "Octo/App".into(),
        RepoCursor {
            comments: Some(CommentCursor {
                since: "2026-11-22T10:00:00Z".into(),
                ..CommentCursor::default()
            }),
            issue: Some(12),
            ..RepoCursor::default()
        },
    );
    mock.get("/user", ok("user.json"))
        .get(COMMENTS, ok("comments.json"))
        .get(ISSUES, answer(json!([])));
    let source = mock.source(settings);
    let read = source
        .fetch(Some(&serde_json::to_string(&cursor).unwrap()))
        .unwrap();
    assert_eq!(
        ids_of(&read),
        ["octo/app:comment:11", "octo/app:comment:15"],
        "the stored position is kept, and read once"
    );
    assert_eq!(
        cursor_of(&read).repos.keys().collect::<Vec<_>>(),
        ["octo/app"]
    );
    assert_eq!(mock.take().len(), 3);
}

#[test]
fn a_failing_repository_does_not_hold_back_the_others_and_a_limit_keeps_what_was_read() {
    for repos in [["octo/app", "octo/broken"], ["octo/broken", "octo/app"]] {
        let mock = Mock::start();
        let (mut settings, _) = quiet();
        settings.repositories = repos.iter().map(|repo| repo.to_string()).collect();
        let cursor = later(&repos);
        mock.get("/user", ok("user.json"))
            .get(COMMENTS, ok("comments.json"))
            .get(ISSUES, answer(json!([])))
            .get(
                "/repos/octo/broken/issues/comments?",
                Reply::Answer(502, Vec::new(), "{}".into()),
            );
        let source = mock.source(settings);
        let read = source.fetch(Some(&cursor)).unwrap();
        assert_eq!(ids_of(&read).len(), 2, "{repos:?}");
        let kept = cursor_of(&read);
        let stored: Cursor = serde_json::from_str(&cursor).unwrap();
        assert_eq!(kept.repos["octo/broken"], stored.repos["octo/broken"]);
        assert_ne!(kept.repos["octo/app"], stored.repos["octo/app"]);
        assert!(source.problem().unwrap().contains("octo/broken"));
    }
    let reset = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs()
        + 600;
    let spent = || {
        Reply::Answer(
            403,
            vec![
                ("x-ratelimit-remaining", "0".into()),
                ("x-ratelimit-reset", reset.to_string()),
            ],
            fixture("rate_limited.json"),
        )
    };
    for (repos, events) in [
        (["octo/app", "octo/site"], 0),
        (["octo/site", "octo/app"], 2),
    ] {
        let mock = Mock::start();
        let (mut settings, _) = quiet();
        settings.repositories = repos.iter().map(|repo| repo.to_string()).collect();
        mock.get("/user", ok("user.json")).get(COMMENTS, spent());
        if events > 0 {
            mock.get("/repos/octo/site/issues/comments?", ok("comments.json"))
                .get("/repos/octo/site/issues?", answer(json!([])));
        }
        let source = mock.source(settings);
        let read = source.fetch(Some(&later(&repos))).unwrap();
        assert_eq!(read.events.len(), events, "{repos:?}");
        assert!(source.problem().unwrap().contains("rate limit"));
        assert_eq!(
            mock.take().len(),
            2 + 2 * usize::from(events > 0),
            "nothing is asked after the limit"
        );
    }
}

#[test]
fn an_eventful_read_the_engine_did_not_keep_is_asked_again_in_full_even_at_the_same_cursor() {
    let mock = Mock::start();
    let (settings, cursor) = quiet();
    let tagged = |body: &str| Reply::Answer(200, vec![("ETag", "\"c1\"".into())], fixture(body));
    mock.get("/user", ok("user.json"))
        .get(COMMENTS, tagged("comments.json"))
        .get(ISSUES, empty("\"i1\""));
    let source = mock.source(settings);
    let read = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(read.events.len(), 2);
    mock.take();
    // The engine could not keep it, yet hands back the very cursor that read returned: no ETag
    // counts, and the events come again.
    mock.get(COMMENTS, tagged("comments.json"))
        .get(ISSUES, empty("\"i1\""));
    let again = source.fetch(read.cursor.as_deref()).unwrap();
    assert!(mock
        .take()
        .iter()
        .all(|r| r.header("if-none-match").is_none()));
    // Once it says it kept one, that read's ETags count.
    source.kept(again.cursor.as_deref());
    mock.get(COMMENTS, unchanged()).get(ISSUES, unchanged());
    source.fetch(again.cursor.as_deref()).unwrap();
    assert!(mock
        .take()
        .iter()
        .all(|r| r.header("if-none-match").is_some()));
}

#[test]
fn a_jobs_branch_keeps_the_issue_number_however_long_the_repository_name() {
    let hint = job_hint(&format!("octo/{}", "a".repeat(100)), "12345");
    let name = hint
        .split("--name ")
        .nth(1)
        .and_then(|rest| rest.split('`').next())
        .unwrap();
    let branch = crate::worktree::slugify_task_name(name);
    assert!(branch.starts_with("gh-12345-"), "{branch}");
}

#[test]
fn times_are_written_as_github_writes_them() {
    assert_eq!(utc_time(0), "1970-01-01T00:00:00Z");
    assert_eq!(utc_time(951_782_400), "2000-02-29T00:00:00Z");
    assert_eq!(utc_time(1_795_359_845), "2026-11-22T15:04:05Z");
    assert_eq!(utc_time(4_107_628_799), "2100-03-01T23:59:59Z");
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

#[test]
fn an_events_link_is_its_https_page_without_the_comment_part() {
    assert_eq!(
        link_of("https://github.com/octo/app/issues/5#issuecomment-1").as_deref(),
        Some("https://github.com/octo/app/issues/5")
    );
    assert_eq!(
        link_of("https://github.com/octo/app/pull/7").as_deref(),
        Some("https://github.com/octo/app/pull/7")
    );
    assert_eq!(link_of("http://github.com/octo/app/pull/7"), None);
    assert_eq!(link_of(""), None);
}

/// Clear or Delete closes the connector while a read waits on GitHub: that request finishes and what it found
/// stands, and nothing more is asked with the retired token: not the read's next page, not a later read or post.
#[test]
fn a_close_while_a_read_waits_on_github_asks_nothing_more() {
    let (go, wait) = std::sync::mpsc::channel();
    let mock = Mock::start();
    mock.get("/user", ok("user.json")).get(
        &format!("{APP}/issues/comments?"),
        Reply::When(wait, Box::new(ok("comments_newest.json"))),
    );
    let source = Arc::new(mock.source(settings(&["octo/app"])));
    let reading = {
        let source = source.clone();
        std::thread::spawn(move || source.fetch(None))
    };
    let deadline = Instant::now() + Duration::from_secs(5);
    while mock.seen.lock().unwrap().len() < 2 {
        assert!(Instant::now() < deadline, "the read never reached the mock");
        std::thread::sleep(Duration::from_millis(10));
    }
    source.close();
    go.send(()).unwrap();
    let read = reading.join().unwrap();
    assert!(
        read.is_ok(),
        "the read that was asked ends as it ended: {read:?}"
    );
    assert!(
        source
            .problem()
            .is_some_and(|problem| problem.contains("closed")),
        "the next page was not asked: {:?}",
        source.problem()
    );
    assert!(source.fetch(None).is_err());
    assert!(matches!(
        source.post("octo/app#1", "Done.", None),
        Posted::Failed(_)
    ));
    let paths: Vec<String> = mock.take().into_iter().map(|seen| seen.path).collect();
    assert_eq!(paths.len(), 2, "nothing after the close: {paths:?}");
    assert!(paths[1].starts_with(&format!("{APP}/issues/comments?")));
}
