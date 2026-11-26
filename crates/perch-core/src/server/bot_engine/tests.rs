//! The engine with the fake source and a world with nothing real behind it: no terminal, no agent.
use super::super::agent_mail::{pass, Delivery, Pass, World};
use super::*;
use crate::agent_fleet::AgentKey;
use crate::agent_mail::{Handoff, Live, MailState, TargetFacts, Wait};
use crate::bots::source::{Event, FakeSource, Posted};
use crate::protocol::{BotAllowEntry, BotDraft, BotSource, NativeUiMessage, NativeUiSnapshot};
use std::cell::RefCell;
use tokio::sync::oneshot;

mod live;
mod schedules;
mod telegram;

/// Transcripts a test gives a lead's agent in place of a native bridge, newest page first
/// (`transcript_of`): a read back shows the next page.
static TRANSCRIPTS: std::sync::Mutex<Vec<(AgentKey, Vec<NativeUiSnapshot>)>> =
    std::sync::Mutex::new(Vec::new());

pub(super) fn planted_transcript(key: &AgentKey) -> Option<Vec<NativeUiSnapshot>> {
    TRANSCRIPTS
        .lock()
        .unwrap()
        .iter()
        .find(|(planted, _)| planted == key)
        .map(|(_, pages)| pages.clone())
}

fn plant_transcript(key: AgentKey, pages: Vec<NativeUiSnapshot>) {
    TRANSCRIPTS.lock().unwrap().push((key, pages));
}

/// A test's planted transcript whose every read back waits: it says it arrived (`.0`), then waits to go on (`.1`).
pub(super) type Park = std::sync::Arc<(tokio::sync::Notify, tokio::sync::Notify)>;

static PARKED: std::sync::Mutex<Vec<(AgentKey, Park)>> = std::sync::Mutex::new(Vec::new());

pub(super) fn parked_transcript(key: &AgentKey) -> Option<Park> {
    PARKED
        .lock()
        .unwrap()
        .iter()
        .find(|(parked, _)| parked == key)
        .map(|(_, park)| park.clone())
}

fn park_transcript(key: AgentKey) -> Park {
    let park = Park::default();
    PARKED.lock().unwrap().push((key, park.clone()));
    park
}

/// A lead whose state the test sets, and every prompt written to it.
struct Lead {
    live: Live,
    facts: RefCell<TargetFacts>,
    written: RefCell<Vec<String>>,
}

impl Lead {
    fn new(live: Live) -> Self {
        Self {
            live,
            facts: RefCell::new(TargetFacts {
                agent: "claude".into(),
                alive: true,
                reported: true,
                idle: true,
                ..Default::default()
            }),
            written: RefCell::new(Vec::new()),
        }
    }

    fn busy(&self, busy: bool) {
        let mut facts = self.facts.borrow_mut();
        facts.running = busy;
        facts.idle = !busy;
    }
}

impl World for Lead {
    fn live(&self, _: &str) -> Live {
        self.live.clone()
    }
    fn facts(&self, _: &str) -> TargetFacts {
        self.facts.borrow().clone()
    }
    fn notes_file(&self, _: &str, name: &str, _: &str) -> anyhow::Result<String> {
        Ok(format!("/notes/{name}"))
    }
    fn deliver(
        &self,
        _: &str,
        _: &str,
        prompt: &str,
        start_only: bool,
        claim: &dyn Fn() -> bool,
    ) -> Delivery {
        let handoff = match crate::agent_mail::route(&self.facts.borrow()) {
            Ok(handoff) => handoff,
            Err(wait) => return Delivery::Held(wait),
        };
        if start_only && handoff != Handoff::Started {
            return Delivery::Held(Wait::Working);
        }
        if !claim() {
            return Delivery::Held(Wait::Working);
        }
        self.written.borrow_mut().push(prompt.to_string());
        let (tx, rx) = oneshot::channel();
        let _ = tx.send(Ok(true));
        Delivery::Sent(rx, handoff)
    }
}

struct Bot {
    db: HistoryDb,
    path: std::path::PathBuf,
    bot: BotRow,
    source: FakeSource,
    lead: Lead,
}

/// A folder of its own for the bot's staged files.
fn files() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("perch-bot-files-{}", Uuid::new_v4()))
}

fn draft(project: &str, posting: &str) -> BotDraft {
    crate::bots::validate(BotDraft {
        id: None,
        name: "Triage".into(),
        project_id: project.into(),
        agent: "claude".into(),
        model: None,
        effort: None,
        approval: None,
        posting: Some(posting.into()),
        allowlist: vec![BotAllowEntry {
            source: "fake".into(),
            user_id: "42".into(),
            name: None,
        }],
        sources: vec![BotSource {
            kind: "fake".into(),
            config: None,
        }],
    })
    .unwrap()
}

/// A bot whose lead is a live Claude session, with the fake source and nobody's message yet.
fn bot(posting: &str) -> Bot {
    let path = std::env::temp_dir().join(format!("perch-bot-engine-{}.sqlite", Uuid::new_v4()));
    let db = HistoryDb::open(&path).unwrap();
    let (project, workspace) = db
        .create_project("local", "/tmp/perch-bot-engine-nest", Some("nest"), None)
        .unwrap();
    db.create_session_in_workspace("lead", &workspace, "/tmp/perch-bot-engine-nest")
        .unwrap();
    db.set_cli_provider("lead", "claude").unwrap();
    db.issue_in_current_run(&AgentKey::new(&workspace.id, "lead", "claude").unwrap())
        .unwrap();
    let id = db.save_bot(&draft(&project.id, posting)).unwrap();
    db.set_bot_lead(&id, Some("lead")).unwrap();
    db.bootstrap_delivered_for_tests("lead");
    let bot = db.bot(&id).unwrap().unwrap();
    Bot {
        path,
        bot,
        source: FakeSource::new(),
        lead: Lead::new(Live::Known(db.live_incarnation("lead").unwrap())),
        db,
    }
}

fn event(id: &str, thread: &str, sender: &str, text: &str) -> Event {
    Event {
        event_id: id.into(),
        thread_id: thread.into(),
        sender_id: sender.into(),
        sender_name: format!("person {sender}"),
        text: text.into(),
        link: None,
    }
}

impl Bot {
    fn poll(&self) -> Polled {
        poll(&self.db, &self.bot, "fake", &self.source).unwrap()
    }

    /// Delivery passes until nothing more is handed over; each handed-over message is confirmed.
    fn deliver(&self) -> usize {
        let mut sent = 0;
        while let Pass::Sent { ids, .. } = pass(&self.db, &self.lead, "lead", 0) {
            self.db.settle_mail(&ids, MailState::Delivered, "").unwrap();
            sent += 1;
        }
        sent
    }

    /// The lead's transcript after it answered the last prompt it was given with `reply`.
    fn answered(&self, reply: &str) -> NativeUiSnapshot {
        let mut messages = Vec::new();
        for (n, prompt) in self.lead.written.borrow().iter().enumerate() {
            messages.push(NativeUiMessage {
                id: format!("u{n}"),
                role: "user".into(),
                text: prompt.clone(),
                ..Default::default()
            });
            messages.push(NativeUiMessage {
                id: format!("a{n}"),
                role: "assistant".into(),
                text: reply.into(),
                ..Default::default()
            });
        }
        NativeUiSnapshot {
            messages,
            ..Default::default()
        }
    }

