---
phase: 5
title: "Schedules"
status: done
priority: P2
effort: "2d"
dependencies: [2]
---

# Phase 5: Schedules

## Goal

A bot runs a saved prompt at set times and posts the result to a chosen Telegram chat or Slack channel.

## Requirements

- [x] Times as days of the week and a local time (no cron syntax in the UI); stored per bot.
- [x] A time missed while the computer slept runs once on wake, not once per missed time; Settings shows when each was last triggered.
- [x] The run is an ordinary message to the bot ("Schedule · <name>"); approval and posting settings apply.

## Tests

- [x] Engine tests with a fake clock: missed several times runs once; a time change during sleep; DST change.

## What was built (branch nm/bots-schedules)

- `crates/perch-core/src/bots/sources/schedules.rs`: the `schedule` source. Its schedules are the source's settings
  (`{"schedules": [{id, name, days (0 = Sunday), time "HH:MM", prompt, target: {source, threadId}}]}`), checked by
  `check` from `bots::validate`. `fetch` reads the clock against the cursor (a UTC second) and emits, per schedule,
  only its latest local wall-clock time in the span since, as the event `<id>@<local date>T<HH:MM>`: a sleep runs it
  once; a fall-back hour or a clock set back offers the same id, which `bot_events` keeps once; a spring-forward gap
  runs at the jump; an edit applies at the next fetch. A stopped or unknown bot's due times wait (the cursor does not
  move) and run once after Start. `post` hands the reply to the target source's connector (thread `<source>:<id>`).
  Local time is the C library's `localtime_r` offset (no new dependency); a `Host` trait gives tests a fake clock and
  zone. Schedules bypass the allowlist (`bots::allowed`): they are the owner's own.
- `server/bot_engine/schedule_host.rs`: the live `Host` (the database's schedules, `bots::state_of`, `source_for`).
- Last triggered: `db.bot_event_times` and `BotInfo.scheduleRuns` (protocol.rs/protocol.ts, optional, under `bots.v1`).
- `packages/web/src/stock-ui/settings-bots/sources/schedules.tsx`: name, day checkboxes, a time as HH:MM, prompt,
  Post to (one of the bot's Telegram, Slack or test sources, and the chat or channel id), "Last triggered …" / "Not triggered yet",
  Add schedule, Remove. Native export regenerated.
- Tests: 8 in `schedules.rs` (fake clock and a New York DST table: several missed, an edit and a clock set back
  during sleep, a zone change, spring forward and fall back, a stopped bot, validation, routing of the reply), one
  through the engine (`server/bot_engine/tests/schedules.rs`: run once on wake, banner "external from schedule",
  outbox Post to the target chat, a clock set back is not delivered twice), and `sources/schedules.test.tsx`.

## Taken from where

- Schedules are local: no outside API, so no mock server or recorded responses; a fake clock instead (task note).
- OpenClaw cron (docs.openclaw.ai/automation/cron-jobs, release notes 2026.8.1): jobs persisted beside the core, and
  work missed during a restart or clock change comes back without reviving finished runs. We keep the idea (a durable
  cursor and idempotent run ids) but run each schedule once on wake rather than replaying missed slots, as the
  decision asks. No code copied, so no notices entry.
- Orca: no public schedule or bots docs were found to follow.
- The date arithmetic is Howard Hinnant's public-domain `civil_from_days`, written from the algorithm.

## Placeholders

- TODO(bots-merge) in `schedules.rs` (`TARGETS`): a reply to Telegram or Slack goes through `source_for`, which
  has no connector for them on this branch, so it is a failed post with Retry until the Telegram and Slack branches
  land. Their connectors must accept the schedule's `threadId` (a chat id, a channel id) as `post`'s thread.


## Review fixes

Code review of `49c240e2` (all accepted); each has a test that fails without it.

- **DST (medium 1).** `due` searches the UTC window as stretches of one offset (`spans`: hourly offset samples, bisection to the change), plus the local times a forward jump skips, which run at the jump. Each schedule's latest crossed time wins by instant; the event id stays its local date and time, so the repeated fall-back hour is still one event. Test: one fetch from 01:45 EDT to 01:05 EST on 2026-11-01 runs 01:50 once; also a spring-forward fetch and week-long sleeps.
- **Cursor at on (medium 2).** `save_bot` seeds the `schedule` cursor at the save time when the source goes off to on (and for a new bot with it), in the save's transaction, so no poll write falls between. Kept events stay. Test: first save then a poll finds a run due since the save; off then on discards a stale cursor.
- **Typed config only (medium 4).** `schedules::normalize` (called by `bots::validate`) rewrites the source's settings from the decoded schedules, dropping unknown fields at every level. Test: a sentinel in a schedule, its target and the top level is neither stored nor returned.
- **Last triggered (medium 5).** The stamp is when the event was kept, that is, when Perch handed the run in: the web and native label says "Last triggered", and the poller announces `bots.changed` on any new event (`Polled::shows`). The native Settings refresh on that notice is a merge item (`settings-props.js` not touched here).
- **Time digits (low 1).** `HH` and `MM` must be two ASCII digits before parsing; signed and `+` forms are rejected.
- **No cached adapter (low 2).** `source_for` builds the schedule adapter on each use and keeps only real connectors (`connector`), so deleted bots leave nothing and the app is not held by its own map.
- **Left for the merge (medium 3).** A pending post checking that its source is still configured at send time is fixed once for every source there.
