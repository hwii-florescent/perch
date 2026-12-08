---
title: "Bots in the sidebar"
description: "A bot's row says what it needs from you, never disappears, holds its jobs, and starts and stops the bot."
status: done
priority: P2
effort: 7-9d
branch: bots-in-the-sidebar-from-orca-and-mausbot
tags: [feature, native, backend, frontend]
blockedBy: []
blocks: []
created: 2026-12-02
---

# Bots in the sidebar

**Status: approved by the owner on 2026-12-02: yes to all six decisions below, and one more, that every top-level section folds
(`docs/DECISIONS.md`, "Bots in the sidebar"). Built one phase at a time, each reviewed before the lead merges it.**
Reviewed once by the `code-review` skill at high effort; every finding is fixed: [review](../reports/review-261202-bots-sidebar-round-1.md).
Analysis, sources, licenses and full decision matrix: [xia report](../reports/xia-261202-0001-bots-sidebar.md).
Written against `main` at `1eb73eaa`; built from `main` at `607c8f51`.

## Today and proposed

```text
TODAY                                   PROPOSED
 Projects                              ⌄ Bots                                   +
  ▸ perch                                 ◉ Night    2 jobs to approve   Needs you
     Fix login            Working           └ Fix flaky test  perch            ●
     Fix flaky test       Working         ◉ Support  Slack has a problem
 Quickchat                                ◉ Triage                       Stopped
 Bots                                  ⌄ Projects
  ◉ Night                                 ▸ perch
  ◉ Support                                  Fix login                    Working
 (Triage has no row)                   ⌄ Quickchat
```

"Fix flaky test" is Night's job. Night and Triage get a menu: **Stop…** or **Start**, and **Bot settings…**.
Bots, Projects and Quickchat each fold from their header and stay folded.
A bot that is running and needs nothing shows only its name and, while it works, Working.

## Contract

- **Outcome.** From the sidebar alone the owner can see which bot needs them and why, open the place that answers it, see
  what each bot is working on, and start or stop it. A bot never disappears unless it is deleted.
- **Constraints.** One 28 px line per row with state in words (2026-11-30, 2026-11-06). Rust owns the facts. Unknown is
  not exit: Start is refused while the state is unknown, and nothing starts a bot but the person's Start. Shared protocol
  changes are optional. Stock screens are edited in `packages/web/src/stock-ui` only. A remote host's bots make no claim
  beyond today's lead rows. Native is the product; the web client gets what the shared screen and the phone need.
- **Non-goals.** Avatars, two-line rows, message previews, ages, unread marks, sort modes, per-section search, bot groups,
  templates, sharing, a hover card, an inbox row, schedules in the sidebar, new notifications or sounds, and changes to
  how bots receive messages. The 2026-11-30 bots audit's engine findings stay separate. One matters to the wording here:
  a stopped bot still takes in messages, so the row says "Stopped", never "Paused".
- **Acceptance.**
  1. With one job card, one held reply and one failed reply waiting, the row reads Needs you with the reason, the bot is in
     By status > Needs you and in the "N need you" count, and answering each item clears it. All are answerable in Terminal
     and in Chat, and, except starting a job, while the bot is stopped.
  2. Stop from Settings with the bot's tab open, the agent's own `/exit`, and closing the tab each leave the bot's row
     and its session. Start uses that session again, and resumes its conversation whenever Start can today (an agent that
     cannot take a changed soul or memory on resume begins a new one, by the 2026-11-29 decision).
  3. A saved bot that never ran has a row; it opens Settings > Bots at that bot.
  4. A bot's job is listed once in By project, under its bot, with its Project's name.
  5. With no bots, the web client's sidebar is the same as before. The desktop app's draws the Bots heading and its +, with no
     rows and no empty-state text, above Projects (owner, 2026-12-03); folding still works and + opens Settings > Bots at New bot.
  6. Bots, Projects and Quickchat each fold from their header by mouse and keyboard, stay folded after a restart on both
     clients, and show while folded the most urgent state inside.
  7. `node e2e/native-parity/compare.mjs` passes for the sidebar and the sidebar stays inside its render budget.

## Owner decisions

Each changes or fills in an approved decision. The owner answered **yes to all six** on 2026-12-02
and added the seventh.

