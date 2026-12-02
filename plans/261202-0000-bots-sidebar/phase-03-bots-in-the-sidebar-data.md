---
phase: 3
title: "Bots in the sidebar's data"
status: done
priority: P2
effort: "2d"
dependencies: []
---

# Phase 3: Bots in the sidebar's data

Status: done, reviewed by the code-review skill (REQUEST_CHANGES, round 3; pi had reached its usage limit in every round), every
finding fixed, the last round's fixes not reviewed again, 2026-12-02

## Goal

The sidebar is given every saved bot and its state, each bot's jobs with the bot, and commands to start, stop, create and
open a bot. Needs owner decisions 3, 4 and 6.

## Shape

```ts
/** Every saved bot on this computer, by name. Absent on a remote host, from a core without `bots.v1`, and until listed. */
savedBots?: {
  id: string; name: string;
  /** Left out while the core cannot be reached: nothing is claimed. */ state?: "running" | "stopped" | "unknown";
  /** Its session, when it has one. */ sessionId?: string;
  /** Live jobs, for Stop's question. */ subSessions: number;
  /** The first source that reports a problem, in words ("Slack has a problem"), and what it reports. */
  problem?: { label: string; detail: string };
}[];
```

`Navigation.bots` stays a `SessionInfo[]`: each lead by its bot's name, now followed by its sub-sessions, so
`nestSessions` nests them. Nothing new is added to the core's protocol.

## Files to modify

- `crates/perch-native/src/sidebar/navigation.rs` (`Store.bots`, `Navigation.saved_bots`, the jobs rule), `src/sidebar.rs`,
  `src/client.rs` (ask and keep `bots.state`), `src/mods/perch.rs`, `src/workspace.rs` (commands).
- `packages/web/src/navigation.ts` (the jobs rule), `src/perch-sdk.d.ts`, `src/mod-runtime.ts` (`SDK_VERSION`),
  `src/modCommands.ts`, `src/sdk.test.ts`.
- `packages/web/src/stock-ui/settings-bots/main.tsx`, `crates/perch-native/mods/settings/main.js` and `react-runtime/settings-props.js`
  (open at a bot or at New bot).
- `docs/MOD-SDK.md`.

## Steps

1. **Jobs rule, both clients.** A session whose `parentSessionId` is a bot's lead on the same host is listed in `bots`
   after that lead, and is left out of its Project's `workspaces[].sessions`, `sessions`, `top` and attention order.
   By status and In one list do not change. Write one helper per client and use it at each of those places. The tab strip
   does not change: the job runs in the Project's checkout and keeps its tab there. Check that a reorder in the strip or
   the sidebar keeps the place of a session that the other does not show.
2. **Native keeps the bots.** The client asks `bots.list` once connected to a core with `bots.v1` (this also subscribes it to
   `bots.changed`), again on `bots.changed`, and again when a lead or one of its jobs changes as `botsLifecycleKey`
   (`settingsRoutes.tsx`) defines. One request at a time, with at most one more after it. A failed answer keeps the last list. After a lost
   connection the names and ids stay, so no row disappears, and `state` and `problem` are left out until the next answer.
3. **Web** gives no `savedBots`. The shared screen then draws the group as today, with jobs. The web client is being
   retired (2026-12-01, two apps), and the phone keeps its lead rows.
4. **Commands** on native: `bots.start {id}`, `bots.stop {id}`, which send the core's
   existing requests and show its refusal as the window's notice (Stop of a bot with jobs asks first, in the window's close guard); and `app.settings {page?, bot?}`, where `bot` is an id or
   `"new"`. `open_screen("settings", {page})` already takes a page. An id that no longer exists opens the plain Bots page.
   Settings > Bots keeps one draft (`settings:bots:draft`) for a new bot and for edits alike, and this is the first way to
   reach another bot while it is kept. A kept draft is never replaced. If it is another bot's, or a new bot's, the page opens
   on that draft with the line "Unsaved changes to <name>. Save or cancel them to open <other>." Otherwise it opens the
   bot asked for.
5. **Only a person starts a bot.** `bots.start` and `bots.stop` must be refused to `perch mod do` and to a call without a
   person's press, as `agent.consent.*` is in `run_command`. Find how the window tells the two apart. If it cannot for a
   screen's command, do not add the commands: the row's menu opens the bot's settings instead, and the owner is told.
   Built: `perch.run` sees the press a screen is handling (`gesture::current`), so it hands
   these two to the window itself and `run_command` refuses them; the native window has no `perch mod do`. Settings' own
   Start (`perch.ask`) has the same check.
6. Raise `SDK_VERSION` to the next minor version and describe the fields and commands in `docs/MOD-SDK.md`.

## Verification

- `navigation.rs`: extend `a_bots_lead_is_one_row_of_the_bots_group_by_name`. Its assertion that a bot's sub-session is not
  in the group changes with owner decision 4. Add: a job is in no Project list; a promoted job is back in its Project; a
  saved bot without a lead is in `saved_bots`; a remote host has none; a disconnect keeps
  the names and drops the states.
- A new `packages/web/src/navigation.test.ts`: the same jobs rule with the same cases.
- `client.rs`: three `bots.changed` in a row make at most two requests.
- `npm test -w @perch/web -- sdk`, and `settings-bots`: with a kept draft of bot A, opening bot B or New bot keeps A's edits.

## Risk and rollback

Both clients must agree on the jobs rule: use the same named cases in both tests. Revert the commits; the fields are optional.
