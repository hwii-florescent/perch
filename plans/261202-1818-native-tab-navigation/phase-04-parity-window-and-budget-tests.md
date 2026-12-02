---
phase: 4
title: "Parity, window and budget tests"
status: pending
priority: P2
effort: "1.5-2d"
dependencies: [1, 2, 3]
---

# Phase 4: Parity, window and budget tests

## Goal

Prove the whole feature where it runs:
- The native Tab order equals the web's (WebKit, Option-Tab) for the same stock screen and state.
- A headless window tabs through the sidebar and Settings and presses controls.
- Terminals, the editor and browser pages keep Tab.
- The ring is drawn where the focused element is, in the accent colour.
- A Tab press stays inside the script budget on big screens.

## Context (read first)

- `e2e/native-parity/`: `web-reference.spec.ts` renders each screen's fixture states (`fixtures/<screen>.json`,
  `screens.json`) in headless WebKit (`playwright.config.ts`: "the Mac app is a WKWebView") and writes the web JSON.
  `compare.mjs` gates them, and `compare.test.mjs` tests the gate.
- The native JSON writers:
  - `crates/perch-native/tests/common/parity.rs` `capture` (line 464) for the sidebar (`tests/mods_screen_capture.rs`);
  - `crates/perch-native/tests/common/parity_screens.rs` (the report at about line 1552) for the chrome and floating
    screens (`tests/mods_chrome_capture.rs`, `tests/mods_floating_gate.rs`).
- WebKit on macOS moves plain Tab only between text fields. Option-Tab reaches every control, which is the order a
  person with keyboard navigation on gets. The reference presses `Alt+Tab`, and native (always on, decision 1) must
  equal it. Chromium and jsdom are not references.