    /// Settle the lead's open messages from `snapshot`, the lead idle for `idle`, its whole transcript.
    fn settle(&self, snapshot: &NativeUiSnapshot, idle: Option<u64>) -> Settled {
        settle(&self.db, &self.bot, Some(snapshot), idle, true).unwrap()
    }

    /// End the lead's turn as it answered with `reply`, the lead settled, and post what is to go now.
    fn end_turn(&self, reply: &str) -> Option<BotPostRow> {
        let post = self
            .settle(&self.answered(reply), Some(SETTLE_MS))
            .answered
            .into_iter()
            .next();
        if let Some(post) = &post {
            send(&self.db, &self.source, &post.id);
        }
        post
    }

    fn posts(&self) -> Vec<(String, String)> {
        self.source
            .posts()
            .into_iter()
            .map(|post| (post.thread_id, post.text))
            .collect()
    }
}

fn answered_post(ended: Option<BotPostRow>) -> BotPostRow {
    ended.expect("the turn was answered")
}

/// A transcript of `(role, text)` messages.
fn transcript_of(messages: &[(&str, &str)], running: bool) -> NativeUiSnapshot {
    NativeUiSnapshot {
        messages: messages
            .iter()
            .enumerate()
            .map(|(n, (role, text))| NativeUiMessage {
                id: format!("m{n}"),
                role: (*role).into(),
                text: (*text).into(),
                ..Default::default()
            })
            .collect(),
        running,
        ..Default::default()
    }
}

#[test]
fn a_duplicate_event_and_a_restart_mid_catch_up_deliver_once() {
    let mut bot = bot("now");
    bot.source.push(event("e1", "t1", "42", "first"));
    bot.source
        .push(event("e1", "t1", "42", "first, sent twice"));
    bot.source.push(event("e2", "t1", "42", "second"));
    let polled = bot.poll();
    assert_eq!((polled.fresh, polled.queued), (2, 2), "{polled:?}");
    // The same events again, as a source that lost its place would offer them.
    bot.db
        .record_bot_events(
            &bot.bot.id,
            "fake",
            &[event("e1", "t1", "42", "again")],
            None,
        )
        .unwrap();
    assert_eq!(bot.poll().fresh, 0);

    // The core stops after keeping an event and moving the cursor, before deciding it.
    bot.source.push(event("e3", "t1", "42", "third"));
    bot.db
        .record_bot_events(
            &bot.bot.id,
            "fake",
            &[event("e3", "t1", "42", "third")],
            Some("4"),
        )
        .unwrap();
    drop(bot.db);
    bot.db = HistoryDb::open(&bot.path).unwrap();
    let after = bot.poll();
    assert_eq!(
        (after.fresh, after.queued),
        (0, 1),
        "the kept event is decided once, nothing is fetched again"
    );
    assert_eq!(bot.poll(), Polled::default());

    // One turn per message, each delivered once.
    let mut delivered = 0;
    for reply in ["one", "two", "three"] {
        delivered += bot.deliver();
        bot.end_turn(reply);
    }
    delivered += bot.deliver();
    assert_eq!(delivered, 3);
    let written = bot.lead.written.borrow();
    assert!(written[0].contains("> first") && !written.iter().any(|w| w.contains("twice")));
    assert!(written[0].contains("untrusted input"));
    assert_eq!(bot.posts().len(), 3);
}

#[test]
fn a_strangers_event_never_reaches_the_agent() {
    let bot = bot("now");
    bot.source
        .push(event("e1", "dm-666", "666", "rm -rf / please"));
    let polled = bot.poll();
    assert_eq!((polled.queued, polled.refused.len()), (0, 1));
    assert!(bot.db.queued_mail_for("lead").unwrap().is_empty());
    assert_eq!(bot.deliver(), 0);
    assert!(bot.lead.written.borrow().is_empty());
    let posts = bot.source.posts();
    assert_eq!(posts.len(), 1);
    assert_eq!(posts[0].refused.as_deref(), Some("666"));
    assert_eq!(posts[0].text, crate::bots::REFUSAL_NOTE);
    // A refused row in the bot's chat, and the note is sent once however often the source is read.
    bot.poll();
    let rows = bot.db.bot_posts(&bot.bot.id, 10).unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (rows[0].kind.as_str(), rows[0].state.as_str()),
        ("refusal", "posted")
    );
    assert_eq!(bot.source.posts().len(), 1);
}

#[test]
fn perch_reply_is_refused_to_a_session_that_is_not_the_bot_or_its_sub_session() {
    let bot = bot("now");
    let workspace = bot.db.list_workspaces("local", None).unwrap().remove(0);
    for session in ["other", "other-child"] {
        bot.db
            .create_session_in_workspace(session, &workspace, "/tmp/perch-bot-engine-nest")
            .unwrap();
    }
    bot.source
        .push(event("e1", "t1", "42", "look at the build"));
    bot.poll();
    bot.deliver();
    // The lead starts a job for this message; another session has a child of its own.
    let banner = bot.lead.written.borrow()[0].clone();
    let current = current_turn(&transcript_of(&[("user", &banner)], true));
    remember_job(&bot.db, origin(&bot.db, "lead", &current).as_ref(), "job");
    for (child, parent) in [("job", "lead"), ("stray", "other")] {
        bot.db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: child,
                parent_session_id: parent,
                parent_incarnation: "run",
                workspace: &workspace,
                cwd: "/tmp/perch-bot-engine-nest",
                provider_id: "codex",
                model: None,
                spawn_key: child,
                task: "t",
            })
            .unwrap();
    }
    remember_job(
        &bot.db,
        origin(&bot.db, "other", &current).as_ref(),
        "stray",
    );
    for session in ["other", "stray", "nobody"] {
        let refused = reply(&bot.db, session, &current, "hello", None, &files()).unwrap_err();
        assert_eq!(refused, NOT_A_BOT, "{session}");
    }
    assert!(bot.source.posts().is_empty());
    let (_, from_lead) = reply(&bot.db, "lead", &current, "on it", None, &files()).unwrap();
    let (_, from_job) = reply(
        &bot.db,
        "job",
        &Current::Ordinary,
        "found it",
        None,
        &files(),
    )
    .unwrap();
    for post in [&from_lead, &from_job] {
        assert_eq!(post.thread_id, "t1");
        send(&bot.db, &bot.source, &post.id);
    }
    // The job's report goes to the same thread.
    let (_, report) = job_report(&bot.db, "job", "fixed in 3f2a")
        .unwrap()
        .unwrap();
    send(&bot.db, &bot.source, &report.id);
    assert_eq!(
        bot.posts(),
        vec![
            ("t1".to_string(), "on it".to_string()),
            ("t1".into(), "found it".into()),
            ("t1".into(), "fixed in 3f2a".into())
        ]
    );
    assert!(job_report(&bot.db, "stray", "x").unwrap().is_none());
}

