//! The engine in a booted core: connectors retired while they work, a restart between a post's parts,
//! polls on their own cadence, problems published as they change, and a job's message resolved from a
//! transcript read back to its turn's start.
use super::*;
use crate::bots::source::Fetched;
use crate::server::bots;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};
use std::sync::Condvar;
use std::time::{Duration, Instant};

/// Where a paused source waits until the test lets it go on.
#[derive(Default)]
struct Gate {
    state: Mutex<(bool, bool)>,
    changed: Condvar,
}

impl Gate {
    /// Say it got here, then wait until opened.
    fn pass(&self) {
        let mut state = self.state.lock().unwrap();
        state.0 = true;
        self.changed.notify_all();
        while !state.1 {
            state = self.changed.wait(state).unwrap();
        }
    }

    fn reached(&self) -> bool {
        let state = self.state.lock().unwrap();
        let (state, _) = self
            .changed
            .wait_timeout_while(state, Duration::from_secs(20), |state| !state.0)
            .unwrap();
        state.0
    }

    fn open(&self) {
        self.state.lock().unwrap().1 = true;
        self.changed.notify_all();
    }
}

/// A connector that keeps the close contract (no request after `close`) and can wait at its gate: inside
/// a fetch (`pause_fetch`), or between the parts of a post. Every network request it makes is in
/// `requests`.
#[derive(Default)]
struct Paused {
    gate: Gate,
    pause_fetch: bool,
    /// The events a fetch finds.
    events: Vec<Event>,
    parts: usize,
    closed: AtomicBool,
    kept: AtomicBool,
    fetches: AtomicUsize,
    problem: Mutex<Option<String>>,
    requests: Mutex<Vec<String>>,
    /// The part a post started from.
    started_at: Mutex<Vec<usize>>,
}

impl Paused {
    fn requests(&self) -> Vec<String> {
        self.requests.lock().unwrap().clone()
    }
}

impl Source for Paused {
    fn fetch(&self, _: Option<&str>) -> Result<Fetched, String> {
        if self.closed.load(SeqCst) {
            return Err("closed".into());
        }
        self.fetches.fetch_add(1, SeqCst);
        if self.pause_fetch {
            // The request is in flight.
            self.gate.pass();
        }
        Ok(Fetched {
            events: self.events.clone(),
            cursor: Some("after-e1".into()),
        })
    }
    fn post(&self, thread_id: &str, text: &str, file: Option<&std::path::Path>) -> Posted {
        self.post_reporting(thread_id, text, file, 0, &|_| true).0
    }
    fn refuse(&self, _: &str, _: &str, _: &str) -> Posted {
        Posted::Failed("not in this test".into())
    }
    fn post_reporting(
        &self,
        _: &str,
        _: &str,
        _: Option<&std::path::Path>,
        sent: usize,
        confirmed: &dyn Fn(usize) -> bool,
    ) -> (Posted, usize) {
        self.started_at.lock().unwrap().push(sent);
        let mut confirmed_parts = sent;
        for part in sent..self.parts {
            if part > sent {
                // Pacing between parts.
                self.gate.pass();
            }
            if self.closed.load(SeqCst) {
                return (
                    Posted::Failed("closed before the next part".into()),
                    confirmed_parts,
                );
            }
            self.requests
                .lock()
                .unwrap()
                .push(format!("part {}", part + 1));
            confirmed_parts = part + 1;
            if !confirmed(confirmed_parts) && confirmed_parts < self.parts {
                return (Posted::Unknown("not kept".into()), confirmed_parts);
            }
        }
        (Posted::Posted, confirmed_parts)
    }
    fn problem(&self) -> Option<String> {
        self.problem.lock().unwrap().clone()
    }
    fn kept(&self, _: Option<&str>) {
        self.kept.store(true, SeqCst);
    }
    fn close(&self) {
        self.closed.store(true, SeqCst);
    }
}

/// Opens the gate however the test ends, so no blocking thread is left waiting.
struct Opens(Arc<Paused>);

impl Drop for Opens {
    fn drop(&mut self) {
        self.0.gate.open();
    }
}

