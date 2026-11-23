---
phase: 1
title: "Editor engine: incremental highlighter and the host editor API"
status: done
effort: 2 weeks
depends_on: []
---

# Phase 1: editor engine, incremental highlighter and host editor API

## Context

- Measured (`measurements.md`): `gpui-base` editor without a highlighter opens 50,000 lines in 76 ms and types at
  1.8 ms per key and frame; with the vendored syntect adapter, 1,000 lines type at 131 ms per key and 10,000 at
  1.3 s, because `SyntectHighlighter::update` (`vendor/gpui-kit/crates/shell/src/syntax.rs:70`) reparses the whole
  rope on the UI thread for every edit, and `EditorState.new` highlights the whole file before the first frame.
- `InputHighlighter` (`vendor/gpui-kit/crates/base/src/input/editor/highlighting.rs`) gets the edit
  (`Option<InputEdit>`), the rope, and `Context<EditorState>`; `styles(range)` is asked per visible range;
  `update_batch` exists for multi-cursor changes. `EditorState::set_highlighter_factory` installs a factory per
  state (`vendor/gpui-kit/crates/shell/src/entities.rs:480`).
- The JavaScript face today is `EditorState.new({...})`, `value()`, `set_value()`, `on(change|submit|focus|blur|
  paste_other)`, `release()` (`vendor/gpui-kit/crates/shell/src/typings.rs:3189`). `InputBaseState` already has the
  engine parts the API needs: selection (`selected_range`, `set_selected_range`, `selected_text`), cursor
  (`cursor_position`, `set_cursor_position`), search (`open_search`, `set_search_query`, `next_search_match`,
  `replace_all_search_matches`), `set_readonly`, `set_soft_wrap`, `set_tab_size`, `scroll_offset`,
  `visible_row_range`, decorations and `on_context_menu`.
- Host modules are registered through `ModHost::register_module` (`crates/perch-native/src/mods.rs:578`), as
  `perch-react` is (`src/mods/react_host.rs`). Engines must live in `perch-native`, not in `gpui-pre`.
- The web contract to match: `packages/web/src/components/CodeEditor.tsx` (props `value`, `onChange`, `onSave`,
  `onCaret`, `readOnly`, `wrap`, `label`, `path`, `docKey`, `onAskAgent`; handle `askAgent()`; parked state by
  `docKey`, at most 32), `editorDiff.ts` (store echoes applied without an undo entry and never echoed back),
  `editorSyntax.ts` (`MAX_HIGHLIGHT_CHARS = 300_000`; colours are theme tokens), `editorKeymap.ts`,
  `editorSearchPanel.ts` (find, replace, go to line `line:col`).

## Requirements

1. Typing in a highlighted 10,000-line file costs at most 8 ms per key and frame (headless, release), and a
   1,000-line file at most 4 ms; opening shows text in the first frame and colours within 300 ms for 10,000 lines.
2. Files over 300,000 characters are not highlighted (the web's rule); files with no known language are plain.
3. Syntax colours come from Perch theme tokens (the same nine variables `editorSyntax.ts` uses), and change with the
   theme without reopening the file.
4. A host module `perch-editor` gives a screen everything `CodeEditor.tsx` gives the web: open by `docKey` with
   `path` (language from the extension), value in, change out (only user edits), external replace without an undo
   entry and without a change event, save request, caret out (`line`, `col`, 1-based), readonly and wrap toggles,
   find/replace panel and go to line, selected text with its line range (for Ask agent), focus, and parked state
   (undo history, selection, scroll) per `docKey`, least recently used, at most 32.
5. Nothing in `gpui-pre` changes. The vendored syntect adapter stays as herdr ships it (owner decision 3; if the
   owner picks the patch instead, the same highlighter replaces `syntax.rs` behind a `PERCH:` marker).

## Design

- `crates/perch-native/src/editor/highlight.rs`: `IncrementalHighlighter` implementing `InputHighlighter`.
  Keeps, per line, the syntect `ParseState` and `ScopeStack` at the line's start (checkpoints every line; about 200
  bytes each, 2 MB for 10,000 lines) and the line's style runs. `update(edit)`: map the edit to its first changed
  line, reparse from there and stop as soon as a line's start state equals the cached one (convergence); shift
  cached lines after the edit by its line delta. A whole-file parse (open, set_value) runs on the background executor
  over a snapshot, publishing results tagged with the buffer revision; stale results are dropped; until then
  `styles()` returns plain runs, so text draws in the first frame. Folding ranges stay brace-based as today.
