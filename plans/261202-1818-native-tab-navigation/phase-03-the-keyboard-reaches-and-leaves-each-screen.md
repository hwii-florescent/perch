---
phase: 3
title: "The keyboard reaches and leaves each screen"
status: pending
priority: P2
effort: "2-2.5d"
dependencies: [1]
---

# Phase 3: The keyboard reaches and leaves each screen

## Goal

The keyboard can get into an in-flow screen and back out without the pointer:
- F6 and Shift-F6 move it to the next or previous part of the window (owner decision 4).
- Tab past a screen's last control continues into the next part, in the web page's order (decision 3).
- Escape in an in-flow screen with nothing to cancel gives it back to the focused pane (decision 5).
- The pane header, status bar, agent control, Start and Project Home join (decision 6).

A terminal, editor or browser page that gets the keyboard keeps Tab.

If the owner answers decision 3 with "every screen wraps", skip step 6 and pass `tabs: "wrap"` for every screen in
`screen.js`. If the answer to decision 5 is no, skip step 8.

## Context (read first)

- `crates/perch-native/src/workspace.rs`:
  - `key()` (line 2924) runs before any view sees a key (`capture_key_down`, line 6134), and resolves the keymap with
    `KeyContext { in_terminal, typing: keyboard_held, ... }`.
  - `hold_keyboard`, `look_again_when_focus_moves` and `let_go_of_stale_hold` (lines 1282-1345): one held key at a
    time. `look_again_when_focus_moves` refreshes only the screen that holds now, never the previous one.
  - The draw-time hand-off (lines 5645-5675) gives the keyboard to the shown terminal unless a screen holds it.
  - `inflow_wanted` (around line 2340) lists the in-flow screens and their keys: `sidebar`, `tabs`, `status`,
    `start` / `project-home`, `pane-header#<id>`, `chat#<id>`, `agent-control#<id>` and `terminal-suggestions#<id>`,
    plus the drawer's screens. `focus_pane` (around line 2915) handles a click on a pane.
- `crates/perch-native/src/mods/perch.rs`:
  - `holdKeyboard` (line 2211) is a per-copy host function, with its closure capturing the copy's key.
  - `in_workspace` (line 2506) gives `Workspace` and its context, but no `Window`.
  - `in_window` / `run_in_window` (line 1801) run a window command with a `Window`, so a command can move GPUI
    focus.
  - Parts (`KEYS`, `WINDOW` and the rest, lines 40-58) decide which screens re-render.
- `crates/perch-native/mods/react-runtime/screen.js`: `copy.onFocus` → `hold(true)` → `this.keys.focus()` (lines
  145-160) is how a focused element brings the keyboard to the screen. The render-time let-go is at lines 280-292.
- `crates/perch-native/src/keymap.rs`: `SHORTCUTS` (line 104). `f1`-`f12` are valid keys (`valid_key`, line 698).
- `crates/perch-native/mods/<id>/main.js`: each screen's `keyboard` option. `sidebar`, `tabs`, `files`, `review`,
  `chat`, `browser-toolbar` and `terminal-search` are `"in-flow"` today. `pane-header`, `status`, `agent-control`,
  `start` and `project-home` have none.

## Files

- Modify `crates/perch-native/src/keymap.rs`: two shortcuts.
- Create `crates/perch-native/src/workspace/regions.rs` (beside the other split-out parts of `workspace/`) for the
  region order and moves. Keep only the calls in `workspace.rs`.
- Modify `crates/perch-native/src/mods/perch.rs`: `focusRequest` (reader), `focusDone` and `leaveKeyboard`
  (functions), and a new part `FOCUS`.
- Modify `crates/perch-native/mods/react-runtime/screen.js`, and `crates/perch-native/mods/react-runtime/host.js`
  (where `copy.host` is defined; add `focusRequest`, `focusDone` and `leaveKeyboard` beside `holdKeyboard`, line 633).
- Modify `main.js` of `pane-header`, `status`, `agent-control`, `start`, `project-home` and `browser` (the drawer's
  Browser screen, which has buttons) under `crates/perch-native/mods/`: add `keyboard: "in-flow"`. Check each one draws only buttons and fields that should
  hold the keyboard. List any you leave out, with the reason, in the report. `toast` and `tab-drag` stay out.
- Tests: `keymap.rs` unit tests, and `crates/perch-native/tests/workspace_keys_window.rs` (extend).

## Steps

