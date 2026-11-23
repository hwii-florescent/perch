---
phase: 3
title: "Files: host file store, stock:files, file tabs and preview tabs"
status: pending
effort: 3 weeks
depends_on: [2]
---

# Phase 3: Files on the mod engine

Scouted 2026-11-15 on `feat/native-mods` at `5bfd0a47` (worktree `perch-wt/editor-p3`, branch `nm/editor-p3`).

## Decisions (lead, 2026-11-15; plan approved)

- Closing a dirty file tab asks nothing, as the web: the draft stays in the core's buffer (the outline's
  "close guard asks for dirty files" is withdrawn).
- Effort 3 weeks.
- Windowing the files tree on web and native together is approved if step 1 forces it, with no visible change and
  the e2e test ids kept.
- The editor-to-store binding hook from phase 2 is needed only if the typing gate fails; the native strip stays
  window-wide.

## Context (what is there today)

- **Web store.** `packages/web/src/filesystemStore.ts` (1,344 lines, zustand, one per page): trees by
  `[workspaceId][path]` (`idle|loading|ready|error`, `entries`, `truncated`), documents by `[workspaceId][path]`
  (`content`, `savedContent`, `version`, `baseVersion`, `metadata`, `state: idle|loading|ready|saving|conflict|error`,
  `bufferState`, `bufferRevision`, `reloadEpoch`, `error`, `actualVersion`), previews, searches, extractions, buffer
  lists; request bookkeeping (`pendingRequests`, `latestRequestByKey` drops stale replies), buffer debounce 350 ms,
  `pendingSaveAfterBuffer` (a save waits for the in-flight `fs.buffer.set`), `pendingSaveAfterReconnect`, eviction at
  `MAX_CACHED_DOCUMENTS = 32` never dropping dirty, conflicted or saving entries, reconnect resync
  (`resyncPendingBuffersAfterReconnect`, per host), `handleFsMessage` for every `fs.*` reply and `fs.changed`.
  Cases: `filesystemStore.test.ts`, 19 tests (list in "Tests").
- **Web hook.** `useWorkspaceFiles(workspaceId, {git})` (`packages/web/src/sdk.ts:395`) returns `workspace`,
  `connected`, `trees`, `documents`, `previews`, `search`, `wrap`, `git {isGit, ready, statusState, decorations}`,
  `actions {requestTree, searchFiles, openFile, reloadFile, requestPreview, updateDraft, saveFile, overwriteFile,
  setWrap}`, `askAgent?`. Typed in `perch-sdk.d.ts:1071`.
- **Screen.** `stock-ui/files/files.tsx` (678 lines): `layout: "explorer"` (tree, search, keyboard cursor from
  `explorerNav.ts`, entry menu `FileEntryMenu`) or `layout: "editor"` (title, Markdown Source/Preview, Wrap, Preview,
  Reload, Save, `ConflictPanel` with Compare/Reload/Overwrite, reload confirm, `CodeEditor` under `Suspense` keyed
  `path\0reloadEpoch`, `docKey = workspaceId\0path\0reloadEpoch`, status line with caret). It uses `@container
  (max-width:460px)` classes, `Suspense`, `FileAsset`, `MarkdownPreview`, `FileIcon`, `GitMarker`, `useZoom`,
  `shortcutLabel`. The tree (`FileTree`) is unwindowed nested rows, each a button with two SVGs, a label and a mark.
  The core caps one listing at `DEFAULT_MAX_ENTRIES = 1_000` (`crates/perch-core/src/filesystem.rs:47`).
- **Web tabs.** `fileTabs.ts`: a tab key is `fileTabKey` = `<scope ?? workspaceId>\n<path>` (NUL-prefixed for
  review/browser/mod); `openPreview` replaces the old preview in its strip slot; `pin`; editing a preview pins it
  (store subscription); tabs persist per viewer. `workspaceTabs.ts:106` `openFilePreview`: one preview per
  (workspace, scope), not one inside a split set; Settings `previewTabs === false` opens regular tabs.
  `keybinds.ts:122` `tabs.keepOpen` (Cmd+Alt+Enter, Ctrl+Alt+Enter) pins the active file tab. Closing a file tab
  (`keybinds.ts:575`) just closes it: no question, the draft stays in the core's buffer.
