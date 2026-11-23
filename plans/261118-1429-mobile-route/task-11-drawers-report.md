# Drawer task report: clicks, the dimmed row, scroll resets

Branch `nm/responsiveness-drawers` (worktree `~/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-13`),
rebased on main `4e997fb6`. Not pushed.

- `d344e2bf` fix(native): a drawer row's first click counts and its press redraws nothing
- `e4a05e67` fix(native): the drawer keeps its scroll; a reveal shows only its row

## 1. Dimmed row, lost first click (Files)

**Cause (proven).** The Files screen is an in-flow keyboard screen. A press on a row focuses the tree, and the screen
takes the keyboard (`screen.js` `hold(true)`). Its root then switched, between the press and the release, from a plain
element to one with an id (`track_focus`). That moved every element under it to a new GPUI address. GPUI keeps the
pending press per element address, so the release found none and fired no click.

- Instrumented run: `down n450`, then `draw files mode=2 was=1`, then `up n450`, and no `click`.
- Rendering the screen without the mode switch made every click open its file.
- This matches the screenshot. The clicked row shows only its hover background, with the text still dim because the hover
  text colour is not inherited by the span. The selection stays on the previous row.
- It happens after clicking several rows because opening a file moves the keyboard to the editor, so the next row press
  takes it back.

**Fix.** An in-flow screen's root carries the same id (`screen-root`) whether it holds the keyboard or not.

**Sidebar rows:** not affected. The sidebar takes no keyboard, so it never switches mode. The 5 px slop only defers
forwarding. `sidebar_click_window` and `mods_sidebar_actions` pass.

**Drag-out of files:** there is no native drag-out from the Files drawer, in the source or in `perch-native`, so nothing to
keep.

**Regression:** `drawer_click_window` makes 14 fast alternating row clicks, then a run of 12 clicks across rows with
wobbles of 0/1/2/3 px. Each must open its file the first time.

## 2. Drawer click cost

Release, headless, real core, median of 14, pointer already over the row:

| | press | click to drawn |
| --- | --- | --- |
| strip tab | 1.5-2.0 ms | 11.9-13.7 ms |
| Files row, before | 12 ms | 36-38 ms |
| Files row, after | 3.0-4.0 ms | 24.7-27.5 ms |
| Git change row, after | 4.0-5.4 ms | 14.7-17 ms |

- **What the press paid:** the tree's `onMouseDown` calls `treeRef.focus()` on a tree that already has focus.
  `HostDocument.focus` restyled anyway, so every press described the whole tree again. Focusing the focused element now
  changes nothing, as in a browser (`dom.mjs`).
- **What else was cut:** a build that takes a `scrollIntoView` request clears it. The screen used to count that cleared
  request as a change and built the drawer once more (`screen.js` look).
- **Remaining Files gap (about 13 ms):** the Files tree renders twice per click and the strip doesn't. The cursor moves on
  click, then the selection follows the opened tab. That is the web source's flow. I did not change the web screen.
  - The test asserts: press ≤ strip press + 4 ms; Git click ≤ strip + 8 ms; Files click ≤ strip + 16 ms (it was +24).
- The 5 px slop and `document_events` covered nothing here: the Files and Git rows have no drag.

## 3. Scroll resets

**Files: cause (proven).** Files calls `scrollIntoView` on its cursor row whenever the cursor moves (click, fold, open).
The runtime scrolled to the scroll area's *child* holding the row, which is the whole list wrapper. GPUI aligns an item
taller than the view to its top, so every click put the tree back at the top.
- Unfixed runtime: after a click the anchor row moved from y=128 to y=728, a jump of the full 600 px scroll.

**Fix (shared).** `scrollIntoView` now scrolls by the element's own box, the least that shows it on each axis, and not at
all when it is in view (`block/inline: nearest`). This is a `PERCH:` addition to gpui-shell: `reveal_in(scroll)`, a
one-shot prepaint hook on the target element. The tab strip's reveal uses the same path (horizontal).

**Second Files defect found on the way.** Scrolled past the first screenful, the tree drew no more rows (blank below
row 31). Its virtual window measures the list with `getBoundingClientRect`, which a tracked area answered with the
unscrolled layout box. `item_bounds` now adds the scroll offset, so a box is where it is drawn.

**Git.** In the wide layout, a change-row click and a refresh keep the offset exactly. A fold or unfold moves it 3.5 px /
28.5 px, not to the top. That drift comes from the source: the rail's spacers are sized by one row's height, folder rows
are 3.5 px shorter than file rows, and a browser hides the difference with scroll anchoring.

**Not fixed, needs a call.**
- *Narrow Git drawer.* Below 700 px (`NARROW_WIDTH`) the drawer is narrow. The default drawer is `min(760, 46%)` of the
  window, so it is narrow at most window sizes. There a change-row click switches to the diff and unmounts the rail
  (`review.tsx`: `const rail = showRail ? … : null`). "Show files" mounts it again at the top. This is the likely cause of
  the owner's Git report. Not verified in a test, because the harness drawer is 760 px wide. Fixing it needs either the
  source keeping the rail mounted, or the runtime keeping a scroll position per area (it keeps only one handle, for the
  first area drawn).
- *Git fold drift.* Equal folder and file row heights in `review.tsx` would make the spacers exact.
- *First wheel step.* On the first wheel event after the drawer opens, the tree's area box is not measured yet. Rows
  catch up on the next step.

**Regression:** `drawer_scroll_window` (new). It scrolls the Files tree and the Git rail, then checks:
- a row in view stays put after a file click, a folder expand and collapse, a tree refresh, a change-row click and a Git
  refresh;
- the scrolled tree is drawn down to its bottom;
- a keyboard reveal past the bottom moves the tree about one row (24-46 px);
- a Git fold moves the rail less than 40 px.

New parity names: `git-change`, `git-dir`, `git-changes`, `files-refresh`. New `data-testid`s on Git file and folder rows.

## Checks (on main `4e997fb6`)

- Pass:
  - `drawer_click_window`, `drawer_scroll_window` (new, release)
  - `sidebar_click_window`, `files_window`, `files_drawer`, `git_store_window`, `diff_engine_window`, `tab_order_window`,
    `mods_sidebar_actions`
  - `cargo test -p perch-native --lib` (329 passed)
  - Before the rebase, also: `diff_element`, `files_markdown_window`, `files_media`, `files_restart`, `files_store`,
    `files_timing`, `mods_responsive`, `mods_sidebar_window`, `mods_sidebar`
  - `npm run test:mods-runtime` (65 pass, 0 fail), `cargo fmt --check`
- Clippy: no new warnings. The three it reports are in test files this change does not touch.
- `files_drawer_core` fails in teardown only ("perchd: owned runtime has a detached process group; manual review
  required"). It fails the same way on a clean main worktree, so it is not caused by this branch. No processes of mine
  were left running.
- gpui-shell's own test suite (vendor workspace) was not run. `reveal_in` was added to its method and typings lists
  next to `track_scroll`.
