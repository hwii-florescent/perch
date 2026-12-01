# Phase 3: Hook guards and docs

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (round 1, REQUEST_CHANGES, fixed) and Claude code-review at high effort (rounds 2 and 3; round 3 REQUEST_CHANGES, fixed in 09bea4c2 and read by the lead), 2026-12-01. Merged in 5a359db5.

Perch already lets the repository's and the person's own Claude and Codex hooks run beside its own. Pin that with a
test, then write down what Perch has against Orca.

## Files to touch

- `crates/perch-core/src/instructions.rs` tests (or `agent_runtime.rs`, where a session's argv is assembled): a test
  `launch_keeps_user_and_repo_hooks` that builds each provider's session launch through `launch_args` and the
  launch seams in `agent_runtime.rs` and `shell_integration.rs`, and asserts that Claude's never contains `--bare`
  or `--setting-sources`, that Pi's and OMP's never contain `--no-extensions` or `--no-skills`, and that Perch
  itself never sets `CODEX_HOME` for Codex. Only what Perch adds is checked: a person's own flags (the shell shims
  pass `--no-extensions` through, `shell_integration.rs`) and a person's provider environment rule that sets
  `CODEX_HOME` (`provider_environment.rs`) are theirs. The cheap-model reporter (`reporter.rs`) and the plan-usage
  probes (`usage/mod.rs`) turn these off on purpose and are excluded.
- `docs/ORCA-PARITY.md`: rows for skills, orchestration, agent hooks and worktree setup, linking
  [comparison.md](comparison.md)'s verdicts.
- `docs/ARCHITECTURE.md`: the Run section gains the setup command (who confirms it, the one-shot admission, local
  only).
- `docs/ROADMAP.md`: the setup command as landed; "Not the goal" unchanged.
- `docs/DECISIONS.md`: one entry, written only after the owner answers questions 1, 2, 5 and 6.

## Steps

1. Write the guard test first; it should pass on today's code.
2. Optional live probe, isolated per [TESTING](../../docs/TESTING.md), Claude on `claude-haiku-4-5` only: a fixture
   repository whose `.claude/settings.json` has a `SessionStart` hook that touches a file; launch Claude through
   Perch and check both that file and Perch's own `SessionStart` event file appear. It needs no prompt, so no turn.
3. Update the docs after phases 1 and 2 land.

## Validation

- `cargo test -p perch-core launch_keeps_user_and_repo_hooks`.
- Every link added to the docs resolves, and each claim names its source file.

## Risks

- Claude's merging of `--settings` hooks with project and user hooks is Claude's behaviour and may change between
  versions; the guard test covers only Perch's side, so the live probe is the check for Claude's.
