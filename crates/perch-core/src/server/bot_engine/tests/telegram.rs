//! Telegram through the engine: the real connector against the Telegram mock (`bots/sources/telegram/tests.rs`),
//! a schedule's reply through the real schedule adapter, and what a refused token leaves behind.
use super::*;
use crate::bots::sources::schedules::{Host, Schedule, ScheduleSource};
use crate::bots::sources::telegram::tests::{ok, status, Mock};
use crate::bots::sources::telegram::TelegramSource;

/// Save the bot with these sources and no allowlist, its Telegram token marked set.
fn with_telegram(bot: &Bot, sources: &[&str]) {
    let mut draft = bot.bot.bot.clone();
    draft.id = Some(bot.bot.id.clone());
    draft.allowlist.clear();
    draft.sources = sources
        .iter()
        .map(|kind| BotSource {
            kind: kind.to_string(),
            config: None,
        })
        .collect();
    bot.db
        .save_bot(&crate::bots::validate(draft).unwrap())
        .unwrap();
    bot.db
        .set_bot_secret_flag(&bot.bot.id, "telegram", "botToken", true)
        .unwrap();
}

/// A queued post answering the one event `source` recorded on `thread`.
fn queued(bot: &Bot, source: &str, thread: &str, state: &str, text: &str) -> BotPostRow {
    bot.db
        .record_bot_events(
            &bot.bot.id,
            source,
            &[event("e1", thread, "4242", "hi")],
            None,
        )
        .unwrap();
    let event = bot
        .db
        .bot_events_in_state(&bot.bot.id, "new")
        .unwrap()
        .remove(0);
    bot.db
        .add_bot_post(&NewBotPost {
            bot_id: &bot.bot.id,
            event: &event,
            kind: "reply",
            text,
            file: None,
            state,
            reason: "",
        })
        .unwrap()
}

/// The schedule host of a bot whose only other source is this Telegram connector.
struct Chats(Arc<TelegramSource>);

impl Host for Chats {
    fn schedules(&self) -> Result<Vec<Schedule>, String> {
        Ok(Vec::new())
    }
    fn running(&self) -> bool {
        true
    }
    fn target(&self, kind: &str) -> Option<Arc<dyn Source>> {
        (kind == "telegram").then(|| self.0.clone() as Arc<dyn Source>)
    }
}

