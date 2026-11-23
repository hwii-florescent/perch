---
phase: 2
title: "Engine slots in the React runtime; the editor in stock:files' slot; typing rules"
status: pending
effort: 1.5 weeks
depends_on: [1]
---

# Phase 2: engine slots, the native `CodeEditor`, keys and typing rules

Scouted 2026-11-15 on `feat/native-mods` at `5bfd0a47` (worktree `perch-wt/editor-p2`, branch `nm/editor-p2`).
Phase 1 (`nm/editor-p1`) had no commits yet; everything below that names its API uses the sketch in
`phase-01-editor-engine-and-api.md` and is listed under "Needs from phase 1".

## Context (what the code does today)

- **The runtime draws host elements only.** `describe.mjs` (`describeElement`, about line 600) turns each committed
  host element into `div`, `text`, `svg`/`image` (an `<svg>` with `data-perch-image` is `image`), `input`, or `img`
  nodes; `gpui.mjs` `toGpui` builds one gpui-kit chain per node (`kit.div()`, `kit.image(src)`), and the only native
  element it places is `files.icon(...)`, which is `perch-react`'s host component `Icon.new(id, props)`
  (`mods/react-runtime/host.js:624`, Rust `src/mods/react_host.rs` `.component("Icon", ...)`). So the mechanism an
  engine needs already exists: a `HostModule::component(name, build)` (`vendor/gpui-kit/crates/shell/src/host_modules.rs:447`)
  is a stateless Rust builder called every frame with `(id, props)`, returning `AnyElement`. An engine's state lives
  in Rust by key; the builder only looks it up. Host modules are imported in `host.js` (hand-written) and handed to
  the runtime through `files`; `@perch/sdk` (`mods-runtime/react/sdk.mjs`) reaches Rust only through the `perch`
  host object (`host()`), which is how node tests fake it.
- **Keys.** `mods/react-runtime/screen.js` `Screen.render` wraps the whole drawn tree in
  `.track_focus(this.keys).on_key_down(...)` and sends every key it sees to the React tree as a DOM `keydown`
  (`handle.key(domKey(event))`), which also types into the focused emulated field. A native element inside that tree
  with its own focus handle is a descendant on GPUI's dispatch path, so keys it does not stop bubble into
  `handle.key` and would type into whatever React thinks is focused. Nothing guards that today.
- **Editor shortcuts are missing natively.** The web resolves nine editor-scoped ids per key from settings
  (`editorKeymap.ts` `runEditorShortcut`; defaults in `packages/web/src/keybinds.ts:171-179`: `editor.save`,
  `find`, `replace`, `replaceAlt`, `findNext`, `findPrevious`, `findNextAlt`, `findPreviousAlt`, `gotoLine`);
  `crates/perch-native/src/keymap.rs` has no `editor.*` ids and no editor scope.
- **Typing rules.** Web: `editorTyping.ts` (VS Code languageDefined pairs, `AUTO_CLOSE_BEFORE =
  "'\"\`;:.,=}])> \n\t"`, overtype and delete only for inserted closers, surround a selection, Enter indents after
  an opener and splits `{|}`, a typed `}` re-indents its line), tests `editorTyping.test.ts` (7 cases). Native
  `gpui-base` (read, not yet run): `auto_close_target` (`base/state.rs:1802`) closes only before whitespace or
  `LanguageConfig::auto_close_before` (default `;:.,=}])>`, configurable app-wide through the public
  `set_language_config`), not after a word character for quotes; **types over an existing closer it did not insert**
  (`skip_over_target`, line 1870: a non-generated closer is skipped over in code, only strings and comments refuse);
  **does not surround a selection** (pairing returns `None` for a non-empty selection); Enter after an opener and
  between a pair matches (`indent_of_next_line_at`, `enter`, `smart_indent`); **no re-indent when `}` is typed**
  (`decrease_indent_pattern` is only read on Enter). `set_auto_close(bool)` and `set_smart_indent(bool)` are public;
  the inserted-closer list (`AutoClosedPairs`) is crate-private.
