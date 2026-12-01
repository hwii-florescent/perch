//! Sub-sessions: the rules a lead session's children follow (`perch spawn`, `list`, `stop`).
//! Pure: no database, no process. The store is `db/sub_sessions.rs`; the routes are
//! `server/sub_sessions.rs`.
//!
//! Ported from Orca (MIT, `stablyai/orca` at `308b5000`), translated to Rust:
//! - `src/main/runtime/orchestration/types.ts` and `db/schema/create-core-tables-sql.ts`
//!   (`worker_dispatches`): the worker states, including `start_unknown` and `stop_unknown`,
//!   and which of them still count as live;
//! - `db/worker-dispatch/worker-dispatch-stop.ts`: a stop begins only from a running (or start
//!   unknown) worker, an unconfirmed stop stays `stop_unknown`, and only a confirmed process
//!   exit settles it as `stopped`;
//! - `src/shared/nested-worker-depth.ts` and its test: the depth fence and its refusal text,
//!   which tells the refused worker to do the work itself. Perch fixes the limit at 1.
//!
//! Not ported: tasks, gates, the coordinator loop and the settlement of a dispatch by a
//! report. In Perch a report is the child's claim and settles nothing.
//!
//! The limits, the turn rule and the report labels are Perch's own (ROADMAP, "Perch's version
//! of Claude Projects and sub-sessions"). Unknown is never read as exited: a child whose start
//! or stop was not confirmed keeps counting against the limits.

/// Default: children of one lead that may be live at once.
pub const MAX_CONCURRENT: usize = 4;

/// The per-run limits a person sets (Settings > Sub-sessions; owner decision 2026-11-08: runs go on
/// without a person's prompt, so these are what bound them). Every counter is per run, never reset by
/// a person's message. The defaults are today's constants.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct RunLimits {
    /// Live sub-sessions per run.
    pub live: u32,
    /// Messages the run's agents may send (notes do not count).
    pub messages: u32,
    /// Legacy setting retained for saved-file compatibility; automatic lead deliveries are unlimited.
    pub wakes: u32,
    /// Interrupts the lead may send each sub-session.
    pub interrupts: u32,
    /// Suggested-task cards waiting for the person.
    pub waiting_cards: u32,
}

impl Default for RunLimits {
    fn default() -> Self {
        Self {
            live: MAX_CONCURRENT as u32,
            messages: crate::agent_mail::MAX_MESSAGES_PER_RUN as u32,
            wakes: 10, // Legacy value, no longer enforced.
            interrupts: crate::crew_actions::MAX_LEAD_INTERRUPTS_PER_CHILD,
            waiting_cards: crate::suggestions::MAX_PENDING as u32,
        }
    }
}

impl RunLimits {
    /// Each limit's allowed range (name, value, lowest, highest).
    fn ranges(&self) -> [(&'static str, u32, u32, u32); 4] {
        [
            ("live sub-sessions per run", self.live, 1, 16),
            ("messages per run", self.messages, 1, 1_000),
            ("interrupts per sub-session", self.interrupts, 1, 20),
            ("waiting suggested tasks", self.waiting_cards, 1, 50),
        ]
    }

    /// Reject a value outside its range with the reason a person reads.
    pub fn validate(&self) -> Result<(), String> {
        for (name, value, low, high) in self.ranges() {
            if !(low..=high).contains(&value) {
                return Err(format!("{name} must be {low} to {high}, not {value}"));
            }
        }
        Ok(())
    }
}
/// Root sessions are depth 0; a child is depth 1 and may not spawn.
pub const MAX_DEPTH: usize = 1;
/// The longest task `perch spawn` accepts, in characters. The task and Perch's note to the
/// child travel as one argument of the agent's command line, which Perch bounds at 4 KiB.
pub const TASK_MAX_CHARS: usize = 3_000;
/// A fallback report is the first this many characters of the child's last message.
pub const FALLBACK_REPORT_CHARS: usize = 400;

/// Where a child is, as Perch knows it. `Running` is Orca's `ready`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SubState {
    /// The record exists and the launch is in flight.
    Starting,
    Running,
    /// The launch was not confirmed either way.
    StartUnknown,
    /// Perch confirmed no process was started.
    Failed,
    /// A stop was requested and its result is not known yet.
    Stopping,
    /// The stop was not confirmed.
    StopUnknown,
    /// A stop was requested and the process is confirmed gone.
    Stopped,
    /// The process is confirmed gone and nobody asked for a stop.
    Exited,
}