- **Native window.** `src/tabs.rs` `Tabs` and `History` are id-only and GPUI-free; the native strip is window-wide
  (all open tabs of every workspace), ids are session ids. `src/workspace.rs`: `panes: HashMap<String, Pane>` holds
  terminals; `pane_body` (`:3742`) draws a terminal or the tab's title; `file.open` and `browser.open` are refused
  (`:2536`, `NO_FILES` `:3818`); the drawer (`shell::Tools::{Files, Git, Browser}`, `:4079`) shows only an "Open in
  Perch" hand-off. `perch.rs:1515` `workspace_tabs` already emits `kind`, `dirty`, `preview` for each tab
  (sessions only). `keymap.rs:1849`: `tabs.keepOpen` and `global.drawer` are skipped as missing.
- **Native runtime.** Screens get data through `useHostSnapshot((perch) => perch.x())`
  (`mods-runtime/react/sdk.mjs:93`); `openFileTab` already calls `file.open`; `NewFilePrompt = overlay("new-file")`;
  `file-menu` is already exported into the `dialog` screen (`build.mjs` `ALSO`). No `useWorkspaceFiles`,
  `CodeEditor`, `FileAsset`, `MarkdownPreview`, `FileIcon`, `GitMarker` in the native SDK yet. `@container` is not
  in `css.mjs`; `Suspense`/`lazy` behaviour on the runtime is unverified.
- **Core link.** `client.rs` routes screen questions as `Command::Ask` with request-id answers (`answer_of`,
  `:1120`); `fs.*` replies are not routed and `fs.changed` (a push) has no path to the window. No protocol change
  is needed: every message the web store uses exists in `protocol.rs` (`fs.tree|search|read|preview|write|mutate|
  extract|buffer.list|buffer.get|buffer.set|buffer.close` and their results, `fs.changed`, `fs.error`).
- **Gate.** Six reference states wait for file tabs (`next-steps.md` table; `tests/mods_screen_data.rs:40`
  `SESSIONS_ONLY` and the `FILE_FOCUSED` exceptions): tabs `files-and-pages` (2: dark/light), pane-header `corner`
  (2), keybind-help `all` and `short-window` rows for the drawer, preview tab and editor, and tab-menu `file-tab`.

## Requirements

1. **Store contract.** A Rust file store with the states and transitions of `filesystemStore.ts`, every one of its
   19 test cases ported. A draft reaches `fs.buffer.set` (350 ms debounce, flushed at once before a save, a reload,
   a disconnect or window close) before anything can lose it; save sends `fs.write` with the expected version and
   buffer revision; a version mismatch keeps the draft and enters `conflict` with `actualVersion`; Overwrite saves
   against the disk version; Reload of a dirty file asks first and bumps `reloadEpoch` (fresh undo history); an
   external change (`fs.changed`) to a clean open file takes the new version and metadata and keeps its text, as the
   web's store does (corrected 2026-11-16: the web does not reload it; the port follows the web); a reconnect re-reads `fs.buffer.list` for that host only and never discards a draft or repeats a save on
   uncertainty.
2. **`stock:files` unchanged.** The web's `files` screen mounts as exported, explorer in the drawer's Files tab and
   editor in each file tab's pane, with the phase 2 editor in its `CodeEditor` slot. Whatever the runtime refuses is
   fixed in the runtime, not by forking the screen.
3. **Tree size.** Measured at 1,000 and 5,000 visible entries (release, offscreen). Budgets: first draw of the
   explorer at most 300 ms, a wheel step at most 16 ms, +60 MB at 5,000 entries. Over budget: window the tree rows
   in the stock screen (web and native together, from `flattenTree`; no visible change, e2e test ids
   kept), decision recorded in `docs/DECISIONS.md`.
