---
phase: 3
title: "Telegram"
status: done
priority: P2
effort: "2d"
dependencies: [2]
---

# Phase 3: Telegram

## Goal

A bot reachable from Telegram: direct messages and mentions in groups.

## Requirements

- [x] Long polling with `getUpdates` and a stored `offset` (Telegram keeps updates 24 h); no webhook is set. A webhook
  left on the token makes `getUpdates` return nothing, so Settings says so when it is found.
- [x] Allowlist by Telegram user id; Settings helps find it (the first message from an unknown id shows its id in the
  refusal row, so the owner can add it).
- [x] Replies with `reply_to_message_id` in the same chat; long replies split at Telegram's message limit; files through
  `sendDocument`.

## Tests

- [x] Unit tests against recorded API responses and a mock Bot API on 127.0.0.1 (random port, injected base URL):
  `crates/perch-core/src/bots/sources/telegram/tests.rs`, fixtures beside it.
- [ ] A live check with the owner's test bot and haiku: waits for the owner's token (opt-in below).

## What was built

- `crates/perch-core/src/bots/sources/telegram.rs` (`TelegramSource`), registered in `server/bot_engine.rs`
  `source_for`. Blocking `reqwest` (rustls with ring and the webpki roots, as the relay), token read from the secret
  store on each call so a token set or cleared in Settings applies at the next round.
- In: `getUpdates` with `timeout: 0` on the engine's 2 s round (the engine reads every bot's sources one after another,
  so a held long poll would stall the others), `allowed_updates: ["message"]`, cursor `<bot id>:<offset>` past every
  update seen; event id `<bot id>:<update_id>`; thread `<chat>:<message>[:<topic>]`. Private chats pass every text
  message; groups pass a mention of the bot's @username (removed from the text) or a reply to the bot. Other bots,
  channel posts and messages with no text or caption are not passed on.
- Out: `sendMessage` with `reply_parameters` (`message_id`, `allow_sending_without_reply`; the current form of
  `reply_to_message_id`) and `message_thread_id` in a forum topic, split at 4096 UTF-16 units (line break, then space),
  then `sendDocument`. `Failed` only when Telegram took nothing; a timeout, a dropped connection, a 5xx, an unreadable
  answer or a partly sent reply is `Unknown`. A refusal goes privately to the sender, falling back to the group only
  when Telegram refuses the private message (a bot cannot write first).
- Settings: a 409 "webhook is active" from `getUpdates` becomes the source's `problem` ("This bot token has a webhook
  set…"), as do another poller (409), a refused token (401/404) and a missing token. Shared seam: `Source::problem`
  (default `None`), `BotInfo.sourceProblems`, a `bots.changed` when one changes, shown by
  `stock-ui/settings-bots/sources/telegram.tsx` with setup help.
- Finding a user id: `BotPost.senderId`; a refusal row reads "Refused Telegram · Bo (id 5151): not on this bot's list;
  told to ask you".
- Errors: `reqwest` errors lose their URL (`without_url`) and every text has the token replaced by `<token>`; nothing
  in the connector logs.

## Review fixes

From `plans/reports/code-review-261122-pi-bots-telegram.md` (at `ad105adb`), each with a test in
`telegram/tests.rs` that fails without it. High 1 (native `STOCK` list) and Medium 6 (native Settings refresh on
`bots.changed`) are left for the merge, once for every source.

- **Mentions** are Telegram's `mention` entities (`entities`, or `caption_entities` for a caption): checked UTF-16
  spans of the original text, matched against the ASCII username. A handle Telegram did not mark (inside a link) is not
  a mention; a span that does not fit the text or splits a character is ignored, never a panic. Test: a mixed
  Unicode/case group update, a link, bad spans and a valid update after them; exact text and cursor.
- **Route bound to its Telegram bot**: a thread is `<telegram bot id>/<chat>:<message>[:<topic>]`. A post or refusal
  whose bot differs from the current token's is `Failed` before any request (a rotated token for the same bot sends);
  a thread from before (no bot id) fails closed. No schema change. Test: held reply and refusal across a token swap.
