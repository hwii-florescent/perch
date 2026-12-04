# Phase 4 report: parity, window and budget tests

Date: 2026-12-04. Branch build-keyboard-navigation-for-native-screens, main merged (fast-forward to 87567026 at the start).

## Outcome
The feature is proved where it runs. The parity gate compares the native Tab order with the web's WebKit Option-Tab order for the seven stock screens. A headless window test tabs through the sidebar, Settings, the shortcut recorder and the close guard. A terminal, the editor and a browser page keep Tab. A Tab press in the 44-session sidebar stays within the 16 ms budget. A Tab press in a 300-file Review does not (see below).

## Commits (since 87567026)
a33255ec parity gate for the Tab order, fa60fcdb window test, 54521a18 terminal, editor and browser keep Tab, d0ea8aa6 Tab press budget, then review fixes (check that a press moves the focus in the review, walk each screen to its own end, report unchecked keyboard states apart, remove scaffold, mark a modal walk that leaves its screen).
Also in this phase: dom.mjs focus() on a disabled control does nothing, as in a browser (a real bug the gate found in confirm/run-busy; test in tabbing.test.mjs).

## Checks (final commit)
- Parity run from a clean artifact directory: PASS, 462 of 516 states, 54 failing accepted (visual), 0 not accepted. Keyboard: 52 of 52 compared pass, 2 not compared. Visual and keyboard results are reported separately. (A first web run had 6 dark states time out on a stalled dev server; they were rerun alone and passed.)
- node --test compare.test.mjs: 23 pass. Runtime tests: 194 pass. build.mjs --check: current. cargo fmt --check: clean.
- keyboard_nav_window, keyboard_nav_terminal_window, editor_typing, browser_tabs_window, mods_responsive (zero script renders on hover): ok.
- screen_engine_measure (release): tab_press over 60 presses at 140 stops, median 8.8 to 9.6 ms, worst 14.6 to 15.6 ms; every press moves the focus and runs exactly one describe.
- git_many_files_window (release): ok, with the Review numbers below.
- Full native suite (cargo test -p perch-native --no-fail-fast, final commit): every target ok except two timing-sensitive ones that failed once under load and passed when rerun alone: editor_engine (typing during a slow parse took 1.36 s against a 500 ms debug ceiling) and files_drawer_core (the scenario passed, then the daemon cleanup reported a detached process group). Neither file nor anything they use was touched by this phase; the kept scratch directory had no processes and was removed.
- Clippy (cargo clippy -p perch-native --all-targets): no warnings in the files this phase touched; the existing warnings elsewhere are unchanged.

## What the tests cover
- Gate: web walkTabOrder (WALK_CAP 600) against native tab_order (real Tab presses until the first stop returns or the keyboard leaves the screen; a walk that never ends fails). A keyboard result is never waived. Accepted difference recorded: Tab inside a confirmation (native keeps it inside, as every modal wraps; the web's aria-modal confirm has no focus trap).
- Window: ring over exactly one element, bounds equal to the header's, theme colour (accent for section headers, overlay for the project toggle), Enter and Space fold and unfold, a press removes the ring; Settings first Tab, switch pressed with Space, Shift-Tab wraps to the last stop, Escape closes and the terminal gets the keyboard back; recorder refuses Tab and takes cmd-shift-y; close guard: Tab and Shift-Tab stay among its stops, never reach the sidebar, strip or terminal, the "Don't ask again" box shows its ring, Cancel then Enter closes nothing.
- Terminal: a shell reads one key and prints code:9; no screen holds the keyboard and no ring is drawn. Editor: still focused after Tab, no ring. Browser page: keeps first responder, no screen holds the keyboard.

## Deviations and findings
- Two states are marked keyboardUnchecked in their fixtures, so the plan's "never waived" is not met for them: tabs/files-and-pages (the native strip is not fed the review and browser tabs: four fewer stops) and settings/keyboard (one group at a time with a disclosure per group, native-only commands). They still need both lists, fail when the lists start to match, and are listed apart in the report. They mirror the visual states' accepted failures.
- Review budget: a Tab press in a 300-file Review costs a median of 37 ms of script (worst 43 to 47 ms), over the 16 ms target, with parity names off, so it is not test overhead. Each press does move the focus and runs one describe. The test prints the miss and asserts a 100 ms ceiling. A debug build measured about 12 ms for the same presses, so part of the cost may be the release engine itself; I did not find the cause.
- The sidebar assertion is the 90th percentile under 16 ms and the worst under 32 ms (the reviewer pointed out that the worst of 60 sits within 10% of 16 ms on an idle machine).
- Not covered in the window test (declared in its header): bots and Quickchat headers, the persisted fold, the recorder's refusal message, the value a Settings switch stores.
- WALK_CAP raised from 200 to 600 because Settings > Keyboard has about 240 stops.

## Review (claude opus via claude -p)
- Round 1: FAIL, 14 findings (2 major: the Review test could pass with a Tab that did nothing, and its timing included parity naming). Fixed or declared.
- Round 2: PASS, 5 minor findings; four fixed, the confirm holder assertion declined (a modal's keyboard is not tracked by keyboard_holder; the guard's own focus report is asserted instead). Reports: plans/reports/review-261130-tab-navigation-p4-round-{1,2}.md.

## Unresolved questions
- Should the two keyboardUnchecked states stay unchecked until their visual accepted failures are fixed, or does the lead want the native Keyboard page and strip changed now?
- Is a Review Tab press of about 37 ms acceptable for the alpha, or should phase 5 (or a follow-up) make a focus move cheaper for big screens?