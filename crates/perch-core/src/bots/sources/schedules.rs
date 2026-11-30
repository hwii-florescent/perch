//! A bot's schedules: saved prompts it runs at set times (docs/DECISIONS.md "2026-11-22 — Perch bots",
//! plans/261122-1731-perch-bots/phase-05-schedules.md). Not an outside API: this source's fetch reads the
//! clock against its cursor (the UTC second it was last read to), so a schedule is one more [`Source`]
//! and its run is an ordinary message to the bot ("Schedule · <name>") under the bot's approval and
//! posting settings, delivered by the same engine (`server/bot_engine.rs`).
//!
//! A time is days of the week and a wall-clock time in this computer's time zone (no cron syntax). A
//! fetch looks at the wall-clock span since the cursor and, for each schedule, emits only its latest
//! time in it, so a Mac that slept through several runs it once on wake. The event id is the schedule's
//! id and the local date and time it was for, so a wall-clock time that comes twice (the hour a
//! fall-back DST change repeats, a clock set back) is one event, which the engine keeps once. A time a
//! spring-forward change skips lies in the span the clock jumped over, so it runs at the jump. A clock
//! set back moves the cursor back and runs nothing until the clock passes a time again. While the bot
//! is not running (stopped, or its state unknown) its due times wait without moving the cursor, and its
//! Start runs each schedule once.
//!
//! A run's reply goes to the chat or channel the schedule names on another of the bot's sources: the
//! event's thread is `<source>:<id there>`, and this source's `post` hands it to that source's
//! connector. Who may ask does not apply: a schedule is the bot's owner's own, set in Settings.
use crate::bots::source::{Event, Fetched, Posted, Source};
use crate::protocol::BotSource;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;

pub const KIND: &str = "schedule";
/// The schedules one bot keeps.
pub const MAX_SCHEDULES: usize = 20;
/// The sources a schedule may post to.
const TARGETS: [&str; 3] = ["telegram", "slack", crate::bots::source::FAKE];
const DAY: i64 = 86_400;

/// One schedule, as the bot's `schedule` source keeps it in its settings (`{"schedules": [...]}`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    /// Stable across renames: the event ids and the last trigger are keyed by it.
    pub id: String,
    pub name: String,
    /// 0 is Sunday, 6 Saturday.
    pub days: Vec<u8>,
    /// `HH:MM`, 24-hour, in this computer's time zone.
    pub time: String,
    pub prompt: String,
    pub target: Target,
}

/// Where a run's reply is posted: a chat or channel on another of the bot's sources.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub source: String,
    pub thread_id: String,
}

#[derive(Default, Deserialize)]
struct Config {
    #[serde(default)]
    schedules: Vec<Schedule>,
}

/// The schedules in a bot's sources (none without a `schedule` source).
pub fn of_sources(sources: &[BotSource]) -> Result<Vec<Schedule>, String> {
    let Some(config) = sources
        .iter()
        .find(|source| source.kind == KIND)
        .and_then(|source| source.config.clone())
    else {
        return Ok(Vec::new());
    };
    serde_json::from_value::<Config>(config)
        .map(|config| config.schedules)
        .map_err(|_| "The schedule source's settings are not a list of schedules.".to_string())
}

/// Keep only the schedules as typed, so a field a schedule does not know (a token a client put in one, say)
/// is neither stored nor returned. Call after `check`.
pub fn normalize(sources: &mut [BotSource]) {
    if let Some(source) = sources.iter_mut().find(|source| source.kind == KIND) {
        if let Ok(schedules) = of_sources(std::slice::from_ref(source)) {
            source.config = Some(serde_json::json!({ "schedules": schedules }));
        }
    }
}

/// Minutes after midnight of `HH:MM`.
fn minutes_of(time: &str) -> Option<i64> {
    let (hours, minutes) = time.split_once(':')?;
    // Two ASCII digits each: `parse` alone would take a sign.
    if [hours, minutes]
        .iter()
        .any(|part| part.len() != 2 || !part.bytes().all(|byte| byte.is_ascii_digit()))
    {
        return None;
    }
    let (hours, minutes): (i64, i64) = (hours.parse().ok()?, minutes.parse().ok()?);
    (hours < 24 && minutes < 60).then_some(hours * 60 + minutes)
}