impl SubState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Starting => "starting",
            Self::Running => "running",
            Self::StartUnknown => "start_unknown",
            Self::Failed => "failed",
            Self::Stopping => "stopping",
            Self::StopUnknown => "stop_unknown",
            Self::Stopped => "stopped",
            Self::Exited => "exited",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "starting" => Self::Starting,
            "running" => Self::Running,
            "start_unknown" => Self::StartUnknown,
            "failed" => Self::Failed,
            "stopping" => Self::Stopping,
            "stop_unknown" => Self::StopUnknown,
            "stopped" => Self::Stopped,
            "exited" => Self::Exited,
            _ => return None,
        })
    }

    /// Orca's active index: a child that may still be running counts against the limits.
    pub fn is_live(self) -> bool {
        matches!(
            self,
            Self::Starting
                | Self::Running
                | Self::StartUnknown
                | Self::Stopping
                | Self::StopUnknown
        )
    }

    /// The live states in `as_str` form, for a database filter.
    pub const LIVE: [&'static str; 5] = [
        "starting",
        "running",
        "start_unknown",
        "stopping",
        "stop_unknown",
    ];

    /// May a stop begin? Orca allows it from `ready` and `start_unknown`, and lets a later
    /// attempt retry a stop that was left `stopping` or `stop_unknown`.
    pub fn can_begin_stop(self) -> bool {
        matches!(
            self,
            Self::Running | Self::StartUnknown | Self::Stopping | Self::StopUnknown
        )
    }
}

/// Why a spawn was refused. The text is what the agent reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// The caller is itself a child.
    Depth,
    /// The run's live limit (the number is the setting at the time).
    Concurrent(u32),
}

impl Refusal {
    pub fn message(&self) -> String {
        match self {
            // Orca's wording: the refused worker must not loop on an unavailable dispatch.
            Self::Depth => format!(
                "Sub-session start is not permitted at depth {} (max {MAX_DEPTH}). \
                 Complete this task yourself.",
                MAX_DEPTH + 1
            ),
            Self::Concurrent(limit) => format!(
                "You already have {limit} sub-sessions running, the most the person allows \
                 (Settings > Sub-sessions). Wait for one to finish, or stop one you no longer \
                 need with `perch stop <session>`."
            ),
        }
    }
}

/// What the core knows about the caller and its children when a spawn arrives.
pub struct SpawnContext {
    pub caller_is_child: bool,
    pub live_children: usize,
    pub limits: RunLimits,
}

/// The one admission rule, applied before anything is dispatched. Depth first, so a child gets
/// the "do it yourself" text whatever else is true. Any turn may spawn (owner decision 2026-11-08):
/// the run's limits are what bound it.
pub fn admit(context: &SpawnContext) -> Result<(), Refusal> {
    if context.caller_is_child {
        return Err(Refusal::Depth);
    }
    if context.live_children >= context.limits.live as usize {
        return Err(Refusal::Concurrent(context.limits.live));
    }
    Ok(())
}

/// A task is plain text of a bounded size.
pub fn check_task(task: &str) -> Result<&str, String> {
    let task = task.trim();
    if task.is_empty() {
        return Err("a sub-session needs a task: perch spawn --agent <agent> --task <text>".into());
    }
    if task.chars().count() > TASK_MAX_CHARS {
        return Err(format!(
            "a task is limited to {TASK_MAX_CHARS} characters; put the detail in a file and \
             give its path in the task"
        ));
    }
    if task.contains('\0') {
        return Err("a task cannot contain a NUL character".into());
    }
    Ok(task)
}

/// A model is whatever the agent's own `--model` takes: a name or id, never an option.
/// The reasoning-effort levels each harness's own CLI takes at launch, read from its `--help` (Claude
/// Code 2.1.330 `--effort`; codex-cli 0.166.0 `-c model_reasoning_effort`; Pi 1.5.0 and OMP 19.1.0
/// `--thinking`). `None`: the harness has no such setting, and a request for one is refused.
pub fn effort_levels(agent: &str) -> Option<&'static [&'static str]> {
    match agent {
        "claude" => Some(&["low", "medium", "high", "xhigh", "max"]),
        "codex" => Some(&["minimal", "low", "medium", "high", "xhigh"]),
        "pi" => Some(&["off", "minimal", "low", "medium", "high", "xhigh", "max"]),
        "omp" => Some(&[
            "off", "minimal", "low", "medium", "high", "xhigh", "max", "auto",
        ]),
        _ => None,
    }
}

