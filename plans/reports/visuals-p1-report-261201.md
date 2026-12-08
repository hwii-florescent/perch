# visuals-p1 report (phase 1: perch-ui blocks drawn natively)

visuals-p1 is done: perch-ui blocks (callout, stats, table, steps, bars) are drawn natively in the GPUI chat by the web's own PerchUi, with no protocol change and no web view. Everything is committed on phase-visuals-phase-1-perch-ui-drawn-natively, which has main (3fbd2338) merged in. Nothing is pushed and the app was not reinstalled.

What was built. The new uiSegments function (mods-runtime/react/markdown.mjs) cuts a message where the web lifts its perch-ui blocks; while a message streams, only a closed fence is lifted. The native Markdown (sdk.mjs) draws each block with PerchUi between Markdown engine slots, and carries the message's link definitions into each slot. The shared PerchUi (UiBlocksView.tsx) now uses flex rows, which both clients can draw. A message's blocks share one budget of 400 elements on both clients: a block draws its first items with a line saying how many it leaves out (rows, columns past 20, tiles, steps, bars), a block that does not fit is left out with a line, and at most 20 fences become blocks. Tests and docs: a perch-ui parity state and names, a chat_window case, a measure step for the largest blocks, the "Inline visuals" row in NATIVE-UI-PARITY.md (Orca c65c4996 HTML visuals, the selection note, two small timing and indentation differences from the web), and TESTING.md.

Commits: f796ad11 feat, b602cab5 docs, d1ab489b test, 8f9e26b6 merge main, 719a6471 test, 51b19d23 fix, 6fb8458c fix, 97bf01a6 fix, 7c156aaf docs(plans).

The chat_press regression was proven to be pre-existing rather than caused by this change. Main's bundle with one CSS rule added that matches nothing also failed chat_press. The real cause is the existing wheel_bursts paging renders, which take 38 to 55 ms (up to 156 ms when the load average was about 19). Under load they cross the 50 ms budget, and because wheel_bursts never checked the screen error, the cut showed up later in chat_press. Over comparable runs the script totals of both bundles were the same. Two changes to the test followed: wheel_bursts now asserts the screen error itself, and my measurement runs last in a chat tab of its own (s5), so it cannot affect the measurements before it.

Checks, all on the final merged tree:
- The uiSegments tests pass (10 of 10).
- The runtime suite: 139 of 141 pass. The 2 failures are sidebar tests (add-project-button and organize-button not found) in code this branch does not touch.
- build.mjs --check: the bundle is current.
- npm test: 1605 pass and 4 fail, all in chromeViews.test.tsx, which this branch does not touch. UiBlocksView.test.tsx passes.
- cargo test -p perch-native --test chat_window: every case passes, including perch-ui blocks and main's visuals case.
- cargo test -p perch-native --lib: 363 pass.
- PERCH_MEASURE=chat on the release build: passes. The largest blocks render in at most 33 ms (a table of 200 rows of 20 columns; 200 tiles, steps and bars), and a line streamed after either takes about 14 ms.
- The native parity gate exits 0: chat/perch-ui passes in both themes, and only the already-accepted text-rounding failures remain.
- cargo fmt --check is clean. cargo clippy --workspace --all-targets warns only in files this branch does not touch.

Review: pi failed every time with "Codex error: The usage limit has been reached" (last at 06:50 UTC), so each round used the fallback, Claude's code-review skill at high effort on main...HEAD. Every round's verdict was REQUEST_CHANGES: round 1 found 4 important issues and 3 nits, round 2 found 2 important and 5 nits, and round 3 found 2 important and 3 nits. Every important finding was fixed and checked. Round 3's fixes were checked but not reviewed again, because 3 rounds is the limit. The reports are plans/reports/review-261130-visuals-p1-round-{1,2,3}.md, and the phase file has its Status line.

Deferred or declined:
- Natively, the first Markdown slot is recreated once when a fence closes while streaming, which could blank it for one frame. A fix needs a wrapper on every message.
- The web now wraps wide perch-ui tables instead of scrolling them sideways, as the shared flex layout does.
- The budget hides content on the web too, as the phase asks.
- An indented fence, and a block while it streams, are timed differently from the web. Both are recorded in the parity doc.

Status: DONE_WITH_CONCERNS
Summary: perch-ui blocks draw natively from the web's own component within the 50 ms budget, and parity, tests and docs are in place; three review rounds' important findings are fixed.
Concerns/Blockers: The chat measure's existing wheel_bursts paging step can still go over budget when the machine is busy (proven pre-existing; worth its own task). There are pre-existing failures in chromeViews.test.tsx (4) and in 2 sidebar runtime tests. Round 3 ended with REQUEST_CHANGES, and its fixes were not reviewed again.
