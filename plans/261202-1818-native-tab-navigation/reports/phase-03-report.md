# Phase 3 report: the keyboard reaches and leaves each screen

Date: 2026-12-03. Branch build-keyboard-navigation-for-native-screens, main merged (settings/general fixture fix included).

## Outcome
F6 and Shift-F6 move the keyboard between the parts of the window in the web's order (sidebar, strip, pane header, content, drawer, status bar). Tab past a screen's last control and Shift-Tab before its first carry on into the next or previous part. Escape with nothing to cancel gives the keyboard to the active tab's terminal, page, chat, files or review screen. A modal that is dismissed, or a confirm that is cancelled, gives the keyboard back to the screen that held it. The F6 binding is in the keymap and can be rebound. review/empty is off the accepted parity failures.

## Commits
0bed41b9 (feature), ac967b9d, then two fix commits after reviews 2 and 3, and the merge of main.

## Checks (final commit)
- Full native suite (cargo test -p perch-native --no-fail-fast): exit 0; lib 432 pass; every window and screen test target ok.
- Runtime tests 193 pass; web 1722 pass (before the last fixes, which touch only Rust and the Escape check); bundle check current.
- Clippy: no warnings in the files this phase touched.
- Parity gate (run before the review fixes, which change no pixels): 406 pass; the lead has fixed settings/general on main.

## Review (claude opus via claude -p, pi out of usage)
- Round 1: FAIL, 10 findings, all fixed or recorded.
- Round 2: FAIL, 8 findings, all fixed.
- Round 3 (last allowed): FAIL, 5 findings. Fixed: Cancel in a confirm now restores the keyboard (the regression), an empty browser page is no part of the walk, F6 from a page in a non-active split pane continues from the active content, the module header's list of ways a request ends. Not fixed: the 5 s clock deadline has no test, because the request's start time is a real clock that the test clock cannot move. The fixes after round 3 were not reviewed again; the round limit was reached. Reports: plans/reports/review-261130-tab-navigation-p3-round-{1,2,3}.md.

## Deviations from the plan
- No FOCUS part in the screen description: the target screen is refreshed directly and answers through the host functions focusRequest, focusDone and leaveKeyboard.
- A request also ends after 5 seconds by the clock, with a timer, for a window that stops drawing.
- Escape counts as taken when the key changed what the screen shows (a closing menu), otherwise it leaves.
- The agent controls come before the terminal in the F6 walk.

## Known limits
- The status bar's usage popover takes the keyboard on a click; the web does the same.
- No headless test for the drawer's browser page (the Workspace rigs have no fake drawer page) or for real WKWebView page focus; both are for the owner check.
- The "no key reaches the PTY while a request waits" check is approximated by single-frame focus checks.
- A result that starts a session later never gets the keyboard back to the sidebar; this is tested through a result that shows another tab.

## Unresolved questions
- Should the round-3 fixes get a fourth review, or is the lead's own review enough?
