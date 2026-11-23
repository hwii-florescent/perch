# Brief: native scrolling, non-scrollable boxes scroll and overlays let the wheel through

Owner, 2026-11-16, native client (`feat/native-mods` release build). Screenshot: `scroll-fixes/owner-add-project-scrolls.png`
(Add project dialog over a terminal). Rules: `agent-rules.md` in this folder (no AI trailers, never push, headless and
isolated, no focus stealing, clean builds after testing, clean up processes). Worktree: create
`/Users/hwiii/Github/perch-wt/scroll-fixes` on `nm/scroll-fixes` from `feat/native-mods`, then
`git submodule update --init third_party/ghostty`; `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig`; `CARGO_BUILD_JOBS=4`.
Other sessions touch the runtime (`nm/inline-fix`, `nm/native-polish`, `nm/editor-p2`); keep your change small, merge
early and on top of theirs.

## Seen

1. **Boxes that should not scroll do.** Throughout the native app, elements that do not scroll on the web move under
   the wheel/trackpad. Example: the Add project dialog scrolls as a whole when the pointer is outside its folder list
   (the list itself is the only scroller on the web). Find the runtime rule that makes them scrollable (overflow
   translated to a scroll container where the web has `overflow: hidden`/`visible`/`clip`, a scroll wrapper added
   around content-sized dialogs, or rubber-band/elastic scroll on boxes whose content fits) and fix it so only
   elements the web scrolls (`overflow: auto|scroll` with content larger than the box) take the wheel.
2. **The wheel goes through overlays.** With the dialog open, the terminal behind it scrolls too. A modal dialog,
   menu, palette or any overlay that covers a point must take the wheel (and clicks, hover) at that point; the
   background pane must not receive it, as on the web (modal backdrop blocks events). Check the terminal view's
   scroll handler and how overlays are hit-tested (GPUI `occlude()`/`block_mouse_except_scroll` vs plain divs).

Earlier work: the session-fixes run made "nested scroller takes the wheel" (inner scrollers consume the event); keep it.

## Done means

Tests: a non-scrolling box with fitting content does not move under a wheel event; a box with `overflow: hidden`
does not scroll; the Add project dialog does not scroll outside the list; a wheel over a modal does not reach the
terminal (its scroll offset stays). `cargo test -p perch-native` (alone), `npm run test:mods-runtime`, fmt, clippy no
new warnings, full parity gate with no unaccepted failures. Local conventional commits on `nm/scroll-fixes`, merged
into `feat/native-mods` in `/Users/hwiii/Github/perch-wt/native-mods` (merge commit, no rebase). `perch report`,
`cargo clean`, remove your worktree (keep the branch), stop.

## Next steps (checkpoint 2026-11-16, paused for the usage limit)

State: worktree `/Users/hwiii/Github/perch-wt/scroll-fixes` on `nm/scroll-fixes` (from `feat/native-mods` bb940faa), `target/`
cleaned, `npm ci` done there. No commit yet: the only change is an uncommitted, deliberately failing reproduction in
`crates/perch-native/tests/mods_chrome_screens_window.rs` (`add_project_scroll`, plus a `wheel(x, y, lines)` helper).

Found so far:
- Item 1 reproduced: in the Add project dialog (stock `Dialog` panel: `grid max-h-[85vh] overflow-y-auto p-4`, drawn as a
  flex column by `describe.mjs`), a wheel over the path row or Use this folder moves the whole panel by exactly 32 px
  (crumbs y 201 -> 169) although its ~545 px of content fits the 700 px window. 32 = the panel's 16 px top + bottom padding,
  so look first at how GPUI's `content_size` (child extents, `vendor/gpui-pre/src/elements/div.rs` ~1990) plus the padding
  (`clamp_scroll_position`, ~2473) compares with the box for this panel, and at which child sticks out (an absolute or
  full-size child, `snapColumns` pixel overrides, the `flex-1 min-h-[13rem]` folder browser). The panel has no probe id;
  give the panel an event handler or `data-testid` in a scratch edit, or dump `kit.scroll.item_bounds`, to see child bounds.
  The fix belongs in the shared translation (`mods-runtime/react/gpui.mjs`/`describe.mjs`, then `npm run build:mods-runtime`
  and commit the generated `mods/react-runtime`), not in the dialog.
- Item 2 not yet reproduced: with the dialog open, a wheel on its rows did NOT move the terminal in the first run (the
  assertion on the terminal passed before the dialog assertion failed), but the control (a wheel over the terminal with
  nothing covering it) had been sent downwards at the bottom of history and so proved nothing; it now uses `wheel(.., 3.)`
  (up). Re-run to see whether the terminal really stays put under the in-sidebar dialog overlay, whose backdrop only stops
  presses (no `occlude`/`block_mouse`), and fix it in the overlay translation (`gpui.mjs` `blocks_pointer`/`underPointer`
  paths) or `terminal/view.rs:2933` (`on_scroll_wheel` already honours the hitbox, so occlusion of the overlay is what matters).
- Still to do: tests for fitting content / `overflow: hidden` boxes not moving (add to `mods-runtime/react/test/gpui.test.mjs`
  or `mods_screens.rs`), `cargo test -p perch-native` alone, `npm run test:mods-runtime`, fmt, clippy, parity gate, commits,
  merge into `feat/native-mods` (merge commit), `perch report`, `cargo clean`, remove the worktree (keep the branch).
- Remove the `DUMP_PROBE` debug block in `add_project_scroll` before committing.
