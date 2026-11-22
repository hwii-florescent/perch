//! The Slack source against a local mock of Slack's Web API and of its Socket Mode WebSocket, both on
//! 127.0.0.1 with a random port, as Slack's own SDKs test theirs (python-slack-sdk's mock web API and socket mode
//! servers). The answers are Slack's documented shapes with obviously fake ids and tokens.
use super::*;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::atomic::AtomicUsize;

const APP: &str = "xapp-1-fake-app-token";
const BOT: &str = "xoxb-fake-bot-token";
const NOW: u64 = 1_700_000_000;

fn clock() -> Clock {
    Arc::new(|| Duration::from_secs(NOW))
}

fn wait_until(what: &str, mut done: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(15);
    while !done() {
        assert!(Instant::now() < deadline, "timed out waiting for {what}");
        std::thread::sleep(Duration::from_millis(50));
    }
}

#[derive(Clone, Debug)]
struct Call {
    method: String,
    token: String,
    form: HashMap<String, String>,
    body: Vec<u8>,
}

enum Reply {
    Json(Value),
    Status(u16),
    /// Read the request, close without an answer.
    Drop,
    /// Read the request, never answer.
    Hang,
}

/// Slack's Web API on a random local port: every request is recorded, and `handler` answers it.
struct MockApi {
    base: String,
    port: u16,
    calls: Arc<Mutex<Vec<Call>>>,
    stop: Arc<AtomicBool>,
}

impl MockApi {
    fn start(handler: impl Fn(&Call) -> Reply + Send + Sync + 'static) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let calls: Arc<Mutex<Vec<Call>>> = Arc::default();
        let stop = Arc::new(AtomicBool::new(false));
        let handler = Arc::new(handler);
        let (kept, stopped) = (calls.clone(), stop.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                if stopped.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(stream) = stream else { continue };
                let (handler, kept, stopped) = (handler.clone(), kept.clone(), stopped.clone());
                std::thread::spawn(move || serve(stream, &*handler, &kept, &stopped));
            }
        });
        Self {
            base: format!("http://127.0.0.1:{port}/api/"),
            port,
            calls,
            stop,
        }
    }

    fn calls(&self, method: &str) -> Vec<Call> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|call| call.method == method)
            .cloned()
            .collect()
    }
}

impl Drop for MockApi {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(("127.0.0.1", self.port));
    }
}

fn serve(
    stream: TcpStream,
    handler: &(dyn Fn(&Call) -> Reply + Send + Sync),
    calls: &Mutex<Vec<Call>>,
    stop: &AtomicBool,
) {
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut line = String::new();
    if reader.read_line(&mut line).unwrap_or(0) == 0 {
        return;
    }
    let path = line
        .split_whitespace()
        .nth(1)
        .unwrap_or_default()
        .to_string();
    let (mut length, mut token) = (0usize, String::new());
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).unwrap_or(0) == 0 {
            return;
        }
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        let Some((name, value)) = header.split_once(':') else {
            continue;
        };
        match name.to_ascii_lowercase().as_str() {
            "content-length" => length = value.trim().parse().unwrap_or(0),
            "authorization" => token = value.trim().trim_start_matches("Bearer ").to_string(),
            _ => {}
        }
    }
    let mut body = vec![0; length];
    if reader.read_exact(&mut body).is_err() {
        return;
    }
    let call = Call {
        method: path.strip_prefix("/api/").unwrap_or("upload").to_string(),
        token,
        form: parse_form(&body),
        body,
    };
    calls.lock().unwrap().push(call.clone());
    let mut stream = stream;
    match handler(&call) {
        Reply::Json(value) => {
            let body = value.to_string();
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
        Reply::Status(status) => {
            let _ = write!(
                stream,
                "HTTP/1.1 {status} Nope\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
        }
        Reply::Drop => {}
        Reply::Hang => {
            while !stop.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(50));
            }
        }
    }
}

fn parse_form(body: &[u8]) -> HashMap<String, String> {
    let decode = |text: &str| {
        let bytes = text.replace('+', " ").into_bytes();
        let mut out = Vec::new();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'%' && i + 2 < bytes.len() {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(byte) = u8::from_str_radix(hex, 16) {
                    out.push(byte);
                    i += 3;
                    continue;
                }
            }
            out.push(bytes[i]);
            i += 1;
        }
        String::from_utf8_lossy(&out).into_owned()
    };
    String::from_utf8_lossy(body)
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .map(|(key, value)| (decode(key), decode(value)))
        .collect()
}

