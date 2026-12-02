# Scout report: keyboard navigation in native stock screens

2026-12-02, against `main` at `d3ca2dc9`. Read-only. Every claim has a file and line.

## How a stock screen becomes GPUI

- A screen's `main.js` calls `screen(id, Component, options)` (`crates/perch-native/mods/react-runtime/screen.js`).
  React renders into the runtime's retained DOM (`mods-runtime/react/dom.mjs`, `renderer.mjs`). Each commit is
  described with the app's compiled stylesheet (`describe.mjs`, `css.mjs`, `sheet.mjs`; the CSS is
  `packages/web/src/styles/index.css` compiled by `build.mjs:103-121`). `gpui.mjs` then builds gpui-kit elements.
- Description nodes carry the element id (`describe.mjs:826`), `style.display = "hidden"` for `display: none` or
  `hidden` (228, 238), and `style.visibility = "invisible"` (343).

## Focus and keys today

- One GPUI focus handle per screen (`screen.js:146`, `this.keys`). Inside the screen, focus is
  `document.activeElement` in the script DOM (`dom.mjs:439-459`).
- A key reaches `screen.js` `on_key_down` (line 300) → `handle.key(domKey(event))` (`renderer.mjs:370`). That
  dispatches `keydown` to the active element, then submits on Enter or types into a text field. Nothing handles Tab,
  Space or Return on a button. `domKey` maps `tab` → `"Tab"` and `space` → `" "` (`screen.js:89-99`).
- Modal screens (`keyboard: true`) are given the keyboard while up: the window focuses their layer
  (`src/mods/screens.rs:553`), and Escape is the window's (`workspace.rs` `key()` from line 2924). But the screen's
  script hears keys only while its own handle `this.keys` is focused (`screen.js:300-303`), so a modal whose source
  focuses nothing (Settings) hears no key until something in it is focused.
  In-flow screens (`keyboard: "in-flow"`: sidebar, tabs, files, review, chat, browser-toolbar, terminal-search) hold
  it only while one of their elements is focused (`screen.js:22-29`, `hold` 185-191, `workspace.rs:1282-1345`).
  `pane-header` and `status` never take it.
- A press focuses only an element with its own `onKeyDown` (`renderer.mjs:494-508`, ponytail note), so a click on a
  button never takes the keyboard from a terminal. A press's focus is not `:focus-visible` (`pointerFocus`).
- `:focus-visible` is matched from state (`css.mjs:921`). The `focus` variant style (`gpui.mjs:353`) becomes a GPUI
  `.focus()` style, which never applies, because elements track no GPUI focus handle. The cascade's resting style
  already has the focused look.
- The window's keymap runs first (`workspace.rs:6134` `capture_key_down` → `key()` 2924). No plain Tab binding
  exists. `f1`-`f12` are valid keys (`keymap.rs:700-712`).
- Terminals are Rust views outside screens and get every key the keymap leaves. Engine slots (editor, diff, browser)
  have their own GPUI focus (`mods/engines.rs:38, 247-271`). A screen ignores keys while an engine inside it has
  the focus (`screen.js:300-303`).

## The focus ring

- The web's ring is `base.css:76-79`: `:where(button, a[href], select, summary, [role=button], [role=menuitem])
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }`. Stock screens add `focus-visible:`
  utilities: 14 outline, 8 `text-fg`, 5 `bg-surface-1`, 4 `opacity-100` and others.
- Natively, `outline` is parsed (`css.mjs:399`) but reported as unsupported: "no outline in the engine (no focus
  ring)" (`describe.mjs:494`).

## What the stock screens declare

- Sidebar section headers are real `<button>`s with `aria-expanded`: Quickchat `workspace-chats-collapse`
  (`overview.tsx:414-423`), Bots `workspace-bots-collapse` (467-479), and Project `project-toggle-<id>` (622-640).
  So Return or Space folds them once a default action exists.
- `tabIndex` is rare: listbox rows use `-1` (launcher, new-session, files), and the chat diff rows and terminal
  decisions use `0`. 22 stock screens have `onKeyDown`. Seven `onClick`s on non-controls are backdrops or a row
  strip.
- Most web dialogs set `aria-modal` but have no focus trap, so Tab can leave them on the web. Context Bridge does
  trap Tab (`packages/web/src/stock-ui/context-bridge/main.tsx:74-84`).

## GPUI, AccessKit and VoiceOver

- The pinned GPUI has tab stops (`vendor/gpui-pre/src/window.rs:2759` `focus_next`, `TabStopMap`) and an AccessKit
  tree (`window/a11y.rs`). gpui-kit accepts `tab_index`, `tab_stop`, `track_focus` and `role`
  (`vendor/gpui-kit/crates/shell/src/materialize.rs:3954-3981`). `gpui.mjs` uses none of them. A setter for
  labels and expanded state on a div was not found in the pinned GPUI.

## Tests to build on

- Runtime: `mods-runtime/react/test/keys.test.mjs` (`npm run test:mods-runtime`).
- Window: `tests/sidebar_click_window.rs` (no core), `tests/workspace_keys_window.rs`, `tests/common/mod.rs`
  (`Rig`, isolation, `dispatch_keystroke`).
- Parity: `e2e/native-parity` (headless WebKit reference, `compare.mjs` gate). WebKit Tab skips buttons without
  Option.
- Budget: `tests/screen_engine_measure.rs` (44 sessions, release). Hover: `tests/mods_responsive.rs`.

## Related

- Bots-sidebar acceptance 6 (`~/Github/perch/plans/261202-0000-bots-sidebar/plan.md:63`) and its open note
  (`plans/journals/2026-12-02-bots-sidebar-phase-5-whole-flow-check.md:16` there): native folding has no keyboard path.