- **Context menu.** The web's right-click menu is the stock screen `stock-ui/editor-menu/main.tsx` fed
  `EditorMenuProps` (`x, y, readOnly, canUndo, canRedo, hasSelection, onClose, actions: undo, redo, cut, copy,
  paste, selectAll, find, replace, gotoLine, askAgent?`) by `EditorContextMenu.tsx`.
- **Who places the editor.** `stock-ui/files/files.tsx:628-643` renders `<CodeEditor key={path\0epoch}
  docKey={workspace\0path\0epoch} ...>` inside `Suspense`. Mounting `stock:files` natively is phase 3; this phase
  makes `CodeEditor` from the native `@perch/sdk` behave as the web's so that line works unchanged, proven on a
  fixture screen that uses it exactly as `files.tsx` does.

## Requirements

1. **Engine node.** An element with `data-perch-engine="<engine>"` and `data-perch-key="<key>"` is described as
   `{ kind: "engine", id, engine, key, style }` (no children, no text; its box is laid out like a `div`). `toGpui`
   draws it as a `div` with its style holding `files.engine(engine, key)`. An unknown engine draws an empty box and is
   listed once in `unsupported`. Generic: phase 4 adds `"diff"` with one line in `host.js`.
2. **Native `CodeEditor`** in `sdk.mjs`, same props and handle as `perch-sdk.d.ts:1091-1110`: `value, onChange,
   onSave, onCaret, readOnly, wrap, label, path, docKey, onAskAgent, ref -> { openGoto, focus, askAgent }`.
   It renders the engine node (fills its box: `relative min-h-0 min-w-0 flex-1 h-full`) and drives the editor through
   `host().editor` (phase 1's `perch-editor`, passed in by `host.js`):
   - mount (`useLayoutEffect` on `docKey`): `open(docKey, { path, value, readonly, wrap, label })`, which restores a
     parked state when the text matches; unmount or a new `docKey`: `park(oldKey)`. Re-keying by path and reload
     epoch (as `files.tsx` does) therefore parks, never destroys; LRU 32 stays phase 1's.
   - `value` changes from the store: `setValue(value, { external: true })` only when it differs from `handle.value()`
     (no undo entry, no change event: `editorDiff.ts`'s contract).
   - events: `change -> onChange(text)`, `save -> onSave()`, `caret -> onCaret({ line, col })`,
     `contextmenu -> ` the stock editor menu (requirement 6); latest props read through a ref, so callbacks never
     go stale and handlers are registered once per `docKey`.
   - `readOnly`, `wrap` effects call `setReadonly`, `setWrap`. `label` is the element's accessible label.
3. **Keyboard ownership.** When the editor has GPUI focus, every key goes to it and the screen does not also send a
   DOM `keydown` (no double typing into an emulated field). The window's global shortcuts (`keymap.rs` `Scope::Any`,
   leader) keep running before it as today. Escape: closes the editor's find/go-to panel when one is open (stopped),
   else bubbles to its current owner unchanged. Tab indents (the web's `indentWithTab`). A press on the editor focuses
   it and makes the engine node React's `document.activeElement` (so `:focus-within` styles and `focusedHere` stay
   right); a press on any React field takes focus back. The in-flow `holdKeyboard` protocol counts an engine as the
   screen's own element.
4. **Editor shortcuts.** `keymap.rs` gets `Scope::Editor` and the nine ids with the web's defaults and titles,
   overridable from settings like every other id. They run only while the editor has focus, resolved per key (an
   override needs no rebuild); an empty binding disables; a global id bound to the same keys is not run by the editor;
   a key during IME composition is not a shortcut. `editor.save -> save` event; `find`, `replace(Alt)` open the
   panel; `findNext/Previous(Alt)` act only while it is open (and are swallowed when closed, as the web's handler
   returns true); `gotoLine` opens go-to-line.
5. **Typing rules match the web rule for rule**, fixed in `perch-native` before the engine, not in `gpui-base`:
   one JSON case table read by both `editorTyping.test.ts` and the native test.
6. **Context menu and Ask agent.** A right-click shows `stock:editor-menu` (the web's `EditorMenu`, as a React
   overlay at the press) with `EditorMenuProps` from the handle; every action closes it and refocuses the editor.
   `askAgent()` (handle and menu) calls `onAskAgent(text, startLine, endLine)` from `selection()`; nothing when there
   is no selection or no `onAskAgent`.
7. **Budgets.** The interceptor and the slot add at most 0.5 ms per typed key and frame over phase 1's measured
   numbers (10,000 highlighted lines, release, headless); re-rendering a screen around an editor runs no `open` and
   no `setValue` when nothing changed (counted in a test).

## Design

```text
 files.tsx <CodeEditor ...>            sdk.mjs CodeEditor                       host.js                 Rust (perch-native)
   key = path\0epoch  ───────────►  <div data-perch-engine="editor"   describe.mjs: kind "engine"
                                         data-perch-key={docKey}/>    gpui.mjs: div + files.engine() ─► Editor.new(docKey)
                                    effects: host().editor.open/park/  ─────────────────────────────►  editor/host.rs (phase 1)
                                       setValue/setReadonly/on(...)                                      + editor/keys.rs (this phase:
                                                                                                          shortcuts + typing, capture
                                                                                                          phase, before gpui-base)
```

- **Typing ownership: Perch owns pairing.** Turn `gpui-base`'s `auto_close` off for Perch editors and implement
  pairing in `editor/keys.rs` with its own inserted-closer list (the engine's is crate-private): open a pair (VS Code's
  `before` set, quotes not after a word character or an escape, per-language pairs: brackets everywhere, `'` `"` in
  all languages with a config, `` ` `` in JS/TS/Markdown, as CodeMirror's language data), type over and delete only
  closers it inserted, surround a selection, and re-indent a line when its first non-blank typed character is a
  closer (`}`, `]`, `)`) to its opener's indent. Keep `gpui-base`'s `smart_indent` for Enter (it matches). Ranges of
  inserted closers shift with every edit from the `change` path and are dropped by an edit that touches them, as
  `AutoClosedPairs::adjust` does. Alternative (rejected): keep `gpui-base` pairing and patch only the gaps; the
  "type over only an inserted closer" rule cannot be decided outside the engine without its private list, so the
  gaps cannot be closed cleanly that way.
- **Interceptor placement.** The `Editor` component (phase 1's `host.rs`) wraps the engine element in a div with
  `capture_key_down`: shortcuts first (requirement 4), then typing rules; handled keys `stop_propagation` and edit
  through `InputBaseState`'s public API (`replace`, `insert`, `set_selected_range`) inside one undo transaction; any
  other key falls through to the engine untouched. Skipped while IME marked text exists.
- **Screen keyboard guard.** `screen.js` `on_key_down`: when focus is inside an engine (`copy.engineFocused`, set by
  the editor's `focus`/`blur` events through the SDK component), return without `handle.key`. Escape handling stays
  as is (the editor stops it only when it closed a panel).

## Files

- Change (JS): `mods-runtime/react/describe.mjs` (engine node), `gpui.mjs` (draw it), `sdk.mjs` (`CodeEditor`,
  editor menu wiring), `dom.mjs` only if `focus()`/`activeElement` needs a hook for the engine node;
  `mods/react-runtime/host.js` (import `perch-editor`, `files.engine`, `perch.editor`), `screen.js` (keyboard guard).
  `npm run build:mods-runtime` regenerates `mods/react-runtime/runtime.mjs`.
- Change (Rust): `src/keymap.rs` (`Scope::Editor`, nine ids), `src/editor/host.rs` (wrap the element with the
  interceptor, `auto_close` off, `isSearchOpen`, menu commands if phase 1 lacks them), `src/editor/mod.rs`.
- New (Rust): `src/editor/keys.rs` (shortcut resolution and typing rules; unit tests inside),
  `tests/editor_typing.rs` (`harness = false`, registered in `Cargo.toml`), `tests/fixtures/editor-screen/` (a
  fixture React screen that places `CodeEditor` as `files.tsx` does, with a text field beside it).
- New (shared fixture): `packages/web/src/editorTyping.cases.json`; `editorTyping.test.ts` changed to iterate it
  (same seven cases, plus the ones below); the Rust test reads it with `include_str!`.
- New (runtime tests): `mods-runtime/react/test/engine.test.mjs`.

## Steps

1. Merge `feat/native-mods` (with phase 1) into `nm/editor-p2`; re-read phase 1's `host.rs` API and adjust names here.
2. Runtime: engine node in `describe.mjs` and `gpui.mjs`; `engine.test.mjs` (below). `npm run test:mods-runtime`.
3. `sdk.mjs` `CodeEditor` against a fake `host().editor` that records calls; `host.js` wiring; the screen keyboard guard.
4. Case table: move the seven web cases to JSON (`{ name, file, doc, keys, expect }`, `|` caret, `[`...`]`
   selection, `expect` the resulting text with caret, or for "no auto action" the plain insertion), make the web test
   read it, `npm test`. Add cases: Backspace deletes an inserted empty pair, Backspace keeps a typed-by-hand pair,
   backtick pairs in `a.ts` but not in `A.java`, typing `"` before a word does not pair, `]` and `)` re-indent like `}`.
   Each added case is checked on the web first; a case the web does not satisfy is not added.
