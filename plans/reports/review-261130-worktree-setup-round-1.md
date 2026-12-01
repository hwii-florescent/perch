# Review round 1: worktree setup command (main...HEAD)

Reviewer: Claude `code-review` skill at high effort (the review gate's fallback; see the cook report for why pi was not run).

I found 7 findings in `main...HEAD`. One is important: a finished background create keeps counting as an in-progress job. The other 6 are nits. There is no repo-level CLAUDE.md, so the conventions angle had nothing to check against.

```json
[
  {
    "file": "crates/perch-core/src/server/worktree_jobs.rs",
    "line": 289,
    "summary": "A background create that ran setup now stays in the job table as `done` until dismissed, but `busy_paths()` (line 54) and the duplicate-path guard in `handle_start` (line 127) still treat every entry as in progress. So the finished checkout's path keeps acting like a create that is still running. Fix: make `busy_paths` and the `handle_start` duplicate check skip jobs whose status is `done` (and probably `failed` for busy_paths).",
    "failure_scenario": "Create branch `feat` with setup ticked, which leaves a `done` row. Remove that worktree, then create `feat` again at the same default path: `worktree.job.start` is refused with \"a worktree is already being created at …\" until the old row is dismissed. Also, if the checkout is removed outside Perch (`git worktree remove`), discovery (`workspace.rs` ~561) adds the done path to `listed` and drops it from the listing, so the stale workspace row is never archived while the row stays.",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/server/sub_sessions.rs",
    "line": 441,
    "summary": "`perch spawn --worktree` starts the project's setup terminal before launching the child. If the launch then fails, the error answer drops the `setup` outcome. The caller only sees the launch error, while a setup Run terminal keeps running in a checkout whose child was discarded. Fix: include the setup outcome (session id) in the failure answer, or say in the error that setup is already running.",
    "failure_scenario": "Project has `forAgents: true`. `agent_setup` returns `started` (run-…), then `launch` fails with `confirmed_absent`. `discard` deletes the child, and the CLI prints only the launch error. Nothing tells the agent or person that `pnpm install` is still running in that checkout.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/sub_sessions.rs",
    "line": 662,
    "summary": "The child's first message names a setup command that `agent_setup` reads from the project again after the start. It is not the command that actually ran. Fix: return the started command from `start_worktree_setup` (for example in the outcome) instead of reading the settings a second time.",
    "failure_scenario": "A person saves a new setup command through `project.setup` between `start_worktree_setup` admitting `pnpm install` and the re-read. The child's task says `(make setup)` is running while the terminal runs `pnpm install`. If the command was cleared instead, the note is dropped even though setup started.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/hub.rs",
    "line": 1590,
    "summary": "The hub relays `worktree.create` and `worktree.job.start` raw text, `runSetup` included, to a remote core that supports `project.setup.v1`, and that core runs its setup. But the hub hard-codes `setup: None` on the relayed `worktree.done`. The docs' 'never on a remote workspace' rule is only enforced by the clients, and the hub hides what happened. Fix: strip `runSetup` when relaying to a remote host (or refuse the request), rather than dropping the outcome.",
    "failure_scenario": "A client sends `worktree.create` with `hostId: <remote>` and `runSetup` equal to that remote project's saved command. The remote core runs it in a Run terminal, and the requesting client gets `worktree.done` with no `setup`, as if nothing ran.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/stock-ui/sidebar/parts.tsx",
    "line": 240,
    "summary": "While a background job is between registration and the setup start (`person_setup`, which talks to perchd), its row still shows status `running` with a Cancel button. Cancel does nothing there, because `entry.cancel` was cleared at registration. This PR makes that window longer. Fix: hide Cancel once the job has no cancel handle (for example a `Registering` or `Setting up` phase), or set a separate status before calling `person_setup`.",
    "failure_scenario": "Click Cancel on a row in phase \"Registering…\" while setup is starting. Nothing is cancelled, and the row then flips to `done` with setup running.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/terminal.rs",
    "line": 1004,
    "summary": "`handle_workspace_run` now calls `session::insert_runtime` only after `start_owned_run` returns. Before this change it ran before `notify_session_updated` and the terminal open. The setup path (`start_worktree_setup`) never adds the run session to any connection's `runtimes` map. Fix: check that nothing between `session.updated` and the end of the start looks the session up in `state.runtimes` (`mode_workspace_for_session`, terminal attach at `terminal.rs` ~1413). If something does, register it first, as the old code did.",
    "failure_scenario": "A client that reacts to the `session.updated` broadcast (sent inside `start_owned_run_with`) by attaching through a path that reads `state.runtimes` gets \"unknown session run-…\" for a setup terminal, or for a Run before its insert lands.",
    "severity": "nit"
  },
  {
    "file": "docs/DECISIONS.md",
    "line": 24,
    "summary": "The new decision entry ends with `Plan: plans/261130-2054-agent-skills-and-hooks/`. That directory does not exist in the repo; only `plans/261130-0211-perch-oss-audit` is present. The plan also seems to belong to the separate hooks change, not the setup command. Fix: point it at the real plan path or remove the reference.",
    "failure_scenario": "A reader following the Plan link from DECISIONS finds nothing at that path.",
    "severity": "nit"
  }
]
```

## Disposition (lead of this sub-session)

1. Fixed in 39cab84d: `busy_paths` and the `handle_start` duplicate check skip `done` rows, and a new create at the same path replaces a done row. The workspace test asserts a done job's path is not busy.
2. Fixed in 39cab84d: a spawn whose launch fails after setup started says the setup command keeps running, with its session id.
3. Fixed in 39cab84d: `start_worktree_setup` returns the command it started; `agent_setup` no longer reads the settings again.
4. Fixed in 39cab84d: `workspace::for_remote` drops `runSetup` (and `hostId`) from a worktree request relayed to a remote host; the unit test pins it.
5. Not changed: the same Cancel-does-nothing window already exists for every job in its Registering phase (the cancel handle is cleared at registration), and the setup start adds one bounded perchd attach to it.
6. Not changed: `handle_workspace_run` inserts the runtime before it sends `session.updated` and `workspace.run.started` (terminal.rs, the `start_owned_run` match). The setup terminal is opened by switching to it, and the e2e spec opens it from the job row and sees "Run: <command>" in the checkout.
7. Not changed: `plans/261130-2054-agent-skills-and-hooks/` exists on main (commit 1d3f8cf9) and covers the setup command; this branch was cut before it landed.
