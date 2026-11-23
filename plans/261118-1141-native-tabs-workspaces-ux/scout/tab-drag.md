# Scout: native tab drag, vertical-row reorder, stuck hover

Tree read: `/Users/hwiii/Github/perch-wt/native-mods` (feat/native-mods). Read-only: no app or test was run.
Line numbers refer to that tree.

## Outcome

| Bug | Root cause (proven from code) | Confidence |
|---|---|---|
| 1a Lag | Each pointer move during a tab drag publishes twice and re-runs every mod that reads the `window` part. That is most of the window's screens, not only the strip and the ghost. | High (code path); not measured |
| 1b Tab jumps / wrong slot | After the drop, `follow_order` rebuilds the strip's session order with each sub-session forced right after its lead. The web's strip does not nest, so a drop between a lead and its sub-sessions, or a dragged sub-session, snaps somewhere else. | High |
| 1c Ghost stuck | Most likely a refresh of the tabs mod that was cut off by the 50 ms render budget (the engine stops the call half-way and the copy restarts), which leaves the slide styles behind. This is inferred from 1a plus the documented stop behaviour, not reproduced. | Medium |
| 2 No reorder in "vertical tabs" | No vertical-tabs layout exists (`docs/UI-UX-DIRECTION.md:217` decides to keep horizontal tabs). The sessions listed vertically are sidebar rows. Their drag is off by design in **List** organize (`overview.tsx:220`, `group !== "list"`) and whenever **Sort by attention** is on (`navigation.rs:1135`, `navigation.ts:240`). The web behaves the same way. | High for the gating; which view the user means is unconfirmed |
| 3 Hover "subview" stays | The row's hover-only actions use `group-hover/row:opacity-100` (runtime.mjs:13664). gpui-pre does not move the pointer off the window on `MouseExited` (`vendor/gpui-pre/src/window.rs:5501-5504`), so the hit test still reports the row as hovered. macOS also never reports window-hover changes (`gpui-pre-macos/src/window.rs:2053` is a no-op). | High |

## 1. Horizontal strip drag

### How the native drag flows
1. A press in the tabs mod calls `host.beginTabDrag` (`mods/react-runtime/host.js:708-727`). It measures every `[data-tab-entry]` (`getBoundingClientRect`, window coordinates), copies the ghost markup, calls `slideWith(items, id)` (host.js:341-378), and runs `tab.beginDrag`.
2. `tab.beginDrag` (`workspace.rs:3193-3217`) stores a `TabDrag` (`tab_drag.rs`).
3. While `drag` is set, render paints a full-window `canvas` that captures `MouseMove`, `MouseDown` and `MouseUp` (`workspace.rs:5279-5329`). On each move it calls `drag_moved` and `forward_pointer`.
4. `drag_moved` (`workspace.rs:1524-1561`) does three things. It works out the drop (strip slot or pane side). It calls `screens.update("tab-drag", props)`, which runs `set_props` and **flush #1** (`mods/screens.rs:470-481`). Then it calls `cx.notify()`.
5. The notify fires `Perch::attach`'s observer, which runs `sync` (`mods/perch.rs:309-398`). `sync` rebuilds the whole `WindowState`, including `terminal_states`, `browser_drawer_state`, the notification JSON and `slide: ws.tab_slide()` (perch.rs:359). `slide.offsets[from].px` follows the pointer, so `WindowState` differs on every move. `set_window` then bumps `WINDOW` (perch.rs:452-459) and runs **flush #2**.
6. `flush` calls `host.refresh` for every mod with a `WINDOW` read (perch.rs:940-958, mods.rs:891-910). Plain `WINDOW` readers include `tabSlide` and `pointerFollow` (perch.rs:1375-1385). The `both()` readers `workspaceTabs`, `focus` and `sessionFolders` mark STORE, VIEW and WINDOW (perch.rs:1188-1196, 1386-1387). Those readers are the tabs, pane-header (one copy per pane), navigator, files, review, status, worktree and tab-menu mods, among others (grep of `mods/*/main.js`).
7. In each refreshed copy, `refresh()` (host.js:754-789) runs every snapshot again whose parts moved. For example, `workspace_tabs()` rebuilds the JSON for every tab and scans the store (perch.rs:2071-2146), and `share()` then deep-compares the result. The engine also re-runs the mod's `render()`. In the tabs copy, `slideWith.check` writes `style.transform` on every entry, so the strip is described and laid out again.

### The web, for comparison
`slideDrag.ts` / `tabDrag.ts`: one `pointermove` listener writes inline `transform`s straight onto the DOM (`createSlide.place`, slideDrag.ts:101-104) and calls `useTabDrag.setState`, which re-renders only `TabDragLayer`. Nothing else in the app is told about the move.

