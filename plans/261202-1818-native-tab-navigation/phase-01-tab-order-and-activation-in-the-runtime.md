---
phase: 1
title: "Tab order and key presses in the runtime"
status: pending
priority: P2
effort: "1.5-2d"
dependencies: []
---

# Phase 1: Tab order and key presses in the runtime

## Goal

A screen that has the keyboard does what a browser does with keys its source leaves alone. Tab and Shift-Tab move the
focus to the next or previous tab stop, and that focus is `:focus-visible`. Return and Space press the focused control.
At the end of the order, a modal screen wraps and an in-flow screen reports the edge, which phase 3 handles. A modal
screen gets the keys as soon as it opens, even when its source focuses nothing. All of this lives in the shared
JavaScript runtime, so every stock screen gets it at once. One stock-screen bug that this makes reachable (the confirm
dialog's Enter) is fixed at its source, for both clients.

## Context (read first)

- `crates/perch-native/AGENTS.md` (script budgets) and the `//!` headers of the files below.
- `crates/perch-native/mods-runtime/react/renderer.mjs`:
  - `handle.key(init)` (about line 370) dispatches the DOM `keydown` to `document.activeElement`, then types into a
    text field.
  - `focusable(element)` (line 43). `handle.focus(id)` (line 471) fires `blur` and `focus` and calls `render()`
    itself.
  - `handle.dispatch(id, "click")` already runs a click's default actions: submit, `<details>` toggle, https link
    (lines 330-352).
  - `pressFocus` (lines 494-508) focuses only an element with its own `onKeyDown`, and returns early when that element
    is already focused.
- `crates/perch-native/mods-runtime/react/dom.mjs`: `HostDocument.focus` (line 439) sets `state.focus`, clears
  `pointerFocus` (so `:focus-visible` matches, `css.mjs:921`) and queues a restyle. `scrollIntoView` (line 240).
- `crates/perch-native/mods/react-runtime/screen.js`: `domKey` (line 94; GPUI `tab` → `"Tab"`, `space` → `" "`,
  `repeat` from `is_held`). `on_key_down` (line 300) returns early unless `this.keys` (the screen's own GPUI focus
  handle) is focused. A modal screen's layer, not `this.keys`, is focused when it opens (`src/mods/screens.rs:553`
  `layer.focus`), so a modal whose source focuses nothing (Settings) never hears a key today.
- Description nodes carry the element id (`describe.mjs:826`), `style.display === "hidden"` for `display: none` or
  `hidden` (lines 228-238) and `style.visibility === "invisible"` (line 343). `handle.description` is the last
  description handed to the engine.
- `packages/web/src/stock-ui/confirm/main.tsx:39-53`: a document `keydown` listener confirms on Enter whatever has the
  focus. Once Tab can reach Cancel, Return on Cancel would confirm (it would end a session in the close guard).

## Files

- Modify `crates/perch-native/mods-runtime/react/dom.mjs`: an exported `tabbables(document, description)`, the
  `focusable` rule moved here, and the focus-visible model (step 6).
- Modify `crates/perch-native/mods-runtime/react/renderer.mjs`: default key actions in `handle.key`, `focusEdge(edge)`,
  the `mount` option `tabs: "wrap" | "edge"`, and the press rule (step 6).
- Modify `crates/perch-native/mods/react-runtime/screen.js`: pass `tabs`, take the keyboard when a modal opens (step
  5), and keep an edge result for phase 3.