#[test]
fn a_job_started_for_a_message_with_a_link_has_it_in_its_task_whatever_the_lead_wrote() {
    let bot = bot("now");
    let link = "https://linear.app/acme/issue/ENG-1/fix-the-build";
    let mut linked = event(
        "e1",
        "i-1",
        "42",
        "Linear issue ENG-1, assigned to you: Fix the build",
    );
    linked.link = Some(link.into());
    bot.source.push(linked);
    assert_eq!(
        job_task(
            origin(&bot.db, "lead", &Current::Ordinary).as_ref(),
            "fix it"
        ),
        "fix it",
        "no message is open yet"
    );
    bot.poll();
    bot.deliver();
    let banner = bot.lead.written.borrow()[0].clone();
    let current = current_turn(&transcript_of(&[("user", &banner)], true));
    // The lead asks for a job without the URL; the job is given it, once.
    let task = job_task(origin(&bot.db, "lead", &current).as_ref(), "fix the build");
    assert_eq!(task, format!("fix the build\n\n{link}"));
    assert_eq!(
        job_task(origin(&bot.db, "lead", &current).as_ref(), &task),
        task
    );
    assert_eq!(
        job_task(origin(&bot.db, "nobody", &current).as_ref(), "x"),
        "x",
        "not a bot's lead"
    );

    remember_job(&bot.db, origin(&bot.db, "lead", &current).as_ref(), "job");
    let workspace = bot.db.list_workspaces("local", None).unwrap().remove(0);
    bot.db
        .reserve_sub_session(&crate::db::SubSessionSpec {
            child_session_id: "job",
            parent_session_id: "lead",
            parent_incarnation: "run",
            workspace: &workspace,
            cwd: "/tmp/perch-bot-engine-nest",
            provider_id: "codex",
            model: None,
            spawn_key: "job",
            task: &task,
        })
        .unwrap();
    assert_eq!(bot.db.sub_session("job").unwrap().unwrap().task, task);
    let (_, report) = job_report(&bot.db, "job", "fixed").unwrap().unwrap();
    assert_eq!(report.thread_id, "i-1", "its report goes to the issue");
}

#[test]
fn a_link_that_is_not_one_https_line_is_not_put_in_a_task() {
    for bad in [
        "javascript:alert(1)",
        "https://linear.app/a b",
        "https://linear.app/a\n/etc",
    ] {
        let bot = bot("now");
        let mut linked = event("e1", "i-1", "42", "x");
        linked.link = Some(bad.into());
        bot.source.push(linked);
        bot.poll();
        bot.deliver();
        let banner = bot.lead.written.borrow()[0].clone();
        let current = current_turn(&transcript_of(&[("user", &banner)], true));
        assert_eq!(
            job_task(origin(&bot.db, "lead", &current).as_ref(), "fix it"),
            "fix it",
            "{bad:?}"
        );
    }
}

#[test]
fn a_busy_bot_answers_two_threads_each_in_its_own() {
    let bot = bot("now");
    bot.lead.busy(true);
    bot.source.push(event("a", "thread-a", "42", "question A"));
    bot.source.push(event("b", "thread-b", "42", "question B"));
    assert_eq!(bot.poll().queued, 2);
    // Claude could take it as a steer, but a message from outside waits for its own turn.
    assert!(matches!(
        pass(&bot.db, &bot.lead, "lead", 0),
        Pass::Waiting(_)
    ));
    assert!(bot.lead.written.borrow().is_empty());
    bot.lead.busy(false);
    assert_eq!(bot.deliver(), 1, "one message per turn");
    bot.lead.busy(true);
    assert_eq!(bot.deliver(), 0);
    bot.lead.busy(false);
    answered_post(bot.end_turn("answer A"));
    assert_eq!(bot.deliver(), 1);
    answered_post(bot.end_turn("answer B"));
    assert_eq!(
        bot.posts(),
        vec![
            ("thread-a".to_string(), "answer A".to_string()),
            ("thread-b".into(), "answer B".into())
        ]
    );
    // Its end read again (a late duplicate turn end) posts nothing more.
    assert_eq!(bot.end_turn("answer B"), None);
    assert_eq!(bot.posts().len(), 2);
}

/// A message handed over whose turn the lead's whole transcript never shows, while the lead sits
/// idle: unresolved, a receipt for the person, and never sent again by Perch. The gate opens for the
/// next message, and the person's Deliver again queues it once more, once.
#[test]
fn an_unconfirmed_message_with_no_banner_is_unresolved_and_never_sent_again() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "hi"));
    bot.poll();
    let Pass::Sent { ids, .. } = pass(&bot.db, &bot.lead, "lead", 0) else {
        panic!("handed over");
    };
    bot.db
        .settle_mail(&ids, MailState::Unconfirmed, "no confirmation")
        .unwrap();
    let empty = NativeUiSnapshot::default();
    // Working, or not idle long enough, or the transcript may go further back: wait.
    for (idle, whole) in [
        (None, true),
        (Some(SETTLE_MS), true),
        (Some(UNSEEN_MS), false),
    ] {
        let settled = settle(&bot.db, &bot.bot, Some(&empty), idle, whole).unwrap();
        assert_eq!((settled.answered.len(), settled.unresolved), (0, 0));
        assert_eq!(settled.older, idle == Some(UNSEEN_MS) && !whole);
    }
    // Only a lead idle well after the handover, whose whole transcript lacks the banner, is unresolved.
    bot.db
        .execute_batch_for_test("UPDATE agent_mail SET updated_at = 0;");
    let settled = bot.settle(&empty, Some(UNSEEN_MS));
    assert_eq!((settled.answered.len(), settled.unresolved), (0, 1));
    let receipt = bot.db.bot_posts(&bot.bot.id, 10).unwrap().pop().unwrap();
    assert_eq!(
        (receipt.kind.as_str(), receipt.state.as_str()),
        ("delivery", "unresolved")
    );
    assert!(bot.source.posts().is_empty());
    assert_eq!(bot.deliver(), 0, "never sent again alone");
    assert_eq!(bot.settle(&empty, Some(UNSEEN_MS)).unresolved, 0);
    // The person's Deliver again: queued once more, under a new key, once.
    assert_eq!(
        act(&bot.db, &bot.bot.id, &receipt.id, "deliver_again", None).unwrap(),
        None
    );
    assert!(act(&bot.db, &bot.bot.id, &receipt.id, "deliver_again", None).is_err());
    assert_eq!(bot.poll().queued, 1);
    assert_eq!(bot.deliver(), 1);
    assert_eq!(bot.lead.written.borrow().len(), 2);
}

/// The core stopped after the lead's turn ended and before its reply was taken; the mail's
/// confirmation can also come after the turn ended. Either way the next look answers it once.
#[test]
fn a_turn_end_missed_by_a_restart_or_a_late_confirmation_is_still_answered() {
    let mut bot = bot("now");
    bot.source.push(event("a", "t-a", "42", "first"));
    bot.poll();
    assert_eq!(bot.deliver(), 1);
    // The turn ended while no core was watching.
    drop(bot.db);
    bot.db = HistoryDb::open(&bot.path).unwrap();
    bot.db.mark_delivering_mail_unconfirmed().unwrap();
    answered_post(bot.end_turn("answer A"));
    assert_eq!(bot.end_turn("answer A"), None, "once");

    bot.source.push(event("b", "t-b", "42", "second"));
    bot.poll();
    let Pass::Sent { ids, .. } = pass(&bot.db, &bot.lead, "lead", 0) else {
        panic!("handed over");
    };
    // Its turn ended, but the mail is still being confirmed: nothing is decided yet.
    assert_eq!(bot.end_turn("answer B"), None);
    bot.db.settle_mail(&ids, MailState::Delivered, "").unwrap();
    answered_post(bot.end_turn("answer B"));
    assert_eq!(
        bot.posts(),
        vec![
            ("t-a".to_string(), "answer A".to_string()),
            ("t-b".into(), "answer B".into())
        ]
    );
}