/// A schedule's reply binds its Telegram chat to the Telegram bot of its first attempt: a Retry once the token is
/// another bot's sends nothing (the same person's chat with that bot has the same id), and one after the same
/// bot's token was rotated sends only what is left.
#[test]
fn a_schedules_telegram_reply_retries_only_through_the_bot_of_its_first_attempt() {
    let bot = bot("now");
    with_telegram(&bot, &["schedule", "telegram"]);
    let token = Arc::new(Mutex::new("123456:first-fake-token".to_string()));
    let mock = Mock::start(vec![
        ok("send_message.json"),
        status(400, "bad_request.json"),
        ok("send_message.json"),
    ]);
    let current = token.clone();
    let telegram =
        Arc::new(mock.source_with(Box::new(move || Ok(Some(current.lock().unwrap().clone())))));
    let source = ScheduleSource::new(Chats(telegram));
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    let post = queued(&bot, "schedule", "telegram:42", "queued", &long);

    assert_eq!(
        send(&bot.db, &source, &post.id).as_deref(),
        Some("unconfirmed")
    );
    let first = bot.db.bot_post(&post.id).unwrap().unwrap();
    assert_eq!(
        (first.thread_id.as_str(), first.parts_sent),
        ("telegram:123456/chat:42", 1),
        "the route keeps the bot its first attempt went through"
    );

    *token.lock().unwrap() = "654321:other-fake-token".into();
    let retry = act(&bot.db, &bot.bot.id, &post.id, "retry_post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &source, &retry).as_deref(), Some("failed"));
    let refused = bot.db.bot_post(&post.id).unwrap().unwrap();
    assert!(
        refused.reason.contains("123456") && refused.reason.contains("654321"),
        "{}",
        refused.reason
    );
    assert_eq!(refused.parts_sent, 1);
    assert_eq!(mock.seen().len(), 2, "nothing went to the other bot");

    *token.lock().unwrap() = "123456:rotated-fake-token".into();
    let retry = act(&bot.db, &bot.bot.id, &post.id, "retry_post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &source, &retry).as_deref(), Some("posted"));
    let seen = mock.seen();
    assert_eq!(seen.len(), 3);
    assert_eq!(seen[2].path, "/bot123456:rotated-fake-token/sendMessage");
    assert_eq!(
        (
            seen[2].json()["chat_id"].clone(),
            seen[2].json()["text"].clone()
        ),
        (serde_json::json!(42), serde_json::json!("b".repeat(3000))),
        "only the part not sent, to the same chat"
    );
    assert!(seen.iter().all(|seen| seen.method() == "sendMessage"));
}

/// Everything `run` logs, at every level.
fn logged(run: impl FnOnce()) -> String {
    #[derive(Clone, Default)]
    struct Logs(Arc<Mutex<Vec<u8>>>);
    impl std::io::Write for Logs {
        fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(bytes);
            Ok(bytes.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    let logs = Logs::default();
    let writer = logs.clone();
    let subscriber = tracing_subscriber::fmt()
        .with_max_level(tracing::Level::TRACE)
        .with_ansi(false)
        .with_writer(move || writer.clone())
        .finish();
    tracing::subscriber::with_default(subscriber, || {
        tracing::trace!("capture on");
        run();
    });
    let text = String::from_utf8_lossy(&logs.0.lock().unwrap()).into_owned();
    assert!(text.contains("capture on"), "the capture hears the engine");
    text
}

fn has(bytes: &[u8], needle: &str) -> bool {
    bytes
        .windows(needle.len())
        .any(|window| window == needle.as_bytes())
}

/// A value pasted over a working Telegram token that is not one (another service's credential) fails a pending
/// reply with a fixed message: the value is in no receipt, no log and nothing a client is sent.
#[test]
fn a_pending_reply_after_a_malformed_token_never_carries_the_value() {
    let bot = bot("outbox");
    with_telegram(&bot, &["telegram"]);
    let dir = std::env::temp_dir().join(format!("perch-bot-secrets-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let secrets = Arc::new(crate::secrets::SecretStore::file(
        dir.join("bot-secrets.json"),
    ));
    let account = crate::secrets::account(&bot.bot.id, "telegram", "botToken");
    secrets.set(&account, "123456:first-fake-token").unwrap();
    let held = queued(&bot, "telegram", "123456/4242:11", "held", "the answer");

    for (n, synthetic) in [
        "SYNTHETIC-pasted-github-token",
        "SYNTHETIC-other:service-token",
    ]
    .into_iter()
    .enumerate()
    {
        secrets.set(&account, synthetic).unwrap();
        let telegram = TelegramSource::for_bot(secrets.clone(), &bot.bot.id);
        let action = if n == 0 { "post" } else { "retry_post" };
        let go = act(&bot.db, &bot.bot.id, &held.id, action, None)
            .unwrap()
            .unwrap();
        let mut state = None;
        let logs = logged(|| state = send(&bot.db, &telegram, &go));
        assert_eq!(state.as_deref(), Some("failed"));
        let row = bot.db.bot_post(&held.id).unwrap().unwrap();
        assert!(
            row.reason.contains("not one Telegram gives"),
            "{}",
            row.reason
        );
        let client = serde_json::to_string(&post_info(&row)).unwrap();
        let shown = bot
            .db
            .bot_posts_shown(&bot.bot.id, 50)
            .unwrap()
            .iter()
            .map(|row| serde_json::to_string(&post_info(row)).unwrap())
            .collect::<String>();
        for (what, text) in [
            ("the receipt", format!("{row:?}")),
            ("a client", client),
            ("the chat's list", shown),
            ("a log", logs),
        ] {
            assert!(
                !text.contains(synthetic),
                "{what} carried the value: {text}"
            );
        }
        for file in [bot.path.clone(), bot.path.with_extension("sqlite-wal")] {
            let bytes = std::fs::read(&file).unwrap_or_default();
            assert!(!has(&bytes, synthetic), "{} kept the value", file.display());
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
}

/// The schedule host of a bot whose Telegram source is gone when a reply is bound and back when it is sent: the
/// interleaving of a Telegram source removed and restored around a claim.
struct Back(Mutex<usize>, Arc<TelegramSource>);

impl Host for Back {
    fn schedules(&self) -> Result<Vec<Schedule>, String> {
        Ok(Vec::new())
    }
    fn running(&self) -> bool {
        true
    }
    fn target(&self, kind: &str) -> Option<Arc<dyn Source>> {
        let mut asked = self.0.lock().unwrap();
        *asked += 1;
        (kind == "telegram" && *asked > 1).then(|| self.1.clone() as Arc<dyn Source>)
    }
}

/// A schedule's Telegram target with no connector when the reply's first attempt binds it sends nothing, even with
/// one back before the send: a reply never goes through a bot its route did not keep.
#[test]
fn a_schedules_reply_whose_telegram_target_is_gone_at_its_bind_sends_nothing() {
    let bot = bot("now");
    with_telegram(&bot, &["schedule", "telegram"]);
    let mock = Mock::start(vec![ok("send_message.json")]);
    let telegram = Arc::new(mock.source());
    let source = ScheduleSource::new(Back(Mutex::new(0), telegram.clone()));
    let post = queued(&bot, "schedule", "telegram:42", "queued", "Digest");

    assert_eq!(send(&bot.db, &source, &post.id).as_deref(), Some("failed"));
    let row = bot.db.bot_post(&post.id).unwrap().unwrap();
    assert_eq!((row.thread_id.as_str(), row.parts_sent), ("telegram:42", 0));
    assert!(row.reason.contains("no telegram source"), "{}", row.reason);
    assert!(
        mock.seen().is_empty(),
        "nothing went through the bot set later"
    );
    // The one request scripted is for the check that a bound chat still goes.
    assert_eq!(
        telegram.post("123456/chat:42", "Digest", None),
        Posted::Posted
    );
}

/// A schedule's reply that sent part of itself before Perch kept its route (a core from before routes were) is
/// refused in plain words, at every Retry: the rest is never guessed onto the bot whose token is set now.
#[test]
fn a_partial_schedule_reply_with_no_route_kept_is_never_finished_through_the_bot_set_now() {
    let bot = bot("now");
    with_telegram(&bot, &["schedule", "telegram"]);
    let mock = Mock::start(vec![]);
    let source = ScheduleSource::new(Chats(Arc::new(mock.source())));
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    let post = queued(&bot, "schedule", "telegram:42", "queued", &long);
    assert!(bot
        .db
        .move_bot_post(&post.id, &["queued"], "posting", "", None)
        .unwrap());
    bot.db
        .finish_bot_post(&post.id, "unconfirmed", "the core stopped", 1)
        .unwrap();

    for _ in 0..2 {
        let retry = act(&bot.db, &bot.bot.id, &post.id, "retry_post", None)
            .unwrap()
            .unwrap();
        assert_eq!(send(&bot.db, &source, &retry).as_deref(), Some("failed"));
        let row = bot.db.bot_post(&post.id).unwrap().unwrap();
        assert_eq!((row.thread_id.as_str(), row.parts_sent), ("telegram:42", 1));
        assert!(
            row.reason
                .contains("sent part of this before it kept which bot"),
            "{}",
            row.reason
        );
    }
    assert!(
        mock.seen().is_empty(),
        "no part went through the bot set now"
    );
}

/// A part's count Perch could not keep (the write fails) stops the reply before its next part: Telegram is asked
/// for nothing more, the post is unconfirmed with the part it took counted, and no Retry happens by itself.
#[test]
fn a_part_whose_count_is_not_kept_stops_the_reply_before_the_next_part() {
    let bot = bot("now");
    with_telegram(&bot, &["telegram"]);
    let mock = Mock::start(vec![ok("send_message.json")]);
    let telegram = mock.source();
    let long = format!("{}\n{}", "a".repeat(3000), "b".repeat(3000));
    let post = queued(&bot, "telegram", "123456/4242:11", "queued", &long);
    bot.db.execute_batch_for_test(
        "CREATE TRIGGER fail_checkpoint BEFORE UPDATE OF parts_sent ON bot_posts
         WHEN NEW.state = 'posting' BEGIN SELECT RAISE(ABORT, 'injected'); END;",
    );

    assert_eq!(
        send(&bot.db, &telegram, &post.id).as_deref(),
        Some("unconfirmed")
    );
    assert_eq!(
        mock.seen().len(),
        1,
        "no second part after a count not kept"
    );
    let row = bot.db.bot_post(&post.id).unwrap().unwrap();
    assert_eq!((row.state.as_str(), row.parts_sent), ("unconfirmed", 1));
    assert!(
        row.reason.contains("could not keep how much"),
        "{}",
        row.reason
    );
}
