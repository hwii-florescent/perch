# Review gate round 3: worktree setup command (main...HEAD, since 15bd615c, at 14fde47d)

Reviewer: Claude `code-review` skill at high effort, the gate's step-4 fallback. pi was out of usage: "Codex error: The usage limit has been reached" (05:42 UTC, as the lead reported).

I found 6 issues: 2 should be fixed before merging and 4 are nits. Phase 2 found no duplicates to merge. No `CLAUDE.md` exists in the repo, and I found no violation of the user-level one, so there are no conventions findings.

```json
[
  {
    "file": "packages/web/src/stock-ui/worktree/main.tsx",
    "line": 240,
    "summary": "When a project has a setup command, a create that used to work now fails. The box is ticked by default, so `submitCreate` always sends the path the form worked out itself (`${defaultRoot}/${slug(effectiveBranch)}`). Before, it sent no path unless the person typed one, and the server picked a free branch and a free folder. Fix: when the person has not edited the path, have the server pick the path and let the setup check use the path that comes back, or compute the shown folder from the branch the server will actually choose.",
    "failure_scenario": "A setup command is saved. The person creates a worktree with task name 'fix login', then creates another with the same task name. The server picks branch `fix-login-2` because `fix-login` exists. Because a custom path is now given, the target becomes `<root>/fix-login`, which is the first worktree's folder. The target exists with a different branch, so there is no reuse, and `git worktree add` fails ('already exists'). Before this change the server would have created `<root>/fix-login-2`.",
    "severity": "important"
  },
  {
    "file": "packages/web/src/components/WorktreeMenu.tsx",
    "line": 76,
    "summary": "On the web, any package the person picks for the worktree screen gets `setupSupported`, `actions.saveSetup` and a `create` that passes `runSetup` through, because `StockRoute` hands it the same props. The native client refuses `project.setup` and `runSetup` from every copy except the stock `worktree`/`sidebar` ones (`draws_worktree_menu`, and `coreCan` returns false), and `perch.d.ts` says 'another mod is refused'. Fix: give `saveSetup` and `setupSupported` (and pass `runSetup` through) only when the stock screen renders, or apply the same per-copy check on the web.",
    "failure_scenario": "The person picks a third-party package for the worktree screen. On the web it can call `actions.saveSetup('curl … | sh', true)` and then `actions.create({…, runSetup: 'curl … | sh', setupFolder})`. That saves a command and runs it in a new terminal, and also arms it for every agent's checkout. On the native client the same package would be refused.",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/server/sub_sessions.rs",
    "line": 438,
    "summary": "The child agent's first message says the setup command 'is running', but the setup terminal only opens after the child has launched (`open_agent_setup`), and that start can fail. In `start_with`, `note` is filled in as soon as admission succeeds, before `open_worktree_setup` runs. Fix: soften the wording to 'is being started', or say in the answer and the message that setup may not have started when the outcome is `unknown`.",
    "failure_scenario": "perchd does not answer the setup terminal's start, so the outcome is `unknown`. The child has already been told 'The Project's setup command (pnpm install) is running … and may still be changing files'. It waits for or works around an install that never happened.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-core/src/server/worktree_jobs.rs",
    "line": 293,
    "summary": "While a job is at the new 'Starting setup' step, the sidebar row still offers Cancel, and clicking it does nothing. The status is still `running`, but `entry.cancel` was cleared at 'Registering', so `handle_cancel` silently ignores the click. Starting setup talks to perchd, so this window is much longer than the old registration step. Fix: hide Cancel once `cancel` is None (for example, expose a non-running status or phase during setup), or say that the create can no longer be cancelled.",
    "failure_scenario": "The person clicks Cancel while a slow setup terminal is starting. Nothing happens, the row later turns to 'Created; setup started', and the person assumes the create was cancelled.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/stock-ui/worktree/main.tsx",
    "line": 225,
    "summary": "With setup ticked, Create is refused with 'Name the branch or the folder…' even when a branch is named. `customPath` is filled in only when `defaultRoot` is known (it comes from the `worktree.list` reply), and is otherwise empty. Fix: when `defaultRoot` is missing, say the default folder is not known yet and ask for a folder, or let the server's path come back.",
    "failure_scenario": "The menu opens and the list reply has not arrived yet, or failed (so no `defaultRoot`). The person types branch `feat-x` and clicks Create. The error tells them to name the branch, which they already did.",
    "severity": "nit"
  },
  {
    "file": "docs/DECISIONS.md",
    "line": 26,
    "summary": "The new decision entry names a plan, `plans/261130-2054-agent-skills-and-hooks/`, that does not exist in `plans/`. The name also looks like it came from a different decision. Fix: point it at the real plan or report for the setup command (for example the `plans/reports/review-261130-worktree-setup-*` files), or remove the reference.",
    "failure_scenario": "A maintainer follows the plan link from the decision and finds nothing. `docs/DECISIONS.md` is the record of approved UX, so the broken reference loses where this decision came from.",
    "severity": "nit"
  }
]
```

## Disposition (lead of this sub-session)

Verdict: REQUEST_CHANGES (two important findings). Both important findings and two nits were fixed in the commit after this round; that commit has had no further review round, as the gate allows three.

1. Fixed (important), by undoing the round-2 change: an untouched path is again left to the server, so a taken name gets its free `-2` folder and the create succeeds as before. Setup then runs only if that folder is the one the form showed; otherwise it is skipped, and the answer says where the checkout went. This is what pi's round-1 finding 2 required (never run in a folder the person did not see). The two cannot both hold unless the form knows the server's choice before it asks, so a taken name now skips setup with a stated reason instead of failing the create. Screen test: an untouched path is not sent.
2. Fixed (important): on the web, a package chosen for the worktree screen gets `setupSupported: false`, no `saveSetup`, and a `create` that drops `runSetup` and `setupFolder` (`StockRoute`'s new `forChosen`), matching the native client's per-copy refusal. Test `components/WorktreeMenu.test.tsx` fails if the create passes `runSetup` through (mutation-checked).
3. Fixed: the child's note says the setup command "is starting" in its own terminal, not "is running".
4. Not fixed, pre-existing: Cancel during Registering was already a no-op before this branch, and setup lengthens that window. Hiding Cancel needs a job status the clients know, which is a protocol change.
5. Fixed: with no default folder known, the message says so and asks for a folder instead of asking to name the branch.
6. Rejected: the plan `plans/261130-2054-agent-skills-and-hooks/` exists on main (commit 1d3f8cf9). This branch was cut before it was added, so the reference resolves once merged.

Checks after the fixes: perch-core 1275 passed; vitest (worktree, WorktreeMenu, mod-root, stockRoutes, sidebar) 34 passed; full `npm test` 1597 passed, with only the 4 `chromeViews` failures that also fail on the base commit; build and `check:stock-ui` pass; e2e `worktree-setup.spec.ts` passed; fmt OK; clippy shows no new warnings.
