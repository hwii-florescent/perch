# Adversarial re-review: bots home, round 7

**DO NOT MERGE.** One blocker, one should-fix, no nits. Reviewed `24ecc8a5..245f8437` on `nm/bots-home`. Line numbers refer to `245f8437`.

## BLOCKER

1. **Start still leaves the old run’s children attached when perchd sees the exit before the lifecycle registry does (round-six S2).** `crates/perch-core/src/server/bots.rs:37–54,951–981,1124–1130`; `crates/perch-core/src/server/sub_sessions.rs:525–556`; `crates/perch-core/src/agent_fleet.rs:2235–2271`. The new test covers both lock orderings, but in both it has already signalled `ProcessExited` before Start (`server/sub_sessions.rs:2248–2259,2278–2300`). In ordinary use, a bot lead can quit with a child still running while the core is closed. On reopening, the core marks the old runtime `Reconnecting`; recovery finds no live process and returns without recording a lifecycle exit (`server/mod.rs:749–765`; `server/recover.rs:29–51`). The bot is nonetheless listed stopped and Start confirms the group is gone. The new promotion helper skips the stale `Reconnecting` snapshot, then the fresh launch removes it or the resume advances it to `Reconnecting` without publishing the intermediate `Exited` transition. The old child still belongs to the restarted lead instead of becoming an ordinary session, contrary to `docs/DECISIONS.md:320–322`. The same mismatch is possible before the PTY exit callback publishes its signal. **Fix:** Before replacing or resuming an existing bot run, settle its children under the operation lock using the daemon’s confirmed group exit, not an already-processed lifecycle event. Preserve the explicit Stop/Close choice and do not proceed on unknown group state. Cover a replacement with a stale lifecycle snapshot and assert that the old child is detached before the launch runs.

## SHOULD-FIX

1. **The backup permission test changes the umask for the entire parallel test process.** `crates/perch-core/src/db/bots.rs:1449–1470`. With a stricter inherited mask, unrelated fixtures created during this test get wider permissions; a panic before the restore leaves that mask in place for the rest of the run. **Fix:** Set `022` in a subprocess that owns the disposable database and check both backup modes there.

## Round-six closure

| Finding | Result |
| --- | --- |
| B1 — Stale remote default breaks placement | Fixed. `base_ref` now verifies the remote ref names a commit before using it; a dangling default falls back to `HEAD`. The job selects the Workspace whose path matches the Project root and passes that Workspace to worktree creation (`worktree.rs:754–769,799–825`; `server/bots.rs:615–629`; `server/sub_sessions.rs:643–666`). |
| B2 — Delete forgets the bot after a failed unlink | Fixed. Stop reports cleanup failure, Delete propagates it before forgetting the bot, and only a missing session—not a lookup error—counts as nothing to remove. Session Close also stops through this path (`server/bots.rs:1338–1387,1443–1455`; `server/session.rs:914–925`). |
| B3 — Upgrade publishes a readable history backup | Fixed for newly created copies. Bots, Quickchat and run identity share the same helper, which creates a `0600` staging file before SQLite writes and renames the completed file (`db/bots.rs:440–456`; `db/mod.rs:119–202`). |
| B4 — Interrupted Quickchat copy authorizes deletion | Fixed. A partial copy is not published; an existing empty or invalid backup fails the check before old sessions are deleted (`db/mod.rs:156–202`; `server/session.rs:425–437,1182–1226`). |
| S1 — Codex size check excludes the Perch pointer | Fixed for the packaged launch. The check uses the same TOML encoding as the runtime on the combined pin, text, and pointer; the test covers the encoded limit and one byte over (`server/bots.rs:1186–1212,3689–3728`; `agent_runtime.rs:1141–1169`). |
| S2 — Start supersedes pending natural-exit promotion | Partially fixed. Both lock orderings work after the lifecycle exit is recorded; a confirmed group exit with a stale lifecycle snapshot remains open. See blocker 1. |

Same-account escalation and accepted retention of Codex argv/launch records or provider copies are out of scope. The November amendments stay in force: no automatic soul import, Codex launch text as developer instructions, and Codex, Pi and OMP remain selectable.

`git diff --check 24ecc8a5..245f8437` passed. Disposable probes confirmed Git’s dangling-default fallback and SQLite’s `0600` staging behavior, and showed why an empty backup needs the `sessions` check. The lifecycle finding is from source tracing. I did not rerun the branch suites, contact the installed daemon, or run live agent turns.

**DO NOT MERGE** until Start settles children for a confirmed natural exit even when the lifecycle record has not caught up.