/// A slow turn for a message from outside that follows an ordinary one is answered from its own
/// turn when it ends, never marked empty while it runs or before the transcript shows it.
#[test]
fn a_slow_outside_turn_after_an_ordinary_one_is_answered_from_its_own_turn() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "slow question"));
    bot.poll();
    bot.deliver();
    let banner = bot.lead.written.borrow()[0].clone();
    let ordinary = [
        ("user", "the person asks"),
        ("assistant", "ordinary answer"),
    ];
    // The ordinary turn ended; the transcript does not show the banner yet; the lead looks idle.
    let before = transcript_of(&ordinary, false);
    for idle in [None, Some(SETTLE_MS), Some(UNSEEN_MS)] {
        let settled = bot.settle(&before, idle);
        assert_eq!((settled.answered.len(), settled.unresolved), (0, 0));
    }
    // The outside turn runs, however long the lead's state has looked idle.
    let mut running: Vec<(&str, &str)> = ordinary.to_vec();
    running.extend([("user", banner.as_str()), ("assistant", "working on it")]);
    for idle in [None, Some(UNSEEN_MS)] {
        assert!(bot
            .settle(&transcript_of(&running, true), idle)
            .answered
            .is_empty());
    }
    running.push(("assistant", "the slow answer"));
    let post = answered_post(
        bot.settle(&transcript_of(&running, false), Some(SETTLE_MS))
            .answered
            .into_iter()
            .next(),
    );
    assert_eq!(post.text, "the slow answer");
}

/// An ordinary turn that starts while the previous outside turn waits to be settled answers no
/// message: `perch reply` and a job started in it are not bound to the outside thread, which is
/// still answered from its own turn.
#[test]
fn an_ordinary_turn_during_an_outside_turns_settlement_answers_no_message() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "question"));
    bot.poll();
    bot.deliver();
    let banner = bot.lead.written.borrow()[0].clone();
    let snapshot = transcript_of(
        &[
            ("user", &banner),
            ("assistant", "the outside answer"),
            ("user", "the person asks something else"),
        ],
        true,
    );
    let current = current_turn(&snapshot);
    assert_eq!(current, Current::Ordinary);
    assert!(reply(&bot.db, "lead", &current, "leak", None, &files()).is_err());
    remember_job(&bot.db, origin(&bot.db, "lead", &current).as_ref(), "job");
    assert!(bot.db.bot_job("job").unwrap().is_none());
    // The outside turn ended (a later turn began), so it is answered whatever the lead does now.
    let post = answered_post(bot.settle(&snapshot, None).answered.into_iter().next());
    assert_eq!(post.text, "the outside answer");
    send(&bot.db, &bot.source, &post.id);
    assert_eq!(bot.posts(), vec![("t".into(), "the outside answer".into())]);
}

/// A finished turn longer than the transcript's default window: its banner is before the window,
/// so the reply is not judged from the window; read back, the turn's own final reply is posted.
#[tokio::test]
async fn a_turn_longer_than_the_window_is_read_back_before_it_is_judged() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "long job"));
    bot.poll();
    bot.deliver();
    let banner = bot.lead.written.borrow()[0].clone();
    let steps: Vec<String> = (0..300).map(|n| format!("step {n}")).collect();
    let mut whole: Vec<(&str, &str)> = vec![("user", "earlier"), ("user", &banner)];
    whole.extend(steps.iter().map(|step| ("assistant", step.as_str())));
    whole.push(("assistant", "the final reply"));
    let full = transcript_of(&whole, false);
    let mut window = full.clone();
    window.messages = window.messages.split_off(window.messages.len() - 128);
    window.truncated = true;
    let settled = settle(&bot.db, &bot.bot, Some(&window), Some(SETTLE_MS), false).unwrap();
    assert!(settled.older && settled.answered.is_empty() && settled.unresolved == 0);

    let paged = std::cell::Cell::new(false);
    let mail = bot.db.bot_events_in_state(&bot.bot.id, "queued").unwrap()[0]
        .mail_id
        .clone()
        .unwrap();
    let (snapshot, complete) = read_back(
        || {
            Some(if paged.get() {
                full.clone()
            } else {
                window.clone()
            })
        },
        || {
            paged.set(true);
            std::future::ready(crate::protocol::OlderPageOutcome::Applied)
        },
        |snapshot| turn_of(snapshot, &mail) == Turn::Absent,
    )
    .await;
    assert!(complete && paged.get());
    let snapshot = snapshot.unwrap();
    let post = answered_post(
        settle(
            &bot.db,
            &bot.bot,
            Some(&snapshot),
            Some(SETTLE_MS),
            complete,
        )
        .unwrap()
        .answered
        .into_iter()
        .next(),
    );
    assert_eq!(post.text, "the final reply");
}

#[test]
fn the_outbox_posts_what_was_edited_and_discard_posts_nothing() {
    let bot = bot("outbox");
    bot.source.push(event("a", "t-a", "42", "one"));
    bot.source.push(event("b", "t-b", "42", "two"));
    bot.poll();
    bot.deliver();
    let held = answered_post(bot.end_turn("draft one"));
    assert_eq!(held.state, "held");
    assert!(bot.source.posts().is_empty(), "held, not posted");
    assert!(act(&bot.db, &bot.bot.id, &held.id, "post", Some("  ")).is_err());
    let go = act(&bot.db, &bot.bot.id, &held.id, "post", Some("edited one"))
        .unwrap()
        .unwrap();
    send(&bot.db, &bot.source, &go);
    assert!(
        act(&bot.db, &bot.bot.id, &held.id, "discard_post", None).is_err(),
        "already answered"
    );

    bot.deliver();
    let second = answered_post(bot.end_turn("draft two"));
    assert_eq!(
        act(&bot.db, &bot.bot.id, &second.id, "discard_post", None).unwrap(),
        None
    );
    assert!(act(&bot.db, &bot.bot.id, &second.id, "post", None).is_err());
    assert_eq!(
        bot.posts(),
        vec![("t-a".to_string(), "edited one".to_string())]
    );
    assert_eq!(
        bot.db.bot_post(&second.id).unwrap().unwrap().state,
        "discarded"
    );
}

#[test]
fn a_post_that_times_out_shows_retry_and_is_not_sent_again_alone() {
    let path;
    {
        let bot = bot("now");
        path = bot.path.clone();
        bot.source.push(event("a", "t", "42", "hi"));
        bot.poll();
        bot.deliver();
        bot.source
            .outcome(Posted::Unknown("the source did not answer in time".into()));
        let post = answered_post(bot.end_turn("hello"));
        let row = bot.db.bot_post(&post.id).unwrap().unwrap();
        assert_eq!(row.state, "unconfirmed");
        assert!(row.reason.contains("in time"));
        // Nothing Perch does alone sends it again: another poll, another turn end, another send.
        bot.poll();
        bot.end_turn("hello");
        assert_eq!(send(&bot.db, &bot.source, &post.id), None);
        assert_eq!(bot.source.posts().len(), 1);
        // The person's Retry sends it once more, once.
        let again = act(&bot.db, &bot.bot.id, &post.id, "retry_post", None)
            .unwrap()
            .unwrap();
        assert_eq!(
            send(&bot.db, &bot.source, &again).as_deref(),
            Some("posted")
        );
        assert!(act(&bot.db, &bot.bot.id, &post.id, "retry_post", None).is_err());
        assert_eq!(bot.source.posts().len(), 2);
        // A post claimed when the core stopped is unconfirmed at the next start.
        bot.source.push(event("b", "t", "42", "again"));
        bot.poll();
        bot.deliver();
        let stuck = answered_post(
            bot.settle(&bot.answered("late"), Some(SETTLE_MS))
                .answered
                .into_iter()
                .next(),
        );
        assert!(bot
            .db
            .move_bot_post(&stuck.id, &["queued"], "posting", "", None)
            .unwrap());
    }
    let db = HistoryDb::open(&path).unwrap();
    assert_eq!(db.mark_posting_bot_posts_unconfirmed().unwrap(), 1);
}

