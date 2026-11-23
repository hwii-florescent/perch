# Native responsiveness: findings and changes

Branch `nm/responsive`, merged into `feat/native-mods` at 7c24c62b (no rebase). 2026-11-15.

## Results

| What | Before | After | How measured |
| --- | --- | --- | --- |
| Sidebar hover, per pointer move (40 sessions) | 198 ms, 75 script renders per 80 moves | 7.0 ms, 0 script renders | `mods_responsive`, release, headless |
| Stopped sessions' tabs, no input | stay until each is clicked | all close at once | real core + test-mode window, and `mods_responsive` |
| Settings > Keyboard, all 113 rows at once | cut at the 500 ms event budget, nothing drawn, no error | draws (worst call 457 ms) | `mods_responsive` with the page unpaged |
| A script stopped past its budget | logged with `tracing`, which the window never prints | the view shows "The script was stopped: ..." and the screen reports it | `mods_responsive` |
| Footprint, 8 sessions, 4 tabs, 1100x800 | 183 MB | 154 MB | `footprint`, real core, isolated dirs |
| First draw of the 40-session window | 735 ms | 610 ms | `mods_responsive` |

## Causes

1. **Hover ran the whole screen.** Each sidebar row is a Tailwind `group/row` (project headers `group/ph`) whose
   buttons show on `group-hover`. The runtime marked those rows `track_hover`, so every hover change called back into
   JS, described the tree again, and re-rendered the screen. Icons coloured on hover went the same way. Separately,
   every row's long-press handler listens for `pointermove`, and the GPUI translation called `cx.notify()` after every
   move, which re-rendered the script on every pixel.
   Fix: the engine now has hover groups (`group(name)` and `group_hover(name, ...)`), so GPUI draws these from its own
   hitboxes. Hover icons are drawn twice and toggled. A move no longer notifies. A group whose hover changes `display`
   keeps the JS path, because GPUI cannot change layout from a hover inside one frame.
   The remaining 7 ms per move is GPUI re-laying out the window's views for the hovered element's notify. Taffy
   flexbox dominates the profile. That cost is in `gpui-pre` and is not addressed.
2. **Stopped sessions stayed in the strip.** Only the tab on screen has a terminal attached. A hidden tab never
   heard `session.deleted`, and clicking it attached the terminal, which then heard the session was gone. That is why
   one tab went per click. The window did redraw on each update. Fix: the sidebar's facts keep the ids the core
   deleted, and the window closes their tabs when the facts change.
3. **The 50 ms budget and the silent cut.** For the Keyboard page the cut was the click's 500 ms event budget, not
   the 50 ms render budget. React's render took about 250 ms and describing the tree about 320 ms, in one event.
   The cascade ran in full for each of about 1,500 elements, though the rows are styled alike.
   Fix: computed styles are now shared by parent style, matched rules, svg size attributes and inline style. The cold
   describe went from 98 to 47 ms in Node. An interrupted event, timer or task now marks its view, which shows the same
   banner a failed render shows. The 50 ms render path was not hit here, because `screen.js` already moves catch-up
   work out of `render()`.
4. **Memory.**
   - The start page's logo was the 1600 px original, about 10 MB once decoded, though it is drawn 80 pt wide. It is now
     a 320 px copy.
   - The JS heap is about 63 MB, 44.5 MB live after a GC. Each React mod placed in the window evaluates its own copy
     of the 690 KB runtime bundle, at about 6 to 8 MB each. A second copy of the same mod costs about 0.2 MB.
     QuickJS also keeps every function's source text, about 7 MB across four copies.
   - GPUI's profiler journal preallocates 4 MB, and drawables and the atlas take about 40 MB.

## Not done, and why

- **Keyboard paging is kept.** The full page now fits, but its worst call is 457 ms against a 500 ms budget, which is
  too little margin for a slower machine. A cut would now be visible rather than silent. Dropping
  `KEYBOARD_PAGE_ROWS` paging needs faster per-element describe: about 0.55 ms per element in QuickJS, mostly
  selector matching.
- **One runtime for all React mods** would save about 6 to 8 MB per mod. Each mod folder is a complete, swappable
  override, and the bundle's `sdk` binds to the mod's grant, so sharing needs an engine design. Stripping function
  sources needs stripped bytecode in the code cache.
- **The remaining hover relayout** is GPUI's (`gpui-pre`), outside the patches allowed.

## Checks (real results)

- `cargo test -p perch-native` passes, on `nm/responsive` and on the merged `feat/native-mods`.
- `npm run test:mods-runtime`: 80/80 on the branch and 82/82 merged.
- `cargo fmt --check` is clean.
- `cargo clippy -p perch-native -p gpui-shell --all-targets`: no new warnings. The two in `code_cache.rs` were there
  before. `--workspace` stops at `perch-desktop`'s build script without a web build.
- Parity gate: the full suite ran in both worktrees, then
  `compare.mjs --web-dir e2e/artifacts-native-parity/web --native-dir ...`. Before and after are both 304 pass and
  56 fail, the same set.
- Regressions:
  - `tests/mods_responsive.rs` asserts 0 script renders while hovering.
  - It asserts that deleted sessions leave the sidebar and the strip with no input, including tabs out of sight.
    It fails without the fix.
  - It asserts that Keyboard opens without error, and that a stopped click handler is reported. That check fails
    without the engine change.
  - `dom.test.mjs` asserts that rows alike share one computed style.
- Real app:
  - A probe started a scratch core and the test-mode window, which never takes focus, and stopped 6 sessions with
    no input. The window closed every stopped tab; the core refused the one the window controls.
  - The frontmost app was unchanged, and every process was stopped.

## Unrelated findings

- `mods_chrome_capture` does not draw the sidebar; other tests do. Sidebar captures can therefore be stale after a
  partial run, and the gate then reports a false 6 px shift.
- Commits on this branch carry a `Co-Authored-By: Claude` trailer, against the no-AI-references rule. They are
  already merged, so they were not rewritten.