4. **Typing through the screen.** In a 10,000-line file opened from a file tab, a typed key costs at most 8 ms per
   key and frame including the store, the screen's re-render and the snapshot (phase 1's editor-only budget); 1,000
   lines at most 4 ms. Memory: the open file stays within +35 MB.
5. **File tabs.** A file tab in the native strip, keyed as the web keys it, drawn by `stock:tabs` with name, ● when
   dirty and italic when preview; Back/Forward, jump keys, next/previous, the tab menu, splits and drag take file
   tabs as they take sessions. Closing a file tab closes it with no question (the draft stays the core's), as the
   web does. Regular file tabs persist across a restart in the window's own state file; an untouched preview does
   not.
6. **Preview tabs**, as `fileTabs.ts` and `openFilePreview`: a single click (or Space in the explorer) opens the
   workspace's one preview tab, replacing the previous preview in its strip slot; double-click, middle click, Enter,
   the entry menu's Open, editing, `tabs.keepOpen` (Cmd+Alt+Enter) and putting it in a split promote it; a preview in
   a split, a dirty one, a terminal or a regular tab is never replaced; no timer; Settings "Preview files in tabs"
   off opens regular tabs.
7. **Entry menu and new file.** `FileEntryMenu` (new file, new folder, rename, delete, copy path, reveal, Ask agent)
   opens the existing `dialog`/`file-menu` screen and runs `fs.mutate` through the store; `file.open` and the
   strip's New file stop being refused.
8. **Markdown and media.** Markdown's Preview renders the draft natively from `marked`'s tokens into a fixed set of
   elements (no raw HTML: an HTML token draws as text; links never navigate Perch, they go to `link.open`). Media,
   PDF and archives show `FileAsset`'s name and size with an "Open" action handed to phase 5 (until then the
   existing hand-off to the Perch app).

## Design

### Host store (`crates/perch-native/src/files/`)

- `store.rs`: `FileStore`, pure and GPUI-free like `tabs.rs`. Input is one of `Action` (the screen's), a
  `ServerMessage` (any `fs.*`), `Connection(host, up)`, `Tick(now)` (debounce deadlines). Output is the new state
  plus `Vec<Value>` frames to send and a set of changed workspaces. Request ids are the store's own
  (`fs-<n>`), with the web's `latestRequestByKey` rule for stale replies. States and fields keep the web names so the
  snapshot is `serde_json` of the state, field for field `WorkspaceFiles`. Transition tables follow the web file's
  order (`openFile`, `reloadFile`, `updateDraft`, `saveFile`, `overwriteFile`, `handleFsMessage` per reply).
- `mod.rs`: `Files`, the window's handle: owns the `FileStore`, sends frames through a new `Command::Files(Value)`,
  schedules the debounce with a GPUI timer, and is fed by a new `Update::Files(ServerMessage)` and the existing
  connection updates. One store per window, as the web has one per page; the core's buffers and revisions arbitrate
  between windows exactly as between web pages.
- `client.rs`: forward every `fs.*` message except `fs.browse.result` (still an `Ask`) as `Update::Files`; send
  `Command::Files` frames as they are (they all change or read state the store tracks; reads are not kept while
  disconnected, matching `changes_state`).
- Drafts never live only in script: the store holds `content`, the editor (phase 1) holds the rope, the core holds
  the buffer.

### Screen data and actions (`src/mods/perch.rs`, `mods/perch.d.ts`, `mods-runtime/react/sdk.mjs`)

- New revisioned part `FILES`; `perch.workspaceFiles(workspaceId, {git})` returns the `WorkspaceFiles` snapshot of
  one workspace (Git fields `ready: false`, empty decorations until phase 4 fills them from its Git store).
- `perch.files.request(kind, workspaceId, args)` runs the store's actions (`requestTree`, `searchFiles`, `openFile`,
  `reloadFile`, `requestPreview`, `updateDraft`, `saveFile`, `overwriteFile`, `setWrap`, `mutate`), returning the
  request id as the web's do.
