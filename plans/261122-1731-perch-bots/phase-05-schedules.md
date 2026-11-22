---
phase: 5
title: "Schedules"
status: pending
priority: P2
effort: "2d"
dependencies: [2]
---

# Phase 5: Schedules

## Goal

A bot runs a saved prompt at set times and posts the result to a chosen Telegram chat or Slack channel.

## Requirements

- Times as days of the week and a local time (no cron syntax in the UI); stored per bot.
- A time missed while the computer slept runs once on wake, not once per missed time; Settings shows the last run.
- The run is an ordinary message to the bot ("Schedule · <name>"); approval and posting settings apply.

## Tests

Engine tests with a fake clock: missed several times runs once; a time change during sleep; DST change.

