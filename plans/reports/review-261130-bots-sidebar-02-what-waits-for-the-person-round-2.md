Phase 2 is not ready to merge. A failed Start can strand decisions, and two windows can retry the same external reply.

1. **Blocker — A failed Start can leave a reply with no usable decision pane.** `crates/perch-core/src/server/bots.rs:1208` moves the bot to a fresh session before launch preparation. If the owner switches the bot to Codex and Start rejects oversized launch text, the new session has no `cliProviderId`. The snapshot points Needs you at that session, but `crates/perch-core/src/server/inbound.rs:142` rejects even Dismiss because it is not an agent chat. The old lead can no longer answer the reply either.

2. **Important — Two windows can retry the same reply.** `crates/perch-core/src/server/bot_engine.rs:719` compares only the post’s state. If two stopped-bot windows click Retry on the same unconfirmed reply, the first attempt can reach the recipient but lose its acknowledgement and return to `unconfirmed`. A delayed second request can then claim the same row and send it again. The compare-and-set prevents simultaneous claims, not two answers to the same displayed decision.

3. **Important — A late refresh can bring back a cleared decision.** `packages/web/src/inbound.ts:114` applies every reply in completion order. If an earlier request reads a held reply and stalls, a later refresh can show it discarded before the earlier response restores it. The shared hook affects web Terminal and both Chat clients; the stale chip can remain until another refresh.

4. **Important — The native Terminal retains decisions after the session stops being the lead.** `crates/perch-native/src/workspace/suggestions.rs:135` refreshes inbound state only for current leads, but `:195` keeps counting the cached posts. If a stopped bot switches agents and starts under a new lead, reopening the old session can still show its old reply and enabled Dismiss button. The core correctly refuses the click, but the chip stays.

5. **Important — Newer history can hide an open question behind a bot summary.** `crates/perch-core/src/server/attention.rs:148` checks precedence only against the already-capped durable list. With an open question, a held reply, and 100 newer events, the question falls out of the list and the bot row says “1 reply to post.” The phase requires the open question to take precedence.

6. **Important — The tests can miss regressions in the required behavior.** `crates/perch-native/tests/bot_session_window.rs:120` checks the flat sidebar model, not membership in By status > Needs you. Its chip assertion at `:383` checks presence, not the count, so it passes if the chip counts the job but omits the held reply. The core test at `crates/perch-core/src/server/bots.rs:1908` checks the stopped predicate for unknown and ordinary sessions, not whether the wire handlers reject lease-free actions for them.

`protocol.rs` and `protocol.ts` agree on optional `generation` and `stopped` fields and the string-valued `bot` kind. `git diff --check` and syntax checks for the changed JavaScript passed. I did not run the Rust or web suites because they write artifacts.

VERDICT: REQUEST_CHANGES

## Outcomes

1. Fixed. A session made for a Start becomes the bot's only once the launch text is known to fit, and with its agent
   recorded. A Start refused before that deletes the session and the bot keeps the one it had.
2. Rejected. Retry of an unconfirmed reply is the person's decision to send it again although it may have arrived, and
   the row says so. While the first attempt is queued or sending, a second press is refused by the row's state. A press
   after that answers the reply as it now stands, which is unconfirmed again. Only a press made in the moment before the
   other window's refresh arrives can repeat the choice, and it repeats the choice that person made.
3. Fixed for held messages and posts, and for suggested tasks, which had the same fault: an answer asked for before the
   one shown never replaces it.
4. Fixed. The core also tells the session a bot leaves, and the native window drops what it held of the bot.
5. Fixed. What waits for the person takes the list's places before newer updates do.
6. Fixed for the By status group and for the wire's refusals of an ordinary session and of an unknown state. The chip's
   count already has its own test, `a_bots_posts_count_while_they_wait_and_a_refused_senders_note_never`.
