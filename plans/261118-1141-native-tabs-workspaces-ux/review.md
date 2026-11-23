# Code review: feat/native-mods, 5d16b8fd..HEAD (e58fa323)

Scope: `git diff 5d16b8fd..HEAD -- ':!crates/perch-native/mods' ':!**/runtime.mjs'` (56 files). Checked against
`plan.md` acceptance criteria, `crates/perch-native/AGENTS.md` hard rules and root `AGENTS.md`. Read-only: no source
edited and no test suite run. One measurement was taken (finding 2). Line numbers are at HEAD of the worktree.

**Counts: 0 Critical, 4 Important, 5 Minor, plus 3 verification gaps.**

The persisted-state migration has no data-loss bug that I could find. Old `files` and `native-last-tabs.json` are
read only when `tabs.strips` is absent. The old file path resolves to the same location as before
(`user_dir().join(".window.json")` → parent → sibling). `serde_json` is built with `preserve_order`, but IndexMap
equality ignores order, so `Chrome::set_tabs` does not rewrite the file on every frame. A strip that fails to parse
is skipped rather than fatal. Removing sessions from a strip waits for `connected && listed`, and put-away and ended
ids are pruned only against a full list. So the rule that unknown state is not treated as exit holds for the strip.

## Critical

None.

## Important

### 1. A tab drag still re-renders the tab strip's script on every pointer move (breaks a hard rule and AC5)

- `crates/perch-native/src/tab_drag.rs:193`: `slide_offsets` sets `out[from] = delta`, the pointer's x travel, so
  `TabDrag::slide()` (`:118`) returns a different value on every move.
- `crates/perch-native/src/workspace.rs:1627`: each move calls `perch.set_drag(self.tab_slide(), …)`, which bumps
  `DRAG` (`mods/perch.rs:507-518`). The `tabs` screen reads `tabSlide()` through `DRAG`, so its script re-renders
  once per move. The ghost screen (`tab-drag`) also gets new `x`/`y` props on each move.
- The commit narrowed the re-render to two screens, down from every screen that reads `WINDOW`. But AGENTS.md says
  "drag following … must be done by the Rust side (`tab_drag.rs`) with **zero script renders**". AC5 says "follows
  the pointer with no script render per move".
- `tests/tab_order_window.rs:300` asserts `tabs` re-renders `>= 3` times, so the test locks in the violation.
- Each of those renders also calls `tip()` → `shortcutLabel` once per tab (`stock-ui/tabs/main.tsx`).
- Failure scenario: a window with about 30 tabs whose strip render takes 20-40 ms in QuickJS. A drag sends 60-120
  moves per second, so the strip lags behind the pointer, the lag the owner reported. A render that crosses 50 ms is
  cut off and the strip shows the error banner mid-drag.
- Fix direction:
  - Draw the dragged tab's follow offset and the ghost position on the Rust side (a GPUI offset or transform on the
    engine element).
  - Publish `tabSlide` only when the slot changes, so the strip's script renders once per slot change, not per pixel.
  - Then change the test to assert that slot-only re-renders happen.

### 2. `fileSignature` hashes every character of the diff inside the review screen's render

- `packages/web/src/stock-ui/review/review.tsx:161-173` and `:550` run `useMemo(() => diffFiles.map(fileSignature),
  [diffFiles])`. That is a `charCodeAt` + `Math.imul` loop over every line of every file.
- It runs inside `render()` for each new diff snapshot: every stage, unstage, refresh or comparison change.
- The core allows patches up to 2 MiB (`DEFAULT_MAX_PATCH_BYTES`), and the native diff element is built for
  20,000-line diffs.
