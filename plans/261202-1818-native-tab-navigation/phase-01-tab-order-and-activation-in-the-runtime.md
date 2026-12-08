---
phase: 1
title: "Tab order and key presses in the runtime"
status: pending
priority: P2
effort: "1.5-2d"
dependencies: []
---

# Phase 1: Tab order and key presses in the runtime

Status: done, reviewed by openai-codex/gpt-6.2-sol via pi (FAIL after round 3; fixes of rounds 1 to 3 verified by tests, not re-reviewed), 2026-12-03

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
  5), keep an edge result for phase 3, and report focus while probing (step 9).
- Modify `crates/perch-native/mods/react-runtime/host.js` (where `copy.host` is defined, beside `holdKeyboard` at
  line 633) and `crates/perch-native/src/mods/perch.rs`: the host functions `isTopModal()` and `reportFocus(report)`,
  and `pub fn focus_report(&self, key: &str) -> Option<Value>` on `Perch` for tests.
- Modify `crates/perch-native/mods-runtime/react/css.mjs` only for step 6's user-agent ring (if its defaults live
  there).
- Modify `packages/web/src/stock-ui/confirm/main.tsx` and `packages/web/src/stock-ui/confirm/confirm.test.tsx`, and any
  other stock screen step 7 finds.
- Extend `crates/perch-native/tests/mods_floating_window.rs` (or the floating test that opens Settings) for the modal
  entry.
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
   - when the active element is a stop, take the next entry of the sorted `tabbables` list (Shift: the previous).
     When it is not a stop (`tabIndex=-1`, an engine slot), take the first stop with `tabIndex` 0 that follows it in
     document order (Shift: the last one before it). With nothing focused (the body), take the first stop (Shift: the
     last);
   - call `next.scrollIntoView({ block: "nearest" })`, then `handle.focus(next.id)`. A press must cause exactly one
     describe. Today `handle.focus` renders at once, and `HostDocument.focus` also queues a restyle that renders again
     in a microtask (`dom.mjs:434-451`, `renderer.mjs:471-480`). Add an explicit dirty marker: `document.dirty` is set
     by `touch`, `touchState` and `restyled`, and cleared by `render()` when it describes. The queued restyle
     describes only when `dirty` is still set. Count describes with a counter in the renderer (`handle.describes`),
     separate from `perch.render` calls, and test the count after microtasks and timers have run;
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
   same path as step 2. It sets `document.lastInput = "key"` first, so the stop shows its ring even when the last
   input in that screen was a press. `focusEdge("restore")` refocuses the element the screen last lost the focus
   from (kept by step 5) if it is still a stop, else the first. Return whether a stop was focused.
