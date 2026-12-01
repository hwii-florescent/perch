# Code review: native review, Files and sidebar after OpenCode (Rune)

Commits reviewed on main: 76b179fd, 7b59f8c1, 10323756, 7934f802 and 08ca7077. The sidebar merge's own branch was excluded. This was a read-only review: no builds or tests were run.

No finding is high severity. The file arrows have two behaviour bugs, and the syntax parse drops colour in two edge cases. The rest are small accessibility and duplication issues.

## Findings (most severe first)

### 1. Medium: in one-file mode the file arrows do nothing and the position reads "1/1"
- **Where:** `packages/web/src/stock-ui/review/review.tsx:916` (`fileOrder`), `:1143-1148` (`activePath`, `stepTo`)
- **Scenario:** Pick a file in the "Diff file" picker (`git-diff-file-select`). That sets `activeFile`, and `reloadDiff` sends it as the request's `path` (store.rs:358 → core pathspec). `diffFiles` then holds only that one file, so `fileOrder` is `[activeFile]`. Shut the rail and press → or ←. `stepFile` returns the same path, and `revealFile` keeps `activeFile` because the path did not change. The diff does not move, and `git-file-position` reads "1/1" when, for example, 7 files changed. The decision says the arrows step through the rail's tree order, which this case does not do.
- **Fix:** While `activeFile` is set, step through the status order instead (`treeRows(changedFiles, new Set(), "")` file rows) and call `setActiveFile(next.path)`. That keeps one-file mode, as the picker does. If you want less code, disable the arrows and hide the position while `selectedFile` is set. Also add a `stepTo` case to review.test.ts.

### 2. Medium-low: the arrows and position follow the last reveal, not the file on screen
- **Where:** `review.tsx:1143` (`activePath = activeFile ?? reveal?.path`)
- **Scenario:** Press → to reach file 2 ("2/7"), then scroll with the wheel down to file 6. The position still reads "2/7". Pressing → jumps back up to file 3 instead of going on to file 7. If nothing was revealed yet, the position shows "–/7" while file 4 is on screen.
- **Fix:** `DiffView` already knows the pinned header's file (`self.pinned`). Emit a `topFile {path}` event only when that file changes. That is one script render per file boundary crossed, never one per frame or per pointer move, so it stays within the render budget. Feed it into `activePath` through an optional SDK prop such as `onTopFile`. If that is out of scope, mark the current behaviour with a `ponytail:` comment.

### 3. Low: a side with no colour also leaves the other side uncoloured
- **Where:** `crates/perch-native/src/diff/rows.rs:130` (`let Some(spans) = highlight::spans_of_lines(..) else { return out; };`)
- **Scenario:** The old side runs first, and `return out` skips the new side. These cases leave additions and context lines plain:
  - A rename into a language, such as `notes.txt → notes.rs` or `run → run.sh` (`syntax_for` rejects Plain Text).
  - A rewrite whose old text is over `MAX_CHARS` while the new text is under it.
- **Fix:** Use `continue` in place of `return out`. A stopped parse still ends straight away, because the new side checks `live()` on its first line. Add one case to `each_side_is_coloured_in_its_own_context`: a rename from `a.txt` to `a.rs` should colour the addition.

### 4. Low: keyboard focus reaches the pinned rail toggle after the whole rail
- **Where:** `review.tsx:1357-1358`
- **Scenario:** The toggle is drawn at the review's top-left, but in the DOM it comes after `{rail}`. Tabbing from the header goes through the Compare picker, the filter, every tree row, staging and commit before it reaches "Hide files". The toggle is the first thing on screen and the last tab stop.
- **Fix:** Render the absolutely positioned toggle `<div>` before `{rail}`. It is positioned absolutely, so the layout does not change.

### 5. Low: each copy of a diff parses the same snapshot again
- **Where:** `crates/perch-native/src/diff/element.rs:502` (`parse_syntax`)
- **Scenario:** The drawer's review and a review tab of the same workspace are two `DiffView`s with the same `Arc<DiffSnapshot>`. Each starts its own `perch-diff-highlight` thread and parses the whole diff. On a large diff that doubles the background CPU and memory work. Correctness is unaffected.
- **Fix (optional):** Cache the result in `Diffs` (diff/host.rs), keyed by the Arc's pointer, and share it as `Rc<Syntax>`. Otherwise, mark the duplication with a `ponytail:` note.

### 6. Low: the toolbar's "auto" layout guess can disagree with the drawn layout
- **Where:** `review.tsx:744` and `:1308`
- **Scenario:** `shownLayout` copies the native rule (`SPLIT_WIDTH = 1000`, element.rs:2128) but uses a width the screen measures itself, root minus rail, polled every 250 ms. The native rule uses the view's own width. Near 1000 px, or for up to 250 ms during a resize, the segmented control can highlight Split while the diff is drawn unified, or the reverse.
- **Fix:** Let the native `DiffView` report the layout it actually drew, or accept the gap and add a `ponytail:` comment that names it.

### 7. Low (accessibility markup): Files search's Close button is inside the input's `<label>`
- **Where:** `packages/web/src/stock-ui/files/files.tsx:578`
- **Scenario:** A `<label>` may contain only its own control as a labelable element. With a `<button>` inside it, the HTML is invalid, and some screen readers fold "Close" into the field's context. The input has its own `aria-label`, so its name is still right.
- **Fix:** Make the wrapper a `<div>`, or move the button out of the `<label>`.

## Checked and found sound
- `gap_before`: hunks that start with a zero-line side (`-5,0`), added and deleted files, and adjacent hunks all give the right counts. Taking `max` of the two sides is safe.
- `changed_span`: the prefix and suffix are counted in whole characters. The suffix is taken from what remains after the prefix, so the two never overlap, and the ranges are always char boundaries. Empty lines become `" "` but carry no spans, so they cannot index out of range.
- A stale parse cannot install on the wrong diff. Install is gated by `Arc::ptr_eq`. Replacing `syntax_task` or dropping the view drops the oneshot receiver, and the thread then stops at its next `live()` check (each file, then every 256 lines).
- `combine_highlights`: syntax colour sets the text colour and style, and emphasis sets only `background_color`. The fold order over the HashSet therefore makes no difference. Syntect's offsets are on char boundaries, and `stop.min(end)` keeps spans inside the line.
- `protocol.rs` and `protocol.ts` are untouched. `onOpenFile` and `onShowAllLines` are optional in `perch-sdk.d.ts`, and `sdk.mjs` sends `canOpen`/`canExpand` as `!!` flags.
- These test ids are kept: `git-diff`, `git-rail-toggle`, `git-status`, `git-toolbar`, the composer ids and the sidebar ids. The compiled `mods/review/review/review.js` contains the new tsx identifiers.
- No new pointer-move handlers were added in review.tsx, files.tsx or overview.tsx; hover is CSS or GPUI. `fileOrder` is memoised on `diffFiles`, and `naturalSort` reduces the cost of sorting the tree.
- 08ca7077: `cn` is `twMerge(clsx(..))`, so `static` after `absolute` wins.

Status: DONE_WITH_CONCERNS
Summary: There are no high-severity issues. In one-file mode the file arrows do nothing and the position reads "1/1", and the arrows follow the last reveal rather than the file on screen. The old side's syntax parse can also leave the new side uncoloured. The fixes are small and are listed above.

## Unresolved questions
- Finding 1 assumes the core limits `git.diff` to the requested `path`. The store sends it (store.rs:358) and the core turns it into pathspecs, but I did not trace the request end to end.
