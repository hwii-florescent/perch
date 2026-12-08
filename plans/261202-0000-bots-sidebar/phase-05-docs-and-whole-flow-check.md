---
phase: 5
title: "Docs and whole-flow check"
status: done
priority: P2
effort: "0.5-1d"
dependencies: [4]
---

# Phase 5: Docs and whole-flow check

Status: done with concerns, reviewed by pi (REQUEST_CHANGES, round 3; the round 3 late-title finding is fixed and not reviewed again; the keyboard folding of the native sidebar and the walk's gaps are open), 2026-12-02

## Goal

The decisions are recorded as the owner made them, and the whole flow is seen working in the native app.

## Files to modify

- `docs/DECISIONS.md`: the entry exists ("2026-12-02 — Bots in the sidebar"). Add an "Amended" line at each entry it changes: 2026-11-30
  (close guard), 2026-11-26 (one row per bot, the deferred row), 2026-11-20 (exit), 2026-11-18 (placement and one order).
- `docs/ARCHITECTURE.md`: "Only Start in Settings > Bots…", "Closing a lead stops its bot", the Sidebar paragraph, and the
  derived attention event.
- `docs/NATIVE.md` if it describes closing a tab; `docs/ROADMAP.md` if it lists this work.

## Steps

1. Write only what was decided.
2. Walk acceptance 1 to 6 of [plan.md](./plan.md) on an isolated native build: `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and
   `PERCH_SETTINGS` in a temporary folder, never the installed app's daemon. Use a bot on `claude-haiku-4-5` with Chat in
   Perch and a schedule, so no outside account is needed. Make the failed and held replies by the engine's local mocks
   (`server/bot_engine/tests`), not a live service. Ask the owner before a window takes focus.
3. Take before and after pictures of the sidebar for the owner.
4. Stop every process started for the check.

## What was seen

The native window drawn off screen against its own core, daemon, database, settings and home folder, with the stock screens
and presses on the drawn elements. The first walk used a real Claude Code bot on `claude-haiku-4-5` (the banner said Haiku 4.5)
with the fake source, not Chat in Perch and a schedule, since a reply needs a source to fail or be held for; the second repeated parts of it with a stand-in agent, after the fixes below and beside
a build of `607c8f51`, the commit this work started from. Every process and scratch folder is gone.

1. **What waits.** The real bot's reply failed because the source could not take it, another was held, and `perch spawn` left a
   job to approve. Its row said "Needs you" with "1 job to approve, 1 reply to post, 2 replies not sent"; "1 needs you" opened
   it; By status listed it under Needs you > Bots. With the bot stopped, the row opened its session: Retry and Dismiss in
   Terminal and Post in Chat each cleared their part. (The other pairings are covered by tests: Discard, Dismiss and Cancel
   in both views of a stopped bot in `bot_session_window`, Post and Retry in Chat in `terminal-decisions/main.test.tsx`.) Approve was off with the reason until the bot ran, then started the job.
2. **It keeps its session.** Stop in Settings with the tab open, `/exit` in the agent's own terminal, ⌘W on its tab, and Stop in
   the row's menu each left the row and the same session id. ⌘W said "Closed the tab. This does not stop the bot." Start used that
   session and the earlier conversation was there. With a job, Stop… asked whether to keep or close it.
3. **A bot that never ran** had its row, Stopped, and a click opened Settings > Bots at "Edit Triage". "+" opened New bot there.
4. **A job** was listed once, under its bot, with its Project's name, and not in that Project's list.
5. **Without bots** the sidebar is the same as before, pixel for pixel.
6. **Folding.** Bots, Projects and Quickchat folded by mouse and stayed folded in a new window; folded, Bots said "2 Needs you" and
   Projects kept "1 needs you". **By keyboard it was not met on native:** Tab does not move between the buttons of any stock
   screen there (`docs/NATIVE.md`). The web's headers are real buttons; its fold after a reload is covered by `bots.test.tsx`.
7. The parity gate passes for the sidebar on the final screens: 16 states, and the four older accepted failures. With 44 sessions the
   slowest script render took 27.6 ms (budget 50 ms), an update 27.2 ms and a refresh frame 4.0 ms, as in phase 4.

Flaws the walk found, each fixed with a check:

- A tab opened while its bot was stopped stayed refused after Start, in Chat with no way to retry (`bot_session_window`).
- A running bot left By status and the count when its agent could not be told from a plain terminal, for example one started
  through a wrapper, while its row still said Needs you (`navigation.rs`, `bots.test.tsx`).
- An agent whose last output was read just after its exit was taken to work again, so its tab stayed and its bot looked as if it
  ran. This is older, and the window test above met it under load: 5 of 44 runs before, none of 28 after (`agent_fleet.rs`).
- By status repeated the bot's own name before its reason, and broke the heading "Sessions" inside the word (`bots.test.tsx`;
  the heading was seen in the second walk).

Left as it is, in `docs/NATIVE.md`: the native Chat of a stopped bot says "Connecting to CLI…" without the reason.

Pictures: [waiting, before and after](./pictures/before-after-waiting.png), [without bots, before and
after](./pictures/before-after-no-bots.png), [a job under its bot](./pictures/after-job.png), [By
status](./pictures/after-by-status.png), [folded](./pictures/after-folded.png).

## Verification

- `cargo test -p perch-core`, `cargo test -p perch-native`, `npm run build`, `npm test`, `cargo fmt --check`,
  `cargo clippy --workspace --all-targets` with no new warnings.
- The pictures, and a line per acceptance point that says what was seen.

Outcomes on 2026-12-02:

- `cargo test -p perch-core`: 1,473 passed.
- The whole native suite on the final commit: all 85 targets passed. An earlier run had two failures: `bot_session_window`
  led to the fix for late output above, and `editor_engine` is timing sensitive and passes alone.
- `npm test`: 1,715 passed. `npm run build` passed. The `mods-runtime` tests: 160 passed, and its bundle is current.
- `cargo fmt --check` passed. `cargo clippy --workspace --all-targets` shows no new warnings.
- The round 2 fixes changed no pixel (a tooltip, the retry of a tab, and the order of two signals), so the parity
  captures and the render numbers of the walk stand.

Review: rounds 1, 2 and 3 by `pi` (REQUEST_CHANGES each, files in `plans/reports/`). Round 3's late-title finding is
fixed; `cargo test -p perch-core` passed again (1,473) and `bot_session_window` passed six times in a row. The suite run
above is of the commit before that fix, which touches only core. Open at the end: the keyboard folding of the native
sidebar (not met; the lead and the owner decide) and the walk's gaps (Chat in Perch, a schedule, and Retry in native Chat).

## Risk and rollback

The docs go with the phase they describe. Each fix is a commit of its own and can be reverted alone.
