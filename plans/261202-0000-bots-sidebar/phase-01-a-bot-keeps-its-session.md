---
phase: 1
title: "A bot keeps its session"
status: pending
priority: P2
effort: "1-1.5d"
dependencies: []
---

# Phase 1: A bot keeps its session

## Goal

A bot's session goes only with its bot. Closing its tab, or its agent ending, closes the tab and keeps the session, so
the row stays and Start can resume the conversation. Needs owner decision 2.

## Cause

Both clients end a session whose agent has exited by asking for `session.delete`: native in the
`TerminalEvent::Finished` arm (`crates/perch-native/src/workspace.rs:2676`), web through `finished` → `onClose`
(`packages/web/src/views/PersistentAgentTerminal.tsx`). Every close ends in the core's `delete_session`
(`crates/perch-core/src/server/session.rs`), which for a bot's lead runs `bots::stop` and then deletes the row.
This was read, not run: step 1 proves it before anything changes.

## Files to modify

- `crates/perch-core/src/server/session.rs`: `handle_session_delete` (the only request that deletes one session).
- `crates/perch-core/src/server/bots.rs`: tests.
- `crates/perch-native/src/workspace.rs`: `Finished`, `close`, `close_untabbed`, `put_away`'s words.
- `packages/web/src/closeGuard.ts`, `packages/web/src/views/PersistentAgentTerminal.tsx` or its `onClose` owner.
- Tests: `crates/perch-native/tests/workspace_keys_window.rs`, `packages/web/src/closeGuard.test.tsx`.

## Steps

1. Write the failing check: a bot's lead whose agent was stopped while its tab is open. Confirm that the client asks to
   delete it and that the next Start makes a new session. If it does not, stop and correct this plan.
2. Core: `handle_session_delete` refuses the lead of a saved bot before it stops or settles anything, with the code
   `session_delete_failed` and the text "This is a bot's session. Stop the bot from its row or in Settings > Bots." This
   covers every client, bulk close and older phones. The other callers of `delete_session` keep their behaviour:
   `session.rs:478`, startup (`server/mod.rs:803`) and Project removal (`server/workspace.rs:1470`). Read each first and
   confirm that none is reached by closing a bot's tab.
3. Native: for a session with a `bot_name` and no parent, `Finished`, `close` and `close_untabbed` put the tab away
   and ask nothing. `put_away` says "The bot keeps running." after a close and nothing after an exit.
4. Web: `requestCloseSession` and the `finished` effect call `dismissSessionView` for such a session.
5. Keep what else stops a bot: Kill on its terminal (`bots::stop_from_terminal`), Stop and Delete in Settings. A former
   lead that its bot replaced is an ordinary session, as now.

## Verification

- `cargo test -p perch-core bots`: the new test goes through `handle_session_delete`.
  `start_after_a_stop_resumes_the_same_lead_and_conversation` and
  `a_lead_whose_helper_survives_is_neither_closed_nor_started_again` call the functions below the handler and must not change.
- `cargo test -p perch-native --test workspace_keys_window`: closing a bot's tab sends no `DeleteSession` and leaves the
  row; closing an ordinary agent's tab is unchanged.
- `npm test -w @perch/web -- closeGuard`.

## Risk and rollback

An ordinary session must not be caught by the new rule: it is keyed on the core's `bot_for_lead`, not on a name. Revert
the commits; kept sessions stay valid.