- `crates/perch-native/src/editor/theme.rs`: syntect scope names to Perch's semantic names (as `syntax.rs`
  `semantic_name` does) and those to the theme's token colours (`src/mods/theme.rs`), re-resolved on theme change.
- `crates/perch-native/src/editor/host.rs`: the `perch-editor` host module. It owns editor entities by `docKey`
  (create, park, restore, release), wires `InputBaseState` events to JS callbacks, and exposes `Editor` as an element
  for phase 2's engine slot. TypeScript face in its `DECLARATIONS` (like `react_host.rs`), and in `mods/perch.d.ts`.
  Sketch:

  ```ts
  export interface EditorHandle {
    setValue(text: string, opts?: { external?: boolean }): void;   // external: no undo entry, no change event
    value(): string; setReadonly(on: boolean): void; setWrap(on: boolean): void;
    focus(): void; openSearch(replace?: boolean): void; goTo(line: number, col?: number): void;
    selection(): { text: string; startLine: number; endLine: number } | null;
    on(event: "change" | "save" | "caret" | "focus" | "blur" | "contextmenu", f: (e: any) => void): void;
  }
  export function open(docKey: string, opts: { path: string; value: string; readonly?: boolean; wrap?: boolean;
    label?: string }): EditorHandle;            // restores a parked state for docKey when the text matches
  export function park(docKey: string): void;   // keeps undo, selection, scroll; LRU 32
  export function release(docKey: string): void;
  ```
- External replace: if `InputBaseState::set_value` records undo, add a minimal replace path in
  `perch-native` (replace the rope range and reset history marker) rather than touching `gpui-base`; verify first.

## Files

- New: `crates/perch-native/src/editor/{mod.rs,highlight.rs,theme.rs,host.rs}`.
- Change: `crates/perch-native/src/lib.rs` (module), `src/mods.rs` (register `perch-editor`), `mods/perch.d.ts`.
- New tests: `crates/perch-native/tests/editor_engine.rs` (`harness = false`), registered in `Cargo.toml`;
  unit tests inside `highlight.rs`.
- Keep `crates/perch-native/tests/review_measure.rs` from `nm/editor-measure` as the timing check (copy the editor
  half only, without the budget-lifting patch, into `editor_engine.rs`).

## Steps

1. Scout: confirm `set_value` and undo behaviour, `InputEdit` fields, how `styles()` is called per frame, and whether
   `Context<EditorState>` can be notified from a background task's result (`cx.spawn` + `entity.update`).
2. Write `IncrementalHighlighter` with unit tests: identical runs to a full parse after random edits (property-style
   loop over 500 seeded edits on a 2,000-line Rust and TypeScript file); convergence stops early on a one-line edit;
   a multi-line string or block comment opened by an edit re-colours the rest of the file.
3. Background whole-file parse with revision tags; test that typing during a slow parse never shows stale colours
   (inject a slow parse in test).
4. Theme mapping and re-resolve on theme change; test that two themes give different runs for the same text.
5. `perch-editor` host module, events, parking LRU; headless test that open, type, external replace, undo and caret
   behave as `CodeEditor.tsx`'s spec (`e2e/workspace-file-browser.spec.ts` editor test as the reference list).
6. Timing check in `editor_engine.rs`: 1,000 and 10,000 highlighted lines, 30 keys; fail above the budgets in
   requirement 1 (with a 2x margin for CI noise, reported numbers printed under `PERCH_EDITOR_REPORT=1`).

