# Phase 5 report: docs and the owner's check

Date: 2026-12-04. Branch build-keyboard-navigation-for-native-screens, main merged.

## Outcome
Phase 4's three open items are closed and the docs record the contract. The native tab strip and Settings > Keyboard give the web's Tab order, with no waiver left: keyboard 54 of 54 states compared and passing, `keyboardUnchecked` removed from both fixtures. The Review's 16 ms miss has a proven cause (below); it is not fixed.

## Commits (since the phase 4 report)
8a7c3948 (two-pass Review measure), 63cfdeb6 (the strip's review and browser tabs in the capture), 7332b640 (Settings > Keyboard in the web's order, the gate's run-busy marker fix), 4732f1c4 (docs), 3344bd49 (Reset all counts only the page's rows, the page's tests), then the review fixes.

## 1. Tab press in a 300-file Review: proven cause, not fixed
- There is no release-only slowdown. The 12 ms debug figure of phase 4 came from presses in a cheap state; at the same code a debug build takes a median of 26 ms and a worst of 36 ms, and release takes a median of 21-22 ms and a worst of 28 ms with parity names off (about 38 ms with names on, which phase 4's first measure included). The test now measures both passes (`git_many_files_window`).
- The cost is a press that moves the focus onto a rail row: `handle.focus` re-styles the row and its `:focus-within` ancestors and runs a describe over the 300-row rail (8-30 ms), then about 10 ms of engine renders and a timer entry. This is script (QuickJS has no JIT), so the 16 ms target is out of reach without making the rail's focus cheaper.
- Two targeted runtime optimizations on that path were tried and made no measurable difference, so they were reverted.
- A separate, real cost is outside `script_time`: `collect_between_frames` runs `JS_ComputeMemoryUsage`, a full-heap walk, after each script burst (12-20 ms of main thread). Candidates for the lead: skip the heap walk per burst, cache the rail rows' restyle, skip the second render `scrollIntoView` causes. The assertion stays at the 100 ms ceiling with the miss printed.

## 2. Tab order of the strip and Settings > Keyboard
- Strip: `parity_screens.rs` `window_from` feeds the review and browser tabs (`resources`, `browser_tabs`), so tabs/files-and-pages matches the web; its two accepted visual failures now pass and are off the list.
- Keyboard page: it draws every group at once, as the web does (the paging and the group buttons are gone, with `keyboardPages` and its test). The rows are `SETTINGS_ORDER` in `keymap.rs`, the web's 113 commands in its order; a test checks each exists once. Nothing compares the list with `keybinds.ts`: drift shows only when the web references are regenerated, and a new native command gets no row. The 241 stops equal the web's.
- (Superseded by the follow-up below: the 15 commands got a last group of their own.) The 15 commands only the native app has (`global.needsYouPrev`, `sidebar.organize`, `global.storage`, `agent.consent.stop`, `focus.region.next` and `.prev`, `terminal.scrollPageUp` and `Down`, `copy`, `paste`, `selectAll`, `takeControl`, `takeBack`, `takeBackAll`, `kill`) no longer have a row on the page, which is the 20 extra stops the first whole-page draw had. They stay bindable through the `keybindings` of the settings file. DECISIONS.md says so; the owner has not seen it.
- Budget: the page opens and draws with no script error (a render over 50 ms is cut off and shows an error, which `settings_keyboard_press` asserts there is none of, before and after 180 presses that scroll the page), and a Tab press on it costs a median of 12.5 ms, worst 15.1 ms (asserted at the 16 ms 90th percentile and 32 ms worst). The page has 241 stops, 14 of them Settings' own section list.
- Review round 1 found that hiding the 15 commands has side effects, handled: `hasOverrides` (Reset all) now counts only the rows the page shows, so a hidden binding does not enable it. Still true: recording a key on a visible row takes it off a hidden command that had it (`Keymap::record` works on the whole table), and Reset all clears hidden bindings too once a visible row was changed. 10 of the 15 have no default key and the key help skips unbound commands, so `agent.consent.stop` (the owner's own key for Stop), `global.storage`, `terminal.kill`, `terminal.takeControl`, the page scrolls, the two take-backs, `global.needsYouPrev` and `sidebar.organize` can only be bound by editing the settings file.
- Gate fix found on the way: a modal screen with no enabled control (confirm/run-busy) reported "(left a modal screen)" as a stop; the marker is now only for a walk that had stops. The capture of `confirm` is written by `mods_floating_gate`.
- The Keyboard state's visual accepted failure: native's column sits 3 px right of the web's in 247 of 248 checks (cause not found; the web's General page does not shift), and one row title differs ("New session" says to pick a computer first natively, 417 px against 364 px; no decision records why, and it may be drift to fix).

## 3. Docs
NATIVE.md "Keyboard focus" (the contract, the budget and the follow-ups; the "Tab does not move" line is gone), crates/perch-native/AGENTS.md (keys rule), TESTING.md (the new tests and the `tabOrder` capture), MOD-SDK.md (what a screen gets), ROADMAP.md ("built, waiting for the owner's check" and the follow-ups, VoiceOver first), DECISIONS.md (the Keyboard page line).

## Checks
- Parity from clean artifacts: web 516 states and native captures; keyboard 54 of 54 compared pass, 0 not compared; visual 464 of 516 pass, 52 failing accepted, 0 not accepted. compare.test.mjs 24 pass (see the follow-up).
- Runtime tests 193 pass; `build.mjs --check` current; `cargo fmt --check` clean; `npm run build` and `npm test` (1722) pass; clippy exit 0 with 27 warnings, none in the files touched.
- keymap lib tests 27 pass; keyboard_nav_window, mods_responsive, mods_chrome_screens_window ok.
- Release: screen_engine_measure tab press median 8.5 ms, worst 13.9 ms; Settings > Keyboard (180 presses) median 12.5 ms, worst 15.1 ms; git_many_files_window ok with the target missed as in section 1.
- Full native suite on the last commit but one (`cargo test -p perch-native --no-fail-fast`): every target ok except `files_drawer_core`, whose scenario passes (28 rows drawn, 45 frames while shells print) and then the daemon cleanup halts with "owned runtime has a detached process group; manual review required". It failed the same way in both full runs and alone, where phase 4 saw it pass once. Nothing in this branch touches `perchd`, the daemon cleanup or that test. A first full run also failed `mods_screen_data` (the strip's review and browser tabs now reach the fixture feed); fixed in the last commit and that target passes. The last commit changes only that test and the capture's browser-tab entry; `mods_screen_data` and the gate were rerun after it.

## Acceptance of the plan, by the test that proves it
1. F6 to the sidebar, the Tab order, Return folds Bots, Space unfolds: `keyboard_nav_window` (sidebar rings), runtime `tabbing.test.mjs`, the parity gate's `tabOrder` for seven screens. Not covered by a test: the Projects and Quickchat folds from the keyboard, and the fold saved in `.sidebar.json` (a click saves it by the same handler); the owner's check below does them by hand.
2. Settings first Tab, wrap, Escape, the confirm's Cancel and the recorder: `keyboard_nav_window`. Not covered: the value a switch stores after Space (the runtime test presses it; the stored value is checked by hand).
3. One ring on the focused element, none after a click: `keyboard_nav_window` (sidebar rings) and the runtime focus-ring tests.
4. Terminal Tab as code 9, editor and browser keep Tab: `keyboard_nav_terminal_window`, `editor_typing`, `browser_tabs_window`.
5. 16 ms a press: met for the 44-session sidebar and Settings > Keyboard (`screen_engine_measure`), NOT met for the 300-file Review (`git_many_files_window`, section 1); hover still runs zero script renders (`mods_responsive`).
6. Build, tests, fmt, clippy and the gate: listed under Checks.

## The owner's check on the real app (after the lead's rebuild and relaunch)
1. With a terminal focused, press F6 until the sidebar's first control shows the accent ring (the order is drawer, status bar, sidebar; Shift-F6 goes the other way).
2. Press Tab until "Bots" has the ring, then Return. Bots folds. Press Space, and it unfolds. Do the same for Projects and Quickchat.
3. Keep pressing Tab. The focus moves on to the tab strip and the pane header. In the terminal, Tab completes in the shell again.
4. Press Cmd-, to open Settings, Tab around (it wraps), and flip a switch with Space. Escape closes Settings.
5. In Settings > Keyboard, the whole list shows at once and Tab walks each row's key button, and its clear and reset buttons where the row has a key or was changed.
6. Click a sidebar button. Typing still goes to the terminal, and no ring shows.
7. Open a browser tab on a page with links and click into the page. Tab moves between the page's links. F6 leaves the page (the next part shows its ring), and Shift-F6 comes back through the toolbar to the page, where Tab works again.
The lead records the result in docs/ROADMAP.md and the plan. Until then it reads "built, waiting for the owner's check".

## Review
Claude opus via `claude -p` (adversarial), two rounds: [1](../../reports/review-261204-tab-navigation-p5-round-1.md) REQUEST_CHANGES (1 blocker: the 15 native-only commands off the page contradict decision 4's F6 rebinding, left to the lead; 5 important, 10 minor) and [2](../../reports/review-261204-tab-navigation-p5-round-2.md) REQUEST_CHANGES (1 blocker I introduced: unescaped quotes made accepted-failures.json invalid; 2 important; 8 minor). All were fixed or declared except the open decision. A third round was started and stopped at the lead's message, so the fixes after round 2 were not reviewed (the JSON fix is checked by compare.test.mjs 23 pass and the gate exit 0; the `mods_screen_data` change by that target passing).

## Unresolved questions
- Superseded by the follow-up below: the lead settled the Keyboard page's native-only commands and the "New session" wording. The Review press is with another session.

## Follow-up (lead's message of 13:57 UTC)
- The 15 native-only commands are the Keyboard page's last group, "Only in this app" (`NATIVE_GROUP` in `keymap.rs`, built from every command not in `SETTINGS_ORDER`), so F6 stays rebindable there (decision 4) and a recorded key can no longer take a hidden command's key; `hasOverrides` is the plain "any binding saved" again. The fixture's `keyboardNativeOnly` regular expression names their stops: `compare.mjs` leaves them out of the native list, and fails if the web has one, if the native list has none, if they are not one run at the end of the native list, or if their number is not the fixture's `keyboardNativeOnlyStops` (20; `compare.test.mjs`, 24 pass). Keyboard still 54 of 54. Tests: `keymap.rs` (a row for every command; F7 recorded for the region command, F6 recorded on another command and taken off the first), `keyboard_nav_window` (the recorder reaches the row by Shift-Tab and records F7 for it, then records F6 on another row; a Tab that moves the focus after each shows the recording ended, since a plain key is refused while recording).
- Tab press on the page (261 stops): median 14.4 ms, worst 15.3 ms.
- "New session" in `actions.rs` has the web's wording; the two entries for it left `mods_screen_data`. It was one of the failed checks of Settings > Keyboard (the row title); what remains of that state's accepted failure is the 3 px x shift and the extra group, so the entry stays with its reason updated.
- Review (one round, opus): REQUEST_CHANGES with no blocker; its important and minor findings are fixed (the gate's weak check, a clippy doc-comment blank line, stale docs and comments, the F6 test), [report](../../reports/review-261204-keyboard-native-group-round-1.md). Not fixed: the Tab-press headroom (median 14.4 ms, worst 15.3 ms, 90th percentile asserted at 16 ms; edited rows add a stop each).
- Checks: fmt clean, clippy 27 warnings as before and none in touched files, gate exit 0 (keyboard 54 of 54, 464 of 516 visual), `compare.test.mjs` 24 pass, bundle check current, `keyboard_nav_window`, `mods_screen_data`, `mods_chrome_screens_window` ok. Full native suite on the last commit: every target ok except `files_drawer_core` (scenario passes, then the daemon cleanup halts on a detached process group, as before and unrelated to this branch).
