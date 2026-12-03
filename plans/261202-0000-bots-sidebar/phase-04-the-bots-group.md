---
phase: 4
title: "The Bots group"
status: done
priority: P2
effort: "2-2.5d"
dependencies: [1, 2, 3]
---

# Phase 4: The Bots group

Status: done, reviewed by the code-review skill (REQUEST_CHANGES, round 3; pi had reached its usage limit in every round), every
finding fixed or rejected with its reason, the last round's fixes not reviewed again, 2026-12-02

## Goal

The group in the mockup of [plan.md](./plan.md), in the stock sidebar both clients run, and every top-level section folds.
Owner decisions 3 to 7.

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
2. Clicks: a running bot's row opens its session. A bot that is not running opens Settings > Bots at that bot
   (`app.settings {page: "bots", bot: id}`), with or without a session, as the owner decided. One exception, reported to the
   lead: a stopped bot that Needs you opens its session, because that is where the waiting item is answered.
   Today the pane of a stopped bot shows the core's refusal. Change `BOT_LEAD_STARTS_IN_SETTINGS` (`server/terminal.rs`) to
   name the row's menu too, and the two tests that match its text.
3. Menu ("…", right-click, hold): **Start**, or **Stop…**, then **Bot settings…**. Start is disabled while unknown and says why.
   Both run from the menu's own press (`bots.start`, `bots.stop`), and the window asks Stop's question, in the words and
   with the count Settings > Bots uses. This menu replaces `SessionMenu` for a lead:
   Rename, Move up and Move down have no effect here, and Close is gone with phase 1. A job keeps `SessionMenu`.
4. No drag for leads or jobs in this group, and a lead cannot be part of a multiple selection, whose only action is Close.
5. Header: "Bots", the fold with `FoldedCount`, and "+" ("New bot") with `PROJECT_ICON` and an accessible name, running
   `app.settings {page: "bots", bot: "new"}`. No header menu. With no saved bots the web client has no group (the first bot is made in Settings); the desktop app, which has the list of saved bots, draws the heading and "+" alone (owner, 2026-12-03).
6. Fold Projects from its header, as Bots and Quickchat do: the same chevron button, `aria-expanded` and `FoldedCount`, under
   `projects:<host>` in the same saved list (`COLLAPSED_KEY`), so nothing new is stored. Its buttons and its "N need you" stay
   on the header while it is folded. Nest hints open it for as long as they show, as they open a folded project, and Cmd-1 to 9
   still jump. Adding a project opens it. By status and In one list have no Projects section: their header does not fold.
   Check that the list survives a restart on native (`.sidebar.json`), and that all three headers fold on the phone.
7. Place the group above Projects in By project. The Projects header is then a row of the scrolling list, after Bots, so a
   long list of bots scrolls; with no bots the web client's sidebar looks as today, and the desktop app's has the empty group above the header. By status and In one list do not change, except that a bot's row there uses
   the bot's name too. Nest hints and Cmd-1 to 9 count Projects only and must not move.
8. Compact (the phone): the same rows, 44 px targets, no drag.

## How it was built

- A bot's menu says **Stop** without the ellipsis when the bot has no jobs, because nothing is asked then.
- A bot without a session shows the robot mark: the window's list does not say its agent. Its row has no session menu.
- "N need you" stays on the folded Projects header, so its badge is left out when the badge would say "Needs you" a second time.
- A bot's name is whole for as long as there is room; its reason gives way first. Under about 200 px the header's "N need you"
  is cut at the folded Projects header.
- On the phone the rows are 32 px high, as every chat row there already is. Only the headers' own buttons are 44 px.
- The web gives no saved bots. There, and on the phone, the group lists the bots' sessions with the session menu, without
  Stopped rows, Start, Stop or "+".
- A stopped bot's row opens its settings in the Bots group only. By status and In one list show its session, which still opens.
- The release measurement (`screen_engine_measure`) found 0 rows on main too: GPUI now draws a dirty window while timers run,
  and the test then cleared what was recorded. With 5 bots and 10 jobs, the old screen against the new one: first draw 565 to
  538 ms, an update 27.3 to 28.1 ms, the slowest script render 26.8 to 28.1 ms (budget 50 ms), a refresh frame 3.9 to 4.0 ms.
- The built web page was blank on main ("Cannot access 'tauriInvoke' before initialization"): `browserNative` read a constant
  of `links` while both were still loading. It now asks the window itself.

## Verification

- `npm test -w @perch/web -- sidebar`: each row of the table above; a lead-less row opens Settings; the menu in each state;
  no drag; no group without bots; a job once and under its bot; each of the three sections folds, stays folded on a new
  mount, shows its most urgent state, and opens for nest hints.
- `npm run build`, then `node e2e/native-parity/compare.mjs` for the sidebar with the new state, dark and light.
- `cargo test -p perch-native --test mods_sidebar --test mods_sidebar_actions --test mods_sidebar_window`.
- `cargo test -p perch-native --test screen_engine_measure` (see `crates/perch-native/AGENTS.md`): no row of the sidebar's
  budget gets worse with 5 bots and 10 jobs.
- Keyboard: Tab reaches a row, its fold and "…"; a screen reader hears name, reason and word.

## Risk and rollback

A long reason must not push out the state word: the name and reason truncate, the word does not. Check at the narrowest
sidebar. Revert the commits; phases 1 to 3 stay useful.