/// `effort` if `agent` takes it, else why not. Only a listed level ever reaches an argument vector.
pub fn check_effort<'a>(agent: &str, effort: &'a str) -> Result<&'a str, String> {
    let Some(levels) = effort_levels(agent) else {
        return Err(format!("{agent} has no effort setting; leave --effort out"));
    };
    if levels.contains(&effort) {
        Ok(effort)
    } else {
        Err(format!(
            "{agent} takes --effort {}, not {effort:?}",
            levels.join("|")
        ))
    }
}

/// The launch arguments that set `effort` (already checked by [`check_effort`]) for `agent`.
pub fn effort_args(agent: &str, effort: &str) -> Vec<String> {
    match agent {
        "claude" => vec!["--effort".into(), effort.into()],
        "codex" => vec!["-c".into(), format!("model_reasoning_effort=\"{effort}\"")],
        "pi" => vec!["--thinking".into(), effort.into()],
        "omp" => vec![format!("--thinking={effort}")],
        _ => Vec::new(),
    }
}

pub fn check_model(model: &str) -> Result<&str, String> {
    let valid = !model.is_empty()
        && model.len() <= 100
        && !model.starts_with('-')
        && model.chars().all(|c| {
            c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '/' | '-' | '[' | ']')
        });
    if valid {
        Ok(model)
    } else {
        Err("that is not a model name the agent can take".into())
    }
}

/// The longest name a sub-session is given: the width of the sidebar's own auto-title.
const NAME_MAX_CHARS: usize = 40;

/// `list` (a chat order or a tab strip) with `child` placed right after `lead` and the lead's
/// children already following it (`is_sibling`), as the sidebar nests them. Only when `lead` is
/// listed and `child` is not; `false` when nothing changed. A person may move it afterwards.
pub fn place_after_lead(
    list: &mut Vec<String>,
    lead: &str,
    child: &str,
    is_sibling: impl Fn(&str) -> bool,
) -> bool {
    let Some(at) = list.iter().position(|id| id == lead) else {
        return false;
    };
    if list.iter().any(|id| id == child) {
        return false;
    }
    let mut at = at + 1;
    while list.get(at).is_some_and(|id| is_sibling(id)) {
        at += 1;
    }
    list.insert(at, child.to_string());
    true
}

/// `list` with `children` (those it holds, in the given order) moved to right after `lead`: where
/// the lead was once it closes, the children promoted in its place. Only when `lead` is listed;
/// `false` when nothing changed.
pub fn move_after_lead(list: &mut Vec<String>, lead: &str, children: &[String]) -> bool {
    if !list.iter().any(|id| id == lead) {
        return false;
    }
    let before = list.clone();
    let moving: Vec<String> = children
        .iter()
        .filter(|id| list.contains(id))
        .cloned()
        .collect();
    list.retain(|id| !moving.contains(id));
    let at = list.iter().position(|id| id == lead).unwrap() + 1;
    list.splice(at..at, moving);
    *list != before
}

/// The name a spawned sub-session shows in the sidebar, its tab, `perch list` and its lead's notes:
/// the `--name` it was given, else the first sentence of its task. One line, at most about
/// [`NAME_MAX_CHARS`] characters, cut at a word where that keeps half of it.
pub fn session_name(name: Option<&str>, task: &str) -> String {
    let source = match name.map(str::trim).filter(|name| !name.is_empty()) {
        Some(name) => name,
        None => first_sentence(task),
    };
    let text = source
        .split_whitespace()
        .filter(|word| !word.chars().any(char::is_control))
        .collect::<Vec<_>>()
        .join(" ");
    if text.chars().count() <= NAME_MAX_CHARS {
        return text;
    }
    let head: String = text.chars().take(NAME_MAX_CHARS - 1).collect();
    let cut = match head.rfind(' ') {
        Some(at) if head[..at].chars().count() >= NAME_MAX_CHARS / 2 => &head[..at],
        _ => head.as_str(),
    };
    format!("{}…", cut.trim_end_matches([' ', ',', ';', ':']))
}