fn ok(extra: Value) -> Reply {
    let mut body = json!({ "ok": true });
    body.as_object_mut()
        .unwrap()
        .extend(extra.as_object().cloned().unwrap_or_default());
    Reply::Json(body)
}

/// What one socket connection of the mock does, in order.
enum Step {
    Send(Value),
    /// Read (and record acks) until the flag is set.
    Await(Arc<AtomicBool>),
    /// Read until the client goes.
    Hold,
}

/// Slack's Socket Mode endpoint on a random local port: one script per connection, in order.
struct MockSocket {
    url: String,
    acks: Arc<Mutex<Vec<String>>>,
    opened: Arc<AtomicUsize>,
    stop: Arc<AtomicBool>,
}

impl MockSocket {
    fn start(scripts: Vec<Vec<Step>>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!(
            "ws://127.0.0.1:{}/link/?ticket=fake-ticket",
            listener.local_addr().unwrap().port()
        );
        let acks: Arc<Mutex<Vec<String>>> = Arc::default();
        let opened = Arc::new(AtomicUsize::new(0));
        let stop = Arc::new(AtomicBool::new(false));
        let (kept, count, stopped) = (acks.clone(), opened.clone(), stop.clone());
        listener.set_nonblocking(true).unwrap();
        std::thread::spawn(move || {
            for script in scripts {
                let stream = loop {
                    if stopped.load(Ordering::SeqCst) {
                        return;
                    }
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(_) => std::thread::sleep(Duration::from_millis(20)),
                    }
                };
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_millis(50)))
                    .unwrap();
                let Ok(mut socket) = tungstenite::accept(stream) else {
                    continue;
                };
                count.fetch_add(1, Ordering::SeqCst);
                let pump = |socket: &mut tungstenite::WebSocket<TcpStream>| match socket.read() {
                    Ok(Message::Text(text)) => {
                        let frame: Value = serde_json::from_str(&text).unwrap_or_default();
                        if let Some(id) = frame["envelope_id"].as_str() {
                            kept.lock().unwrap().push(id.to_string());
                        }
                        true
                    }
                    Ok(Message::Close(_)) => false,
                    Ok(_) => true,
                    Err(tungstenite::Error::Io(error))
                        if matches!(
                            error.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                        ) =>
                    {
                        let _ = socket.flush();
                        true
                    }
                    Err(_) => false,
                };
                for step in script {
                    match step {
                        Step::Send(frame) => socket.send(Message::Text(frame.to_string())).unwrap(),
                        Step::Await(flag) => {
                            while !flag.load(Ordering::SeqCst) && !stopped.load(Ordering::SeqCst) {
                                if !pump(&mut socket) {
                                    break;
                                }
                            }
                        }
                        Step::Hold => while !stopped.load(Ordering::SeqCst) && pump(&mut socket) {},
                    }
                }
                let _ = socket.close(None);
                for _ in 0..10 {
                    if !pump(&mut socket) {
                        break;
                    }
                }
            }
        });
        Self {
            url,
            acks,
            opened,
            stop,
        }
    }
}

