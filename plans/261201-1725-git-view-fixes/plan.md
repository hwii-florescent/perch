# Git view fixes: large comparisons, menus, Compare, notes bar, binary files

Status: done, reviewed by code-review skill at high effort, the fallback after pi's usage limit (REQUEST_CHANGES, round 3; every finding fixed or answered in plans/reports/review-261130-git-view-fixes-round-3.md), 2026-12-01

Owner-approved (DECISIONS 2026-12-01, "The Git view"). Same behaviour on the web and the native client (parity gate).

## Steps and acceptance criteria

1. **A large comparison never fails whole.** Past the core's output bound, `GitService::diff` lists the changed files
   (`--name-status -z`, binaries from `--numstat -z`) and marks each text file `deferred`; untracked files are
   listed the same way. The web (`GitDiffView`, IntersectionObserver) and native (`DiffView`, after each layout) ask
   for a deferred file's patch alone (`git.diff` with `path`, and `oldPath` for a rename) when it comes into view,
   once per listing, and merge it in. Only a file past the bound on its own is listed `tooLarge` ("Too large to
   show"); a file whose own read fails says "Could not be read". A whole comparison that fails shows plain words,
   never Git's text.
2. **Checkable menu rows** draw their check at the right end through one shared `MenuCheckItem` (review … menu,
   sidebar Organize menu).
3. **Compare** options carry a one-line description (`SelectOption.description`).
4. **Notes bar**: hidden with no notes; with notes it reads "Send N notes to [session]" (agent first: Claude,
   Codex, …) and keeps Preview before Send (Context Bridge: explicit send, preview).
5. **Binary files**: pictures (PNG, JPEG, GIF, WebP, SVG through the sealed path on native) show before and after,
   small, with their sizes (`GET git-blob`, local workspaces, image types only, workspace-file sandbox headers,
   carried by the relay). Other binaries are one-line rows at the end: name, path, "binary", old → new size.

## Constraints

- `protocol.rs` / `protocol.ts`: additive optional fields only (`GitDiffFile.deferred`, `tooLarge`, `oldSize`,
  `newSize`; `GitDiffMessage.oldPath`).
- No raw Git error text reaches the person; SVG never runs as the app.

## Validation

- core: `a_comparison_past_the_bound_lists_its_files_and_reads_each_alone`,
  `name_status_and_numstat_listings_parse_renames_and_binaries`.
- web: `gitReviewStore.test.ts` (merge, once, stale listing, plain errors), `WorkspaceGitReview.test.tsx` (binary
  rows, pictures, notes, menus, Compare descriptions).
- native: `git::store` tests, `diff::rows` tests, `tests/diff_element.rs` (`listed_files_and_pictures`),
  `review_placements`, `git_narrow_window`; parity `review` states.
