# Review fixes on nm/tabs-model

Worktree: `/Users/hwiii/Github/perch-wt/nm-tabs-model`. Fixed: Important 1, 3, 4 and Minor 5, 7, 9. Skipped: Minor 8.

## Commits

- 37afba4b test(native): bound a tab drag's per-move script cost with a 20-tab strip
- 558402b4 fix(native): a file opened from an ended terminal's folder stays in its workspace's strip
- 82936b41 test(native): an older window state's files and last tabs move into strips once
- 6dfc67e2 fix(native): the tab shown when the core moves the active session elsewhere attaches its terminal
- 522c838b fix(native): a tab dropped beside a neighbour that has gone stays where it was
- 8238d231 fix(native): putting a peek away keeps a terminal that was warm before it

## Important 1: measured, and the re-render is kept

- The test drags a tab across a 20-tab strip in a release build, with 40 pointer moves
  (`tests/tab_order_window.rs`, `drag_cost_with_twenty_tabs`).
- Script render time per move, counting the strip and the ghost together: **1.65 ms** on the final run and
  1.76 ms on the first.
- That drag caused 33 strip renders, and the slowest single render took 6.3 ms.
- The cost is under 4 ms, so the strip keeps re-rendering on each move.
- A release build asserts each move costs under 4 ms. A debug build only prints the number.
- I updated the test comment, `crates/perch-native/AGENTS.md` and `docs/NATIVE.md`. They now say that no screen
  other than the strip and its ghost re-renders during a drag.

## Important 3: a file from an ended terminal's folder

- The native client keeps no record of which workspace a `term:` folder belongs to.
- `tab_workspace` now tries these in order:
  1. The strip that holds that exact tab.
  2. A strip that holds any tab from the same folder.
  3. The workspace of the folder's terminal, as the core lists it.
  4. The strip on screen.
- A `term:` folder is never used as a strip key.
- A new window test in `workspace_tabs_window` checks this:
  1. After a `cd`, the drawer's Files follow the folder.
  2. A file opened there joins w1's strip, and stays there after the core deletes the terminal.
  3. A second file opened from that folder joins w1's strip too.
- Without the fix, the test fails with the reported bug: the strip becomes `["term:alpha:…\nb.rs"]`.

## Important 4: migration of the old window state

A new test in `workspace_tabs_window` starts from an old `.window.json` (with a `files` key) and an old
`native-last-tabs.json`.

- **First launch:**
  - The old file and the old last tab both land in w1's strip.
  - The last tab is shown.
  - The `files` key is dropped, and the other keys stay.
- **Second launch:**
  - The strip comes back from `strips` only.
  - A changed `native-last-tabs.json` is ignored.

## Minor fixes

- **Minor 5:**
  - When the sidebar observer's `sync_strips` changes the active tab, it now runs `after_change`, so the tab
    shown next attaches its terminal.
  - A window test covers it and fails without the fix.
- **Minor 7:**
  - When `landing` returns `None` (the neighbour the tab was dropped beside is gone), the drop now moves nothing.
  - This is a one-line change, and `landing` already has unit tests for the `None` case.
- **Minor 9:**
  - A peek now records whether the tab's terminal was attached before it, and putting the peek away keeps it
    attached in that case.
  - I added an assert to `workspace_render`'s peek test; it fails without the fix.
- **Minor 8 (skipped):**
  - Pruning strips the core no longer lists would delete a person's file, review and browser tabs whenever a
    workspace is briefly missing from the list: hidden or archived workspaces, `dir:` folders, or a remote host
    that is not connected.
  - Skipping the sync while the store revision is unchanged needs care too, because `sync_strips` also runs
    from other paths.
  - Neither is a small, safe change.

## Commands and results

- `cargo fmt -p perch-native --check`: clean.
- `cargo clippy -p perch-native --all-targets`: no new warnings. The 3 it reports are in test files I did not
  touch: `mods_chrome_screens_window`, `mods_window_commands` and `workspace_window_size`.
- `cargo test -p perch-native --lib`: 321 passed, 1 ignored.
- `--test tab_order_window`: ok in debug and in release.
- `--test workspace_tabs_window`: ok.
- `--test workspace_render`: ok.

Files touched:

- `crates/perch-native/src/workspace.rs`
- `crates/perch-native/tests/tab_order_window.rs`
- `crates/perch-native/tests/workspace_tabs_window.rs`
- `crates/perch-native/tests/workspace_render.rs`
- `crates/perch-native/AGENTS.md`
- `docs/NATIVE.md`

Nothing under `src/diff/*` or `stock-ui/review` was touched.

## Concerns

- Minor 8 is not done, for the reasons above.
- Suppose a terminal has ended and none of its folder's tabs are left. A file opened from that folder now goes to
  the strip on screen, not to the terminal's own workspace, because the native client keeps no record of that
  workspace.
