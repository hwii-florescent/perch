Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
The selectors, fixture and generated bundle are sound, and the stretch check works. But the rewrite drops one thing the old assertion covered: where the tick is drawn.

1. **Important: `crates/perch-native/tests/select_popup_frames.rs:116-124` no longer checks the tick's position.**
   - **What changed:** the old code took the tick's drawn right edge, so a tick that was not one row padding (plus the scrollbar) from the list's edge failed. The new code uses only the tick's width.
   - **Failure scenario:** the list's box and labels stay correct, but the rows are laid out wider than the list's content area. The tick then moves into the scrollbar gutter, or past the list's edge where it is clipped. Every label keeps its place, so the new test passes.
   - **Evidence:** I replayed both formulas on the recorded native boxes with the tick moved 6 px right.

     | State | Expected room | Old formula | New formula |
     | --- | --- | --- | --- |
     | `open` | 14.4 px | 8.5 px (fails) | 14.5 px (passes) |
     | `long-list` | 20.4 px | 14.5 px (fails) | 20.5 px (passes) |

   - **Why the parity gate doesn't cover it:** it checks tick x for lists that don't scroll. The only scrolling select state, `long-list`, already fails there, and the review's dropdowns are not named in it. This test was the only passing check on the tick in a scrolling list.
   - **Fix:** keep the new width check, and also assert for each `select-option-check:` record that `right(&settled) - right(&r.bounds)` is within 1.5 px of `want`.

2. **Nit: `crates/perch-native/tests/select_popup_frames.rs:116-123` (gap and tick arithmetic) never decides a result.**
   - **Cause:** the chosen row is not the widest in any of the six cases. It is "Perch" in the three demo states, "All files · 88" in both file pickers, and "Working tree" in Compare.
   - **Failure scenario:** `ROW_GAP` could be 0, or the stock `gap-3` could change, and all six cases would still pass.
   - **Fix:** set `"value": "catppuccin-mocha"` in the `described` state (`e2e/native-parity/fixtures/select.json:65`). Its row is the widest, so both the frame test and the parity gate would then cover the gap and tick.

3. **Nit: two descriptions are out of date.** The header at `crates/perch-native/tests/select_popup_frames.rs:3-5` and the note at `e2e/native-parity/fixtures/select.json:4` still say the list is as wide as its labels. A description can now set the width, and the header's case list omits `described`.

**What I checked and found correct**
- **Selectors:** they match both row shapes in `main.tsx:200-206`. The wrapper span has no `truncate`, and the tick has no child spans. No current caller passes a label containing a nested `span.truncate`, so nothing collides. The native selector engine supports every form used.
- **Width arithmetic:** `gap-3` is 12 px, and the tick's width comes from its probe. Stretching the recorded `open` list to 330 px gives 178.5 px of room, matching the author's figure. `right-edge` gives 71.5 px and `described` gives 69.5 px, so both would also fail.
- **Fixture:** `described` passes `compareDocs` on the existing artifacts in both themes, with 17 of 17 elements and none missing or extra. Only `long-list` fails, by the known 6.53 px.
- **Bundle:** `NAMED_ELEMENTS` imported from the committed `runtime.mjs` equals the table for every screen, and the diff is one line.
- **Formatting:** `rustfmt --check` and `git diff --check` are clean.

I did not run the native test binaries or rebuild the bundle, because both write files. The replay figures come from artifacts already in this worktree.

VERDICT: REQUEST_CHANGES