/// A task's first sentence: up to the first line break or the first `.`, `?` or `!` that a space
/// follows (a path's dots do not end it), without that full stop.
fn first_sentence(task: &str) -> &str {
    let task = task.trim();
    let mut end = task.find('\n').unwrap_or(task.len());
    for mark in [". ", "? ", "! "] {
        if let Some(at) = task[..end].find(mark) {
            end = end.min(at + usize::from(mark != ". "));
        }
    }
    task[..end].trim().trim_end_matches('.')
}

/// An idempotency key names one spawn request so a retry cannot start a second child.
pub fn check_key(key: &str) -> Result<&str, String> {
    let valid = !key.is_empty()
        && key.len() <= 64
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'));
    if valid {
        Ok(key)
    } else {
        Err("a spawn key is 1 to 64 letters, digits, - or _".into())
    }
}

/// How long a working child may be silent before `perch list` shows it as quiet, unless its lead
/// chose another time with `perch spawn --quiet-after`.
pub const DEFAULT_QUIET_AFTER_MINUTES: u32 = 10;
const QUIET_AFTER_RANGE: std::ops::RangeInclusive<u64> = 1..=240;

/// The lead's `--quiet-after`, in whole minutes.
pub fn check_quiet_after(minutes: u64) -> Result<u32, String> {
    if QUIET_AFTER_RANGE.contains(&minutes) {
        Ok(minutes as u32)
    } else {
        Err(format!("--quiet-after is 1 to 240 minutes, not {minutes}"))
    }
}

/// Whole minutes a working child has been silent, once that reaches `quiet_after` minutes. A
/// child that is blocked on a person is flagged as that instead, and an idle or finished one is
/// not quiet, it is done.
pub fn quiet_minutes(
    working: bool,
    last_evidence_ms: u64,
    now_ms: u64,
    quiet_after: u32,
) -> Option<u64> {
    let silent = now_ms.saturating_sub(last_evidence_ms);
    (working && silent >= u64::from(quiet_after) * 60_000).then_some(silent / 60_000)
}

/// Children to tell their lead about now: each one quiet that was not already told. `told` keeps
/// the children told while they stay quiet and drops the others, so a child that speaks again and
/// later stalls again is told again, and one that stays quiet is told once.
pub fn newly_quiet(
    told: &mut std::collections::HashSet<String>,
    quiet_now: &std::collections::HashSet<String>,
) -> Vec<String> {
    told.retain(|id| quiet_now.contains(id));
    let mut fresh: Vec<String> = quiet_now.difference(told).cloned().collect();
    fresh.sort();
    told.extend(fresh.iter().cloned());
    fresh
}

/// The first message of a child: Perch's note, then the task. Plain text, never starting with
/// a dash or a slash, so the agent's command line cannot read it as an option or a command.
pub fn first_message(parent_session: &str, task: &str, setup: Option<&str>) -> String {
    let setup = setup
        .map(|command| {
            format!(
                "\nThe Project's setup command ({command}) is starting in its own terminal in this \
                 checkout and may be changing files while you work."
            )
        })
        .unwrap_or_default();
    format!(
        "Perch started you as a sub-session of session {parent_session}. This message is your \
         task. When you finish, or if you are blocked, run `perch report <text>` with the result or \
         what blocks you, then stop and wait: the session that started you hears only what you \
         report. Run `perch guide` for how Perch works.{setup}\n\nTask: {task}"
    )
}

/// Where a report came from. Both are claims.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReportSource {
    /// The child's own `perch report`.
    Reported,
    /// What a cheap model wrote about the child's turn (`reporter.rs`), because it reported
    /// nothing. Perch's wording of the child's work, still unverified.
    Summary,
    /// The child's last message, kept because it reported nothing. A fallback, not a report.
    LastMessage,
}

impl ReportSource {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Reported => "report",
            Self::Summary => "summary",
            Self::LastMessage => "last-message",
        }
    }
}

/// What a member's report is, after choosing between the claims below.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Report {
    pub text: String,
    pub source: ReportSource,
    /// When it was written, in milliseconds.
    pub at: i64,
    /// The model that wrote a `Summary`.
    pub model: Option<String>,
    /// What `perch report --outcome` said (`succeeded`, `failed`, `blocked`); the agent's claim.
    pub outcome: Option<String>,
    /// What `perch report --files` named.
    pub files: Vec<String>,
}