impl Drop for MockSocket {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

fn envelope(id: &str, event: Value) -> Value {
    json!({
        "envelope_id": id,
        "type": "events_api",
        "accepts_response_payload": false,
        "retry_attempt": 0,
        "payload": { "type": "event_callback", "team_id": "T0FAKE", "event_id": format!("Ev{id}"), "event": event }
    })
}

fn message(channel: &str, user: &str, ts: &str, text: &str) -> Value {
    json!({ "type": "message", "channel": channel, "user": user, "ts": ts, "text": text })
}

/// Slack's history, newest first, of what is after `oldest`.
fn after(messages: &[Value], oldest: &str) -> Value {
    let mut found: Vec<Value> = messages
        .iter()
        .filter(|message| ts_key(message["ts"].as_str().unwrap()) > ts_key(oldest))
        .cloned()
        .collect();
    found.reverse();
    json!(found)
}

fn base_answers(call: &Call) -> Option<Reply> {
    match call.method.as_str() {
        "auth.test" => Some(ok(json!({ "user_id": "UBOT", "team_id": "T0FAKE" }))),
        "users.info" if call.form.get("user").map(String::as_str) == Some("U1") => Some(ok(
            json!({ "user": { "id": "U1", "name": "ana", "real_name": "Ana Real", "profile": { "display_name": "Ana" } } }),
        )),
        "users.info" => Some(Reply::Json(
            json!({ "ok": false, "error": "user_not_found" }),
        )),
        _ => None,
    }
}

#[test]
fn socket_mode_events_are_acknowledged_and_a_reconnect_catches_up_from_history() {
    let disconnect = Arc::new(AtomicBool::new(false));
    let mention = json!({ "type": "app_mention", "channel": "C1", "user": "U1", "ts": "1700000100.000100", "text": "<@UBOT> hi there" });
    let dm = json!({ "type": "message", "channel_type": "im", "channel": "D1", "user": "U1", "ts": "1700000101.000000", "text": "dm text" });
    let socket = MockSocket::start(vec![
        vec![
            Step::Send(json!({ "type": "hello", "num_connections": 1 })),
            Step::Send(envelope("e1", mention.clone())),
            Step::Send(envelope("e2", dm.clone())),
            Step::Send(envelope(
                "e3",
                json!({ "type": "message", "channel_type": "im", "channel": "D1", "user": "UBOT", "bot_id": "B1", "ts": "1700000102.000000", "text": "my own echo" }),
            )),
            Step::Send(envelope(
                "e4",
                json!({ "type": "message", "subtype": "message_changed", "channel_type": "im", "channel": "D1", "ts": "1700000103.000000" }),
            )),
            Step::Send(
                json!({ "envelope_id": "e5", "type": "slash_commands", "payload": { "command": "/perch" } }),
            ),
            Step::Await(disconnect.clone()),
            Step::Send(json!({ "type": "disconnect", "reason": "refresh_requested" })),
        ],
        vec![
            Step::Send(json!({ "type": "hello", "num_connections": 1 })),
            Step::Hold,
        ],
    ]);
    // Slack's history holds what was posted, the live messages included.
    let history: Arc<Mutex<HashMap<String, Vec<Value>>>> = Arc::new(Mutex::new(HashMap::from([
        ("C1".to_string(), vec![mention.clone()]),
        ("D1".to_string(), vec![dm.clone()]),
    ])));
    let (url, kept) = (socket.url.clone(), history.clone());
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        match call.method.as_str() {
            "apps.connections.open" => ok(json!({ "url": url })),
            "users.conversations" => ok(
                json!({ "channels": [{ "id": "C1", "is_channel": true }, { "id": "D1", "is_im": true }] }),
            ),
            "conversations.history" => {
                let channel = &call.form["channel"];
                let messages = kept
                    .lock()
                    .unwrap()
                    .get(channel)
                    .cloned()
                    .unwrap_or_default();
                ok(json!({ "messages": after(&messages, &call.form["oldest"]), "has_more": false }))
            }
            _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
        }
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );

    let first = source.fetch(None).unwrap();
    assert!(first.events.is_empty(), "a new bot starts from now");
    let mut cursor = first.cursor;
    assert_eq!(
        serde_json::from_str::<Cursor>(cursor.as_deref().unwrap())
            .unwrap()
            .since,
        "1700000000.000000"
    );
    // What the engine keeps: each event id once.
    let mut kept_events: BTreeMap<String, Event> = BTreeMap::new();
    let mut fetch = |cursor: &mut Option<String>| {
        let fetched = source.fetch(cursor.as_deref()).unwrap();
        let ids: HashSet<_> = fetched
            .events
            .iter()
            .map(|event| event.event_id.clone())
            .collect();
        assert_eq!(
            ids.len(),
            fetched.events.len(),
            "one fetch has each message once"
        );
        *cursor = fetched.cursor;
        for event in fetched.events {
            kept_events.entry(event.event_id.clone()).or_insert(event);
        }
        kept_events.clone()
    };
    wait_until("the live mention and direct message", || {
        fetch(&mut cursor).len() == 2 && socket.acks.lock().unwrap().len() == 5
    });
    let events = fetch(&mut cursor);
    let mention = &events["C1:1700000100.000100"];
    assert_eq!(
        mention.thread_id, "C1/1700000100.000100",
        "a mention is answered in its thread"
    );
    assert_eq!(mention.text, "hi there");
    assert_eq!(
        (mention.sender_id.as_str(), mention.sender_name.as_str()),
        ("U1", "Ana")
    );
    let direct = &events["D1:1700000101.000000"];
    assert_eq!(
        direct.thread_id, "D1",
        "a direct message is answered in the conversation"
    );
    assert_eq!(direct.text, "dm text");
    assert_eq!(
        *socket.acks.lock().unwrap(),
        ["e1", "e2", "e3", "e4", "e5"],
        "every envelope is acknowledged once"
    );