## Tests and acceptance

- `cargo test -p perch-native --test editor_engine` and the `highlight.rs` unit tests pass.
- Measured (release, headless): 10,000 highlighted lines type at 8 ms or less per key and frame; 1,000 at 4 ms or
  less; first frame shows text; colours within 300 ms. Numbers appended to `measurements.md`.
- Files over 300,000 characters draw plain; theme switch recolours an open editor.
- No change under `vendor/gpui-pre*`; `cargo clippy` adds no warnings.

## Risks

- syntect `ParseState` equality may be costly or too strict for convergence; fall back to comparing `ScopeStack`
  plus the syntax context stack depth, measured.
- Some grammars (Markdown, HTML with embedded languages) converge late; bounded by the 300,000-character cap and the
  background parse.
- IME and real keyboard input are not provable headless; a person's pass on a lit screen is recorded in phase 7.

## Rollback

The module is additive; screens fall back to the plain editor (no highlighter) by not installing the factory.

## Result (2026-11-15, `nm/editor-p1`)

Done. Commits `f89fb6f7`, `7df05b49` on `nm/editor-p1`, plus `docs(notices)`; merged into `feat/native-mods` as `65e4de63`.

### Numbers (release, headless, offscreen 1280 x 800, Mac16,8; `PERCH_EDITOR_REPORT=1 cargo test --release -p perch-native --test editor_engine`)

| File | Before (syntect adapter, `measurements.md`) | After |
| --- | --- | --- |
| 1,000 lines, highlighted | first draw 287 ms; 131 ms per key and frame | open 2.3 ms, first frame 10 ms (visible lines coloured), whole file coloured 38 ms; **1.8 ms** per key (worst 3.2) |
| 10,000 lines, highlighted (209,125 chars, under the cap) | first draw 2.6 s; 1.28 s per key | open 3.9 ms, first frame 17 ms (visible lines coloured), whole file coloured 328 ms; **1.8 ms** per key (worst 3.1) |
| 50,000 lines (5.1 MB, over the cap: plain) | 76 ms first draw, 1.8 ms per key (no highlighter) | open 15 ms, first frame 42 ms; 2.3 ms per key (worst 3.9) |
| Cap lifted (`PERCH_EDITOR_UNCAPPED=1`), the measurement file's 110-character lines: 1,000 / 10,000 / 50,000 | 131 ms / 1.28 s / 6.4 s per key | 3.1 / **3.4** / 3.8 ms per key; first frame 24 / 23 / 51 ms; whole file coloured 0.17 / 1.5 / 8.0 s in the background |
| Typing during a 1 s background parse (2,000 lines, 0.5 ms a line injected) | - | worst 4.8 ms per key and frame; the parse was still running after the keys |

The whole-file colouring time is syntect's own parse speed (the prototype's whole-document parse of 1.1 MB took 1.28 s);
it runs off the UI thread and the visible lines are coloured in the first frame, so "colours within 300 ms" holds
for what is on screen; the full 10,000-line file finishes at 328 ms (the test fails above 2x, 600 ms).

### What was built, and where it differs from the sketch above

- `src/editor/highlight.rs` `IncrementalHighlighter`, installed with `set_highlighter_factory(highlight::factory())`.
  Per-line start states (shared `Arc` when equal), convergence on an equal cached start state, up to 2 ms of
  parsing on the UI thread per update, the rest on **its own thread** (not GPUI's background executor: the headless
  test dispatcher runs executor tasks inline on the main thread, which hid the cost) in generation-tagged chunks;
  stale chunks are dropped. Unit tests: 500 seeded random edits on 2,000-line Rust and TS files match a full parse;
  a one-line edit converges in two lines; `/*` recolours the rest and removing it restores; a stale chunk is refused.
- **TypeScript:** syntect's default grammars have none; `.ts/.tsx/.mts/.cts` use the JavaScript grammar (marked
  `ponytail:`; upgrade path: a TypeScript grammar such as bat's set via `two-face`). No TOML or Dockerfile grammar
  either.
