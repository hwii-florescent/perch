# Select popup bugs (native review drawer): causes, fix, test

Branch `native-select-popup-bugs` (worktree `~/.perch/worktrees/perch/native-select-popup-bugs`), commit `e5d0ac4a`. Not merged, not pushed.

## Causes (proved frame by frame)

Evidence comes from a headless probe that records the list's box on every frame GPUI draws. It hooks the stage's render, because a GPUI test window also draws inside `flush_effects` whenever it is dirty, not only on an explicit `window.draw`. Before the fix:

| Case | Frames after the click |
| --- | --- |
| Parity demo (floating) | 2 frames at (0, 800), 1280 wide, then (520, 229) 224 wide |
| Review "Working tree" (Compare), tab 900 | 3 frames at (0, 0), 900 wide, then (11, 72) 225 wide |
| Same, drawer 420 | 3 frames at (0, 0), 420 wide, then (11, 101.5) |
| File picker, 88 files, tab 900 | 3 frames at (0, 0), **900 × 2667**, then (261, 72) 368 × 320 |

1. **The box at the window's top (symptom 3) and the "expanding" (symptom 1)** came from the stock Select (`packages/web/src/stock-ui/select/main.tsx`). Opening committed the portal with `style = {}`, and a `useLayoutEffect` measured the trigger and then set `position: fixed`, `left`, `top` and `maxHeight`.
   - In a browser that effect runs before paint.
   - On the native runtime it does not: an effect that measures a box older than the tree is put off until the next frame (`measured` in `dom.mjs`). So for 2–3 frames the list was drawn unplaced. In a region screen (the drawer) the portal goes to the window layer (`window_layer_of`, the `gpui::anchored()` at (0, 0) in `materialize.rs`), so it sat at the window's top-left, full width and uncut. With 88 files it was 2667 px tall until `maxHeight` arrived.
   - The shell's `anchored()` only places that layer. It is not at fault.
2. **The left edge landing in different places (symptom 1)** came from a second layout effect. It measured the list's own box and slid it left when the list passed the right edge. That measurement is of a new element, so it is put off another frame: the list was first drawn under the field, then moved. Whether it moved depended on the list's width against the room to the right.
3. **Too much room on the right (symptom 2)** came from `minWidth: rect.width`: the list was stretched to the field. The review's file field is `flex-1`, so in a wide review the list was far wider than its paths, and the tick (`justify-between`) sat at the far edge. Probe: the field was 356 px, the labels were at most 150 px, and the list was 356 px.
   - The other 6 px beside a scrolling list is the app's scrollbar gutter (`--scrollbar-size`). The web reserves the same room, so it is parity, not a bug.

## Fix (the shared component only)

All in `packages/web/src/stock-ui/select/main.tsx`, so the web and every native stock screen change together. I did not edit `review.tsx`, `diff/*` or the review's mods.

- The list is rendered only once its place is known (`place` state, null until the trigger is measured). On the web this changes nothing: the layout effect still runs before paint. On native, the frame before shows no list, never an unplaced one.
- The list sits in a `position: fixed` flex row spanning the window less 8 px each side, after a spacer whose basis is the trigger's left edge (`flex-shrink: 1; min-width: 0`). The list itself has `flex-shrink: 0` and `max-width: 100%`. When it would pass the right edge, the spacer gives way first, so the layout keeps the list inside the window in the same frame. The effect that measured the list and slid it is gone.
  - The row has `pointer-events: none` and the list `auto`, so presses outside still close it.
- `minWidth: rect.width` is removed: the list is as wide as its longest label plus the menu items' 0.9 rem padding, the same as `menuItem`.
- The effect that scrolls the highlighted row into view now also depends on `place`, so a long list still opens scrolled to the chosen option.
- Rebuilt with `npm run build:mods-runtime`. `runtime.mjs` rebuilds byte-identical from HEAD's source, so its diff is the Select change plus minifier renaming.
- Updated the `select.json` fixture note: "not stretched to the field".

After the fix every case draws its list in the same box on every frame from its first, for example the 88-file drawer at (44, 101.5), 368 × 320, already slid inside the 420 px window.

## Test

`crates/perch-native/tests/select_popup_frames.rs` (release, offscreen, no core, no focus). It runs these cases:
- the parity demo's `open` and `right-edge` states;
- the review's file picker with 88 files in a 900 px tab and in a 420 px drawer (the window as wide as the drawer, so the slide happens);
- the review's Compare picker.

For each case it asserts:
- every drawn frame of the list equals its settled box;
- the list is inside the window;
- the widest row's content ends one row padding (plus the scrollbar when it scrolls) before the list's right edge.

It fails on the old Select ("open: the list's 0th frame…": (0, 800), 1280 wide) and passes on the fix.

Supporting changes in `tests/common/parity_screens.rs`:
- per-frame capture: `collect_frames` / `take_frames`, recorded in `Stage::render`;
- `ScreenFixture::with`, which adds a state with its own steps, props or window;
- a `clickTestId` step that clicks an element the parity table does not name.

The review's list is named for the probe through a test-only copy of the review mod with `alsoNamed: ["select"]`, written in the scratch folder. The repo's review mod is untouched.

Other checks, all passing:
- `mods_floating_gate` for the select (16 states) and `review_placements` (12 states);
- the web `src/components` vitest run (349 tests, including the Select's: the slide test now asserts the row, spacer and list structure, since jsdom has no layout);
- `npm run test:mods-runtime` and `check:stock-ui`;
- `cargo fmt --check` and clippy, with no new warnings.

## Concerns

- **Render budget, not proven equal.** With the machine at load average 31 (other builds), opening the 88-file review hit the 50 ms render budget ("interrupted") in 2 of about 5 runs. The interrupt was in the review's whole-tree build. So the test lifts the script budget (`probe::set_budget`) and checks placement only. I did not measure the old code under the same load. The fix adds two plain elements and removes at least one commit per open (the slide), so it should not cost more, but that is a claim, not a measurement. No pointer-move work was added.
- **Look change on the web too.** The list is no longer at least as wide as its field. A list whose labels are shorter than the field is now narrower than the field (the demo's list is 166 px under a 224 px field). This is what symptom 2 asked for. If the owner wants the field's width kept for narrow fields, the alternative is to stretch only fields up to some width.
- **Web parity references are stale.** The native references and the select's web references need `npm run parity:web` in `e2e/` before `compare.mjs`, because the list's width changed. I did not run it (the references are generated and ignored by git).
- **Not seen in the live app.** I did not relaunch the installed app; that is for the lead after review.

Status: DONE_WITH_CONCERNS
Summary: All three symptoms came from the stock Select placing its list with layout effects that the native runtime runs a frame late, and from stretching the list to the field. The list now draws only once placed, inside a flex row that slides it inside the window in the same layout, and it is sized by its labels. A frame-by-frame regression test covers the demo and the review's pickers with 88 files.
Concerns: the render budget under heavy load is unmeasured against the old code; the list can now be narrower than its field; the web parity references need regenerating.