/// The child's own `perch report` of the turn that just ended, else the running summary, else
/// nothing: the child's last message is never shown in its place. A `perch report` is of the latest turn when it is newer than the
/// turn the stored notes cover; older, the notes already hold it. `use_summaries` is the
/// reporter's setting: off, the stored notes (a model's summaries and the fallbacks kept beside them)
/// are no longer shown.
pub fn choose_report(
    own: Option<(String, i64)>,
    stored: Option<crate::db::StoredSummary>,
    use_summaries: bool,
) -> Option<Report> {
    // Rows an earlier version stored from the last message are not shown.
    let stored = stored.filter(|row| use_summaries && row.source != "last-message");
    if let Some((text, at)) = own {
        if stored.as_ref().is_none_or(|row| at > row.as_of) {
            return Some(Report {
                text,
                source: ReportSource::Reported,
                at,
                model: None,
                outcome: None,
                files: Vec::new(),
            });
        }
    }
    stored.map(|row| {
        let source = match row.source.as_str() {
            "summary" => ReportSource::Summary,
            _ => ReportSource::Reported,
        };
        Report {
            text: row.text,
            source,
            at: row.as_of,
            model: row.model.filter(|_| source == ReportSource::Summary),
            outcome: None,
            files: Vec::new(),
        }
    })
}