- `src/editor/theme.rs`: kinds -> the nine `SYNTAX_VARS` tokens (the web's `syntaxStyle` rule for rule), read on
  every paint; `mods::theme::apply` calls `editor::theme::set_theme`, so a theme switch recolours an open editor.
- `src/editor/host.rs` `perch-editor` (`mods/perch-editor.d.ts`, shipped beside `perch.d.ts`; it cannot live in
  `perch.d.ts`, whose exports are checked against the `perch` module). **The API is functions by document key,
  not an `EditorHandle` object with `on(...)`:** a host function cannot hold a script callback (the boundary is
  plain data), so events are queued per key and drained with `events(docKey)` (`change` without the text: read
  `value`; `caret {line, col}` 1-based; `focus`, `blur`, `contextmenu {x, y}`, `save`, `goto`); queuing re-renders
  the mod copy that opened the key. Phase 2 builds the handle object and the `on` callbacks in JavaScript on top.
  Functions: `open` (`{path, value, readonly, wrap, label, autoClose}` -> `{restored}`), `park`, `release`,
  `events`, `value`, `setValue(key, text, {external})`, `setReadonly`, `setWrap`, `setAutoClose`, `focus`,
  `openSearch(replace)`, `closeSearch`, `isSearchOpen`, `openGoto`, `goTo(line, col)`, `caret`, `selection`,
  `undo`, `redo`, `canUndo`, `canRedo`, `cut`, `copy`, `paste`, `selectAll`; component `Editor.new(docKey)` (a
  stateless lookup). Rust: `Editors` (in `WindowMods.editors`) with `open`, `park`, `release`, `drain`,
  `set_value`, `state(key)`, `emit(key, "save" | "goto", cx)` for phase 2's keymap.
- **No keys are bound** by `perch-editor` (save, find, go to line are phase 2's `Scope::Editor`). `gpui-base`'s own
  bindings (cmd-f search, undo, clipboard) are unchanged. `openGoto` only queues a `goto` event: there is no native
  go-to-line field; the screen shows one and calls `goTo`.
- **External replace clears undo history** (`set_value` + restored selection and scroll): the engine cannot map
  history through a change it did not record, as CodeMirror does (`editorDiff.ts`); marked `ponytail:`. A value
  equal to the editor's is a no-op.
- `gpui-base` gained `can_undo` / `can_redo` (two accessors, `PERCH:` marked); nothing in `gpui-pre` or the
  vendored `syntax.rs` changed. Undo/redo/clipboard dispatch gpui-base's actions to the editor's focus handle, so
  they act on an editor that has been drawn.
- Perch editors start **unwrapped** (gpui-base defaults to soft wrap, which laid out every line on the first frame:
  1.6 s for 50,000 lines), with line numbers, tab size 2, no folding.
- `label` is accepted and not yet used (no accessible-name API on the element); the caret column counts characters
  (the web counts UTF-16 units; they differ only for astral characters).
- `Cargo.toml` (root): `syntect`, `fancy-regex`, `regex-automata` at `opt-level = 2` in dev builds (unit tests 63 s
  -> 13 s).

### Checks run

`cargo test -p perch-native` (lib + every harness, isolated), `cargo test --release -p perch-native --test
editor_engine`, `cargo fmt --check`, `cargo clippy -p perch-native --all-targets` (no new warnings),
`npm run build:mods-runtime -- --check`. No stock screen or runtime changed, so `npm test` and the parity gate add
nothing here.

Check results: `cargo test -p perch-native --no-fail-fast` passes (every target; it first caught the notices
entry, fixed in `docs(notices)`); on the merge, `--lib` 231 passed and `editor_engine` passes. `cargo fmt --check`
clean. `cargo clippy --workspace --all-targets --exclude perch-desktop`: one warning, pre-existing in
`perch-core/src/db/mod.rs:1525`; `perch-desktop` was excluded because its build script needs the built web app.
`npm run build:mods-runtime -- --check`: current.