5. Run the table on the native engine with `auto_close` as shipped to record which cases fail today (expected: the
   three gaps named above); then `keys.rs` until all pass.
6. `keymap.rs` `Scope::Editor` and the shortcut path; tests.
7. Focus, Escape, Tab, click-in/click-out, context menu on the fixture screen; timing check.
8. Validation checks from `plan.md`; commit each verified slice.

## Tests (each named; all headless, offscreen window, `dispatch_keystroke`, no focus taken from the person)

- `engine.test.mjs`:
  `describes an engine element as an engine node with its key`;
  `draws an engine node through files.engine inside a styled box`;
  `an unknown engine draws an empty box and is reported unsupported`;
  `CodeEditor opens once and survives re-renders with the same docKey` (re-render 10 times: one `open`, zero
  `setValue`);
  `a new docKey parks the old editor and opens the new one`; `unmount parks`;
  `a store value equal to the editor's text sets nothing; a different one sets it as external`;
  `change, save and caret reach the latest props`;
  `readOnly and wrap toggles reach the editor`;
  `askAgent passes the selection and its line range; nothing without a selection`.
- `editorTyping.test.ts` (web, existing file): `typing cases from editorTyping.cases.json` (one `it` per case).
- `keymap.rs` unit tests: `editor shortcuts have the web's defaults`; `an editor override applies without a rebuild`;
  `an empty editor binding disables it`; `a global binding is not run as an editor shortcut`.
