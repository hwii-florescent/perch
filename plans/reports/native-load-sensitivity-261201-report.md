Lead: the three native tests are load-sensitive, not regressions. Branch native-load-sensitivity, on c518dbde, not pushed. Commits: a261c52c, d4caba11, 434b1659, 055bd9c9. Parent worktree removed.

Load or regression:
- First round: merged main and its first parent (109d1164) alternated, 3 runs of each test each, same load (load average 5 to 27). The parent failed 6 of 9 runs, merged main 2 of 9.
- Second round: merged main and my triage branch's tip (05460e10, before browser phase 4, the visuals phase 1 fixes and the draft fix) alternated the same way. Both failed drawer_scroll_window 3 of 3; files_markdown_window and mods_floating_gate passed 3 of 3 on both.
- So main's post-fork merges added no failure, and the triage merge made things better, not worse.

Causes, proven by instrumenting the runs:
- mods_floating_gate and files_markdown_window: a render ran past the 50 ms deadline in a debug build on a loaded machine. The screen was cut ("interrupted") and started afresh.
- drawer_scroll_window had three failure points:
  - a render cut during a press, after which the drawer restarted unscrolled and the release landed on another row;
  - the Git list not yet drawn when the harness acted 400 ms after a step;
  - a press and release on the right row that still produced no click. That happened while the press drew 6 to 20 renders instead of the usual 4.
- Renders after a press normally cost 0.1 to 6 ms, so cost is not the problem.

Fixes, following TESTING.md's noisy-machine rule:
- Debug test builds give script calls twice the app's deadlines (render, event and module load). Release builds and PERCH_BUDGET_STRICT=1 keep the app's.
- A test can hold the app's deadlines with probe::set_budget_scale(Some(1)). files_drawer now does, because its cuts depend on the real 50 ms.
- A cut message names its test budget.
- The windowed harness's settle() waits until 100 ms bring nothing from the core and no script render: at least 400 ms, at most 3.4 s. The test clock still moves only 400 ms.
- TESTING.md and crates/perch-native/AGENTS.md describe all of this. TESTING.md names drawer_scroll_window's lost click as load-sensitive, with the evidence.

Checks:
- With the earlier settle (one quiet tick), drawer_scroll_window passed 9 of 10 at load average 5 to 20; files_markdown_window passed 3 of 3 and mods_floating_gate 2 of 2. Each test passed again after the 100 ms quiet window.
- Full cargo test -p perch-native --no-fail-fast on the final commit: exit 0, 82 binaries.
- clippy -p perch-native --all-targets: no warnings in changed files. cargo fmt --check is clean.

Review: pi failed twice with "Codex error: The usage limit has been reached", so I used the code-review fallback at high effort.
- Round 1: 3 important and 5 minor findings, all fixed.
- Round 2: no blocking findings, 6 minor. Three are fixed. Three are left with reasons:
  - The gpui-shell unit-test case appears only when gpui-shell's own tests are built with the test feature, which is not how they run.
  - Debug guard tests now prove 100 ms rather than 50 ms. That is the documented trade-off; release and strict runs hold 50 ms.
  - settle() can't see requests still outstanding; a ponytail note names that limit.
- Reports: plans/reports/review-261201-native-load-round-{1,2}.md.

Status: DONE_WITH_CONCERNS
Summary: All three are load failures present before main's merges. Debug script deadlines now follow a noisy machine, settle() waits for quiet, and the full native suite passes.
Concerns:
1. drawer_scroll_window can still lose its first file click under load (once in 10 runs). The press and release land on the row, but no click reaches the explorer. It may be a real UI race, a click lost while the tree redraws between press and release; I haven't proven that.
2. Debug runs no longer catch renders between 50 and 100 ms; run PERCH_BUDGET_STRICT=1 or a release build for that.