/// A bot's schedules as they may be kept, or why not: `bots::validate` calls it with every source.
pub fn check(sources: &[BotSource]) -> Result<(), String> {
    let schedules = of_sources(sources)?;
    if schedules.len() > MAX_SCHEDULES {
        return Err(format!("A bot keeps at most {MAX_SCHEDULES} schedules."));
    }
    for (n, schedule) in schedules.iter().enumerate() {
        let name = schedule.name.trim();
        let called = if name.is_empty() {
            format!("Schedule {}", n + 1)
        } else {
            format!("The schedule {name:?}")
        };
        if schedule.id.is_empty()
            || schedule.id.len() > 64
            || !schedule
                .id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err(format!("{called} has no usable id."));
        }
        if schedules[..n].iter().any(|kept| kept.id == schedule.id) {
            return Err(format!("{called} has the same id as another."));
        }
        if name.is_empty()
            || name.chars().count() > crate::bots::MAX_NAME_CHARS
            || name.chars().any(char::is_control)
        {
            return Err(format!(
                "{called} needs a name of one line, at most {} characters.",
                crate::bots::MAX_NAME_CHARS
            ));
        }
        if schedule.days.is_empty() || schedule.days.iter().any(|day| *day > 6) {
            return Err(format!("{called} needs at least one day of the week."));
        }
        if minutes_of(&schedule.time).is_none() {
            return Err(format!("{called} needs a time as HH:MM, such as 09:00."));
        }
        if schedule.prompt.trim().is_empty() {
            return Err(format!("{called} needs a prompt."));
        }
        let target = &schedule.target;
        if !TARGETS.contains(&target.source.as_str())
            || !sources.iter().any(|source| source.kind == target.source)
        {
            return Err(format!(
                "{called} posts to a Telegram chat or Slack channel of this bot: turn that source on first."
            ));
        }
        if target.thread_id.is_empty()
            || target.thread_id.chars().count() > 128
            || target
                .thread_id
                .chars()
                .any(|c| c.is_whitespace() || c.is_control())
        {
            return Err(format!(
                "{called} needs the id of the chat or channel it posts to."
            ));
        }
    }
    Ok(())
}

/// What a schedule reads from the running core. The core's is `server/bot_engine/schedule_host.rs`;
/// a test's has a fake clock and time zone.
pub trait Host: Send + Sync {
    /// The bot's schedules now: an edit applies at the next fetch.
    fn schedules(&self) -> Result<Vec<Schedule>, String>;
    /// Whether the bot runs: a stopped or unknown bot's due times wait for its Start.
    fn running(&self) -> bool;
    /// The connector of another of the bot's sources, for a run's reply.
    fn target(&self, kind: &str) -> Option<Arc<dyn Source>>;
    /// Seconds since the epoch, UTC.
    fn now(&self) -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |since| since.as_secs() as i64)
    }
    /// The local time zone's offset from UTC, in seconds, at `at`.
    fn offset(&self, at: i64) -> i64 {
        local_offset(at)
    }
}

/// This computer's offset from UTC at `at` (its DST rules included), from the C library.
pub fn local_offset(at: i64) -> i64 {
    let time = at as libc::time_t;
    // SAFETY: localtime_r writes only the tm it is given and reads only `time`.
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    if unsafe { libc::localtime_r(&time, &mut tm) }.is_null() {
        return 0;
    }
    tm.tm_gmtoff as i64
}

/// 0 is Sunday: 1970-01-01, day 0, was a Thursday.
fn weekday(day: i64) -> u8 {
    (day + 4).rem_euclid(7) as u8
}

