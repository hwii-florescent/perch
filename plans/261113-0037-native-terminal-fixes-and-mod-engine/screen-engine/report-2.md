# Screen engine, second pass: retained subtrees and a faster cascade

Merged into `feat/native-mods` as `39d9460d` (branch `nm/screen-engine-2`). The full `cargo test -p perch-native`
suite passed and the parity gate passed (346 of 374 states, 28 failing accepted, 0 failing not accepted), both on
the merged tree with web references regenerated in the worktree's own checkout. The worktree is removed and its
target cleaned.

## Numbers (release, 44 sessions; the machine was at load 10-35, so expect ±15%)

| Measure | Before | After | Target |
| --- | --- | --- | --- |
| First draw | 577 ms | 440-520 ms | under 150 ms (missed) |
| Update (median) | 48 ms | 35-40 ms | under 8 ms (missed, see below) |
| ... notice frame + catch-up | 14.6 + 33.2 ms | 16 + 20 ms | |
| ... toGpui per update | ~22 ms | ~5 ms | |
| Refresh frame | 6.9 ms | 7.4 ms | under 16 ms (met) |
| RSS with the sidebar | 113 MB | 107-109 MB | not above 115 MB (met) |
| RSS with settings too | 172 MB | 160-164 MB | |
| Sidebar mount: describe | 228 ms | ~165 ms | |
| Files tree, first draw (1000 / 5000 files) | 203-277 / 233-256 ms | 127-134 / 159-172 ms | |
| Files wheel step, mean (1000 / 5000) | 22-23 / 31-34 ms | 15-19 / 23-26 ms | 16 ms (missed for 5000) |
| Files wheel step, median | 5-8 ms | 5-7 ms | |

The update number includes two full GPUI frames (about 7 ms each) before the script runs at all, so 8 ms is not
reachable in this measure; the script's own work per update is now about 20 ms (React plus describe), and toGpui
about 5 ms. The budget test's ceilings are lowered from 1300 to 900 ms (first draw) and from 110 to 80 ms (update).

## What changed

- Shell (`vendor/gpui-kit/crates/shell`, listed in THIRD_PARTY_NOTICES): `reuse(id, generation)` copies a subtree of
  the view's live description into the one being built, its handlers registered again.
- Runtime (`mods-runtime/react`): `toGpui` keeps unchanged subtrees (keyed by node, the snapped values and the
  inherited context); the column, row, line-break and hover-group passes remember their results; the cascade drops
  rules whose subject cannot match an element's tag and classes, remembers rule results per element across its
  interaction variants, and works out engine styles once per computed style (sibling rows share them); screens
  share one parsed style sheet.
- Fixes found on the way: the rule cache is keyed by tag and class list, not id (a 5000-row tree with unique ids
  missed it on every row and never drew); `screen.js` records what a frame was built from only after its build
  finished (a first build cut by the time budget left the screen on `unchanged()` for good: "rows never drawn",
  "unchanged() before its first description").
- Tests: retained subtrees draw what a fresh build draws, and are rebuilt when their surroundings change (both
  fail if the reuse key is broken); the rule cache keeps one entry for rows that differ only by id.

## Not done

- CSS cascade and describe in Rust: not started. Cutting the JS cascade took sidebar describe from 228 to 165 ms;
  a Rust cascade is the next step for cold first draw (still about 3x the 150 ms target).
- Files wheel chunk steps (16 ms per step): medians are under budget; the mean is held up by the steps that add a
  chunk (worst 120-190 ms). New rows still describe and build from scratch.
- One compiled module per screen shared across its views (at most +15 MB per extra view): not started. An earlier
  bytecode cache per module across screens gave no time and cost +24 MB, so it was reverted; one instance serving
  several views is the likelier route.

## Concerns

- Under heavy machine load (load 20-35), several debug window tests fail now and then on a different check each
  time (`mods_responsive`, `mods_chrome_screens_window`, `files_timing`, `editor_engine`, `mods_sidebar`). They use
  a fixed number of frames against wall-clock script budgets (50 ms render, 500 ms event and task). Each passed
  when rerun, and the old runtime failed the same way in interleaved runs; `files_timing` once failed on this
  branch only, under load, after the fixes above.