- Modify `packages/web/src/stock-ui/confirm/main.tsx` and `packages/web/src/stock-ui/confirm/confirm.test.tsx`.
- Create `crates/perch-native/mods-runtime/react/test/tabbing.test.mjs`.
- Regenerated, commit them with the change: the files `npm run build:mods-runtime` writes under
  `crates/perch-native/mods/` (`react-runtime/runtime.mjs` and the confirm screen's export). Never edit them by hand.

## Steps

1. **The tab stops, in order.** In `dom.mjs`, `tabbables(document, description)` returns the elements Tab may land
   on, in the browser's order:
   - candidates are `HostElement`s in document order (depth first from `document.documentElement`) that pass
     `focusable`: a `button`, `input`, `select`, `textarea`, `a[href]`, `summary` (add it) or anything with a
     `tabIndex`, and not `disabled`;
   - drop `tabIndex < 0`, `input[type=hidden]`, anything inside an `inert` element, anything inside a closed
     `<details>` except its first `summary`, and anything whose node is missing from `description`, or whose node or
     an ancestor node has `style.display === "hidden"`, or whose own node has `style.visibility === "invisible"`.
     Walk `description` once per call to build a `Map(id → node)` and the hidden set. Do not run the cascade;
   - radio groups: within one group (same `name` and the same closest `form`, or the document when there is none),
     keep the checked radio, or the first if none is checked. A radio without a `name` is its own group;
   - order: `tabIndex > 0` first, by value and then by document order; then the rest in document order.
   - An engine slot (`data-perch-engine`) counts only if the source gave it a `tabIndex`.
2. **Moving the focus.** In `handle.key(init)`, after the `keydown` dispatch was not prevented and before the
   text-field branch, for `Tab` with no Ctrl, Cmd or Alt:
   - find the next stop after the active element in document order (Shift: the previous one before it). This also
     works when the active element is not itself a stop (`tabIndex=-1`, an engine slot, the body). With nothing
     focused, take the first (Shift: the last) stop;
   - call `next.scrollIntoView({ block: "nearest" })`, then `handle.focus(next.id)`. That is the one render of the
     press: do not call `render()` again;
   - past the end, or before the start: with `tabs: "wrap"`, go round. With `tabs: "edge"`, leave the focus, return
     `"edge-next"` or `"edge-prev"` (truthy, so callers keep stopping propagation), and render nothing;
   - return `true` after a move.
3. **Pressing.** When the `keydown` was not prevented, `init.repeat` is false, and no modifier other than Shift is
   held:
   - `Enter` on a `button` (not disabled), `a[href]` or `summary`: `handle.dispatch(target, "click", { detail: 0,
     button: 0 })`, which runs a click's default actions. Return `true`. The existing Enter-submits branch for text
     fields runs first and is unchanged;
   - Space (`" "`) on a `button`, `summary` or `[role=button]`: the same click. On a checkbox or radio
     `input`: `handle.toggle(target.id)`. Return `true`. A browser presses on key up, but the engine reports only
     key down, so press on key down and ignore repeats. Record this in a `ponytail:` comment;
   - never synthesise a click on a text field, `textarea` or `select`.
4. **`focusEdge(edge)`.** A handle method for phase 3: focus the first (`"first"`) or last (`"last"`) stop with the
   same path as step 2, as keyboard focus. Return whether there was one.
5. **screen.js.**
   - Pass `tabs: options.keyboard === true ? "wrap" : "edge"` to `mount`.
   - Take the keys when a modal opens. For `options.keyboard === true`, in `render`, when neither `this.keys` nor an
     engine inside the screen is focused and the screen has not yet taken it, call `this.keys.focus()` on
     `cx.timer.after(0)`, as `copy.onFocus` does. Escape still reaches the window first (`workspace.rs` `key()`),
     and `focus_back` (`screens.rs:553`) still restores the earlier focus on close. A source that focuses its own
     element (an `autoFocus` field) still wins through the existing `onFocus` path.
   - On a result starting with `"edge-"`, stop propagation and keep it as `this.edge`. Phase 1 does nothing more with
     it.
6. **Keyboard, pointer and script focus.** Keep a `document.lastInput` of `"key"` or `"pointer"`, set in
   `handle.key` and in `handle.dispatch` for `pointerdown`/`mousedown`. In `HostDocument.focus`, set
   `pointerFocus = lastInput === "pointer" && !isTextField(element)`. Text fields always match `:focus-visible`, as
   in browsers, and a field the source focuses keeps today's look. Any press inside the screen while an element is
   focused sets that element's `pointerFocus = true` and touches `focus-visible` without moving the focus. This
   includes a press on the focused element itself: change `pressFocus` so its early return comes after this step. So
   a click hides the ring, as in Chrome.
7. **The confirm dialog.** In `confirm/main.tsx` `handleKeyDown`, on Enter, return early (leaving the event to the
   focused control) when `document.activeElement` is a `button` other than `confirmRef.current`. Add a
   `confirm.test.tsx` case: focus Cancel, press Enter, `onCancel` runs and `onConfirm` does not. Then check the other
   document-level `keydown` listeners in `stock-ui` (`grep -rn 'addEventListener("keydown"' packages/web/src/stock-ui`:
   18 hits). For each that acts on Enter or Space whatever has the focus, apply the same rule and add a test. List
   the ones checked in the phase report.
8. **Build.** Run `npm run build:mods-runtime` after every runtime or stock-ui change and before any test.
   `node crates/perch-native/mods-runtime/react/build.mjs --check` must pass before commit. Run `npm run build` once
   for the stock-ui change, so the web export is current.

## Tests

In `crates/perch-native/mods-runtime/react/test/tabbing.test.mjs` (`node --test`, the `keys.test.mjs` pattern: mount
small trees with `runtime.mount` from `support.mjs`'s `loadSidebar` and drive `handle.key`):
- Tab steps through `button, input, a[href], [tabIndex=0]` in document order. It skips `disabled`, `tabIndex=-1`,
  `hidden`, the `hidden` and `invisible` classes, an `inert` subtree and a closed `details`'s content. Shift-Tab
  walks back.
- Positive `tabIndex` comes first, lowest first: `tabIndex={2}`, `tabIndex={1}` and two zeros give 1, 2, then the
  zeros in document order.
- From a focused `tabIndex=-1` element, Tab goes to the next stop after it in document order.
- Two radio groups with the same `name` in two forms give two stops.
- With `tabs: "wrap"`, Tab on the last stop focuses the first. With `tabs: "edge"`, it returns `"edge-next"`, the
  focus stays, and `perch.render` is not called.
- One Tab press calls `perch.render` exactly once (count the calls).
- After a Tab, the focused button's description has its `focus-visible:bg-*` style. After a press on it, the style is
  gone and the focus stays. A field focused by `autoFocus` still matches `:focus-visible`.
- Return on a button fires `onClick` once with `detail === 0`. Space fires it once. A repeated Space
  (`repeat: true`) fires nothing. Space on a checkbox toggles it. Return in a text field types nothing and still
  submits its form.
- A source `onKeyDown` that calls `preventDefault()` on Tab keeps the focus where it was.
- The real sidebar (`loadSidebar`, a fixture with one bot, one project and Quickchat): Tab reaches
  `workspace-bots-collapse`, and Return flips its `aria-expanded`.

In `packages/web/src/stock-ui/confirm/confirm.test.tsx`: Return on a focused Cancel cancels.

## Acceptance

- `npm run build:mods-runtime`, then `npm run test:mods-runtime` and `npm test`, pass.
  `node crates/perch-native/mods-runtime/react/build.mjs --check` passes.
- `cargo test -p perch-native --test workspace_keys_window --test mods_sidebar_window --test chat_window --test
  mods_floating_window` still pass.
- A modal with no autofocus (Settings) hears Tab (covered in phase 4's window test).

## Risks

- A source that relied on Space or Return doing nothing on a focused button. Step 7 checks the document listeners. The
  composer and field paths keep their tests.
- The modal's `this.keys.focus()` must not steal focus from an engine inside the modal (the editor in a dialog). The
  "neither focused" guard covers that.
