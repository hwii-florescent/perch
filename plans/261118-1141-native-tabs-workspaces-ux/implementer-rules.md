# Rules for implementer sub-sessions

- Read, in order: this file, `plan.md` (this folder), your scout report under `scout/`, the worktree's `AGENTS.md`
  and `crates/perch-native/AGENTS.md`. Then the `//!` header of every module you change, and its callers.
- Work ONLY in your worktree and branch (named in your task). Commit verified slices there with conventional commits
  (`fix(native): ...`, `feat(review): ...`). No AI references, no plan/phase/finding labels in code, tests or commits.
  Never push, merge, rebase, stash or reset. Keep to the files your phase owns in `plan.md`; if you must touch another
  file, keep it minimal and name it in your report.
- Build env: `export ZIG=/opt/homebrew/opt/zig@0.16/bin/zig CARGO_BUILD_JOBS=4`. If `third_party/ghostty` is empty, run
  `git submodule update --init third_party/ghostty`. For JS: `npm ci` once, `npm run build` after stock-ui changes
  (it re-exports native mods), `npm test -w @perch/web` for web units.
- Tests: `cargo test -p perch-native --lib`, then the relevant `--test <harness>`; never with `-p perch-core` in the
  same command. Every nontrivial fix gets ONE focused regression test that fails without the fix. Never weaken or
  delete a failing test.
- Hard limits (crates/perch-native/AGENTS.md): script render 50 ms / event 500 ms; no per-pointer-move script work;
  core owns facts; per-viewer layout stays local.
- Headless only. No app, core or daemon from the owner's install; isolate `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
  `PERCH_SETTINGS`, `HOME` for any probe. No focus stealing, no posted input, no paid agent turns. Stop what you start.
- Before reporting: `cargo fmt -p perch-native`, `cargo clippy -p perch-native --all-targets` (no new warnings),
  the tests you touched, and for stock-ui changes `npm run build && npm test -w @perch/web`.
- Finish with `perch report` holding: commits (hash + subject), commands run with real results, what is not done and
  why, then `Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`, Summary, Concerns. Then stop and wait.
