# A tab may be drawn under the sidebar when the strip overflows

Own worktree/branch nm/strip-overflow from main. Read AGENTS.md, crates/perch-native/AGENTS.md, docs/DECISIONS.md (tab
strip, stacks), task-11-report.md in this folder (where it was noticed: with about 12 tabs overflowing, a strip tab may be
drawn under the sidebar). Never take focus, never touch the installed app, never push.
1. Reproduce in a native window test: a workspace with the sidebar open and 12-20 tabs (sessions, a stack, files,
   terminals), window widths that overflow the strip, scrolled to the start and the end, after adding a tab and after a
   drag. Assert every drawn tab lies inside the strip's own bounds (none left of the strip's start, none under the sidebar).
   Compare with the web strip at the same size if useful.
2. Prove the cause (strip clip/overflow, scroll offset, stack bracket, layout of the stock tabs screen, or GPUI clipping)
   and fix it at the root. Keep the active tab revealed when it changes.
3. Checks: the new test, tab_order_window, workspace_tabs_window, tab_strip_overlap_window, perch-native lib, npm test,
   test:mods-runtime, fmt, clippy (no new warnings). Commit without Co-Authored-By or Claude-Session lines.
perch report: cause (file:line), fix, checks, Status. If it does not reproduce, say so with what was tried.