/// `Opens` for a source the test only borrows.
struct OpensRef<'a>(&'a Paused);

impl Drop for OpensRef<'_> {
    fn drop(&mut self) {
        self.0.close();
        self.0.gate.open();
    }
}

struct Core {
    app: AppState,
    root: std::path::PathBuf,
    nest: String,
    project: String,
    workspace: crate::db::WorkspaceRow,
}

impl Drop for Core {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

async fn core() -> Core {
    let root = std::env::temp_dir().join(format!("perch-bot-live-{}", Uuid::new_v4()));
    let nest = root.join("nest");
    std::fs::create_dir_all(&nest).unwrap();
    // A bot's default Project is a Git repository, where its jobs run.
    assert!(std::process::Command::new("git")
        .args(["init", "-q"])
        .current_dir(&nest)
        .status()
        .unwrap()
        .success());
    let local_ui = crate::local_ui::LocalUi::in_process();
    let (address, db) = crate::server::sub_sessions::tests::boot_with(&root, local_ui).await;
    let (project, workspace) = db
        .create_project("local", &nest.to_string_lossy(), Some("nest"), None)
        .unwrap();
    Core {
        app: crate::server::booted_state(address),
        root,
        nest: nest.to_string_lossy().into_owned(),
        project: project.id,
        workspace,
    }
}

async fn blocking<R: Send + 'static>(work: impl FnOnce() -> R + Send + 'static) -> R {
    tokio::task::spawn_blocking(work).await.unwrap()
}

fn draft_of(project: &str, id: Option<&str>, kinds: &[&str]) -> BotDraft {
    BotDraft {
        id: id.map(str::to_string),
        name: "Triage".into(),
        project_id: project.into(),
        agent: "claude".into(),
        model: None,
        effort: None,
        approval: None,
        posting: None,
        instructions_file: None,
        allowlist: kinds
            .iter()
            .map(|kind| BotAllowEntry {
                source: kind.to_string(),
                user_id: "42".into(),
                name: None,
            })
            .collect(),
        sources: kinds
            .iter()
            .map(|kind| BotSource {
                kind: kind.to_string(),
                config: None,
            })
            .collect(),
    }
}

impl Core {
    async fn save(&self, id: Option<&str>, kinds: &[&str]) -> String {
        let (app, draft) = (self.app.clone(), draft_of(&self.project, id, kinds));
        blocking(move || bots::save(&app, draft)).await.unwrap()
    }

    /// Put `source` where the core keeps `id`'s connector of `kind`.
    fn plant(&self, id: &str, kind: &str, source: &Arc<Paused>) {
        self.app
            .bot_sources
            .lock()
            .unwrap()
            .insert(format!("{id}/{kind}"), source.clone());
    }

    /// A token in the store and its flag, written as `set_secret` would but without retiring the
    /// planted connector.
    fn token(&self, id: &str) {
        self.app
            .secrets
            .set(
                &crate::secrets::account(id, "telegram", "botToken"),
                "123:made-up",
            )
            .unwrap();
        self.app
            .db
            .set_bot_secret_flag(id, "telegram", "botToken", true)
            .unwrap();
    }