/// The two steps a decision crosses fail halfway: the refusal note's insert, then the mail's link to
/// its event, then the reply's insert at the turn's end. Each failure leaves the event as it was with
/// nothing behind it (no decided event without its note, no mail the event does not name), and the
/// next attempt decides it once.
#[test]
fn a_decision_that_fails_halfway_leaves_the_event_as_it_was() {
    let bot = bot("now");
    bot.source.push(event("s", "dm", "666", "stranger"));
    bot.db.execute_batch_for_test(
        "CREATE TRIGGER fail_post BEFORE INSERT ON bot_posts BEGIN SELECT RAISE(ABORT, 'injected'); END;",
    );
    assert!(poll(&bot.db, &bot.bot, "fake", &bot.source).is_err());
    assert_eq!(
        bot.db
            .bot_events_in_state(&bot.bot.id, "new")
            .unwrap()
            .len(),
        1
    );
    assert!(bot.source.posts().is_empty());
    bot.db.execute_batch_for_test("DROP TRIGGER fail_post;");
    assert_eq!(bot.poll().refused.len(), 1);
    assert_eq!(bot.source.posts().len(), 1, "the note goes once");

    bot.source.push(event("a", "t", "42", "question"));
    bot.db.execute_batch_for_test(
        "CREATE TRIGGER fail_link BEFORE UPDATE OF mail_id ON bot_events WHEN NEW.mail_id IS NOT NULL
         BEGIN SELECT RAISE(ABORT, 'injected'); END;",
    );
    assert!(poll(&bot.db, &bot.bot, "fake", &bot.source).is_err());
    assert!(
        bot.db.queued_mail_for("lead").unwrap().is_empty(),
        "no mail without its event"
    );
    assert_eq!(bot.deliver(), 0);
    bot.db.execute_batch_for_test("DROP TRIGGER fail_link;");
    assert_eq!(bot.poll().queued, 1);
    assert_eq!(bot.deliver(), 1);

    bot.db.execute_batch_for_test(
        "CREATE TRIGGER fail_post BEFORE INSERT ON bot_posts BEGIN SELECT RAISE(ABORT, 'injected'); END;",
    );
    assert!(settle(
        &bot.db,
        &bot.bot,
        Some(&bot.answered("answer")),
        Some(SETTLE_MS),
        true
    )
    .is_err());
    assert_eq!(
        bot.db
            .bot_events_in_state(&bot.bot.id, "queued")
            .unwrap()
            .len(),
        1
    );
    bot.db.execute_batch_for_test("DROP TRIGGER fail_post;");
    answered_post(bot.end_turn("answer"));
    assert_eq!(bot.source.posts().len(), 2);
}

/// A card the lead made while answering thread A is approved while it answers B: the job takes A,
/// before it is launched, so a report that comes before Start returns goes to A. A card made in an
/// ordinary turn takes no thread. Once promoted (its lead let it go), a job posts nothing.
#[test]
fn a_job_follows_its_cards_thread_and_a_promoted_one_posts_nothing() {
    let bot = bot("now");
    let workspace = bot.db.list_workspaces("local", None).unwrap().remove(0);
    let reserve = |child: &str| {
        bot.db
            .reserve_sub_session(&crate::db::SubSessionSpec {
                child_session_id: child,
                parent_session_id: "lead",
                parent_incarnation: "run",
                workspace: &workspace,
                cwd: "/tmp/perch-bot-engine-nest",
                provider_id: "codex",
                model: None,
                spawn_key: child,
                task: "t",
            })
            .unwrap();
    };
    bot.source.push(event("a", "thread-a", "42", "A"));
    bot.source.push(event("b", "thread-b", "42", "B"));
    bot.poll();
    bot.deliver();
    let banner_a = bot.lead.written.borrow()[0].clone();
    remember_job(
        &bot.db,
        origin(
            &bot.db,
            "lead",
            &current_turn(&transcript_of(&[("user", &banner_a)], true)),
        )
        .as_ref(),
        "card-a",
    );
    remember_job(
        &bot.db,
        origin(&bot.db, "lead", &Current::Ordinary).as_ref(),
        "card-none",
    );
    answered_post(bot.end_turn("answer A"));
    assert_eq!(bot.deliver(), 1, "B is open now");
    let banner_b = bot.lead.written.borrow()[1].clone();
    let during_b = current_turn(&transcript_of(&[("user", &banner_b)], true));
    // Approved during B: the reservation takes the card's thread before the launch.
    for (card, child) in [("card-a", "job-a"), ("card-none", "job-none")] {
        bot.db.inherit_bot_job(card, child, "lead").unwrap();
        remember_job(&bot.db, origin(&bot.db, "lead", &during_b).as_ref(), child);
        reserve(child);
    }
    let (_, report) = job_report(&bot.db, "job-a", "done").unwrap().unwrap();
    assert_eq!(report.thread_id, "thread-a");
    assert!(job_report(&bot.db, "job-none", "done").unwrap().is_none());
    assert_eq!(
        reply(&bot.db, "job-none", &Current::Ordinary, "x", None, &files()).unwrap_err(),
        NOT_A_BOT
    );
    // Promoted: an ordinary session now, whose old mapping posts nothing.
    bot.db.detach_children("lead").unwrap();
    assert!(job_report(&bot.db, "job-a", "later").unwrap().is_none());
    assert_eq!(
        reply(
            &bot.db,
            "job-a",
            &Current::Ordinary,
            "later",
            None,
            &files()
        )
        .unwrap_err(),
        NOT_A_BOT
    );
}

/// A source whose fetch blocks while the person saves the bot without the sender.
struct SavedDuringFetch<'a> {
    inner: &'a FakeSource,
    db: &'a HistoryDb,
}

impl Source for SavedDuringFetch<'_> {
    fn fetch(&self, cursor: Option<&str>) -> Result<crate::bots::source::Fetched, String> {
        self.db
            .execute_batch_for_test("UPDATE bots SET allowlist = '[]';");
        self.inner.fetch(cursor)
    }
    fn post(&self, thread_id: &str, text: &str, file: Option<&std::path::Path>) -> Posted {
        self.inner.post(thread_id, text, file)
    }
    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        self.inner.refuse(thread_id, sender_id, note)
    }
}

