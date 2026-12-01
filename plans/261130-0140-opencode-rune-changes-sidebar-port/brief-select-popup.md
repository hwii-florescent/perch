# Brief: native Select popup bugs

Work context: /Users/hwiii/Github/perch, timezone America/New_York, en_US. Work in your own worktree (`--worktree`). Commit there and do not merge. Read AGENTS.md and crates/perch-native/AGENTS.md first.

## Symptoms (owner, installed native app, review drawer)
1. The review toolbar's "All files · 88" dropdown (`git-diff-file-select`, a `Select` from `@perch/sdk`) does not appear at its final size straight away. It visibly grows over a few frames ("expanding weirdly"). Its left edge also lands in different places from one open to the next.
2. The same list has too much room on its right: the check mark sits far from the text.
3. Opening the "Working tree" compare picker or the "To" session picker flashes a box about a quarter of the app's height at the top of the window for a moment.

## Where to look
- The Select element in `crates/perch-native/mods-runtime/react/sdk.mjs` and `gpui.mjs`.
- The shell's popup placement: `vendor/gpui-kit/crates/shell/src/materialize.rs` around `gpui::anchored()` (line ~976).
- The `Select` uses in `packages/web/src/stock-ui/review/review.tsx` (the stock screens use the same Select).

## Do
- Prove each cause before changing anything: a headless or offscreen frame-by-frame probe, or a test that records the popup's bounds on each frame.
- Fix it at the shared component or the shell, not per screen.
- The popup must appear at its measured size and place on its first drawn frame, with nothing drawn at the window's top. Use the same right padding as the menu tokens elsewhere.
- Leave one focused regression test.

## Constraints
- Do not edit review.tsx, crates/perch-native/src/diff/*, or the review's mods: the lead is changing them on main.
- If you change mods-runtime sources, run `npm run build:mods-runtime` in your worktree.
- Stay inside the 50 ms render budget, with zero script renders per pointer move.
- Isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR, PERCH_SETTINGS and HOME for any live probe, and never use the installed app's daemon.
- Never take focus: no window activation, no posted keys.
- Use release builds (`ZIG=/opt/homebrew/opt/zig@0.16/bin/zig`). Clean up the processes you start. Never push.
- Use conventional commits with no AI references.

## Report
Write the report to /Users/hwiii/Github/perch/plans/reports/ (`debug-261130-1352-select-popup.md`): the causes with evidence, the fix, the test and the branch name. End with Status / Summary / Concerns.
