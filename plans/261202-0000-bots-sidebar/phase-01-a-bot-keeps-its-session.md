---
phase: 1
title: "A bot keeps its session"
status: done
priority: P2
effort: "1-1.5d"
dependencies: []
---

# Phase 1: A bot keeps its session

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (REQUEST_CHANGES, round 3; its five findings are fixed and were not reviewed
again). Rounds 1 and 2 were Claude's `code-review` at high effort, as pi was out of usage. 2026-12-02

## Goal

A bot's session goes only with its bot. Closing its tab, or its agent ending, closes the tab and keeps the session, so
the row stays and Start can resume the conversation. Owner decision 2.

## Cause

Both clients end a session whose agent has exited by asking for `session.delete`: native in the
`TerminalEvent::Finished` arm (`crates/perch-native/src/workspace.rs:2676`), web through `finished` → `onClose`
(`packages/web/src/views/PersistentAgentTerminal.tsx`). Every close ends in the core's `delete_session`
(`crates/perch-core/src/server/session.rs`), which for a bot's lead runs `bots::stop` and then deletes the row.
Proven on 2026-12-02 before anything changed, by `crates/perch-native/tests/bot_session_window.rs`: a real core, a real PTY and
a stand-in `claude`. After Stop with the bot's tab open, the core's `sessions` table was empty and the bot still named the
deleted session, so the next Start could only begin a new conversation.

## Files to modify

- `crates/perch-core/src/server/session.rs`: `handle_session_delete` (the only request that deletes one session).
- `crates/perch-core/src/server/bots.rs`: tests.
- `crates/perch-native/src/workspace.rs`: `Finished`, `close`, `close_untabbed`, `put_away`'s words.
- `packages/web/src/closeGuard.ts`, `packages/web/src/views/PersistentAgentTerminal.tsx` or its `onClose` owner.
- `packages/web/src/modCommands.ts` and native's `session.close`: the typed command refuses a bot's session and says why.
- Tests: `crates/perch-native/tests/bot_session_window.rs` (new), `crates/perch-native/tests/workspace_keys_window.rs`,
  `packages/web/src/closeGuard.test.tsx`.

## Steps

1. Write the failing check: a bot's lead whose agent was stopped while its tab is open. Confirm that the client asks to
   delete it and that the next Start makes a new session. If it does not, stop and correct this plan.
2. Core: `handle_session_delete` refuses the lead of a saved bot before it stops or settles anything, with the code
   `session_delete_failed` and the text "A bot keeps its session: it cannot be closed. Stop in Settings > Bots ends its agent." This
   covers every client, bulk close and older phones. The other callers of `delete_session` keep their behaviour:
   `session.rs:478`, startup (`server/mod.rs:803`) and Project removal (`server/workspace.rs:1470`). Read each first and
   confirm that none is reached by closing a bot's tab.
3. Native: for a session with a `bot_name` and no parent, `Finished` and `close` put the tab away and ask nothing;
   `close_untabbed`, which has no tab to put away, is refused with the reason. A close says "This does not stop the bot.",
   which is true of a stopped bot too; an exit says nothing.
4. Web: closing a bot, or its agent ending, takes it out of its split and the strip (`dismissBot`): to a neighbouring tab, an
   open file, or from the bot's home to the app's home screen. A terminal of the ended process is never shown for the bot's next run.
   Bulk closes (Close all sessions, a selection of rows, a folder's ×) leave bots out.
5. Keep what else stops a bot: Kill on its terminal (`bots::stop_from_terminal`), Stop and Delete in Settings. A former
   lead that its bot replaced is an ordinary session, as now.

## Verification

- `cargo test -p perch-native --test bot_session_window`: Stop with the tab open, the agent's own `/exit` and a closed tab each
  keep the session, and Start resumes the same conversation in it.
- `cargo test -p perch-core bots`: the new test goes through `handle_session_delete`.
  `start_after_a_stop_resumes_the_same_lead_and_conversation` and
  `a_lead_whose_helper_survives_is_neither_closed_nor_started_again` call the functions below the handler and must not change.
- `cargo test -p perch-native --test workspace_keys_window`: closing a bot's tab sends no `DeleteSession` and leaves the
  row; closing an ordinary agent's tab is unchanged.
- `npm test -w @perch/web -- closeGuard`.

## Risk and rollback

An ordinary session must not be caught by the new rule: it is keyed on the core's `bot_for_lead`, not on a name. Revert
the commits; kept sessions stay valid.