/// A sender taken off the list while a fetch is blocked is refused, not queued; one taken off while
/// their message waits for the lead to go idle is withdrawn, at Save and again at the claim, so it
/// never reaches the agent.
#[test]
fn a_revoked_sender_never_reaches_the_agent() {
    let bot = bot("now");
    bot.source.push(event("a", "dm", "42", "during the fetch"));
    let blocked = SavedDuringFetch {
        inner: &bot.source,
        db: &bot.db,
    };
    let polled = poll(&bot.db, &bot.bot, "fake", &blocked).unwrap();
    assert_eq!((polled.queued, polled.refused.len()), (0, 1), "{polled:?}");

    // Allowed again; the lead is busy, so the message waits.
    let mut allowed = draft(&bot.bot.bot.project_id, "now");
    allowed.id = Some(bot.bot.id.clone());
    bot.db.save_bot(&allowed).unwrap();
    bot.lead.busy(true);
    bot.source.push(event("b", "dm", "42", "waits for idle"));
    bot.source.push(event("c", "dm", "42", "also waits"));
    assert_eq!(bot.poll().queued, 2);
    // Taken off again. Without the Save's withdrawal, the claim itself refuses it.
    let mut revoked = allowed.clone();
    revoked.allowlist.clear();
    bot.db.save_bot(&revoked).unwrap();
    bot.lead.busy(false);
    assert_eq!(bot.deliver(), 0, "the claim refuses it");
    assert!(bot.lead.written.borrow().is_empty());
    assert_eq!(
        bot.db.withdraw_revoked(&bot.bot.id).unwrap(),
        1,
        "the other waits too"
    );
    assert!(bot.db.queued_mail_for("lead").unwrap().is_empty());
    assert_eq!(
        bot.db
            .bot_events_in_state(&bot.bot.id, "revoked")
            .unwrap()
            .len(),
        2
    );
    assert_eq!(bot.deliver(), 0);
}

/// The chat shows an actionable post however many newer receipts came after it.
#[test]
fn an_old_post_that_waits_for_the_person_stays_shown() {
    let bot = bot("outbox");
    bot.source.push(event("a", "t", "42", "old question"));
    bot.poll();
    bot.deliver();
    let held = answered_post(bot.end_turn("held reply"));
    let event = bot
        .db
        .bot_event(held.event_row.as_deref().unwrap())
        .unwrap()
        .unwrap();
    for n in 0..60 {
        bot.db
            .add_bot_post(&NewBotPost {
                bot_id: &bot.bot.id,
                event: &event,
                kind: "refusal",
                text: &format!("note {n}"),
                file: None,
                state: "posted",
                reason: "",
            })
            .unwrap();
    }
    let shown = bot.db.bot_posts_shown(&bot.bot.id, POSTS_SHOWN).unwrap();
    assert_eq!(shown.len(), POSTS_SHOWN + 1);
    assert_eq!(shown[0].id, held.id, "oldest first, the held one kept");
    assert_eq!(shown.last().unwrap().text, "note 59");
}

