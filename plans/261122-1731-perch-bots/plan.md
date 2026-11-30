---
title: "Perch bots"
description: "A bot is an always-running Perch session you message from Telegram, Slack, a schedule, GitHub or Linear; its jobs are sub-sessions, and Perch posts its replies."
status: pending
priority: P2
effort: 3-4w
branch: nm/bots
tags: [feature, backend, bots, security]
blockedBy: []
blocks: []
created: 2026-11-22
---

# Perch bots

## Overview

Approved model: [DECISIONS 2026-11-22 "Perch bots"](../../docs/DECISIONS.md). A bot is a named, always-running lead
session with sources. Messages from allowlisted people reach it as ordinary messages; its jobs are sub-sessions in
worktrees; the core holds every token and posts the agent's replies. Brainstorm record:
`plans/261122-1708-release-finish-then-bots/phase-06-bots-brainstorm-and-decision.md` (on `main`).

## Contract

- **Outcome:** the owner creates a bot in Settings, messages it from Telegram or Slack, gets its reply in the same
  thread, sees each job as a card or a started sub-session per the bot's approval setting, and the same works from a
  schedule, a GitHub mention or label, and a Linear issue.
- **Constraints:** root `AGENTS.md` (unknown is not exit, never relaunch on uncertainty; `protocol.rs` and
  `protocol.ts` field-for-field, new message families capability-gated, `bots.v1`); the agent never sees a token;
  no inbound port and no hosted service; existing delivery rules (`server/agent_mail.rs`) and sub-session limits
  (`server/sub_sessions.rs`) unchanged; settings UI as a stock screen in `packages/web/src/stock-ui/` that both clients
  run; live agent turns only on `claude-haiku-4-5` or `gpt-5.6-luna`; probes isolate the `PERCH_*` paths.
- **Non-goals:** webhooks (later, through the person's own relay), a hosted queue, Composio-style catalogs, bot-to-bot
  channels, voice, computer use, Discord or other chats, agent-held tokens, Orca's run/task/gate model.
- **Acceptance:** see each phase; overall, a live run on the owner's test Telegram bot and Slack app with haiku:
  allowlisted message answered in thread, stranger refused with a note, a job as a card (Ask) and started (Start),
  outbox Post/Edit/Discard, a Mac asleep for 10 minutes catches up with no double delivery.

## Trade-offs

- **Perch posts (chosen) vs the agent posts with its own tools.** Chosen for token safety, one path for every CLI,
  visible and bounded output, and fewer agent tokens (the owner's reason). Depends on reading the turn's final reply
  from `native_ui::transcript`; fails first for an agent whose transcript Perch cannot read (a plain shell, an
  unsupported CLI): such a session cannot be a bot.
- **One source seam now.** Telegram and Slack are two real variants in the first slice and GitHub and Linear follow,
  so one narrow core interface (fetch from a cursor, post to a thread, name a sender) is justified. Kept to what all
  four share; reactions, edits and formatting stay per source.
- **One Perch core reads a token.** Telegram's reader lease, Slack's socket, and every source's pacing and rate-limit
  backoff live in that core's memory, not in a shared store. A second core given the same token is not coordinated
  with; Settings shows what the source then reports (Telegram's 409, a spent limit). Each phase file says what is kept.

## Phases

| # | Phase | Depends on | Status |
|---|---|---|---|
| 1 | [Bot record, secrets and settings](./phase-01-bot-record-secrets-and-settings.md) | none | pending |
| 2 | [Inbound delivery and Perch posts](./phase-02-inbound-delivery-and-perch-posts.md) | 1 | pending |
| 3 | [Telegram](./phase-03-telegram-connector.md) | 2 | pending |
| 4 | [Slack](./phase-04-slack-connector.md) | 2 | done (live check waits for a test app) |
| 5 | [Schedules](./phase-05-schedules.md) | 2 | done (nm/bots-schedules) |
| 6 | [GitHub](./phase-06-github-connector.md) | 2 | done |
| 7 | [Linear](./phase-07-linear-connector.md) | 2 | pending |

**Review gate (owner, 2026-11-22):** after each major phase, a Pi sub-session on `openai/gpt-6.2-sol` at high effort
reviews the phase's commits read-only and writes `plans/reports/code-review-<date>-pi-bots-phase-<n>.md`; the lead
fixes or rejects each finding with evidence before the next phase depends on it.

Phases 3, 4 and 5 can run in parallel once 2 lands (separate connector files). 6 then 7, per the owner's order.

## Parallel execution (owner, 2026-11-22)

Connectors run in parallel worktrees cut from `nm/bots`: `nm/bots-telegram`, `nm/bots-slack`, `nm/bots-schedules`,
then `nm/bots-github` and `nm/bots-linear` as run slots free. Each keeps its code in `bots/sources/<kind>.rs` and
`stock-ui/settings-bots/sources/<kind>.tsx`, with one-line registrations and marked placeholders
where it needs an interface still landing (all resolved at the merge). Tests follow the open-source projects' approach (Orca, OpenMausBot,
OpenClaw): recorded responses and a local mock of each API; live checks with real tokens are opt-in until the owner
gives tokens. The phase 1 and 2 review fixes land on `nm/bots` meanwhile. Then the lead merges every branch into
`nm/bots`, regenerates exports, resolves the placeholders, runs all checks, and a Pi `gpt-6.2-sol` integration review
covers the merged result.

## Follow-ups to phase 1

- **Start resumes** (owner, 2026-11-22): `server/bots.rs` `start()` reuses the bot's lead session and wakes its agent
  through the existing resume path (`agent_runtime.rs` `wake_cli`, as Resume agent does) instead of creating a new
  session each time; a new session only when the old one is gone. Test: stop then Start keeps `lead_session_id` and
  the provider session id. Done together with the phase 1 review's findings, after phase 2 lands (same files).

## Owner inputs needed

- A test Telegram bot token (BotFather) and a test Slack app (Socket Mode on, app-level and bot tokens) for live
  checks, entered through Settings, never pasted into a chat or a file.
- A GitHub repository and a Linear team the GitHub and Linear phases may test against.
