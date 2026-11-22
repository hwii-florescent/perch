//! The Linear source against a mock GraphQL endpoint on 127.0.0.1 (a random port, its address given
//! as the source's `api`), answering with responses recorded from Linear's schema (the files beside
//! this one). The key is an obviously fake one; no test reaches Linear unless `live_check`'s
//! variables are set.
use super::*;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::JoinHandle;

const KEY: &str = "lin_api_TEST-fake-key-not-real";

fn fixture(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src/bots/sources/linear")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

/// What the mock does with the next request.
enum Reply {
    Answer(u16, String),
    /// Read the request, then close without a word: it may have been done.
    Drop,
    /// Read the request and say nothing until the client gives up.
    Hang,
}

fn ok(name: &str) -> Reply {
    Reply::Answer(200, fixture(name))
}

/// A request the mock took: its Authorization header and its GraphQL body.
#[derive(Debug, Clone)]
struct Seen {
    authorization: String,
    body: Value,
}

impl Seen {
    fn variables(&self) -> &Value {
        &self.body["variables"]
    }
}

struct Mock {
    url: String,
    seen: Arc<Mutex<Vec<Seen>>>,
    replies: Arc<Mutex<VecDeque<Reply>>>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Mock {
    fn start(replies: Vec<Reply>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/graphql", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let replies = Arc::new(Mutex::new(VecDeque::from(replies)));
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
                seen2.lock().unwrap().push(request);
                let reply = replies2.lock().unwrap().pop_front();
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

    fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    fn source_with(&self, settings: Settings) -> LinearSource {
        LinearSource::new(
            &self.url,
            Box::new(|| Ok(Some(KEY.to_string()))),
            Box::new(move || Ok(settings.clone())),
        )
        .with_limits(Duration::from_millis(800), Duration::ZERO)
    }

    fn source(&self) -> LinearSource {
        self.source_with(Settings {
            team: "ENG".into(),
            label: Some("perch".into()),
        })
    }
}

impl Drop for Mock {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(
            self.url
                .trim_start_matches("http://")
                .trim_end_matches("/graphql"),
        );
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
        assert!(
            self.replies.lock().unwrap().is_empty() || std::thread::panicking(),
            "every scripted reply was asked for"
        );
    }
}

fn read_request(stream: &TcpStream) -> Option<Seen> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    line.split_whitespace().nth(1)?;
    let mut length = 0usize;
    let mut authorization = String::new();
    loop {
        let mut header = String::new();
        reader.read_line(&mut header).ok()?;
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        let (name, value) = header.split_once(':')?;
        match name.trim().to_ascii_lowercase().as_str() {
            "content-length" => length = value.trim().parse().ok()?,
            "authorization" => authorization = value.trim().to_string(),
            _ => {}
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some(Seen {
        authorization,
        body: serde_json::from_slice(&body).unwrap_or(Value::Null),
    })
}

fn respond(mut stream: TcpStream, reply: Option<Reply>) {
    match reply {
        Some(Reply::Answer(code, body)) => {
            let _ = write!(
                stream,
                "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
        Some(Reply::Drop) | None => {}
        Some(Reply::Hang) => std::thread::sleep(Duration::from_millis(1500)),
    }
}

fn cursor(text: &Option<String>) -> Cursor {
    serde_json::from_str(text.as_deref().unwrap()).unwrap()
}

#[test]
fn a_read_passes_issues_handed_to_the_bot_and_comments_that_mention_it_and_moves_past_everything() {
    let mock = Mock::start(vec![ok("poll.json"), ok("poll_empty.json")]);
    let source = mock.source();
    let start = Cursor {
        viewer: "u-bot".into(),
        issues: "2026-11-22T20:00:00.000Z".into(),
        comments: "2026-11-22T20:00:00.000Z".into(),
    };
    let fetched = source.fetch(Some(&cursor_text(&start))).unwrap();
    let ids: Vec<&str> = fetched.events.iter().map(|e| e.event_id.as_str()).collect();
    assert_eq!(
        ids,
        ["issue:i-1", "issue:i-2", "comment:c-1", "comment:c-2"],
        "oldest first"
    );

    let assigned = &fetched.events[0];
    assert_eq!(assigned.thread_id, "i-1");
    assert_eq!(
        (assigned.sender_id.as_str(), assigned.sender_name.as_str()),
        ("u-ana", "Ana Lima"),
        "who assigned it, not who changed it last"
    );
    assert_eq!(
        assigned.text,
        "Linear issue ENG-1, assigned to you: Fix the build\nhttps://linear.app/acme/issue/ENG-1/fix-the-build\n\nIt fails on main."
    );
    let labelled = &fetched.events[1];
    assert_eq!(
        labelled.sender_id, "u-ana",
        "who added the label (any case), not the creator"
    );
    assert!(labelled
        .text
        .starts_with("Linear issue ENG-2, labelled perch: Label me\nhttps://"));
    let mention = &fetched.events[2];
    assert_eq!(
        mention.thread_id, "i-1:c-1",
        "a root comment is answered in its own thread"
    );
    assert!(
        mention.text.contains("https://linear.app/acme/issue/ENG-1"),
        "the issue link is in the message"
    );
    assert!(mention.text.ends_with("@perchbot can you look?"));
    let reply = &fetched.events[3];
    assert_eq!(
        reply.thread_id, "i-1:c-1",
        "a reply is answered in its root's thread"
    );
    assert_eq!(reply.sender_id, "u-cy");

    // Past everything read, the skipped ones too, so they are not asked for again.
    let next = cursor(&fetched.cursor);
    assert_eq!(next.issues, "2026-11-22T20:03:00.000Z");
    assert_eq!(next.comments, "2026-11-22T20:07:00.000Z");
    let again = source.fetch(fetched.cursor.as_deref()).unwrap();
    assert!(again.events.is_empty());
    assert_eq!(cursor(&again.cursor), next, "nothing new keeps the place");

    let seen = mock.seen();
    assert_eq!(
        seen[0].authorization, KEY,
        "a personal key goes bare in Authorization"
    );
    let vars = seen[0].variables();
    assert_eq!(vars["team"], json!({"key": {"eqIgnoreCase": "ENG"}}));
    assert_eq!(
        vars["issues"]["updatedAt"]["gte"],
        "2026-11-22T20:00:00.000Z"
    );
    assert_eq!(
        vars["issues"]["or"][0],
        json!({"assignee": {"isMe": {"eq": true}}})
    );
    assert_eq!(
        vars["issues"]["or"][1]["labels"]["some"]["name"]["eqIgnoreCase"],
        "perch"
    );
    assert_eq!(
        vars["comments"]["user"],
        json!({"isMe": {"eq": false}}),
        "the bot's own comments are not read"
    );
    assert_eq!(
        seen[1].variables()["comments"]["updatedAt"]["gte"],
        "2026-11-22T20:07:00.000Z"
    );
}

#[test]
fn the_same_issue_or_comment_read_twice_is_the_same_event() {
    let mock = Mock::start(vec![ok("poll.json"), ok("poll.json")]);
    let source = mock.source();
    let first = source.fetch(None).unwrap();
    let second = source.fetch(first.cursor.as_deref()).unwrap();
    assert_eq!(first.events, second.events, "the engine keeps each id once");
}

#[test]
fn without_a_label_only_assignment_and_mentions_hand_over() {
    let mock = Mock::start(vec![ok("poll.json")]);
    let source = mock.source_with(Settings {
        team: "ENG".into(),
        label: None,
    });
    let fetched = source.fetch(None).unwrap();
    assert!(!fetched.events.iter().any(|e| e.event_id == "issue:i-2"));
    assert_eq!(
        mock.seen()[0].variables()["issues"]["or"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
}

#[test]
fn a_new_bot_starts_a_few_minutes_back_and_another_keys_user_starts_afresh() {
    let mock = Mock::start(vec![ok("poll_empty.json"), ok("poll_other_viewer.json")]);
    let source = mock.source();
    let before = iso_utc(SystemTime::now() - START_BACK - Duration::from_secs(5));
    let after = iso_utc(SystemTime::now() - START_BACK + Duration::from_secs(5));
    let fetched = source.fetch(None).unwrap();
    let since = mock.seen()[0].variables()["issues"]["updatedAt"]["gte"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        before < since && since < after,
        "{since} is about five minutes ago"
    );
    assert_eq!(cursor(&fetched.cursor).viewer, "u-bot");

    let old = Cursor {
        viewer: "u-bot".into(),
        issues: "2026-01-01T00:00:00.000Z".into(),
        comments: "2026-01-01T00:00:00.000Z".into(),
    };
    let other = source.fetch(Some(&cursor_text(&old))).unwrap();
    assert!(
        other.events.is_empty(),
        "nothing the old place found is passed for a new person"
    );
    let fresh = cursor(&other.cursor);
    assert_eq!(fresh.viewer, "u-new");
    assert!(fresh.issues > old.issues);
    assert!(source.fetch(Some("not a cursor")).is_err());
}

#[test]
fn reads_are_spaced_out_for_linears_rate_limit() {
    let mock = Mock::start(vec![ok("poll_empty.json")]);
    let source = mock
        .source()
        .with_limits(Duration::from_millis(800), Duration::from_secs(60));
    source.fetch(None).unwrap();
    assert_eq!(
        source.fetch(None).unwrap(),
        Fetched::default(),
        "too soon: nothing asked, place kept"
    );
    assert_eq!(mock.seen().len(), 1);
}

#[test]
fn a_refused_key_a_rate_limit_or_a_missing_team_says_so_without_the_key() {
    let echo = format!(
        r#"{{"errors":[{{"message":"bad header {KEY}","extensions":{{"code":"INVALID_INPUT"}}}}]}}"#
    );
    let mock = Mock::start(vec![
        Reply::Answer(400, fixture("auth_error.json")),
        Reply::Answer(400, fixture("ratelimited.json")),
        ok("poll_no_team.json"),
        Reply::Answer(400, echo),
        Reply::Answer(500, "upstream".into()),
    ]);
    let source = mock.source();
    let auth = source.fetch(None).unwrap_err();
    assert!(auth.contains("did not accept the API key"), "{auth}");
    assert!(source.fetch(None).unwrap_err().contains("limiting"));
    let team = source.fetch(None).unwrap_err();
    assert!(team.contains("no team ENG"), "{team}");
    let echoed = source.fetch(None).unwrap_err();
    assert!(
        !echoed.contains(KEY) && echoed.contains("<key>"),
        "{echoed}"
    );
    assert!(source.fetch(None).unwrap_err().contains("HTTP 500"));
}

#[test]
fn without_a_key_nothing_is_asked() {
    let mock = Mock::start(vec![]);
    let source = LinearSource::new(
        &mock.url,
        Box::new(|| Ok(None)),
        Box::new(|| settings_of(&json!({"team": "ENG"}))),
    );
    assert!(source
        .fetch(None)
        .unwrap_err()
        .contains("No Linear API key"));
    assert!(matches!(source.post("i-1", "hi", None), Posted::Failed(_)));
    assert!(mock.seen().is_empty());
}

#[test]
fn a_reply_is_a_comment_on_the_issue_in_the_thread_it_answers() {
    let mock = Mock::start(vec![
        ok("comment_created.json"),
        ok("comment_created.json"),
        ok("comment_created.json"),
    ]);
    let source = mock.source();
    assert_eq!(
        source.post("i-1", "Done: the build is green.", None),
        Posted::Posted
    );
    assert_eq!(source.post("i-1:c-1", "Looking now.", None), Posted::Posted);
    assert_eq!(
        source.refuse("i-1:c-1", "u-zed", crate::bots::REFUSAL_NOTE),
        Posted::Posted
    );
    let seen = mock.seen();
    assert!(seen[0].body["query"]
        .as_str()
        .unwrap()
        .contains("commentCreate"));
    assert_eq!(
        seen[0].variables()["input"],
        json!({"issueId": "i-1", "body": "Done: the build is green."})
    );
    assert_eq!(
        seen[1].variables()["input"],
        json!({"issueId": "i-1", "parentId": "c-1", "body": "Looking now."})
    );
    assert_eq!(
        seen[2].variables()["input"]["body"],
        crate::bots::REFUSAL_NOTE,
        "a refusal is a comment in the same thread"
    );
    assert_eq!(seen[2].variables()["input"]["parentId"], "c-1");
}

#[test]
fn a_post_is_failed_only_when_linear_certainly_took_nothing() {
    let mock = Mock::start(vec![
        Reply::Answer(400, fixture("comment_refused.json")),
        ok("comment_unsuccessful.json"),
        Reply::Answer(200, fixture("internal_error.json")),
        Reply::Answer(502, "bad gateway".into()),
        Reply::Answer(200, "not json".into()),
        Reply::Drop,
        Reply::Hang,
    ]);
    let source = mock.source();
    let refused = source.post("i-1", "x", None);
    assert!(
        matches!(&refused, Posted::Failed(reason) if reason.contains("Could not find referenced Issue")),
        "{refused:?}"
    );
    assert!(
        matches!(source.post("i-1", "x", None), Posted::Failed(_)),
        "success: false made nothing"
    );
    for _ in 0..5 {
        let post = source.post("i-1", "x", None);
        assert!(matches!(post, Posted::Unknown(_)), "{post:?}");
    }
    // Nothing sent: no file upload, nothing to say, no thread, nobody listening.
    let file = std::env::temp_dir().join("perch-linear-file.txt");
    assert!(matches!(
        source.post("i-1", "x", Some(&file)),
        Posted::Failed(_)
    ));
    assert!(matches!(source.post("i-1", "  ", None), Posted::Failed(_)));
    assert!(matches!(source.post("i-1:", "x", None), Posted::Failed(_)));
    assert_eq!(mock.seen().len(), 7);
    let closed = LinearSource::new(
        "http://127.0.0.1:9/graphql",
        Box::new(|| Ok(Some(KEY.to_string()))),
        Box::new(|| settings_of(&json!({"team": "ENG"}))),
    );
    assert!(matches!(closed.post("i-1", "x", None), Posted::Failed(_)));
}

#[test]
fn settings_need_a_team_key_and_take_an_optional_label() {
    assert_eq!(
        settings_of(&json!({"team": " ENG ", "label": " perch "})).unwrap(),
        Settings {
            team: "ENG".into(),
            label: Some("perch".into())
        }
    );
    assert_eq!(
        settings_of(&json!({"team": "ENG", "label": ""}))
            .unwrap()
            .label,
        None
    );
    for bad in [
        json!({}),
        json!({"team": "ENG-1"}),
        json!({"team": "E N"}),
        json!({"team": "ENG", "label": "a\nb"}),
        json!({"team": "ENG", "label": 3}),
    ] {
        assert!(settings_of(&bad).is_err(), "{bad}");
    }
}

#[test]
fn a_bot_is_saved_with_its_linear_team_and_label_and_nothing_else() {
    let draft = |config: Value| {
        serde_json::from_value::<crate::protocol::BotDraft>(json!({
            "name": "Triage", "projectId": "p1", "agent": "claude",
            "allowlist": [{"source": "linear", "userId": "u-ana"}],
            "sources": [{"kind": "linear", "config": config}],
        }))
        .unwrap()
    };
    let kept = crate::bots::validate(draft(json!({"team": "ENG", "label": "perch"}))).unwrap();
    assert_eq!(
        kept.sources[0].config,
        Some(json!({"team": "ENG", "label": "perch"}))
    );
    assert!(crate::bots::validate(draft(json!({})))
        .unwrap_err()
        .contains("team"));
    let token = crate::bots::validate(draft(json!({"team": "ENG", "apiKey": KEY}))).unwrap_err();
    assert!(
        token.contains("secret store") && !token.contains(KEY),
        "{token}"
    );
}

#[test]
fn a_mention_is_the_whole_handle_or_a_profile_link() {
    assert!(mentions("hey @PerchBot, look", "perchbot"));
    assert!(mentions(
        "see https://linear.app/acme/profiles/perchbot",
        "perchbot"
    ));
    assert!(!mentions("@perchbotter", "perchbot"));
    assert!(!mentions("perchbot without at", "perchbot"));
    assert!(!mentions("@", ""));
}

#[test]
fn times_are_written_as_linear_writes_them() {
    assert_eq!(iso_utc(UNIX_EPOCH), "1970-01-01T00:00:00.000Z");
    assert_eq!(
        iso_utc(UNIX_EPOCH + Duration::from_millis(1_795_377_600_250)),
        "2026-11-22T20:00:00.250Z"
    );
    assert_eq!(
        iso_utc(UNIX_EPOCH + Duration::from_secs(951_782_400)),
        "2000-02-29T00:00:00.000Z"
    );
}

/// Opt-in, against the real Linear API: `PERCH_BOTS_LIVE_SECRETS` names a `PERCH_SECRETS=file` store
/// (`bot-secrets.json` of an isolated probe core), `PERCH_BOTS_LIVE_LINEAR` the account in it
/// (`<bot id>/linear.apiKey`) and `PERCH_BOTS_LIVE_LINEAR_TEAM` the test team's key. It reads the last
/// five minutes; with `PERCH_BOTS_LIVE_LINEAR_ISSUE` (an issue id) it also comments one line there.
/// Skipped otherwise.
#[test]
fn live_check() {
    let (Ok(store), Ok(account), Ok(team)) = (
        std::env::var("PERCH_BOTS_LIVE_SECRETS"),
        std::env::var("PERCH_BOTS_LIVE_LINEAR"),
        std::env::var("PERCH_BOTS_LIVE_LINEAR_TEAM"),
    ) else {
        return;
    };
    let secrets = crate::secrets::SecretStore::file(store.into());
    let source = LinearSource::new(
        API,
        Box::new(move || secrets.get(&account).map_err(|error| error.to_string())),
        Box::new(move || settings_of(&json!({"team": team}))),
    );
    let fetched = source.fetch(None).expect("Linear read");
    eprintln!("live: {} events", fetched.events.len());
    if let Ok(issue) = std::env::var("PERCH_BOTS_LIVE_LINEAR_ISSUE") {
        assert_eq!(
            source.post(
                &issue,
                "Perch live check: the Linear source can comment.",
                None
            ),
            Posted::Posted
        );
    }
}