    /// Wait until no poll of `id`'s `kind` runs.
    async fn polled(&self, id: &str, kind: &str) {
        let key = format!("poll/{id}/{kind}");
        let until = Instant::now() + Duration::from_secs(20);
        while self.app.bot_rounds.lock().unwrap().contains(&key) {
            assert!(Instant::now() < until, "the poll never ended");
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }
}

/// The three ways a configuration writer retires a bot's Telegram connector.
#[derive(Debug, Clone, Copy)]
enum Writer {
    Clear,
    RemoveAndAdd,
    Delete,
}

async fn write(core: &Core, id: &str, writer: Writer) {
    let (app, id) = (core.app.clone(), id.to_string());
    match writer {
        Writer::Clear => {
            blocking(move || bots::set_secret(&app, &id, "telegram", "botToken", None))
                .await
                .unwrap();
        }
        Writer::RemoveAndAdd => {
            core.save(Some(&id), &[]).await;
            core.save(Some(&id), &["telegram"]).await;
        }
        Writer::Delete => blocking(move || bots::delete(&app, &id, false, None))
            .await
            .unwrap(),
    }
}

/// A fetch in flight while its token is cleared, its source taken off and added again, or its bot deleted
/// keeps nothing: no event, no cursor, and the connector is not told its events were kept. The writer does
/// not wait for the fetch.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_fetch_across_a_clear_a_removal_or_a_delete_commits_nothing() {
    let core = core().await;
    for writer in [Writer::Clear, Writer::RemoveAndAdd, Writer::Delete] {
        let id = core.save(None, &["telegram"]).await;
        let paused = Arc::new(Paused {
            pause_fetch: true,
            events: vec![super::event("e1", "t", "42", "hi")],
            ..Default::default()
        });
        let _opens = Opens(paused.clone());
        core.plant(&id, "telegram", &paused);
        core.token(&id);
        round(&core.app).await;
        let gate = paused.clone();
        assert!(blocking(move || gate.gate.reached()).await, "{writer:?}");
        tokio::time::timeout(Duration::from_secs(20), write(&core, &id, writer))
            .await
            .unwrap_or_else(|_| panic!("{writer:?}: the writer waited for the fetch"));
        assert!(paused.closed.load(SeqCst), "{writer:?}: retired and closed");
        paused.gate.open();
        core.polled(&id, "telegram").await;
        assert!(!paused.kept.load(SeqCst), "{writer:?}");
        assert_eq!(
            core.app.db.bot_cursor(&id, "telegram").unwrap(),
            None,
            "{writer:?}"
        );
        assert!(
            core.app
                .db
                .bot_events_in_state(&id, "new")
                .unwrap()
                .is_empty(),
            "{writer:?}"
        );
        assert_eq!(paused.fetches.load(SeqCst), 1, "{writer:?}");
    }
}

/// A queued reply of the bot's, made the way `settle` makes one.
fn queued_reply(app: &AppState, id: &str) -> String {
    app.db
        .record_bot_events(id, "telegram", &[super::event("e1", "t", "42", "hi")], None)
        .unwrap();
    let event = app.db.bot_events_in_state(id, "new").unwrap().remove(0);
    app.db
        .add_bot_post(&crate::db::NewBotPost {
            bot_id: id,
            event: &event,
            kind: "reply",
            text: "a reply long enough for two parts",
            file: None,
            state: "queued",
            reason: "",
        })
        .unwrap()
        .id
}

/// A reply in two parts, paused after the first is confirmed, while its token is cleared, its source taken
/// off and added again, or its bot deleted: the first part's count is kept as it was confirmed, the
/// retired connector is closed and sends no second part, and the post is not recast as never sent.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_multipart_send_across_a_clear_a_removal_or_a_delete_sends_no_more() {
    let core = core().await;
    for writer in [Writer::Clear, Writer::RemoveAndAdd, Writer::Delete] {
        let id = core.save(None, &["telegram"]).await;
        let paused = Arc::new(Paused {
            parts: 2,
            ..Default::default()
        });
        let _opens = Opens(paused.clone());
        core.plant(&id, "telegram", &paused);
        core.token(&id);
        let post = queued_reply(&core.app, &id);
        let (app, bot, post_id) = (
            core.app.clone(),
            core.app.db.bot(&id).unwrap().unwrap(),
            post.clone(),
        );
        let sending = tokio::task::spawn_blocking(move || send_now(&app, &bot, &post_id));
        let gate = paused.clone();
        assert!(blocking(move || gate.gate.reached()).await, "{writer:?}");
        let held = core.app.db.bot_post(&post).unwrap().unwrap();
        assert_eq!(
            (held.state.as_str(), held.parts_sent),
            ("posting", 1),
            "{writer:?}: the first part is kept as it is confirmed"
        );
        write(&core, &id, writer).await;
        paused.gate.open();
        sending.await.unwrap();
        assert_eq!(paused.requests(), ["part 1"], "{writer:?}");
        if let Some(after) = core.app.db.bot_post(&post).unwrap() {
            assert_eq!(
                (after.state.as_str(), after.parts_sent),
                ("failed", 1),
                "{writer:?}: the rest is certainly not sent; Retry goes on from part 2"
            );
        }
    }
}