    // While the socket is away, someone mentions the bot; Socket Mode drops it, the history has it.
    history.lock().unwrap().get_mut("C1").unwrap().extend([
        message("C1", "U1", "1700000200.000000", "<@UBOT> did you miss this"),
        message("C1", "U1", "1700000201.000000", "talking among ourselves"),
    ]);
    let before = api.calls("conversations.history").len();
    disconnect.store(true, Ordering::SeqCst);
    wait_until("the reconnect's catch-up", || {
        fetch(&mut cursor).contains_key("C1:1700000200.000000")
    });
    assert_eq!(
        socket.opened.load(Ordering::SeqCst),
        2,
        "a disconnect opens a new socket"
    );
    let events = fetch(&mut cursor);
    assert_eq!(events.len(), 3, "{events:?}");
    assert_eq!(events["C1:1700000200.000000"].text, "did you miss this");
    let caught: Vec<(String, String)> = api.calls("conversations.history")[before..]
        .iter()
        .map(|call| (call.form["channel"].clone(), call.form["oldest"].clone()))
        .collect();
    assert!(
        caught.contains(&("C1".into(), "1700000100.000100".into())),
        "from the last ts seen there: {caught:?}"
    );
    assert!(
        caught.contains(&("D1".into(), "1700000101.000000".into())),
        "{caught:?}"
    );
    let seen = serde_json::from_str::<Cursor>(cursor.as_deref().unwrap())
        .unwrap()
        .seen;
    assert_eq!(seen["C1"], "1700000200.000000");

    let calls = api.calls.lock().unwrap().clone();
    assert!(calls
        .iter()
        .any(|call| call.method == "apps.connections.open"));
    for call in &calls {
        let token = if call.method == "apps.connections.open" {
            APP
        } else {
            BOT
        };
        assert_eq!(call.token, token, "{} uses the right token", call.method);
    }
    drop(source);
    wait_until("the socket to close", || {
        socket.opened.load(Ordering::SeqCst) == 2
    });
}

