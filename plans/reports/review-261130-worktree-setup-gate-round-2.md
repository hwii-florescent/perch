# Review gate round 2: worktree setup command (main...HEAD, since 15bd615c)

Reviewer: Claude `code-review` skill at high effort, the gate's step-4 fallback. pi was out of usage: "Codex error: The usage limit has been reached" (04:27 and 05:42 UTC, as the lead reported). Round 1 of this gate is pi's, in `review-261130-worktree-setup-pi-round-1.md`; the files `review-261130-worktree-setup-round-{1,2,3}.md` are the earlier Claude rounds before pi ran.

I found 8 issues in `main...HEAD`. Three are important: in each, setup is ticked on the form but quietly skipped for a common way of creating a worktree. The other five are nits. I left out the generated `runtime.mjs`, the docs, the plan and review notes, and `e2e/native-parity`. The repo has no CLAUDE.md files, and the ponytail-style user rules found no clear breaks.

```json
[
  {
    "file": "packages/web/src/stock-ui/worktree/main.tsx",
    "line": 235,
    "summary": "If the person doesn't edit the path, setup is skipped whenever the server adds a suffix to the derived branch name. The form sends `setupFolder = customPath`, its own guess of `${defaultRoot}/${slug}`, but sends `path` as undefined. `prepare_create` then runs `derive_free_branch` and adds `-2`, `-3`… when the name is taken, so the checkout lands in a different folder and `admit_worktree_setup` reports 'not in … as the form showed'. Fix: when the path is untouched, send the shown path as `path` too, so the checkout is made there or the create fails. Or have the core check the folder against its own plan target instead of the client's guess.",
    "failure_scenario": "A branch `fix-login` already exists. The person types task name 'Fix login', ticks setup and presses Create. The form shows and sends setupFolder ~/.perch/worktrees/repo/fix-login. The server creates fix-login-2 at …/fix-login-2, and setup is 'skipped: The checkout is in …/fix-login-2, not in …/fix-login as the form showed'. `pnpm install` never runs.",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/server/workspace.rs",
    "line": 760,
    "summary": "Setup never runs when the form has no path to show. With `startFromSupported`, an empty task name and empty branch are allowed (the server picks a random name), and `customPath` stays \"\". It also stays \"\" when `defaultRoot` hasn't loaded yet. In both cases the form still shows 'Run setup… in the new worktree' ticked, but sends no `setupFolder`, and `person_setup_with` always skips with 'did not say which folder'. Fix: hide or untick the setup row while there is no folder to show, or let the core accept its own derived target when no folder was given.",
    "failure_scenario": "The person opens New workspace, leaves name and branch empty, sees 'Run setup in the new worktree: pnpm install, on this computer, in the new worktree' ticked, and presses Create. The checkout `heron-xyz` is made and the answer is 'Setup did not run: The create form did not say which folder setup runs in.'",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/server/terminal.rs",
    "line": 1328,
    "summary": "A custom path typed with `~` always skips setup. `worktree::prepare_create` expands `~` (`expand_tilde`), so the checkout is made at $HOME/…. But the folder check calls `std::fs::canonicalize(shown)` on the raw `~/…` string, which fails, so it never equals `checkout.path`. Fix: `std::fs::canonicalize(crate::worktree::expand_tilde(shown))`.",
    "failure_scenario": "The person types path `~/wt/feature` with setup ticked. The worktree is created at /Users/x/wt/feature, but canonicalize(\"~/wt/feature\") is Err, so the outcome is 'skipped: The checkout is in /Users/x/wt/feature, not in ~/wt/feature as the form showed'.",
    "severity": "important"
  },
  {
    "file": "packages/web/src/components/WorktreeMenu.tsx",
    "line": 92,
    "summary": "'Setup command…' is offered for folders that aren't a Project, and saving there always fails. `saveSetup` is always defined, and the stock screen shows the button when `setupSupported && actions.saveSetup`. When no project matches (for example the `folders.tsx` menu for a plain folder), saving answers 'This folder is not a Project here.' Fix: pass `saveSetup` only when `projectId` is set. The native `sdk.mjs` `saveSetup` has the same gap.",
    "failure_scenario": "On the local host, a folder row's worktree menu shows 'Setup command…'. The person types `make` and presses Save, and gets the error 'This folder is not a Project here.'",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/worktree_jobs.rs",
    "line": 292,
    "summary": "While the setup terminal is opening, the job row still says 'Registering…' and offers Cancel, but Cancel does nothing. `entry.cancel` was cleared at line 287, so `handle_cancel` is a no-op. `person_setup` now waits on perchd before the row turns `done`, so this window can be long. Fix: set the phase to something like 'Starting setup' and hide Cancel once `cancel` is None.",
    "failure_scenario": "perchd is slow to spawn the Run terminal. The person clicks Cancel on 'Registering…', nothing happens, and the row then flips to 'Created; setup started'.",
    "severity": "nit"
  },
  {
    "file": "crates/perchd/src/agent_cli.rs",
    "line": 498,
    "summary": "Every `perch spawn --worktree` in a Project with no setup command now prints 'setup: not run. This Project has no setup command. Nothing ran.' `admit_agent_setup` always returns a skipped outcome, and `setup_line` prints it, even though the guide says the answer reports setup only 'when the Project lets agents' checkouts run its setup command'. Fix: leave `setup` out of the answer when the Project has no command, or don't print a skip whose reason is 'no setup command'.",
    "failure_scenario": "An agent spawns a worktree child in a Project with no setup. Its output gains a 'setup: not run…' line it never asked about, which disagrees with `perch guide`.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/sub_sessions.rs",
    "line": 452,
    "summary": "If the launch task panics (JoinError), the setup terminal has already been opened, but `launched?` returns `internal(...)` and the error never mentions it. The caller doesn't learn a setup command is running in the checkout, unlike the LaunchFailure branch. Fix: add the same setup note to the JoinError path.",
    "failure_scenario": "The launcher's spawn_blocking panics after setup was admitted. `open_agent_setup` starts `pnpm install`, and the spawn answers a bare 500 'start the sub-session' with no session id for the running setup terminal.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/hub/workspace.rs",
    "line": 184,
    "summary": "The hub's `target()` and `for_remote()` remove `runSetup` but forward `setupFolder` to the remote host. It's harmless now because nothing runs without `runSetup`, but it sends a local path the remote never needs. Fix: remove `setupFolder` alongside `runSetup` in both places.",
    "failure_scenario": "A create relayed to a remote host carries `setupFolder: \"/Users/x/...\"` from this computer to the other one.",
    "severity": "nit"
  }
]
```

The three important findings share one cause: the core compares the checkout against a folder the client guessed. Letting the core check against its own create plan would fix the first two together. The `~` case only needs `expand_tilde` added before `canonicalize`.

## Disposition (lead of this sub-session)

All 8 findings were verified against the code and fixed in the commit after this round.

1. Fixed (important): with setup ticked, the form sends the folder it shows as the create's `path` too, so the server never moves the checkout to a suffixed folder; it makes the checkout there or says why it cannot. Screen test: the first create sends `path` equal to `setupFolder`.
2. Fixed (important): with setup ticked and no folder to show, the form creates nothing and says so ("Name the branch or the folder so the form can show where setup runs, or untick setup."). Screen test: "with no folder to show, a ticked create creates nothing and says why".
3. Fixed (important): the folder check expands `~` (`worktree::expand_tilde`) before comparing, as the create does.
4. Fixed: a folder that is not a Project offers no setup at all (`setupSupported` needs the Project, web and native).
5. Fixed: a background job's row says "Starting setup" while the setup terminal opens. Cancel there is still a no-op, as it already was during Registering.
6. Fixed: a spawn reports setup only when the Project lets agents' checkouts run it (`admit_agent_setup` returns none otherwise), as `perch guide` says.
7. Fixed: a launch task that panics after setup was admitted also says setup is running (`setup_note`).
8. Fixed: the hub and `for_remote` also drop `setupFolder`; the hub test and the unit test check it.