/// A token changed between finding a connector and claiming a post with it: the retired one claims nothing
/// and sends nothing; the post stays queued and goes through the connector made for the new token.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_post_is_never_claimed_through_a_connector_retired_before_the_claim() {
    let core = core().await;
    let id = core.save(None, &["telegram"]).await;
    let old = Arc::new(Paused {
        parts: 1,
        ..Default::default()
    });
    core.plant(&id, "telegram", &old);
    core.token(&id);
    let post = queued_reply(&core.app, &id);
    let (app, bot_id) = (core.app.clone(), id.clone());
    let (source, generation) = blocking(move || kept_source(&app, &bot_id, "telegram"))
        .await
        .unwrap();
    let (app, bot_id) = (core.app.clone(), id.clone());
    blocking(move || bots::set_secret(&app, &bot_id, "telegram", "botToken", Some("456:made-up")))
        .await
        .unwrap();
    let fresh = Arc::new(Paused {
        parts: 1,
        ..Default::default()
    });
    core.plant(&id, "telegram", &fresh);
    let (app, bot_id, post_id) = (core.app.clone(), id.clone(), post.clone());
    let claimed = blocking(move || {
        let fence = Fence::live(&app, &bot_id, vec![("telegram".into(), generation)]);
        send_in(&app.db, source.as_ref(), &fence, &post_id)
    })
    .await;
    assert_eq!(claimed, None);
    assert!(old.requests().is_empty());
    assert_eq!(
        core.app.db.bot_post(&post).unwrap().unwrap().state,
        "queued"
    );
    let (app, bot, post_id) = (
        core.app.clone(),
        core.app.db.bot(&id).unwrap().unwrap(),
        post.clone(),
    );
    blocking(move || send_now(&app, &bot, &post_id)).await;
    assert_eq!(fresh.requests(), ["part 1"]);
    assert_eq!(
        core.app.db.bot_post(&post).unwrap().unwrap().state,
        "posted"
    );
}

/// The core stops after a reply's first part was confirmed, with its second in flight: on the next start
/// the reply is unconfirmed with one part kept, and Retry goes on from the second part, never again from
/// the first.
#[test]
fn a_restart_between_parts_resumes_at_the_part_in_flight() {
    let bot = super::bot("now");
    bot.source.push(super::event("e1", "t1", "42", "hi"));
    assert_eq!(bot.poll().queued, 1);
    let event = bot
        .db
        .bot_events_in_state(&bot.bot.id, "queued")
        .unwrap()
        .remove(0);
    let post = bot
        .db
        .add_bot_post(&crate::db::NewBotPost {
            bot_id: &bot.bot.id,
            event: &event,
            kind: "reply",
            text: "two parts",
            file: None,
            state: "queued",
            reason: "",
        })
        .unwrap();
    let first = Paused {
        parts: 2,
        ..Default::default()
    };
    std::thread::scope(|scope| {
        // A failed check below still lets the paused attempt end, so the scope can join it.
        let _opens = OpensRef(&first);
        let attempt = scope.spawn(|| send(&bot.db, &first, &post.id));
        assert!(first.gate.reached(), "part 2 is in flight");
        // The next start, on the same database: what boot does, then the person's Retry.
        let after = HistoryDb::open(&bot.path).unwrap();
        after.mark_posting_bot_posts_unconfirmed().unwrap();
        let row = after.bot_post(&post.id).unwrap().unwrap();
        assert_eq!((row.state.as_str(), row.parts_sent), ("unconfirmed", 1));
        let again = act(&after, &bot.bot.id, &post.id, "retry_post", None)
            .unwrap()
            .unwrap();
        let second = Paused {
            parts: 2,
            ..Default::default()
        };
        assert_eq!(send(&after, &second, &again).as_deref(), Some("posted"));
        assert_eq!(*second.started_at.lock().unwrap(), [1]);
        assert_eq!(second.requests(), ["part 2"]);
        // The old process is gone: its connector makes no further request.
        first.close();
        first.gate.open();
        attempt.join().unwrap();
        assert_eq!(first.requests(), ["part 1"]);
        assert_eq!(after.bot_post(&post.id).unwrap().unwrap().state, "posted");
    });
}

