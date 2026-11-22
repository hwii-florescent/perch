//! The engine with the fake source and a world with nothing real behind it: no terminal, no agent.
use super::super::agent_mail::{pass, Delivery, Pass, World};
use super::*;
use crate::agent_fleet::AgentKey;
use crate::agent_mail::{Handoff, Live, MailState, TargetFacts, Wait};
use crate::bots::source::{Event, FakeSource, Posted};
use crate::protocol::{BotAllowEntry, BotDraft, BotSource, NativeUiMessage, NativeUiSnapshot};
use std::cell::RefCell;
use tokio::sync::oneshot;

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

fn draft(project: &str, posting: &str) -> BotDraft {
    crate::bots::validate(BotDraft {
        id: None,
        name: "Triage".into(),
        project_id: project.into(),
        agent: "claude".into(),
        model: None,
        effort: None,
        instructions_file: None,
        approval: None,
        posting: Some(posting.into()),
        allowlist: vec![BotAllowEntry {
            source: "fake".into(),
            user_id: "42".into(),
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

    /// End the lead's turn as it answered with `reply`, and post what is to go now.
    fn end_turn(&self, reply: &str) -> TurnEnd {
        let ended = turn_ended(&self.db, &self.bot, Some(&self.answered(reply)), false).unwrap();
        if let TurnEnd::Answered(post) = &ended {
            send(&self.db, &self.source, &post.id);
        }
        ended
    }

    fn posts(&self) -> Vec<(String, String)> {
        self.source
            .posts()
            .into_iter()
            .map(|post| (post.thread_id, post.text))
            .collect()
    }
}

fn answered_post(ended: TurnEnd) -> BotPostRow {
    match ended {
        TurnEnd::Answered(post) => *post,
        other => panic!("expected an answer, got {other:?}"),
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
    remember_job(&bot.db, "lead", "job");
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
    remember_job(&bot.db, "other", "stray");
    for session in ["other", "stray", "nobody"] {
        let refused = reply(&bot.db, session, "hello", None).unwrap_err();
        assert_eq!(refused, NOT_A_BOT, "{session}");
    }
    assert!(bot.source.posts().is_empty());
    let (_, from_lead) = reply(&bot.db, "lead", "on it", None).unwrap();
    let (_, from_job) = reply(&bot.db, "job", "found it", None).unwrap();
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
        job_task(&bot.db, "lead", "fix it"),
        "fix it",
        "no message is open yet"
    );
    bot.poll();
    bot.deliver();
    // The lead asks for a job without the URL; the job is given it, once.
    let task = job_task(&bot.db, "lead", "fix the build");
    assert_eq!(task, format!("fix the build\n\n{link}"));
    assert_eq!(job_task(&bot.db, "lead", &task), task);
    assert_eq!(job_task(&bot.db, "nobody", "x"), "x", "not a bot's lead");

    remember_job(&bot.db, "lead", "job");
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
        assert_eq!(job_task(&bot.db, "lead", "fix it"), "fix it", "{bad:?}");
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
    assert_eq!(bot.end_turn("answer B"), TurnEnd::Nothing);
    assert_eq!(bot.posts().len(), 2);
}

#[test]
fn a_turn_the_transcript_does_not_show_yet_is_waited_for_then_said_to_have_no_reply() {
    let bot = bot("now");
    bot.source.push(event("a", "t", "42", "hi"));
    bot.poll();
    bot.deliver();
    let empty = NativeUiSnapshot::default();
    assert_eq!(
        turn_ended(&bot.db, &bot.bot, Some(&empty), false).unwrap(),
        TurnEnd::NotYet
    );
    let post = answered_post(turn_ended(&bot.db, &bot.bot, Some(&empty), true).unwrap());
    assert_eq!(post.state, "empty");
    assert!(bot.source.posts().is_empty());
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
        let ended = turn_ended(&bot.db, &bot.bot, Some(&bot.answered("late")), false).unwrap();
        let stuck = answered_post(ended);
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
    assert!(turn_ended(&bot.db, &bot.bot, Some(&bot.answered("answer")), false).is_err());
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
