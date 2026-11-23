# Phase 4: Git review scrolling, layout and comments

Worktree `/Users/hwiii/Github/perch-wt/nm-review-ux`, branch `nm/review-ux`. Scout: `scout/tooltips-review.md` section 2
(ranked changes 1-9 are the spec). Owner decisions 2026-11-18: the comment composer opens INLINE under the selected
line (inside the native diff list and the web GitDiffView), replacing the 2026-11-16 "pinned below" decision; the agent
session to send comments to is chosen in the review header; EACH FILE scrolls sideways on its own with a visible
per-file horizontal scrollbar, and a wheel/trackpad gesture latches one axis. Same stock screen on web and native.
Phase 3 owns the tooltip parts of `sdk.mjs`/`gpui.mjs`; you own DiffView in `sdk.mjs`.

Do changes 1-9 in rank order, committing each: keep position across a new snapshot of the same comparison; per-copy
DiffView key; axis latch + per-file h-scrollbar; vertical scrollbar; tree click reveals (scrolls to) the file; one
vertical scroller per column (empty notes panel collapsed, narrow mode list/diff toggle); inline composer; per-file
collapse + Viewed (state via `useResourceState`); session picker in the header sending through the Context Bridge
(explicit send, `docs/CONTEXT-BRIDGE.md`). Keep test ids `git-diff`, `git-comment-composer`, `git-comment-body`.
Model GitHub "Files changed": sticky file headers, collapse, viewed count. Tests per change (Rust unit/harness for
diff element; web unit for review logic).
