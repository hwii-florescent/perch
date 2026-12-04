The gate fails on the Review budget test. It can pass when Tab does nothing, and the ~37 ms figure behind its declared miss was measured with test-only work switched on. No blockers. Everything else checks out except some minor gaps listed below.

**What I ran:**
- `compare.test.mjs` (23 tests) and `tabbing.test.mjs` (22 tests) pass.
- `keyboard_nav_window`, `keyboard_nav_terminal_window`, `editor_typing` and `browser_tabs_window` pass in debug.
- The gate on the current artifacts exits 0, with 54 of 54 keyboard results passing. The web and native lists are real and non-empty (the sidebar has up to 140 stops).
- The release `PERCH_MEASURE=tab` run, three times: median 8.6–8.7 ms, worst 14.1–14.5 ms.
- No core or daemon was left behind; the only one running before and after is the installed app's (PID 62959).
- Every window is headless (WebKit headless too), and the baseline image is taken before the walk.
- The `dom.mjs` change is real product behaviour and is in the bundle.

## Findings

**1. Major: `crates/perch-native/tests/git_many_files_window.rs:277-309`. A Tab that does nothing passes the Review budget.**
- **Evidence:** the loop only asserts `h.press(spec)`, meaning the window took the key. It never checks that the focused element changed, that exactly one describe ran, or that the review still holds the keyboard afterwards. If the review swallows Tab, each press costs almost nothing, the test prints "met" and passes the 100 ms ceiling. The plan says "a no-op cannot pass", and `screen_engine_measure.rs` does check this for the sidebar.
- **Fix:** read `focus_report(<review key>)` before and after each press. Assert that `active` changed and that `describes` went up by exactly 1. After the loop, assert `keyboard_holder()` still starts with `review`.

**2. Major: `git_many_files_window.rs:277-309`. The Review timing includes parity naming, which a release build doesn't do, so the declared miss rests on an inflated number.**
- **Evidence:** probe naming is on by default (`probe::named()`, `NAMED` starts `true`), and this test never turns it off. It relies on that: line 249 counts `git-change:` parity names. Each describe therefore also runs the naming pass over 300 rows. `screen_engine_measure.rs:897` turns naming off for timing because "a release build works out no parity names".
- **Consequence:** the declared "median about 37 ms, misses 16 ms" may be partly test overhead. I could not measure how much without editing the file.
- **Fix:** call `probe::set_named(false)` around the timed presses, then restore it. Re-measure. If the Review then meets 16 ms, assert 16 ms instead of the 100 ms ceiling; otherwise update the declared figure.

**3. Minor: `crates/perch-native/tests/common/parity.rs:537-549`. The native walk stops after a set number of presses and never checks the wrap.**
- **Evidence:** the walk stops once `stops.len() >= bound`, where `bound` is the length of the screen's own `order` list. It never checks that the next Tab returns to the first stop (modal screen) or leaves the screen (in-flow). Its doc comment claims "until the first comes back", and the plan says `order` is not used.
- **Consequence:** a modal screen whose Tab escapes after its last stop still produces a matching list. A trailing stop that `order` doesn't list is never seen. The dialog's wrap is not covered by any window test in this range.
- **Fix:** walk to a fixed cap (600, as on the web). Stop when `active == stops[0]` for a modal screen or `None` for an in-flow one, and fail on a repeat or on reaching the cap.

**4. Minor: `crates/perch-native/tests/screen_engine_measure.rs:801-827`. The 16 ms worst-case assertion has little headroom.**
- **Evidence:** the worst of 60 presses measured 14.1–14.5 ms on an idle machine, about 10% under the limit. A busy machine, for example during a parallel `cargo` build, will cross it with no code change.
- **Fix:** assert the median (or p90) at or under 16 ms, and the worst under a looser ceiling such as 32 ms. Keep printing both.

**5. Minor: `screen_engine_measure.rs:801-818`. The timed presses are not themselves checked for movement.**
- **Evidence:** movement and the single describe are checked only in a separate 20-press pass with naming on.
- **Fix:** turn naming on just to read the active stop before and after the timed run. Assert it lands on `order[start+30]` after the Tabs and back on `order[start]` after the Shift-Tabs.