- `editor/keys.rs` unit tests: `inserted closers shift with edits before them`; `an edit over a closer forgets it`.
- `tests/editor_typing.rs` (fixture screen, real `perch-editor`, real interceptor):
  `typing cases from editorTyping.cases.json` (every case, by name in the failure output);
  `keys typed into the editor never reach the screen's text field` (field beside the editor stays empty, document
  `keydown` listener counts 0);
  `click into the editor focuses it and makes it the active element`; `click on the field takes focus back`;
  `Tab indents inside the editor`;
  `Escape closes the find panel, and with no panel reaches the window`;
  `save shortcut fires onSave once; an override in settings moves it; an empty binding disables it`;
  `findNext does nothing while find is closed, and moves while it is open`;
  `ctrl+g opens go to line`;
  `re-keying by reload epoch parks: undo after reopening restores the earlier text`;
  `right-click opens the editor menu; Copy closes it and refocuses the editor`;
  `typing cost with the interceptor` (10,000 highlighted lines, 30 keys; fails above phase 1's number + 0.5 ms,
  with phase 1's 2x CI margin; prints under `PERCH_EDITOR_REPORT=1`).

## Acceptance

- Every case in `editorTyping.cases.json` passes on the web and on the native editor (the count printed by both).
- All named tests pass; `npm run build:mods-runtime -- --check`, `npm run test:mods-runtime`, `npm test`,
  `cargo test -p perch-native` (alone), `cargo fmt --check`, `cargo clippy --workspace --all-targets` (no new
  warnings); web screens and their tests unchanged except `editorTyping.test.ts` reading the table.
- Typing with the interceptor: at most +0.5 ms per key and frame over phase 1's number for 10,000 lines (release);
  numbers appended to `measurements.md`.
- No change under `vendor/`.

## Needs from phase 1 (must be merged into `feat/native-mods` first)

- `perch-editor` with `Editor` as a **host component** `Editor.new(docKey, {})` (not a per-state element), so the
  runtime's per-frame builder can place it by key; an unknown or released key draws an empty box.
- Handle methods beyond the sketch, or I add them in `host.rs`: `isSearchOpen()`, `openGoto()` (the sketch's
  `goTo` needs a line; the web's handle opens the panel), and menu commands `undo, redo, canUndo, canRedo, cut,
  copy, paste, selectAll`.
- No key bindings for save, find or go-to-line inside `perch-editor` itself: this phase resolves them from settings
  (otherwise the overrides cannot apply and the global/editor scope rule breaks). If phase 1 already binds them, I
  move them into `keys.rs`.
- Access from Rust to the editor entity by `docKey` inside the crate (for the interceptor).

## Risks

- **Focus fights.** The screen's focus handle and the editor's are nested; GPUI's dispatch path carries keys
  through both. Covered by the keyboard tests above; if bubbling cannot be stopped cleanly, the editor stops
  propagation for every key it handled and the guard in `screen.js` covers the rest.
- **Capture-phase edits and undo.** Edits done in the interceptor must be one undo step with the typed key and must
  not emit an extra change event; verified by `undo after an auto-closed pair restores the text before the opener`
  (added to the case table as an `undo` key).
- **Real keyboard and IME** are not provable headless; recorded for phase 7's lit-screen pass.
- **Parity probe** has no way to compare editor contents; the engine node gets a parity name only (its box), and
  phase 3 adds the Files states.

## Rollback

All additive: without the engine node the runtime is as today; the SDK `CodeEditor` falls back to a plain `textarea`
only if `host().editor` is missing (no host module), so a screen still opens; `keys.rs` can be bypassed by turning
`gpui-base`'s `auto_close` back on.

## Cross-phase notes for the lead

- **Accepted deviation (lead, 2026-11-16):** `plan.md` and phase 1 say the engine node carries `props`; this phase
  passes only `key` and drives everything else through the handle, so the Rust builder stays stateless and nothing
  re-serialises a large `value` every frame. Also approved: Perch owns pairing with `gpui-base`'s `auto_close` off
  (one undo step per pairing edit), and the web's typing cases move to `editorTyping.cases.json`.
- Phase 4's `DiffView` reuses requirement 1 unchanged (`data-perch-engine="diff"`).
- Phase 3 decides whether `stock:files` is a `keyboard: true` or `"in-flow"` screen; requirement 3 works for both.

## Outcome (2026-11-16)

Done; merged into `feat/native-mods` as `b74bfe36` (branch `nm/editor-p2`). `@perch/sdk`'s `CodeEditor` places the
native editor as an engine slot; editor shortcuts and the web's typing rules run through a keystroke interceptor
(GPUI resolves bindings before key-down listeners, so Backspace and Enter needed it); Escape closes Find; an outside
value keeps the undo history it does not touch. `editor_typing` runs all 17 shared cases. Typing costs 1.72 ms per
key in release (`measurements.md`). The runtime tests say how to make the web references; `docs/TESTING.md` too.

Known: `workspace_keys_window` ("Escape closed it") failed once under the full suite's load and passed twice alone;
`editor_engine`'s timing test likewise. A setValue from outside is one change spanning every difference (`ponytail:`
in `editor/host.rs`), so an edit at both ends of a file drops the history between them, unlike the web's line diff.
