# Adversarial re-review: bots home, round 8

**MERGE.** Both round-7 findings are fixed. I found no blockers, two should-fixes, and no nits in `245f8437..65cc073b` on `nm/bots-home`. Line numbers refer to `65cc073b`.

## BLOCKER

None.

## SHOULD-FIX

1. **Start proceeds if detaching children fails.** `crates/perch-core/src/server/bots.rs:1121–1127`; `crates/perch-core/src/server/sub_sessions.rs:553–570`; `crates/perch-core/src/db/sub_sessions.rs:307–328`. If the detach transaction fails with a transient SQLite write error and later writes succeed, Start can replace the run with its old children still attached. The helper logs the error and returns the same empty list it returns when there are no children. **Fix:** Surface the detach error to Start and refuse the launch with a retryable message. Keep the explicit Close all skip as a successful no-op.
2. **The stale-record regression does not cover resuming the same lead.** `crates/perch-core/src/server/bots.rs:2072–2092,2183–2260,1147–1177`. The test puts the old lead in `crew`, not the bot's home, and the launcher does not check which session Start passes it. The test proves detachment before a replacement but would miss a future change that only detaches on replacement and leaves children attached when owners restart a bot already in its home. **Fix:** Put the fixture lead in the bot's home and assert that the launcher receives the original session ID and the expected resume conversation.

## NIT

None.

## Round-7 closure

- **Stale lifecycle record:** Fixed on the normal path. Start holds the bot lock, then checks the old lead's whole process group and detaches its children under the same operation lock the natural-exit worker uses. This happens before Start chooses whether to reuse or replace the session and does not require the lifecycle record to say `Exited`. `Alive` and `Unknown` stop Start before detachment, and a pending Close all still suppresses detachment (`server/bots.rs:1104–1127,1389–1409`; `server/sub_sessions.rs:525–556`). The round-7 fixer also reported a live same-lead resume; I did not repeat it.
- **Process-wide test umask:** Fixed. The parent runs the exact backup test in a separate process; only that process sets `022` and checks that both backup files are `0600` (`db/bots.rs:1449–1500`). The parent also verifies that one test ran, so an incorrect filter cannot silently pass.

Same-account escalation and threats already accepted in `DECISIONS.md`, including Codex launch-argument retention, are out of scope. The scoped diff does not change the amendments on soul import, Codex developer instructions, or agent selection.

`git diff --check` and seven distinct focused `perch-core` tests passed on the pinned revision, including the stale-record, exit-order, Close all and resume cases. The backup test also passed with an inherited `077` umask. The tests used an isolated in-process daemon; I did not contact the installed daemon or run live agent turns.

**Verdict: MERGE.**
