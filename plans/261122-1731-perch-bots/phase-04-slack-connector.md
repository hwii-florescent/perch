---
phase: 4
title: "Slack"
status: pending
priority: P2
effort: "3d"
dependencies: [2]
---

# Phase 4: Slack

## Goal

A bot reachable from Slack: a mention in a channel, a direct message, replies in the thread.

## Requirements

- One Slack app per bot (as Orca), Socket Mode with the app-level token, posting with the bot token.
- Socket Mode drops events while disconnected, so on reconnect the connector reads `conversations.history` /
  `conversations.replies` of the channels and DMs it is in since the last seen `ts`, deduplicated by event id.
- Allowlist by Slack user id; the refusal note is ephemeral (`chat.postEphemeral`).
- Settings ships the app manifest (scopes, Socket Mode, events) for the owner to paste into Slack.

## Tests

Recorded-response unit tests, the reconnect catch-up with a fake clock, a live check on the owner's test workspace.

