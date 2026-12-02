---
phase: 4
title: "The Bots group"
status: pending
priority: P2
effort: "1.5-2d"
dependencies: [1, 2, 3]
---

# Phase 4: The Bots group

## Goal

The group in the mockup of [plan.md](./plan.md), in the stock sidebar both clients run. Needs owner decisions 3 to 6.

## Files to modify

- `packages/web/src/stock-ui/sidebar/overview.tsx` (`botsSection`, `sessionList`, `SessionRow`), `parts.tsx`, and their tests.
- `crates/perch-native/mods/sidebar/` through `npm run build` only.
- `e2e/native-parity/harness/` (a sidebar state with bots), `crates/perch-native/tests/mods_sidebar.rs`, `mods_sidebar_actions.rs`.

## What a row shows

One 28 px line: the harness mark, the bot's name, one muted reason, and the state word at the end. The first that holds wins:

| State | Reason (muted) | Word |
| --- | --- | --- |
| The lead's section is Needs you | `needReason` | Needs you |
| `unknown` | none | Unknown; the tooltip has the core's `UNKNOWN_START` meaning |
| `stopped` | none | Stopped (muted, not a warning) |
| A source has a problem | "Slack has a problem"; the tooltip has the detail | as the session's section |
| otherwise | none | as the session's section: Working, Done, or nothing |

- The name is `session.bot`, not the session's title, and the `BotMark` glyph is not drawn in this group.
- A job is a sub-session row as anywhere else (dot, elbow), with its Project's name as the muted text. Folding a bot shows
  the most urgent state of its jobs, as for any lead.
- On a host that cannot be reached, no state word is shown, as now.

## Steps

1. Draw one entry per `savedBots` in name order: its lead and jobs from `bots`, or a row without a session. Without `savedBots`,
   draw `bots` as today. Keep `SessionRow` memoised: pass `reason` and `word` as strings, not objects.
2. Clicks: a row with a session opens it. A row without one runs `app.settings {page: "bots", bot: id}`.
   Today the pane of a stopped bot shows the core's refusal. Change `BOT_LEAD_STARTS_IN_SETTINGS` (`server/terminal.rs`) to
   name the row's menu too, and the two tests that match its text.
3. Menu ("…", right-click, hold): **Start**, or **Stop…**, then **Bot settings…**. Start is disabled while unknown and says why.
   Stop asks with the question and the count Settings > Bots uses; move that dialog to a file both screens can import only
   if the stock-ui import rule allows it, else repeat its text and test both. This menu replaces `SessionMenu` for a lead:
   Rename, Move up and Move down have no effect here, and Close is gone with phase 1. A job keeps `SessionMenu`.
4. No drag for leads or jobs in this group, and a lead cannot be part of a multiple selection, whose only action is Close.
5. Header: "Bots", the fold with `FoldedCount`, and "+" ("New bot") with `PROJECT_ICON` and an accessible name, running
   `app.settings {page: "bots", bot: "new"}`. No header menu. With no bots there is no group; the first bot is made in Settings.
6. Place the group above Projects in By project. By status and In one list do not change, except that a bot's row there uses
   the bot's name too. Nest hints and Cmd-1 to 9 count Projects only and must not move.
7. Compact (the phone): the same rows, 44 px targets, no drag.

## Verification

- `npm test -w @perch/web -- sidebar`: each row of the table above; a lead-less row opens Settings; the menu in each state;
  no drag; no group without bots; a job once and under its bot.
- `npm run build`, then `node e2e/native-parity/compare.mjs` for the sidebar with the new state, dark and light.
- `cargo test -p perch-native --test mods_sidebar --test mods_sidebar_actions --test mods_sidebar_window`.
- `cargo test -p perch-native --test screen_engine_measure` (see `crates/perch-native/AGENTS.md`): no row of the sidebar's
  budget gets worse with 5 bots and 10 jobs.
- Keyboard: Tab reaches a row, its fold and "…"; a screen reader hears name, reason and word.

## Risk and rollback

A long reason must not push out the state word: the name and reason truncate, the word does not. Check at the narrowest
sidebar. Revert the commits; phases 1 to 3 stay useful.
