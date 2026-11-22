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
- Known ceilings (`ponytail:` in the code): a catch-up reads at most 10 pages per listing; a mention in a thread
  whose first message predates the outage is not found by the catch-up.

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