#[test]
fn a_catch_up_reads_every_conversation_and_new_thread_replies_and_keeps_only_whats_for_the_bot() {
    let failing = Arc::new(AtomicBool::new(true));
    let fail = failing.clone();
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        let oldest = call.form.get("oldest").cloned().unwrap_or_default();
        match (
            call.method.as_str(),
            call.form.get("channel").map(String::as_str),
        ) {
            ("users.conversations", _) if !call.form.contains_key("cursor") => ok(
                json!({ "channels": [{ "id": "C1" }], "response_metadata": { "next_cursor": "page2" } }),
            ),
            ("users.conversations", _) => ok(
                json!({ "channels": [{ "id": "G1", "is_private": true }, { "id": "C2" }], "response_metadata": { "next_cursor": "" } }),
            ),
            ("conversations.history", Some("C1")) if fail.load(Ordering::SeqCst) => {
                Reply::Json(json!({ "ok": false, "error": "ratelimited" }))
            }
            ("conversations.history", Some("C1")) => ok(json!({ "messages": after(&[
                json!({ "type": "message", "user": "U1", "ts": "1700000095.000000", "text": "a thread", "thread_ts": "1700000095.000000", "reply_count": 2, "latest_reply": "1700000120.000000" }),
                json!({ "type": "message", "user": "U1", "ts": "1700000096.000000", "text": "<@UBOT|perch> please" }),
                json!({ "type": "message", "user": "UBOT", "bot_id": "B1", "ts": "1700000097.000000", "text": "<@UBOT> from myself" }),
                json!({ "type": "message", "subtype": "channel_join", "user": "U2", "ts": "1700000098.000000", "text": "<@UBOT> joined" }),
                json!({ "type": "message", "user": "U2", "ts": "1700000099.000000", "text": "no mention" }),
            ], &oldest) })),
            ("conversations.replies", Some("C1")) => ok(json!({ "messages": [
                { "type": "message", "user": "U1", "ts": "1700000095.000000", "thread_ts": "1700000095.000000", "text": "a thread <@UBOT>" },
                { "type": "message", "user": "U2", "ts": "1700000120.000000", "thread_ts": "1700000095.000000", "text": "<@UBOT> in thread" },
            ] })),
            ("conversations.history", Some("G1")) => ok(
                json!({ "messages": after(&[message("G1", "U2", "1700000050.000000", "<@UBOT> private")], &oldest) }),
            ),
            ("conversations.history", _) => ok(json!({ "messages": [] })),
            _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
        }
    });
    let mut source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    Arc::get_mut(&mut source.inner).unwrap().socket = false;
    source.inner.live.lock().unwrap().hellos = 1;
    let cursor =
        json!({ "since": "1700000000.000000", "seen": { "C1": "1700000090.000000" } }).to_string();

    let error = source.fetch(Some(&cursor)).unwrap_err();
    assert_eq!(error, "Slack refused conversations.history: ratelimited");
    failing.store(false, Ordering::SeqCst);
    let fetched = source.fetch(Some(&cursor)).unwrap();
    let got: Vec<(&str, &str, &str)> = fetched
        .events
        .iter()
        .map(|event| {
            (
                event.event_id.as_str(),
                event.thread_id.as_str(),
                event.text.as_str(),
            )
        })
        .collect();
    assert_eq!(
        got,
        [
            ("G1:1700000050.000000", "G1/1700000050.000000", "private"),
            ("C1:1700000096.000000", "C1/1700000096.000000", "please"),
            ("C1:1700000120.000000", "C1/1700000095.000000", "in thread"),
        ],
        "in ts order; the thread's first message, its own and others' are not for the bot"
    );
    assert_eq!(
        fetched.events[0].sender_name, "U2",
        "Slack would not name them, so their id stands in"
    );
    let oldest: HashMap<String, String> = api
        .calls("conversations.history")
        .iter()
        .map(|call| (call.form["channel"].clone(), call.form["oldest"].clone()))
        .collect();
    assert_eq!(oldest["C1"], "1700000090.000000");
    assert_eq!(
        oldest["G1"], "1700000000.000000",
        "a conversation not seen yet starts from since"
    );
    assert_eq!(oldest["C2"], "1700000000.000000");
    let replies = api.calls("conversations.replies");
    assert_eq!(replies.len(), 1);
    assert_eq!(
        (
            replies[0].form["ts"].as_str(),
            replies[0].form["oldest"].as_str()
        ),
        ("1700000095.000000", "1700000090.000000")
    );
    let next: Cursor = serde_json::from_str(fetched.cursor.as_deref().unwrap()).unwrap();
    assert_eq!(next.since, "1700000000.000000");
    assert_eq!(next.seen["C1"], "1700000120.000000");
    assert_eq!(next.seen["G1"], "1700000050.000000");

    let histories = api.calls("conversations.history").len();
    let again = source.fetch(fetched.cursor.as_deref()).unwrap();
    assert!(again.events.is_empty());
    assert_eq!(
        api.calls("conversations.history").len(),
        histories,
        "one catch-up per hello"
    );
    assert!(source.fetch(Some("not json")).is_err());
}

