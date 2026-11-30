---
phase: 4
title: "Slack"
status: done
priority: P2
effort: "3d"
dependencies: [2]
---

# Phase 4: Slack

## Goal

A bot reachable from Slack: a mention in a channel, a direct message, replies in the thread.

## Requirements

- [x] One Slack app per bot (as Orca), Socket Mode with the app-level token, posting with the bot token.
- [x] Socket Mode drops events while disconnected, so on reconnect the connector reads `conversations.history` /
  `conversations.replies` of the channels and DMs it is in since the last seen `ts`, deduplicated by event id.
- [x] Allowlist by Slack user id; the refusal note is ephemeral (`chat.postEphemeral`).
- [x] Settings ships the app manifest (scopes, Socket Mode, events) for the owner to paste into Slack.

## Tests

- [x] Recorded-response unit tests (`crates/perch-core/src/bots/sources/slack/tests.rs`) against a mock Web API and a
  mock Socket Mode server, both on 127.0.0.1 with a random port and an injected base URL.
- [x] The reconnect catch-up with a fake clock: live events acked, a `disconnect`, a second socket, history read from
  the last ts per conversation, one event per message id.
- [ ] Live check on the owner's test workspace: deferred until the owner gives a test app. Opt-in, skipped by default:
  run an isolated probe core with `PERCH_SECRETS=file` (and isolated `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
  `PERCH_SETTINGS`, `HOME`), enter both tokens in Settings > Bots, then
  `PERCH_SLACK_LIVE_SECRETS=<probe data dir>/bot-secrets.json PERCH_SLACK_LIVE_BOT=<bot id>
  [PERCH_SLACK_LIVE_CHANNEL=<channel id>] cargo test -p perch-core live_slack -- --nocapture`.

## As built

- Core: `crates/perch-core/src/bots/sources/slack.rs`, registered in `source_for`. Socket Mode on a blocking
  `tungstenite` thread (acknowledge after the message is held; reconnect at once after a greeted socket, else a
  backoff doubling to 30 s; a socket silent 30 s is pinged, 60 s reopened; the thread ends a minute after fetches
  stop). Each `hello` makes the next fetch catch up from `users.conversations` + `conversations.history` (+
  `conversations.replies` of threads with new replies). Event id `<channel>:<ts>`, thread id `<channel>/<thread ts>`
  (a direct message not in a thread: `<channel>`). Cursor `{since, seen: {channel: ts}}`. Files by
  `files.getUploadURLExternal` + upload + `files.completeUploadExternal`. Web API by the Telegram source's reqwest
  stack (plus its `form` feature). `Source::problem` reports a refused socket or a failed fetch.
- In a channel only a message mentioning the bot is taken (the mention is cut from the text); in a direct message
  every message from a person. Bots' own messages, edits, joins and deletions are dropped.
- UI: `packages/web/src/stock-ui/settings-bots/sources/slack.tsx` (manifest named for the bot, Copy manifest, where
  each token comes from), one line in `main.tsx`.
- Known ceilings: see the discovery horizon under Review fixes.

## Review fixes

From plans/reports/code-review-261122-pi-bots-slack.md (at 4cb2ca8f); each has a test in
`crates/perch-core/src/bots/sources/slack/tests.rs` unless named otherwise.

- Held until committed: `Source::kept(cursor)` (default no-op) is called by `bot_engine::poll` after
  `record_bot_events` commits. Slack's socket and catch-up messages sit in one queue and leave it only when the fetch
  that offered them is kept; a failed commit gets them offered again by the next fetch, ahead of newer ones
  (`a_fetch_whose_commit_failed_is_offered_again_with_what_came_after`; engine:
  `a_source_hears_a_fetch_was_kept_only_once_it_is_committed` in `server/bot_engine/tests.rs`). A core crash after
  an ACK still loses the in-memory message; the next start's catch-up reads it back from history within the horizon
  below.
- Thread discovery horizon: the cursor keeps `threads` (`<channel>/<root ts>` → last ts), every thread the bot was
  offered a message in, at most 200, each for 7 days after its last message. Every catch-up reads each conversation's
  history from 24 hours before its `seen` (not from `seen`), reads the replies of every thread whose
  `latest_reply` is after `seen`, and reads the tracked threads whose root that window did not show. Not found: a
  first mention, during an outage, in a thread the bot never took part in whose root is more than 24 hours older than
  the conversation's last seen message, or in a tracked thread idle for over 7 days
  (`a_reconnect_reads_new_replies_in_threads_older_than_the_cursor`).
- Live never waits on catch-up: the catch-up runs on its own thread, one Web API call at a time, per conversation,
  resuming at the page it stopped on. A conversation that fails is retried with a backoff (2 s doubling to 5 min) and
  is the source's `problem()`; `seen` of a conversation whose gap is not yet read never moves, even for a live
  message there. HTTP 429's `Retry-After` (or `ratelimited`) makes that method wait, without a sleep anywhere and
  without a request; a post to a waiting method fails as not sent. The queue holds at most 1,000 messages; past it a
  live message is dropped and opens a new gap for the history to fill
  (`one_failing_conversation_and_a_rate_limit_leave_live_delivery_and_the_rest_going`,
  `a_full_queue_drops_a_live_message_and_opens_a_gap`). Ceiling (`ponytail:`): 25 history pages (5,000 messages)
  per conversation per catch-up, 5 pages per thread.
- Uncertain writes: an answer without a boolean `ok`, or `ok:false` with `internal_error`, `fatal_error`,
  `request_timeout` or `service_unavailable`, is `Unknown` (unconfirmed) for posts, refusals and file completion.
- No ticket in logs: the Socket Mode handshake is Perch's own (`open_socket`), so tungstenite never sees or logs the
  ticketed URL (`the_socket_ticket_never_reaches_a_log_or_an_error` captures every `log` record; `log` is a
  dev-dependency for it). Slack's error text is one of a fixed list of known codes, else "an error Perch does not
  know".
- Long replies: text past `MAX_TEXT` (39,000 characters) is split into several messages to the same thread, at a
  line break in a piece's second half when there is one; a file goes with the last. A `message_truncated` warning,
  or a later piece that fails after an earlier one posted, is `Unknown` with the reason, never `Posted`.
- Reconnect tests: one fetch returns a message both held live and in the history once
  (`a_message_both_held_live_and_in_the_history_is_offered_once`), and the mock socket counts a client close or EOF
  on a held connection.
- For the merge (High 4, Medium 3): `Source::close()` (default no-op) stops Slack's threads and makes every later
  fetch, post and refusal do nothing; `Source::problem()` now also carries a stuck catch-up.
- **One Perch core per token.** The Socket Mode connection, its catch-up and the posting pace live in memory in the core that reads the token, so only one Perch core may
  read it: a second core (another computer's, a second install) holding the same token is not seen by them. Slack hands each event to one of the
  app's open sockets, so two cores on one app token would each miss what the other took.

## Taken from

- Orca (orca.dev/docs/bots, connectors): one Slack app per bot, reached by a mention in a channel or a direct
  message, replies as the bot itself.
- OpenClaw (docs.openclaw.ai/channels/slack/transports, /setup): Socket Mode as the default transport for a host
  without inbound HTTPS, app-level token with `connections:write` beside the bot token, bounded reconnect backoff
  and a ping/pong liveness check, the "From a manifest" setup flow and its manifest shape (cut to the scopes and
  events this connector reads).
- OpenMausBot (github.com/milind-soni/OpenMausBot): the bring-your-own-agent, local-first model only; nothing
  Slack-specific taken.
- Slack's own SDKs (python-slack-sdk's mock web API and mock Socket Mode servers): the test strategy, a local HTTP and
  WebSocket mock answering with Slack's documented JSON.
- No code was copied, so THIRD_PARTY_NOTICES.md is unchanged.