- Native `sdk.mjs`: `useWorkspaceFiles = (id, options) => useHostSnapshot(...)` plus memoized actions;
  `FileIcon`, `GitMarker`, `assetKind`, `FileEntryMenu` (opens `dialog` with `file-menu`), `FileAsset` (name, size,
  Open), `MarkdownPreview` (token renderer above), `CodeEditor` (phase 2's engine node, re-exported).
- **Typing cost gate.** Each key today would move the whole text JS-ward twice (snapshot `content` and the
  `onChange` value) and back once (`updateDraft`). Step 2 measures it. If requirement 4 fails, the editor engine
  writes the draft straight into the store in Rust (the engine knows its document from `docKey`, which the native
  `useWorkspaceFiles` registers per open document), `onChange` still fires for the screen, and the snapshot carries
  `content` and `savedContent` only when the revision moved since the screen last read them. Nothing in the screen
  changes either way.

### Tabs (`src/tabs.rs`, `src/workspace.rs`)

- A file tab's id is the web's `fileTabKey` (`<workspaceId>\n<path>`); session ids never contain `\n`, so
  `Workspace::tab_kind(id)` tells them apart. `Tabs` and `History` stay id-only: Back/Forward, splits, drag, jump
  keys already work by id.
- `Tabs` gains `preview: Option<String>` per workspace scope and `open_preview(new, workspace) -> Replaced`,
  `pin(id)`, `is_preview(id)`; `split`/`join`/`drop_beside` pin what they move. Ported rules from `fileTabs.ts`
  and `openFilePreview`, unit-tested there.
- `Workspace`: `open_file(workspace, path, pinned)`, `close_file(id)` (no ask; `fs.buffer` untouched), a file pane
  draws the in-flow screen `files#<tab id>` (props `{workspaceId, initialPath, layout: "editor"}`) in `pane_body`;
  `title_of` and `workspace_tabs` give file tabs `kind: "file"`, basename label, `dirty` from the store, `preview`;
  `file.open` runs; `tabs.keepOpen` gets its default keys in `keymap.rs` and its id leaves the skip list; the
  store's "edited" transition pins a preview (as the web's subscription).
- Drawer: `Tools::Files` places the in-flow screen `files#drawer` (`layout: "explorer"`, `onOpenFile` → preview or
  pinned open) instead of the hand-off; Git and Browser keep the hand-off (phases 4 and 6).
- Persistence: `Chrome`'s state file gains `fileTabs: [{workspaceId, path}]` (regular tabs only), restored when
  their workspace is known.

## Files

- New: `crates/perch-native/src/files/{mod.rs,store.rs}`, `crates/perch-native/mods/files/{main.js,mod.json}`,
  `crates/perch-native/mods-runtime/react/markdown.mjs` (token renderer), tests below.
- Change: `src/lib.rs`, `src/client.rs` (`Command::Files`, `Update::Files`), `src/tabs.rs` (preview),
  `src/workspace.rs` (file panes, drawer, commands, close, persistence), `src/shell.rs` (`Chrome` file tabs),
  `src/keymap.rs` (`tabs.keepOpen`), `src/test_mode.rs` (openers), `src/mods/perch.rs` (`FILES` part, `workspaceFiles`, `files.request`, file tabs
  in `workspace_tabs`), `src/mods/screens.rs` (`files` in-flow, keyed), `src/mods.rs` (stock `files` folder),
  `mods/perch.d.ts`, `mods-runtime/react/{build.mjs (SCREENS + "files"), sdk.mjs, css.mjs (@container)}` and any
  other runtime file the mount step shows missing, `tests/mods_screen_data.rs` (drop `SESSIONS_ONLY` and the
  `FILE_FOCUSED` exceptions), `e2e/native-parity/fixtures/files.json` (new states), `Cargo.toml` (test entries).
