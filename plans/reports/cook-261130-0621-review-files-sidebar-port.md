# Review, file views and sidebar after OpenCode (Rune): delivery report

Plan: `plans/261130-0140-opencode-rune-changes-sidebar-port/plan.md`. Native app only. All eight phases are on `main`.

## Outcome

- **Review.** The changed-files rail sits on the left. Its toggle is pinned at the top-left, and its header holds the compare picker and `+N −M`. The toolbar has ← → file arrows with an "i/n" position, and Hide unchanged lines / Show all lines replace ±0/±3/±8. Native file headers carry the status letter, the file icon, the folder, `+N −M` and Open file. "N unmodified lines" rows stand before and between hunks, and a press shows every line. A paired deletion and addition tint the part that changed. Lines take the editor's syntax colours, parsed off the UI thread.
- **Files.** The explorer header is one row as tall as the review rail's header. Its search field is borderless and opens below the header.
- **Sidebar** (delegated sub-session, reviewed and merged). Rows are 28 px with Whisper section headers, and keycaps and "…" show on hover only. The hidden sidebar peeks from the window's start edge. Sessions can be multi-selected and closed together, and a Search sessions row opens the palette.

## Commits

| Commit | What |
| --- | --- |
| 76b179fd | Review rail on the left, with the picker, totals, filter and empty states |
| 4e3dbc66, f4f9175f, 65a97885, 47fb2f3f (merge 76c19ec8) | Sidebar design, the keys held during a press, Search sessions and multi-select, and the peek |
| 7b59f8c1 | File arrows, line and layout controls, file headers, gap rows and word emphasis |
| 10323756 | Files explorer header |
| 7934f802 | Syntax colour in the diff (`DiffSnapshot` moved from `Rc` to `Arc` so a thread can parse it) |
| 08ca7077 | A By status row keeps room for its menu |
| 92000d38 | Parity acceptances (18 states) |
| 8d7894d8, c18c3be2, 14a64777 | Fixes from the code review |

## Verification

- **Web:** vitest for review, sidebar, files and file decorations passes (66 tests; 19 for review and files after the review fixes). `tsc --noEmit` is clean.
- **Native, release:**
  - The lib tests pass (355).
  - `diff_element`, `review_placements`, `git_many_files_window` and `sidebar_peek_window` pass. In `git_many_files_window` with 300 files, the slowest render is 12.1 ms and a new diff takes 11 renders and 16.6 ms in all.
  - Release only: the debug build directory is broken by another session's gpui-shell build, and I left it alone.
