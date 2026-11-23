# Native window tests fail at teardown: "owned runtime has a detached process group"

Own worktree/branch nm/teardown from main. Read AGENTS.md ("Unknown runtime state is not exit"), crates/perch-native/AGENTS.md,
docs/TESTING.md, crates/perchd (runtime ownership, cleanup), never touch the installed app or its daemon, never push.
Symptom: `cargo test -p perch-native --test workspace_shared_tabs` (and perch_links_window) run all assertions, then exit 1:
`cleanup failed: ["cleanup", "--yes"]: perch: agent-…: perchd: owned runtime has a detached process group; manual review
required; cleanup halted, history retained`. It passed on main at 8fb382cf (~19:20 on 2026-11-18) and fails on main now
(f238f98f), every run. A sub-session may also have deleted part of another test's scratch dir under the temp folder by a
glob, so first rule out leftover processes/dirs from earlier runs (ps for perchd/perch-core started from cargo test scratch
dirs; kill only test-owned ones).
Then bisect 8fb382cf..main with that test (git bisect run). Prove whether it is a product regression (a change that now
leaves an agent's process group detached, e.g. the Quickchat home change starting shells at ~, provider-title reading, or
the tab-rename focus change) or the test's own cleanup expectation. Fix at the root (never weaken the perchd safety rule:
a detached group must still halt destructive cleanup in real use), keep a focused regression test.
Checks: the failing window tests, cargo test -p perchd, cargo test -p perch-core. Commit messages carry no Co-Authored-By or
Claude-Session lines. Report via perch report: first bad commit, cause (file:line), fix, checks, Status.