/// One bot's source that never answers holds up neither another bot's polls nor its own next one: the
/// other keeps being read, and the stalled one is asked once.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_stalled_source_does_not_hold_up_another_bots_polls() {
    let core = core().await;
    let stalled_bot = core.save(None, &["fake"]).await;
    let other_bot = core.save(None, &["fake"]).await;
    let stalled = Arc::new(Paused {
        pause_fetch: true,
        ..Default::default()
    });
    let _opens = Opens(stalled.clone());
    let other = Arc::new(Paused::default());
    core.plant(&stalled_bot, "fake", &stalled);
    core.plant(&other_bot, "fake", &other);
    let until = Instant::now() + Duration::from_secs(20);
    while other.fetches.load(SeqCst) < 5 {
        assert!(Instant::now() < until, "the other bot was not read again");
        round(&core.app).await;
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert_eq!(stalled.fetches.load(SeqCst), 1, "one poll at a time");
}

/// A problem that a connector's own worker sets and clears between polls, with nothing fetched, reaches
/// clients: `bots.changed` goes out for each change, and the listing shows it.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_problem_that_changes_between_polls_is_published() {
    let core = core().await;
    let id = core.save(None, &["fake"]).await;
    let source = Arc::new(Paused::default());
    core.plant(&id, "fake", &source);
    let mut events = core.app.hub.hub_events_tx.subscribe();
    let changed = |events: &mut tokio::sync::broadcast::Receiver<Arc<ServerMessage>>| {
        let mut events = events.resubscribe();
        async move {
            tokio::time::timeout(Duration::from_secs(10), async {
                loop {
                    if let Ok(message) = events.recv().await {
                        if matches!(*message, ServerMessage::BotsChanged {}) {
                            return;
                        }
                    }
                }
            })
            .await
            .is_ok()
        }
    };
    let waiting = changed(&mut events);
    *source.problem.lock().unwrap() = Some("Slack refused the connection.".into());
    assert!(waiting.await, "a problem set between polls is published");
    let app = core.app.clone();
    let listed = blocking(move || bots::list(&app).unwrap()).await;
    let shown = listed.iter().find(|bot| bot.id == id).unwrap();
    assert_eq!(
        shown.source_problems.get("fake").map(String::as_str),
        Some("Slack refused the connection.")
    );
    let waiting = changed(&mut events);
    *source.problem.lock().unwrap() = None;
    assert!(waiting.await, "and so is its recovery");
    let _ = events.try_recv();
}

