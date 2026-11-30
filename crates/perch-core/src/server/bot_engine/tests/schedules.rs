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
    // Saving the schedule source started its cursor at the real now; the fake clock starts elsewhere.
    bot.db
        .record_bot_events(
            &bot.bot.id,
            KIND,
            &[],
            Some(&utc(2026, 11, 23, 12, 0).to_string()),
        )
        .unwrap();
    assert_eq!(poll(), Polled::default(), "nothing is due yet");

    // Asleep for three days: one run on wake, then nothing more.
    *host.now.lock().unwrap() = utc(2026, 11, 26, 15, 0);
    let woke = poll();
    assert_eq!((woke.fresh, woke.queued), (1, 1), "{woke:?}");
    assert_eq!(poll(), Polled::default());
    assert!(woke.shows(), "a new event is a change Settings shows");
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
        bot.settle(&bot.answered("Three PRs merged."), Some(SETTLE_MS))
            .answered
            .into_iter()
            .next(),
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

/// Save the bot again with these sources, as Settings does.
fn save_sources(bot: &Bot, sources: Vec<BotSource>) {
    let mut draft = bot.bot.bot.clone();
    draft.id = Some(bot.bot.id.clone());
    draft.sources = sources;
    bot.db
        .save_bot(&crate::bots::validate(draft).unwrap())
        .unwrap();
}

fn with_schedule(schedules: &[crate::bots::sources::schedules::Schedule]) -> Vec<BotSource> {
    vec![
        BotSource {
            kind: "fake".into(),
            config: None,
        },
        BotSource {
            kind: KIND.into(),
            config: Some(serde_json::json!({ "schedules": schedules })),
        },
    ]
}

fn without_schedule() -> Vec<BotSource> {
    with_schedule(&[]).into_iter().take(1).collect()
}

fn cursor(bot: &Bot) -> Option<i64> {
    bot.db
        .bot_cursor(&bot.bot.id, KIND)
        .unwrap()
        .map(|cursor| cursor.parse().unwrap())
}

#[test]
fn turning_schedules_on_starts_the_cursor_then_and_turning_them_on_again_forgets_the_time_off() {
    let bot = bot("outbox");
    let every_day = [schedule("s1", &EVERY_DAY, "09:00")];
    assert_eq!(cursor(&bot), None, "a bot without schedules has no cursor");

    // First on: the cursor is the save, so a time due before the first poll is not lost.
    let before = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64;
    save_sources(&bot, with_schedule(&every_day));
    let seeded = cursor(&bot).expect("saving the schedule source starts its cursor");
    assert!(
        (before..=before + 5).contains(&seeded),
        "{seeded} vs {before}"
    );
    let host = Fake::new(seeded + 3 * 86_400, every_day.to_vec());
    let source = ScheduleSource::new(&host);
    let first = poll(&bot.db, &bot.bot, KIND, &source).unwrap();
    assert_eq!(
        first.fresh, 1,
        "a run due since the save is found: {first:?}"
    );

    // An edit that leaves it on moves nothing.
    bot.db
        .record_bot_events(&bot.bot.id, KIND, &[], Some("1000"))
        .unwrap();
    save_sources(&bot, with_schedule(&every_day));
    assert_eq!(cursor(&bot), Some(1000));

    // Off, then on again: the cursor starts at that save, and the events kept stay.
    save_sources(&bot, without_schedule());
    save_sources(&bot, with_schedule(&every_day));
    let again = cursor(&bot).unwrap();
    assert!(again >= seeded, "the stale cursor was reset: {again}");
    let host = Fake::new(again, every_day.to_vec());
    let source = ScheduleSource::new(&host);
    assert_eq!(
        poll(&bot.db, &bot.bot, KIND, &source).unwrap(),
        Polled::default(),
        "no time while it was off runs"
    );
    assert!(bot
        .db
        .bot_event_times(&bot.bot.id, KIND)
        .unwrap()
        .contains_key("s1"));
}

#[test]
fn a_field_a_schedule_does_not_know_is_neither_kept_nor_listed() {
    let bot = bot("now");
    let mut one = serde_json::to_value(schedule("s1", &EVERY_DAY, "09:00")).unwrap();
    one["note"] = "SENTINEL-ONE".into();
    one["target"]["note"] = "SENTINEL-TWO".into();
    let mut sources = without_schedule();
    sources.push(BotSource {
        kind: KIND.into(),
        config: Some(serde_json::json!({ "schedules": [one] })),
    });
    save_sources(&bot, sources);
    let row = bot.db.bot(&bot.bot.id).unwrap().unwrap();
    let kept = serde_json::to_string(&row.bot.sources).unwrap();
    assert!(!kept.contains("SENTINEL"), "{kept}");
    assert!(kept.contains("\"threadId\":\"chat-1\""), "{kept}");
}

#[test]
fn a_connector_is_kept_per_bot_except_the_schedule_adapter() {
    let kept = Mutex::new(HashMap::new());
    let generations = Mutex::new(HashMap::new());
    let make = |_: &str| Some(Arc::new(FakeSource::new()) as Arc<dyn Source>);
    let (first, _) = connector(&kept, &generations, "b", "fake", make).unwrap();
    let (again, _) = connector(&kept, &generations, "b", "fake", |_| {
        panic!("kept, not made again")
    })
    .unwrap();
    assert!(Arc::ptr_eq(&first, &again));
    assert!(connector(&kept, &generations, "b", KIND, make).is_some());
    assert_eq!(
        kept.lock().unwrap().len(),
        1,
        "the schedule adapter is not kept"
    );
}