- **Full suite not completed.** `cargo test --release -p perch-native` was still compiling test binaries after an hour at load average 110–128 (other sessions' builds), so I stopped it and its orphaned rustc processes, and ran the targeted tests above instead.
- **`screen_engine_measure` fails** at "every session has a row" with 0 of 44 rows. The test asserts there is no screen error (the budget) first, and that passes. The sidebar lane ran base b0689866, from before any sidebar commit, and it fails the same way. This is a pre-existing break in the row counter or the sidebar fixture, not caused by this work, so the sidebar's 50 ms budget was not measured by it.
- **Format and lint:** `cargo fmt --check` is clean. Clippy shows no new warnings. `cell` now takes 8 arguments and carries the crate's usual `#[allow(clippy::too_many_arguments)]`. `panel` never read, the `map_or` and perch-core's complex type are older.
- **Parity:** the review, files and sidebar states compare clean once 18 native-only differences are accepted ("Native app only, 2026-11-30"):
  - Review, 14 states: the native file header is 3 px taller, and the gap rows push the hunks lower.
  - Sidebar, 4 states: with the "…" drawn over the row's end, the active lead row's title is 8 px wider natively.
  - Two other screens still fail the compare, and neither is from this work: `confirm/close-agent` (another session's stale artifacts) and `settings/bots` (no web reference).
- **Memory:** state f (review) measured +147.6 MB over idle at d3ca2dc9, before this work, against its +80 MB budget. This work adds about +8 to +15 MB (malloc). Switching syntax colour and styling off showed they are not the cause.

## Code review

An Opus sub-session reviewed the work read-only. Its report is `plans/reports/code-review-261130-0941-review-files-sidebar-port.md`. It found nothing of high severity.

| Finding | Outcome |
| --- | --- |
| In one-file mode the arrows did nothing and the position read 1/1 | Fixed: the arrows step the picker through the rail's changed files |
| The arrows and position followed the last reveal, not the file on screen | Fixed: the diff reports the file a wheel or trackpad scroll brings to the top (`onTopFile`, once per file, never after a reveal). Covered in `diff_element` |
| A side with no grammar left the other side plain | Fixed (`continue`), with a rename case in the rows test |
| The pinned rail toggle came last in the tab order | Fixed |
| The drawer and a review tab each parse the same diff | Left, with a `ponytail:` note (a parse cached per snapshot in `Diffs`) |
| The "auto" layout segment can briefly name the other layout near 1000 px | Left, with a `ponytail:` note |
| Files search's Close button sat inside its `<label>` | Fixed |

## Install

`/Applications/perch.app` was rebuilt from `14a64777` with `PERCH_SKIP_RELAY=1 sh scripts/reinstall-desktop-native.sh`, then relaunched without taking focus. The core was restarted, and the replaced bundle is kept in `~/.perch/replaced-apps/20261130-081811`. The Tauri app was not reinstalled, and nothing was pushed.

## Known limits

- Only a wheel or trackpad scroll updates the arrows' position. Moving with the keyboard cursor or dragging the scrollbar does not.
- A gap's press shows every line of every file, not that one gap (`ponytail:` note).
- "Previous file ←" has no key glyph in its tooltip, because no window-level arrow keys are bound.
- From the sidebar lane: the Projects header does not fold, and the Navigator opens without a filter.
- The sidebar's worktree `~/.perch/worktrees/perch/sidebar-design-behaviours` remains. Perch manages it, and its branch is merged.

## Unresolved questions

- Should someone fix `screen_engine_measure`'s row count, which fails on base as well, so the sidebar budget is measured again?
- State f's memory was over budget before this work. Should its budget be raised, or the 130 MB of graphics behind it investigated?

## Second pass (closer to OpenCode), 2026-11-30

These commits are on main and were not pushed: 262286ae, 2e9cc826, 77f83e0a (the merge of the Select popup fix) and 374a6c37. `/Applications/perch.app` was rebuilt and relaunched from 374a6c37.

- **Diff:** The number column fits each file's own numbers. The comment ＋ stands in for the number on hover. File headers are flat, with quiet icons for Ask agent, Open file and Viewed.
- **Review toolbar and rail:**
  - The toolbar is one row, and its view toggles sit in a … menu.
  - The rail's count and select-all moved to the staging bar.
  - Row checkboxes show on hover or once one is ticked, and rows have no counts.
- **Select popup:** The list is drawn at its final place and size from the first frame. It is sized to its labels.
  - Cause: a layout effect ran a frame late, and a second measuring pass moved the list again. Details are in `debug-261130-1352-select-popup.md`.
- **Checks:**
  - diff_element, review_placements, git_narrow_window and select_popup_frames pass (release).
  - The web review and select vitest suites pass, as do tsc and fmt.
  - Clippy reports no new warnings.
  - The review parity states are accepted with a reason, and review/empty is added.
- **Known issues:**
  - review_placements can exceed the 50 ms render budget when the load average is 30–40. It passed 3 of 3 runs at lower load, with or without the change.
  - The web e2e specs that open `git-diff-file-select` with the rail open need the rail shut first, but the web client is outside this scope.
  - The web parity references need `npm run parity:web` to pick up the Select change.
- **Open:** The branch row stays until the owner decides, based on the Codex comparison in `xia-261130-1352-codex-changes-view.md`.

## Branch row, 2026-11-30 (owner chose the recommendation)

c0c81ac1 and 53ca42ca are on main and were not pushed. `/Applications/perch.app` was rebuilt and relaunched from 53ca42ca.

- **Header:** The header is the branch name alone. Its commit, ahead/behind and upstream are in its tooltip. The Dirty and Clean pill is gone, and the pill shows only Updating… or Status unavailable.
- **Send target:** The "To" picker sits in the notes bar, beside Preview packet.
- **Branch comparison:** Compare offers Branch (`main → current`). The core's Git status now carries `branchBase`: the merge base of HEAD with the default branch, or, on the default branch, with its upstream. The preset follows that point as it moves. On main, Branch shows what is not pushed yet.
- **Checks:**
  - The core's source_control tests pass, with a new branch-base test, as does protocol_parity.
  - The web review tests pass (34). The four older tests that expected the two-row toolbar were updated.
  - tsc, fmt, review_placements and git_narrow_window pass. Clippy reports no new warnings.
  - The review parity states are accepted, with an updated reason.
- **Known issue:** `e2e/visual/visual.mjs` waits for a Clean or Dirty pill in the web client. The web client is outside this scope, so that wait is not updated.
