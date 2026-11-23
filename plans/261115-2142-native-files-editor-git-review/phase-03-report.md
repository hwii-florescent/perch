# Files screen: done

The native files screen is merged into `feat/native-mods` at `1a150946`. It came in from `nm/editor-p3`, after
`32ae0b8c` was merged into the branch (`625545d4`). Earlier merges: `5d17c07d`, `06ab2b19`, `c8003856`.

What landed:
- the host file store, the stock files screen and file and preview tabs;
- file tabs persist in `.window.json`, and drafts are flushed when a window closes and when the app quits;
- the entry menu and New file, through `fs.mutate`;
- the Markdown preview (`mods-runtime/react/markdown.mjs`), which draws the draft from marked's tokens with no raw
  HTML (shown as text), images as placeholders, and only http(s) links, opened through `link.open`;
- parity states for files.

The tests pass: lib/bins, `files_store` (23), `files_window`, `files_restart` (the draft survives the core being killed
and started again), `files_timing`, `mods_screen_data`, `mods_chrome_screens_window`, `browser_tabs_window`,
`editor_engine`, the four capture and gate tests, and the runtime JS tests (99). The gate passes 328/348.

Changes to shared code:
- `gpui.mjs`: the scroll handler now calls `cx.notify()`. Without it, phase 7's revision skip left a stale frame and
  `files_timing` failed about 1 run in 3.
- `css.mjs`: the UA font-size for buttons and inputs is 11px (it was 13.33).
- `workspaceFilesRevision` is removed, because `perch.revision` covers it.
- The launcher's file row opens the file menu (`mods_chrome_screens_window` was updated to match).

Timing (release, under load; full table in `editor-plan/measurements.md`):
- First draw of the tree is 206 to 297 ms against a budget of 300 ms. One strict run took 305 ms.
- Typing takes 2.2 to 3.9 ms per key at 1,000 lines and 4.2 to 6.0 ms at 10,000 lines; both are within budget.
- The wheel misses its 16 ms budget in strict mode. The mean step is 22 to 32 ms, but the median is 5 to 7 ms: the
  steps that bring new rows into view re-run the screen's script, and the slowest take up to 177 ms.
- Strict run: `PERCH_BUDGET_STRICT=1 cargo test --release -p perch-native --test files_timing`.

Gaps:
- The entry menu does not offer Open in Default App, Reveal, Ask agent, or new files outside the workspace.
- After a folder is created, the explorer only expands it through `p.onExpand`.
- A relative image in the Markdown preview is a placeholder, because there is no confined file route for it yet.
- `FileAsset` is still a stand-in until phase 5 merges.

Unrelated findings:
- `mods_floating_gate` keybind-help once failed under load with "render(cx) returned unchanged() before its first
  description". It then passed 3/3 alone.
- `mods_sidebar` occasionally fails with "interrupted" under load.
- clippy reports `collapsible_if` in `tests/workspace_window_size.rs:135`.
- `tests/mods_sidebar_actions.rs` is not cargo-fmt clean.

## Leftovers (merged at `7b76fcd9`, branch `nm/editor-p3b`)

- Back and Forward now move over file, review and browser tabs as well as sessions (`9da1ad11`; tested in
  `files_window`).
- The file menu offers Open in Default App and Reveal for a workspace on this computer, through `files.openDefault`
  and `files.reveal`. Both refuse a remote workspace and any path that leaves the workspace (tested; a valid path is
  not run in tests because it would open another app). On Linux, Reveal opens the containing folder.
- Ask agent stays hidden (`canAsk: false`). The native window has no Context Bridge dialog yet. The terminal's own
  Ask agent capture is also never shown, because nothing handles `AskAgentOffered`. A separate session ports the
  Context Bridge.
- A folder created through the menu expands its parent through the explorer's `onExpand`, and the store lists it
  again once the core confirms. This is the web's behaviour.
- File tabs persisting and drafts flushing on close or quit were already done and tested (`files_window`).
- Wheel: the tree keeps two spacers instead of a box per chunk. At 5,000 rows under heavy load, the mean step went
  from 31 to 21 ms and the first draw from 250 to 152 ms. The strict 16 ms step is a known miss, tied to the screen
  engine. The remaining cost of a step that adds a chunk is about 28 ms in describe and about 13 ms in the host spec;
  details are in `editor-plan/measurements.md`. Caching computed parts across sibling rows is handed to the
  screen-engine session.
- Relative Markdown images remain placeholders.

Checks: lib/bins, `files_window`, `files_timing`, `mods_screen_data`, `mods_chrome_screens_window`, the capture and
gate tests, `mods_sidebar`, runtime JS 99/99, web files tests 61/61. The gate passes 318 of 338 states; the other 20
are accepted. Note: vitest in a worktree whose node_modules are symlinks to another worktree needs
`server.fs.allow` for that path.