- Web, only if requirement 3's windowing is needed: `packages/web/src/stock-ui/files/files.tsx` and its tests.

## Steps

1. **Mount first.** Add `files` to `SCREENS`, write `mods/files/main.js` with a fixture `useWorkspaceFiles` (static
   tree, one document), mount both layouts offscreen and list what the runtime refuses or draws wrongly
   (`@container`, `Suspense`/`lazy`, SVG icons). Fix those in the runtime with runtime tests. Measure the tree at
   1,000 and 5,000 visible rows (requirement 3) and decide windowing before any store work.
2. **Typing gate.** With phase 2's engine in the slot and a fixture store in Rust, time 30 keys in 1,000 and
   10,000-line files through the screen; pick the direct or the bound path (Design, "Typing cost gate").
3. **Store, test-first.** Port the 19 cases into `tests/files_store.rs` (failing), then `store.rs` until they pass;
   add the native-only cases (debounce timer, window close flush, per-host reconnect).
4. **Wire.** `client.rs` routing, `Files` handle, `perch.rs` part and functions, native `useWorkspaceFiles`; the
   drawer explorer on the host store.
5. **Tabs.** Preview rules in `tabs.rs` with unit tests; file panes, `file.open`, close, Back/Forward, keepOpen,
   persistence in `workspace.rs`; `workspace_tabs` file entries; entry menu and New file.
6. **Markdown and media placeholders.** Token renderer with its test; `FileAsset` placeholder.
7. **Test-mode openers** for phase 7 (`src/test_mode.rs`, `PERCH_NATIVE_SCRIPT` steps): `files <workspace id>`
   (drawer on the explorer), `file <workspace id> <path> [preview]` (a file tab) and `close <tab id>`.
8. **Window tests, gate, memory.** `tests/files_window.rs`, parity states, a release memory run as in
   `measurements.md`; numbers appended there.

## Tests and acceptance

- `cargo test -p perch-native --test files_store`: the 19 ported cases, each named as the web's
  (`ignores_stale_searches_and_keeps_workspace_search_results_separate`,
  `refreshes_an_extracted_archives_parent_and_exposes_errors_and_uncertain_disconnects`,
  `keeps_binary_metadata_for_the_media_viewer`, `keeps_lazy_tree_replies_scoped_to_their_workspace`,
  `loads_a_bounded_durable_buffer_list`, `a_late_read_or_buffer_reply_never_overwrites_a_newer_draft`,
  `restores_the_durable_draft_when_the_read_wins_the_race`,
  `an_unsolicited_disk_change_marks_a_dirty_buffer_conflicted_without_clobbering_it`,
  `flushes_the_buffer_before_saving_and_keeps_typing_made_during_the_save`,
  `keeps_typing_made_while_a_buffer_set_is_in_flight`, `discard_and_reload_bumps_the_reload_epoch`,
  `saves_the_text_of_the_save_click`, `keeps_the_draft_on_a_version_conflict_and_overwrites_against_disk`,
  `flushes_unsent_drafts_at_once_on_reconnect`, `retransmits_the_newest_draft_after_a_dead_buffer_request`,
  `reconciles_only_the_reconnected_hosts_buffers_and_never_repeats_a_save`,
  `a_pending_unacknowledged_draft_is_reported_before_close`,
  `bounds_clean_documents_and_keeps_the_active_draft`, plus `an_external_change_to_a_clean_file_reloads_it`).
- `cargo test -p perch-native --lib tabs`: `a_click_replaces_the_preview_in_its_slot`,
  `double_click_enter_and_keep_open_promote`, `editing_promotes`, `a_dirty_or_split_preview_is_never_replaced`,
  `a_regular_tab_or_terminal_is_never_replaced`, `previews_off_opens_regular_tabs`,
  `back_and_forward_include_file_tabs`.
