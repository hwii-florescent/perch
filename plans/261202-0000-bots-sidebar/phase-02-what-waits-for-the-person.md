---
phase: 2
title: "What waits for the person"
status: pending
priority: P2
effort: "2-2.5d"
dependencies: []
---

# Phase 2: What waits for the person

## Goal

The core says once, for both clients, that a bot needs the person and why, and everything it counts can be answered where
the row leads. Needs owner decision 1.

## Design

`attention::snapshot` adds one **derived** event per bot that has a lead and something waiting. It is worked out from
the rows each time and never stored, so it cannot go stale and needs no migration:

| Field | Value |
| --- | --- |
| `id` | `bot:<bot id>` |
| `sessionId` | the bot's lead |
| `kind`, `requiresAction`, `certainty`, `read` | `bot`, true, `verified`, true |
| `summary` | the kinds that wait, joined with ", ": "2 jobs to approve", "1 reply to post", "1 reply not sent", "1 message may not have arrived" |
| `occurredAt` | the oldest waiting item's time |

Counted: suggestions in state `Pending` of the lead's current run; posts in `held`; in `failed` or `unconfirmed`; in
`unresolved`. Not counted: refused senders, source problems, schedule runs, held messages from other sessions.
A lead that already has an open question or failure gets no bot event: its row shows that reason first.

Clients need no new rule. They already treat `requiresAction` as a need and print `summary` for a kind they do not
name (`attention.ts` `needsYou`, `reasonLabel`; `navigation.rs` `needs_you`, `need_reason`; `sidebar.rs`
`reason`). The hub keeps attention local, so a remote host's bots claim nothing.

## Files to modify

- `crates/perch-core/src/server/attention.rs`, `crates/perch-core/src/db/bots.rs` (one query for the counts and oldest time).
- `crates/perch-core/src/server/bot_engine.rs` (`announce`, `act`), `server/suggestions.rs` (`announce`), `server/bots.rs` (`announce`).
- `crates/perch-core/src/protocol.rs`, `packages/shared/src/protocol.ts`: the comment on `kind` (its type already takes any text).
- `packages/web/src/stock-ui/chat/BotPosts.tsx` (Dismiss), `packages/web/src/stock-ui/terminal-decisions/main.tsx`.
- `crates/perch-native/src/workspace/suggestions.rs`, `crates/perch-native/mods/terminal-decisions/main.js`.
- `packages/web/src/views/nativeChat/TerminalSuggestions.tsx` (the web Terminal's chip).

## Steps

1. Make every counted item clearable. `act` lets `dismiss_post` move `failed` and `unconfirmed` posts to
   `dismissed` (today only `unresolved`); `BotPosts` shows Dismiss beside Retry. Today a post whose source was removed
   fails every Retry and would be marked for ever.
2. Make them answerable in the Terminal. Its Pending decisions chip and dialog hold job cards only; held replies and posts
   are in Chat alone. The window asks `inbound.get` for a bot's lead as it asks `suggestions.get`, counts the same
   items as step 3, and passes `inbound` to the dialog, which already draws held replies from that prop. Add the failed,
   unconfirmed and unresolved posts to the dialog by reusing `BotPosts`' row. Answers keep the input lease rule of the Chat.
3. Add the derived event to `snapshot`, ahead of the list's bound.
4. Send the snapshot where the facts change: the three `announce` functions. Check each caller of `move_bot_post`,
   `move_suggestion` and `set_bot_lead`: one that changes a counted state without an `announce` gets one.
5. Check a stopped bot: its cards can be dismissed but not started ("this session is not running…"), and its held replies
   can be posted. The dialog must open for a lead whose agent is not running, in both views; if the Terminal pane of a
   stopped bot draws no chip, fix that here.

## Verification

- `cargo test -p perch-core attention` and `bot_engine`: one event per bot with the right words; gone when the last item
  is answered or dismissed; none for a bot without a lead, for a refusal or for an earlier run's card; a lead with an open
  question has only the question; a snapshot goes out on each change.
- `npm test -w @perch/web`: `statusView`, `BotPosts`, `terminal-decisions`.
- `cargo test -p perch-native`: a `bot` event puts its lead in Needs you with the summary as reason; the chip counts a
  held reply.

## Risk and rollback

Three small queries per bot run on each attention change; the tables are small and the queries bounded. An older client
draws the event as a need, which is right. Revert the commits; nothing was stored.