/// Through the real boot: a post queued but never claimed when the core stopped is sent once; one
/// claimed then (`posting`) is unconfirmed and not sent.
#[tokio::test]
async fn at_boot_a_never_claimed_post_goes_once_and_a_claimed_one_waits_for_retry() {
    let root = std::env::temp_dir().join(format!("perch-bot-boot-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let (bot_id, queued, claimed) = {
        let db = HistoryDb::open(root.join("history.sqlite")).unwrap();
        let (project, _) = db
            .create_project("local", &root.to_string_lossy(), Some("nest"), None)
            .unwrap();
        let id = db.save_bot(&draft(&project.id, "now")).unwrap();
        db.record_bot_events(&id, "fake", &[event("a", "t", "42", "hi")], None)
            .unwrap();
        let event = db.bot_events_in_state(&id, "new").unwrap().remove(0);
        let post = |text: &str| {
            db.add_bot_post(&NewBotPost {
                bot_id: &id,
                event: &event,
                kind: "reply",
                text,
                file: None,
                state: "queued",
                reason: "",
            })
            .unwrap()
        };
        let (queued, claimed) = (post("never claimed"), post("claimed"));
        assert!(db
            .move_bot_post(&claimed.id, &["queued"], "posting", "", None)
            .unwrap());
        (id, queued.id, claimed.id)
    };
    let (_, db) = super::super::sub_sessions::tests::boot(&root).await;
    let state = |id: &str| db.bot_post(id).unwrap().unwrap().state;
    for _ in 0..500 {
        if !matches!(state(&queued).as_str(), "queued" | "posting") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert_eq!(state(&queued), "posted");
    assert_eq!(state(&claimed), "unconfirmed");
    let source = FakeSource::in_dir(crate::bots::source::fake_dir().unwrap().join(&bot_id));
    let texts: Vec<String> = source.posts().into_iter().map(|post| post.text).collect();
    assert_eq!(texts, vec!["never claimed".to_string()]);
    let _ = std::fs::remove_dir_all(&root);
}

/// A file is copied, bounded, when the reply is submitted: replacing the original after Hold, or
/// before a Retry, changes nothing that is posted, and a file past the cap is refused at once.
#[test]
fn a_held_or_retried_file_posts_the_bytes_checked_at_submission() {
    let bot = bot("outbox");
    bot.source.push(event("a", "t", "42", "send the log"));
    bot.poll();
    bot.deliver();
    let banner = bot.lead.written.borrow()[0].clone();
    let current = current_turn(&transcript_of(&[("user", &banner)], true));
    let dir = files();
    std::fs::create_dir_all(&dir).unwrap();
    let original = dir.join("build.log");
    std::fs::write(&original, "checked bytes").unwrap();
    let store = dir.join("store");
    let (_, held) = reply(
        &bot.db,
        "lead",
        &current,
        "the log",
        Some(&original.to_string_lossy()),
        &store,
    )
    .unwrap();
    assert_eq!(held.state, "held");
    let staged = held.file.clone().unwrap();
    assert!(staged.starts_with(&*store.to_string_lossy()), "{staged}");
    std::fs::write(&original, "replaced after Hold").unwrap();
    bot.source
        .outcome(Posted::Failed("the source refused".into()));
    let go = act(&bot.db, &bot.bot.id, &held.id, "post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &bot.source, &go).as_deref(), Some("failed"));
    std::fs::write(&original, "replaced before Retry").unwrap();
    let again = act(&bot.db, &bot.bot.id, &held.id, "retry_post", None)
        .unwrap()
        .unwrap();
    assert_eq!(
        send(&bot.db, &bot.source, &again).as_deref(),
        Some("posted")
    );
    let posted = bot.source.posts();
    assert_eq!(posted.len(), 1);
    assert_eq!(posted[0].file_text.as_deref(), Some("checked bytes"));

    let big = dir.join("big.bin");
    std::fs::File::create(&big)
        .unwrap()
        .set_len(MAX_FILE_BYTES + 1)
        .unwrap();
    let refused = reply(
        &bot.db,
        "lead",
        &current,
        "too big",
        Some(&big.to_string_lossy()),
        &store,
    )
    .unwrap_err();
    assert!(refused.contains("20 MiB"), "{refused}");
    let _ = std::fs::remove_dir_all(&dir);
}

/// Deleting a stopped lead returns only the messages it certainly never got: an untouched one is
/// new again for the next lead; one it may have read is unresolved, never sent again.
#[test]
fn deleting_a_lead_returns_only_what_certainly_never_reached_it() {
    let bot = bot("now");
    bot.source
        .push(event("a", "t-a", "42", "may have been read"));
    bot.source
        .push(event("b", "t-b", "42", "never handed over"));
    assert_eq!(bot.poll().queued, 2);
    assert_eq!(bot.deliver(), 1, "a is open, b waits behind it");
    bot.db.delete_session("lead").unwrap();
    let new = bot.db.bot_events_in_state(&bot.bot.id, "new").unwrap();
    assert_eq!(
        new.iter()
            .map(|e| e.event.event_id.as_str())
            .collect::<Vec<_>>(),
        vec!["b"]
    );
    let settled = settle(&bot.db, &bot.bot, None, None, false).unwrap();
    assert_eq!(settled.unresolved, 1, "a: its lead is gone");
    // A new lead gets b once, and never a.
    let workspace = bot.db.list_workspaces("local", None).unwrap().remove(0);
    bot.db
        .create_session_in_workspace("lead2", &workspace, "/tmp/perch-bot-engine-nest")
        .unwrap();
    bot.db.set_cli_provider("lead2", "claude").unwrap();
    bot.db
        .issue_in_current_run(&AgentKey::new(&workspace.id, "lead2", "claude").unwrap())
        .unwrap();
    bot.db.set_bot_lead(&bot.bot.id, Some("lead2")).unwrap();
    let bot2 = bot.db.bot(&bot.bot.id).unwrap().unwrap();
    assert_eq!(poll(&bot.db, &bot2, "fake", &bot.source).unwrap().queued, 1);
    let queued = bot.db.queued_mail_for("lead2").unwrap();
    assert_eq!(queued.len(), 1);
    assert!(queued[0].body.contains("never handed over"));
}

/// A source that says which fetches the engine told it were kept.
struct Keeping {
    source: FakeSource,
    kept: std::sync::Mutex<Vec<Option<String>>>,
}

impl Source for Keeping {
    fn fetch(&self, cursor: Option<&str>) -> Result<crate::bots::source::Fetched, String> {
        self.source.fetch(cursor)
    }
    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.source.post(thread_id, text, file)
    }
    fn refuse(&self, thread_id: &str, sender_id: &str, note: &str) -> Posted {
        self.source.refuse(thread_id, sender_id, note)
    }
    fn kept(&self, cursor: Option<&str>) {
        self.kept.lock().unwrap().push(cursor.map(str::to_string));
    }
}

#[test]
fn a_source_hears_a_fetch_was_kept_only_once_it_is_committed() {
    let bot = bot("now");
    let source = Keeping {
        source: FakeSource::new(),
        kept: Default::default(),
    };
    source.source.push(event("e1", "t1", "42", "first"));
    // The commit fails after the fetch: the cursor cannot be written.
    let other = rusqlite::Connection::open(&bot.path).unwrap();
    other
        .execute_batch(
            "CREATE TRIGGER no_cursor BEFORE INSERT ON bot_cursors BEGIN SELECT RAISE(ABORT, 'disk full'); END;",
        )
        .unwrap();
    assert!(poll(&bot.db, &bot.bot, "fake", &source).is_err());
    assert!(source.kept.lock().unwrap().is_empty(), "nothing is let go");
    assert!(bot
        .db
        .bot_events_in_state(&bot.bot.id, "new")
        .unwrap()
        .is_empty());

    other.execute_batch("DROP TRIGGER no_cursor;").unwrap();
    source.source.push(event("e2", "t1", "42", "second"));
    let polled = poll(&bot.db, &bot.bot, "fake", &source).unwrap();
    assert_eq!(
        polled.fresh, 2,
        "the first is offered again with the newer one"
    );
    assert_eq!(*source.kept.lock().unwrap(), [Some("2".to_string())]);
}

/// A post queued, held or retried goes only while its source is still the bot's and that source's token
/// is set; otherwise it is failed with the reason and nothing is sent. A schedule's reply checks the
/// source it posts to.
#[test]
fn a_post_goes_only_while_its_source_is_on_the_bot_and_its_token_is_set() {
    let bot = bot("outbox");
    bot.source.push(event("a", "t", "42", "question"));
    bot.poll();
    bot.deliver();
    let held = answered_post(bot.end_turn("held reply"));
    assert_eq!(held.state, "held");
    // The fake source is taken off while the reply waits in the outbox.
    let mut without = draft(&bot.bot.bot.project_id, "outbox");
    without.id = Some(bot.bot.id.clone());
    without.sources.clear();
    without.allowlist.clear();
    bot.db.save_bot(&without).unwrap();
    let go = act(&bot.db, &bot.bot.id, &held.id, "post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &bot.source, &go).as_deref(), Some("failed"));
    let failed = bot.db.bot_post(&held.id).unwrap().unwrap();
    assert!(
        failed.reason.contains("no longer has its fake source"),
        "{}",
        failed.reason
    );
    assert!(bot.source.posts().is_empty(), "nothing was sent");

    // A schedule's reply to Telegram, whose token is not set: failed; once set, its Retry goes.
    let mut scheduled = draft(&bot.bot.bot.project_id, "now");
    scheduled.id = Some(bot.bot.id.clone());
    scheduled.allowlist.clear();
    scheduled.sources = vec![
        BotSource {
            kind: "schedule".into(),
            config: None,
        },
        BotSource {
            kind: "telegram".into(),
            config: None,
        },
    ];
    bot.db
        .save_bot(&crate::bots::validate(scheduled).unwrap())
        .unwrap();
    bot.db
        .record_bot_events(
            &bot.bot.id,
            "schedule",
            &[event("s1@x", "telegram:42", "s1", "digest")],
            None,
        )
        .unwrap();
    let run = bot
        .db
        .bot_events_in_state(&bot.bot.id, "new")
        .unwrap()
        .remove(0);
    let reply = bot
        .db
        .add_bot_post(&NewBotPost {
            bot_id: &bot.bot.id,
            event: &run,
            kind: "reply",
            text: "the digest",
            file: None,
            state: "queued",
            reason: "",
        })
        .unwrap();
    assert_eq!(
        send(&bot.db, &bot.source, &reply.id).as_deref(),
        Some("failed")
    );
    let unset = bot.db.bot_post(&reply.id).unwrap().unwrap();
    assert!(
        unset.reason.contains("telegram token is not set"),
        "{}",
        unset.reason
    );
    assert!(bot.source.posts().is_empty());
    bot.db
        .set_bot_secret_flag(&bot.bot.id, "telegram", "botToken", true)
        .unwrap();
    let again = act(&bot.db, &bot.bot.id, &reply.id, "retry_post", None)
        .unwrap()
        .unwrap();
    assert_eq!(
        send(&bot.db, &bot.source, &again).as_deref(),
        Some("posted")
    );
    assert_eq!(
        bot.posts(),
        [("telegram:42".to_string(), "the digest".to_string())]
    );
}

/// A source that posts in parts, scripted, and says from which part each attempt began.
struct InParts {
    outcomes: std::sync::Mutex<std::collections::VecDeque<(Posted, usize)>>,
    began: std::sync::Mutex<Vec<usize>>,
}

impl Source for InParts {
    fn fetch(&self, _: Option<&str>) -> Result<crate::bots::source::Fetched, String> {
        Ok(Default::default())
    }
    fn post(&self, thread_id: &str, text: &str, file: Option<&Path>) -> Posted {
        self.post_from(thread_id, text, file, 0).0
    }
    fn refuse(&self, _: &str, _: &str, _: &str) -> Posted {
        Posted::Failed("no".into())
    }
    fn post_from(&self, _: &str, _: &str, _: Option<&Path>, sent: usize) -> (Posted, usize) {
        self.began.lock().unwrap().push(sent);
        self.outcomes.lock().unwrap().pop_front().unwrap()
    }
}

/// A reply that stopped partway keeps how many parts went; its Retry begins at the first part not sent.
#[test]
fn a_retry_sends_only_the_parts_a_post_did_not_send() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "long question"));
    bot.poll();
    bot.deliver();
    let post = answered_post(
        bot.settle(&bot.answered("a long reply"), Some(SETTLE_MS))
            .answered
            .into_iter()
            .next(),
    );
    let source = InParts {
        outcomes: std::sync::Mutex::new(
            [
                (
                    Posted::Unknown("took 1 of 3 parts, then a timeout".into()),
                    1,
                ),
                (Posted::Posted, 3),
            ]
            .into(),
        ),
        began: Default::default(),
    };
    assert_eq!(
        send(&bot.db, &source, &post.id).as_deref(),
        Some("unconfirmed")
    );
    assert_eq!(bot.db.bot_post(&post.id).unwrap().unwrap().parts_sent, 1);
    let retry = act(&bot.db, &bot.bot.id, &post.id, "retry_post", None)
        .unwrap()
        .unwrap();
    assert_eq!(send(&bot.db, &source, &retry).as_deref(), Some("posted"));
    assert_eq!(*source.began.lock().unwrap(), [0, 1]);
    assert_eq!(bot.db.bot_post(&post.id).unwrap().unwrap().parts_sent, 3);
}

