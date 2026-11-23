---
status: completed
branch: feat/native-mods
worktree: /Users/hwiii/Github/perch-wt/native-mods
mode: both (owner: push, PR and merge to main; no beta branch exists, so both stages land on main)
route: bugfix
---

# Native client: tabs, workspaces, persistence and review UX

Source: owner request 2026-11-18 (ak-vibe --both). Evidence: `scout/*.md` in this folder.

## Outcome

The native client organizes tabs like the Tauri app: a workspace's strip shows all of its sessions and
its file, review and browser tabs, survives relaunch, reorders smoothly (horizontal and vertical),
keeps a stable workspace order, shows tooltips with shortcuts, and has a Git review that scrolls
predictably with inline comments sent to a chosen agent. Agents get a short native guide.

## Phases (file ownership is exclusive; each phase commits verified slices on its own branch)

| # | Phase | Owner | Files | Status |
| --- | --- | --- | --- | --- |
| 0 | Workspace order stable (attention sort off by default, sidebar settings kept) | lead | `mods/perch.rs`, `mods.rs` | done `5a514d15` |
| 1 | Workspace tab sets derived from the core, all tabs persisted, drawer follows the terminal's cwd | opus | `tabs.rs`, `workspace.rs` (strip/persist/drawer parts), `shell.rs`, `workspace/browsing.rs`, `sidebar/navigation.rs` | todo |
| 2 | Tab drag: horizontal lag and wrong drops, vertical tabs reorder, hover popover that stays | opus | `tab_drag.rs`, `workspace.rs` drag code only, `stock-ui/tabs`, `stock-ui/tab-drag`, `stock-ui/sidebar` drag parts | after scout |
| 3 | Tooltips from `title`/`aria-label`, `tip(label, command)` with shortcut | sonnet | `mods-runtime/react/gpui.mjs`, `sdk.mjs` (tip only), `packages/web/src/sdk.ts`, stock-ui button labels | todo |
| 4 | Git review scroll and comments | opus | `src/diff/*`, `src/git/*`, `sdk.mjs` (DiffView only), `stock-ui/review/*` | todo |
| 5 | Docs for agents | lead | `crates/perch-native/AGENTS.md`, `docs/NATIVE.md`, `docs/ARCHITECTURE.md` native section, `docs/DECISIONS.md`, root `AGENTS.md` link | in progress |

## Decisions (owner, 2026-11-18)

- Review composer opens inline under the selected line (reverses 2026-11-16 "pinned below"); the
  agent session to send to is chosen in the review header.
- Each file in the diff scrolls sideways on its own, with a visible scrollbar; a gesture moves one
  axis at a time.
- Lead defaults (no owner question needed): scoped file tabs follow the web's visibility rule (parity);
  tabs closed without ending a session (`put_away`) stay closed across relaunches; the Chats strip lists
  every quick chat as the web does.

## Acceptance criteria

1. After relaunch, clicking any session of a workspace shows every session of that workspace in the
   strip, in the core's order, plus its persisted file/review/browser tabs and splits.
2. Plain terminal, browser, file and review tabs come back after an app relaunch and a core restart.
3. In a session whose shell `cd`s outside its workspace, the drawer's Files and Git show that folder
   (`term:` scope, as the web); a file tab opened there stays after that terminal closes.
4. Workspace order never changes without a person's reorder; sidebar view settings survive relaunch.
5. Horizontal tab drag follows the pointer with no script render per move and drops in the slot shown;
   vertical tabs reorder by drag; no hover popover stays after the pointer or focus leaves.
6. Hovering any titled or icon-only button shows a tooltip; buttons bound to a command show the shortcut.
7. Review: stage/unstage/refresh keep the reading position; drawer and tab copies scroll independently;
   wheel gestures latch an axis; per-file horizontal and a vertical scrollbar; tree click scrolls to the
   file; one vertical scroller per column; inline composer; per-file collapse and Viewed; send to a
   chosen agent session.
8. `cargo test -p perch-native`, `npm test`, `npm run build`, `cargo fmt --check`, clippy (no new
   warnings) pass; each nontrivial change has a focused regression test.

## Non-goals

Moving GPUI/Ghostty pins, the core protocol shape (new optional fields only), the phone UI, the
sign-in hand-off with the Tauri core.