- Measured with `node --jitless` (V8's interpreter, which is usually faster than QuickJS), with 60-character lines:
  - 5,000 lines: 11 ms
  - 20,000 lines: 45 ms
  - 50,000 lines: 112 ms
- Failure scenario: someone reviews a 20k-line change (a lockfile or vendored code) and presses Stage. The new
  snapshot pushes the review render past its 50 ms budget. The render is cut off and the review shows its last good
  render under an error banner. Stage, refresh, Viewed and the composer then appear dead until the diff shrinks.
- The other `useMemo` (`lineCounts`) does a single comparison per line, an order of magnitude less work.
- Fix direction (any of these):
  - Compute signatures only for paths in `viewedFiles`, plus the one being toggled.
  - Hash something cheaper: hunk headers, line count and content lengths.
  - Have Rust publish a per-file fingerprint with `DiffSnapshot`.

### 3. A file opened from a `term:` folder after its terminal ended moves the person to a new strip keyed by the scope

- `crates/perch-native/src/workspace.rs:783` calls `open_file`, which calls `tab_workspace(&id)`. That function
  (`:489-498`) falls through to `navigation::scope_workspace(store, scope)`.
- `scope_workspace` returns `None` once the terminal's session is gone (as its own test asserts). The code then
  falls back to `scope.to_string()`, and `enter_workspace("term:<id>:<b64>")` puts a new, empty strip on screen.
- Failure scenario (AC3):
  1. A shell `cd`s outside its workspace, and the person opens `a.rs` from the drawer. The file tab is
     `term:s1:…\na.rs`.
  2. They close that terminal. `a.rs` stays, as AC3 requires.
  3. The drawer still shows that folder (`drawer_scope` follows the active `term:` file tab). They click `b.rs`.
  4. The window leaves the workspace's strip and shows a strip holding only `b.rs`. That strip is also saved to
     `.window.json` under the key `term:s1:…` for good.
- Only the exact tab id is looked up (`self.tabs.contains(id)`), not "any tab of this scope".
- Fix direction:
  - Resolve a scope whose terminal is gone to the strip that already holds a tab of the same scope.
  - Otherwise use `tabs_of`.
  - Never use the raw scope as a workspace key.

### 4. AC3 and the migration have no runnable check (verification gap with data-loss exposure)

- No test exercises the legacy-to-new path in `with_window_state` (`workspace.rs` lines around 452-483):
  1. A `.window.json` with `files` and no `tabs`, plus a `native-last-tabs.json`.
  2. The first launch writes `tabs.strips`.
  3. The `files` key is dropped (`shell.rs` `keep()` no longer writes it).
  4. The second launch reads `strips` only.
- `grep native-last-tabs tests/` finds nothing.
- This is the one path that rewrites a user's file, after which the old shape is gone. It deserves a focused
  regression.
- AC3 has unit tests only (`navigation.rs` terminal-scope vectors). No window test checks that the drawer's Files and
  Git follow a `cd`, or that the file tab survives the terminal closing. That gap is how finding 3 got through.

## Minor

### 5. `sync_strips` from the sidebar observer can leave the newly active tab blank

- `workspace.rs:356-363` calls `sync_strips` from the sidebar observer, and the observer never calls
  `keep_in_bounds`. `sync_strips` can close the active session tab when the core lists it under another workspace.
- `Tabs::close` (`tabs.rs:473-476`) then activates the neighbour, which is often a parked pane created by
  `sync_strips` (`view: None`).
- `keep_in_bounds` is the only thing that attaches a shown parked pane, and only `on_open` and `after_change` call it.
- Failure scenario: the core moves the active session to another workspace (`workspace_id` changes in a
  `SessionUpdated`). The strip shows the neighbouring session's pane with no terminal until the person clicks
  something.
- Fix: when `sync_strips` changes the active tab of the on-screen strip, call `after_change`.

### 6. The wheel-axis latch swallows vertical scrolling when there is nothing to scroll sideways

- In `diff/element.rs:811-838`, a gesture whose first step is mostly horizontal latches `Horizontal` and calls
  `cx.stop_propagation()` before checking `self.props.wrap || dx == 0`.
- With wrap on, or when no file is wider than the view, the rest of that gesture (until a 200 ms gap) neither scrolls
  sideways nor reaches the list.
- Before this change, wrap mode returned early without stopping propagation, so this is a regression.
- Failure scenario: with wrap on, a slightly diagonal trackpad swipe does nothing for its whole length.
- Fix: latch `Vertical` when the file under the pointer cannot scroll sideways (wrap on, or `max == 0`).

### 7. The drop fallback mixes two index spaces

- `workspace.rs:1653` uses `drag.landing(...).unwrap_or(slot + 1)`. `slot` counts the drawn strip without the dragged
  tab, but `move_tab` indexes the full strip, which includes the hidden `term:` file tabs.
- `landing` returns `None` when the neighbour that was shown at the slot is gone. In that case, with hidden tabs ahead
  of the slot, the tab lands off by that many places.
- That order is then sent to the core as the person's order (`save_strip`).
- Fix: when `landing` is `None`, use no-op or end-of-strip semantics.

### 8. Strips are never pruned, and each sidebar change re-derives all of them

- `keep_tabs` (`workspace.rs:4774`) saves every non-empty parked strip, and nothing removes a deleted workspace's
  strip. Its file, review and browser tabs stay in `.window.json` for good, along with any `term:`-keyed strip from
  finding 3.
- `sync_strips` (`:2333`) clones the whole store on each sidebar notify. That happens on every `SessionUpdated`,
  including agent state ticks.
- For each strip, it then runs `sessions_of_workspace`, which costs O(S·W) for `workspace_key` plus a sidebar
  `Builder`.
- This is all Rust, so it is cheap today, but it grows with strips × sessions and runs on the busiest notification.
- Fix:
  - Drop strips whose key the core no longer lists, once `listed`.
  - Skip the sync when `store.revision` has not changed.

### 9. Ending a peek detaches a terminal that was warm before the peek

- `park_peek` (`workspace.rs:4387-4400`) sets `view = None` and `parked = true` for any peeked tab that is not shown,
  even when the pane was one of the `MAX_PARKED` warm terminals before the peek.
- Failure scenario: someone peeks at a background session of the current strip, then dismisses the peek. Showing that
  tab later reattaches it and replays it, instead of being instant.
- This is not destructive: dropping the view only detaches.
- Fix: remember whether the pane had a view before the peek, and restore that state.

## Verification gaps and process

- **vendor/gpui-pre patch:** `vendor/gpui-pre/src/window.rs:5503` adds a new `PERCH:` patch: `MouseExited` resets
  `mouse_position` and calls `refresh()`. AGENTS.md says not to patch `vendor/gpui-pre*` beyond the existing
  `PERCH:` patches without the owner. Confirm the owner signed off.
- **AC5, vertical reorder:** reordering sidebar rows by drag works only because attention sort is now off by default.
  It is still disabled in **List** organize (`overview.tsx` `group !== "list"`, per `scout/tab-drag.md`). If "vertical
  tabs" includes List view, AC5 is not met.
- **AC8:** I did not run the suites (`cargo test -p perch-native`, `npm test`, `npm run build`, fmt, clippy) in this
  review. Confirm from the implementer's run.

## Unresolved questions

1. Did the owner approve the new `vendor/gpui-pre` `PERCH:` patch?
2. Does "vertical tabs reorder by drag" include List organize?
3. Is a per-move strip re-render acceptable as an interim step, or must AC5's "no script render per move" hold before
   merge? (The test currently asserts the opposite.)
