**VERDICT: REQUEST_CHANGES.** Most round-1 findings are fixed, but the last commit broke the parity gate. It put unescaped double quotes into `accepted-failures.json`, so the file is no longer valid JSON. I changed no repository files; the findings are also saved in this session's plan file.

**What checks out**
- **Reset all:** `hasOverrides` now counts only the rows the page shows (`src/mods/perch.rs:2653-2663`). It reads `edited`, which is `chosen.contains_key(id)` for the `SETTINGS_ORDER` rows only (`keymap.rs:1261`). This is correct.
- **Gate fix:** `tests/common/parity.rs:548` is safe.
- **Docs and tests corrected since round 1:**
  - The stop count now reads 241, 14 of them the section list.
  - NATIVE.md now leaves out the toasts and the tab-drag ghost, and says the page lists the web's commands but not its package commands.
  - NATIVE.md's Return and Space description matches `renderer.mjs:358-361`.
  - Owner's check step 5, the `KEYBOARD_RESULT_ROWS` comment and the six missing trailing newlines are fixed.
  - The Review measure's error check and comment (`git_many_files_window.rs:352-375`) are fixed.
  - The acceptance list now says what its tests do not cover, and `keyboardUnchecked` is gone from the fixtures.
- **Native-only commands (round-1 finding 1):** the docs now agree that the 15 commands are bound only in the settings file. Its side effects (recording a key takes it off a hidden command; Reset all clears hidden bindings once a visible row was changed) are declared honestly in the report. I don't count it as a blocker.
- **Tests I ran:** runtime tests 193 of 193 pass and `settings.test.mjs` 3 of 3. I built nothing, so the release timings, clippy and `npm test` are not reproduced.

**Findings**

1. **Blocker.** `e2e/native-parity/accepted-failures.json:60` and `:64` contain `native's "New session" says…` with the quotes unescaped, so `JSON.parse` fails at line 60, column 298.
   - `compare.mjs` now exits 2. The same captures with the previous list exit 0.
   - `compare.test.mjs` is now 22 pass and 1 fail: "pixelDiff … exits by the gate" gets status 2 instead of 0.
   - The fix is `\"New session\"` or single quotes.

2. **Important.** The report's checks were not re-run after the last commit.
   - `phase-05-report.md:30` still says the gate has 0 failures it doesn't accept and that `compare.test.mjs` has 23 passing. Both are false at HEAD.
   - `FULL_SUITE_PLACEHOLDER` (`:34`) and `REVIEW_PLACEHOLDER` (`:55`) are still there, while the phase file says `status: done` (`phase-05-docs-and-owner-check.md:4`). Round-1 finding 6 is only half fixed.

3. **Important.** `settings_keyboard_press` (`tests/screen_engine_measure.rs:793-838`) now checks for a screen error and presses 90 times each way, but it still never checks that the Keyboard page opened, that the focus moved, or that the page scrolled.
   - If `global.settings` with `page: "keyboard"` opened nothing, `screen_error` returns `None` and the cheap presses pass.
   - The report's "180 presses that scroll the page" (`:23`) is a comment, not an assertion.
   - A fix would assert the stop count, as `keyboard_nav_window.rs:403-405` does, or that the focused element changes, as `tab_press` does.

4. **Minor.** The report's open question at `phase-05-report.md:59` says "20 native-only commands", while its body (`:22`) and DECISIONS.md say 15. It is also listed second under Unresolved questions, not first.

5. **Minor.** "Differs on purpose" for the "New session" title (`accepted-failures.json:60/64`, `phase-05-report.md:27`) has no source. Native's text came in with the sidebar import (ec27ee9b, 2026-11-12), after the web's "…terminal or file" (2026-11-07), and no decision records the difference. Either cite a decision or say only that it differs. TESTING.md:520's "native's own" is fine.

6. **Minor.** `docs/DECISIONS.md:25-27` edits the owner's approved line with a note in brackets that contradicts it: "rebindable in Settings > Keyboard (… the page no longer lists them …)". It would read better to leave the approved text as it was and record the open change only in the lead's line at `:31-34`.

7. **Minor.** `docs/MOD-SDK.md:493` says Space clicks only a button ("a link and a summary for Return"). Space also presses a summary and a `role=button`, and it ticks check boxes and radio buttons (`renderer.mjs:359-361`). NATIVE.md:117-118 has this right.

8. **Minor.** The report's commit list (`phase-05-report.md:9`) leaves out the fix commit 3344bd49.

9. **Minor.** The committed round-1 review begins with a harness warning line (`plans/reports/review-261204-tab-navigation-p5-round-1.md:1`).

10. **Minor.** There is still no test that compares `SETTINGS_ORDER` with `keybinds.ts` (`keymap.rs:2003-2029`, round-1 finding 12), and the report doesn't mention it.

11. **Minor.** NATIVE.md:122/128 and DECISIONS.md:33 send people to "the `keybindings` of the settings file", but no doc says where that file is or shows an entry. That matters most for `agent.consent.stop`, which can now be bound nowhere else.

**Unresolved questions**
- Is the native "New session" wording ("pick a computer, a project, then an agent or terminal") a deliberate difference from the web's, or drift to fix?
