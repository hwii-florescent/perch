# Brief: plan one later phase in detail, then implement it after approval

Owner, 2026-11-15. One session per phase (2 to 7); your phase number N is in your task. Rules:
`plans/261113-0037-native-terminal-fixes-and-mod-engine/agent-rules.md` (no AI references or
Co-Authored-By/Claude-Session trailers, never push, headless and isolated, no focus stealing, clean up your processes).

Read: `plan.md` in this folder (decisions adopted, budgets, red team, validation checks), your
`phase-0N-*.md`, `phase-01-editor-engine-and-api.md` (the API you build on; it is being implemented now on
`nm/editor-p1`), the phase files yours depends on, `../261113-0037-native-terminal-fixes-and-mod-engine/editor-plan/measurements.md`,
`docs/DECISIONS.md`, `docs/ARCHITECTURE.md`, and AGENTS.md.

## Worktree

Create and work only in `/Users/hwiii/Github/perch-wt/editor-pN`:
`git -C /Users/hwiii/Github/perch worktree add /Users/hwiii/Github/perch-wt/editor-pN -b nm/editor-pN feat/native-mods`.
Build only when a spike or a measurement needs it (`ZIG=/opt/homebrew/opt/zig@0.16/bin/zig`); disk is shared by
seven worktrees.

## Step 1: plan (now)

Scout the code your phase touches (trace callers; the outline may be wrong) and rewrite only your own `phase-0N-*.md`
to phase 1's level of detail: context, requirements, exact files and functions, steps, tests (each named), acceptance
with measurable numbers where the budgets apply, risks, rollback, and what you need from earlier phases. A small spike
on `nm/editor-pN` to settle an unknown is fine (local commits). Do not edit other phase files or `plan.md`; list
cross-phase conflicts or plan errors in your report instead.

Then `perch report` with: the plan file path, the key choices, the open questions, and what must be merged before you
can start. **Then wait.** Do not implement until the lead sends you approval.

## Step 2: implement (only after the lead's approval message)

When approved and your dependencies are merged into `feat/native-mods`, merge `feat/native-mods` into
`nm/editor-pN`, implement your phase, run its tests and the plan's validation checks, commit locally, merge into
`feat/native-mods` in `/Users/hwiii/Github/perch-wt/native-mods` (merge commit, no rebase), mark the phase `done` in
`plan.md`, `perch report` (changes, numbers, checks), remove your worktree (keep the branch) and stop.
