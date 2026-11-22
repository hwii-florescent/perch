---
phase: 3
title: "Telegram"
status: pending
priority: P2
effort: "2d"
dependencies: [2]
---

# Phase 3: Telegram

## Goal

A bot reachable from Telegram: direct messages and mentions in groups.

## Requirements

- Long polling with `getUpdates` and a stored `offset` (Telegram keeps updates 24 h); no webhook is set. A webhook
  left on the token makes `getUpdates` return nothing, so Settings says so when it is found.
- Allowlist by Telegram user id; Settings helps find it (the first message from an unknown id shows its id in the
  refusal row, so the owner can add it).
- Replies with `reply_to_message_id` in the same chat; long replies split at Telegram's message limit; files through
  `sendDocument`.

## Tests

Unit tests against recorded API responses; a live check with the owner's test bot and haiku.