| # | Question | Recommendation | Changes | If no |
| --- | --- | --- | --- | --- |
| 1 | Do a bot's job cards, held replies, and replies or messages that failed count as **Needs you** (row, By status, the count, the next-session key)? | **Yes.** Ask and Hold are settings by which the owner chose to decide; a failed reply is already a thing only the owner can settle. A source problem, a refused sender and a failed schedule run do not count. | Attention definition (2026-11-03); Pending decisions shown only in that lead's pane | Phase 2 drops out; the row never says why |
| 2 | Does closing a bot's tab, or its agent ending, **keep its session**? | **Yes.** Closing the tab only closes the tab and the bot runs on, always visible in its row. Stop is the way to stop it. | "An exit ends the session" (2026-11-20), the close guard (2026-11-30), "Closing a lead stops its bot" | At least the exit half is needed, or Stop then Start can lose the conversation |
| 3 | Does a bot **without a session** get a row, and what does it open? | **Yes**, marked Stopped; a click opens Settings > Bots at that bot. | Deferred on 2026-11-26 | Such bots stay visible only in Settings |
| 4 | Do a bot's **jobs** sit under the bot and no longer under the Project? | **Yes**, with the Project's name muted. They keep their tab in the Project's strip. | "One row per bot" (2026-11-26); one order (2026-11-18) has this exception | Jobs stay unmarked rows in the Project |
| 5 | Does the Bots group move **above Projects**? | **Yes.** It is drawn only when there are bots, and it folds. (Amended 2026-12-03: the desktop app always draws it, as its heading and + when there are none; the web client keeps this rule.) | Its place after Quickchat (2026-11-26) | It stays last |
| 6 | Can a bot be **started, stopped and created** from the sidebar? | **Yes**: Start or Stop… and Bot settings… in the row's menu, "+" on the header. Editing and Delete stay in Settings. | "Only Start in Settings > Bots starts a bot" | The rows only open things |
| 7 | Added by the owner: do all **top-level sections fold**? | **Yes**, so a long list of Projects and bots stays manageable: Bots, Projects and Quickchat fold from their header and keep that state, on both clients. | The Projects header, which did not fold | |

Not decisions, because they keep what is approved: the row shows the bot's name, sorted by name; schedules stay in Settings.

## Phases

| # | Phase | Depends on | Owner decisions | Effort | Status |
|---|---|---|---|---|---|
| 1 | [A bot keeps its session](./phase-01-a-bot-keeps-its-session.md) | none | 2 | 1-1.5d | done |
| 2 | [What waits for the person](./phase-02-what-waits-for-the-person.md) | none | 1 | 2-2.5d | done |
| 3 | [Bots in the sidebar's data](./phase-03-bots-in-the-sidebar-data.md) | none | 3, 4, 6 | 2d | done |
| 4 | [The Bots group](./phase-04-the-bots-group.md) | 1, 2, 3 | 3 to 7 | 2-2.5d | done |
| 5 | [Docs and whole-flow check](./phase-05-docs-and-whole-flow-check.md) | 4 | all | 0.5-1d | done |

Phases 1 and 2 are useful alone and can ship first. Run 1 and 3 one after the other: both edit
`crates/perch-native/src/workspace.rs`.

## Dependencies

| Needed | State |
| --- | --- |
| Attention snapshot, drawn by both clients for any event with `requiresAction` | EXISTS |
| `bot_posts` and `suggestions` rows | EXISTS |
| `bots.list`, `bots.start`, `bots.stop`, `bots.changed` | EXISTS |
| `SessionRow`, `StateBadge`, `RowMenu`, `FoldedCount`, `ConfirmDialog` | EXISTS |
| Dismiss for a failed reply; replies in the Terminal's Pending decisions | NEW (phase 2) |
| `Navigation.savedBots`; sidebar commands for bots; Settings opened at a bot | NEW (phase 3) |
| Session deletion on exit; one order of sidebar and strip | CONFLICT, owner decisions 2 and 4 |

## Risks

| Risk | Answer |
| --- | --- |
| Needs you becomes noise | Only items the owner must settle count, one event per bot, no notification. Owner decision 1. |
| A mark that cannot be cleared | Phase 2 makes every counted item answerable or dismissable in both views before it counts, also for a stopped bot. |
| A bot runs on after its tab closes | Its row always stays, says Working while it works, and has Stop…. Owner decision 2. |
| `bots.list` asks perchd per bot | Asked on connect and on change only, one request in flight and one after it; never on a timer. |
| The sidebar's render budget | Rows stay memoised with string props; measured in phase 4. |
| The SDK version moves on `main` meanwhile | Take the next minor version when phase 3 lands. |

Risk score (xia): 2 critical assumptions, **Low**; both are owner decisions 1 and 2. Mode: `--improve`.

## Rollback

There is no database migration and no change to stored data. Each phase is its own commit series and reverts alone, from
the last to the first. After reverting phase 1, bots that were stopped keep their sessions, which the older code reads as
it does today. Reverting phase 2 leaves `dismissed` posts, a state the older code already has.

## License

Orca is MIT, OpenMausBot Apache-2.0. Only behaviour is taken: no code, text or art. If an implementer copies code from
Orca, its notice must come with it; nothing may come from OpenMausBot's `enterprise/`.

## Handoff

Plan ready at ./plans/261202-0000-bots-sidebar/plan.md. To implement, run /ak-cook plans/261202-0000-bots-sidebar/plan.md.
