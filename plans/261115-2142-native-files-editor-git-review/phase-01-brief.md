# Brief: implement phase 1 (incremental highlighter and the host editor API)

Owner, 2026-11-15. Rules: `plans/261113-0037-native-terminal-fixes-and-mod-engine/agent-rules.md` (no AI references
or Co-Authored-By/Claude-Session trailers in commits, never push, headless and isolated, no focus stealing, clean up
your processes). Plan: `plan.md` in this folder, decisions adopted; your phase: `phase-01-editor-engine-and-api.md`;
numbers and the measuring harness: `../261113-0037-native-terminal-fixes-and-mod-engine/editor-plan/measurements.md`
and branch `nm/editor-measure` (prototype, read or cherry-pick, never merge).

## Worktree

Create and work only in `/Users/hwiii/Github/perch-wt/editor-p1`:
`git -C /Users/hwiii/Github/perch worktree add /Users/hwiii/Github/perch-wt/editor-p1 -b nm/editor-p1 feat/native-mods`.
Build with `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig`.

## Do

Implement phase 1 as its file describes, re-scouting the named files first (the branch moved since the plan). Keep
the vendored `gpui-shell/src/syntax.rs` untouched; install Perch's highlighter through `set_highlighter_factory`.
Meet the phase's acceptance numbers (typing and open time on 1,000 / 10,000 / 50,000-line files) in a release build,
measured the same way as `measurements.md`. If the plan is wrong somewhere, fix the phase file and say so in the report.

## Done means

- The phase's tests and the plan's "Validation checks"; before/after numbers appended to the phase file.
- Local conventional commits on `nm/editor-p1`, merged into `feat/native-mods` in
  `/Users/hwiii/Github/perch-wt/native-mods` (merge commit, no rebase; merge on top if it moved). Mark phase 1
  `done` in `plan.md`.
- `perch report`: what changed, the numbers, checks, anything later phases must know (API names, deviations). Then
  remove your worktree (`git worktree remove`), keep the branch, and stop.