#[test]
fn posts_go_to_their_thread_and_an_uncertain_one_is_told_from_a_failed_one() {
    let api = MockApi::start(|call| {
        match call
            .form
            .get("text")
            .map(String::as_str)
            .unwrap_or_default()
        {
            "refused" => Reply::Json(json!({ "ok": false, "error": "channel_not_found" })),
            "odd" => {
                Reply::Json(json!({ "ok": false, "error": "invalid <auth> see https://x.test/" }))
            }
            "server" => Reply::Status(500),
            "throttled" => Reply::Status(429),
            "dropped" => Reply::Drop,
            "hang" => Reply::Hang,
            _ => ok(json!({ "channel": "C1", "ts": "1700000300.000000" })),
        }
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(1),
    );
    assert_eq!(
        source.post("C1/1700000100.000100", "hello", None),
        Posted::Posted
    );
    assert_eq!(source.post("D1", "hello", None), Posted::Posted);
    let posts = api.calls("chat.postMessage");
    assert_eq!(posts[0].form["channel"], "C1");
    assert_eq!(posts[0].form["thread_ts"], "1700000100.000100");
    assert_eq!(posts[0].form["text"], "hello");
    assert_eq!(posts[0].token, BOT);
    assert!(!posts[1].form.contains_key("thread_ts"));

    assert_eq!(
        source.refuse("C1/1700000100.000100", "U9", "ask the owner"),
        Posted::Posted
    );
    let refusal = &api.calls("chat.postEphemeral")[0];
    assert_eq!(
        (
            refusal.form["channel"].as_str(),
            refusal.form["user"].as_str(),
            refusal.form["thread_ts"].as_str(),
            refusal.form["text"].as_str()
        ),
        ("C1", "U9", "1700000100.000100", "ask the owner"),
        "the refusal is shown only to its sender"
    );

    let outcomes = ["refused", "odd", "throttled", "server", "dropped", "hang"]
        .map(|text| source.post("C1", text, None));
    assert_eq!(
        outcomes[0],
        Posted::Failed("Slack refused chat.postMessage: channel_not_found".into())
    );
    assert_eq!(
        outcomes[1],
        Posted::Failed("Slack refused chat.postMessage: invalidauthseehttpsxtest".into())
    );
    assert_eq!(
        outcomes[2],
        Posted::Failed("Slack refused chat.postMessage (HTTP 429)".into())
    );
    assert!(
        matches!(outcomes[3], Posted::Unknown(_)),
        "a 5xx may have posted: {:?}",
        outcomes[3]
    );
    assert!(
        matches!(outcomes[4], Posted::Unknown(_)),
        "a dropped answer may have posted: {:?}",
        outcomes[4]
    );
    assert!(
        matches!(outcomes[5], Posted::Unknown(_)),
        "a timeout may have posted: {:?}",
        outcomes[5]
    );
    for text in ["server", "dropped", "hang"] {
        let sent = api
            .calls("chat.postMessage")
            .iter()
            .filter(|call| call.form["text"] == text)
            .count();
        assert_eq!(sent, 1, "an uncertain {text} post is never sent again");
    }
    for outcome in &outcomes {
        let (Posted::Failed(reason) | Posted::Unknown(reason)) = outcome else {
            unreachable!()
        };
        assert!(
            !reason.contains(BOT) && !reason.contains("xox") && !reason.contains("://"),
            "{reason}"
        );
    }

    let closed = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = closed.local_addr().unwrap().port();
    drop(closed);
    let nowhere = SlackSource::new(
        &format!("http://127.0.0.1:{port}/api/"),
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(1),
    );
    assert_eq!(
        nowhere.post("C1", "hello", None),
        Posted::Failed("Perch could not reach Slack for chat.postMessage".into()),
        "nothing left this computer"
    );
}

#[test]
fn a_file_is_uploaded_then_shared_in_the_thread_with_the_text() {
    let upload_fails = Arc::new(AtomicBool::new(false));
    let fails = upload_fails.clone();
    let port = Arc::new(Mutex::new(0u16));
    let port_of = port.clone();
    let api = MockApi::start(move |call| match call.method.as_str() {
        "files.getUploadURLExternal" => ok(
            json!({ "upload_url": format!("http://127.0.0.1:{}/upload/F0FAKE", port_of.lock().unwrap()), "file_id": "F0FAKE" }),
        ),
        "upload" if fails.load(Ordering::SeqCst) => Reply::Status(500),
        "upload" => Reply::Json(json!("OK")),
        "files.completeUploadExternal" => ok(json!({ "files": [{ "id": "F0FAKE" }] })),
        _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
    });
    *port.lock().unwrap() = api.port;
    let dir = std::env::temp_dir().join(format!("perch-slack-file-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("report.txt");
    std::fs::write(&path, "hello file").unwrap();
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );

    assert_eq!(
        source.post("C1/1700000100.000100", "here it is", Some(&path)),
        Posted::Posted
    );
    let asked = &api.calls("files.getUploadURLExternal")[0];
    assert_eq!(
        (
            asked.form["filename"].as_str(),
            asked.form["length"].as_str()
        ),
        ("report.txt", "10")
    );
    let uploaded = &api.calls("upload")[0];
    assert_eq!(uploaded.body, b"hello file");
    assert_eq!(
        uploaded.token, "",
        "the upload address is signed: the bot token does not go there"
    );
    let shared = &api.calls("files.completeUploadExternal")[0];
    assert!(shared.form["files"].contains("F0FAKE"));
    assert_eq!(
        (
            shared.form["channel_id"].as_str(),
            shared.form["thread_ts"].as_str(),
            shared.form["initial_comment"].as_str()
        ),
        ("C1", "1700000100.000100", "here it is")
    );

    upload_fails.store(true, Ordering::SeqCst);
    assert_eq!(
        source.post("C1", "again", Some(&path)),
        Posted::Failed("Perch could not upload the file to Slack".into())
    );
    assert_eq!(
        api.calls("files.completeUploadExternal").len(),
        1,
        "an upload not completed shares nothing"
    );
    assert!(matches!(
        source.post("C1", "gone", Some(&dir.join("missing.txt"))),
        Posted::Failed(_)
    ));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_refused_app_token_is_the_source_problem_until_a_socket_opens() {
    let api = MockApi::start(|call| match call.method.as_str() {
        "apps.connections.open" => Reply::Json(json!({ "ok": false, "error": "invalid_auth" })),
        _ => ok(json!({})),
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    assert_eq!(source.problem(), None);
    let fetched = source.fetch(None).unwrap();
    wait_until("the socket's refusal", || source.problem().is_some());
    assert_eq!(
        source.problem().as_deref(),
        Some("Slack refused apps.connections.open: invalid_auth")
    );
    assert!(source.fetch(Some("not json")).is_err());
    assert_eq!(
        source.problem().as_deref(),
        Some("Perch cannot read the Slack source's cursor"),
        "a failed fetch says so first"
    );
    source.fetch(fetched.cursor.as_deref()).unwrap();
    assert_eq!(
        source.problem().as_deref(),
        Some("Slack refused apps.connections.open: invalid_auth")
    );
}

#[test]
fn ts_compare_as_numbers_and_threads_split() {
    assert_eq!(ts_key("1700000100.000100"), ts_key("1700000100.0001"));
    assert!(ts_key("1700000100.000101") > ts_key("1700000100.0001"));
    assert!(ts_key("1700000100.1") > ts_key("1700000100.000100"));
    assert!(ts_key("999999999.9") < ts_key("1000000000.0"));
    assert_eq!(
        ts_of(Duration::from_micros(1_700_000_000_000_100)),
        "1700000000.000100"
    );
    assert_eq!(split_thread("C1/1.2"), ("C1", Some("1.2")));
    assert_eq!(split_thread("D1"), ("D1", None));
}

/// The live check against a real Slack app, skipped unless asked: `PERCH_SLACK_LIVE_SECRETS` names the
/// `bot-secrets.json` of an isolated probe core run with `PERCH_SECRETS=file` whose bot `PERCH_SLACK_LIVE_BOT` has
/// both Slack tokens set through Settings. It checks the bot token, opens Socket Mode and waits for Slack's hello;
/// with `PERCH_SLACK_LIVE_CHANNEL` (a channel id the bot is in, or `<channel>/<ts>`) it also posts one message there.
/// `cargo test -p perch-core live_slack -- --nocapture`
#[test]
fn live_slack_app_when_asked() {
    let (Ok(secrets), Ok(bot)) = (
        std::env::var("PERCH_SLACK_LIVE_SECRETS"),
        std::env::var("PERCH_SLACK_LIVE_BOT"),
    ) else {
        eprintln!("skipped: set PERCH_SLACK_LIVE_SECRETS and PERCH_SLACK_LIVE_BOT to check a real Slack app");
        return;
    };
    let store = crate::secrets::SecretStore::file(secrets.into());
    let source =
        SlackSource::from_secrets(&store, &bot).expect("that bot has both Slack tokens set");
    source
        .inner
        .bot_user()
        .expect("Slack accepts the bot token");
    let fetched = source.fetch(None).expect("a first fetch");
    wait_until("Slack's hello", || source.connected());
    source
        .fetch(fetched.cursor.as_deref())
        .expect("a fetch after the hello");
    if let Ok(channel) = std::env::var("PERCH_SLACK_LIVE_CHANNEL") {
        assert_eq!(
            source.post(&channel, "Perch's live check of its Slack source.", None),
            Posted::Posted
        );
    }
}
