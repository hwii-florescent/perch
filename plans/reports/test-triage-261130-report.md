Test triage of main (3bf98bc2), branch main-test-suite-triage. Nothing pushed or merged.

What each failure was, its proven cause, the fix and the check:
- chromeViews x4, sidebar mods-runtime x2, mods_chrome_screens_window, workspace_keys_window: intended change 4e3dbc66 (sidebar end slot, hover-only header buttons). Tests updated: 28aca4e4, 9a5e5f38, 326e1c23.
- VT parity fixtures: intended change 38d3c5b1 (grapheme mode in the repaint). Re-recorded: 564eb42e.
- browser_pane: intended change 980fa331 (inspection turned off on first show). Test updated: 8bf64ebe.
- phone_pairing_window: intended change 9cc4c6c5 (Devices layout). The test now wheels the card into view: 7f488f5e.
- mods_navigation_parity, mods_screen_data, mods_screen_capture: intended changes 17b5ece2, ed6137de, 474d7f28 and 99a8e575 (Bots group, worktree setup states, Navigator props). Fixtures re-recorded: 2acfc9e9, 9bea3821, a093dd14.
- perch-core worktree cancel (flake): a cancel inside git's setup left the entry locked "initializing", which remove refuses and prune skips. Fix: unlock before prune (dab02505). The folder-existed case is d6444091, with a deterministic test shown to fail without it.
- drawer_scroll_window: a regression from 76b179fd (bisected). Re-showing the rail re-measured the row heights and moved the spacers 0.5 px. Fix: ad138c20 (re-show only places the rows); the rows-changed-while-hidden case is de7eb666. Checks: drawer_scroll_window, review_placements, git_many_files_window and the review web tests (13/13) pass.
- chat_click_place: bisected to f796ad11, whose own message says the chat measurement regresses. The first streamed render took 55 ms against a 50 ms budget and was interrupted.
  - Proven cause: a QuickJS collection inside that render. Forcing a collection before each feed brought it back to 25 ms.
  - Traced: the between-frames collector (trigger 1.5x the last collection, 46.6 MB) skipped at 59.4 MB. The render then made more than 34 MB of garbage and crossed QuickJS's own 2x trigger (93 MB) mid-render.
  - It was never a perch-ui cost: removing any one of the chat's 56 named-element definitions, even an unrelated one, flipped it.
  - Fix: QuickJS's trigger goes to 3x the heap (55974802), capped at 3/4 of the 256 MB limit and never below main's 2x (c0c35e16).
  - Checks: chat_click_place passes in debug and release, and mods_js_heap passes.

Added on the lead's request (the core.bare incident):
- perch_core::source_control::git_command() drops GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE and GIT_COMMON_DIR. All Rust test helpers use it (90be4059, a1ae8b00), and so do the production git runners and GitService (866efb10).
- e2e/localAuth.ts, which every Playwright config imports, deletes the same four variables (96bbacdc).
- Check: crates/perch-core/tests/git_command_env.rs sets each variable alone. Each case was shown to fail when that variable is not dropped.
- Also from review: a create aimed at another existing checkout is now refused before the cleanup could force-remove it (29497bb5). A test was shown to fail without the fix.

Other checks:
- cargo test -p perch-core: 1327 passed, all other binaries pass.
- cargo test -p perch-native --no-fail-fast: exit 0, 81 binaries.
- cargo clippy --workspace --all-targets: no new warnings. The one in a touched file, mods_chrome_screens_window.rs:529, predates the branch.
- cargo fmt --check: clean.

Review gate: pi (openai-codex/gpt-6.2-sol), 3 rounds, all REQUEST_CHANGES. Rounds 1 and 2 were fixed except where noted. Reports: plans/reports/review-261130-test-triage-round-{1,2,3}.md.

Open findings from round 3:
1. Worktree cleanup has no ownership record. A target whose drive is unmounted (exists() false), or a checkout another git process creates mid-job, can still be force-removed by discard_create. An empty folder that existed before can be deleted by remove --force --force once git has written .git. This predates the branch and needs an ownership design, so it is not in triage scope.
2. scripts/measure-native-memory.sh, measure-perf.mjs and perf-audit/audit.sh run scratch git without dropping GIT_*. They are not part of the test suite.
3. chat_click_place's streaming case checks the final state, not that the first update painted. I measured it directly instead: 2 renders, 25 ms, no interruption.

Concerns:
- editor_engine "typing waited for the parse: 1.15 s" (limit 500 ms) failed once in a full run under load. It then passed twice alone and in the next full run.
- drawer_scroll_window failed 3 times at load average 9 to 12 from other sessions' builds, with my changes reverted too. It passed once load dropped. Both look like timing under machine load; the race is not proven.
- f796ad11 added only a little heap use, but one chat render makes over 30 MB of garbage. The fix gives the collector room; it does not shrink the garbage.
- target/ was cleaned for perch-core and perch-native (now 10 G). No processes left; the bisect worktree was removed earlier.

Status: DONE_WITH_CONCERNS
Summary: main's suite is green. Each failure was traced to an intended change (tests updated, commit named) or a proven regression fixed in code (worktree lock, review rail re-show, QuickJS GC landing mid-render); GIT_* isolation now covers Rust and e2e.
Concerns/Blockers: the round-3 review's worktree-ownership findings (pre-existing), the perf scripts' GIT_*, and two load-sensitive native timing tests (editor_engine, drawer_scroll_window).