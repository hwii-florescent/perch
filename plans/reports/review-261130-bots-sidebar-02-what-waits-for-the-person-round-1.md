Phase 2 is not ready to merge. The stopped-bot exception can outlive the state check that authorized it, and clients can retain a Needs you entry after the last decision is cleared.

1. **Blocker — The lease exception is not synchronized with Start.** `crates/perch-core/src/server/inbound.rs:150` and `crates/perch-core/src/server/suggestions.rs:754` check that the bot is stopped, then mutate its posts or cards without holding the bot lock used by Start. If one window starts the same lead after the check, another window can still post a reply or cancel a task without the now-required lease. The database compare-and-set protects the item’s state, not the bot’s runtime state.

2. **Important — An older snapshot can undo a newer one.** `crates/perch-core/src/server/attention.rs:174` computes and publishes snapshots without serializing those two operations. If one window discards a reply and computes a snapshot showing one remaining job, another window can dismiss that job and publish an empty snapshot before the first window publishes its older one. Both sidebars can then show a job that no longer exists until another attention update.

3. **Important — Bot events bypass the attention bound and its precedence rule.** `crates/perch-core/src/server/attention.rs:146` appends bot events after `list_attention` has already capped the list at 100. With 100 durable events and one waiting bot, the snapshot sends 101 events. If the bot’s open question was pushed out of those 100 by newer events, the bot summary also takes precedence over the question, contrary to the plan.

4. **Important — A confirmed stopped bot can still show disabled decisions.** `crates/perch-core/src/server/mod.rs:1824` only refreshes the stopped flag after the entire process group is gone. If the agent exits but a helper remains alive, `state_of` can already say `stopped` and the core can accept a lease-free dismissal, while an already-open Terminal or Chat still tells the person to take control of an agent that has exited.

5. **Important — A failed Start can move the lead without publishing the change.** `crates/perch-core/src/server/bots.rs:1194` persists the replacement lead before fallible launch preparation. For example, if a stopped bot with a failed reply changes agent and its Codex launch text exceeds the argument limit, Start returns before `announce`. The sidebar can keep pointing to the former lead even though that session can no longer answer the reply.

6. **Important — The new tests miss planned regressions.** `crates/perch-core/src/server/bots.rs:1686` checks steady-state running and stopped bots, but not unknown or non-bot sessions, successful Post without a lease, or a pending card from an earlier run. `crates/perch-native/tests/bot_session_window.rs:120` reads the raw attention event rather than the rendered sidebar reason or status group. A regression that still receives `kind: "bot"` but drops it from By status or the Needs you count would pass that assertion.

`protocol.rs` and `protocol.ts` agree on the optional `generation` and `stopped` fields and the string-valued event kind. `git diff --check` and syntax checks for the changed native JavaScript passed. I did not run the Rust or web test suites because they write build or test artifacts.

VERDICT: REQUEST_CHANGES

## Outcomes

1. Fixed. An answer without the lease runs under the bot's lock and looks at the state there (`while_stopped`). It waits
   for a Start under way and is refused when the bot runs.
2. Fixed. Reading a snapshot and sending it are one step, for the broadcast and for a window's own request.
3. Rejected. The phase file asks for the item "ahead of the list's bound", so that a busy history cannot push a bot out,
   and no client caps the list: there is at most one item more per bot. A question that 100 newer events pushed out is
   sent to no client, so without the bot's item its row would say nothing at all.
4. Fixed. A bot whose agent ended by itself is told as soon as it reads stopped, whatever its agent left running.
5. Fixed. The new session is told as soon as it is the bot's, before anything that can fail.
6. Fixed. Added: Post without the lease, a card of an earlier run, an ordinary session, an unknown state, an answer during
   a Start, and the window's own row (its reason and the Needs you count).