### 1a. Lag
The cause is fan-out. One `WINDOW` revision carries both the per-frame drag geometry and the slow-changing window facts, so a pointer move costs:
- 2 flushes;
- one full `WindowState` rebuild;
- a snapshot re-read plus a `render()` for each `WINDOW` reader, which includes every pane-header copy.

The render budget lives in `vendor/gpui-kit/crates/shell/src/engine/quickjs/sandbox.rs:420-442` (`Budgets::default`: `render: 50ms`, `event: 500ms`). It is a per-call QuickJS interrupt. Its own comment says: "Render and layout run inside GPUI's frame; overrunning here is visible as a dropped frame". When a call overruns, `ModView::stopped_half_way` restarts the copy (`mods.rs:1015-1037`, at most once per `RESTART_EVERY`).

### 1b. Jumps and wrong slot
- On drop: `move_tab(id, slot + 1)` (`workspace.rs:1576-1579`, `tabs.rs:419-430`, 1-based) gives the correct index. `save_strip` then writes the core order (`workspace.rs:2283-2311`).
- `sidebar.set_order` notifies the sidebar. Its observer (`workspace.rs:349-356`) runs `follow_order` (`workspace.rs:2248-2266`), which calls `tabs.follow(shown_strip_of_workspace(...))`. `shown_strip_of_workspace` (`sidebar/navigation.rs:444-472`) puts **each sub-session straight after its lead**.
- The web's `workspaceTabs` (`packages/web/src/workspaceTabs.ts:29-43`) applies the viewer's stored drag order (`saveTabOrder`) and then `applySessionOrder`. It never nests. So the dropped order holds on the web and is rewritten on native whenever a lead has sub-sessions open.
- The slot itself matches the web's: `slot_index` uses the pointer position, as `slotIndex(spans, from, along(ev))` does. `spans_from` silently drops entries with width 0 (`tab_drag.rs:263-279`). One unmeasured tab would shift every later slot by one. This is a minor, secondary risk.

### 1c. Ghost or lifted tab stuck
- The ghost screen closes in `drag_ended` (`workspace.rs:1564-1590`). That runs on release, a move with no button pressed, Escape (`:2529`) and window deactivation (`:4884-4890`). Each of these paths takes the screen, so the window keeps no lingering ghost state.
- The strip's lifted look (`pointerEvents:none`, `zIndex`, `filter`, `transform`) is removed only by `slideWith.check()` (host.js:350-354). That needs a later refresh of the tabs copy that reads `tabSlide` as null.
  - If that refresh is cut by the 50 ms budget, or the copy restarts mid-commit, the styles stay until the next drag.
  - Also, `check` returns without removing its listener when the press never became a drag (host.js:352: `if (started) end(); return;`). The listener leaks until the next press, which is minor.
- I did not reproduce the stuck ghost. Confirm by watching stderr for `perch-native: mod tabs was stopped half-way` during a drag.

### Proposed fix (smallest, cause-aligned)
1. **Take drag geometry out of `WINDOW`.** Publish `slide` (and `pointer`) under their own part, for example `const DRAG: &str = "drag"`. Bump it from `Workspace::drag_moved` and `forward_pointer` through a cheap setter, and keep it out of `WindowState`'s equality.
   - Change `tabSlide` and `pointerFollow` to `reader(DRAG, …)`, and read `draggingId` in `workspace_tabs` from the DRAG data. `draggingId` only changes when the pointer crosses the strip edge, so the setter can bump `WINDOW` only on that flip.
   - Stop calling `cx.notify()` on every move in `drag_moved` (`workspace.rs:1559`). Notify only when `drop` changes kind. Without the notify, the Workspace re-render and `sync` no longer run per move.
   - Files: `src/mods/perch.rs`, `src/workspace.rs`.
   - Test: a counting test in `tests/tab_order_window.rs` that drags across three tabs and asserts that the pane-header and navigator copies saw no refresh (or that `revisions["window"]` did not move) while the strip still slid.
2. **Native strip order must keep the dropped slot.** Either drop the nesting from `shown_strip_of_workspace` for the strip, as the web's strip does, or keep it and make the strip follow the web's `applySessionOrder`, so the drop slot is the final slot.
   - This is a **UX decision**: the module header of `tab_order_window.rs` documents nesting in the strip on purpose ("each sub-session straight after its lead").
   - Test: in `tab_order_window.rs`, drag a sub-session tab two slots left and assert that `strip()` equals the dropped order.