/// A job asked for in a long turn whose opening banner is older than the transcript's window: the direct
/// spawn and both card entry points read the transcript back once, give the task the message's link and
/// bind the job or card to that message.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_job_asked_for_in_a_long_turn_gets_its_link_and_its_message() {
    let core = core().await;
    let db = core.app.db.clone();
    let lead = format!("lead-{}", Uuid::new_v4());
    db.create_session_in_workspace(&lead, &core.workspace, &core.nest)
        .unwrap();
    db.set_cli_provider(&lead, "claude").unwrap();
    let key = AgentKey::new(&core.workspace.id, &lead, "claude").unwrap();
    db.issue_in_current_run(&key).unwrap();
    let id = core.save(None, &["fake"]).await;
    db.set_bot_lead(&id, Some(&lead)).unwrap();
    let bot = db.bot(&id).unwrap().unwrap();
    let link = "https://linear.app/acme/issue/ENG-7/fix-the-build";
    let source = FakeSource::new();
    let mut linked = super::event("e1", "i-7", "42", "Linear issue ENG-7: fix the build");
    linked.link = Some(link.into());
    source.push(linked);
    let polled = poll(&db, &bot, "fake", &source).unwrap();
    assert_eq!(polled.queued, 1, "{polled:?}");
    let world = super::Lead::new(Live::Known(db.live_incarnation(&lead).unwrap()));
    let Pass::Sent { ids, .. } = pass(&db, &world, &lead, 0) else {
        panic!("the message was not handed over");
    };
    db.settle_mail(&ids, MailState::Delivered, "").unwrap();
    let banner = world.written.borrow()[0].clone();
    let event = db.bot_events_in_state(&id, "queued").unwrap().remove(0);
    // The turn runs on: the newest page holds only its later work, the next one back its banner.
    let work = NativeUiMessage {
        id: "a1".into(),
        role: "assistant".into(),
        text: "Looking at the build.".into(),
        ..Default::default()
    };
    let opened = NativeUiMessage {
        id: "u1".into(),
        role: "user".into(),
        text: banner,
        ..Default::default()
    };
    plant_transcript(
        key,
        vec![
            NativeUiSnapshot {
                messages: vec![work.clone()],
                running: true,
                truncated: true,
                ..Default::default()
            },
            NativeUiSnapshot {
                messages: vec![opened, work],
                running: true,
                ..Default::default()
            },
        ],
    );
    let identity = crate::agent_identity::AgentIdentity {
        workspace_id: core.workspace.id.clone(),
        session_id: lead.clone(),
        provider_id: "claude".into(),
        incarnation: String::new(),
    };
    let request = |key: &str| super::super::super::sub_sessions::SpawnRequest {
        agent: "codex".into(),
        model: None,
        task: "fix the build".into(),
        name: None,
        key: key.into(),
        effort: None,
        worktree: false,
        quiet_after: None,
        project: None,
        card: None,
    };

    // Ask: the spawn becomes a card, and a lead's own card too.
    super::super::super::suggestions::suggest_spawn(&core.app, &identity, request("asked"))
        .await
        .unwrap();
    super::super::super::suggestions::suggest(
        &core.app,
        &identity,
        &serde_json::json!({"key": "cards", "suggestions": [{"task": "fix the build"}]}),
    )
    .await
    .unwrap();
    let cards = db.suggestions_of(&lead).unwrap();
    assert_eq!(cards.len(), 2);
    let jobs = db.bot_jobs_for_test(&id);
    for card in &cards {
        assert_eq!(card.task, format!("fix the build\n\n{link}"));
        assert!(
            jobs.contains(&(card.id.clone(), event.id.clone())),
            "{jobs:?}"
        );
    }

    // Start: admitted by the limits, which refuse it here (a launch would start a real agent), after the
    // job was bound to its message.
    db.set_limits(crate::sub_sessions::RunLimits {
        live: 0,
        ..Default::default()
    });
    assert!(
        super::super::super::sub_sessions::spawn(&core.app, &identity, request("started"))
            .await
            .is_err()
    );
    let jobs = db.bot_jobs_for_test(&id);
    assert_eq!(jobs.len(), 3, "{jobs:?}");
    assert!(jobs.iter().all(|(_, row)| *row == event.id), "{jobs:?}");
}

/// A post left queued by an attempt whose connector was retired at its claim is sent by a later round once it
/// has waited long enough, through the connector made after, and only once; one queued just now is left to the
/// attempt that queued it.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_post_left_queued_is_sent_by_a_later_round_once() {
    let core = core().await;
    let id = core.save(None, &["telegram"]).await;
    let fresh = Arc::new(Paused {
        parts: 1,
        ..Default::default()
    });
    core.plant(&id, "telegram", &fresh);
    core.token(&id);
    let post = queued_reply(&core.app, &id);
    let queued_at = core.app.db.bot_post(&post).unwrap().unwrap().updated_at;
    let bot = core.app.db.bot(&id).unwrap().unwrap();

    let (app, early) = (core.app.clone(), bot.clone());
    blocking(move || send_stranded(&app, &early, queued_at)).await;
    assert!(fresh.requests().is_empty(), "not yet stranded");
    assert_eq!(
        core.app.db.bot_post(&post).unwrap().unwrap().state,
        "queued"
    );

    for _ in 0..2 {
        let (app, bot) = (core.app.clone(), bot.clone());
        blocking(move || send_stranded(&app, &bot, queued_at + 1)).await;
    }
    assert_eq!(fresh.requests(), ["part 1"], "sent once");
    assert_eq!(
        core.app.db.bot_post(&post).unwrap().unwrap().state,
        "posted"
    );
}

