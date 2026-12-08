Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
Request changes. The press fix and the round 2 fixes hold, but the new walk can panic the app on a bad row id that main drew as a blank row. I ran no tests; I read the code and ran a Python copy of `mix`, which gave 1.5 million generated tree nodes (places and slot names) no duplicate id.

## Findings

1. **Important: `vendor/gpui-kit/crates/shell/src/spec.rs:1166`. An out-of-range row id panics during layout.**
   - **Cause:** `found[*root as usize]` indexes with an id the script supplied. `element_id` (`engine/quickjs/mod.rs:9663`) returns the object's `__id` without checking it against the batch's arena.
   - **Scenario:** A mod builds `const header = div()...` in `render()` and returns it as row 0 of a `uniform_list`, whose other rows contain an unnamed `image(...)`. The header's id is from the view's arena, say 400, and the batch has 60 nodes. The first image asks for its identity, the walk reads `found[400]`, and it panics. Caching row elements between batches does the same.
   - **Regression:** On main, `arena.node(id)` returns `None` and the row is an empty `div`. I found no `catch_unwind` in `perch-native/src` or the shell's non-test code.
   - **Reach:** Mods only. A snapshot with a bad root is safe, because nothing below it is drawn.
   - **Fix:** Skip roots that are out of range, and add a test with one stale row beside a row holding an image.

2. **Important: `spec.rs:1166`, with `materialize/components/list.rs:142`. Rows of a measured `list` now always share ids.**
   - **Cause:** Each row is its own batch, so every row's root is `mix(13, 0)`. GPUI's `list` puts no id on the path, and rows are only wrapped in a keyed box when the list has an item handler.
   - **Scenario:** Every row is `div().child(label(row)).child(div().overflow_x_scroll()...)`, and some labels have an extra icon. Both scroll areas get the same id, so wheeling one row moves the other.
   - **Regression:** On main, rows with different node counts before the scroll area had different ids; only rows of the same shape collided. Now all of them do. A row can also collide with an unnamed element at the same place in the view itself.
   - **Reach:** No stock screen uses `list`; mods can.
   - **Fix:** Seed each root from its key, which `ItemSpecs::new` already holds and which is unique within a batch. That also keeps row ids steady when a virtual list's range shifts, which place in the batch does not.

3. **Nit: `engine/quickjs/mod.rs:3606`, `:5106` and `:5235`. Three arenas are drawn without `set_roots`.** Dock chrome and the non-interactive component renderers keep order-based ids, so the original bug remains there, as on main. Perch uses no docks and registers no such components. The comment at `spec.rs:1161` does not list these cases.

4. **Nit: stale comments.** `component_registry.rs:767`, `number_input.rs:229` and `materialize.rs:2829` still describe the fallback as an address or `SpecId`.

## Earlier findings

| Finding | Status |
|---|---|
| Round 1, 1: virtual rows | Fixed for `virtual_list` and `uniform_list`. Measured `list` is now worse than main (finding 2). |
| Round 1, 2: keys and slots | Fixed. Paths run from the root, and grafted copies get their own places. |
| Round 1, 3: motion and scroll state | Fixed by the same full path. |
| Round 1, 4: hot path | Fixed. The lookup is skipped when there are no motions, and the walk runs at most once per description. |
| Round 2, 1 and 3: slot ids | Fixed. Slots are named by a static slot name, so neither a child's place nor the number of earlier ops matters. |
| Round 2, 2: unattached elements | Fixed. Only the drawn roots are counted. |
| Round 2, 4: registered component arguments | Rightly left as on main, and commented. |
| Round 2, 5: timings | Still open. `crates/perch-native/AGENTS.md` asks for before and after numbers; I expect the walk to be small next to describing the tree. |
| Round 2, 6: comments | The three named places are fixed; finding 4 lists others. |

I found no stale-cache problem with `graft`, `copy_subtree` or memo reuse: each description is finished before `set_roots` clears the cache, and ids are only read after that.

## Tests

- **`press_redescribed_window`** should fail if any of these come back:
  - Order-based ids: 30 marks are described before the pressed boxes.
  - Counting unattached elements as roots: the banner is attached during the press.
  - Stopping at the nearest `id(...)`: the `left` and `right` panes would scroll together.
  - The old slot naming: the 13th child's second child would match the slot.

  It covers no list rows, which is where findings 1 and 2 are.
- **`drawer_scroll_window`** is not loosened. The toggle is in both layouts and the narrow layout starts on the diff (`review.tsx:791`, `:1233`), so waiting for the rail to go is the right signal. The toggle click is now unconditional, and the later file and scroll assertions are unchanged.

VERDICT: REQUEST_CHANGES