3. In `host.js:350-354`, call `listeners.delete(check)` when the slide is null and not started, so the listener does not leak after a click.

## 2. "Vertical tabs" cannot be reordered
- No vertical tab layout exists. The code has no `vertical tabs` setting (grep across web and native), and `layouts/main.json` has only sidebar, main and drawer. `UI-UX-DIRECTION.md:217` keeps horizontal tabs. `parts.tsx` and `layoutState.ts` hold no drag code: `parts.tsx` holds the row menu and long-press, and `layoutState.ts` holds the layout's hide, stack and resize clicks.
- The vertical session list is the sidebar. Its row drag is `dnd()` / `beginReorderDrag` (`overview.tsx:128-163`), which reaches native through `followPointer` (host.js:386-419) and `pointer.follow` (`workspace.rs:3218-3233`). Row reorder already works natively in project organize: `tests/tab_order_window.rs` covers it.
- The drag is off when:
  - organize is **List**: `draggable={… && group !== "list"}` (`overview.tsx:220`);
  - **Sort by attention** is on: `reorderable: can_reorder && !sort_by_attention` (`navigation.rs:1135`; web `navigation.ts:240`);
  - the host lacks `ORDER_CAPABILITY`, or the local host has no `hostname` yet (`navigation.rs:1120-1122`).

  The web behaves the same in each case.
- So in List mode or with attention sort on, the user's report is expected behaviour shared with the web. If they want reorder in List, the change is to allow `group === "list"` in `overview.tsx:220`, with `moveRow` writing the host-wide order. That is a product decision.

## 3. Hover-only row actions stay after the pointer or window leaves
- The row's ⋯ and fold buttons show through `opacity-0 group-hover/row:opacity-100` (runtime.mjs:13664). The engine turns that into GPUI `group_hover` (`gpui-kit/crates/shell/src/materialize.rs:1732`). GPUI evaluates it per frame from `mouse_hit_test`, through `HitboxId::is_hovered` → `hit_test` (`vendor/gpui-pre/src/window.rs:782-811`).
- `dispatch_event` updates `mouse_position` on Move, Down, Up, Scroll and Pinch, but on **`MouseExited` it keeps the last in-window position** (`window.rs:5501-5504`). Each frame then hit-tests that stale point again (`window.rs:3618`, `5794-5798`), so the row stays "hovered". This lasts until a new move arrives inside the window.
- The macOS tracking area is `ActiveAlways` (`gpui-pre-macos/src/window.rs:2511-2517`), so moves still arrive while the window is inactive. However, `on_hover_status_change` is a no-op on macOS (`:2053`), and `is_window_hovered` maps to `is_window_active` on macOS (`window.rs:2864-2872`). Nothing clears hover when the pointer leaves. The web's `:hover` clears on leave natively.
- **Fix:** in `vendor/gpui-pre/src/window.rs`, in the `MouseExited` arm, set `self.mouse_position` to a point outside the window, for example `point(px(-1.), px(-1.))`, then call `self.refresh()`. Mark it `PERCH:`. It is one line where the cause is, and it fixes every hover in the window: rows, tabs, buttons.
  - The guard `captured_hitbox` keeps an active drag hovered.
  - Test: a gpui-pre or perch-native headless test that sends MouseMove onto a sidebar row, then `PlatformInput::MouseExited`, and asserts the row's ⋯ button is no longer at opacity 1 in the probe output.
- On window **deactivation** with the pointer still over the row, the hover staying matches browser behaviour. If that should also clear, add `cx.refresh()` plus the same reset in the Workspace activation observer (`workspace.rs:4884`). That is a UX call.

Status: DONE_WITH_CONCERNS
Summary: Root causes 1a, 1b and 3 are proven from code. 1a: each move re-publishes the whole `WINDOW` part, so most mods refresh twice per pointer move. 1b: native nests sub-sessions in the strip and the web does not. 3: gpui-pre keeps a stale pointer position on `MouseExited`. 1c (stuck ghost) is inferred. Bug 2 is by-design gating (List organize or Sort by attention), shared with the web.

Unresolved questions:
1. Which view does the user call "vertical tabs": List organize, project tree with Show terminals, or something else? If it is the project tree with attention sort off, reorder should work, and a repro is needed.
2. Should the strip keep sub-sessions nested after their lead (current native, and documented in `tab_order_window.rs`) or follow the web's free order?
3. Should hover clear when the window deactivates but the pointer stays over it?
4. The 1a and 1c costs are not measured. A release build with a stderr watch for `stopped half-way` during a 3-pane drag would confirm both.
