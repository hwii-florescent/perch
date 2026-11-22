---
phase: 2
title: "Inbound delivery and Perch posts"
status: pending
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
| Duplicate event ids and a restart mid-catch-up deliver once | critical |
| A stranger's event never reaches the agent | critical |
| `perch reply` from a session that is not the bot or its sub-session is refused | critical |
| Busy agent: two messages from two threads; each reply goes to its own thread | high |
| Outbox: Edit changes what is posted; Discard posts nothing | high |
| A post that times out shows Retry and is not re-sent | high |

## Success criteria

Engine tests with a fake source pass; a haiku bot answers through the fake source end to end in an isolated core.
