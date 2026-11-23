# Phase 4 report: Git review scrolling, layout and comments

Branch `nm/review-ux` (worktree `/Users/hwiii/Github/perch-wt/nm-review-ux`), 14 commits on `d450c154`. Not pushed.

## Commits (changes 1-9 in rank order, then follow-ups)
- 445a653a keep the reader's place across a new snapshot of the same comparison (by file path; offsets by path)
- 2252c0e5 each screen copy has its own diff view (`diff:<ws>:<useId>`); data stays per workspace
- 92f3080d axis latch per wheel gesture (Started or 200 ms gap re-decides) + per-file sideways scrollbar (Rust canvas, drag/track press)
- 084854ca web: each file scrolls sideways on its own (`git-diff-file-body`)
- 3db5a1b6 vertical scrollbar (gpui_base Scrollbar over a row-count handle; ponytail note on row-height estimate)
- d94d7de4 tree click reveals (scrolls to) the file via a `reveal` prop; File select still filters
- a4d8ecf6 one vertical scroller per column: notes panel one line until notes (foldable); narrow = files/diff toggle
- d9ad4211 inline composer under the selection's last line (native list + web); `+` focuses it natively
- ffaf6124 per-file collapse (chevron/path, pinned header too) + Viewed box keyed by a diff signature; "n/m viewed"; pinned header occludes
- 9506660f session picker in the review header; packet Send names the session
- 004c9b3d, 9226c44e tests/test mode find diff views by workspace (`Diffs::views_of`)
- b9e83eec clippy; c330d23f composer keeps "Add comment" (e2e name) and shows "→ session" beside it; e2e narrow spec updated

## Checks run (real results)
- `cargo test -p perch-native --lib`: 316 passed, 0 failed.
- `--test diff_element`: ok (new: keeps_place, one_axis_and_hbars, vertical_bar, reveals_a_file, inline_composer, folds_and_viewed; each confirmed failing without its fix where noted). Release with PERCH_DIFF_REPORT: open 4.6-8.1 ms, wheel mean ~1.8 ms (budgets 50-500 / 8).
- `--test diff_engine_window`, `--test git_store_window`: ok.
- `cargo fmt -p perch-native --check`: clean. Clippy: no warnings in changed files (3 pre-existing in other tests).
- `npm run build` ok; `npm run test:mods-runtime`: 62 pass (new sdk test for per-copy keys).
- `npm test`: 1430 pass, 1 fail `chat.composer.test.tsx` (restores the draft...) which passes alone; not touched by this phase.
- WorkspaceGitReview.test.tsx: 12 pass (updated 2 for the approved behavior changes; 4 new).

## Not done / concerns
- e2e not run (shared port 7799, no isolation per worktree). Drawer width is usually < 700 px, so the review is narrow there and now shows the diff first; specs that touch `git-status` at drawer width (workspace-review, agent-turn-review, explorer-keyboard, remote-git, workspace-files-durable, stock-ui-clones, paired-phone-flows) may need the `git-rail-toggle` click. Only workspace-visual-qa was updated.
- `docs/DECISIONS.md` (phase 5) still says the composer is pinned below the diff; needs the 2026-11-18 owner decision.
- "Send through the Context Bridge": comments go to the header's session through the existing review packet (preview then explicit Send); Ask agent about lines still opens the Context Bridge dialog. No new transport.
- Files touched outside the phase list: `src/test_mode.rs`, `tests/git_store_window.rs`, `packages/web/src/components/GitDiffView.tsx`, `packages/web/src/perch-sdk.d.ts`, `WorkspaceGitReview.test.tsx`, `e2e/workspace-visual-qa.spec.ts`, generated `crates/perch-native/mods/*`.
- No windowed check of the native app was done (headless only).

Status: DONE_WITH_CONCERNS
