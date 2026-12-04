**VERDICT: REQUEST_CHANGES**

The behaviour change is sound. All 128 commands now have exactly one row: 113 web commands plus the 15 native-only ones, which I counted from `ACTIONS`, `SHORTCUTS` and `SETTINGS_ORDER`. F6 can be rebound from the page. `hasOverrides` matches the web's rule (`KeybindingsSection.tsx:49`). The new "New session" wording is true for the native app: the stock launcher picks a project, then offers agents, terminals, a browser and a file. Two things block a pass:

- **The gate barely checks the new group.** Its `keyboardNativeOnly` check is much weaker than its own docs say.
- **Clippy most likely has a new warning, and the report records no checks for this commit.** I did not run clippy.

I re-ran the gate's compare functions in memory on the current `settings.keyboard` artifacts. The report's numbers hold: 261 native stops, of which 20 belong to the group, leaving 241 that equal the web's. The visual check has 279 failures: 247 are the "x +3" shift and 32 are extra elements (1 card, 1 title, 15 rows, 15 row titles). No text difference is left, so the old "New session" title mismatch is gone. The accepted-failure reasons are true.

## Findings

1. **important: the gate lets a broken group pass.** `e2e/native-parity/compare.mjs:308-314`, `e2e/native-parity/fixtures/settings.json:142`. The check only requires at least one matching stop, all in one contiguous run. I fed it these on the real capture and every one passes:
   - only 1 of the 20 group stops present;
   - the group placed first, or between Global and Tabs;
   - the group's stops reversed.

   The visual result for this state is blanket-waived by `accepted-failures.json`. So the group's rows, their order and their place on the page have no gate coverage at all; only the `keymap.rs` data test checks them. The docs also claim more than the code does:
   - `compare.mjs:297` says "they must all be in the native list", but the code doesn't check that.
   - DECISIONS, NATIVE.md and `keymap.rs:657` say it is the "last group", but `compare.test.mjs:282` explicitly accepts "in one run, anywhere".

   Fix: require the run to end the native list and pin its expected stop count (20) or its exact list in the fixture.

2. **important: likely new clippy warning.** `crates/perch-native/src/keymap.rs:538-541`. The doc comment on `SETTINGS_ORDER` is now followed by a blank line before the `const`. That triggers `clippy::empty_line_after_doc_comments`, which is on by default in clippy 0.1.97 (the installed one). This breaks AGENTS.md's "no new warnings" and phase 5's acceptance ("every check in step 2 passes"). `cargo fmt --check` is clean.

3. **important: the report's Follow-up lists no checks for this commit.** `plans/261202-1818-native-tab-navigation/reports/phase-05-report.md:62-65`. It names tests but records no pass counts and no clippy, fmt, `npm test` or `cargo test -p perch-native` runs. Two related points are stale:
   - `compare.test.mjs` now has 24 tests, not the "23 pass" at `:30`.
   - Section 2 (`:20`) and the Unresolved questions (`:57-60`) still describe the 15 commands as having no row, and still ask the two questions this commit settles.

4. **important: the Tab-press budget is nearly used up.** `crates/perch-native/tests/screen_engine_measure.rs:790-830`, `docs/NATIVE.md:132`.
   - The test asserts a 90th percentile of at most 16 ms. The reported median is 14.4 ms and the worst 15.3 ms, so there is about 0.7 ms of headroom.
   - The 20 new stops raised the median from 12.5 ms to 14.4 ms, so the cost grows with page size.
   - The measure is taken with no edited rows. A person who changes bindings adds a clear or reset stop per row.
   - The 90 forward and 90 backward presses never reach the new group at the end of the page.

   Report the 90th percentile and measure a page with edited rows, or treat this as a known risk.

5. **minor: the F6 assertion cannot fail on what it claims.** `crates/perch-native/tests/keyboard_nav_window.rs:439-444`. While any modal screen is up, every key except Escape goes to the screen (`workspace.rs:3067-3087`). So "F6 went to the recorder, not to the window" holds whether or not a recording is running. Only the Tab assertion after it (`:446-450`) tests anything. Recording F6 on `focus.region.next` is also a no-op, because F6 is already its default and `record` just removes the override. The report's "F6 goes to the recorder, not to the window" claim overstates the test. Recording F7 and checking the saved binding would prove more. Also, `rig.press("f6")` at `:439` is the only press in the test whose result isn't asserted.

6. **minor: a doc comment ended up on the wrong function.** `keyboard_nav_window.rs:214-216`. "Presses Tab until the ring is over `id` (fails after 60)" now documents `shift_tab_to`, which presses Shift-Tab and stops after 80. `tab_to` at `:226` has no doc.

7. **minor: the page-count assertions are loose.** `keyboard_nav_window.rs:414-418` and `screen_engine_measure.rs:858`. Both say 261 stops in their comments but only assert `> 200`.

8. **minor: stale comment.** `crates/perch-native/mods/settings/main.js:95` (`ponytail:` note) still says "the page itself now draws all 113 rows (one section)". It is now 128 rows in 11 groups.

9. **minor: AGENTS.md doesn't mention the new group or the regex.** `crates/perch-native/AGENTS.md:49-50` says only that the page lists `SETTINGS_ORDER`. A new native-only command will join the group by itself. The gate then fails with a plain "order … (end)" difference that doesn't point at `keyboardNativeOnly`, which repeats `all_shortcuts() − SETTINGS_ORDER` by hand.

10. **minor: each client's Reset all touches bindings the other's page hides.** `crates/perch-native/src/mods/perch.rs:2656` and the web's `KeybindingsSection.tsx:49`.
    - The web's Reset all is now enabled by, and wipes, native-only bindings such as a rebound F6.
    - Native's Reset all is enabled by web package-command bindings that its page cannot show.

    This is the web's own rule and partly existed before. This commit makes native-only bindings an ordinary page action, so it is worth one line in NATIVE.md.

## Checked and true
- DECISIONS.md:30-33, NATIVE.md:122 and :127-130, MOD-SDK.md:494 and TESTING.md:496 and :520 match the code.
- The `parity.rs:547-551` fix matches the web walk: an empty modal gives `[]`, as `web-reference.spec.ts:268-269` does. It cannot pass a modal that has controls, because an empty list passes only for a state marked `keyboard: "none"` (`compare.mjs:327`).
- The `mods_screen_data.rs` lists are consistent with the new wording.
- `perch.rs` takes only shared borrows of the same data, so it cannot panic on a double borrow.

## Not run
I ran no `cargo` builds or tests (they write to `target/`) and not `compare.test.mjs` (it writes temp files). Finding 2 rests on the lint's known default, not on a clippy run. "54 of 54" is confirmed only for the `settings/keyboard` state.