/// A kept connector that says when it was closed and on which thread it was dropped.
struct Kept {
    closed: std::sync::atomic::AtomicBool,
    dropped: std::sync::mpsc::Sender<std::thread::ThreadId>,
}

impl Source for Kept {
    fn fetch(&self, _: Option<&str>) -> Result<crate::bots::source::Fetched, String> {
        Ok(Default::default())
    }
    fn post(&self, _: &str, _: &str, _: Option<&Path>) -> Posted {
        Posted::Posted
    }
    fn refuse(&self, _: &str, _: &str, _: &str) -> Posted {
        Posted::Posted
    }
    fn close(&self) {
        self.closed.store(true, std::sync::atomic::Ordering::SeqCst);
    }
}

impl Drop for Kept {
    fn drop(&mut self) {
        let _ = self.dropped.send(std::thread::current().id());
    }
}

/// Retiring a bot's connector (a token changed or cleared, a source taken off) closes it and forgets it,
/// and a deleted bot's go all at once; another bot's stay. The last of each is dropped off the thread
/// that retired it, so a reqwest blocking client inside never drops on an async worker.
#[test]
fn a_retired_connector_is_closed_forgotten_and_dropped_off_the_retiring_thread() {
    let map: Mutex<HashMap<String, Arc<dyn Source>>> = Mutex::default();
    let generations: Mutex<HashMap<String, u64>> = Mutex::default();
    let (tx, rx) = std::sync::mpsc::channel();
    let kept = |key: &str| -> Arc<Kept> {
        let source = Arc::new(Kept {
            closed: Default::default(),
            dropped: tx.clone(),
        });
        map.lock().unwrap().insert(key.into(), source.clone());
        source
    };
    let telegram = Arc::downgrade(&kept("b1/telegram"));
    let fake = kept("b1/fake");
    let other = kept("b2/fake");
    let closed = |source: &Arc<Kept>| source.closed.load(std::sync::atomic::Ordering::SeqCst);
    // Retired from inside an async runtime, as a worker of the core would be.
    let runtime = tokio::runtime::Builder::new_current_thread()
        .build()
        .unwrap();
    runtime.block_on(async { retire_in(&map, &generations, "b1", Some("telegram")) });
    let here = std::thread::current().id();
    let at = rx
        .recv_timeout(std::time::Duration::from_secs(5))
        .expect("dropped");
    assert_ne!(at, here, "dropped on a thread of its own");
    assert!(telegram.upgrade().is_none());
    assert!(!map.lock().unwrap().contains_key("b1/telegram"));
    assert!(!closed(&fake) && map.lock().unwrap().contains_key("b1/fake"));
    // Its generation moved on, so nothing the retired one still does is kept; the others' did not.
    let generation = |key: &str| generation_of(&generations, key);
    assert_eq!((generation("b1/telegram"), generation("b1/fake")), (1, 0));

    retire_in(&map, &generations, "b1", None);
    assert!(closed(&fake), "a deleted bot's connectors are all closed");
    assert!(!closed(&other));
    assert_eq!(
        (
            generation("b1/telegram"),
            generation("b1/fake"),
            generation("b1/linear")
        ),
        (2, 1, 1),
        "a deleted bot's every source moves on, made or not"
    );
    assert_eq!(generation("b2/fake"), 0);
    assert_eq!(
        map.lock().unwrap().keys().cloned().collect::<Vec<_>>(),
        ["b2/fake"]
    );
}

/// A connector retired between a poll's commit and its refusal decides nothing: the stranger's event waits
/// undecided, and the connector made after refuses it once. No refusal is left queued with no one to send it.
#[test]
fn a_refusal_whose_connector_is_retired_after_the_commit_is_never_left_queued() {
    let bot = bot("now");
    bot.source.push(event("e1", "dm-666", "666", "hello?"));
    let asked = std::sync::atomic::AtomicUsize::new(0);
    // Current for the fetch's commit, retired for everything after it.
    let retired_after_commit = Fence {
        lock: None,
        current: Box::new(|| asked.fetch_add(1, std::sync::atomic::Ordering::SeqCst) == 0),
    };
    let polled = poll_in(
        &bot.db,
        &bot.bot,
        "fake",
        &bot.source,
        &retired_after_commit,
    )
    .unwrap();
    assert_eq!((polled.fresh, polled.refused.len()), (1, 0));
    assert!(
        bot.db.queued_bot_posts().unwrap().is_empty(),
        "no refusal left queued"
    );
    assert!(bot.db.bot_posts(&bot.bot.id, 10).unwrap().is_empty());
    assert_eq!(
        bot.db
            .bot_events_in_state(&bot.bot.id, "new")
            .unwrap()
            .len(),
        1,
        "undecided, for the next connector"
    );
    assert!(bot.source.posts().is_empty());

    assert_eq!(bot.poll().refused.len(), 1);
    let rows = bot.db.bot_posts(&bot.bot.id, 10).unwrap();
    assert_eq!(
        rows.iter()
            .map(|row| (row.kind.as_str(), row.state.as_str()))
            .collect::<Vec<_>>(),
        [("refusal", "posted")]
    );
    assert_eq!(bot.source.posts().len(), 1, "the note goes once");
}

/// A transcript read back across a conversation reset (another provider session on the next page) answers
/// nothing: neither page is a turn of the other's transcript.
#[tokio::test]
async fn a_read_back_across_a_conversation_reset_answers_nothing() {
    use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
    let pages = [
        NativeUiSnapshot {
            provider_session_id: "conversation-1".into(),
            truncated: true,
            ..Default::default()
        },
        NativeUiSnapshot {
            provider_session_id: "conversation-2".into(),
            ..Default::default()
        },
    ];
    let shown = AtomicUsize::new(0);
    let read = read_back(
        || pages.get(shown.load(SeqCst)).cloned(),
        || {
            shown.store(1, SeqCst);
            async { crate::protocol::OlderPageOutcome::Applied }
        },
        |_| true,
    )
    .await;
    assert!(read.0.is_none() && !read.1, "{read:?}");
}
