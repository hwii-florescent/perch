//! The Slack source against a local mock of Slack's Web API and of its Socket Mode WebSocket, both on
//! 127.0.0.1 with a random port, as Slack's own SDKs test theirs (python-slack-sdk's mock web API and socket mode
//! servers). The answers are Slack's documented shapes with obviously fake ids and tokens.
use super::*;
use crate::bots::source::captured_logs;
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
    at: Instant,
    method: String,
    token: String,
    form: HashMap<String, String>,
    body: Vec<u8>,
}

enum Reply {
    Json(Value),
    Status(u16),
    /// HTTP 429 with this Retry-After.
    Throttled(u64),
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
        at: Instant::now(),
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
        Reply::Throttled(seconds) => {
            let _ = write!(
                stream,
                "HTTP/1.1 429 Too Many Requests\r\nRetry-After: {seconds}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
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
    /// Connections whose client closed or went away while the mock held them.
    closed: Arc<AtomicUsize>,
    /// The request target of each handshake.
    paths: Arc<Mutex<Vec<String>>>,
    stop: Arc<AtomicBool>,
}

impl MockSocket {
    fn start(scripts: Vec<Vec<Step>>) -> Self {
        Self::with_ticket(scripts, "fake-ticket")
    }

    // tungstenite's handshake callback returns its own (large) error type.
    #[allow(clippy::result_large_err)]
    fn with_ticket(scripts: Vec<Vec<Step>>, ticket: &str) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!(
            "ws://127.0.0.1:{}/link/?ticket={ticket}",
            listener.local_addr().unwrap().port()
        );
        let acks: Arc<Mutex<Vec<String>>> = Arc::default();
        let opened = Arc::new(AtomicUsize::new(0));
        let closed = Arc::new(AtomicUsize::new(0));
        let paths: Arc<Mutex<Vec<String>>> = Arc::default();
        let stop = Arc::new(AtomicBool::new(false));
        let (kept, count, stopped) = (acks.clone(), opened.clone(), stop.clone());
        let (gone, targets) = (closed.clone(), paths.clone());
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
                let target = targets.clone();
                let Ok(mut socket) = tungstenite::accept_hdr(
                    stream,
                    move |request: &tungstenite::handshake::server::Request,
                          response: tungstenite::handshake::server::Response| {
                        target.lock().unwrap().push(request.uri().to_string());
                        Ok(response)
                    },
                ) else {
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
                        Step::Hold => {
                            while !stopped.load(Ordering::SeqCst) {
                                if !pump(&mut socket) {
                                    gone.fetch_add(1, Ordering::SeqCst);
                                    break;
                                }
                            }
                        }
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
            closed,
            paths,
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

/// Whether the latest gap is read to its end.
fn caught_up(source: &SlackSource) -> bool {
    let live = source.inner.live.lock().unwrap();
    let catch = source.inner.catch.lock().unwrap();
    live.gaps > 0
        && catch.gap == live.gaps
        && catch.page.is_none()
        && catch.conversations.values().all(|c| c.done)
}

/// A source for the catch-up alone: no socket, one gap open, its catch-up running from `cursor`.
fn catching_up(api: &MockApi, cursor: &str) -> SlackSource {
    let mut source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    Arc::get_mut(&mut source.inner).unwrap().socket = false;
    source.inner.live.lock().unwrap().gaps = 1;
    source
        .inner
        .start_threads(&serde_json::from_str(cursor).unwrap());
    source
}

/// A poll as the engine makes it when the commit works: fetch, then keep.
fn poll(source: &SlackSource, cursor: &mut Option<String>) -> Vec<Event> {
    let fetched = source.fetch(cursor.as_deref()).unwrap();
    let ids: HashSet<_> = fetched.events.iter().map(|e| e.event_id.clone()).collect();
    assert_eq!(
        ids.len(),
        fetched.events.len(),
        "one fetch has each message once"
    );
    source.kept(fetched.cursor.as_deref());
    *cursor = fetched.cursor;
    fetched.events
}

fn cursor_of(text: &Option<String>) -> Cursor {
    serde_json::from_str(text.as_deref().unwrap()).unwrap()
}

fn ids(events: &[Event]) -> Vec<&str> {
    events.iter().map(|event| event.event_id.as_str()).collect()
}

/// Slack's replies of one thread: its first message, then what is after `oldest`.
fn thread(root: &Value, replies: &[Value], oldest: &str) -> Value {
    let mut found = vec![root.clone()];
    found.extend(
        replies
            .iter()
            .filter(|reply| ts_key(reply["ts"].as_str().unwrap()) > ts_key(oldest))
            .cloned(),
    );
    json!(found)
}

#[test]
fn socket_mode_events_are_acknowledged_and_a_reconnect_catches_up_from_history() {
    let disconnect = Arc::new(AtomicBool::new(false));
    let mention = json!({ "type": "app_mention", "channel": "C1", "user": "U1", "ts": "1700000100.000100", "text": "<@UBOT> hi there" });
    let dm = json!({ "type": "message", "channel_type": "im", "channel": "D1", "user": "U1", "ts": "1700000101.000000", "text": "dm text: a &lt; b &amp;&amp; c &gt; d" });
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

    let mut cursor = None;
    assert!(
        poll(&source, &mut cursor).is_empty(),
        "a new bot starts from now"
    );
    assert_eq!(cursor_of(&cursor).since, "1700000000.000000");
    // What the engine keeps: each event id once (the live message and the first gap's history overlap).
    let mut kept_events: BTreeMap<String, Event> = BTreeMap::new();
    let mut fetch = |cursor: &mut Option<String>| {
        for event in poll(&source, cursor) {
            kept_events.entry(event.event_id.clone()).or_insert(event);
        }
        kept_events.clone()
    };
    wait_until(
        "the live mention and direct message, and the first gap read",
        || {
            fetch(&mut cursor).len() == 2
                && socket.acks.lock().unwrap().len() == 5
                && caught_up(&source)
        },
    );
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
    assert_eq!(
        direct.text, "dm text: a < b && c > d",
        "Slack's escapes undone"
    );
    assert_eq!(
        *socket.acks.lock().unwrap(),
        ["e1", "e2", "e3", "e4", "e5"],
        "every envelope is acknowledged once"
    );
    let seen = cursor_of(&cursor).seen;
    assert_eq!(
        (seen["C1"].as_str(), seen["D1"].as_str()),
        ("1700000100.000100", "1700000101.000000")
    );

    // While the socket is away, someone mentions the bot; Socket Mode drops it, the history has it.
    history.lock().unwrap().get_mut("C1").unwrap().extend([
        message("C1", "U1", "1700000200.000000", "<@UBOT> did you miss this"),
        message("C1", "U1", "1700000201.000000", "talking among ourselves"),
    ]);
    let before = api.calls("conversations.history").len();
    disconnect.store(true, Ordering::SeqCst);
    wait_until("the reconnect's catch-up", || {
        fetch(&mut cursor).contains_key("C1:1700000200.000000") && caught_up(&source)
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
        caught.contains(&("C1".into(), ts_back("1700000100.000100", LOOKBACK))),
        "from a day before the last ts seen there: {caught:?}"
    );
    assert!(
        caught.contains(&("D1".into(), ts_back("1700000101.000000", LOOKBACK))),
        "{caught:?}"
    );
    assert_eq!(
        cursor_of(&cursor).seen["C1"],
        "1700000201.000000",
        "the gap is read up to the newest message there"
    );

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
    assert_eq!(socket.closed.load(Ordering::SeqCst), 0);
    drop(source);
    wait_until("the client to close the socket it held", || {
        socket.closed.load(Ordering::SeqCst) == 1
    });
}

#[test]
fn a_message_both_held_live_and_in_the_history_is_offered_once() {
    let mention = message("C1", "U1", "1700000100.000000", "<@UBOT> once");
    let in_history = mention.clone();
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        match call.method.as_str() {
            "users.conversations" => ok(json!({ "channels": [{ "id": "C1" }] })),
            "conversations.history" => ok(json!({ "messages": [in_history.clone()] })),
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
    source.inner.hold(&envelope("e1", mention));
    source.inner.live.lock().unwrap().gaps = 1;
    let cursor = json!({ "since": "1700000000.000000" }).to_string();
    source
        .inner
        .start_threads(&serde_json::from_str(&cursor).unwrap());
    wait_until("the catch-up", || caught_up(&source));
    assert_eq!(
        source.inner.live.lock().unwrap().queue.len(),
        2,
        "held live and caught up alike"
    );
    let fetched = source.fetch(Some(&cursor)).unwrap();
    assert_eq!(ids(&fetched.events), ["C1:1700000100.000000"]);
}

#[test]
fn a_fetch_whose_commit_failed_is_offered_again_with_what_came_after() {
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        match call.method.as_str() {
            "users.conversations" => ok(json!({ "channels": [{ "id": "C1" }] })),
            "conversations.history" => ok(json!({ "messages": after(
                &[message("C1", "U1", "1700000100.000000", "<@UBOT> missed while away")],
                &call.form["oldest"],
            ) })),
            _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
        }
    });
    let stored = json!({ "since": "1700000000.000000" }).to_string();
    let source = catching_up(&api, &stored);
    wait_until("the catch-up", || caught_up(&source));

    let first = source.fetch(Some(&stored)).unwrap();
    assert_eq!(ids(&first.events), ["C1:1700000100.000000"]);
    // The engine's commit fails: nothing is kept, the stored cursor stays. A newer message arrives.
    source.inner.hold(&envelope(
        "e2",
        message("C1", "U1", "1700000200.000000", "<@UBOT> and now"),
    ));
    let second = source.fetch(Some(&stored)).unwrap();
    assert_eq!(
        ids(&second.events),
        ["C1:1700000100.000000", "C1:1700000200.000000"],
        "the uncommitted one again, before the newer"
    );
    source.kept(first.cursor.as_deref());
    assert_eq!(
        source.inner.live.lock().unwrap().queue.len(),
        2,
        "keeping a fetch that was not the last lets nothing go"
    );
    source.kept(second.cursor.as_deref());
    let third = source.fetch(second.cursor.as_deref()).unwrap();
    assert!(third.events.is_empty(), "{:?}", third.events);
    assert_eq!(cursor_of(&third.cursor).seen["C1"], "1700000200.000000");
    assert_eq!(
        api.calls("conversations.history").len(),
        1,
        "the gap was read once; what it found waited for the commit"
    );
}

#[test]
fn a_reconnect_reads_new_replies_in_threads_older_than_the_cursor() {
    let floor = "1699990000.000000";
    let old_root = json!({ "type": "message", "user": "U1", "ts": "1699500000.000000", "thread_ts": "1699500000.000000", "text": "<@UBOT> look into this", "reply_count": 3, "latest_reply": "1699995000.000000" });
    let old_reply = json!({ "type": "message", "user": "U1", "ts": "1699995000.000000", "thread_ts": "1699500000.000000", "text": "<@UBOT> are you there" });
    let recent_root = json!({ "type": "message", "user": "U2", "ts": "1699950000.000000", "thread_ts": "1699950000.000000", "text": "a thread the bot is not in", "reply_count": 1, "latest_reply": "1699996000.000000" });
    let recent_reply = json!({ "type": "message", "user": "U1", "ts": "1699996000.000000", "thread_ts": "1699950000.000000", "text": "<@UBOT> and here" });
    let (histories, replies) = (
        HashMap::from([
            ("C1", vec![old_root.clone()]),
            ("C2", vec![recent_root.clone()]),
        ]),
        HashMap::from([
            ("1699500000.000000", (old_root, old_reply)),
            ("1699950000.000000", (recent_root, recent_reply)),
        ]),
    );
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        match call.method.as_str() {
            "users.conversations" => ok(json!({ "channels": [{ "id": "C1" }, { "id": "C2" }] })),
            "conversations.history" => ok(json!({ "messages": after(
                &histories[call.form["channel"].as_str()],
                &call.form["oldest"],
            ) })),
            "conversations.replies" => match replies.get(call.form["ts"].as_str()) {
                Some((root, reply)) => ok(
                    json!({ "messages": thread(root, std::slice::from_ref(reply), &call.form["oldest"]) }),
                ),
                None => Reply::Json(json!({ "ok": false, "error": "thread_not_found" })),
            },
            _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
        }
    });
    // The bot answered in the old thread before the outage, and in one older than its horizon.
    let stored = json!({
        "since": "1699000000.000000",
        "seen": { "C1": floor, "C2": floor },
        "threads": { "C1/1699500000.000000": floor, "C1/1699000100.000000": "1699300000.000000" },
    })
    .to_string();
    let source = catching_up(&api, &stored);
    wait_until("the catch-up", || caught_up(&source));
    let fetched = source.fetch(Some(&stored)).unwrap();
    let got: Vec<(&str, &str, &str)> = fetched
        .events
        .iter()
        .map(|e| (e.event_id.as_str(), e.thread_id.as_str(), e.text.as_str()))
        .collect();
    assert_eq!(
        got,
        [
            (
                "C1:1699995000.000000",
                "C1/1699500000.000000",
                "are you there"
            ),
            ("C2:1699996000.000000", "C2/1699950000.000000", "and here"),
        ],
        "a thread the bot took part in, and one started the day before its last seen message"
    );
    let read: Vec<(String, String)> = api
        .calls("conversations.replies")
        .iter()
        .map(|call| (call.form["ts"].clone(), call.form["oldest"].clone()))
        .collect();
    assert_eq!(
        read.len(),
        2,
        "the thread past the horizon is not read: {read:?}"
    );
    assert!(read.iter().all(|(_, oldest)| oldest == floor), "{read:?}");
    let next = cursor_of(&fetched.cursor);
    assert_eq!(
        next.threads.keys().collect::<Vec<_>>(),
        ["C1/1699500000.000000", "C2/1699950000.000000"],
        "the thread past the horizon is forgotten"
    );
    assert_eq!(next.seen["C2"], "1699996000.000000");
}

#[test]
fn one_failing_conversation_and_a_rate_limit_leave_live_delivery_and_the_rest_going() {
    let socket = MockSocket::start(vec![vec![
        Step::Send(json!({ "type": "hello", "num_connections": 1 })),
        Step::Send(envelope(
            "e1",
            message("C1", "U1", "1700000100.000000", "<@UBOT> live here"),
        )),
        Step::Send(envelope(
            "e2",
            message("C2", "U1", "1700000101.000000", "<@UBOT> live there"),
        )),
        Step::Hold,
    ]]);
    let throttled = Arc::new(AtomicBool::new(false));
    let (url, once) = (socket.url.clone(), throttled.clone());
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        let page = call.form.get("cursor").map(String::as_str);
        match (
            call.method.as_str(),
            call.form.get("channel").map(String::as_str),
        ) {
            ("apps.connections.open", _) => ok(json!({ "url": url })),
            ("users.conversations", _) => {
                ok(json!({ "channels": [{ "id": "C1" }, { "id": "C2" }, { "id": "C3" }] }))
            }
            // The history has the live message too, as Slack's does.
            ("conversations.history", Some("C1")) => ok(json!({
                "messages": [message("C1", "U1", "1700000100.000000", "<@UBOT> live here")],
            })),
            ("conversations.history", Some("C2")) => {
                Reply::Json(json!({ "ok": false, "error": "channel_not_found" }))
            }
            ("conversations.history", Some("C3")) if page.is_none() => ok(json!({
                "messages": [message("C3", "U1", "1700000050.000000", "<@UBOT> newer, first page")],
                "response_metadata": { "next_cursor": "p2" },
            })),
            ("conversations.history", Some("C3")) if !once.swap(true, Ordering::SeqCst) => {
                Reply::Throttled(1)
            }
            ("conversations.history", Some("C3")) => ok(json!({
                "messages": [message("C3", "U1", "1700000040.000000", "<@UBOT> older, second page")],
            })),
            ("conversations.history", _) => ok(json!({ "messages": [] })),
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
    let mut cursor = Some(json!({ "since": "1700000000.000000" }).to_string());
    // (fetch number, event id), as the engine would keep them.
    let mut got: Vec<(usize, String)> = Vec::new();
    let mut fetches = 0;
    wait_until("every message", || {
        let started = Instant::now();
        let events = poll(&source, &mut cursor);
        assert!(
            started.elapsed() < Duration::from_millis(500),
            "a fetch never waits on the catch-up"
        );
        fetches += 1;
        for event in events {
            // The engine keeps each event id once.
            if !got.iter().any(|(_, id)| *id == event.event_id) {
                got.push((fetches, event.event_id));
            }
        }
        got.len() == 4
    });
    let at = |id: &str| {
        got.iter()
            .find(|(_, got)| got == id)
            .map(|(n, _)| *n)
            .unwrap()
    };
    assert!(
        at("C1:1700000100.000000") < at("C3:1700000040.000000")
            && at("C2:1700000101.000000") < at("C3:1700000040.000000"),
        "live messages go while the catch-up waits out Slack: {got:?}"
    );
    let c3: Vec<Call> = api
        .calls("conversations.history")
        .into_iter()
        .filter(|call| call.form["channel"] == "C3")
        .collect();
    let pages: Vec<Option<&str>> = c3
        .iter()
        .map(|call| call.form.get("cursor").map(String::as_str))
        .collect();
    assert_eq!(
        pages,
        [None, Some("p2"), Some("p2")],
        "resumed at the page Slack throttled, not from the first"
    );
    assert!(
        c3[2].at.duration_since(c3[1].at) >= Duration::from_millis(900),
        "Retry-After is honoured"
    );
    wait_until("C2 to fail again or stay failed", || {
        source.problem().is_some()
    });
    assert_eq!(
        source.problem().as_deref(),
        Some("Perch could not yet read what Slack sent while it was away: Slack refused conversations.history: channel_not_found")
    );
    poll(&source, &mut cursor);
    let seen = cursor_of(&cursor).seen;
    assert_eq!(seen["C1"], "1700000100.000000");
    assert_eq!(seen["C3"], "1700000050.000000");
    assert_eq!(
        seen.get("C2"),
        None,
        "a live message does not carry the cursor past a gap not yet read"
    );
    assert!(!caught_up(&source));
}

#[test]
fn a_full_queue_drops_a_live_message_and_opens_a_gap() {
    let mut live = Live::default();
    let raw = Raw {
        channel: "C1".into(),
        dm: false,
        message: json!({}),
    };
    for _ in 0..MAX_QUEUE {
        assert!(live.hold(raw.clone()));
    }
    assert!(!live.hold(raw));
    assert_eq!((live.queue.len(), live.gaps), (MAX_QUEUE, 1));
}

#[test]
fn a_catch_up_reads_every_conversation_and_new_thread_replies_and_keeps_only_whats_for_the_bot() {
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
    let cursor =
        json!({ "since": "1700000000.000000", "seen": { "C1": "1700000090.000000" } }).to_string();
    let source = catching_up(&api, &cursor);
    wait_until("the catch-up", || caught_up(&source));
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
    assert_eq!(oldest["C1"], ts_back("1700000090.000000", LOOKBACK));
    assert_eq!(
        oldest["G1"],
        ts_back("1700000000.000000", LOOKBACK),
        "a conversation not seen yet starts from since"
    );
    assert_eq!(oldest["C2"], ts_back("1700000000.000000", LOOKBACK));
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
    source.kept(fetched.cursor.as_deref());

    let histories = api.calls("conversations.history").len();
    let again = source.fetch(fetched.cursor.as_deref()).unwrap();
    assert!(again.events.is_empty());
    std::thread::sleep(TICK * 2);
    assert_eq!(
        api.calls("conversations.history").len(),
        histories,
        "one catch-up per gap"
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
            "throttled" => Reply::Throttled(30),
            "internal" => Reply::Json(json!({ "ok": false, "error": "internal_error" })),
            "fatal" => Reply::Json(json!({ "ok": false, "error": "fatal_error" })),
            "no ok" => Reply::Json(json!({ "channel": "C1" })),
            "ok as text" => Reply::Json(json!({ "ok": "true" })),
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

    let outcomes = [
        "refused",
        "odd",
        "server",
        "dropped",
        "hang",
        "internal",
        "fatal",
        "no ok",
        "ok as text",
        "throttled",
    ]
    .map(|text| source.post("C1", text, None));
    assert_eq!(
        outcomes[0],
        Posted::Failed("Slack refused chat.postMessage: channel_not_found".into())
    );
    assert_eq!(
        outcomes[1],
        Posted::Failed("Slack refused chat.postMessage: an error Perch does not know".into()),
        "only codes Perch knows are passed on"
    );
    for (outcome, what) in outcomes[2..9].iter().zip([
        "a 5xx",
        "a dropped answer",
        "a timeout",
        "internal_error",
        "fatal_error",
        "an answer without ok",
        "an ok that is not a boolean",
    ]) {
        assert!(
            matches!(outcome, Posted::Unknown(_)),
            "{what} may have posted: {outcome:?}"
        );
    }
    assert_eq!(
        outcomes[5],
        Posted::Unknown(
            "Slack answered chat.postMessage with internal_error, so it may have been done".into()
        )
    );
    assert_eq!(
        outcomes[9],
        Posted::Failed("Slack asked Perch to slow down on chat.postMessage".into())
    );
    assert_eq!(
        source.post("C1", "hello", None),
        Posted::Failed("Slack asked Perch to wait before calling chat.postMessage again".into()),
        "a method Slack throttled waits its Retry-After, sending nothing"
    );
    assert_eq!(
        api.calls("chat.postMessage")
            .iter()
            .filter(|call| call.form["text"] == "hello")
            .count(),
        2
    );
    for text in ["server", "dropped", "hang", "internal", "fatal", "no ok"] {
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
        "files.completeUploadExternal"
            if call.form.get("initial_comment").map(String::as_str) == Some("internal") =>
        {
            Reply::Json(json!({ "ok": false, "error": "internal_error" }))
        }
        "files.completeUploadExternal"
            if call.form.get("initial_comment").map(String::as_str) == Some("no ok") =>
        {
            Reply::Json(json!({ "files": [] }))
        }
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

    for text in ["internal", "no ok"] {
        assert!(
            matches!(source.post("C1", text, Some(&path)), Posted::Unknown(_)),
            "a completion answered with {text} may have shared the file"
        );
    }

    upload_fails.store(true, Ordering::SeqCst);
    assert_eq!(
        source.post("C1", "again", Some(&path)),
        Posted::Failed("Perch could not upload the file to Slack".into())
    );
    assert_eq!(
        api.calls("files.completeUploadExternal").len(),
        3,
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
    assert_eq!(
        ts_back("1700000100.000100", Duration::from_secs(100)),
        "1700000000.000100"
    );
}

#[test]
fn a_long_reply_goes_as_several_messages_and_a_truncation_is_not_called_posted() {
    let api = MockApi::start(|call| match call.form.get("text").map(String::as_str) {
        Some("cut") => ok(json!({ "warning": "superfluous_charset,message_truncated" })),
        Some("cut too") => {
            ok(json!({ "response_metadata": { "warnings": ["message_truncated"] } }))
        }
        Some("FAIL") => Reply::Json(json!({ "ok": false, "error": "channel_not_found" })),
        _ => ok(json!({ "ts": "1700000300.000000" })),
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    let posts = || api.calls("chat.postMessage");
    let at_limit = "é".repeat(MAX_TEXT);
    assert_eq!(source.post("C1/1.2", &at_limit, None), Posted::Posted);
    assert_eq!(posts().len(), 1, "a reply at the limit is one message");
    assert_eq!(posts()[0].form["text"], at_limit);

    let over = format!("{at_limit}é");
    assert_eq!(source.post("C1/1.2", &over, None), Posted::Posted);
    let sent: Vec<Call> = posts()[1..].to_vec();
    assert_eq!(sent.len(), 2, "one character over is two messages");
    assert!(sent.iter().all(
        |call| call.form["text"].chars().count() <= MAX_TEXT && call.form["thread_ts"] == "1.2"
    ));
    assert_eq!(
        sent.iter()
            .map(|call| call.form["text"].as_str())
            .collect::<String>(),
        over
    );
    let lines = format!("{}\n{}", "x".repeat(MAX_TEXT - 10), "y".repeat(20));
    assert_eq!(
        pieces(&lines, MAX_TEXT)[0],
        format!("{}\n", "x".repeat(MAX_TEXT - 10))
    );

    for text in ["cut", "cut too"] {
        assert_eq!(
            source.post("C1", text, None),
            Posted::Unknown(
                "Slack cut the text short (message_truncated), so only part of it was posted"
                    .into()
            )
        );
    }
    assert_eq!(
        source.post("C1", &format!("{}FAIL", "a".repeat(MAX_TEXT)), None),
        Posted::Unknown(
            "Slack took 1 of the 2 messages of this reply, then: Slack refused chat.postMessage: channel_not_found"
                .into()
        ),
        "a reply partly posted is not called failed"
    );
    // A Retry resumes at the first message not sent: the one that went is never posted again.
    let before = posts().len();
    let resumed = format!("{}tail", "a".repeat(MAX_TEXT));
    assert_eq!(
        source.post_from("C1", &resumed, None, 1),
        (Posted::Posted, 2)
    );
    assert_eq!(posts().len(), before + 1);
    assert_eq!(posts().last().unwrap().form["text"], "tail");
    let (refused, sent) = source.post_from("C1", &format!("{}FAIL", "a".repeat(MAX_TEXT)), None, 1);
    assert!(
        matches!(&refused, Posted::Failed(reason) if reason.contains("Retry sends only the rest")),
        "{refused:?}"
    );
    assert_eq!(sent, 1);
}

#[test]
fn the_socket_ticket_never_reaches_a_log_or_an_error() {
    let ticket = "SYNTHETIC-TICKET-7f3a";
    captured_logs();
    let socket = MockSocket::with_ticket(
        vec![vec![
            Step::Send(json!({ "type": "hello", "num_connections": 1 })),
            Step::Hold,
        ]],
        ticket,
    );
    let url = socket.url.clone();
    let api = MockApi::start(move |call| match call.method.as_str() {
        "apps.connections.open" => ok(json!({ "url": url })),
        _ => ok(json!({ "user_id": "UBOT" })),
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    source.fetch(None).unwrap();
    wait_until("the hello", || source.connected());
    assert!(
        socket.paths.lock().unwrap()[0].contains(ticket),
        "the ticket was sent to the socket"
    );
    let logs = captured_logs().lock().unwrap().clone();
    assert!(
        logs.contains("tungstenite"),
        "the capture hears the socket library: {logs}"
    );
    for secret in [ticket, APP, BOT] {
        assert!(!logs.contains(secret), "{secret} reached a log");
    }
    assert_eq!(source.problem(), None);
}

#[test]
fn a_closed_source_fetches_and_posts_nothing() {
    let api = MockApi::start(|_| ok(json!({})));
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    source.close();
    assert_eq!(source.fetch(None), Err(CLOSED.to_string()));
    assert_eq!(
        source.post("C1", "hello", None),
        Posted::Failed(CLOSED.into())
    );
    assert_eq!(
        source.refuse("C1", "U9", "no"),
        Posted::Failed(CLOSED.into())
    );
    std::thread::sleep(TICK * 2);
    assert!(
        api.calls.lock().unwrap().is_empty(),
        "nothing reached Slack"
    );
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

#[test]
fn a_thread_page_slack_refuses_is_asked_again_and_the_thread_is_caught_up_after_its_last_page() {
    let floor = "1699990000.000000";
    let root = json!({ "type": "message", "user": "U1", "ts": "1699980000.000000", "thread_ts": "1699980000.000000", "text": "<@UBOT> look", "reply_count": 2, "latest_reply": "1699995000.000000" });
    let first = json!({ "type": "message", "user": "U1", "ts": "1699994000.000000", "thread_ts": "1699980000.000000", "text": "<@UBOT> first page" });
    let second = json!({ "type": "message", "user": "U1", "ts": "1699995000.000000", "thread_ts": "1699980000.000000", "text": "<@UBOT> second page" });
    let throttled = Arc::new(AtomicBool::new(false));
    let once = throttled.clone();
    let api = MockApi::start(move |call| {
        if let Some(reply) = base_answers(call) {
            return reply;
        }
        match (
            call.method.as_str(),
            call.form.get("cursor").map(String::as_str),
        ) {
            ("users.conversations", _) => ok(json!({ "channels": [{ "id": "C1" }] })),
            ("conversations.history", _) => ok(json!({ "messages": [] })),
            ("conversations.replies", None) => ok(json!({
                "messages": [root.clone(), first.clone()],
                "has_more": true,
                "response_metadata": { "next_cursor": "r2" },
            })),
            ("conversations.replies", Some("r2")) if !once.swap(true, Ordering::SeqCst) => {
                Reply::Throttled(1)
            }
            ("conversations.replies", Some("r2")) => ok(json!({ "messages": [second.clone()] })),
            _ => Reply::Json(json!({ "ok": false, "error": "unknown_method" })),
        }
    });
    let stored = json!({
        "since": "1699000000.000000",
        "seen": { "C1": floor },
        "threads": { "C1/1699980000.000000": floor },
    })
    .to_string();
    let source = catching_up(&api, &stored);
    wait_until("page two refused", || throttled.load(Ordering::SeqCst));
    wait_until("page one held", || {
        source.inner.live.lock().unwrap().queue.len() == 1
    });
    assert!(
        !caught_up(&source),
        "the thread is not caught up while its page two waits"
    );
    let early = source.fetch(Some(&stored)).unwrap();
    assert_eq!(
        ids(&early.events),
        ["C1:1699994000.000000"],
        "page one is offered at once"
    );
    assert_eq!(
        cursor_of(&early.cursor).seen["C1"],
        floor,
        "the conversation's seen stays until its thread is read"
    );
    wait_until("the catch-up", || caught_up(&source));
    let fetched = source.fetch(Some(&stored)).unwrap();
    assert_eq!(
        ids(&fetched.events),
        ["C1:1699994000.000000", "C1:1699995000.000000"]
    );
    let pages: Vec<Option<String>> = api
        .calls("conversations.replies")
        .iter()
        .map(|call| call.form.get("cursor").cloned())
        .collect();
    assert_eq!(
        pages,
        [None, Some("r2".to_string()), Some("r2".to_string())],
        "the refused page is asked again, not the thread from its start"
    );
    assert_eq!(cursor_of(&fetched.cursor).seen["C1"], "1699995000.000000");
}

#[test]
fn a_close_mid_reply_lets_the_message_in_flight_stand_and_sends_no_more() {
    let (entered, release) = (
        Arc::new(AtomicBool::new(false)),
        Arc::new(AtomicBool::new(false)),
    );
    let (inside, go) = (entered.clone(), release.clone());
    let api = MockApi::start(move |call| {
        if call.method == "chat.postMessage" && !inside.swap(true, Ordering::SeqCst) {
            while !go.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(10));
            }
        }
        ok(json!({ "ts": "1700000300.000000" }))
    });
    let source = Arc::new(SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    ));
    let long = format!("{}tail", "a".repeat(MAX_TEXT));
    let posting = {
        let source = source.clone();
        std::thread::spawn(move || {
            let confirmed = Mutex::new(Vec::new());
            let ended = source.post_reporting("C1/1.2", &long, None, 0, &|parts| {
                confirmed.lock().unwrap().push(parts);
                true
            });
            (ended, confirmed.into_inner().unwrap())
        })
    };
    wait_until("the first message in flight", || {
        entered.load(Ordering::SeqCst)
    });
    source.close();
    assert!(
        source.inner.tokens.lock().unwrap().is_none(),
        "the tokens are let go at the close"
    );
    release.store(true, Ordering::SeqCst);
    let ((ended, sent), confirmed) = posting.join().unwrap();
    assert!(
        matches!(&ended, Posted::Unknown(reason) if reason.contains("1 of the 2") && reason.contains(CLOSED)),
        "{ended:?}"
    );
    assert_eq!(
        (sent, confirmed),
        (1, vec![1]),
        "the message in flight stands"
    );
    std::thread::sleep(TICK);
    assert_eq!(
        api.calls("chat.postMessage").len(),
        1,
        "nothing after the close"
    );
}

#[test]
fn each_message_slack_confirms_is_reported_before_the_next_is_sent() {
    let api = MockApi::start(|call| match call.form.get("text").map(String::as_str) {
        Some("FAIL") => Reply::Status(500),
        _ => ok(json!({ "ts": "1700000300.000000" })),
    });
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    let reported = Mutex::new(Vec::new());
    let text = format!("{}{}FAIL", "a".repeat(MAX_TEXT), "b".repeat(MAX_TEXT));
    let (ended, sent) = source.post_reporting("C1", &text, None, 0, &|parts| {
        reported
            .lock()
            .unwrap()
            .push((parts, api.calls("chat.postMessage").len()));
        true
    });
    assert!(matches!(ended, Posted::Unknown(_)), "{ended:?}");
    assert_eq!(sent, 2);
    assert_eq!(reported.into_inner().unwrap(), [(1, 1), (2, 2)]);
}

#[test]
fn a_message_whose_count_is_not_kept_stops_the_reply_before_the_next() {
    let api = MockApi::start(|_| ok(json!({ "ts": "1700000300.000000" })));
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(5),
    );
    let text = format!("{}{}c", "a".repeat(MAX_TEXT), "b".repeat(MAX_TEXT));
    let (ended, sent) = source.post_reporting("C1", &text, None, 0, &|_| false);
    assert!(
        matches!(&ended, Posted::Unknown(reason) if reason.contains("could not keep how much")),
        "{ended:?}"
    );
    assert_eq!(sent, 1);
    assert_eq!(api.calls("chat.postMessage").len(), 1, "no second message");
}

#[test]
fn a_reply_goes_to_slack_with_its_markup_characters_escaped() {
    let api = MockApi::start(|_| ok(json!({ "channel": "C1", "ts": "1700000300.000000" })));
    let source = SlackSource::new(
        &api.base,
        APP.into(),
        BOT.into(),
        clock(),
        Duration::from_secs(1),
    );
    let reply = "<!channel> the build is done & a < b";
    assert_eq!(
        source.post("C1/1700000100.000100", reply, None),
        Posted::Posted
    );
    let posts = api.calls("chat.postMessage");
    assert_eq!(
        posts[0].form["text"], "&lt;!channel&gt; the build is done &amp; a &lt; b",
        "sent as written, Slack would read <!channel> as a mention of everyone"
    );
}

#[test]
fn a_long_reply_is_never_cut_inside_an_escape() {
    let escaped = escape(&format!("{}<b", "x".repeat(MAX_TEXT - 2)));
    let parts = pieces(&escaped, MAX_TEXT);
    assert_eq!(parts.len(), 2);
    assert!(
        parts[1].starts_with("&lt;"),
        "cut inside the escape: {:?}",
        &parts[1][..4.min(parts[1].len())]
    );
    assert_eq!(parts.concat(), escaped);
}