**6. Minor: `e2e/native-parity/compare.mjs:300-304` and `fixtures/tabs.json:75`. `keyboardUnchecked` passes without any check, and one reason is wrong.**
- **No check:** an unchecked state passes even when the native capture or `tabOrder` is missing.
- **No warning when fixed:** unlike `accepted-failures.json`, it never reports a state that starts matching again.
- **Wrong reason:** the tabs reason says "two fewer stops". The artifacts show web 15 and native 11: the review tab, the browser tab and both close buttons.
- **Misleading count:** the report line (`compare.mjs:216`) counts the two unchecked states as passing ("54 of 54").
- **Fix:**
  - Still require both `tabOrder` arrays.
  - Fail with "now matches: remove keyboardUnchecked" when they are equal.
  - Reword the reason to "four fewer stops (two tabs and their close buttons)".
  - Report "52 of 52 compared pass, 2 not compared".

**7. Minor: `crates/perch-native/tests/keyboard_nav_window.rs:345-360`. The Settings switch test checks a redraw, not the value.**
- **Evidence:** it only asserts that `describes` went up, so any re-describe passes. The plan says "the value changes". The value is easy to read: `settings-props.js:68` stores `perch.paneLabels.enabled` in the screen's storage, under `<scratch>/native-mods/.data/…` (`mods.rs:24`).
- **Fix:** read that stored value and assert it flips `"1"`→`"0"`→`"1"`. Then remove the `ponytail:` comment.

**8. Minor: `keyboard_nav_window.rs:445-467`. The confirmation check doesn't prove the keyboard stayed in it.**
- **Evidence:** "never reaches the screens behind" is inferred only from the sidebar's and tab strip's focus reports. Nothing checks that the window's keyboard holder stays `confirm` or that the terminal didn't take focus.
- **Fix:** inside the loop, assert `holder(rig).as_deref() == Some("confirm")` and `!rig.terminal_focused()`.

**9. Minor: `keyboard_nav_window.rs:256-326`. The sidebar part covers less than the plan asked, and this isn't declared.**
- **Evidence:**
  - The state has no bot and the test never tabs to Quickchat.
  - `workspace-bots-collapse` and `workspace-chats-collapse` are never tabbed to.
  - The fold is checked only on screen, never in the persisted `.sidebar.json`.
  - "Exactly one ring" is asserted only at the target stops, not after every Tab.
- **Fix:** add a bot and Quickchat to `state()`, tab to both headers, and assert `<user>/.sidebar.json` lists the folded section after Enter. Alternatively, declare the gap.

**10. Minor: `keyboard_nav_window.rs:263-266`. The ring colour check ignores alpha.**
- **Evidence:** `near` compares hue, saturation and lightness only, so a fully transparent ring would pass.
- **Fix:** also compare `a`.

**11. Minor: `keyboard_nav_window.rs:398-411`. The recorder's refusal and the new shortcut are only inferred.**
- **Evidence:** the refusal message ("Include ⌘, ⌃ or ⌥.") is never asserted. That `cmd-shift-y` was accepted is inferred only from recording having ended.
- **Fix:** assert the message is drawn after Tab, and that the field shows the new chord after `cmd-shift-y`.

**12. Minor: `crates/perch-native/tests/keyboard_nav_terminal_window.rs:90-92`. The plan's "nothing holds the keyboard" isn't asserted.**
- **Fix:** add `assert_eq!(h.ws(|ws, _| ws.keyboard_holder().map(str::to_string)), None)` after the Tab.

**13. Minor: comments that are wrong or refer to the plan.**
- **`e2e/native-parity/web-reference.spec.ts:209`:**
  - It says Settings > Keyboard has "about 340 stops"; the artifact has 241.
  - "the plan's 200" refers to the plan in a code comment.
  - Fix: reword to "about 240 stops; no other screen has more than a few dozen".
- **`screen_engine_measure.rs` (the `tab_press` doc):** it says the sidebar has "hundreds" of stops; the run found 140.

**14. Minor: `screen_engine_measure.rs:851`. Naming is switched off unconditionally at the end of `tab_press`.**
- **Evidence:** this ignores `PERCH_MEASURE_NAMES` for the measurements that run after it in a full run.
- **Fix:** save `probe::named()` on entry and restore it.

**Checked and fine:**
- A keyboard result is never waived: `judge` fails it and `loadAccepted` refuses it.
- An empty order passes only when the state is marked `keyboard: "none"`.
- Web and native name stops the same way.
- The ring is a separate child box, so the bounds check means something.
- No plan IDs or phase numbers appear in code or commit messages.
- No production code was added only for tests.

Verdict: FAIL
