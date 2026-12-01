# Review round 3: worktree setup command (main...HEAD)

Reviewer: Claude `code-review` skill at high effort (the review gate's fallback; see the cook report for why pi was not run).

I found 5 findings: 2 important and 3 nits. Nothing was compiled or run. Each finding comes from reading `git diff main...HEAD` and tracing callers. No `CLAUDE.md` governs this repo, so the conventions check used the root `AGENTS.md` and `crates/perch-native/AGENTS.md`.

```json
[
  {
    "file": "crates/perch-core/src/hub/workspace.rs",
    "line": 182,
    "summary": "The hub can pass a setup command to another computer. The branch claims it never does (`hub.rs` comment, ARCHITECTURE, commit 39cab84d), but `worktree.job.start` aimed at another computer goes through the hub's own forwarding in `hub/workspace.rs`, not `route_worktree_request`/`for_remote`. That forwarding (`target()`) only removes `hostId`, so `runSetup` reaches the other computer. The same happens for a `worktree.create` with a host-qualified `parentWorkspaceId`. Fix: also remove `runSetup` in `target()`, or refuse a forwarded create that carries it, and add a hub test for `worktree.job.start`.",
    "failure_scenario": "A client sends {type:'worktree.job.start', hostId:'box', runSetup:'pnpm i', ...} to the hub. `has_qualified_id` is false but `explicit_host` is true and the request is a job, so it is forwarded with runSetup still in it. If that computer has `project.setup.v1` and the same saved command, it runs the command, against the 'local only' rule in DECISIONS and ARCHITECTURE.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/mods-runtime/react/sdk.mjs",
    "line": 339,
    "summary": "On the native app, a cloned copy of the sidebar or worktree menu cannot create worktrees once a project has a setup command. `setupSupported` only checks the core's capability, so the clone's create form shows the setup box ticked and sends `runSetup`. But `perch.rs` `ask` refuses `runSetup` from any copy whose id is not `worktree` or `sidebar` (`runs_setup`/`draws_worktree_menu`). Fix: give the screen `setupSupported` only when the module may ask it (a host flag from `draws_worktree_menu`), or drop `runSetup` there instead of failing the whole create.",
    "failure_scenario": "Someone runs `perch mod clone stock:sidebar my-sidebar` and saves a setup command for a project. In my-sidebar's worktree menu the form shows 'Run setup' ticked, and Create fails with 'Only Perch's worktree menu sets or runs a project's setup command.' The person has to untick the box every time to make a worktree.",
    "severity": "important"
  },
  {
    "file": "packages/web/src/stock-ui/worktree/main.tsx",
    "line": 538,
    "summary": "The create form can show a folder that is not where setup runs. When the person did not edit the path, the label shows `${defaultRoot}/<slug>`, but the form sends no path (line 232) and the server picks the final, 'possibly suffixed' path. The core checks only the command, so setup runs wherever the server put the checkout. DECISIONS says the form shows the command 'with the computer and the new folder'. Fix: send the shown path when setup is ticked, or have the core skip setup when the final path differs from the one shown.",
    "failure_scenario": "`/wt/feat-x` already exists, or start-from derives a branch that the server suffixes. The form says 'on this computer, in /wt/feat-x', and the command runs in `/wt/feat-x-2`, a folder the person never saw.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/protocol.rs",
    "line": 1077,
    "summary": "Older clients get stuck rows. The new `done` status is sent in `worktree.jobs` to every connected client, with no capability check. A client from before this change shows a `done` row as a running job ('Created…' with a spinner) with no Cancel or Dismiss, until a newer client dismisses it. Fix: send `done` rows only to clients that support `project.setup.v1`, or make the row show sensibly on older clients.",
    "failure_scenario": "Breaks root AGENTS.md: 'New fields default/optional; new message families capability-gated for older peers.' A paired phone or other client on an older build sees the background create from a newer desktop as a spinning row that never finishes and has no Dismiss.",
    "severity": "nit"
  },
  {
    "file": "crates/perchd/src/agent_cli.rs",
    "line": 506,
    "summary": "Every `perch spawn --worktree`, and every bot job (`start_with` runs `agent_setup` for `bot_job` too), now prints a setup line even when the project has no setup command: 'setup: not run. This Project has no setup command. Nothing ran.' The doc comment says the line is absent only for 'no checkout, or an older core', so it is printed for almost every spawn. Fix: leave `setup` out of the spawn answer when the project has no command, or don't print the 'no setup command' case.",
    "failure_scenario": "A lead agent in a project with no setup command spawns ten `--worktree` children. Each answer carries a 'setup: not run' line that is noise for the agent and suggests something was skipped.",
    "severity": "nit"
  }
]
```

## Disposition (lead of this sub-session)

The round-3 verdict was request changes (2 important findings). That was the last review round the gate allows. The two important findings were verified and fixed after it, in 3a443cde, and no reviewer has looked at that commit.

1. Fixed in 3a443cde: `hub::workspace::target` drops `runSetup` from every request it forwards to another computer; the test `a_remote_is_never_asked_to_run_a_setup_command` covers `worktree.job.start` with `hostId` and `worktree.create` with a host-qualified `parentWorkspaceId`.
2. Fixed in 3a443cde: on the native app `coreCan("project.setup.v1")` is false in any copy but the worktree menu's, so a cloned sidebar shows no setup box, no "Setup command…" item and sends no `runSetup`; `only_the_worktree_menu_sets_or_runs_a_projects_setup_command` checks `sidebar` against `my-sidebar`.
3. Deferred: the folder label shows `defaultRoot/<slug>` while the core may pick a suffixed path when that folder exists. The command is still the one shown, and the result row and job row name the real checkout.
4. Deferred, as in round 2: older clients have no Dismiss for a `done` row.
5. Deferred: `perch spawn --worktree` prints "setup: not run. This Project has no setup command." when the Project has none. This is accurate, but it is noise.