- **One reader per Telegram bot**: an in-core lease (5 min, released when the source is dropped). A second Perch bot on
  the same Telegram bot shows "Another of your Perch bots already reads this Telegram bot…" and does not call
  `getUpdates`. Setup help says no other program may read the token. Test: two Perch bots on one mock inbox.
- **One Perch core per token.** The reader lease and the send pacing (Telegram's per-chat limits) live in memory in the core that reads the token, so only one Perch core may
  read it: a second core (another computer's, a second install) holding the same token is not seen by them. The second core's `getUpdates` then gets
  409 and Settings shows it as the source's problem.
- **Stale offset**: the cursor is `<bot>:<offset>:<ms kept>`; an offset kept more than 24 h ago (or before the time
  was kept) is not sent. Local dedup is unchanged. Test: a high offset, 25 h later a lower fresh id with no offset sent.
- **Flood control**: a failed read holds the source off for `retry_after`, else a backoff of 2 s doubling to 60 s,
  by skipping it on later rounds (the shared scan never sleeps). A post paces each chat (1 s, 3 s in a group) and
  waits out a 429 (at most 60 s, three times a part) inside the post, sending again only the refused part; a longer
  wait ends the post (`Failed` if nothing went, else `Unknown` with what went). A refusal, sent from the scan, never
  waits: it is `Failed` with "Retry sends it". Tests on an injectable clock.
- **Group refusal** only when Telegram says the bot cannot write first (403 "can't initiate conversation" or
  "bot was blocked by the user"); a 429 or no connection is not a reason. Test with a 429 and a closed port.
- **Envelope**: `ok:true` counts only with a 2xx and a result of the method's shape (a message, a list, a user);
  `ok:false` only with a 4xx is a refusal. Anything else is `Unknown` for a post and an error for a read. Tests for
  `sendMessage`, `sendDocument` and `getUpdates`.
- **No redirects, no `Referer`** on the Bot API client. Test: a cross-origin 302 with a fake token; the other origin
  sees nothing.
- **No blank parts**: `split_message` drops pieces of only white space. Test: a long space run, then the rest and
  the document still go.
- **Privacy Mode** in the setup help: for bare mentions in a group, turn it off in @BotFather (/setprivacy), then
  remove and re-add the bot; replies arrive either way. Still to verify with the owner's test bot in both modes.

## Taken from

- **OpenClaw** (docs.openclaw.ai channels/telegram, transports, access-control, messaging): long polling as the
  default with no inbound port; the restart position saved only once an update is durably kept (here the engine's
  cursor moves in the transaction that keeps the events); numeric user ids, not usernames, in the allowlist;
  mention gating in groups with a reply to the bot counting as a mention; finding one's id from the bot's answer to
  a first message; chunked sends at the text limit.
- **OpenMausBot** (README): a desktop agent app reaches outside services by polling, so it needs no public address and
  events wait while it is closed.
- **Orca** (orca.dev/docs/bots): "Who can ask" as a per-bot allowlist (already the approved model).
- **Telegram Bot API docs**: `getUpdates` offset confirmation and the 24 h hold, the 409 conflicts, `reply_parameters`,
  the 4096 limit, `sendDocument` multipart. **grammY / python-telegram-bot**: an injectable API root (`apiRoot`,
  `base_url`) so tests talk to a local server; here `TelegramSource::new(api, token)`.
- No code was copied, so nothing was added to `THIRD_PARTY_NOTICES.md`.

## Live check (opt-in, skipped by default)

With an isolated probe core (`PERCH_SECRETS=file` and its own `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
`PERCH_SETTINGS`, `HOME`) and the bot's token entered in its Settings > Bots:

```sh
PERCH_BOTS_LIVE_SECRETS=<probe data dir>/bot-secrets.json \
PERCH_BOTS_LIVE_TELEGRAM='<bot id>/telegram.botToken' \
PERCH_BOTS_LIVE_TELEGRAM_CHAT=<your user id, optional: posts one line> \
cargo test -p perch-core telegram::tests::live_check
```

It reads the bot (`getMe`) and its pending updates without confirming any. The end-to-end run (allowlisted message
answered in thread, a stranger refused with their id shown, haiku) is still the plan's acceptance, done once the owner
gives a test token.

