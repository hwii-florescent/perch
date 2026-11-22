//! The Telegram source against a mock Bot API on 127.0.0.1 (a random port, its address given as the
//! source's `api`), answering with responses recorded from the Bot API's documented shapes (the
//! files beside this one). The token is an obviously fake one; no test reaches Telegram unless
//! `live_check`'s variables are set.
use super::*;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread::JoinHandle;

pub(crate) const TOKEN: &str = "123456:TEST-fake-token-not-real";

fn fixture(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src/bots/sources/telegram")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

/// What the mock does with the next request.
pub(crate) enum Reply {
    /// Read the request, then answer as the other reply once the test says so (a request in flight).
    When(std::sync::mpsc::Receiver<()>, Box<Reply>),
    /// An HTTP status and a body.
    Answer(u16, String),
    /// Read the request, then close without a word: it may have been done.
    Drop,
    /// Read the request and say nothing until the client gives up.
    Hang,
    /// Send the client elsewhere (`302` to this address).
    Redirect(String),
}

pub(crate) fn ok(name: &str) -> Reply {
    Reply::Answer(200, fixture(name))
}

pub(crate) fn status(code: u16, name: &str) -> Reply {
    Reply::Answer(code, fixture(name))
}

/// A request the mock took: the path (with the token in it, as Telegram's are) and the body.
#[derive(Debug, Clone)]
pub(crate) struct Seen {
    pub(crate) path: String,
    body: String,
}

impl Seen {
    pub(crate) fn method(&self) -> &str {
        self.path.rsplit('/').next().unwrap_or_default()
    }
    pub(crate) fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or(Value::Null)
    }
}

/// A test's clock, in milliseconds, which a wait inside a post moves on; and the waits it took.
#[derive(Clone)]
struct Clock {
    now: Arc<AtomicU64>,
    slept: Arc<Mutex<Vec<Duration>>>,
}

impl Clock {
    fn new() -> Self {
        Self {
            now: Arc::new(AtomicU64::new(1_763_830_000_000)),
            slept: Arc::default(),
        }
    }
    fn now(&self) -> u64 {
        self.now.load(Ordering::SeqCst)
    }
    fn advance(&self, by: Duration) {
        self.now.fetch_add(by.as_millis() as u64, Ordering::SeqCst);
    }
    fn slept(&self) -> Vec<Duration> {
        self.slept.lock().unwrap().clone()
    }
    /// `source` on this clock.
    fn drive(&self, source: TelegramSource) -> TelegramSource {
        let (now, clock) = (self.clone(), self.clone());
        source.with_clock(
            Box::new(move || now.now()),
            Box::new(move |wait| {
                clock.slept.lock().unwrap().push(wait);
                clock.advance(wait);
            }),
        )
    }
}

pub(crate) struct Mock {
    url: String,
    clock: Clock,
    seen: Arc<Mutex<Vec<Seen>>>,
    replies: Arc<Mutex<VecDeque<Reply>>>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Mock {
    pub(crate) fn start(replies: Vec<Reply>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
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
            clock: Clock::new(),
            seen,
            replies,
            stop,
            thread: Some(thread),
        }
    }

    pub(crate) fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    pub(crate) fn source(&self) -> TelegramSource {
        self.source_with(Box::new(|| Ok(Some(TOKEN.to_string()))))
    }

    pub(crate) fn source_with(&self, token: Box<TokenFn>) -> TelegramSource {
        self.clock
            .drive(TelegramSource::new(&self.url, token).with_timeout(Duration::from_millis(800)))
    }
}

impl Drop for Mock {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(self.url.trim_start_matches("http://"));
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
    let path = line.split_whitespace().nth(1)?.to_string();
    let mut length = 0usize;
    let mut chunked = false;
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
            "transfer-encoding" => chunked = value.to_ascii_lowercase().contains("chunked"),
            _ => {}
        }
    }
    let mut body = Vec::new();
    if chunked {
        loop {
            let mut size = String::new();
            reader.read_line(&mut size).ok()?;
            let size = usize::from_str_radix(size.trim(), 16).ok()?;
            let mut chunk = vec![0; size + 2];
            reader.read_exact(&mut chunk).ok()?;
            if size == 0 {
                break;
            }
            body.extend_from_slice(&chunk[..size]);
        }
    } else {
        body.resize(length, 0);
        reader.read_exact(&mut body).ok()?;
    }
    Some(Seen {
        path,
        body: String::from_utf8_lossy(&body).into_owned(),
    })
}