/// The civil date of days since 1970-01-01 (Howard Hinnant's `civil_from_days`).
fn civil(day: i64) -> (i64, i64, i64) {
    let z = day + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// A fetch looks back no further than this: a schedule has a time in any week, so the latest one is in it.
const LOOKBACK: i64 = 9 * DAY;
/// How far apart the offset is sampled for a change: no zone changes twice within an hour.
const PROBE: i64 = 3600;

/// A stretch of the local clock a fetch covers, and when a time in it runs. Either the instants of
/// one offset (a time runs at its own instant), or the local times a forward jump skips (they run at
/// the jump).
struct Span {
    /// The local seconds it covers, both ends included.
    lo: i64,
    hi: i64,
    /// The UTC offset, for a stretch of one offset.
    offset: i64,
    /// The instant of the jump, for the skipped local times.
    jump: Option<i64>,
}

/// The instants in (`from`, `to`] as stretches of one UTC offset, with the local times a forward
/// change skips between them. A fall-back hour is two stretches, so a time in it is found in the one
/// it was in, whichever the fetch began or ended in.
// ponytail: the offset is sampled hourly and a change found by bisection; a change and its undoing
// within one hour would be missed (no zone does that).
fn spans(from: i64, to: i64, offset: &dyn Fn(i64) -> i64) -> Vec<Span> {
    let (mut start, mut at) = (from.max(to - LOOKBACK) + 1, from.max(to - LOOKBACK) + 1);
    let mut current = offset(start);
    let mut spans = Vec::new();
    while at < to {
        let probe = (at + PROBE).min(to);
        if offset(probe) == current {
            at = probe;
            continue;
        }
        // The first instant of the new offset, in (at, probe].
        let (mut before, mut after) = (at, probe);
        while after - before > 1 {
            let middle = before + (after - before) / 2;
            if offset(middle) == current {
                before = middle;
            } else {
                after = middle;
            }
        }
        let next = offset(after);
        spans.push(Span {
            lo: start + current,
            hi: after - 1 + current,
            offset: current,
            jump: None,
        });
        if next > current {
            spans.push(Span {
                lo: after + current,
                hi: after + next - 1,
                offset: next,
                jump: Some(after),
            });
        }
        (start, at, current) = (after, after, next);
    }
    spans.push(Span {
        lo: start + current,
        hi: to + current,
        offset: current,
        jump: None,
    });
    spans
}

/// Each schedule's latest time in (`from`, `to`] (UTC seconds, `offset` the zone's), as the event of
/// its run: the latest by the instant it happened, its id the local date and time it was for.
fn due(schedules: &[Schedule], from: i64, to: i64, offset: &dyn Fn(i64) -> i64) -> Vec<Event> {
    let spans = spans(from, to, offset);
    schedules
        .iter()
        .filter_map(|schedule| {
            let minutes = minutes_of(&schedule.time)?;
            let (_, day) = spans
                .iter()
                .filter_map(|span| {
                    let at = |day: i64| day * DAY + minutes * 60;
                    let day = (span.lo.div_euclid(DAY)..=span.hi.div_euclid(DAY))
                        .rev()
                        .find(|day| {
                            (span.lo..=span.hi).contains(&at(*day))
                                && schedule.days.contains(&weekday(*day))
                        })?;
                    Some((span.jump.unwrap_or(at(day) - span.offset), day))
                })
                .max()?;
            let (y, m, d) = civil(day);
            Some(Event {
                link: None,
                event_id: format!(
                    "{}@{y:04}-{m:02}-{d:02}T{:02}:{:02}",
                    schedule.id,
                    minutes / 60,
                    minutes % 60
                ),
                thread_id: format!("{}:{}", schedule.target.source, schedule.target.thread_id),
                sender_id: schedule.id.clone(),
                sender_name: schedule.name.clone(),
                text: schedule.prompt.clone(),
            })
        })
        .collect()
}

/// The thread on the `kind` source of a schedule's target `id` (what the owner typed in Settings), or of the
/// route a post's first attempt bound it to (`Source::bind`: a Telegram chat with its bot, `<bot>/chat:<chat>`).
fn target_thread(kind: &str, id: &str) -> String {
    match kind {
        crate::bots::sources::telegram::KIND if !id.contains('/') => {
            format!("{}{id}", crate::bots::sources::telegram::CHAT_THREAD)
        }
        _ => id.to_string(),
    }
}

/// A host that is one connector: a schedule's reply sent through the target connector its claim was fenced
/// with (`server/bot_engine.rs` `send_now`), so its bind and every part go through that one connector and
/// none found later. It reads no schedules and runs nothing.
pub struct Through {
    kind: String,
    source: Arc<dyn Source>,
}

impl Through {
    pub fn new(kind: &str, source: Arc<dyn Source>) -> Self {
        Self {
            kind: kind.to_string(),
            source,
        }
    }
}

impl Host for Through {
    fn schedules(&self) -> Result<Vec<Schedule>, String> {
        Ok(Vec::new())
    }
    fn running(&self) -> bool {
        false
    }
    fn target(&self, kind: &str) -> Option<Arc<dyn Source>> {
        (kind == self.kind).then(|| self.source.clone())
    }
}

/// The `schedule` source of one bot.
pub struct ScheduleSource<H: Host> {
    host: H,
}

impl<H: Host> ScheduleSource<H> {
    pub fn new(host: H) -> Self {
        Self { host }
    }
}

impl<H: Host> Source for ScheduleSource<H> {
    fn fetch(&self, cursor: Option<&str>) -> Result<Fetched, String> {
        let now = self.host.now();
        // A new bot, or a schedule source just turned on: from now; no time before it runs.
        let Some(cursor) = cursor else {
            return Ok(Fetched {
                events: Vec::new(),
                cursor: Some(now.to_string()),
            });
        };
        let from: i64 = cursor
            .parse()
            .map_err(|_| format!("the schedule cannot read the cursor {cursor:?}"))?;
        let events = if now > from {
            due(&self.host.schedules()?, from, now, &|at| {
                self.host.offset(at)
            })
        } else {
            Vec::new()
        };
        if !events.is_empty() && !self.host.running() {
            return Ok(Fetched::default());
        }
        Ok(Fetched {
            events,
            cursor: Some(now.to_string()),
        })
    }

    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.post_from(thread_id, text, file, 0).0
    }

    fn post_from(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
    ) -> (Posted, usize) {
        self.post_reporting(thread_id, text, file, sent, &|_| true)
    }

    /// The target's own route now (`<kind>:<its bound thread>`): a Telegram chat bound to the Telegram bot set
    /// at the reply's first attempt, so its Retry goes through that bot or not at all. A target the bot has no
    /// connector for now binds nothing and sends nothing: it is never bound later, at the send, by another.
    fn bind(&self, thread_id: &str) -> Result<String, String> {
        let Some((kind, thread)) = thread_id.split_once(':').filter(|(kind, _)| *kind != KIND)
        else {
            return Ok(thread_id.to_string());
        };
        let Some(source) = self.host.target(kind) else {
            return Err(format!(
                "This bot has no {kind} source to post to, so Perch did not send it."
            ));
        };
        let target = target_thread(kind, thread);
        let bound = source.bind(&target)?;
        Ok(if bound == target {
            thread_id.to_string()
        } else {
            format!("{kind}:{bound}")
        })
    }

    /// A run's reply goes to its target's own thread: a Telegram chat as `telegram::CHAT_THREAD` (no
    /// message to answer), a Slack channel as its id; a Retry resumes where the target's post stopped,
    /// and each part the target confirms is told to `confirmed`.
    fn post_reporting(
        &self,
        thread_id: &str,
        text: &str,
        file: Option<&Path>,
        sent: usize,
        confirmed: &dyn Fn(usize) -> bool,
    ) -> (Posted, usize) {
        let Some((kind, thread)) = thread_id.split_once(':') else {
            let none = "a schedule's reply has no chat or channel to go to";
            return (Posted::Failed(none.into()), sent);
        };
        if kind == KIND {
            let itself = "a schedule posts to a chat or channel, not to itself";
            return (Posted::Failed(itself.into()), sent);
        }
        let thread = target_thread(kind, thread);
        match self.host.target(kind) {
            Some(source) => source.post_reporting(&thread, text, file, sent, confirmed),
            None => (
                Posted::Failed(format!("This bot has no {kind} source to post to")),
                sent,
            ),
        }
    }

    fn refuse(&self, _: &str, _: &str, _: &str) -> Posted {
        Posted::Failed("a schedule refuses no one".into())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::bots::source::FakeSource;
    use std::sync::Mutex;

    /// Days since 1970-01-01 of a civil date (Hinnant's `days_from_civil`).
    fn days(y: i64, m: i64, d: i64) -> i64 {
        let y = if m <= 2 { y - 1 } else { y };
        let era = y.div_euclid(400);
        let yoe = y.rem_euclid(400);
        let mp = if m > 2 { m - 3 } else { m + 9 };
        let doy = (153 * mp + 2) / 5 + d - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        era * 146_097 + doe - 719_468
    }

    /// A UTC instant.
    pub(crate) fn utc(y: i64, m: i64, d: i64, h: i64, min: i64) -> i64 {
        days(y, m, d) * DAY + h * 3600 + min * 60
    }

    /// New York in 2026: EDT from 2026-03-08 07:00 UTC to 2026-11-01 06:00 UTC, else EST.
    pub(crate) fn new_york(at: i64) -> i64 {
        if (utc(2026, 3, 8, 7, 0)..utc(2026, 11, 1, 6, 0)).contains(&at) {
            -4 * 3600
        } else {
            -5 * 3600
        }
    }

    /// A host with a clock the test moves, New York's time zone (or another), and a fake chat.
    pub(crate) struct Fake {
        pub now: Mutex<i64>,
        pub zone: Mutex<fn(i64) -> i64>,
        pub schedules: Mutex<Vec<Schedule>>,
        pub running: Mutex<bool>,
        pub chat: Arc<FakeSource>,
        /// The bot's Telegram and Slack sources, as a run's reply reaches them.
        pub chats: Arc<FakeSource>,
    }

    impl Fake {
        pub(crate) fn new(now: i64, schedules: Vec<Schedule>) -> Self {
            Self {
                now: Mutex::new(now),
                zone: Mutex::new(new_york),
                schedules: Mutex::new(schedules),
                running: Mutex::new(true),
                chat: Arc::new(FakeSource::new()),
                chats: Arc::new(FakeSource::new()),
            }
        }
    }

    impl Host for &Fake {
        fn schedules(&self) -> Result<Vec<Schedule>, String> {
            Ok(self.schedules.lock().unwrap().clone())
        }
        fn running(&self) -> bool {
            *self.running.lock().unwrap()
        }
        fn target(&self, kind: &str) -> Option<Arc<dyn Source>> {
            match kind {
                crate::bots::source::FAKE => Some(self.chat.clone() as Arc<dyn Source>),
                "telegram" | "slack" => Some(self.chats.clone() as Arc<dyn Source>),
                _ => None,
            }
        }
        fn now(&self) -> i64 {
            *self.now.lock().unwrap()
        }
        fn offset(&self, at: i64) -> i64 {
            (self.zone.lock().unwrap())(at)
        }
    }

    pub(crate) fn schedule(id: &str, days: &[u8], time: &str) -> Schedule {
        Schedule {
            id: id.into(),
            name: format!("Digest {id}"),
            days: days.to_vec(),
            time: time.into(),
            prompt: "Summarise yesterday's merged PRs.".into(),
            target: Target {
                source: "fake".into(),
                thread_id: "chat-1".into(),
            },
        }
    }

    pub(crate) const EVERY_DAY: [u8; 7] = [0, 1, 2, 3, 4, 5, 6];

    /// Fetch at `at` on the fake clock from `cursor`, moving it as the engine would: the event ids.
    fn fetch_at(host: &Fake, at: i64, cursor: &mut Option<String>) -> Vec<String> {
        *host.now.lock().unwrap() = at;
        let fetched = ScheduleSource::new(host).fetch(cursor.as_deref()).unwrap();
        if fetched.cursor.is_some() {
            *cursor = fetched.cursor;
        }
        fetched
            .events
            .into_iter()
            .map(|event| event.event_id)
            .collect()
    }

    /// Fetch every two minutes from `from` to `to`, as the poller does while the Mac is awake.
    fn awake(host: &Fake, from: i64, to: i64, cursor: &mut Option<String>) -> Vec<String> {
        (0..)
            .map(|n| from + n * 120)
            .take_while(|at| *at <= to)
            .flat_map(|at| fetch_at(host, at, cursor))
            .collect()
    }

    #[test]
    fn a_new_cursor_starts_now_and_a_time_runs_once_as_the_clock_passes_it() {
        // 2026-11-23 is a Monday; 09:00 EST is 14:00 UTC.
        let host = Fake::new(0, vec![schedule("s1", &[1], "09:00")]);
        let mut cursor = None;
        assert!(fetch_at(&host, utc(2026, 11, 23, 13, 0), &mut cursor).is_empty());
        let ran = awake(
            &host,
            utc(2026, 11, 23, 13, 50),
            utc(2026, 11, 23, 15, 0),
            &mut cursor,
        );
        assert_eq!(ran, ["s1@2026-11-23T09:00"]);
        // Tuesday is not one of its days.
        let tuesday = awake(
            &host,
            utc(2026, 11, 24, 13, 0),
            utc(2026, 11, 24, 15, 0),
            &mut cursor,
        );
        assert!(tuesday.is_empty());
        assert!(ScheduleSource::new(&host).fetch(Some("x")).is_err());
    }

    #[test]
    fn a_mac_asleep_through_several_times_runs_each_schedule_once_on_wake() {
        let host = Fake::new(
            0,
            vec![
                schedule("daily", &EVERY_DAY, "09:00"),
                schedule("fri", &[5], "17:30"),
            ],
        );
        let mut cursor = None;
        fetch_at(&host, utc(2026, 11, 23, 12, 0), &mut cursor);
        // Asleep from Monday 07:00 EST to the next Monday 10:00 EST: eight 09:00s and one Friday 17:30.
        let woke = fetch_at(&host, utc(2026, 11, 30, 15, 0), &mut cursor);
        assert_eq!(woke, ["daily@2026-11-30T09:00", "fri@2026-11-27T17:30"]);
        assert!(fetch_at(&host, utc(2026, 11, 30, 15, 2), &mut cursor).is_empty());
        // Asleep for a month: still once each.
        let month = fetch_at(&host, utc(2026, 12, 31, 23, 0), &mut cursor);
        assert_eq!(month, ["daily@2026-12-31T09:00", "fri@2026-12-25T17:30"]);
    }

    #[test]
    fn a_time_changed_during_sleep_runs_once_at_its_new_time_and_a_clock_set_back_runs_nothing_twice(
    ) {
        let host = Fake::new(0, vec![schedule("s1", &EVERY_DAY, "09:00")]);
        let mut cursor = None;
        fetch_at(&host, utc(2026, 11, 23, 12, 0), &mut cursor);
        // Asleep from 07:00 to 08:30 local; meanwhile, from another window, its time moves to 08:00.
        *host.schedules.lock().unwrap() = vec![schedule("s1", &EVERY_DAY, "08:00")];
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 23, 13, 30), &mut cursor),
            ["s1@2026-11-23T08:00"]
        );
        // The old 09:00 no longer runs.
        let later = awake(
            &host,
            utc(2026, 11, 23, 13, 32),
            utc(2026, 11, 23, 15, 0),
            &mut cursor,
        );
        assert!(later.is_empty());

        // The clock is set back to 07:00, before 08:00: the cursor follows it and nothing runs now.
        assert!(fetch_at(&host, utc(2026, 11, 23, 12, 0), &mut cursor).is_empty());
        assert_eq!(cursor, Some(utc(2026, 11, 23, 12, 0).to_string()));
        // Passing 08:00 again offers the same run, which the engine's unique event id keeps once.
        let again = awake(
            &host,
            utc(2026, 11, 23, 12, 2),
            utc(2026, 11, 23, 13, 30),
            &mut cursor,
        );
        assert_eq!(again, ["s1@2026-11-23T08:00"]);

        // Flown from New York to UTC while asleep: 08:00 there is what runs on wake.
        *host.zone.lock().unwrap() = |_| 0;
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 24, 8, 30), &mut cursor),
            ["s1@2026-11-24T08:00"]
        );
    }

    #[test]
    fn dst_changes_skip_no_day_and_run_no_time_twice() {
        let host = Fake::new(
            0,
            vec![
                schedule("a", &EVERY_DAY, "02:30"),
                schedule("b", &EVERY_DAY, "01:30"),
            ],
        );
        // Spring forward on 2026-03-08: 02:00 EST becomes 03:00 EDT, so 02:30 never shows; it runs at the jump.
        let mut cursor = None;
        fetch_at(&host, utc(2026, 3, 8, 5, 0), &mut cursor);
        let spring = awake(
            &host,
            utc(2026, 3, 8, 5, 2),
            utc(2026, 3, 8, 9, 0),
            &mut cursor,
        );
        assert_eq!(spring, ["b@2026-03-08T01:30", "a@2026-03-08T02:30"]);

        // Fall back on 2026-11-01: 02:00 EDT becomes 01:00 EST, so 01:30 shows twice, as one event id.
        let mut cursor = None;
        fetch_at(&host, utc(2026, 11, 1, 4, 0), &mut cursor);
        let fall = awake(
            &host,
            utc(2026, 11, 1, 4, 2),
            utc(2026, 11, 1, 9, 0),
            &mut cursor,
        );
        assert_eq!(
            fall,
            [
                "b@2026-11-01T01:30",
                "b@2026-11-01T01:30",
                "a@2026-11-01T02:30"
            ]
        );
        // The day after, each runs at its local time again.
        let after = awake(
            &host,
            utc(2026, 11, 2, 6, 0),
            utc(2026, 11, 2, 8, 0),
            &mut cursor,
        );
        assert_eq!(after, ["b@2026-11-02T01:30", "a@2026-11-02T02:30"]);
    }

    #[test]
    fn one_fetch_across_a_dst_change_runs_the_latest_time_it_crossed_once() {
        // Fall back: 01:45 EDT to 01:05 EST crosses the first 01:50 (the wall clock reads backwards).
        let host = Fake::new(0, vec![schedule("s", &EVERY_DAY, "01:50")]);
        let mut cursor = Some(utc(2026, 11, 1, 5, 45).to_string());
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 1, 6, 5), &mut cursor),
            ["s@2026-11-01T01:50"]
        );
        // The second 01:50 (EST) is the same event id: the engine keeps it once.
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 1, 7, 0), &mut cursor),
            ["s@2026-11-01T01:50"]
        );
        // A fetch that sees only the repeated hour and the 01:50 after the change.
        let mut cursor = Some(utc(2026, 11, 1, 6, 10).to_string());
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 1, 7, 0), &mut cursor),
            ["s@2026-11-01T01:50"]
        );
        // Slept from before to after both: once.
        let mut cursor = Some(utc(2026, 11, 1, 4, 0).to_string());
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 1, 9, 0), &mut cursor),
            ["s@2026-11-01T01:50"]
        );
        // Spring forward: 01:59 EST to 03:05 EDT crosses 02:30, which the clock never shows.
        let host = Fake::new(0, vec![schedule("a", &EVERY_DAY, "02:30")]);
        let mut cursor = Some(utc(2026, 3, 8, 6, 59).to_string());
        assert_eq!(
            fetch_at(&host, utc(2026, 3, 8, 7, 5), &mut cursor),
            ["a@2026-03-08T02:30"]
        );
        // And once more across a whole week of them: the latest, on the 8th, not the 7th.
        let mut cursor = Some(utc(2026, 3, 1, 12, 0).to_string());
        assert_eq!(
            fetch_at(&host, utc(2026, 3, 8, 7, 5), &mut cursor),
            ["a@2026-03-08T02:30"]
        );
    }

    #[test]
    fn a_schedule_keeps_only_its_typed_settings() {
        let mut one = serde_json::to_value(schedule("s1", &[1], "09:00")).unwrap();
        one["note"] = "SENTINEL".into();
        one["target"]["note"] = "SENTINEL".into();
        let mut sources = vec![
            BotSource {
                kind: KIND.into(),
                config: Some(serde_json::json!({ "extra": "SENTINEL", "schedules": [one] })),
            },
            BotSource {
                kind: "fake".into(),
                config: None,
            },
        ];
        check(&sources).unwrap();
        normalize(&mut sources);
        let kept = sources[0].config.as_ref().unwrap().to_string();
        assert!(!kept.contains("SENTINEL"), "{kept}");
        assert_eq!(
            of_sources(&sources).unwrap(),
            [schedule("s1", &[1], "09:00")]
        );
    }

    #[test]
    fn a_stopped_bots_times_wait_for_its_start_and_then_run_once() {
        let host = Fake::new(0, vec![schedule("s1", &EVERY_DAY, "09:00")]);
        let mut cursor = None;
        fetch_at(&host, utc(2026, 11, 23, 12, 0), &mut cursor);
        *host.running.lock().unwrap() = false;
        let stopped = awake(
            &host,
            utc(2026, 11, 23, 13, 0),
            utc(2026, 11, 25, 15, 0),
            &mut cursor,
        );
        assert!(stopped.is_empty());
        let held: i64 = cursor.as_deref().unwrap().parse().unwrap();
        assert!(
            held < utc(2026, 11, 23, 14, 0),
            "the cursor waits before the first due time"
        );
        *host.running.lock().unwrap() = true;
        assert_eq!(
            fetch_at(&host, utc(2026, 11, 26, 15, 2), &mut cursor),
            ["s1@2026-11-26T09:00"]
        );
    }

    #[test]
    fn a_run_is_from_its_schedule_and_its_reply_goes_to_the_chosen_chat() {
        let host = Fake::new(
            utc(2026, 11, 23, 14, 1),
            vec![schedule("s1", &[1], "09:00")],
        );
        let source = ScheduleSource::new(&host);
        let event = source
            .fetch(Some(&utc(2026, 11, 23, 13, 0).to_string()))
            .unwrap()
            .events
            .remove(0);
        assert_eq!(
            (
                event.thread_id.as_str(),
                event.sender_id.as_str(),
                event.sender_name.as_str()
            ),
            ("fake:chat-1", "s1", "Digest s1")
        );
        assert_eq!(event.text, "Summarise yesterday's merged PRs.");
        assert_eq!(source.post(&event.thread_id, "Done.", None), Posted::Posted);
        let posts = host.chat.posts();
        assert_eq!(
            (posts[0].thread_id.as_str(), posts[0].text.as_str()),
            ("chat-1", "Done.")
        );
        // A Telegram chat answers no message; a Slack channel is its id.
        assert_eq!(source.post("telegram:-1009", "x", None), Posted::Posted);
        assert_eq!(source.post("slack:C1", "y", None), Posted::Posted);
        let threads: Vec<String> = host
            .chats
            .posts()
            .into_iter()
            .map(|post| post.thread_id)
            .collect();
        assert_eq!(threads, ["chat:-1009", "C1"]);
        assert!(
            matches!(source.post("linear:9", "x", None), Posted::Failed(reason) if reason.contains("linear"))
        );
        assert!(matches!(
            source.post("schedule:s1", "x", None),
            Posted::Failed(_)
        ));
        assert!(matches!(
            source.post("nothing", "x", None),
            Posted::Failed(_)
        ));
        assert!(matches!(source.refuse("t", "s", "n"), Posted::Failed(_)));
        assert_eq!(host.chat.posts().len(), 1);
    }

    #[test]
    fn a_schedule_is_kept_only_with_a_name_days_time_prompt_and_a_chat_of_this_bot() {
        let sources = |schedules: Vec<Schedule>| {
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
        };
        assert!(check(&sources(vec![schedule("s1", &[1, 3], "09:00")])).is_ok());
        assert!(check(&[BotSource {
            kind: KIND.into(),
            config: None
        }])
        .is_ok());
        let bad = |change: fn(&mut Schedule)| {
            let mut one = schedule("s1", &[1], "09:00");
            change(&mut one);
            check(&sources(vec![one])).unwrap_err()
        };
        assert!(bad(|s| s.name = " ".into()).contains("name"));
        assert!(bad(|s| s.days.clear()).contains("day"));
        assert!(bad(|s| s.days = vec![7]).contains("day"));
        for time in [
            "9:00", "24:00", "09:60", "0900", "ab:cd", "09:-1", "-1:00", "+9:00", "09:+1",
        ] {
            let mut one = schedule("s1", &[1], "09:00");
            one.time = time.into();
            assert!(
                check(&sources(vec![one])).unwrap_err().contains("HH:MM"),
                "{time}"
            );
        }
        assert!(bad(|s| s.prompt = "\n".into()).contains("prompt"));
        assert!(bad(|s| s.id = "a@b".into()).contains("id"));
        assert!(bad(|s| s.target.source = "telegram".into()).contains("turn that source on"));
        assert!(bad(|s| s.target.source = KIND.into()).contains("Telegram chat"));
        assert!(bad(|s| s.target.thread_id = "a b".into()).contains("chat or channel"));
        let twice = check(&sources(vec![
            schedule("s1", &[1], "09:00"),
            schedule("s1", &[2], "10:00"),
        ]));
        assert!(twice.unwrap_err().contains("same id"));
        let many = (0..=MAX_SCHEDULES)
            .map(|n| schedule(&format!("s{n}"), &[1], "09:00"))
            .collect();
        assert!(check(&sources(many)).is_err());
        let not_a_list = [BotSource {
            kind: KIND.into(),
            config: Some(serde_json::json!({ "schedules": 3 })),
        }];
        assert!(check(&not_a_list).is_err());
    }

    #[test]
    fn the_calendar_arithmetic_agrees_with_the_calendar() {
        assert!(local_offset(utc(2026, 11, 23, 12, 0)).abs() < DAY);
        assert_eq!(weekday(days(2026, 11, 22)), 0, "2026-11-22 is a Sunday");
        assert_eq!(weekday(days(2026, 11, 23)), 1);
        assert_eq!(civil(days(2028, 2, 29)), (2028, 2, 29));
        assert_eq!(civil(days(1999, 12, 31)), (1999, 12, 31));
    }
}