1. **Regions.** `regions(&self, cx) -> Vec<Region>` lists what is drawn now, in the web's document order. Check this
   table against `packages/web/src/App.tsx` and its layout before coding:

   | # | Region | Kind | Present when |
   |---|--------|------|--------------|
   | 1 | `sidebar` | screen | the sidebar is shown |
   | 2 | `tabs` | screen | always |
   | 3 | `pane-header#<active>` | screen | the active pane has a header |
   | 4 | the active pane's content | `Pane(id)` for a terminal, editor or browser view; a screen for `chat#<id>`, `agent-control#<id>`, Files or Review | a tab is active |
   | 4' | `start` or `project-home` | screen | no tab is active |
   | 5 | the drawer's screen (`files`, `review` or `browser`), then its `browser-toolbar` copy and its page | screen, screen, `Pane` | the drawer is open |
   | 6 | `status` | screen | always |

   Split panes other than the active one are not regions; `panes.next` already moves between them.
2. **Where the keyboard is.** `current_region` is the held key when `keyboard_held` is set. Otherwise it is
   `Pane(active)` when that view's focus handle is focused (`focused_terminal`, or an engine's `focus_handle` from
   `mods/engines.rs`), or when a browser page is first responder (its engine's `has_focus()`, `browser/view.rs`).
   A WKWebView that is first responder still passes F6 to the window through the existing AppKit key monitor; check
   that `browser/` forwards window shortcuts, and if F6 is not among them, add it there. Otherwise it is `None`, and
   F6 then starts at region 1.
3. **Shortcuts.** Add these to `SHORTCUTS`:
   - `s("focus.region.next", "Move the keyboard to the next part of the window", &["f6"])`
   - `s("focus.region.prev", "Move the keyboard to the previous part of the window", &["shift+f6"])`

   In `run_command` (which has the `Window`), they call `move_region(dir, window, cx)`. They do nothing while a modal
   screen is up (`key()` already returns before the keymap then). If a test compares the native command list with the
   web's, list these two there as native-only, with the reason.
4. **Moving.** `move_region(from, dir, window, cx)` runs inside a window command, so it has the `Window`. It takes the
   region after `from` (or before it), wrapping round, and does the whole transfer in that one call:
   - **Let go of the old holder.** If `keyboard_held` names a screen other than the target, set it to `None`, move
     GPUI focus to `root_focus` at once, and refresh that screen's script view. Its next render sees its own handle
     unfocused, blurs its element (so a rename ends) and calls `hold(false)` (`screen.js:280-292`). This does not
     depend on the order of renders.
   - **A pane.** For `Pane(id)`, focus that view: a terminal's or engine's GPUI handle, as the draw-time hand-off
     does; a browser page through its engine's `focus()` (`browser/view.rs`, `makeFirstResponder`).
   - **A screen.** Set `self.focus_request = Some(FocusRequest { key, load, edge, serial })`. `load` is
     `perch.loads(key)`; `edge` is `"first"` going forward and `"last"` going back; `serial` increases each time.
     Notify the `FOCUS` part.
   - **Stale requests.** Clear `focus_request` when a modal opens, when `focus_pane` runs (a click on a pane), when
     `keyboard_held` changes to another key, when the target leaves `inflow_wanted`, and in `render` when the window's
     focused handle is no longer `root_focus` (the person clicked something). A queued request then cannot pull the
     keyboard back.
5. **The screen's side.** The `focusRequest` reader returns the request only when its key and `load` are the
   copy's (the closure captures both, as `holdKeyboard`'s does), else null. In `screen.js` `render`, on a request with
   a newer serial, on `cx.timer.after(0)`:
   - read `focusRequest()` again, and stop unless it is the same serial (this is the transfer-time check);
   - call `this.handle.focusEdge(edge)`, then `this.hold(true)` and `this.keys.focus()` in the same turn, so no
     second timer can act later. The existing `onFocus` timer then finds the keys already focused and does nothing.
     Call `copy.host.focusDone(serial)`, which clears the request;
   - if `focusEdge` returned false (no stops), call `copy.host.leaveKeyboard(dir)` so the window skips this region.
     The window stops after one full round with no stops; never loop.
6. **Tab past the end.** When `handle.key` returns `"edge-next"` or `"edge-prev"` in an in-flow screen:
   - blur the element (`this.handle.blur()`), keep it as `this.lastFocused`, and call `hold(false)`;
   - call `copy.host.leaveKeyboard("next" | "prev")`. This goes through the window-command path (`in_window`, a
     command `focus.region.leave` with `{ from: <key>, dir }`), never `in_workspace`, because moving focus needs the
     `Window`. The command runs later, so it checks again when it runs: no modal is up, `keyboard_held` is `None`
     or `from`, and no pane view has the focus. If any of these fails, it does nothing.
