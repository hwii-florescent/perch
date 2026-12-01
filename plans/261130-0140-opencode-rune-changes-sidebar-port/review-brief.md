# Review brief: native review, Files and sidebar after OpenCode (Rune)

Work context: /Users/hwiii/Github/perch (branch main). Timezone America/New_York. Read-only review: do NOT edit files, build, run cargo, or run tests. The machine is heavily loaded, and another session is running the full suite. Read code and git history only.

## What to review
The commits on main from 76b179fd to HEAD (`git log --oneline 76b179fd~1..HEAD`), excluding the sidebar merge's own branch, which was already reviewed. Focus on:
- 76b179fd: the review rail on the left (packages/web/src/stock-ui/review/review.tsx), and the Git tab count (crates/perch-native/src/git/mod.rs, shell.rs, workspace.rs)
- 7b59f8c1: toolbar arrows and segmented controls (review.tsx); the native file header, gap rows and word emphasis (crates/perch-native/src/diff/{rows.rs,element.rs,host.rs,file_icon.rs}); the DiffView SDK props onOpenFile and onShowAllLines (crates/perch-native/mods-runtime/react/sdk.mjs, packages/web/src/perch-sdk.d.ts)
- 10323756: Files explorer header (packages/web/src/stock-ui/files/files.tsx)
- 7934f802: syntax colour in the diff (diff/rows.rs `syntax`, editor/highlight.rs `spans_of_lines`, element.rs `parse_syntax`), and DiffSnapshot moving from Rc to Arc (git/store.rs, mods/perch.rs)
- 08ca7077: the By status row's menu slot (stock-ui/sidebar/overview.tsx)

## Contracts to check against
- AGENTS.md and crates/perch-native/AGENTS.md: the 50 ms QuickJS render budget, zero script renders per pointer move, and keeping protocol.rs/protocol.ts unchanged (SDK additions must be optional).
- These test ids must stay: git-diff, git-comment-composer, git-comment-body, git-rail-toggle, git-status, git-toolbar, workspace-session-*, settings-gear.
- docs/DECISIONS.md, entry "2026-11-30 — Review and sidebar after OpenCode (Rune)".

## Look for
Correctness bugs: off-by-one errors in gap_before or changed_span (UTF-8 boundaries), a stale syntax parse installing on the wrong diff, threads that never stop, panics on indexing, React state bugs in stepFile/activePath, a script render per pointer move, and broken keyboard or accessibility behaviour. Also clear simplifications. Skip style nits.

## Output
Write the report to /Users/hwiii/Github/perch/plans/reports/code-review-261130-0941-review-files-sidebar-port.md. List findings most severe first, each with file:line, a failure scenario, and a suggested fix. End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED
Summary: one or two sentences
