---
phase: 3
title: "The keyboard reaches and leaves each screen"
status: pending
priority: P2
effort: "1.5-2d"
dependencies: [1]
---

# Phase 3: The keyboard reaches and leaves each screen

## Goal

The keyboard can get into an in-flow screen and back out without the pointer. F6 and Shift-F6 move it to the next or
previous part of the window (owner decision 4). Tab past a screen's last control continues into the next part, in the
web page's order (decision 3). Escape in an in-flow screen with nothing to cancel gives it back to the focused pane
(decision 5). The pane header and status bar join (decision 6). A terminal, editor or browser page that gets the
keyboard keeps Tab.

If the owner answers decision 3 with "every screen wraps", skip step 5 and pass `tabs: "wrap"` for every screen in
phase 1's `screen.js` change. If the answer to decision 5 is no, skip step 6.

## Context (read first)

- `crates/perch-native/src/workspace.rs`:
  - `key()` (line 2924) runs before any view sees a key (`capture_key_down`, line 6134), and resolves the keymap with
    `KeyContext { in_terminal, typing: keyboard_held, ... }`.
  - `hold_keyboard`, `look_again_when_focus_moves` and `let_go_of_stale_hold` (lines 1282-1345) handle the in-flow hold.
  - The keyboard hand-off at draw time (lines 5645-5675) gives it to the shown terminal unless a screen holds it.
  - `inflow_wanted` (around line 2340) lists the in-flow screens and their keys: `sidebar`, `tabs`, `status`,
    `start` / `project-home`, `pane-header#<id>`, `chat#<id>`, `agent-control#<id>` and
    `terminal-suggestions#<id>`, plus the drawer's screens.
- `crates/perch-native/src/mods/perch.rs`: `holdKeyboard` (line 2211) is the pattern for a per-copy host function
  that reaches the workspace (`perch.in_workspace`). Parts such as `KEYS` and `WINDOW` (lines 40-58) decide which
  screens re-render.
- `crates/perch-native/mods/react-runtime/screen.js`: `copy.onFocus` → `hold(true)` → `this.keys.focus()` (lines
  145-160) is the path a focused element already takes to bring the keyboard to the screen.
- `crates/perch-native/src/keymap.rs`: `SHORTCUTS` (line 104); `f1`-`f12` are valid keys (`valid_key`).
- `crates/perch-native/mods/<id>/main.js`: each screen's `keyboard` option (`sidebar`, `tabs`, `files`, `review`,
  `chat`, `browser-toolbar` and `terminal-search` are `"in-flow"` today; `pane-header` and `status` have none).

## Files

- Modify `crates/perch-native/src/keymap.rs`: two shortcuts.
- Modify `crates/perch-native/src/workspace.rs`, or create `crates/perch-native/src/workspace/regions.rs` if the code
  is over about 80 lines (`workspace/` already holds split-out parts): the region order and the moves.
- Modify `crates/perch-native/src/mods/perch.rs`: `focusRequest` (reader) and `leaveKeyboard` (function), a
  new part `FOCUS`, and their declarations.
- Modify `crates/perch-native/mods/react-runtime/screen.js`: obey a focus request, report an edge, and Escape.
- Modify `crates/perch-native/mods/pane-header/main.js` and `crates/perch-native/mods/status/main.js`: add
  `keyboard: "in-flow"`.
- Modify `crates/perch-native/mods/perch.d.ts` only if the host's typings list host functions.
- Tests: the `keymap.rs` unit tests, and `crates/perch-native/tests/workspace_keys_window.rs` (extend).

## Steps

1. **Region order.** Write one function, `regions(&self, cx) -> Vec<Region>`, that lists what is on screen now, in
   the web's document order. Check that order against `packages/web/src/App.tsx` and its layout components before
   coding:
   `sidebar` → `tabs` → for the focused pane (`self.tabs.active()`): `pane-header#<id>`, then its content (the
   terminal view, the editor engine, `chat#<id>`, `agent-control#<id>` or the file or review screen it shows) → the
   drawer's screen when the drawer is open → `status`. `Region` is `Screen(key)` or `Pane(id)` (a terminal, editor or
   browser view that owns a GPUI focus handle). Leave out a screen that is not drawn. Split panes other than the
   focused one are not regions; `panes.next` already moves between them.
2. **Where the keyboard is.** `current_region` is the `keyboard_held` key when one is set. Otherwise it is
   `Pane(active)` when that pane's view is focused (`focused_terminal`, or an engine's `focus_handle` from
   `mods/engines.rs`). Otherwise it is `None`.