7. **A modal over a holding screen.** When a modal opens while a screen holds the keyboard, keep that key as
   `restore_after_modal` before the screen lets go. When the last modal closes (after `focus_back`,
   `workspace.rs:1439`), if that screen is still drawn, issue a focus request with edge `"restore"`. Phase 1's
   `focusEdge("restore")` refocuses the element the screen last had. A modal over a terminal still returns to the
   terminal through `focus_back`, as today.
8. **Escape.** In an in-flow screen, when `handle.key` returned false for `Escape` and the active element is not a
   text field (`isTextField` from `dom.mjs`): blur, `hold(false)`, then call `copy.host.leaveKeyboard("pane")`. That
   focuses `Pane(active)` when there is one, else the window's root focus.
9. **Joiners.** Add `keyboard: "in-flow"` to the six `main.js` files. They hold the keyboard only while one of their
   elements is focused, as the sidebar does, so a click still leaves typing in the terminal.
10. **Terminals and engines keep Tab.** Make no change in `terminal/`, `editor/` or `browser/`. The keymap binds no
   plain Tab, and a screen's `on_key_down` returns early while an engine inside it has the GPUI focus (`screen.js`
   line 302). Phase 4 tests both. F6 is the window's in every context (decision 4 accepts that cost).
11. **Only if decision 1 is "follow macOS":** add `perch.keyboardNavigation()`. It reads
    `defaults read -g AppleKeyboardUIMode` when the window gains focus (2 or 3 means on). When it is off, phase 1's
    `tabbables` keeps only text fields, lists (`tabIndex` on `[role=listbox|tree|grid]`) and engine slots.

## Tests

- `keymap.rs` unit test: `f6` and `shift+f6` resolve to the two commands in every `KeyContext` (`in_terminal`,
  `typing`). They can be rebound through `keys.json` and cleared with `""`.
- `workspace_keys_window.rs` (headless, stock screens on, no core; the `sidebar_click_window.rs` set-up). Add a
  `pub fn keyboard_holder(&self) -> Option<&str>` beside `keyboard_held` for the assertions:
  - A terminal focused, with the drawer open. F6 → the drawer's screen holds. F6 → `status`. F6 → `sidebar`. Shift-F6
    walks back the same way, and the terminal's handle is focused again at region 4.
  - An empty workspace (no tab): F6 from nothing lands on the sidebar, a second F6 on `tabs`, and a third on
    `start` (or `project-home`), whose first control then holds the keyboard.
  - In the sidebar, Tab past the last control: `tabs` holds and `focus_report("tabs").active` is its first stop. The
    sidebar's `focus_report("sidebar").active` is null (phase 1's report, with probing on). Shift-Tab on the
    sidebar's first control lands on `status`'s last control.
  - A sidebar rename field open, then F6: the rename ends (its `onBlur` ran), and `tabs` holds.
  - F6 dispatched, then a mouse down on the terminal before the next draw: after drawing, the terminal still has the
    keyboard and `keyboard_holder()` is `None`.
  - Escape in the sidebar (a button focused) gives the keyboard back to the terminal.
  - The sidebar holding (a button focused), open Settings with `cmd-,`, then Escape: the sidebar holds again and
    `focus_report("sidebar").active` is the same button.
  - A same-key reload between F6 and the next draw (bump the sidebar's load in the test): the request is dropped and
    nothing holds.
  - A modal opened between F6 and the next draw: the request is dropped, and the modal has the keyboard.
  - A browser tab (the `browser_pane.rs` set-up): F6 from the page moves the keyboard to the next region, and Shift-F6
    gives the page its first responder again (`has_focus()`).
  - A click on a sidebar button leaves the terminal focused, as before.

## Acceptance

- The tests above pass, and `cargo test -p perch-native --lib` passes.
- `cargo test -p perch-native --test mods_sidebar_window --test sidebar_click_window --test tab_rename_window --test
  workspace_tabs_window --test chat_window --test mods_agent_control_window` pass.
- `npm run build:mods-runtime` was run after the `screen.js` change (it copies `react-runtime/` into the binary's
  list); `build.mjs --check` passes.
- `cargo clippy --workspace --all-targets` adds no warnings.

## Risks

- A region that never says it has no stops would stall F6. Step 5 bounds the skip to one round.
- F6 is taken from terminal programs (decision 4). It can be rebound.
