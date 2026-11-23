# Scout: native tooltips and the Git review view's scrolling

Worktree read: `/Users/hwiii/Github/perch-wt/native-mods` (feat/native-mods). Read-only; nothing was run.

## 1. Hover tooltips

### What the web does
- The web stock UI has no Tooltip component (`packages/web/src/components/ui/` has none). It uses the browser's
  native `title` tooltip. Stock screens set `title` almost everywhere: 215 `title=`/`title:` uses under
  `packages/web/src/stock-ui/` (for example `tabs/main.tsx:158,182`, `pane-header/*:19,22`, 41 in `sidebar/`,
  14 in `review/`). `review/review.tsx:69-71` `IconButton` sets both `aria-label` and `title` from one `label`.
- A few buttons add the shortcut by hand with `shortcutLabel(id)`:
  `files/files.tsx:660` (`Save (⌘S)`), `files.tsx:711`, `status/main.tsx:39`. Most do not, so even the web shows
  the name without the key.

### Root cause natively (proven)
- The runtime keeps `title`: `mods-runtime/react/describe.mjs:555-577` (`ownOf`) copies every string prop into
  `node.meta.attrs`, `title` included. (`describe.mjs:1045` skips `title` only when it serialises SVG markup.)
- The renderer drops it: `mods-runtime/react/gpui.mjs` never reads `meta.attrs.title`. The only `attrs` it reads is
  `data-testid` (`gpui.mjs:104`). No element ever gets a tooltip call.
- The engine already has the feature. gpui-kit's builder has `tooltip(text)`
  (`vendor/gpui-kit/crates/shell/src/typings.rs:4057`, `materialize.rs:3755`). It is wired for `div`/`h_flex`/
  `v_flex`/`Button` (`materialize/components/tooltip.rs:172-177`) through `with_tooltip` on the stateful path
  (`materialize.rs:2315`). It has a show delay and grace period (`gpui_base::TooltipOverlay`). It also has a fallback
  for embedded mods with no `ShellRoot`: GPUI's window-owned `.tooltip()` (`tooltip.rs:103-105`). Perch has a
  `ShellRoot` (`src/mods.rs:45,946`), so either path works.
- `tooltip` needs a stateful element (one with an id). `engineId` (`gpui.mjs:100-106`) returns `null` for a node
  with no events or hover styles. A `title` on a plain span (for example the sidebar cwd at
  `sidebar/folders.tsx:75`) would have no id.
- `gpui.mjs:145-146` (`retainKey`) caches built elements. Its key leaves out `title`, so a tooltip whose text changes
  (the zoom % at `status/main.tsx:39`) would keep showing the old text.

### Proposed shared mechanism (one place, every screen)
1. **Renderer (fixes "no tooltip" for every stock button at once).** In `gpui.mjs` `buildGpui`, after the id is set
   (around `:231`), use the tooltip text, in this order:
   - `meta.attrs.title`, or
   - `meta.attrs["aria-label"]` when the node is a `button` with no text child (an icon-only button).

   Then call `el = el.tooltip(text)`. In `engineId`, give a node an id when it has a tooltip. Add the tooltip text to
   `retainKey`.
2. **Shortcut in the label.** Add one SDK helper, `tip(label, command)`, which returns
   `shortcutLabel(command) ? \`${label} (${key})\` : label`. Put it next to `shortcutLabel` in `packages/web/src/sdk.ts`
   and `mods-runtime/react/sdk.mjs:88`. The native `shortcutLabel` is already served by `keymap.rs:963`
   (`Keymap::label`) through `perch.rs:1697` and `react-runtime/host.js:564`. Replace the three hand-written forms
   (`files.tsx:660,711`, `status/main.tsx:39`) with it, then use it on buttons that run a keymapped command:
   tab close and new tab (`tabs/main.tsx:158,182`), pane unsplit and close (`pane-header:19,22`), the sidebar's new
   session and Git (`folders.tsx:147,161`, `overview.tsx:338`), and review refresh.

   A cheaper alternative: put `data-command="<id>"` on the button and have `gpui.mjs` add the key itself. I do not
   recommend it, because the web would still need its own helper to show the same text, and that splits the behavior.
3. **Check:** add a describe→gpui test in `mods-runtime/react/test/` (the folder exists). Build a `<button title="Close">`
   and an icon-only `<button aria-label="Refresh"><svg/></button>`, then assert that the builder chain contains
   `tooltip("Close")` and `tooltip("Refresh")` and that each has an id. One unit test for `tip()` in
   `packages/web` covers the SDK helper.

