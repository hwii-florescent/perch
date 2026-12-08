---
phase: 2
title: "What waits for the person"
status: done
priority: P2
effort: "2-2.5d"
dependencies: []
---

# Phase 2: What waits for the person

Status: done, reviewed by pi (rounds 1 and 2) and the code-review skill (REQUEST_CHANGES, round 3; pi had reached its usage
limit). Round 3's four important findings are fixed and were not reviewed again, 2026-12-02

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

Counted: every suggestion of the lead in state `Pending`, of any run, because that is what `suggestions.get` gives the
Pending decisions chip (`suggestions_of`) and each can still be answered; posts in `held`; in `failed` or
`unconfirmed`; in `unresolved`. Not counted: posts of kind `refusal` in any state (the note to a refused sender is a
post too, so a stranger could otherwise put the bot in Needs you), source problems, schedule runs, and held messages
from other sessions. Counting every run also means that a new or resumed conversation cannot change the count.
A lead that already has an open question or failure gets no bot event: its row shows that reason first.

Clients need no new rule. They already treat `requiresAction` as a need and print `summary` for a kind they do not
name (`attention.ts` `needsYou`, `reasonLabel`; `navigation.rs` `needs_you`, `need_reason`; `sidebar.rs`
`reason`). The hub keeps attention local, so a remote host's bots claim nothing.

## Files to modify

- `crates/perch-core/src/server/attention.rs`, `crates/perch-core/src/db/bots.rs` (one query for the counts and oldest time).
- `crates/perch-core/src/server/bot_engine.rs` (`announce`, `act`), `server/suggestions.rs` (`announce`, `handle_act`),
  `server/inbound.rs` (`act`), `server/bots.rs` (`announce`, the stopped-lead rule).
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
   unconfirmed and unresolved posts to the dialog by reusing `BotPosts`' row. While the agent runs, answers need the input lease, as in the Chat.
3. Add the derived event to `snapshot`, ahead of the list's bound.
4. Send the snapshot where the facts change: the three `announce` functions. Check each caller of `move_bot_post`,
   `move_suggestion` and `set_bot_lead`: one that changes a counted state without an `announce` gets one.
5. Make a stopped bot's items answerable. Today `inbound.act` and `suggestion.act` both need the input lease
   (`crew_actions::holds_input_lease`), a lease needs an open agent view, and a stopped bot's lead refuses one, so nothing
   could clear its mark. One shared rule in `server/bots.rs`: while the session leads a bot whose `state_of` is `stopped`,
   these need no lease, since nothing is typed into an agent: `post`, `discard_post`, `retry_post`, `deliver_again`,
   `dismiss_post`, and `dismiss` of a card. Starting a card stays refused ("this session is not running…"). `unknown`
   and `running` keep the lease rule. The state moves are already compare-and-set, so two windows cannot both answer.
   `generation` is optional on `inbound.act` but required on `suggestion.act`: a window without a lease sends 0 there.
6. The chip and dialog are drawn for a stopped bot's lead in both views, with `canAct` true for what step 5 allows and
   Approve disabled with its reason.

## Verification

- `cargo test -p perch-core attention` and `bot_engine`: one event per bot with the right words; gone when the last item
  is answered or dismissed; none for a bot without a lead or for a refusal note that failed to send; an earlier run's
  pending card counts, as in the chip; a lead with an open question has only the question; a snapshot goes out on each change.
- `cargo test -p perch-core inbound suggestions` (one filter per run): without a lease, a stopped bot's reply can be posted
  and discarded and its card dismissed; the same is refused while the bot runs, while its state is unknown, and for a
  session that leads no bot.
- `npm test -w @perch/web`: `statusView`, `BotPosts`, `terminal-decisions`.
- `cargo test -p perch-native`: a `bot` event puts its lead in Needs you with the summary as reason; the chip counts a
  held reply.

## Risk and rollback

The stopped-lead rule loosens a guard. It is limited to a confirmed stopped bot and to actions that type nothing.
Three small queries per bot run on each attention change; the tables are small and the queries bounded. An older client
draws the event as a need, which is right. Revert the commits; nothing was stored.