5. **screen.js.**
   - Pass `tabs: options.keyboard === true ? "wrap" : "edge"` to `mount`.
   - Take the keys when a modal opens. For `options.keyboard === true`, in `render`, when neither `this.keys` nor an
     engine inside the screen is focused and the screen has not yet taken it, call `this.keys.focus()` on
     `cx.timer.after(0)`, as `copy.onFocus` does. Escape still reaches the window first (`workspace.rs` `key()`),
     and `focus_back` (`screens.rs:553`) still restores the earlier focus on close. A source that focuses its own
     element (an `autoFocus` field) still wins through the existing `onFocus` path. In the timer, check again before
     focusing: the copy is not closed, `copy.host.isTopModal()` is true, and still nothing of the screen has the
     focus. `isTopModal()` compares opening identity, not the screen id: its closure captures the copy's load
     (`perch.loads(id)`, as `holdKeyboard`'s does) and it is true only when the top floating screen has this id and
     this load. A replacement copy of the same screen (a second confirm) is therefore not "top" for the old copy. When
     no workspace is attached (a standalone test view), it is true. Apply the same check in the existing
     `copy.onFocus` timer (`screen.js:148-159`) for modal screens.
   - The entry runs on every render while the conditions hold, not once. When a modal above it closes, the window
     refreshes the new top modal's view (as `look_again_when_focus_moves` refreshes a holder), so a Settings whose
     entry was skipped while a confirm was up takes the keys after the confirm closes.
   - When the render-time let-go blurs an element (`screen.js:280-292`), keep its id as `this.lastFocused` for
     `focusEdge("restore")`.
   - On a result starting with `"edge-"`, stop propagation and keep it as `this.edge`. Phase 1 does nothing more with
     it.
6. **Keyboard, pointer and script focus.** Keep a `document.lastInput` of `"key"` or `"pointer"`, set in
   `handle.key` and in `handle.dispatch` for `pointerdown`/`mousedown`. In `HostDocument.focus`, set
   `pointerFocus = lastInput === "pointer" && !isTextField(element)`. Text fields always match `:focus-visible`, as
   in browsers, and a field the source focuses keeps today's look. Any press inside the screen while an element is
   focused sets that element's `pointerFocus = true` and touches `focus-visible` without moving the focus. This
   includes a press on the focused element itself: change `pressFocus` so its early return comes after this step. So
   a click hides the ring, as in a browser.
   The web's ring rule (`base.css:76`) covers buttons, links, `select`, `summary` and `[role=button|menuitem]`. Check
   boxes and radios get WebKit's own user-agent ring there. Natively, add the user-agent rule
   `input:is([type=checkbox],[type=radio]):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }` to
   the runtime's user-agent defaults, so they show a ring too. It is an approximation of
   WebKit's system ring; note it in a comment. Phase 2 draws it.
7. **The confirm dialog.** In `confirm/main.tsx`, split the effect: focus `confirmRef` once, on mount (an effect with
   no dependencies). Today it refocuses Stop every time `onConfirm` changes, which ticking "Don't ask again" does
   (`close-guard/main.tsx:24-52`). Keep the listener in its own effect with the current dependencies. In
   `handleKeyDown`, Enter confirms only when the event was not
   prevented and `document.activeElement` is the body, the dialog's own container or `confirmRef.current`. On any
   other control (Cancel, the close guard's "Don't ask again" check box at `close-guard/main.tsx:51`, a sub-session
   button) it returns and leaves the key to that control. In `confirm.test.tsx`, focus Cancel and dispatch Enter:
   `onConfirm` does not run. Do the same with the check box. Tick the check box (a click in jsdom): the focus stays on
   it, not on Stop. jsdom does not press a focused button on Enter, so also
   add the runtime test below, which does. Then check the other document-level `keydown` listeners in `stock-ui`
   (`grep -rn 'addEventListener("keydown"' packages/web/src/stock-ui`: 18 hits). For each that acts on Enter or
   Space whatever has the focus, apply the same rule and add a test. List the ones checked in the phase report.
8. **Build.** Run `npm run build:mods-runtime` after every runtime or stock-ui change and before any test.
   `node crates/perch-native/mods-runtime/react/build.mjs --check` must pass before commit. Run `npm run build` once
   for the stock-ui change, so the web export is current.
9. **Focus report for tests.** While `probing()` is on (`perch-react`'s `probing`), `screen.js` calls
   `copy.host.reportFocus({ active, order, describes })` after each render: `active` is the key of
   `document.activeElement` (or null for the body), `order` is the keys of `tabbables`, and `describes` is step 2's
   counter. The key is `data-testid`, else the parity name, else
   `<tag>:<aria-label or trimmed text, first 40 chars>`. `Perch::focus_report(key)` returns the latest report for a
   screen key. With probing off, it does nothing. Phases 3 and 4 assert focus with it, without needing the ring.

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
- One Tab press calls `perch.render` exactly once, counted after `await new Promise((r) => setTimeout(r, 0))`.
- After a Tab, the focused button's description has its `focus-visible:bg-*` style. After a press on it, the style is
  gone and the focus stays. A field focused by `autoFocus` still matches `:focus-visible`.
- Return on a button fires `onClick` once with `detail === 0`. Space fires it once. A repeated Space
  (`repeat: true`) fires nothing. Space on a checkbox toggles it. Return in a text field types nothing and still
  submits its form.
- A source `onKeyDown` that calls `preventDefault()` on Tab keeps the focus where it was.
- The real sidebar (`loadSidebar`, a fixture with one bot, one project and Quickchat): Tab reaches
  `workspace-bots-collapse`, and Return flips its `aria-expanded`.

- The close guard's export mounted in the runtime: Shift-Tab to Cancel, Return. `onCancel` runs (its click) and
  `onStop` does not. Tab to "Don't ask again", Space: it is ticked and keeps the focus. Return: nothing confirms.
- From `[tabIndex=2]` at the top of the document, with `[tabIndex=1]` and a button below: Tab gives 1, 2, button.
- `focusEdge("first")` right after a press in the same screen shows the ring.

In `packages/web/src/stock-ui/confirm/confirm.test.tsx`: Enter with Cancel or the check box focused does not confirm.

In the floating window test (headless, probing on): open Settings, which focuses nothing. The first `tab` makes
`focus_report("settings")` name its first stop. Open a confirm over it from the test, then close it: Settings's timer
did not take the focus from the confirm while the confirm was up, and after the confirm closes a `tab` reaches
Settings's first stop again. A replacement confirm opened before the old copy's timer runs gets the keys; the old
copy does not.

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