## 2. Git review view scrolling

Pieces: `stock-ui/review/review.tsx` (layout, the same file runs on web and native), `mods-runtime/react/sdk.mjs:546-583`
(native `DiffView` shim), `src/diff/element.rs` (native list), `src/diff/host.rs` (views by key),
`src/git/store.rs`, `src/git/mod.rs:234` (publishes diffs).

### Defects (with evidence), ranked by how much they explain "scrolls weirdly"
1. **Every new diff snapshot throws the reader to the top.** `element.rs:299-310`: in `set_data`, any diff that is a
   new `Rc` sets `new_file = true`. Then `rebuild(to_top=true)` (`:336-379`) runs `list.reset()` and skips the
   restore at `:376-377`, and it also clears the horizontal offsets (`:338-340`). A new snapshot comes after each
   stage, unstage, discard or commit (`store.rs:682-700` reloads the last diff after every `Kind::Action`), after a
   manual Refresh, and after a filter toggle (`review.tsx:477-483`). Stage a file halfway down and the view jumps to
   the top. The rebuild should go to the top only when the *comparison or path* changed (target/path in props or the
   snapshot's `target`). Otherwise it should keep the top file and the offset within it. `rebuild` already does
   "keep top file" for a layout change (`:359-375`), so reuse that by file path rather than row index.
2. **Two review copies of one workspace share one diff view.** `sdk.mjs:548`: the key is `diff:${workspaceId}`. The
   Git drawer (`review#drawer`) and the review tab (`review#<tab>`) of the same workspace
   (`workspace/review.rs:39-60`) both place that key. `host.rs:116-127` reuses the same `Entity<DiffView>` and
   reassigns `owner` on each open, so both copies draw one entity with one `ListState`. Effects:
   - Scrolling one scrolls the other.
   - `width` (`element.rs:1290-1293`) is overwritten by whichever paint ran last. In `Auto`, if one copy is wider
     than `SPLIT_WIDTH` and the other is narrower, `split` flips and `rebuild` runs on every frame (`:1226-1235`),
     which resets the offsets and jumps the list.
   - Events go to whichever copy opened last.
   - When either copy unmounts, it releases the shared key.

   Fix: key the view by the screen copy (for example `diff:${workspaceId}:${screenKey}`; the screen's id is
   available to the copy) and leave data per workspace (`host.rs` `data` is already by workspace).
3. **Sideways scrolling goes per file, with no bar, and trackpad scrolls drift diagonally.** `element.rs:634-647`:
   each row has its own wheel handler. `on_wheel` (`:507-536`) moves only that file's offset and calls
   `stop_propagation` only when Shift is held. A trackpad swipe with both dx and dy moves the code sideways *and*
   scrolls the list. Files under the pointer then get different offsets, so code in neighbouring files sits at
   different positions as you scroll down. Nothing shows the horizontal position: there is no scrollbar anywhere in
   `element.rs`. The web uses one `overflow-auto` scroller with one shared width ("Per-file widths let scrolling run
   on past a short file's rows", `components/GitDiffView.tsx:159-160`), and the browser shows its scrollbars. Fix:
   - Latch the axis per gesture: take the dominant axis and use only that.
   - Use one shared offset (the web's rule), or keep per-file offsets but show a per-file thumb, as GitHub does.
4. **The diff has no vertical scrollbar.** `element.rs:1296`: a bare `list(...)` with no scrollbar. In a long diff
   the reader cannot see where they are or drag. GPUI kit/base has a scrollbar used by other engines (check
   `gpui_base` Scrollbar). Add one bound to `ListState`.
5. **Picking a file in the tree filters instead of scrolling.** `review.tsx:785`: the tree click sets `activeFile`,
   which reloads the diff for that single path (`:477-483`). Together with defect 1, the list then resets to a
   one-file diff at the top. A second click toggles back to all files, again at the top, and the reader loses their
   place. GitHub and Codex keep every file loaded and *scroll to* the file. Change: native `DiffView` gets a
   `reveal: path` prop. It scrolls to that file's header row (`list.scroll_to`); the row is found from
   `file_row`/`Row::File`. Keep `activeFile` only for the "File" select at `:859-868`.
6. **Nested scroll areas trap the wheel.**
   - Wide layout: the rail tree (`review.tsx:758`, `overflow-y-auto`), the diff list, and the notes panel
     (`:947`, `max-h-[40%] overflow-y-auto`) are three scrollers stacked in one column. The notes panel takes up to
     40% of the diff column's height, even when it only says "No unresolved notes".
   - Narrow layout (<=700px): the outer box becomes `overflow:auto` (`:836`). Inside it are a fixed-height tree
     (`:758`, up to 16rem with its own scroll) and the diff (`:839`, min 18rem with its own scroll). The wheel stops
     scrolling in whichever inner area the pointer is over. That is the classic scroll trap.

   Fix: the diff list should be the only vertical scroller in the main column. Collapse the notes panel to a
   one-line header until it has notes. In narrow mode, use a list/diff toggle (the tree opens as a sheet) instead
   of a scroll box inside a scroll box.
7. **The comment composer is not inline.** `review.tsx:936-942`: the composer is placed *below* the diff, which
   shrinks the list when you select a line. The selected line can then fall under the new bottom edge. GitHub and
   Codex open the composer under the line. The native list already draws threads and editing in place
   (`element.rs:1053-1220`, `Row::Thread`), so render the new-comment field the same way the edit field is rendered
   (`edit` entity).
8. **There is no collapse or viewed control per file.** The `file_header` (`element.rs:698-777`) shows the path,
   status and Ask only. Nothing folds a file, and nothing marks it viewed. GitHub has both, and marking a file
   viewed folds it and counts progress.
9. **Choosing the agent session is far from the comments.** The target session for the packet is chosen at the
   bottom (`review.tsx:958`), and only once notes exist. The "Turn session" select (`:852-857`) is a different
   control with a similar name. CONTEXT-BRIDGE expects an explicit send. Make the composer's actions "Add to
   review (→ <session>)" with the session chosen in the review header.

### Ranked changes (smallest to fix the most)
1. Keep the scroll position across a new snapshot of the same comparison (`element.rs` `set_data`/`rebuild`; test:
   build a view, scroll to row N, `set_data` a new `Rc` with the same target/path, then assert
   `logical_scroll_top` is in the same file). Fixes the jump to the top after stage, refresh and every action.
2. Give each screen copy its own diff view key (`sdk.mjs:548`, `host.rs:open`; test: two keys on one workspace keep
   separate `ListState`s and widths).
3. Latch the axis per wheel gesture and use one shared horizontal offset (`element.rs:507-536,634-647`; test: a
   diagonal event changes only one axis).
4. Add a vertical scrollbar, plus a horizontal one for the shared offset, to the diff.
5. Make the tree click reveal the file (scroll) instead of filtering (a `reveal` prop and `review.tsx:785`).
6. Use one vertical scroller per column: collapse the empty notes panel, and use a list/diff toggle in narrow mode
   (`review.tsx:747-758,836-839,947`).
7. Put the comment composer inline under the selected line, inside the native list.
8. Add per-file collapse and a Viewed checkbox in `file_header` (state in `useResourceState`, by workspace and
   path). Clicking the pinned header collapses the file.
9. Choose the session in the header, and send comments to it from the composer.

Changes 1 to 4 are Rust-only, or a 1-line change in the shim. Changes 5 to 9 change the stock screen's layout and
should be checked against `docs/DECISIONS.md` first.

Status: DONE
Summary: Native tooltips are missing because `gpui.mjs` ignores `title`/`aria-label`, although gpui-kit already has
`tooltip(text)`. One renderer change plus a `tip(label, command)` SDK helper (backed by `keymap.rs` labels) covers
every button. The review "weird scroll" has 4 proven native causes: a new diff snapshot resets the list to the top,
drawer and tab share one diff view entity, the sideways wheel is per file and drifts diagonally, and there is no
scrollbar. The layout also has 3 structural causes: tree clicks filter instead of scrolling, nested scrollers, and
the composer sits below the diff.
Unresolved questions:
- Should horizontal scrolling be shared across files (the web's rule) or per file with a thumb (GitHub)? I recommend
  shared.
- Does `docs/DECISIONS.md` already record approval for the review layout (rail on the right, notes panel at the
  bottom)? If so, changes 6 to 9 need the user's sign-off.
- Nothing was verified on a running app. Defect 2 assumes the drawer's Git tab and a review tab of the same
  workspace can be on screen together, which `review_wanted` allows.
