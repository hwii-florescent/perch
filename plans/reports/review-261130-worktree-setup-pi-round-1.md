# Review of build-worktree-setup-command, pi round 1 (openai-codex/gpt-6.2-sol, high), run by the lead

The branch does not meet the one-shot or Run confirmation contracts. A retried create can run setup twice in the same checkout, and the create form can approve a different folder from the one setup actually uses.

1. **Blocker — Setup can run twice after a lost reply or restart.** `crates/perch-core/src/server/terminal.rs:1274` generates a fresh Run UUID on every setup attempt. If the first create starts setup but its reply is lost, retrying the same branch and path reuses the checkout (`crates/perch-core/src/worktree.rs:654`), and both create handlers call setup again (`server/workspace.rs:778`, `server/worktree_jobs.rs:292`). The second UUID gets a second durable admission, even if the first outcome was unknown. The test at `server/workspace.rs:1977` only repeats a fixed ID against the lower-level Run helper; it never retries a worktree create.

2. **Important — The confirmed folder is only a preview.** `packages/web/src/stock-ui/worktree/main.tsx:232` omits the path unless the user edited it, while line 538 presents the preview as the destination. If `fix-ci` is already taken, a task named “Fix CI” can show `/wt/fix-ci` but run setup in `/wt/fix-ci-2`. The core checks the command and the actual folder’s identity, but never checks that the actual folder is the one the person saw. Both clients share this behavior.

3. **Important — Revoking approval can lose a race with admission.** `crates/perch-core/src/server/terminal.rs:1246` reads the Project setting under the foundation lock, releases it, then claims the Run under a separate lock acquisition at line 1099. If another window turns off the agents switch or replaces the command between those points, the pending setup can still be admitted using the old setting. Check the live setting in the same critical section as the claim.

4. **Important — A successful setup does not leave an Exited terminal.** `crates/perch-core/src/agent_runtime.rs:2503` runs the command and then replaces the wrapper with a login shell. A quick setup can print `[exit 0]` while its session stays Running, because `crates/perch-core/src/server/session.rs:327` marks it Exited only when the terminal process exits. The e2e test checks the file and title, not the promised terminal state.

5. **Important — The spawn route waits for setup terminal startup.** `crates/perch-core/src/server/sub_sessions.rs:419` awaits setup’s blocking daemon calls before scheduling the child at line 427. If the setup terminal’s attach reply stalls, the child waits for that timeout rather than starting alongside setup. The spawn test at line 2098 calls the helper directly with setup absent or disabled; it would still pass if the real spawn path stopped invoking setup entirely.

6. **Important — The hook guard misses launch regressions it promises to catch.** `crates/perch-core/src/shell_integration.rs:678` checks Codex argv, but the flag check has no Codex assertions and the test never checks the launcher’s environment. Setting `CODEX_HOME` in the Codex shell launcher would pass the source scan at line 758. Likewise, adding `--setting-sources=user` in a Claude launch path outside the exercised seams would miss the scan’s exact quoted-token match at line 728.

7. **Nit — Older clients get a finished job they cannot dismiss.** `crates/perch-core/src/server/worktree_jobs.rs:40` includes `done` rows in the same job list sent to every client. An older client connected alongside a new one displays the completed job as `Created…` with neither Cancel nor Dismiss. The new fields are optional in both protocols, but the new status still changes old clients’ behavior.

I found no repository-sourced setup command or remaining forwarding path that sends `runSetup` to a remote host. `git diff --check` passed. I did not rerun tests because the requested review was read-only.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch
