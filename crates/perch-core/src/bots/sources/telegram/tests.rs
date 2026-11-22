//! The Telegram source against a mock Bot API on 127.0.0.1 (a random port, its address given as the
//! source's `api`), answering with responses recorded from the Bot API's documented shapes (the
//! files beside this one). The token is an obviously fake one; no test reaches Telegram unless
//! `live_check`'s variables are set.
use super::*;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::JoinHandle;

const TOKEN: &str = "123456:TEST-fake-token-not-real";

fn fixture(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src/bots/sources/telegram")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

/// What the mock does with the next request.
enum Reply {
    /// An HTTP status and a body.
    Answer(u16, String),
    /// Read the request, then close without a word: it may have been done.
    Drop,
    /// Read the request and say nothing until the client gives up.
    Hang,
}

fn ok(name: &str) -> Reply {
    Reply::Answer(200, fixture(name))
}

fn status(code: u16, name: &str) -> Reply {
    Reply::Answer(code, fixture(name))
}

/// A request the mock took: the path (with the token in it, as Telegram's are) and the body.
#[derive(Debug, Clone)]
struct Seen {
    path: String,
    body: String,
}

impl Seen {
    fn method(&self) -> &str {
        self.path.rsplit('/').next().unwrap_or_default()
    }
    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or(Value::Null)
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
            seen,
            replies,
            stop,
            thread: Some(thread),
        }
    }

    fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    fn source(&self) -> TelegramSource {
        TelegramSource::new(&self.url, Box::new(|| Ok(Some(TOKEN.to_string()))))
            .with_timeout(Duration::from_millis(800))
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
            ("123456:900001", "4242:11", "4242", "Is the build green?"),
            (
                "123456:900002",
                "-1001234567890:310",
                "5151",
                "please check the logs"
            ),
            (
                "123456:900004",
                "-1001234567890:312",
                "6161",
                "and the tests too"
            ),
            (
                "123456:900006",
                "-1009876543210:77:70",
                "7171",
                "hi from a topic"
            ),
        ],
        "a group message for someone else, a sticker and another bot are not passed on"
    );
    assert_eq!(first.events[0].sender_name, "Ana Lima");
    assert_eq!(first.events[2].sender_name, "Cy");
    assert_eq!(
        first.cursor.as_deref(),
        Some("123456:900008"),
        "past the last update, passed on or not"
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
    source.fetch(Some("999:5")).unwrap();
    assert_eq!(mock.seen()[0].json().get("offset"), None);
    assert!(source.fetch(Some("123456:x")).is_err());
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
    let webhook = source.fetch(None).unwrap_err();
    assert!(
        webhook.contains("webhook") && webhook.contains("deleteWebhook"),
        "{webhook}"
    );
    assert_eq!(source.problem().as_deref(), Some(webhook.as_str()));
    assert!(source.fetch(None).unwrap_err().contains("Another program"));
    assert!(source
        .fetch(None)
        .unwrap_err()
        .contains("did not accept the bot token"));
    let odd = source.fetch(None).unwrap_err();
    assert!(!odd.contains(TOKEN) && odd.contains("<token>"), "{odd}");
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
    assert!(matches!(source.post("1:2", "hi", None), Posted::Failed(_)));
}

#[test]
fn a_reply_answers_its_message_in_the_same_chat_and_topic_and_a_long_one_is_split() {
    let mock = Mock::start(vec![
        ok("send_message.json"),
        ok("send_message.json"),
        ok("send_message.json"),
    ]);
    let source = mock.source();
    assert_eq!(source.post("4242:11", "Yes.", None), Posted::Posted);
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    assert_eq!(
        source.post("-1009876543210:77:70", &long, None),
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
        source.post("4242:11", "Here it is.", Some(&path)),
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
        .post("4242:11", "", Some(&dir.join("gone.txt")));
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
        matches!(mock.source().post("4242:11", "hi", None), Posted::Failed(reason) if reason.contains("chat not found"))
    );
    let closed = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", closed.local_addr().unwrap());
    drop(closed);
    let nowhere = TelegramSource::new(url, Box::new(|| Ok(Some(TOKEN.to_string()))));
    let refused = nowhere.post("4242:11", "hi", None);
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
        let outcome = source.post("4242:11", "hi", None);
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
    let outcome = mock.source().post("4242:11", &"x ".repeat(3000), None);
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
        mock.source().refuse("4242:11", "4242", "ask the owner"),
        Posted::Posted
    );
    let seen = mock.seen();
    assert_eq!(seen[0].json()["chat_id"], json!(4242));
    assert_eq!(seen[0].json()["reply_parameters"]["message_id"], json!(11));

    let mock = Mock::start(vec![ok("send_message.json")]);
    assert_eq!(
        mock.source()
            .refuse("-1001234567890:310", "5151", "ask the owner"),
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
            .refuse("-1001234567890:310", "5151", "ask the owner"),
        Posted::Posted
    );
    let group = mock.seen()[1].json();
    assert_eq!(group["chat_id"], json!(-1001234567890i64));
    assert_eq!(group["reply_parameters"]["message_id"], json!(310));

    // A private note that may have gone out is not followed by a second one in the group.
    let mock = Mock::start(vec![Reply::Drop]);
    assert!(matches!(
        mock.source().refuse("-1001234567890:310", "5151", "ask"),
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
    assert!(parse_thread("4242:11").is_some());
    assert_eq!(
        parse_thread("-5:6:7"),
        Some(Thread {
            chat: -5,
            message: 6,
            topic: Some(7)
        })
    );
    assert_eq!(parse_thread("4242"), None);
    assert_eq!(parse_thread("a:b"), None);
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
    let token = source.token().unwrap();
    assert!(!source.username(&token).unwrap().is_empty());
    source.fetch(None).unwrap();
    if let Ok(chat) = std::env::var("PERCH_BOTS_LIVE_TELEGRAM_CHAT") {
        let chat: i64 = chat.parse().unwrap();
        assert_eq!(
            source.send_to(
                chat,
                None,
                "Perch live check: the Telegram source can post.",
                None
            ),
            Posted::Posted
        );
    }
}