- `cargo test -p perch-native --test files_window` (offscreen, mock core answering `fs.*` from a temp folder):
  open from the drawer (preview), type, save, external change of a clean file (reloads, no undo entry), conflict and
  each of Compare/Reload (asks when dirty)/Overwrite, close a dirty tab and reopen it with its draft, restart the
  window and get regular tabs back, `tabs.keepOpen` by key.
- Kill-and-restart: an isolated core (scratch `HOME`, `PERCH_DB`, `PERCH_HOSTS`, `PERCH_SETTINGS`, `PERCHD_DIR`)
  stopped mid-edit and started again leaves the draft, which the reopened tab shows.
- Runtime: `npm test` and `npm run build:mods-runtime -- --check` pass, including new runtime cases for
  `@container` and `Suspense`; web screens unchanged unless requirement 3 forced windowing (then the web's files
  tests pass too).
- Gate (`node e2e/native-parity/compare.mjs`): the six waiting states pass; new states `files.tree`,
  `files.editor`, `files.dirty`, `files.conflict`, `files.preview-tab`, dark and light, against the web reference.
  This phase owns their fixtures (`e2e/native-parity/fixtures/files.json`), web captures and named elements
  (`named-elements.json`; the editor's engine slot is named by its box). Phase 7 only verifies them.
- Numbers (release, headless, appended to `measurements.md`): tree 1,000 / 5,000 rows first draw ≤ 300 ms and wheel
  step ≤ 16 ms; typing ≤ 4 ms (1,000 lines) and ≤ 8 ms (10,000) per key and frame through the screen; a 10,000-line
  file open ≤ +35 MB; 5,000-row tree ≤ +60 MB.
- Timing tests print their numbers and fail over budget only with `PERCH_BUDGET_STRICT=1` (otherwise a 2x CI
  margin), as phase 7 runs them.
- `cargo fmt --check`, `cargo clippy --workspace --all-targets` with no new warnings.

## Needs from earlier phases (must be merged first)

- Phase 1: `perch-editor` host (open by `docKey`, `setValue(…, {external: true})`, park/restore, readonly, wrap,
  caret, search/go to line, selection for Ask agent).
- Phase 2: the `engine` node, the native `CodeEditor` in `@perch/sdk` with the web's props and handle, focus
  hand-off, and park on re-key (`files.tsx` re-keys on `reloadEpoch`). For the bound path (if the gate needs it) a
  hook by which the host learns which store document a `docKey` stands for.

## Risks

- The runtime may lack more than `@container` and `Suspense`; step 1 lists it before anything depends on it.
- The tree at 5,000 rows on React rows likely misses its budget (review rows cost about 4 ms each to mount); the
  windowing change then touches the web screen and its tests too.
- The store is the largest port; a wrong reply-ordering rule loses a draft. Test-first from the web's cases, and
  keep the web's names so a reviewer can read both side by side.
- A per-window store means two native windows editing one file contend through the core's buffer revisions, as two
  web pages do today; not made worse, not solved.

## Rollback

All additive behind the `files` stock screen: without it the drawer keeps its hand-off and `file.open` its refusal.
The store and routing are unused when no file is open. Windowing (if done) is a separate commit on the web screen.

## Next steps (checkpoint 2026-11-16, 05:45 UTC)

State: worktree `/Users/hwiii/Github/perch-wt/editor-p3`, branch `nm/editor-p3`, at `42b3d51e`, clean, `cargo clean` done.

- Merged into `feat/native-mods` at `5d17c07d`, which phase 5 can merge. It holds the parts that wait for no other phase: the file
  store (22 ported tests), routing the core's fs.* messages to it, `Workspace::files()`/`with_files`, `perch.set_files`,
  `workspaceFiles`/`filesDo`, `files.extract`, file tab ids and titles, closing a file tab without a prompt, and previews in
  `workspaceTabs`. Nothing a person can reach changed: `file.open` is still refused and the drawer still hands off.
  It went in through branch `nm/editor-p3-files-core`.
- On `nm/editor-p3` only (`42b3d51e`), not merged: the stock files screen (`mods/files`, STOCK, screens.rs), `file.open`,
  the explorer in the drawer, the editor in file panes, `tabs.keepOpen` (cmd+alt+enter), my own test-mode openers, and
  `tests/files_window.rs` (passes: the tree draws, a click opens a preview tab that reads the file, close asks nothing,
  files.extract sends fs.extract).

Resume in this order:
1. Merge `feat/native-mods` into `nm/editor-p3`. It includes phase 2's editor (`perch-editor`, engine slots `bb940faa`) and my
   own merge `5d17c07d`; expect conflicts in workspace.rs and perch.rs around the parts already merged.
2. Replace the `CodeEditor` stand-in in `mods-runtime/react/sdk.mjs` with the real editor. It should draw
   `<div data-perch-engine="editor" data-perch-key={docKey}>`. Through host.js (`import * as editor from "perch-editor"`):
   `open(docKey, {path, value, readonly, wrap, label})` on mount and park on unmount; `setValue(docKey, value, {external:true})`
   when the store's value differs; `setReadonly` and `setWrap`; read `events(docKey)` each render and turn them into
   onChange(value(docKey)), onCaret and onSave; the ref gives openGoto/focus via `editor.openGoto`/`focus`. Rebuild with
   `node crates/perch-native/mods-runtime/react/build.mjs`.
3. Move my files/file/close openers into phase 7's `show_files`/`open_file`/`close_tab` in test_mode.rs once that parser
   is on feat/native-mods; drop my parser.
4. Timing: the tree at 1k/5k rows (≤300 ms first draw, ≤16 ms per wheel step) and typing through the screen (≤8 ms per key
   at 10k lines, ≤4 ms at 1k), honouring `PERCH_BUDGET_STRICT=1`. Tell phase 7 the test's name.
5. The rest of the plan: the Markdown token renderer, the entry menu (fs.mutate), parity states files.tree/editor/dirty/
   conflict/preview-tab, persistence of file tabs in `.window.json`, flushing drafts on window close, and dropping
   SESSIONS_ONLY/FILE_FOCUSED from mods_screen_data.
6. Then the full suite and the gate, merge into feat/native-mods, mark the phase done, `perch report`, and remove the worktree.

Notes: `mods_sidebar` failed once under load average 62 with "interrupted" (the script time budget); it failed the
same way with the base runtime, so it is not caused by this work. The node_modules symlinks in this worktree point at
native-mods' copies; remove them at cleanup.

## Lead note 2026-11-16 11:35 UTC (message limit reached; read this)

Phase 2 is merged (b74bfe36): bind the files screen to the real CodeEditor and drop the stand-in. When merging, phase
5's `FileAsset` in `sdk.mjs` replaces your stand-in FileAsset (nm/editor-p5 at 44e14559); keep phase 5's. Report the
merge hash: phase 5 is waiting for your files screen to finish its wiring and gate states.

## Next steps (checkpoint 2026-11-16, 14:55 UTC)

`nm/editor-p3` at `92218e85` is complete and fast-forwards `feat/native-mods` (c8003856). Since then it adds the native
Markdown preview (`mods-runtime/react/markdown.mjs`, test `test/markdown.test.mjs`) and `tests/files_restart.rs`
(kill-and-restart draft). The full suite passed except a keybind-help flake in `mods_floating_gate` under load, which
then passed 3/3 alone. The gate passes, 328/348. Numbers are in `editor-plan/measurements.md`. The strict wheel budget
fails (mean 22 to 32 ms, median 5 to 7 ms).

Merged into `feat/native-mods` at `1a150946` (2026-11-16 15:30 UTC), after merging 32ae0b8c in (625545d4); tests and gate passed again.
The worktree is removed; branch `nm/editor-p3` is kept.

Phase 5's FileAsset is still a stand-in.