/// The first 400 characters of the child's last message, marked when cut.
pub fn fallback_report(last_message: &str) -> Option<String> {
    let text = last_message.trim();
    if text.is_empty() {
        return None;
    }
    let mut chars = text.chars();
    let head: String = chars.by_ref().take(FALLBACK_REPORT_CHARS).collect();
    Some(if chars.next().is_some() {
        format!("{head}…")
    } else {
        head
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_new_child_goes_after_its_lead_and_earlier_children() {
        let ids = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let kids = |id: &str| id.starts_with("kid");
        let mut list = ids(&["lead", "kid1", "terminal", "other"]);
        assert!(place_after_lead(&mut list, "lead", "kid2", kids));
        assert_eq!(list, ids(&["lead", "kid1", "kid2", "terminal", "other"]));
        // Already placed, or a lead that is not listed: unchanged.
        assert!(!place_after_lead(&mut list, "lead", "kid2", kids));
        assert!(!place_after_lead(&mut list, "absent", "kid3", kids));
        let mut last = ids(&["terminal", "lead"]);
        assert!(place_after_lead(&mut last, "lead", "kid1", kids));
        assert_eq!(last, ids(&["terminal", "lead", "kid1"]));
    }

    #[test]
    fn promoted_children_take_their_leads_place() {
        let ids = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        // A person dragged kid2 away; promotion brings both back to the lead's place.
        let mut list = ids(&["a", "lead", "kid1", "b", "kid2"]);
        assert!(move_after_lead(
            &mut list,
            "lead",
            &ids(&["kid1", "kid2", "absent"])
        ));
        assert_eq!(list, ids(&["a", "lead", "kid1", "kid2", "b"]));
        assert!(!move_after_lead(&mut list, "lead", &ids(&["kid1", "kid2"])));
        assert!(!move_after_lead(&mut list, "gone", &ids(&["kid1"])));
    }

    use super::*;

    #[test]
    fn a_sub_session_is_named_by_its_name_or_its_tasks_first_sentence() {
        assert_eq!(
            session_name(Some("  Editor research "), "x"),
            "Editor research"
        );
        assert_eq!(
            session_name(Some(" "), "Fix the parser. Then test."),
            "Fix the parser"
        );
        assert_eq!(session_name(None, "Is it slow? Measure it."), "Is it slow?");
        assert_eq!(
            session_name(None, "Audit the docs\nin docs/"),
            "Audit the docs"
        );
        // A path's dots do not end the sentence; a long one is cut at a word, marked.
        let long = session_name(
            None,
            "Read plans/brief.md and fix why sub-session notes reach the lead late. More.",
        );
        assert_eq!(long, "Read plans/brief.md and fix why…");
        assert!(long.chars().count() <= NAME_MAX_CHARS);
        // One long word is cut where it must be.
        let path = session_name(None, &format!("/{}", "a".repeat(80)));
        assert_eq!(path.chars().count(), NAME_MAX_CHARS);
        assert!(path.ends_with('…'));
    }

    fn context() -> SpawnContext {
        SpawnContext {
            caller_is_child: false,
            live_children: 0,
            limits: RunLimits::default(),
        }
    }

    // Owner decision 2026-11-08: no turn origin is asked for; the limits are what bound a run.
    #[test]
    fn any_turn_with_room_is_admitted() {
        assert_eq!(admit(&context()), Ok(()));
    }

    // Orca's test: the message names both depths and tells the worker to finish the task.
    #[test]
    fn the_depth_refusal_names_both_depths_and_tells_the_child_to_do_the_work() {
        let message = admit(&SpawnContext {
            caller_is_child: true,
            ..context()
        })
        .unwrap_err()
        .message();
        assert!(message.contains("depth 2 (max 1)"), "{message}");
        assert!(message.contains("Complete this task yourself"));
    }

    #[test]
    fn a_child_is_refused_for_depth_before_anything_else() {
        let refusal = admit(&SpawnContext {
            caller_is_child: true,
            live_children: 9,
            ..context()
        });
        assert_eq!(refusal, Err(Refusal::Depth));
    }

    #[test]
    fn the_limits_are_the_settings_not_fixed_numbers() {
        let limits = RunLimits {
            live: 2,
            ..RunLimits::default()
        };
        let at = |live| {
            admit(&SpawnContext {
                live_children: live,
                limits,
                ..context()
            })
        };
        assert_eq!(at(1), Ok(()));
        assert_eq!(at(2), Err(Refusal::Concurrent(2)));
        assert!(Refusal::Concurrent(2)
            .message()
            .contains("You already have 2"));
    }

    #[test]
    fn limits_are_validated_to_their_ranges_with_a_reason() {
        assert_eq!(RunLimits::default().validate(), Ok(()));
        for (limits, text) in [
            (
                RunLimits {
                    live: 0,
                    ..Default::default()
                },
                "live sub-sessions per run must be 1 to 16",
            ),
            (
                RunLimits {
                    live: 17,
                    ..Default::default()
                },
                "must be 1 to 16",
            ),
            (
                RunLimits {
                    messages: 1_001,
                    ..Default::default()
                },
                "messages per run must be 1 to 1000",
            ),
            (
                RunLimits {
                    interrupts: 21,
                    ..Default::default()
                },
                "interrupts per sub-session must be 1 to 20",
            ),
            (
                RunLimits {
                    waiting_cards: 51,
                    ..Default::default()
                },
                "waiting suggested tasks must be 1 to 50",
            ),
        ] {
            let error = limits.validate().unwrap_err();
            assert!(error.contains(text), "{error}");
        }
    }

    #[test]
    fn the_concurrent_limit_is_exact() {
        let at = |live| {
            admit(&SpawnContext {
                live_children: live,
                ..context()
            })
        };
        assert_eq!(at(3), Ok(()));
        assert_eq!(at(4), Err(Refusal::Concurrent(4)));
    }

    #[test]
    fn every_refusal_tells_the_agent_what_to_do_next() {
        for refusal in [Refusal::Depth, Refusal::Concurrent(4)] {
            let message = refusal.message();
            assert!(
                message.contains("yourself") || message.contains("perch stop"),
                "{message}"
            );
        }
    }

    #[test]
    fn unproven_states_still_count_as_live() {
        for state in [
            SubState::Starting,
            SubState::Running,
            SubState::StartUnknown,
            SubState::Stopping,
            SubState::StopUnknown,
        ] {
            assert!(state.is_live(), "{state:?}");
            assert!(SubState::LIVE.contains(&state.as_str()));
        }
        for state in [SubState::Failed, SubState::Stopped, SubState::Exited] {
            assert!(!state.is_live(), "{state:?}");
            assert!(!SubState::LIVE.contains(&state.as_str()));
        }
    }

    #[test]
    fn states_round_trip_through_their_names() {
        for state in [
            SubState::Starting,
            SubState::Running,
            SubState::StartUnknown,
            SubState::Failed,
            SubState::Stopping,
            SubState::StopUnknown,
            SubState::Stopped,
            SubState::Exited,
        ] {
            assert_eq!(SubState::parse(state.as_str()), Some(state));
        }
        assert_eq!(SubState::parse("succeeded"), None);
    }

    #[test]
    fn a_stop_begins_only_from_a_state_that_may_still_run() {
        assert!(SubState::Running.can_begin_stop());
        assert!(SubState::StartUnknown.can_begin_stop());
        assert!(SubState::StopUnknown.can_begin_stop(), "a retry");
        assert!(!SubState::Starting.can_begin_stop());
        for settled in [SubState::Failed, SubState::Stopped, SubState::Exited] {
            assert!(!settled.can_begin_stop());
        }
    }

    #[test]
    fn a_task_is_bounded_plain_text() {
        assert_eq!(check_task("  fix the parser \n"), Ok("fix the parser"));
        assert!(check_task("   ").is_err());
        assert!(check_task(&"x".repeat(TASK_MAX_CHARS)).is_ok());
        assert!(check_task(&"x".repeat(TASK_MAX_CHARS + 1)).is_err());
        // Characters, not bytes: a long task in a wide script is judged by what it shows.
        assert!(check_task(&"é".repeat(TASK_MAX_CHARS)).is_ok());
        assert!(check_task("a\0b").is_err());
    }

    #[test]
    fn a_model_cannot_be_read_as_an_option() {
        for good in [
            "claude-haiku-4-5",
            "gpt-5.6-luna",
            "openai/gpt-5.2",
            "sonnet",
            "opus[1m]",
        ] {
            assert!(check_model(good).is_ok(), "{good}");
        }
        for bad in [
            "",
            "--help",
            "-m",
            "a b",
            "a;b",
            "a\nb",
            "$(x)",
            &"m".repeat(101),
        ] {
            assert!(check_model(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn a_key_is_short_and_safe() {
        assert!(check_key("spawn-1_a").is_ok());
        for bad in ["", "a b", "a/b", &"k".repeat(65)] {
            assert!(check_key(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn the_first_message_names_the_parent_and_the_task_and_is_not_an_option_or_command() {
        let message = first_message("lead-1", "fix it", None);
        assert!(message.contains("session lead-1"));
        // The lead hears only what the child reports.
        assert!(message.contains("run `perch report <text>`") && message.contains("hears only"));
        assert!(message.ends_with("Task: fix it"));
        assert!(!message.starts_with(['-', '/']));
        assert!(!message.contains("setup command"));
        // A worktree whose setup started: one line in the header says so, the task stays last.
        let set_up = first_message("lead-1", "fix it", Some("pnpm install"));
        assert!(set_up.contains(
            "\nThe Project's setup command (pnpm install) is starting in its own terminal in this checkout"
        ));
        assert!(set_up.ends_with("Task: fix it"));
    }

    #[test]
    fn a_fallback_report_keeps_the_first_400_characters_and_says_when_it_cut() {
        assert_eq!(fallback_report("  \n "), None);
        assert_eq!(fallback_report("done"), Some("done".into()));
        let exact = "a".repeat(FALLBACK_REPORT_CHARS);
        assert_eq!(fallback_report(&exact), Some(exact));
        let long = "b".repeat(FALLBACK_REPORT_CHARS + 1);
        let cut = fallback_report(&long).unwrap();
        assert_eq!(cut.chars().count(), FALLBACK_REPORT_CHARS + 1);
        assert!(cut.ends_with('…'));
        // Cutting counts characters, so a multibyte message is never split inside one.
        assert!(fallback_report(&"é".repeat(500)).unwrap().starts_with("éé"));
    }

    #[test]
    fn report_sources_are_labelled() {
        assert_eq!(ReportSource::Reported.as_str(), "report");
        assert_eq!(ReportSource::LastMessage.as_str(), "last-message");
        assert_eq!(ReportSource::Summary.as_str(), "summary");
    }

    fn stored(source: &str, as_of: i64) -> crate::db::StoredSummary {
        crate::db::StoredSummary {
            text: format!("notes {source}"),
            status: "done".into(),
            source: source.into(),
            model: (source == "summary").then(|| "claude-haiku-4-5".into()),
            as_of,
        }
    }

    #[test]
    fn the_childs_own_report_of_this_turn_beats_the_summary_and_nothing_stands_in_for_both() {
        let own = Some(("my report".to_string(), 200));
        let newer = choose_report(own.clone(), Some(stored("summary", 100)), true).unwrap();
        assert_eq!(
            (newer.text.as_str(), newer.source),
            ("my report", ReportSource::Reported)
        );
        // A report the notes already cover is of an earlier turn.
        let older = choose_report(own.clone(), Some(stored("summary", 300)), true).unwrap();
        assert_eq!(older.source, ReportSource::Summary);
        assert_eq!(older.model.as_deref(), Some("claude-haiku-4-5"));
        assert_eq!(older.at, 300);
        assert_eq!(choose_report(None, None, true), None);
        let alone = choose_report(own, None, true).unwrap();
        assert_eq!(alone.source, ReportSource::Reported);
    }

    #[test]
    fn notes_kept_from_a_report_keep_their_label_and_a_stored_last_message_is_not_shown() {
        let report = choose_report(None, Some(stored("report", 5)), true).unwrap();
        assert_eq!(
            (report.source, report.model),
            (ReportSource::Reported, None)
        );
        assert_eq!(
            choose_report(None, Some(stored("last-message", 5)), true),
            None
        );
    }

    #[test]
    fn only_a_working_child_silent_past_its_threshold_is_quiet() {
        let now = 100 * 60_000;
        assert_eq!(quiet_minutes(true, now - 9 * 60_000, now, 10), None);
        assert_eq!(quiet_minutes(true, now - 10 * 60_000, now, 10), Some(10));
        assert_eq!(
            quiet_minutes(true, now - 25 * 60_000 - 5_000, now, 10),
            Some(25)
        );
        // The lead's own threshold decides.
        assert_eq!(quiet_minutes(true, now - 20 * 60_000, now, 30), None);
        assert_eq!(quiet_minutes(true, now - 3 * 60_000, now, 2), Some(3));
        assert_eq!(quiet_minutes(false, 0, now, 10), None);
        assert_eq!(
            quiet_minutes(true, now + 5, now, 10),
            None,
            "a clock step back is not quiet"
        );
    }

    #[test]
    fn a_quiet_child_is_told_once_and_again_only_after_it_spoke() {
        let set = |ids: &[&str]| ids.iter().map(|id| id.to_string()).collect();
        let mut told = std::collections::HashSet::new();
        assert_eq!(newly_quiet(&mut told, &set(&["a"])), ["a"]);
        assert!(
            newly_quiet(&mut told, &set(&["a"])).is_empty(),
            "still quiet: not again"
        );
        assert_eq!(newly_quiet(&mut told, &set(&["a", "b"])), ["b"]);
        assert!(
            newly_quiet(&mut told, &set(&[])).is_empty(),
            "both spoke again"
        );
        assert_eq!(
            newly_quiet(&mut told, &set(&["a"])),
            ["a"],
            "a second stall is news"
        );
    }

    #[test]
    fn quiet_after_is_one_to_240_minutes() {
        assert_eq!(check_quiet_after(1), Ok(1));
        assert_eq!(check_quiet_after(240), Ok(240));
        assert!(check_quiet_after(0).is_err() && check_quiet_after(241).is_err());
    }

    #[test]
    fn with_the_reporter_off_an_old_model_summary_is_no_longer_shown() {
        assert_eq!(choose_report(None, Some(stored("summary", 5)), false), None);
    }

    #[test]
    fn each_harness_takes_its_own_effort_levels_and_nothing_else_reaches_argv() {
        for (agent, level, argv) in [
            ("claude", "xhigh", vec!["--effort", "xhigh"]),
            (
                "codex",
                "minimal",
                vec!["-c", "model_reasoning_effort=\"minimal\""],
            ),
            ("pi", "off", vec!["--thinking", "off"]),
            ("omp", "auto", vec!["--thinking=auto"]),
        ] {
            assert_eq!(check_effort(agent, level), Ok(level));
            assert_eq!(effort_args(agent, level), argv, "{agent}");
        }
        // Every listed level of every harness passes its own check.
        for agent in ["claude", "codex", "pi", "omp"] {
            for level in effort_levels(agent).unwrap() {
                assert!(check_effort(agent, level).is_ok(), "{agent} {level}");
            }
        }
        // A level another harness takes, free text and flags are refused, naming what is allowed.
        assert!(check_effort("claude", "minimal")
            .unwrap_err()
            .contains("low|medium|high|xhigh|max"));
        for bad in ["", "--help", "high; rm", "HIGH", "high\"", "ultra"] {
            assert!(check_effort("codex", bad).is_err(), "{bad:?}");
        }
        assert!(check_effort("opencode", "high")
            .unwrap_err()
            .contains("no effort setting"));
    }
}
