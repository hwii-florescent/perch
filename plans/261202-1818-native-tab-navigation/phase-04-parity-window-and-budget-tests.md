---
phase: 4
title: "Parity, window and budget tests"
status: pending
priority: P2
effort: "1-1.5d"
dependencies: [1, 2, 3]
---

# Phase 4: Parity, window and budget tests

## Goal

Prove the whole feature where it runs. The native Tab order equals the web's for the same stock screen and state. A
headless window tabs through the sidebar and Settings and presses controls. Terminals and the editor keep Tab. A
Tab press stays inside the script budget.

## Context (read first)

- `e2e/native-parity/`: `web-reference.spec.ts` renders each screen's fixture states (`fixtures/<screen>.json`,
  `screens.json`) in headless WebKit and writes the web JSON. `crates/perch-native/tests/common/parity.rs` and
  `tests/mods_screen_capture.rs` write the native JSON (schema `perch-native-parity/1`). `compare.mjs` gates them, and
  `compare.test.mjs` tests the gate.
- WebKit on macOS moves plain Tab only between text fields. Option-Tab reaches every control, which is the order a
  person with keyboard navigation on gets. So the reference presses `Alt+Tab`, and native (always on, decision 1)
  must equal it.
- `crates/perch-native/tests/sidebar_click_window.rs`: a headless workspace with stock screens and a sidebar
  `State`, with no core. `tests/common/mod.rs` `Rig` starts an isolated core and daemon for terminal tests
  (`run`, `key`, `type_text`, `rows`) and isolates `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS` and
  `HOME`.
- `crates/perch-native/tests/screen_engine_measure.rs` (release) measures the 44-session sidebar.
- Phase 2 names the ring `focus-ring:<data-testid or id>` while probing, so a test can read which element has it.

## Files

- Modify `e2e/native-parity/web-reference.spec.ts`, `e2e/native-parity/compare.mjs`,
  `e2e/native-parity/compare.test.mjs`, `crates/perch-native/tests/common/parity.rs`.
- Modify `crates/perch-native/mods-runtime/react/renderer.mjs`: a read-only `handle.tabOrder()` returning the keys
  of `tabbables`, for the capture.
- Create `crates/perch-native/tests/keyboard_nav_window.rs`, and register it in `crates/perch-native/Cargo.toml`
  (`harness = false`, as its neighbours).
- Modify `crates/perch-native/tests/screen_engine_measure.rs`: a `tab_press` measure.

## Steps

1. **One key per stop, the same on both sides:** `data-testid`, else the parity name, else
   `<tag>:<aria-label or trimmed text, first 40 chars>`. Write it once in the web spec and once in `renderer.mjs`, with
   a comment in each pointing to the other.
2. **Web reference.** For the states of `sidebar`, `settings`, `dialog`, `confirm`, `tabs`, `pane-header` and
   `status` (both themes are not needed; light only), focus the screen root, then press `Alt+Tab` until the focus
   leaves the screen root or returns to the first stop (cap 200). Write the keys as `tabOrder` in that state's JSON.
3. **Native capture.** In `parity.rs`, for the same states, write `tabOrder` from `handle.tabOrder()`.
4. **Gate.** In `compare.mjs`, when both JSONs have `tabOrder`, they must be equal. On failure, report the first index
   where they differ and both lists. Add a passing and a failing case to `compare.test.mjs`. A screen whose order
   differs for a reason that is accepted goes in `accepted-failures.json` with that reason. The expected one is a
   modal dialog, where the web would leave the dialog and native wraps (decision 3); the comparison covers only the
   stops inside the screen, so this should not fail.
5. **Window test, `keyboard_nav_window.rs`** (headless, `PERCH_NATIVE_TEST=1` not needed, with `gpui_shell::probing` on):
   - Sidebar with one bot, two projects and Quickchat (the `state()` fixture of `sidebar_click_window.rs`, plus a bot
     lead). Dispatch `f6`. Then dispatch `tab` until the probe shows `focus-ring:workspace-bots-collapse` (fail after
     50). Dispatch `enter`: the bot rows leave the probe, and the window's sidebar settings (`.sidebar.json` under the
     test's mods dir) list the bots key as folded. Dispatch `space`: they come back. Do the same for
     `workspace-chats-collapse` and one `project-toggle-<id>`. This is bots-sidebar acceptance 6, by keyboard.
   - Exactly one `focus-ring:*` record exists after each Tab. After a mouse click on a sidebar button, none exists.
   - Settings: dispatch `cmd-,`, then Tab to a switch and press `space`. The setting changes. Pick a switch whose
     value this window can read without a core (an Appearance or sidebar view setting). If every switch needs the
     core, run this part under `common::run`, whose core is isolated. Shift-Tab on the first stop lands on the last one (wrap). Escape closes Settings.
   - Settings > Keyboard, recording a key: `tab` is recorded as the binding and does not move the focus (the source's
     window listener prevents it).
   - Save PNGs with `SHOT=<dir>` for the owner's look at the ring. They are not asserted.
6. **Terminals and the editor keep Tab** (in the same file, using `common::run` with an isolated core and daemon):
   - A plain shell tab with `cat -v` running. Dispatch `tab`. The rows show `^I`, and no screen holds the keyboard.
   - A file tab with the editor engine focused (`editor_typing.rs` set-up). Dispatch `tab`. The editor's text changes
     as its own Tab does, and the file screen's `activeElement` does not move (no `focus-ring:*` record appears).
   - Clean up the core and daemon (`Rig::close`), as `workspace_keys_window.rs` does.
7. **Budget.** In `screen_engine_measure.rs`, add `tab_press`. At the owner's shape (44 sessions), give the sidebar
   the keyboard and press Tab 30 times, then Shift-Tab 30 times. Assert that every press's script time (the handler
   plus the render it causes) is under 16 ms in release, and print the median and maximum. In a debug build, only
   report.

## Acceptance

- `cd e2e && npx playwright test -c native-parity/playwright.config.ts`, then the native capture tests, then
  `node e2e/native-parity/compare.mjs --web-dir ... --native-dir ...` pass, with `tabOrder` compared for the seven
  screens. The run uses no core and no agent.
- `cargo test -p perch-native --test keyboard_nav_window` passes.
- `cargo test --release -p perch-native --test screen_engine_measure` passes with `tab_press` under 16 ms per press.
- `cargo test -p perch-native --test mods_responsive` still sees zero script renders on hover.
- `node --test e2e/native-parity/compare.test.mjs` passes.

## Risks

- WebKit's Option-Tab order could differ from Chromium's for `tabIndex` on non-controls. The reference is WebKit
  because the Mac app is WKWebView. Keep it.
- A screen state whose fixture has no stops gives an empty `tabOrder` on both sides. That is still compared.
- No test here takes focus on the owner's screen. Every key goes through `dispatch_keystroke` on a headless window.