- `crates/perch-native/tests/sidebar_click_window.rs`: a headless workspace with stock screens and no core.
  `tests/common/mod.rs`:
  - `run(name, scenario)` (line 86) starts an isolated core and daemon (`PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
    `PERCH_SETTINGS`, `HOME`) and stops them when the scenario ends. `Rig::close` only drops the window;
  - `Rig::key`, `type_text` and `rows` drive and read a terminal.
- `crates/perch-native/src/keymap.rs:1154-1174`: the key recorder refuses a plain key for a global command ("Include ⌘,
  ⌃ or ⌥.").
- `crates/perch-native/tests/screen_engine_measure.rs` (release) measures the 44-session sidebar.
  `tests/git_many_files_window.rs` and `tests/files_window.rs` build big Review and Files states.
- Phase 2 names the ring `focus-ring:<data-testid or id>` while probing.

## Files

- Modify `e2e/native-parity/web-reference.spec.ts`, `e2e/native-parity/compare.mjs`, `e2e/native-parity/compare.test.mjs`.
- Modify `crates/perch-native/tests/common/parity.rs` and `crates/perch-native/tests/common/parity_screens.rs`.
- Modify `crates/perch-native/mods-runtime/react/renderer.mjs`: `handle.tabOrder()` (read-only keys of `tabbables`).
- Modify `crates/perch-native/mods/react-runtime/screen.js` and `crates/perch-native/src/mods/perch.rs`: while
  `probing()` is on, the screen reports its tab order after each render through a host function `reportTabOrder(list)`,
  and `Perch` keeps the latest per screen key for tests (`pub fn tab_order(&self, key) -> Option<Vec<String>>`). It is
  a no-op when not probing.
- Create `crates/perch-native/tests/keyboard_nav_window.rs`, and register it in `crates/perch-native/Cargo.toml`
  (`harness = false`, as its neighbours).
- Modify `crates/perch-native/tests/screen_engine_measure.rs`: a `tab_press` measure.
- Run `npm run build:mods-runtime` after the runtime changes; commit the regenerated files.

## Steps

1. **One key per stop, the same on both sides:** `data-testid`, else the parity name, else `<tag>:<aria-label or
   trimmed text, first 40 chars>`. Write it once in the web spec and once in `renderer.mjs`, each with a comment
   naming the other.
2. **Web reference.** For every state of `sidebar`, `settings`, `dialog`, `confirm`, `tabs`, `pane-header` and
   `status`, in the light theme only:
   - capture the resting screenshot and elements first, unchanged;
   - then focus the screen root and press `Alt+Tab` until the focus leaves the screen root or comes back to the first
     stop (cap 200);
   - write the keys as `tabOrder` in that state's JSON. Put the walk after the capture, so the baseline image never
     shows a ring.
3. **Native capture.** Each writer captures as today. Then, for the same states, it reads `perch.tab_order(key)` and
   writes `tabOrder`. The walk never changes the resting capture.
4. **Gate.** In `compare.mjs`, for those seven screens, `tabOrder` is required on both sides. A missing field fails,
   and so does an empty list where the web's is not empty. When the orders differ, report the first differing index
   and both lists. Add a passing case, a differing case and a missing-field case to `compare.test.mjs`. Modal screens
   compare only the stops inside the screen, so the web letting Tab escape a dialog (decision 3) does not show up.
5. **Window test, `keyboard_nav_window.rs`** (headless, `gpui_shell::probing` on, keys through `dispatch_keystroke`):
   - **Sidebar:** one bot, two projects and Quickchat (the `sidebar_click_window.rs` `state()`, plus a bot lead).
     Dispatch `f6` until the sidebar holds the keyboard (`keyboard_holder()`, from phase 3). Then dispatch `tab`
     until the probe has `focus-ring:workspace-bots-collapse` (fail after 50).
     - Assert the ring's bounds equal the header's bounds (inset 0 for the web's -2px offset with 2px width), and its
       border colour is the theme's accent token.
     - `enter`: the bot rows leave the probe, and the window's sidebar settings (`.sidebar.json` in the test's mods
       folder) list the bots key as folded. `space`: they come back.
     - Repeat for `workspace-chats-collapse` and one `project-toggle-<id>`. This is bots-sidebar acceptance 6 by
       keyboard.
     - Exactly one `focus-ring:*` record exists after each Tab.
     - A mouse click on the focused header removes the ring, and the click still folds the section.
   - **Settings:** dispatch `cmd-,`. With no autofocus in Settings, the first `tab` lands on its first stop (phase
     1's modal entry). Tab to a switch whose value this window can read without a core (an Appearance or sidebar view
     setting; if none can be, run this part under `common::run`) and press `space`. The value changes. Shift-Tab on
     the first stop lands on the last (wrap). Escape closes Settings, and the keyboard returns to where it was before
     (`focus_back`).
   - **Settings > Keyboard, recording a global command:** `tab` is refused with the recorder's message, the focus
     does not move, and recording `cmd-shift-y` (a free chord) is accepted.
   - **Confirm:** open the close guard. Shift-Tab to Cancel, then `enter`: nothing closes, and the session is still
     listed.
   - Save PNGs with `SHOT=<dir>` for the owner's look. They are not asserted.
6. **Terminals, the editor and browser pages keep Tab** (in the same file, under `common::run`, so its core and
   daemon are isolated and stopped):
   - A plain shell tab running `bash -c 'IFS= read -rsn1 k; printf "code:%d\n" "'\''$k"'`. Dispatch `tab`, and the rows
     show `code:9`. Nothing holds the keyboard.
   - A file tab with the editor engine focused (the `editor_typing.rs` set-up). Dispatch `tab`. The editor's focus
     handle is still the focused one, and its text changed as its own Tab changes it. No `focus-ring:*` record
     appears.
   - A browser tab with its page focused (the `browser_pane.rs` set-up; skip with a printed reason if WebKit is not
     available headless). Dispatch `tab`. The page's handle stays focused.
7. **Budget.** Add `tab_press` to `screen_engine_measure.rs`:
   - Shapes: the owner's sidebar (44 sessions), and a Review with many files (`git_many_files_window.rs` shape).
   - Give the screen the keyboard. Press Tab 30 times, then Shift-Tab 30 times.
   - For each press, time from the dispatch to the settled frame: the handler, any timers it starts, and the render
     and describe it causes.
   - Assert that the focused key changed on every press (a no-op cannot pass), that each press ran exactly one
     describe, and that each press takes under 16 ms of script time in release. Print the median and the maximum. A
     debug build only reports.

## Acceptance

- The parity run passes with `tabOrder` compared for the seven screens. No core, no agent:
  `cd e2e && npx playwright test -c native-parity/playwright.config.ts`, then
  `cargo test -p perch-native --test mods_screen_capture --test mods_chrome_capture --test mods_floating_gate`,
  then `node e2e/native-parity/compare.mjs --web-dir <web> --native-dir <native>`.
- `node --test e2e/native-parity/compare.test.mjs` passes.
- `cargo test -p perch-native --test keyboard_nav_window` passes.
- `cargo test --release -p perch-native --test screen_engine_measure` passes, with `tab_press` under 16 ms a press.
- `cargo test -p perch-native --test mods_responsive` still sees zero script renders on hover.

## Risks

- WebKit's Option-Tab order may differ from Chromium's for `tabIndex` on non-controls. The reference stays WebKit,
  because the Mac app is a WKWebView.
- No test takes focus on the owner's screen. Every key goes through `dispatch_keystroke` on a headless window, and
  every core and daemon is isolated by `common::run`.
