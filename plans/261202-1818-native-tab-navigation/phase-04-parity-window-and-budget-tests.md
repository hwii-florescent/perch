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
  - `crates/perch-native/tests/common/parity.rs` `capture` (line 464), called for the sidebar by
    `tests/mods_sidebar.rs` (lines 120-141);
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
- Phase 2 names the ring `focus-ring:<data-testid or id>` while probing. Phase 1's `Perch::focus_report(key)` gives a
  screen's focused key and tab stops while probing.
- `compare.mjs` `judge` (line 269) waives a failing state listed in `accepted-failures.json` by its label
  (`settings/keyboard/light` is listed today).

## Files

- Modify `e2e/native-parity/web-reference.spec.ts`, `e2e/native-parity/compare.mjs`, `e2e/native-parity/compare.test.mjs`.
- Modify `crates/perch-native/tests/common/parity.rs` and `crates/perch-native/tests/common/parity_screens.rs`.
- Create `crates/perch-native/tests/keyboard_nav_window.rs`, and register it in `crates/perch-native/Cargo.toml`
  (`harness = false`, as its neighbours).
- Modify `crates/perch-native/tests/screen_engine_measure.rs`: a `tab_press` measure.
- Run `npm run build:mods-runtime` after the runtime changes; commit the regenerated files.

## Steps

1. **One key per stop, the same on both sides:** phase 1's key (`data-testid`, else the parity name, else
   `<tag>:<aria-label or trimmed text, first 40 chars>`). Write it in the web spec with a comment naming
   `screen.js`'s copy.
2. **Web reference.** For every state of `sidebar`, `settings`, `dialog`, `confirm`, `tabs`, `pane-header` and
   `status`, in the light theme only:
   - capture the resting screenshot and elements first, unchanged;
   - then focus the document body and press `Alt+Tab`, recording each focused element that is inside the screen's
     keyboard scope: its parity root and anything it portals into `body` (the confirm's buttons are portalled out of
     `[data-parity-card]`, `confirm/main.tsx:55-85`; mark the scope with the screen's mount, not the parity card).
     Stop when the first recorded stop comes back. Fail the spec when the same element repeats before that (a stall)
     or when the cap of 200 presses is reached;
   - write the keys as `tabOrder` in that state's JSON. Put the walk after the capture, so the baseline image never
     shows a ring.
3. **Native capture.** Each writer captures as today. Then, for the same states, it walks with real keys. The capture
   windows mount standalone views with no `Workspace` (`parity.rs:494-500`, `parity_screens.rs:627-641`), so the
   start is test-only: modal screens take the keys by themselves (phase 1's entry, `isTopModal()` is true with no
   workspace); for in-flow screens the harness calls `perch.request_focus(key, "first")` (phase 3), which uses the
   same transfer path. Both sides then start from the first stop. Dispatch `tab` through `dispatch_keystroke`, draw,
   and read `focus_report(key).active` after each press, until the first stop comes back or the screen reports an edge.
   A repeat before that, or 200 presses, fails the capture. It writes that list as
   `tabOrder`. The `order` field of the report is not used here, so a reversed or broken key path cannot pass. The
   walk runs after the resting capture and never changes it.
4. **Gate.** In `compare.mjs`, for those seven screens, `tabOrder` is required on both sides. Keyboard results are
   their own result labels (`<screen>/<state>/keyboard`), and `judge` never waives them: `accepted-failures.json`
   cannot list them. A missing JSON on either side (`compare.mjs:314-318` today treats a missing native JSON as an
   ordinary visual failure) also fails the keyboard result. An empty `tabOrder` passes only when the fixture state
   says `"keyboard": "none"` (add it to states with no enabled control, such as `confirm`'s `run-busy`); otherwise an
   empty list fails. When the orders differ, report the first differing index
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
     - In the close guard, the "Don't ask again" check box shows a ring when Tab reaches it (phase 1's user-agent
       rule).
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
   - A browser tab with its page first responder (the `browser_pane.rs` set-up, a fake page). Dispatch `tab`: the
     page keeps `has_focus()`, and no screen holds the keyboard. That Tab moves the focus inside a real page is shown
     by `tests/browser_webkit.rs` if it can run without taking focus; otherwise it is in the owner's check (phase 5).
7. **Budget.** Add `tab_press` to `screen_engine_measure.rs`:
   - Shapes: the owner's sidebar (44 sessions), and a Review with many files (`git_many_files_window.rs` shape).
   - Give the screen the keyboard on its first stop. Time only interior moves: press Tab `min(30, stops - 1)` times
     and Shift-Tab as many, so no press reaches an edge or leaves the screen. Edges are covered by phase 3's tests.
   - For each press, take the difference of the existing `script_time()` metric from before the dispatch to the
     settled frame: the handler, any timers it starts, and the render and describe it causes. Walk within one
     fixture at a time.
   - Assert that the focused key changed on every press (a no-op cannot pass), that each press ran exactly one
     describe (phase 1's `handle.describes` counter, read through the focus report), and that each press takes under 16 ms of script time in release. Print the median and the maximum. A
     debug build only reports.

## Acceptance

- The parity run passes with `tabOrder` compared for the seven screens. No core, no agent. From the repository root:
  `rm -rf e2e/artifacts-native-parity/web e2e/artifacts-native-parity/native`, then
  `(cd e2e && npx playwright test -c native-parity/playwright.config.ts)`, then
  `cargo test -p perch-native --test mods_sidebar --test mods_chrome_capture --test mods_floating_gate` (check with
  `grep -ln 'parity::capture\|parity_screens::' crates/perch-native/tests/*.rs` that no other writer is needed), then
  `node e2e/native-parity/compare.mjs --web-dir e2e/artifacts-native-parity/web --native-dir
  e2e/artifacts-native-parity/native --out e2e/artifacts-native-parity/report`. Visual and keyboard results are
  reported separately.
- `node --test e2e/native-parity/compare.test.mjs` passes.
- `cargo test -p perch-native --test keyboard_nav_window` passes.
- `cargo test --release -p perch-native --test screen_engine_measure` passes, with `tab_press` under 16 ms a press.
- `cargo test -p perch-native --test mods_responsive` still sees zero script renders on hover.

## Risks

- WebKit's Option-Tab order may differ from Chromium's for `tabIndex` on non-controls. The reference stays WebKit,
  because the Mac app is a WKWebView.
- No test takes focus on the owner's screen. Every key goes through `dispatch_keystroke` on a headless window, and
  every core and daemon is isolated by `common::run`.

## Added after phase 1 and 2 (lead's decisions and review notes)

- **Accepted difference from the web.** The web's confirmation is `aria-modal` with no focus trap or `inert`, so a web Tab
  can leave it for the controls behind it. Native keeps Tab inside an in-screen confirmation, as decision 3 has modal
  screens wrap. Cover it in the window test (Tab and Shift-Tab from the confirmation never reach the covered screen, and
  Return there presses nothing behind it) and record it in the parity gate (`accepted-failures.json` or the gate's notes)
  as an accepted difference, with this reason.
- **Which element has the ring.** A ring is named `~focus-ring:<data-testid or id>` while tests probe, but a screen's own
  permanent outlines (the chat's suggestion cards and current find match) are named the same way and share a test id.
  Match the ring to `document.activeElement` (`focusReport().active`) instead of reading the name alone.