/// A lead's conversation reset while a card request waits on its transcript read back: the card is not kept in
/// the run that came after, nor bound to that run's message, by either card entry point.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_card_asked_for_across_a_reset_is_not_kept_in_the_next_run() {
    let core = core().await;
    let db = core.app.db.clone();
    let lead = format!("lead-{}", Uuid::new_v4());
    db.create_session_in_workspace(&lead, &core.workspace, &core.nest)
        .unwrap();
    db.set_cli_provider(&lead, "claude").unwrap();
    let key = AgentKey::new(&core.workspace.id, &lead, "claude").unwrap();
    db.issue_in_current_run(&key).unwrap();
    db.observe_conversation(&lead, "claude", "conversation-1")
        .unwrap();
    let id = core.save(None, &["fake"]).await;
    db.set_bot_lead(&id, Some(&lead)).unwrap();
    let bot = db.bot(&id).unwrap().unwrap();
    let source = FakeSource::new();
    source.push(super::event("e1", "i-7", "42", "fix the build"));
    assert_eq!(poll(&db, &bot, "fake", &source).unwrap().queued, 1);
    let world = super::Lead::new(Live::Known(db.live_incarnation(&lead).unwrap()));
    let Pass::Sent { ids, .. } = pass(&db, &world, &lead, 0) else {
        panic!("the message was not handed over");
    };
    db.settle_mail(&ids, MailState::Delivered, "").unwrap();
    let banner = world.written.borrow()[0].clone();
    let work = NativeUiMessage {
        id: "a1".into(),
        role: "assistant".into(),
        text: "Looking at the build.".into(),
        ..Default::default()
    };
    let opened = NativeUiMessage {
        id: "u1".into(),
        role: "user".into(),
        text: banner,
        ..Default::default()
    };
    plant_transcript(
        key.clone(),
        vec![
            NativeUiSnapshot {
                messages: vec![work.clone()],
                running: true,
                truncated: true,
                ..Default::default()
            },
            NativeUiSnapshot {
                messages: vec![opened, work],
                running: true,
                ..Default::default()
            },
        ],
    );
    let park = park_transcript(key);
    let identity = crate::agent_identity::AgentIdentity {
        workspace_id: core.workspace.id.clone(),
        session_id: lead.clone(),
        provider_id: "claude".into(),
        incarnation: String::new(),
    };

    for (n, spawn) in [false, true].into_iter().enumerate() {
        let before = db.run_of(&lead).unwrap();
        let (app, caller) = (core.app.clone(), identity.clone());
        let asking = tokio::spawn(async move {
            if spawn {
                let request = super::super::super::sub_sessions::SpawnRequest {
                    agent: "codex".into(),
                    model: None,
                    task: "fix the build".into(),
                    name: None,
                    key: "asked".into(),
                    effort: None,
                    worktree: false,
                    quiet_after: None,
                    project: None,
                    card: None,
                };
                super::super::super::suggestions::suggest_spawn(&app, &caller, request).await
            } else {
                super::super::super::suggestions::suggest(
                    &app,
                    &caller,
                    &serde_json::json!({"key": "cards", "suggestions": [{"task": "fix the build"}]}),
                )
                .await
            }
        });
        tokio::time::timeout(Duration::from_secs(20), park.0.notified())
            .await
            .expect("the read back never parked");
        db.observe_conversation(&lead, "claude", &format!("conversation-{}", n + 2))
            .unwrap();
        assert_ne!(
            db.run_of(&lead).unwrap(),
            before,
            "the reset began a new run"
        );
        park.1.notify_one();
        let asked = asking.await.unwrap();
        assert!(asked.is_err(), "{asked:?}");
        assert!(
            db.suggestions_of(&lead).unwrap().is_empty(),
            "no card in the new run"
        );
        assert!(
            db.bot_jobs_for_test(&id).is_empty(),
            "nothing bound to its message"
        );
    }
}
