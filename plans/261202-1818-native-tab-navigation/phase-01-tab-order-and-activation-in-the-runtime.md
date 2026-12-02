---
phase: 1
title: "Tab order and key presses in the runtime"
status: pending
priority: P2
effort: "1-1.5d"
dependencies: []
---

# Phase 1: Tab order and key presses in the runtime

## Goal

A screen that has the keyboard does what a browser does with keys its source leaves alone. Tab and Shift-Tab move the
focus to the next or previous tab stop, and the new focus is `:focus-visible`. Return and Space press the focused
control. At the end of the order, a modal screen wraps and an in-flow screen reports the edge so the window can move on
(phase 3 handles that). Everything is in the shared JavaScript runtime, so every stock screen gets it at once.

## Context (read first)

- `crates/perch-native/AGENTS.md` (script budgets) and the `//!` headers of the files below.
- `crates/perch-native/mods-runtime/react/renderer.mjs`: `handle.key(init)` (about line 370) dispatches the DOM
  `keydown` to `document.activeElement`, then types into a text field. `focusable(element)` (line 43) and
  `handle.focus(id)` (line 471) already exist. `handle.dispatch(id, "click")` already runs the browser's default
  actions for a click: submit, `<details>` toggle, https link (lines 330-352).
- `crates/perch-native/mods-runtime/react/dom.mjs`: `HostDocument.focus` sets `state.focus` and clears
  `pointerFocus`, which makes the element `:focus-visible` (`css.mjs:921`). `scrollIntoView` (line 240).
- `crates/perch-native/mods/react-runtime/screen.js`: `domKey` (line 94; GPUI `tab` → `"Tab"`, `space` → `" "`),
  `on_key_down` (line 300) calls `this.handle.key(...)` and stops propagation when it returns true.
- Description nodes carry `id` (the element's `n<number>` id), `style.display === "hidden"` for `display: none` or
  `hidden`, and `style.visibility === "invisible"` (`describe.mjs:228-238, 343, 826`). `handle.description` is the
  last description handed to the engine.

## Files

- Modify `crates/perch-native/mods-runtime/react/dom.mjs`: add an exported `tabbables(document, description)`.
- Modify `crates/perch-native/mods-runtime/react/renderer.mjs`: the default key actions in `handle.key`, a
  `focusEdge(edge)` method, and the `mount` option `tabs: "wrap" | "edge"`.
- Modify `crates/perch-native/mods/react-runtime/screen.js`: pass `tabs` to `mount` (`"wrap"` when
  `options.keyboard === true`, else `"edge"`), and handle the `"edge"` result (see step 5).
- Create `crates/perch-native/mods-runtime/react/test/tabbing.test.mjs`.
- Do not edit `packages/web/src/stock-ui/**` in this phase.

## Steps

1. **The tab stops, in order.** In `dom.mjs`, `tabbables(document, description)` returns the elements that Tab
   may land on, in the browser's order:
   - candidates are `HostElement`s in document order (depth first from `document.documentElement`) that are
     focusable by the existing `focusable` rule, moved from `renderer.mjs` into `dom.mjs` and exported. That means a
     `button`, `input`, `select`, `textarea`, `a[href]`, `summary` (add it) or anything with a `tabIndex`, and
     not `disabled`;
   - drop `tabIndex < 0`, `input[type=hidden]`, anything inside an element with `inert`, anything inside a closed
     `<details>` except its `summary`, and anything whose node is missing from `description`, or whose node or
     an ancestor node has `style.display === "hidden"`, or whose own node has `style.visibility === "invisible"`.
     Build one `Map(id → node)` and one hidden-set per call by walking `description` once. Do not run the cascade;
   - radio groups: keep only the checked radio of each `name` (or the first, if none is checked);
   - order: elements with `tabIndex > 0` first, by value then document order, then the rest in document order.
   - An engine slot (`data-perch-engine`) counts as a stop only if the source made it focusable (a `tabIndex`).
2. **Moving the focus.** In `handle.key(init)`, after the `keydown` dispatch returns `typed === true` (not
   prevented) and before the text-field branch:
   - `Tab` with no Ctrl, Cmd or Alt: find the active element's index in `tabbables`. Move to the next (Shift: the
     previous). With no active element, use the first (Shift: the last). Use `handle.focus(next.id)`, which fires
     `blur` and `focus` as today, then `next.scrollIntoView({ block: "nearest" })` and `render()`. Return
     `true`.
   - Past the end, or before the start: with `tabs: "wrap"`, go round. With `tabs: "edge"`, leave the focus where it is
     and return the string `"edge-next"` or `"edge-prev"` (truthy, so existing callers keep stopping propagation).
   - The focus that a key gives must be `:focus-visible`. `HostDocument.focus` already clears `pointerFocus`;
     check this in the test.
