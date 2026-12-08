**Verdict: PASS.** Both round-1 majors are fixed. Eleven of the 14 findings are fixed or declined as agreed. Findings 3 and 8 are only partly fixed. Five minor findings remain, and there are no blockers or majors.

**What I ran:**
- `compare.test.mjs`: 23 of 23 tests pass.
- The gate on the current artifacts exits 0 and prints "52 of 52 compared pass, 2 not compared", with both reasons.
- The native artifacts were rebuilt at 02:09–02:16, after the new walk in `parity.rs` was saved at 02:05. No artifact contains the cap marker.
- The tabs reason is now right: the web-only stops are exactly the review tab, the browser tab and their two close buttons.
- `keyboard_nav_window`, `keyboard_nav_terminal_window` and `git_many_files_window` pass in a debug build.
- I ran `git_many_files_window` twice in a release build:
  - Both runs: median 37.1 ms, "missed", and the second pass (every press moves the focus and runs one describe) passed.
  - Worst press: 47.1 ms in the first run, 42.7 ms in the second.
  - The first run then failed at line 347 with "load slowest 63.6 ms" (budget 50 ms). That check dates from 2026-11-21, outside this range, so it is not counted here.
- No test processes were left running. The only perch-core is the installed app's (PID 62959).

**Round 1 status:**
- **Fixed:**
  - 1: the keyboard holder is checked after every timed press, and a second pass checks movement and one describe.
  - 2: parity naming is off for the timed presses. The miss is still there at 37 ms, so it is not test overhead.
  - 4: the 90th percentile is held to 16 ms and the worst to 32 ms.
  - 6: both lists are still required, a mark that now matches fails as stale, the reason is reworded and the count is reported apart.
  - 10: the ring colour check includes alpha.
  - 12: the terminal test asserts that nothing holds the keyboard.
  - 13: both comments are corrected.
  - 14: `tab_press` restores the naming setting it found. It reads it after the timed part, which does not change it, so the restored value is correct.
- **Declined as agreed:** 5, and 7, 9 and 11 (now listed in the header of `keyboard_nav_window.rs`).
- **Partly fixed:** 3 and 8 (findings 1 and 2 below).

## Findings

**1. Minor: `crates/perch-native/tests/common/parity.rs:547`. The native walk still doesn't check that a modal screen wraps (finding 3, partly fixed).**
- **Evidence:** `let Some(active) = active else { return stops }` ends the walk the same way for every screen, even though `in_flow` is passed in. A modal screen mounted with `tabs: "edge"` instead of `"wrap"` (`screen.js:180`) leaves at its last stop. The walk then returns a full list that matches the web's, and the doc comment's "(a modal screen wraps)" goes untested. The dialog's wrap is still not covered by any window test.
- **Fix:** when `!in_flow` and `active` is `None`, push a marker such as `"(left a modal screen)"` and return.

**2. Minor: `crates/perch-native/tests/keyboard_nav_window.rs:471`. The confirmation loop still doesn't assert the keyboard holder (finding 8, partly fixed).**
- **Evidence:** only `!rig.terminal_focused()` was added. `screens_open() == ["confirm"]` says which screen is open, not which part has the keyboard. Something other than the sidebar, the strip or the terminal could take the keyboard and the loop would still pass.
- **Fix:** add `assert_eq!(rig.ws(|ws, _, _| ws.keyboard_holder().map(str::to_string)).as_deref(), Some("confirm"))` inside the loop.

**3. Minor: `e2e/native-parity/compare.mjs:307`. A walk that never ends passes silently in an unchecked state.**
- **Evidence:** an unchecked state fails only when the two lists are equal. A native list ending in `"(no end within the cap)"` (a Tab that stalls or loops) still passes for `settings/keyboard` and `tabs/files-and-pages`.
- **Fix:** before passing an unchecked state, fail it if either list contains the cap marker. Add a matching case to `compare.test.mjs`.

**4. Minor: `crates/perch-native/tests/keyboard_nav_window.rs:5-6`. The header's "the screen's own tests read those" is wrong for the Settings switch's stored value.**
- **Evidence:**
  - No test reads `perch.paneLabels.enabled`.
  - `mods-runtime/react/test/settings.test.mjs:98` stubs storage as `setItem() {}`.
  - `settings-general/main.test.tsx` only passes `paneLabels: false` as a prop.
  - The other items in the header are covered: bots-collapse in `tabbing.test.mjs`, the folded section in `.sidebar.json` near `perch.rs:4715`, and the refusal message at `keymap.rs:1845`.
- **Fix:** reword the header to say the switch's value is not read anywhere, as the `ponytail:` comment at lines 352-353 already admits. Alternatively, add a test that reads it.

**5. Minor: `crates/perch-native/tests/screen_engine_measure.rs:18` and `:779`. Two doc comments still state the old budget.**
- **Evidence:** the module header says each press "costs under 16 ms", and the `tab_press` doc says it "stays under 16 ms of script". The assertion is now the 90th percentile under 16 ms and the worst under 32 ms.
- **Fix:** change both to "the 90th percentile under 16 ms of script, the worst under 32 ms".

**Checked and fine:**
- The timed Review presses cannot pass with a broken Tab. A press that does nothing fails `assert_ne!(active)` or the one-describe check, and a press that leaves the review fails the holder check. Both checks run in debug and release, and the timed loop's measurements still run before the holder check.
- `report` and `review` are redefined late in the Review test, and nothing later uses the old ones.
- No plan IDs appear in code or commit messages.

**Open question for the lead:** the same 60 Review presses cost a median of 12.2 ms (worst 14.3 ms, "met") in a debug build, against 37.1 ms in release. So a release build pays roughly 25 ms extra per press. The comment at `git_many_files_window.rs:328` ("a press here describes the whole review again") may not be the real cause. The JS engine's JIT, which its own code says differs between debug and release, is one candidate, but I didn't confirm it.

Verdict: PASS

The stopped background task only waited for the gate and the debug tests to finish. I had already read both results directly, so the review stands as reported: **Verdict: PASS**.

This was the second wait-only task. It finished normally and adds nothing new. The review stands: **Verdict: PASS**.
