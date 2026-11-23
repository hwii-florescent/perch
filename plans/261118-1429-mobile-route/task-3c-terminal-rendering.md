# Native terminal rendering: cell backgrounds misaligned with text

Base: branch `feat/native-perch-app`, own worktree/branch `nm/term-render`. Read `AGENTS.md`, `crates/perch-native/AGENTS.md`,
`docs/NATIVE.md`, `docs/TESTING.md` and `/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md`
(isolation, never steal focus, no paid agent turns except claude-haiku-4-5, commit verified slices, never push).

Evidence: screenshot `assets/terminal-render-bug.png` in this folder (owner's installed perch.app, native GPUI terminal, a Claude Code
diff with per-line green/red backgrounds). What is wrong:
- Each text row's background band does not line up with its glyphs: the coloured band starts around mid-row and a dark band shows
  between rows, so backgrounds look shifted vertically by about half a cell, or painted with a different row height than the text.
- The green band stops at a fixed column (about 40% of the width) on some bands and runs full width on others, so background
  runs are cut short or merged wrongly across cells/columns.
- The line-number gutter block (dark) is offset the same way.

Code: `crates/perch-native/src/terminal/view.rs` (paint, ~2600-2950: background runs, `background_color`, line height),
`layout.rs`, `sprites.rs`, `vt.rs`. The web xterm terminal is the reference for correct output.
Prove the cause first (row height vs glyph line height, y origin, run merge/width, scale factor), then fix it at the shared
painting function. Leave a focused regression test (unit test on the background-run/geometry computation, and/or a window test
in `crates/perch-native/tests/` that writes SGR background text, e.g. `printf '\e[42m%-30s\e[0m\n'` rows, and checks each run's
rect matches the glyph row and the full column span). Also check full-width erase-with-background (`\e[42m\e[K`) and wide/powerline glyphs.
Checks: `cargo test -p perch-native`, `cargo fmt --check`, clippy no new warnings. Report with `perch report`: cause (file:line),
commits, commands and results, Status line.
