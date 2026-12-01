# Feature Comparison: how an agent's changes are shown (Codex vs Perch review)

Date: 2026-11-30 13:52 America/New_York. Mode: `--compare` (read-only, no plan).

## Verdict

Codex never shows a branch row with hash, ahead/behind or a dirty pill in any changes view. Branch context lives in two other places: the comparison **scope** ("Branch" = diff against the base branch, resolved automatically) and, in the TUI, optional **status-line** items (branch name, `+12 -3` against the default branch's merge base, open PR number). Comments go to the chat the pane belongs to, so Codex has no "To" picker.

My recommendation for Perch is to keep a slimmer branch row rather than drop it:

- **Keep:** the branch name.
- **Keep:** the "To" picker. Perch is multi-session and Codex is not, so Codex has no equivalent, but the picker belongs beside the comment Send, not in the identity row.
- **Demote:** the short hash and ahead/behind. Move them to a tooltip, or drop them.
- **Drop or merge:** the Dirty/Clean pill, which the file list and the "Working tree is clean." note already say.
- **Add:** a "Branch" compare preset (merge-base with the default branch). This is the "main → target" view Codex offers and Perch lacks as a one-click choice.

## Source manifest

- Repo: github.com/openai/codex, shallow clone at `dac56a1ca21a31ce29501061ed7b2a131733e3f7` (2026-11-30). Apache-2.0. Nothing is copied here.
- Paths read: `codex-rs/tui/src/{get_git_diff.rs, branch_summary.rs, diff_render.rs, history_cell/patches.rs, chatwidget/review_popups.rs, app/sidebar_document/diff.rs, app/sidebar_files.rs}`, `codex-rs/core/src/turn_diff_tracker.rs`, `codex-rs/protocol/src/protocol.rs` (`ReviewTarget`, `TurnDiffEvent`), `codex-rs/app-server-protocol/src/protocol/v2/turn.rs` (`TurnDiffUpdatedNotification`), `codex-rs/cloud-tasks/src/ui.rs`, and TUI snapshot files.
- The desktop app is closed source. For it I used only the official docs: https://learn.chatgpt.com/docs/code-review.md (also at developers.openai.com/codex/app/review.md) and the community feature request at community.openai.com/t/…/1377693. I could not check any screenshots, so the app's header pixels are inferred from the docs text only.
- Perch: `packages/web/src/stock-ui/review/review.tsx` (header at about lines 1354–1371, compare picker 1169–1181, toolbar 1278–1350, turn summary about 1385) and `crates/perch-native/src/diff/{element.rs, host.rs}` (the native diff body only; the header and toolbar are the shared stock screen).

## How Codex shows changes, surface by surface

### 1. TUI transcript: one log entry per patch inside the turn
`PatchHistoryCell` renders each applied patch inline in the chat history. A real snapshot (`diff_render__tests__apply_multiple_files_block.snap`) looks like this:
```
• Edited 2 files (+2 -1)
  └ a.txt (+1 -1)
    1 -one
    1 +one changed
  └ b.txt (+1 -0)
    1 +new
```
Renames show as `old → new (+a -b)`. The tool label is "Edited <file>" or "Edited files". This is the per-turn change log: it is chronological and per patch, with no branch, base or file tree.

### 2. Per-turn aggregate diff (protocol, not a screen)
`core/src/turn_diff_tracker.rs` keeps baseline content for every path the turn touched and emits `TurnDiffEvent { unified_diff }`. In app-server v2 this is `turn/diff/updated { threadId, turnId, diff }`. It is keyed by thread and turn, and it is what the app's **Last turn** scope shows. Perch's equivalent is its `lastAgentTurn` preset, with a turn summary line ("<agent> changed N paths · time").

### 3. TUI `/diff`: the whole working tree, plain
`get_git_diff.rs` runs `git diff` on tracked files plus untracked files. The output is ANSI text in a sidebar tab titled just `Diff`, with a footer `esc close · ↑/↓ read · f3 find` and states "Refreshing…" and "No changes detected." There is no header, branch, base, file list or toolbar (`sidebar_document__diff__tests__slash_diff_sidebar.snap`).

### 4. TUI `/review`: where "against main" is chosen
`chatwidget/review_popups.rs` offers these targets:
- **Review against a base branch**, which opens a "Select a base branch" list and sends `ReviewTarget::BaseBranch { branch }`
- **Review uncommitted changes**
- **Commit**
- **Custom** instructions

The base is chosen once, as a target for the reviewer agent, and is not shown as a persistent "main → feature" label.

### 5. TUI status line: the only branch "row"
`branch_summary.rs` feeds opt-in status-line items:
- `git-branch` shows `git branch --show-current`. A detached HEAD shows nothing.
- `branch-changes` shows `+adds -dels` for `merge-base(HEAD, origin default branch)..HEAD`. It deliberately ignores uncommitted edits. The default branch is resolved from remotes, with `origin` first.
- `pull-request-number` shows the open PR, through `gh`.

None of these shows a hash or ahead/behind. Codex's status probe even passes `--no-ahead-behind` (`git-utils/src/status.rs`). Every lookup is best effort: a failure hides the item and shows no error.

### 6. Codex app review pane (from the docs)
- **Scope selector:** Unstaged (the default), Staged, Commit, **Branch** ("diff against your base branch"), and **Last turn**. An older doc says the default is "uncommitted".
- **Header:** a **repository selector** for multi-repo projects (it reads "All repos" in Last turn), plus whole-diff actions **Stage all** and **Revert all**. Each file and each hunk also has stage, unstage and revert.
- **File list:** clicking a file name opens it in your editor, and clicking the background of the file's header collapses it. Cmd-click on a line opens that line in the editor. A file can appear in both the Staged and Unstaged views.
- **Comments:** hover a line, press +, then "send a message back to the chat". Comments go to the current chat. A setting called "Detached" makes `/review` start a separate chat instead.
- **The pane shows the repository, not only the agent's work:** "includes changes made by Codex, changes you made yourself…".
- **Base is fixed:** users cannot pick an arbitrary base. The feature request "allow to diff against a specific branch" (stacked PRs `main > feature-a > feature-b`) was closed by staff in June 2026 with no commitment.
- **PR side (Code Review plugin):** Summary and Changes tabs, **Mark as viewed** per file (it applies to the revision shown), and **Stack** for dependent PRs.
- **Cloud tasks TUI:** a diff overlay titled `Diff: <task title>` with `Attempt n/N` cycling (best-of-N) and a Diff/Text toggle.

## Head-to-Head

| Aspect | Codex | Perch review | Recommendation |
| --- | --- | --- | --- |
| Branch name | Status-line item in the TUI. The app header has a repo selector; a branch label is not confirmed in the docs. | Bold branch, or "Detached HEAD", first in the header | Keep. It is cheap and orients the reader. |
| Short hash | Never shown | Yellow mono hash | Demote to a tooltip, or drop it. Nobody reviews by hash. |
| Ahead/behind vs upstream | Never shown; the probe uses `--no-ahead-behind` | ↑n ↓n | Drop, or move to a tooltip. This is about pushing, not reviewing. Codex's analogue is `+adds -dels` against the default-branch merge base. |
| Dirty/Clean pill | None. The scope and the list make it implicit. | Pill that also carries "Updating…" and "Status unavailable" | Merge it into a loading/error state only. "Dirty" repeats the file list. |
| "main → target" comparison | The **Branch** scope, with the base resolved automatically from the origin default branch. Users ask for an arbitrary base, and that request is open. | "Another ref…" with free Base and Head fields. There is no one-click "vs default branch". | Add a "Branch" preset (merge-base with the default branch) and label it `main → <branch>` in the picker. Keep "Another ref…", which already goes beyond Codex. |
| Scopes | Unstaged, Staged, Commit, Branch, Last turn | Working tree, Staged, HEAD, Workspace start, Last agent turn, Another ref | Perch is a superset, apart from Branch and a single commit. |
| Per-turn log | One transcript cell per patch: "Edited N files (+a −b)", then "└ path (+x −y)" with a short preview. The turn diff is keyed by `turnId`. | A Last-turn preset plus a turn summary line; the turn session is picked in the toolbar | Matches in substance. Codex keeps the log in the chat and the review pane is git state, which also suits Perch's terminal-first design. |
| Where comments go | The current chat, implicitly, with an optional Detached review chat | The "To" session picker in the header | Keep it. Perch has many sessions, so it is required. Consider moving it next to Send or the comment composer, out of the branch row. |
| Header actions | Repo selector, Stage all, Revert all | Open as tab, Refresh | Optional: a whole-diff Stage all. Perch's stage and discard sit in the rail footer. |
| File list | A collapsible file header per file in the scroll; name opens the editor; Mark as viewed on the PR side | Rail tree, file picker, prev/next, n/N, "x/y viewed" | Perch is richer. Nothing to take. |
| Toolbar toggles | Not documented for the app. The TUI has none. | Untracked, wrap, whitespace, unchanged lines, unified/split | Keep. |

## Decision matrix for the branch row

| Element | Codex's way | Perch now | Recommendation |
| --- | --- | --- | --- |
| Branch | Context only (status line or repo selector) | Header | Keep |
| Hash | Absent | Header | Tooltip on the branch |
| Ahead/behind | Absent | Header | Tooltip, or drop |
| Dirty | Absent | Pill | Drop "Dirty"/"Clean"; keep "Updating…" and "Status unavailable" as states |
| To (comment target) | Implicit current chat | Header | Keep; place it with commenting |
| main → target | A scope, not a row | Ref-compare fields | Add a Branch preset |

Risk if this reading is wrong: low. Every item is a reversible UI placement. The one claim I could not confirm is whether the Codex app's header shows the branch name; the docs mention only the repo selector and the actions.

## Unresolved questions

- Does the owner want the branch row to stay visible when the rail is closed and the review is narrow? Codex gives no precedent there.
- Should the "Branch" preset resolve its base the way Codex does (remote default branch, origin first), or use a per-workspace base setting? The second avoids the stacked-PR complaint.

Status: DONE
Summary: Codex shows changes as per-patch transcript cells, a per-turn diff stream, and an app review pane scoped Unstaged/Staged/Commit/Branch/Last turn. It never has a branch row with hash, ahead/behind or dirty, and it has no target-session picker. Recommendation: keep the branch name and the "To" picker (moved beside commenting), demote the hash and ahead/behind, drop "Dirty", and add a "Branch (main → current)" compare preset.