fn respond(mut stream: TcpStream, reply: Option<Reply>) {
    match reply.unwrap_or_else(|| Reply::Answer(500, "no reply scripted".into())) {
        Reply::Answer(code, body) => {
            let _ = write!(
                stream,
                "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
        Reply::Drop => {}
        Reply::When(go, then) => {
            let _ = go.recv_timeout(Duration::from_secs(10));
            respond(stream, Some(*then));
        }
        Reply::Redirect(to) => {
            let _ = write!(
                stream,
                "HTTP/1.1 302 Found\r\nLocation: {to}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
        }
        Reply::Hang => {
            // Until the client gives up and closes.
            let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
            let _ = stream.read(&mut [0u8; 16]);
        }
    }
}

#[test]
fn a_fetch_passes_direct_messages_and_mentions_and_moves_the_offset_past_everything() {
    let mock = Mock::start(vec![
        ok("get_updates.json"),
        ok("get_me.json"),
        Reply::Answer(200, r#"{"ok":true,"result":[]}"#.into()),
    ]);
    let source = mock.source();
    let first = source.fetch(None).unwrap();
    let texts: Vec<(&str, &str, &str, &str)> = first
        .events
        .iter()
        .map(|e| {
            (
                e.event_id.as_str(),
                e.thread_id.as_str(),
                e.sender_id.as_str(),
                e.text.as_str(),
            )
        })
        .collect();
    assert_eq!(
        texts,
        [
            (
                "123456:900001",
                "123456/4242:11",
                "4242",
                "Is the build green?"
            ),
            (
                "123456:900002",
                "123456/-1001234567890:310",
                "5151",
                "please check the logs"
            ),
            (
                "123456:900004",
                "123456/-1001234567890:312",
                "6161",
                "and the tests too"
            ),
            (
                "123456:900006",
                "123456/-1009876543210:77:70",
                "7171",
                "hi from a topic"
            ),
        ],
        "a group message for someone else, a sticker and another bot are not passed on"
    );
    assert_eq!(first.events[0].sender_name, "Ana Lima");
    assert_eq!(first.events[2].sender_name, "Cy");
    assert_eq!(
        first.cursor,
        Some(format!("123456:900008:{}", mock.clock.now())),
        "past the last update, passed on or not, with when it was kept"
    );

    let again = source.fetch(first.cursor.as_deref()).unwrap();
    assert!(again.events.is_empty());
    assert_eq!(again.cursor, None, "nothing new keeps the cursor");

    let seen = mock.seen();
    let methods: Vec<&str> = seen.iter().map(Seen::method).collect();
    assert_eq!(methods, ["getUpdates", "getMe", "getUpdates"]);
    assert_eq!(seen[0].path, format!("/bot{TOKEN}/getUpdates"));
    assert_eq!(
        seen[0].json().get("offset"),
        None,
        "a new bot starts from what Telegram holds"
    );
    assert_eq!(seen[0].json()["allowed_updates"], json!(["message"]));
    assert_eq!(seen[2].json()["offset"], json!(900008));
    assert_eq!(source.problem(), None);
}

#[test]
fn a_cursor_of_another_bot_starts_from_this_bots_own_updates_and_a_bad_one_is_refused() {
    let mock = Mock::start(vec![Reply::Answer(
        200,
        r#"{"ok":true,"result":[]}"#.into(),
    )]);
    let source = mock.source();
    source.fetch(Some("999:5:1")).unwrap();
    assert_eq!(mock.seen()[0].json().get("offset"), None);
    assert!(source.fetch(Some("123456:x")).is_err());
    assert!(source.fetch(Some("123456:5:x")).is_err());
}

#[test]
fn a_webhook_another_poller_or_a_bad_token_is_a_problem_settings_shows_without_the_token() {
    let leaky = format!(
        r#"{{"ok":false,"error_code":400,"description":"Bad Request: token {TOKEN} is odd"}}"#
    );
    let mock = Mock::start(vec![
        status(409, "conflict_webhook.json"),
        status(409, "conflict_poller.json"),
        status(401, "unauthorized.json"),
        Reply::Answer(400, leaky),
        Reply::Answer(200, r#"{"ok":true,"result":[]}"#.into()),
    ]);
    let source = mock.source();
    let later = || mock.clock.advance(Duration::from_secs(60));
    let webhook = source.fetch(None).unwrap_err();
    assert!(
        webhook.contains("webhook") && webhook.contains("deleteWebhook"),
        "{webhook}"
    );
    assert_eq!(source.problem().as_deref(), Some(webhook.as_str()));
    later();
    assert!(source.fetch(None).unwrap_err().contains("Another program"));
    later();
    assert!(source
        .fetch(None)
        .unwrap_err()
        .contains("did not accept the bot token"));
    later();
    let odd = source.fetch(None).unwrap_err();
    assert!(!odd.contains(TOKEN) && odd.contains("<token>"), "{odd}");
    later();
    source.fetch(None).unwrap();
    assert_eq!(source.problem(), None, "a good read clears the problem");
}

#[test]
fn without_a_token_nothing_is_asked_and_settings_says_to_set_it() {
    let source = TelegramSource::new("http://127.0.0.1:9", Box::new(|| Ok(None)));
    assert!(source
        .fetch(None)
        .unwrap_err()
        .contains("No Telegram bot token"));
    assert!(matches!(
        source.post("1/1:2", "hi", None),
        Posted::Failed(_)
    ));
}

#[test]
fn a_reply_answers_its_message_in_the_same_chat_and_topic_and_a_long_one_is_split() {
    let mock = Mock::start(vec![
        ok("send_message.json"),
        ok("send_message.json"),
        ok("send_message.json"),
    ]);
    let source = mock.source();
    assert_eq!(source.post("123456/4242:11", "Yes.", None), Posted::Posted);
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    assert_eq!(
        source.post("123456/-1009876543210:77:70", &long, None),
        Posted::Posted
    );
    let seen = mock.seen();
    assert_eq!(seen[0].method(), "sendMessage");
    let first = seen[0].json();
    assert_eq!(first["chat_id"], json!(4242));
    assert_eq!(first["text"], json!("Yes."));
    assert_eq!(first["reply_parameters"]["message_id"], json!(11));
    assert_eq!(
        first["reply_parameters"]["allow_sending_without_reply"],
        json!(true)
    );
    assert_eq!(first.get("message_thread_id"), None);
    let parts: Vec<Value> = seen[1..].iter().map(Seen::json).collect();
    assert_eq!(parts.len(), 2);
    assert_eq!(
        parts[0]["text"],
        json!("a".repeat(3000)),
        "cut at the line break"
    );
    assert_eq!(parts[1]["text"], json!("b".repeat(3000)));
    for part in &parts {
        assert_eq!(part["chat_id"], json!(-1009876543210i64));
        assert_eq!(part["message_thread_id"], json!(70));
        assert_eq!(part["reply_parameters"]["message_id"], json!(77));
    }
}

#[test]
fn a_file_goes_by_send_document_after_the_text() {
    let dir = std::env::temp_dir().join(format!("perch-telegram-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("report.txt");
    std::fs::write(&path, "green\n").unwrap();
    let mock = Mock::start(vec![ok("send_message.json"), ok("send_document.json")]);
    let source = mock.source();
    assert_eq!(
        source.post("123456/4242:11", "Here it is.", Some(&path)),
        Posted::Posted
    );
    let seen = mock.seen();
    assert_eq!(seen[1].method(), "sendDocument");
    let form = &seen[1].body;
    assert!(
        form.contains("name=\"chat_id\"") && form.contains("4242"),
        "{form}"
    );
    assert!(form.contains("name=\"reply_parameters\""), "{form}");
    assert!(
        form.contains("filename=\"report.txt\"") && form.contains("green"),
        "{form}"
    );
    let _ = std::fs::remove_dir_all(&dir);

    let missing = Mock::start(vec![]);
    let only_file = missing
        .source()
        .post("123456/4242:11", "", Some(&dir.join("gone.txt")));
    assert!(
        matches!(only_file, Posted::Failed(_)),
        "nothing went out: {only_file:?}"
    );
}

#[test]
fn a_post_is_failed_only_when_telegram_certainly_took_nothing() {
    // Refused by Telegram, and no connection at all: certainly not posted.
    let mock = Mock::start(vec![status(400, "bad_request.json")]);
    assert!(
        matches!(mock.source().post("123456/4242:11", "hi", None), Posted::Failed(reason) if reason.contains("chat not found"))
    );
    let closed = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", closed.local_addr().unwrap());
    drop(closed);
    let nowhere = TelegramSource::new(url, Box::new(|| Ok(Some(TOKEN.to_string()))));
    let refused = nowhere.post("123456/4242:11", "hi", None);
    assert!(
        matches!(&refused, Posted::Failed(reason) if !reason.contains(TOKEN)),
        "{refused:?}"
    );

    // A dropped connection, a timeout and a server error may have posted it.
    let mock = Mock::start(vec![
        Reply::Drop,
        Reply::Hang,
        status(502, "server_error.json"),
    ]);
    let source = mock.source();
    for _ in 0..3 {
        let outcome = source.post("123456/4242:11", "hi", None);
        assert!(
            matches!(&outcome, Posted::Unknown(reason) if !reason.contains(TOKEN)),
            "{outcome:?}"
        );
    }

    // A reply cut in two whose second part failed is partly posted: unknown, never Failed.
    let mock = Mock::start(vec![
        ok("send_message.json"),
        status(400, "bad_request.json"),
    ]);
    let outcome = mock
        .source()
        .post("123456/4242:11", &"x ".repeat(3000), None);
    assert!(
        matches!(&outcome, Posted::Unknown(reason) if reason.contains("1 of 2")),
        "{outcome:?}"
    );
}

#[test]
fn a_refusal_goes_privately_and_into_the_group_only_when_telegram_will_not_let_the_bot_write_first()
{
    let mock = Mock::start(vec![ok("send_message.json")]);
    assert_eq!(
        mock.source()
            .refuse("123456/4242:11", "4242", "ask the owner"),
        Posted::Posted
    );
    let seen = mock.seen();
    assert_eq!(seen[0].json()["chat_id"], json!(4242));
    assert_eq!(seen[0].json()["reply_parameters"]["message_id"], json!(11));

    let mock = Mock::start(vec![ok("send_message.json")]);
    assert_eq!(
        mock.source()
            .refuse("123456/-1001234567890:310", "5151", "ask the owner"),
        Posted::Posted
    );
    let private = mock.seen()[0].json();
    assert_eq!(private["chat_id"], json!(5151), "privately first");
    assert_eq!(private.get("reply_parameters"), None);

    let mock = Mock::start(vec![
        status(403, "forbidden_private.json"),
        ok("send_message.json"),
    ]);
    assert_eq!(
        mock.source()
            .refuse("123456/-1001234567890:310", "5151", "ask the owner"),
        Posted::Posted
    );
    let group = mock.seen()[1].json();
    assert_eq!(group["chat_id"], json!(-1001234567890i64));
    assert_eq!(group["reply_parameters"]["message_id"], json!(310));

    // A private note that may have gone out is not followed by a second one in the group.
    let mock = Mock::start(vec![Reply::Drop]);
    assert!(matches!(
        mock.source()
            .refuse("123456/-1001234567890:310", "5151", "ask"),
        Posted::Unknown(_)
    ));
}

#[test]
fn a_message_is_split_within_the_limit_without_breaking_a_character() {
    assert_eq!(split_message("short", 10), ["short"]);
    assert_eq!(split_message("one two three", 8), ["one two", "three"]);
    assert_eq!(split_message("abcdefghij", 4), ["abcd", "efgh", "ij"]);
    // Each emoji is two UTF-16 units, as Telegram counts.
    let emoji = "😀".repeat(5);
    let pieces = split_message(&emoji, 4);
    assert_eq!(pieces, ["😀😀", "😀😀", "😀"]);
    let text = format!("{}\n{}", "x".repeat(4000), "y ".repeat(2500));
    for piece in split_message(&text, MESSAGE_LIMIT) {
        assert!(piece.encode_utf16().count() <= MESSAGE_LIMIT);
    }
    assert!(parse_thread("123456/4242:11").is_some());
    assert_eq!(
        parse_thread("9/-5:6:7"),
        Some(Thread {
            bot: Some("9".into()),
            chat: -5,
            message: Some(6),
            topic: Some(7)
        })
    );
    assert_eq!(
        parse_thread("4242:11").and_then(|t| t.bot),
        None,
        "a thread from before"
    );
    assert_eq!(parse_thread("4242"), None);
    assert_eq!(parse_thread("a:b"), None);
    assert_eq!(parse_thread("x/1:2"), None);
    assert!(split_message(" \n ", 10).is_empty());
}

/// One update as \`getUpdates\` gives it: a group message from 5151 with \`text\` and \`entities\`.
fn group_update(id: i64, text: &str, entities: Value) -> Value {
    json!({"update_id": id, "message": {"message_id": id, "from": {"id": 5151, "is_bot": false, "first_name": "Bo"},
        "chat": {"id": -100, "type": "supergroup"}, "date": 1, "text": text, "entities": entities}})
}

fn updates(list: Vec<Value>) -> Reply {
    Reply::Answer(200, json!({"ok": true, "result": list}).to_string())
}

#[test]
fn a_mention_is_telegrams_entity_on_the_original_text_and_an_odd_one_never_stops_the_round() {
    // UTF-16 units: the rocket is two, each letter of "İSTANBUL" one (its lowercase is longer in bytes).
    let rocket = "🚀 İSTANBUL @PERCH_test_bot ship it";
    let mock = Mock::start(vec![
        updates(vec![
            group_update(
                10,
                rocket,
                json!([{"type": "mention", "offset": 12, "length": 15}]),
            ),
            // A handle inside a link: Telegram marks the link, not a mention.
            group_update(
                11,
                "see https://t.me/@Perch_Test_Bot now",
                json!([{"type": "url", "offset": 4, "length": 29}]),
            ),
            // Spans past the end, inside the rocket, and naming someone else.
            group_update(
                12,
                "🚀 @Perch_Test_Bot",
                json!([
                {"type": "mention", "offset": 3, "length": 99},
                {"type": "mention", "offset": 1, "length": 3},
                {"type": "mention", "offset": u64::MAX, "length": 2}]),
            ),
            group_update(
                13,
                "ask @perch_test_botty",
                json!([{"type": "mention", "offset": 4, "length": 17}]),
            ),
            group_update(
                14,
                "@Perch_Test_Bot and then",
                json!([{"type": "mention", "offset": 0, "length": 15}]),
            ),
        ]),
        ok("get_me.json"),
    ]);
    let fetched = mock.source().fetch(None).unwrap();
    let texts: Vec<(&str, &str)> = fetched
        .events
        .iter()
        .map(|e| (e.event_id.as_str(), e.text.as_str()))
        .collect();
    assert_eq!(
        texts,
        [
            ("123456:10", "🚀 İSTANBUL  ship it"),
            ("123456:14", "and then")
        ]
    );
    assert_eq!(
        fetched.cursor,
        Some(format!("123456:15:{}", mock.clock.now()))
    );
}

#[test]
fn a_caption_is_matched_by_its_caption_entities() {
    let mock = Mock::start(vec![
        updates(vec![json!({"update_id": 1, "message": {"message_id": 1,
            "from": {"id": 5151, "is_bot": false, "first_name": "Bo"},
            "chat": {"id": -100, "type": "group"}, "caption": "look @Perch_Test_Bot",
            "caption_entities": [{"type": "mention", "offset": 5, "length": 15}]}})]),
        ok("get_me.json"),
    ]);
    let fetched = mock.source().fetch(None).unwrap();
    assert_eq!(fetched.events[0].text, "look");
}

#[test]
fn a_held_reply_or_refusal_goes_only_through_the_telegram_bot_its_message_came_to() {
    let token = Arc::new(Mutex::new(TOKEN.to_string()));
    let mock = Mock::start(vec![ok("send_message.json")]);
    let current = token.clone();
    let source = mock.source_with(Box::new(move || Ok(Some(current.lock().unwrap().clone()))));

    // The token now belongs to another Telegram bot: nothing is asked of Telegram.
    *token.lock().unwrap() = "654321:another-fake-token".into();
    let held = source.post("123456/4242:11", "Yes.", None);
    assert!(
        matches!(&held, Posted::Failed(reason) if reason.contains("123456") && reason.contains("654321")),
        "{held:?}"
    );
    let refusal = source.refuse("123456/-1001234567890:310", "5151", "ask the owner");
    assert!(matches!(refusal, Posted::Failed(_)), "{refusal:?}");
    // A thread kept before the bot was recorded is not guessed.
    let legacy = source.post("4242:11", "Yes.", None);
    assert!(
        matches!(&legacy, Posted::Failed(reason) if reason.contains("which Telegram bot")),
        "{legacy:?}"
    );
    assert!(source.refuse("4242:11", "4242", "ask").ne(&Posted::Posted));
    assert!(mock.seen().is_empty(), "no request before the refusal");

    // The same bot with a rotated token sends it.
    *token.lock().unwrap() = "123456:rotated-fake-token".into();
    assert_eq!(source.post("123456/4242:11", "Yes.", None), Posted::Posted);
    assert_eq!(
        mock.seen()[0].path,
        "/bot123456:rotated-fake-token/sendMessage"
    );
}

#[test]
fn two_perch_bots_on_one_telegram_bot_leave_one_reader_and_the_other_shows_why() {
    const SHARED: &str = "777001:shared-fake-token";
    let mock = Mock::start(vec![updates(vec![]), updates(vec![]), updates(vec![])]);
    let shared = || -> Box<TokenFn> { Box::new(|| Ok(Some(SHARED.to_string()))) };
    let first = mock.source_with(shared()).owned_by("perch-bot-a");
    let second = mock.source_with(shared()).owned_by("perch-bot-b");
    first.fetch(None).unwrap();
    let refused = second.fetch(None).unwrap_err();
    assert!(refused.contains("Another of your Perch bots"), "{refused}");
    assert_eq!(second.problem().as_deref(), Some(refused.as_str()));
    assert_eq!(mock.seen().len(), 1, "the second does not poll");
    first.fetch(None).unwrap();
    assert_eq!(mock.seen().len(), 2);
    drop(first);
    // Its reader gone, the other may read.
    second.fetch(None).unwrap();
    assert_eq!(mock.seen().len(), 3);
    assert_eq!(second.problem(), None);
}

#[test]
fn an_offset_older_than_telegrams_retention_is_not_sent_and_a_lower_fresh_id_arrives() {
    let mock = Mock::start(vec![
        updates(vec![group_update(
            900007,
            "@Perch_Test_Bot before",
            json!([{"type": "mention", "offset": 0, "length": 15}]),
        )]),
        ok("get_me.json"),
        updates(vec![]),
        updates(vec![group_update(
            5,
            "@Perch_Test_Bot after",
            json!([{"type": "mention", "offset": 0, "length": 15}]),
        )]),
        updates(vec![]),
    ]);
    let source = mock.source();
    let before = source.fetch(None).unwrap().cursor;
    source.fetch(before.as_deref()).unwrap();
    assert_eq!(
        mock.seen()[2].json()["offset"],
        json!(900008),
        "a fresh cursor is sent"
    );
    mock.clock.advance(Duration::from_secs(25 * 3600));
    let after = source.fetch(before.as_deref()).unwrap();
    assert_eq!(
        mock.seen()[3].json().get("offset"),
        None,
        "not the stale offset"
    );
    assert_eq!(after.events[0].event_id, "123456:5");
    assert_eq!(after.cursor, Some(format!("123456:6:{}", mock.clock.now())));
    // A cursor from before the time was kept is as old.
    source.fetch(Some("123456:6")).unwrap();
    assert_eq!(mock.seen()[4].json().get("offset"), None);
}

fn too_many(wait: u64) -> Reply {
    Reply::Answer(
        429,
        format!(
            r#"{{"ok":false,"error_code":429,"description":"Too Many Requests: retry after {wait}","parameters":{{"retry_after":{wait}}}}}"#
        ),
    )
}

#[test]
fn a_rate_limited_read_waits_its_retry_after_and_errors_back_off_without_sleeping() {
    let mock = Mock::start(vec![
        too_many(7),
        updates(vec![]),
        status(502, "server_error.json"),
        status(502, "server_error.json"),
        updates(vec![]),
    ]);
    let source = mock.source();
    assert!(source.fetch(None).unwrap_err().contains("wait 7 s"));
    assert_eq!(
        source.fetch(None).unwrap(),
        Fetched::default(),
        "not read while it waits"
    );
    assert_eq!(mock.seen().len(), 1);
    mock.clock.advance(Duration::from_secs(7));
    source.fetch(None).unwrap();
    assert_eq!(mock.seen().len(), 2);
    // Two server errors: 2 s, then 4 s before the next read.
    assert!(source.fetch(None).is_err());
    mock.clock.advance(Duration::from_secs(2));
    assert!(source.fetch(None).is_err());
    mock.clock.advance(Duration::from_secs(2));
    source.fetch(None).unwrap();
    assert_eq!(mock.seen().len(), 4, "still backing off");
    assert!(
        source.problem().is_some(),
        "the problem stays while it waits"
    );
    mock.clock.advance(Duration::from_secs(2));
    source.fetch(None).unwrap();
    assert_eq!(mock.seen().len(), 5);
    assert_eq!(source.problem(), None);
    assert!(mock.clock.slept().is_empty(), "a read never sleeps");
}

#[test]
fn a_post_is_paced_waits_out_a_429_and_sends_again_only_the_refused_part() {
    let mock = Mock::start(vec![
        ok("send_message.json"),
        too_many(3),
        ok("send_message.json"),
    ]);
    let source = mock.source();
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    assert_eq!(source.post("123456/4242:11", &long, None), Posted::Posted);
    let texts: Vec<Value> = mock
        .seen()
        .iter()
        .map(|seen| seen.json()["text"].clone())
        .collect();
    assert_eq!(
        texts,
        [
            json!("a".repeat(3000)),
            json!("b".repeat(3000)),
            json!("b".repeat(3000))
        ]
    );
    assert_eq!(
        mock.clock.slept(),
        [Duration::from_secs(1), Duration::from_secs(3)],
        "a second between messages, then the 429's wait"
    );

    // A wait longer than a post waits: nothing taken is Failed, a part taken is never sent again.
    let mock = Mock::start(vec![too_many(120), ok("send_message.json"), too_many(120)]);
    let source = mock.source();
    assert!(
        matches!(source.post("123456/4242:11", "hi", None), Posted::Failed(reason) if reason.contains("wait 120 s"))
    );
    mock.clock.advance(Duration::from_secs(120));
    let partly = source.post("123456/4242:11", &long, None);
    assert!(
        matches!(&partly, Posted::Unknown(reason) if reason.contains("1 of 2")),
        "{partly:?}"
    );
    assert_eq!(mock.seen().len(), 3);
}

#[test]
fn a_refusal_never_waits_and_goes_into_the_group_only_when_telegram_rules_out_the_private_chat() {
    // A 429 on the private note: no group request.
    let mock = Mock::start(vec![too_many(5)]);
    let source = mock.source();
    assert!(matches!(
        source.refuse("123456/-1001234567890:310", "5151", "ask"),
        Posted::Failed(_)
    ));
    assert_eq!(mock.seen().len(), 1);
    // Paced, it is not sent now rather than slept for.
    let mock = Mock::start(vec![ok("send_message.json")]);
    let source = mock.source();
    assert_eq!(
        source.refuse("123456/4242:11", "4242", "ask"),
        Posted::Posted
    );
    assert!(
        matches!(source.refuse("123456/4242:12", "4242", "ask"), Posted::Failed(reason) if reason.contains("Retry"))
    );
    assert_eq!(mock.seen().len(), 1);
    assert!(mock.clock.slept().is_empty());
    // No connection at all: not a reason to post in the group.
    let closed = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", closed.local_addr().unwrap());
    drop(closed);
    let nowhere = TelegramSource::new(url, Box::new(|| Ok(Some(TOKEN.to_string()))));
    assert!(matches!(
        nowhere.refuse("123456/-1001234567890:310", "5151", "ask"),
        Posted::Failed(_)
    ));
}

#[test]
fn an_answer_not_of_the_bot_apis_shape_is_unconfirmed_for_a_post_and_an_error_for_a_read() {
    let mock = Mock::start(vec![
        Reply::Answer(200, "{}".into()),
        Reply::Answer(200, r#"{"ok":true}"#.into()),
        Reply::Answer(500, r#"{"ok":true,"result":{"message_id":1}}"#.into()),
        Reply::Answer(200, r#"{"ok":true,"result":true}"#.into()),
        Reply::Answer(200, r#"{"ok":true,"result":{}}"#.into()),
        Reply::Answer(
            200,
            r#"{"ok":false,"error_code":400,"description":"odd"}"#.into(),
        ),
    ]);
    let source = mock.source();
    for _ in 0..3 {
        let outcome = source.post("123456/4242:11", "hi", None);
        assert!(matches!(outcome, Posted::Unknown(_)), "{outcome:?}");
        mock.clock.advance(Duration::from_secs(5));
    }
    let dir = std::env::temp_dir().join(format!("perch-telegram-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("a.txt"), "a").unwrap();
    let document = source.post("123456/4242:11", "", Some(&dir.join("a.txt")));
    assert!(matches!(document, Posted::Unknown(_)), "{document:?}");
    let _ = std::fs::remove_dir_all(&dir);
    assert!(source.fetch(None).is_err(), "updates that are not a list");
    mock.clock.advance(Duration::from_secs(60));
    assert!(source.fetch(None).is_err(), "ok:false with a 200");
}

#[test]
fn the_client_follows_no_redirect_so_the_token_never_reaches_another_origin() {
    let elsewhere = Mock::start(vec![]);
    let to = format!("{}/bot{TOKEN}/getUpdates", elsewhere.url);
    let mock = Mock::start(vec![Reply::Redirect(to.clone()), Reply::Redirect(to)]);
    let source = mock.source();
    assert!(source.fetch(None).is_err());
    assert!(matches!(
        source.post("123456/4242:11", "hi", None),
        Posted::Unknown(_)
    ));
    assert!(elsewhere.seen().is_empty(), "the other origin saw nothing");
}

#[test]
fn a_long_run_of_spaces_sends_no_blank_part_and_the_rest_and_the_file_still_go() {
    let dir = std::env::temp_dir().join(format!("perch-telegram-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("r.txt"), "r").unwrap();
    let text = format!("head{}tail", " ".repeat(10_000));
    let mock = Mock::start(vec![
        ok("send_message.json"),
        ok("send_message.json"),
        ok("send_document.json"),
    ]);
    assert_eq!(
        mock.source()
            .post("123456/4242:11", &text, Some(&dir.join("r.txt"))),
        Posted::Posted
    );
    let seen = mock.seen();
    assert_eq!(
        seen.iter().map(Seen::method).collect::<Vec<_>>(),
        ["sendMessage", "sendMessage", "sendDocument"]
    );
    assert_eq!(seen[0].json()["text"].as_str().unwrap().trim(), "head");
    assert_eq!(seen[1].json()["text"].as_str().unwrap().trim(), "tail");
    let _ = std::fs::remove_dir_all(&dir);
}

/// Opt-in, against the real Bot API: `PERCH_BOTS_LIVE_SECRETS` names a `PERCH_SECRETS=file` store
/// (`bot-secrets.json` of an isolated probe core) and `PERCH_BOTS_LIVE_TELEGRAM` the account in it
/// (`<bot id>/telegram.botToken`). Reads the bot and its pending updates without confirming any;
/// with `PERCH_BOTS_LIVE_TELEGRAM_CHAT` (a chat id) it also posts one line there. Skipped otherwise.
#[test]
fn live_check() {
    let (Ok(store), Ok(account)) = (
        std::env::var("PERCH_BOTS_LIVE_SECRETS"),
        std::env::var("PERCH_BOTS_LIVE_TELEGRAM"),
    ) else {
        return;
    };
    let secrets = Arc::new(crate::secrets::SecretStore::file(store.into()));
    let source = TelegramSource::new(
        API,
        Box::new(move || secrets.get(&account).map_err(|e| e.to_string())),
    );
    let (token, bot) = source.token_for(None).unwrap();
    assert!(!source.username(&token, &bot).unwrap().is_empty());
    source.fetch(None).unwrap();
    if let Ok(chat) = std::env::var("PERCH_BOTS_LIVE_TELEGRAM_CHAT") {
        let chat: i64 = chat.parse().unwrap();
        let sent = source.send_to(
            Some(&bot),
            chat,
            None,
            "Perch live check: the Telegram source can post.",
            None,
            true,
            0,
            &|_| true,
        );
        assert_eq!(source.posted(sent, 0).0, Posted::Posted);
    }
}

#[test]
fn a_retry_after_a_reply_stopped_partway_sends_only_the_parts_not_sent() {
    // Three parts: the first goes, the second is refused (nothing of it taken).
    let long = format!(
        "{}\n{}\n{}",
        "a".repeat(3000),
        "b".repeat(3000),
        "c".repeat(3000)
    );
    let mock = Mock::start(vec![
        ok("send_message.json"),
        status(400, "bad_request.json"),
        ok("send_message.json"),
        ok("send_message.json"),
    ]);
    let source = mock.source();
    let (first, sent) = source.post_from("123456/4242:11", &long, None, 0);
    assert!(
        matches!(&first, Posted::Unknown(reason) if reason.contains("1 of 3")),
        "{first:?}"
    );
    assert_eq!(sent, 1, "the post keeps that one part went");
    // The Retry starts at the second part: the first is never sent again.
    assert_eq!(
        source.post_from("123456/4242:11", &long, None, sent),
        (Posted::Posted, 3)
    );
    let texts: Vec<Value> = mock
        .seen()
        .iter()
        .map(|seen| seen.json()["text"].clone())
        .collect();
    assert_eq!(
        texts,
        [
            json!("a".repeat(3000)),
            json!("b".repeat(3000)),
            json!("b".repeat(3000)),
            json!("c".repeat(3000))
        ]
    );
    // A Retry of a post all of whose parts went sends nothing.
    assert_eq!(
        source.post_from("123456/4242:11", &long, None, 3),
        (Posted::Posted, 3)
    );
}

#[test]
fn a_schedules_chat_is_posted_to_without_a_reply_only_once_bound_to_its_bot() {
    let mock = Mock::start(vec![ok("send_message.json"), ok("send_message.json")]);
    let source = mock.source();
    // A chat with no Telegram bot kept is never sent through whichever token is set now.
    for unbound in ["chat:-100777", "chat:-100777:9"] {
        assert!(matches!(
            source.post(unbound, "Digest", None),
            Posted::Failed(reason) if reason.contains("has not kept which Telegram bot")
        ));
    }
    assert!(mock.seen().is_empty());
    assert_eq!(
        source.post("123456/chat:-100777", "Digest", None),
        Posted::Posted
    );
    assert_eq!(
        source.post("123456/chat:-100777:9", "Digest", None),
        Posted::Posted
    );
    let seen: Vec<Value> = mock.seen().iter().map(Seen::json).collect();
    assert_eq!(seen[0]["chat_id"], json!(-100777));
    assert_eq!(seen[0].get("reply_parameters"), None);
    assert_eq!(seen[0].get("message_thread_id"), None);
    assert_eq!(seen[1]["message_thread_id"], json!(9));
    assert!(matches!(
        source.post("chat:x", "Digest", None),
        Posted::Failed(_)
    ));
    // An unbound message thread is still refused before any request.
    assert!(matches!(
        source.post("4242:11", "hi", None),
        Posted::Failed(_)
    ));
}

#[test]
fn a_token_not_of_telegrams_shape_is_never_shown_and_nothing_is_asked() {
    assert_eq!(bot_id_of("123456:secret"), Some("123456"));
    for malformed in [
        "SYNTHETIC-pasted-other-token",
        "SYNTHETIC:not-a-bot-id",
        "123456:",
        ":secret",
        "12a:secret",
    ] {
        assert_eq!(bot_id_of(malformed), None, "{malformed}");
    }
    let synthetic = "SYNTHETIC-pasted-other-token";
    let mock = Mock::start(vec![]);
    let source = mock.source_with(Box::new(move || Ok(Some(synthetic.to_string()))));
    let posts = [
        source.post("123456/4242:11", "Yes.", None),
        source.post("123456/chat:42", "Digest", None),
        source.refuse("123456/-100:310", "5151", "ask the owner"),
    ];
    for post in &posts {
        assert_eq!(post, &Posted::Failed(MALFORMED.into()));
    }
    assert_eq!(source.bind("chat:42"), Err(MALFORMED.into()));
    assert_eq!(source.fetch(None), Err(MALFORMED.into()));
    assert_eq!(source.problem().as_deref(), Some(MALFORMED));
    assert!(mock.seen().is_empty(), "nothing was asked of Telegram");
}

/// A source on `mock`'s clock that closes itself during its first wait inside a post (pacing, a 429's).
fn closing_on_wait(mock: &Mock) -> Arc<TelegramSource> {
    let me: Arc<OnceLock<std::sync::Weak<TelegramSource>>> = Arc::default();
    let (now, clock, it) = (mock.clock.clone(), mock.clock.clone(), me.clone());
    let source = Arc::new(
        TelegramSource::new(&mock.url, Box::new(|| Ok(Some(TOKEN.to_string()))))
            .with_timeout(Duration::from_millis(800))
            .with_clock(
                Box::new(move || now.now()),
                Box::new(move |wait| {
                    clock.advance(wait);
                    if let Some(source) = it.get().and_then(std::sync::Weak::upgrade) {
                        source.close();
                    }
                }),
            ),
    );
    let _ = me.set(Arc::downgrade(&source));
    source
}

#[test]
fn a_close_between_parts_or_in_a_flood_wait_sends_nothing_more() {
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    // Closed while it waits its turn for the second part: the first stands, the second is never asked.
    let mock = Mock::start(vec![ok("send_message.json")]);
    let source = closing_on_wait(&mock);
    let (partly, sent) = source.post_from("123456/4242:11", &long, None, 0);
    assert!(
        matches!(&partly, Posted::Unknown(reason) if reason.contains("1 of 2") && reason.contains("closed")),
        "{partly:?}"
    );
    assert_eq!(sent, 1);
    assert_eq!(mock.seen().len(), 1);

    // Closed while it waits out a 429: nothing was taken, and the part is not asked again.
    let mock = Mock::start(vec![too_many(3)]);
    let source = closing_on_wait(&mock);
    let (refused, sent) = source.post_from("123456/4242:11", "hi", None, 0);
    assert!(
        matches!(&refused, Posted::Failed(reason) if reason.contains("closed")),
        "{refused:?}"
    );
    assert_eq!(sent, 0);
    assert_eq!(mock.seen().len(), 1);
    assert!(source.fetch(None).is_err());
    assert_eq!(mock.seen().len(), 1, "a closed source reads nothing either");
}

#[test]
fn a_request_in_flight_at_close_finishes_and_its_outcome_stands() {
    let (go, wait) = std::sync::mpsc::channel();
    let mock = Mock::start(vec![Reply::When(wait, Box::new(ok("send_message.json")))]);
    let source = Arc::new(mock.source());
    let posting = {
        let source = source.clone();
        std::thread::spawn(move || {
            let confirmed = Mutex::new(Vec::new());
            let ended = source.post_reporting("123456/4242:11", "Yes.", None, 0, &|parts| {
                confirmed.lock().unwrap().push(parts);
                true
            });
            (ended, confirmed.into_inner().unwrap())
        })
    };
    let deadline = std::time::Instant::now() + Duration::from_secs(5);
    while mock.seen().is_empty() {
        assert!(
            std::time::Instant::now() < deadline,
            "the post never reached the mock"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
    source.close();
    go.send(()).unwrap();
    assert_eq!(
        posting.join().unwrap(),
        ((Posted::Posted, 1), vec![1]),
        "Telegram took it: posted, not recast as not sent"
    );
    assert!(matches!(
        source.post("123456/4242:11", "More.", None),
        Posted::Failed(_)
    ));
    assert_eq!(mock.seen().len(), 1, "nothing after the close");
}

#[test]
fn each_part_telegram_confirms_is_reported_before_the_next_is_sent() {
    let long = format!(
        "{}\n{}\n{}",
        "a".repeat(3000),
        "b".repeat(3000),
        "c".repeat(3000)
    );
    let mock = Mock::start(vec![
        ok("send_message.json"),
        ok("send_message.json"),
        Reply::Drop,
    ]);
    let source = mock.source();
    let reported = Mutex::new(Vec::new());
    let (ended, sent) = source.post_reporting("123456/4242:11", &long, None, 0, &|parts| {
        reported.lock().unwrap().push((parts, mock.seen().len()));
        true
    });
    assert!(matches!(ended, Posted::Unknown(_)), "{ended:?}");
    assert_eq!(sent, 2);
    assert_eq!(
        reported.into_inner().unwrap(),
        [(1, 1), (2, 2)],
        "each part was reported once taken, before the next request"
    );
}

#[test]
fn a_schedules_chat_is_bound_to_the_bot_set_at_its_first_attempt() {
    let token = Arc::new(Mutex::new(TOKEN.to_string()));
    let mock = Mock::start(vec![ok("send_message.json")]);
    let current = token.clone();
    let source = mock.source_with(Box::new(move || Ok(Some(current.lock().unwrap().clone()))));
    assert_eq!(
        source.bind("chat:-100777:9").as_deref(),
        Ok("123456/chat:-100777:9")
    );
    assert_eq!(
        source.bind("123456/chat:-100777").as_deref(),
        Ok("123456/chat:-100777")
    );
    assert_eq!(
        source.bind("123456/4242:11").as_deref(),
        Ok("123456/4242:11")
    );
    *token.lock().unwrap() = "654321:another-fake-token".into();
    assert!(matches!(
        source.post("123456/chat:-100777", "Digest", None),
        Posted::Failed(reason) if reason.contains("123456") && reason.contains("654321")
    ));
    assert!(mock.seen().is_empty());
    *token.lock().unwrap() = "123456:rotated-fake-token".into();
    assert_eq!(
        source.post("123456/chat:-100777:9", "Digest", None),
        Posted::Posted
    );
    let seen = &mock.seen()[0];
    assert_eq!(seen.json()["chat_id"], json!(-100777));
    assert_eq!(seen.json()["message_thread_id"], json!(9));
    assert_eq!(seen.json().get("reply_parameters"), None);
}
