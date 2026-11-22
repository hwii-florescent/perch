//! A schedule through the engine: its run is an ordinary message under the bot's posting setting, its
//! reply reaches the chat it names, and a time offered again (a clock set back) is not run twice.
use super::*;
use crate::bots::sources::schedules::tests::{schedule, utc, Fake, EVERY_DAY};
use crate::bots::sources::schedules::{ScheduleSource, KIND};

#[test]
fn a_schedule_runs_as_a_message_once_and_its_held_reply_posts_to_its_chat() {
    let mut bot = bot("outbox");
    let mut draft = bot.bot.bot.clone();
    draft.id = Some(bot.bot.id.clone());
    draft.sources.push(BotSource {
        kind: KIND.into(),
        config: Some(serde_json::json!({ "schedules": [schedule("s1", &EVERY_DAY, "09:00")] })),
    });
    bot.db
        .save_bot(&crate::bots::validate(draft).unwrap())
        .unwrap();
    bot.bot = bot.db.bot(&bot.bot.id).unwrap().unwrap();
    let host = Fake::new(
        utc(2026, 11, 23, 12, 0),
        vec![schedule("s1", &EVERY_DAY, "09:00")],
    );
    let source = ScheduleSource::new(&host);
    let poll = || poll(&bot.db, &bot.bot, KIND, &source).unwrap();
    assert_eq!(poll(), Polled::default(), "a new cursor starts now");

    // Asleep for three days: one run on wake, then nothing more.
    *host.now.lock().unwrap() = utc(2026, 11, 26, 15, 0);
    let woke = poll();
    assert_eq!((woke.fresh, woke.queued), (1, 1), "{woke:?}");
    assert_eq!(poll(), Polled::default());
    assert!(bot
        .db
        .bot_event_times(&bot.bot.id, KIND)
        .unwrap()
        .contains_key("s1"));

    assert_eq!(bot.deliver(), 1);
    let prompt = bot.lead.written.borrow()[0].clone();
    assert!(
        prompt.contains("external from schedule \"Digest s1\""),
        "{prompt}"
    );
    assert!(prompt.contains("> Summarise yesterday's merged PRs."));
    let held = answered_post(
        turn_ended(
            &bot.db,
            &bot.bot,
            Some(&bot.answered("Three PRs merged.")),
            false,
        )
        .unwrap(),
    );
    assert_eq!(
        (
            held.state.as_str(),
            held.source.as_str(),
            held.thread_id.as_str()
        ),
        ("held", KIND, "fake:chat-1"),
        "the bot's outbox holds a schedule's reply too"
    );
    let go = act(&bot.db, &bot.bot.id, &held.id, "post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &source, &go).as_deref(), Some("posted"));
    let posts = host.chat.posts();
    assert_eq!(posts.len(), 1);
    assert_eq!(
        (posts[0].thread_id.as_str(), posts[0].text.as_str()),
        ("chat-1", "Three PRs merged.")
    );

    // The clock set back over 09:00 offers the same run again: it is kept once and not delivered.
    *host.now.lock().unwrap() = utc(2026, 11, 26, 13, 0);
    poll();
    *host.now.lock().unwrap() = utc(2026, 11, 26, 15, 0);
    assert_eq!(poll(), Polled::default());
    assert_eq!(bot.deliver(), 0);
}
