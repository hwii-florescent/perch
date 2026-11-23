# Review: Perch bots integration fixes

Reviewed `cc2cdfac..7d3225f5`. **Hold the merge: 0 critical, 2 high, 4 medium, 0 low.** Both suites passed. The remaining risks are at configuration, delivery, and persistence boundaries.

## Prior finding checks

| Finding | Verdict |
|---|---|
| H1 — WebSocket trace | Fixed. Core and desktop use the transport filter; the ingress test stores a synthetic credential over a real socket with tracing and the `log` bridge enabled. |
| H2 — Malformed Telegram id | Fixed for the reported leak. The parser no longer echoes an unstructured token; the malformed replacement regression checks the post receipt, database, and logs. |
| H3 — Retirement | Partial. Fetch commits, `kept`, and direct post claims are fenced; the real Telegram and Slack mocks stop between parts and preserve already-in-flight outcomes. GitHub and Linear still have no close guard; a refusal can get stranded at the new fence. |
| H4 — Save validation | Fixed for a rejected GitHub lookup: Slack and both slots survive. A failure after cleanup still has a separate data-loss path. |
| M1 — Status snapshots | Fixed. The watcher compares against the last published problem map; a worker-like transition and recovery both broadcast without new events. |
| M2 — Schedule Telegram route | Partial. A normally bound row rejects a different bot and resumes with a same-bot rotation; target replacement can bypass the binding entirely. |
| M3 — Part checkpoints | Fixed on a successful DB write. Restart resumes at the first unconfirmed part, but a failed checkpoint does not stop the next send. |
| M4 — Job origin | Fixed for the long-turn path. Both card entry points and direct Start share read-back and resolve once. The test checks both card links and bindings, but refuses Start at admission to avoid launching a real agent, so it does not assert the persisted Start task. |
| M5 — Slack reply pagination | Fixed. The mock makes page two return 429 and checks that its cursor is retried, both pages are delivered, and catch-up completes. |
| M6 — Single-flight polling | Fixed for unrelated-source blocking. A parked source stays single-flight while a second bot keeps polling. The test uses fake sources, not a real schedule tick or Slack socket. |

## High

1. **Retired GitHub and Linear connectors can start new requests with removed credentials.** `crates/perch-core/src/bots/source.rs:111–117` defaults `close()` to a no-op. GitHub keeps a token across its repository sweep (`crates/perch-core/src/bots/sources/github.rs:1331–1356`), and neither its request boundary (`:781–806`) nor Linear's (`crates/perch-core/src/bots/sources/linear.rs:592–602,685–686,1037–1071`) checks retirement. Clear/Delete can return while a parked request is finishing; additional requests afterward still use the retired token. The DB fence only discards their results. **Fix:** make retirement close request admission for every network connector; check each request or page, and retain the outcome of requests already admitted. Test a blocked first request, Clear, and the absence of a second provider call.
2. **A schedule can send an unbound Telegram reply if the target disappears and returns.** After claiming under the *schedule* generation (`crates/perch-core/src/server/bot_engine.rs:263–290`), the schedule adapter treats a missing target during `bind` as successful and looks the target up again during `post_reporting` (`crates/perch-core/src/bots/sources/schedules.rs:391–404,418–429`). Remove the schedule and Telegram together after the claim, then restore both between those lookups: the post can send via the restored connector without ever saving the identity. A partial reply can then Retry into a different bot’s private chat. A pre-fix partial row is also unbound and cannot safely be bound to whatever token is current on upgrade. **Fix:** resolve and fence the target alongside the claim, require a persisted Telegram identity before sending, send through that same connector, and refuse to guess the route of legacy partial rows.

## Medium

1. **Retirement can strand a refusal in `queued` until restart.** `decide` commits the event as `refused` and inserts the post before the fenced claim (`crates/perch-core/src/server/bot_engine.rs:195–212,263–276`). If retirement lands between the two, the only live sender returns without claiming; later polls only decide `new` events, and the queue drain only runs at boot (`crates/perch-core/src/server/mod.rs:855–860`). **Fix:** dispatch refusals through the regular queued-send path and give unclaimed rows bounded live recovery, or atomically admit the refusal with its decision.
2. **Checkpoint failure still allows later parts out.** The callback only logs a failed DB write (`crates/perch-core/src/server/bot_engine.rs:316–326`; `crates/perch-core/src/db/bots.rs:1121–1130`). If the core stops during the next part after that error, Retry repeats a part Perch already knew the provider took. **Fix:** make the callback fallible and stop before another request when a checkpoint is not durable; preserve an unconfirmed receipt and test an injected write failure.
3. **A late rejected Save can still remove working credentials without saying so.** Cleanup runs before the final DB transaction; `saved?` returns before the broadcast (`crates/perch-core/src/server/bots.rs:295–315`). The transaction can still refuse, e.g. if the selected project was deleted during the GitHub lookup (`crates/perch-core/src/db/bots.rs:455–467`). The saved source list then still names Slack, but its credentials are gone. **Fix:** make cleanup recoverable or report exactly which slots were removed and broadcast that change on the late failure path too. Add a fault-injected Save regression.
4. **An async card request can cross a lead’s run reset.** Authentication is performed before the handler enters either suggestion path (`crates/perch-core/src/server/agent.rs:285–309`). Both paths now await transcript read-back before insertion (`crates/perch-core/src/server/suggestions.rs:101–110,158–167,184–202`). The DB chooses the *current* run at insert (`crates/perch-core/src/db/suggestions.rs:64–75`), so an old request parked in paging can create a card in the replacement run and potentially acquire that run’s origin. **Fix:** capture the authorised run before paging and compare it in the insertion transaction; also reject an origin from a changed transcript incarnation. Test a reset while paging is parked.

## Verification

- In a detached `7d3225f5` checkout with pinned Ghostty and Zig 0.16, `cargo test -p perch-core` passed (1,140 passed, 2 ignored, including protocol parity). `npm ci` and `npm test` passed (1,520 tests). The original-fix regressions listed above passed; the remaining findings are from source interleavings and failure-path inspection, not end-to-end reproductions.
- No schema DDL or protocol definitions changed in this range; checked the route/checkpoint updates against the existing fields. `git diff --check` was clean. No lock-order deadlock found in the inspected commit/claim paths. Removed the detached checkout; no code, installed app, or real credentials were touched.

**Unresolved:** Owner-opted live connector checks remain unrun.
