# Review round 2: worktree setup command (main...HEAD)

Reviewer: Claude `code-review` skill at high effort (the review gate's fallback; see the cook report for why pi was not run).

I found 6 candidate issues in `main...HEAD` (47 files). One is `important`: the stock form sends whatever setup command is saved at the moment you click Create, so the core's "command changed after the form opened" check never trips from the UI. The other five are `nit`s about status text, compatibility and lookups.

The core path looks sound. `workspace.run` and setup now share one start path with one-time admission, an unconfirmed start is kept as `unknown`, a remote host never gets `runSetup`, and the native mod gate holds. The repo has no CLAUDE.md, and I saw no clear rule violation in the user-level one. I didn't run any tests or builds; this comes from reading the diff and tracing callers.

```json
[
  {
    "file": "packages/web/src/stock-ui/worktree/main.tsx",
    "line": 227,
    "summary": "The create form can run a setup command the person never looked at. `setupCommand` comes from live props, so if another client saves a new command while the form is open, the label quietly changes, the box stays ticked (it defaults to on), and Create sends the new command as `runSetup`. The core's \"changed after the form opened\" check compares against the saved command, so it can never trip from the stock UI. The same code is copied in crates/perch-native/mods/sidebar/worktree/main.js and mods/worktree/worktree/main.js. Fix: capture the command when `showCreateForm` becomes true (the same effect that resets `runSetup`), show and send that copy, and untick or warn if the saved command changes while the form is open.",
    "failure_scenario": "Person A opens New worktree and sees `pnpm install` ticked. Another window or device saves `make bootstrap` through `project.setup`. A clicks Create without re-reading the label. The form sends `runSetup: \"make bootstrap\"`, it equals the saved command, and a command A never approved runs in the new checkout. DECISIONS 2026-11-30 says it runs only when \"the command is the one shown\".",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/server/worktree_jobs.rs",
    "line": 292,
    "summary": "While a background job starts its setup terminal, the sidebar still offers Cancel, and Cancel does nothing. After registration `entry.cancel` is cleared, but the status stays \"running\" and the phase stays \"Registering\" while `person_setup` blocks on perchd. `WorktreeJobRows` shows Cancel for any running job, and `handle_cancel` with no sender just republishes the row. Fix: set a phase such as \"Starting setup\" before `person_setup`, and hide Cancel when the job can no longer be cancelled (or add a status for it).",
    "failure_scenario": "A job with `runSetup` registers its checkout. perchd is slow to attach the Run terminal. The row reads \"Registering…\" with a Cancel button; clicking it changes nothing, then the row turns \"done\" with setup started.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/sub_sessions.rs",
    "line": 453,
    "summary": "If the agent fails to launch, the error mentions setup only when it `started`, not when it is `unknown`. An unknown setup was admitted and kept its `run-…` session, and it may well be running in the checkout. The caller of `perch spawn` is not told, though the comment says the caller should hear of setup that keeps running. Fix: add the note for `unknown` outcomes too, with their `session_id` and wording that it may be running.",
    "failure_scenario": "`forAgents` is on. The setup terminal's attach returns an error after admission, so the outcome is `unknown` (possibly running). Then the child's launch fails with BAD_GATEWAY. The caller sees only the launch error, not that a setup process may still be changing files in the checkout.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/protocol.rs",
    "line": 1077,
    "summary": "Older clients get a job row they can never clear. `worktree.jobs` now carries `status: \"done\"` with no capability gate. An older web or native client draws a non-failed job as `${phase}…` with Cancel only when running and Dismiss only when failed, so a finished setup job shows \"Created…\" with no buttons until the core restarts. AGENTS.md: \"New fields default/optional; new message families capability-gated for older peers.\" Fix: send `done` rows only to connections that advertise `project.setup.v1`, or keep the row out of `worktree.jobs` for older peers.",
    "failure_scenario": "A new web client starts a background create with `runSetup`. A paired phone or an older installed native window on the same core gets the job list with `status: \"done\"` and shows a stuck \"Created…\" row it cannot dismiss.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/stock-ui/sidebar/parts.tsx",
    "line": 237,
    "summary": "A finished job row keeps saying \"Created; setup is running\" after setup has exited or failed. The text comes from `job.setup.state === \"started\"`, which is set once and never refreshed, and the row stays until dismissed. Fix: say \"Created; setup started\" (or read the Run session's `runState`) so a finished or failed setup isn't shown as running.",
    "failure_scenario": "`pnpm install` fails after 5 seconds. Minutes later the sidebar row still reads \"Created; setup is running\", so the person waits on a setup that already exited with an error.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/components/WorktreeMenu.tsx",
    "line": 75,
    "summary": "With two Projects on the same repo, the menu can show and save the wrong Project's setup command. The setup Project is found with `projects.find(p => p.hostId === hostId && p.repoPath === cwd)`, which takes the first match, but the core reads the command from the Project of the new checkout's workspace. Native does the same (`worktree_setup` in mods/perch.rs, `projectId` in sdk.mjs). Fix: resolve the Project the menu belongs to by its key or id (as the sidebar card already knows it), not by repoPath. If repoPath is guaranteed unique, document that instead.",
    "failure_scenario": "Projects A and B are two subfolders of one repo. The menu on B's card saves or reads A's `worktreeSetup`, so the form shows A's command. The core compares `runSetup` with the command of the Project the checkout is registered to, so it skips with \"changed after the form opened\", or runs a different Project's command.",
    "severity": "nit"
  }
]
```

## Disposition (lead of this sub-session)

1. Fixed in 5c6d3bfa: the create form takes the saved command once when it opens and shows and sends that copy; a new screen test saves a different command while the form is open and checks Create still sends the shown one.
2. Not changed, as in round 1 (finding 5): the window predates this branch in the Registering phase.
3. Fixed in 5c6d3bfa: a failed launch also names a setup whose start is unknown.
4. Not changed: a `done` row is only made by a create that carried `runSetup`, which only a client that saw `project.setup.v1` sends, and `runSetup` never reaches a remote core. The web is served by the same core; an older native window on a newer core would show the row without buttons until restart. Noted in the report as a known limit.
5. Fixed in 5c6d3bfa: the row and the form say "setup started", not "running".
6. Not changed: projects are unique on `(host_id, path)` (`projects_host_path` index, db/mod.rs), so the lookup by repo path finds exactly one Project.