3. **Shortcuts.** Add `s("focus.region.next", "Move the keyboard to the next part of the window", &["f6"])` and
   `s("focus.region.prev", "Move the keyboard to the previous part of the window", &["shift+f6"])` to `SHORTCUTS`.
   In `run_command`, they call `move_region(dir)`. They do nothing while a modal screen is up, which `key()`
   already guarantees. If a test compares the native command list with the web's (search `actions.rs` and
   `keymap.rs` tests for `SHORTCUTS`), list these two as native-only there, with the reason.
4. **Giving a screen the keyboard.** `move_region(dir)` picks the region after (or before) the current one, wrapping
   round and skipping a screen that has no tab stop (it says so through `leaveKeyboard`, below). For `Pane(id)`, it focuses that view's handle, as
   the draw-time hand-off does. For `Screen(key)`, it sets `self.focus_request = Some((key, edge, serial + 1))`,
   where `edge` is `"first"` going forward and `"last"` going back, and notifies the `FOCUS` part. The
   `focusRequest` reader returns that request to the copy whose key matches (the closure captures the key, as
   `holdKeyboard`'s does), else null. In `screen.js` `render`, when the request's serial is newer than the last seen,
   call `this.handle.focusEdge(edge)` on a `cx.timer.after(0)` (as `copy.onFocus` does). The existing `onFocus` path
   then holds the keyboard and focuses `this.keys`. If `focusEdge` returns false (no stops), call
   `copy.host.leaveKeyboard(dir)` so the window skips to the next region.
5. **Tab past the end.** In `screen.js` `on_key_down`, when `handle.key` returns `"edge-next"` or `"edge-prev"` for an
   in-flow screen, call `copy.host.leaveKeyboard("next" | "prev")`. Through `perch.in_workspace` this runs
   `move_region` from that screen's key. The old screen lets go through the existing `look_again_when_focus_moves` →
   blur → `hold(false)` path. Do not add a second release path.
6. **Escape.** In `screen.js`, for an in-flow screen, when `handle.key` returned false for `Escape` and the active
   element is not a text field (`isTextField`, exported from `dom.mjs`), call `copy.host.leaveKeyboard("pane")`. That
   focuses `Pane(active)` when there is one, else the window's root focus.
7. **Pane header and status bar.** Add `keyboard: "in-flow"` to their `main.js`. They then hold the keyboard only
   while one of their elements is focused, as the sidebar does, so a click still leaves typing in the terminal.
8. **Terminals and engines keep their keys.** Make no change in `terminal/`, `editor/` or `browser/`. The window's
   keymap binds no plain Tab, and a screen's `on_key_down` returns early when an engine inside it has the GPUI focus
   (`screen.js` line 302). Tests in phase 4 prove both.
9. **Option (decision 1 answered "follow macOS").** Only then: add `perch.keyboardNavigation()`, which reads
   `defaults read -g AppleKeyboardUIMode` once per window focus (2 or 3 means on). Pass it to `mount`, and make
   phase 1's `tabbables` keep only text fields, lists (`tabIndex` on a `[role=listbox|tree|grid]`) and engine slots
   when it is off.

## Tests

- `keymap.rs` unit test: `f6` and `shift+f6` resolve to the two commands in every `KeyContext`, including
  `in_terminal` and `typing`. They are rebindable through `keys.json` and can be cleared with `""`.
- `workspace_keys_window.rs` (headless, stock screens on, no core, the `sidebar_click_window.rs` set-up):
  - With a terminal focused, F6 gives the sidebar the keyboard (the held key is `sidebar`; add a
    `pub fn keyboard_holder(&self) -> Option<&str>` beside `keyboard_held` for the test). F6 again moves
    it to `tabs`. Shift-F6 moves it back.
  - In the sidebar, Tab past the last control lands in `tabs` (decision 3). Shift-Tab on the sidebar's first control
    lands in `status`, wrapping round.
  - Escape in the sidebar gives the keyboard back to the terminal: the terminal's focus handle is focused and
    `keyboard_held()` is false.
  - A click on a sidebar button leaves the terminal focused, as before.

## Acceptance

- The tests above pass, and `cargo test -p perch-native --lib` passes.
- `cargo test -p perch-native --test mods_sidebar_window --test sidebar_click_window --test tab_rename_window --test
  workspace_tabs_window --test chat_window` pass (the hold and blur paths are unchanged).
- `cargo clippy --workspace --all-targets` adds no warnings.

## Risks

- Two holders at once. `keyboard_held` is one slot, so a second screen's `hold(true)` replaces the first. The first
  then blurs on its next render (`look_again_when_focus_moves`). A test covers Tab from `sidebar` into `tabs`.
- A stale request. Keep the serial, and ignore a request whose key is not drawn (`let_go_of_stale_hold` already drops
  a stale hold).
- F6 taken from terminal programs (decision 4). It is rebindable.