3. **Pressing.** Still in `handle.key`, when the `keydown` was not prevented and no modifier but Shift is held:
   - `Enter` on a `button` (not disabled), `a[href]` or `summary`: `handle.dispatch(target, "click", { detail: 0,
     button: 0 })`. The click default actions run as they do for a pointer click. Return `true`. Keep the existing
     Enter-submits-a-form branch for text fields, and run it before this branch so a field's Enter is unchanged.
   - `" "` (Space) on a `button`, `summary` or `[role=button]` without its own key handling: the same click. On
     an `input` checkbox or radio: `handle.toggle(target.id)`. Return `true`. A browser presses on key up; the engine
     reports key down only, so press on key down and record that in a `ponytail:` comment.
   - Never synthesise a click on a text field, `textarea` or `select`.
4. **`focusEdge(edge)`.** A handle method for phase 3: focus `tabbables`' first (`"first"`) or last (`"last"`)
   element with the same path as step 2, and return whether there was one.
5. **screen.js.** Pass `tabs` to `mount`. In `on_key_down`, a result that starts with `"edge-"` still stops
   propagation; keep it in `this.edge` for phase 3. Phase 1 does nothing else with it.
6. **Budget.** Cache `tabbables` per `description` object (a `WeakMap`), so repeated Tabs between renders walk the
   tree once. Never call `describe` or the cascade from the key path; the existing `render()` after a focus change
   is the only describe.

## Tests (`crates/perch-native/mods-runtime/react/test/tabbing.test.mjs`, `node --test`, pattern of `keys.test.mjs`)

Mount small React trees with `runtime.mount` (from `support.mjs`'s `loadSidebar`) and drive `handle.key`:
- Tab steps through `button, input, a[href], [tabIndex=0]` in document order and skips `disabled`, `tabIndex=-1`,
  `hidden`, `display:none` (Tailwind `hidden` class), `invisible` and a closed `details`'s content; Shift-Tab
  walks back.
- Positive `tabIndex` values come first, lowest first: `tabIndex={2}`, `tabIndex={1}` and two zeros give 1, 2, then
  the zeros in document order.
- With `tabs: "wrap"`, Tab on the last control focuses the first. With `tabs: "edge"`, it returns `"edge-next"` and
  the focus stays.
- After a Tab, the focused element matches `:focus-visible` (read through `document.computed` or the description's
  style for a `focus-visible:bg-*` class). After `handle.pressFocus`, it does not.
- Return on a button fires `onClick` once with `detail === 0`. Space fires it once. Space on a checkbox toggles it.
  Return in a text field still types nothing and still submits its form.
- A source `onKeyDown` that calls `preventDefault()` on Tab keeps the focus where it was (the chat composer's slash
  completion relies on this).
- Mount the real sidebar (`loadSidebar` with a fixture of one bot, one project and Quickchat). Tab reaches
  `workspace-bots-collapse`; Return calls the source's `toggleCollapsed` (the header's `aria-expanded` flips).

## Acceptance

- `npm run test:mods-runtime` passes, with the new file.
- `cargo test -p perch-native --test workspace_keys_window --test mods_sidebar_window --test chat_window` still pass
  (keys that sources already handle are unchanged).
- No change to any `packages/web` file.

## Risks

- A source that relied on Space or Return doing nothing on a focused button. None was found in `stock-ui`. The tests
  above cover the composer and the field paths.
- `describe` ids are element ids only for drawn nodes. An element that is focusable but not drawn is not a stop, which
  is the browser rule.
