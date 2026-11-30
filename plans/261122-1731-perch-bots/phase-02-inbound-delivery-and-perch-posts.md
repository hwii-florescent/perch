---
phase: 2
title: "Inbound delivery and Perch posts"
status: done
priority: P1
effort: "4-5d"
dependencies: [1]
---

# Phase 2: Inbound delivery and Perch posts

## Goal

The source-independent engine: an event from any source becomes a message in the bot's session or a refusal, and the
agent's reply goes back to the thread it came from, with the outbox and Retry. Tested with a fake source.

## Scout first

`server/agent_mail.rs` (the `World` seam and `pass`), `server/inbound.rs` (hold), `server/reporter.rs` and
`native_ui/transcript.rs` (how a turn's final reply is read), `server/suggestions.rs` (cards and `suggestion.act`),
`stock-ui/terminal-decisions` (the Pending decisions dialog).

## Requirements

- **Source seam** (one trait in `crates/perch-core/src/bots/source.rs`): fetch events after a stored cursor; post text
  or a file to a thread; refuse with a note; each event carries source, thread id, sender id and name, text, the
  source's own event id. Cursors and seen event ids are stored, so a restart or catch-up never delivers twice.
- **Allowlist:** a sender not on the bot's list gets the refusal note (privately where possible) and the event is a
  "refused" row in the bot's chat; nothing reaches the agent.
- **Delivery:** a new `MailKind::External` queued through the existing engine with a banner naming source and sender;
  the thread is remembered against the turn that consumes it.
- **Posting:** at that turn's end, the final reply from the transcript is posted to its thread; with Hold in an
  outbox it becomes a Pending decision (Post, Edit, Discard) instead. A job's `perch report` goes to the thread of the
  message that started it. `perch reply [--file <path>] <text>` posts mid-turn to the current thread, only from the
  bot's own session or its sub-sessions.
- **Receipts:** every post, refusal and failure is a row in the bot's chat; a failed or unconfirmed post shows Retry
  and is never repeated by itself (the same rule as messages).
- Protocol additions behind `bots.v1`; the chat's sender row (DECISIONS 2026-11-21 D5) shows external senders.

## Test matrix

| Path | Priority |
|---|---|
| [x] Duplicate event ids and a restart mid-catch-up deliver once | critical |
| [x] A stranger's event never reaches the agent | critical |
| [x] `perch reply` from a session that is not the bot or its sub-session is refused | critical |
| [x] Busy agent: two messages from two threads; each reply goes to its own thread | high |
| [x] Outbox: Edit changes what is posted; Discard posts nothing | high |
| [x] A post that times out shows Retry and is not re-sent | high |

## Success criteria

Engine tests with a fake source pass; a haiku bot answers through the fake source end to end in an isolated core.

## Outcome

- [x] Source seam `bots/source.rs` (`Source`: fetch after a cursor, post, refuse) and `FakeSource` (in memory, or a
  folder under `PERCH_BOTS_FAKE_DIR` for probes). The `fake` kind is offered only when that variable is set.
- [x] Cursors and seen events in `bot_cursors`/`bot_events` (unique per bot, source and event id; cursor moved in the
  same transaction), keyed by the bot, not its lead session.
- [x] Allowlist: a stranger's event is a `refused` row and a refusal post; nothing reaches the agent.
- [x] `MailKind::External` through `pass()`: one message per turn, only to an idle lead with no earlier outside turn open,
  banner `──── Perch external from <source> "<name>" ────`; the turn is found again by the banner's message id.
- [x] Turn end posts the final reply (`posting: outbox` holds it as a Pending decision: Post, Edit, Discard); a job's
  `perch report` posts to its thread; `perch reply [--file]` only from the bot or its sub-sessions.
- [x] Receipts, refusals and failures as rows in the bot's chat; failed or unconfirmed shows Retry, never re-sent alone;
  a post in flight when the core stopped is unconfirmed at boot.
- [x] Tests: `server/bot_engine/tests.rs` (the matrix above), `bots/source.rs`, `agent_mail.rs` banner, perchd
  `perch reply` parsing, `stock-ui/chat/BotPosts.test.tsx`, `stock-ui/terminal-decisions/main.test.tsx` (outbox).
- [x] End to end: `e2e/bots-fake-source.probe.ts` (isolated core, claude-haiku-4-5): an allowed sender's question is
  answered in its thread once, a duplicate event is ignored, a stranger is refused.

## Review fixes

Each finding of the phase-2 review (all 11 accepted), with the commit on `nm/bots` that fixes it and the test that
fails without it. Tests are in `server/bot_engine/tests.rs` unless named otherwise.

- **H1: bound to the message's own turn.** `163207a3`. `settle` reads each open message's turn by the id its banner
  carries; `perch reply` and job creation use the turn the lead runs now (`current_turn`), never "the latest open
  event". The delayed turn-end worker is gone. Tests: `a_slow_outside_turn_after_an_ordinary_one_is_answered_from_its_own_turn`
  and `an_ordinary_turn_during_an_outside_turns_settlement_answers_no_message`.
- **H2: reconciled every round, unresolved when unprovable.** `163207a3`. The poll loop settles each lead's open
  messages from its transcript and lifecycle every round, so boot, a lost turn end, a late confirmation and a reattach
  are all caught up. A message whose banner the whole transcript of a lead idle for 30 s lacks, or whose lead is gone,
  becomes a `delivery` receipt in state `unresolved` with Deliver again and Dismiss; Perch never resends it. Tests:
  `a_turn_end_missed_by_a_restart_or_a_late_confirmation_is_still_answered` and
  `an_unconfirmed_message_with_no_banner_is_unresolved_and_never_sent_again`, plus `BotPosts.test.tsx`.
- **H3: a card's destination before launch, one provenance check.** `ff712f8e`. A job started from a card inherits
  the card's message (or none) into `bot_jobs` before it is reserved. `perch reply` and reports share `job_of`, which
  requires the job to still be a sub-session of the lead that started it. Test:
  `a_job_follows_its_cards_thread_and_a_promoted_one_posts_nothing`.
- **H4: one transaction per decision.** `842db92c`. A refusal and its note, the mail and its event link, and an
  answer and its post are each written together (`settle_bot_event`, `queue_bot_event_mail`); connector I/O stays
  outside. Test: `a_decision_that_fails_halfway_leaves_the_event_as_it_was`, which injects faults with SQLite triggers.
- **H5: revocation at the claim.** `c8102b57`. A poll decides with the bot as it is after the fetch. External mail is
  claimed only if its bot, source and sender still hold (`claim_external_mail`), and Save withdraws what waits
  (`withdraw_revoked`, event `revoked`). Test: `a_revoked_sender_never_reaches_the_agent`.
- **M6: never-claimed posts at boot.** `886cab47`, `61225a8b`. Boot marks `posting` posts unconfirmed, then sends what
  is still `queued` once. Test, through the real boot: `at_boot_a_never_claimed_post_goes_once_and_a_claimed_one_waits_for_retry`.
- **M7: actionable posts beyond the window.** `886cab47`. `bot_posts_shown` adds every held, failed, unconfirmed or
  unresolved post to the latest 50. Test: `an_old_post_that_waits_for_the_person_stays_shown`.
- **M8: staged attachments.** `06b11531`. `perch reply --file` copies the file, bounded to 20 MiB, into
  `~/.perch/bot-files/<bot>/` (`uploads::stage_copy`, never swept; removed with the bot). Post and Retry send that
  copy. `FakePost` records the posted bytes. Test: `a_held_or_retried_file_posts_the_bytes_checked_at_submission`.
- **M9: deleting a stopped lead.** `fdbce47c`. `delete_session` is one transaction. Before the lead's mail goes,
  events whose mail was still queued, held or undelivered are new again; uncertain ones become unresolved. Test:
  `deleting_a_lead_returns_only_what_certainly_never_reached_it`.
- **M10: the turn read back to its anchor.** `163207a3`. A turn whose banner is before the window is read further
  back (`read_back`, `NativeBridge::load_older`) before it is judged. A reply's turn is judged from the banner on,
  never from the window. Test: `a_turn_longer_than_the_window_is_read_back_before_it_is_judged`.
- **M11: bot posts only for an opt-in.** `e82247f9`, `840f4b04`. `inbound.get` takes optional `bots` (protocol.rs
  and protocol.ts). Posts go only when it is set or the connection listed bots. Clients set it when the core
  advertises `bots.v1`. Test: `server::bots::tests::inbound_state_carries_a_bots_posts_only_for_those_that_opted_in`.
- **Baseline: `native_ui::codex::tests::closing_the_terminal_stops_both_native_children`.** It passes in a detached
  checkout at `d6537e05` and at `2fbddd8f`. On `nm/bots` it passes five times in isolation and in the full suite.
  The reviewer's failure did not reproduce. It is a timing test of real child processes, so no bots commit was changed.

Verified: `cargo test -p perch-core` (1016 library tests), `cargo test -p perchd`, `npm test` (1510), and
`cargo clippy --workspace --all-targets` with no new warnings. rustfmt is clean on the changed files.
`e2e/bots-fake-source.probe.ts` passed on claude-haiku-4-5: the reply was posted once, and the stranger was refused.

