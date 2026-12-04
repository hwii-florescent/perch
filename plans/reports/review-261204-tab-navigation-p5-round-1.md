Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
**VERDICT: REQUEST_CHANGES.** The Tab-order work holds up: the gate fix is safe and the parity numbers reproduce. The blocker is that taking the 15 native-only commands off Settings > Keyboard contradicts a decision the owner approved and loses behaviour people need, and the docs now disagree with each other about it. I changed no repository files; the findings are also saved in the session's plan file.

**What checks out**
- I re-ran the parity gate on the existing captures, writing its output to a temp folder. It exits 0: 464 of 516 visual states pass, 52 fail and are accepted, and 54 of 54 Tab orders pass. Settings > Keyboard has 241 stops on both sides and the tab strip 15 on both.
- The other tests I ran pass: `settings.test.mjs` 3 of 3 and `compare.test.mjs` 23 of 23.
- The report's counts are right: 15 native-only commands, which make the "20 extra stops" (15 rows plus a clear button on the 5 that have a default key).
- The gate fix in `tests/common/parity.rs:547-552` is safe. A modal screen with controls whose first Tab escapes still fails, because the native walk comes back empty while the web's does not. `confirm/run-busy` is marked `keyboard: "none"`.
- The browser tab id built in `parity_screens.rs` matches the format in `src/workspace/browsing.rs:5`. The order of window parts matches `workspace/regions.rs`. The heap walk the report blames does exist.
- Not reproduced, because I built nothing: the release timings, `npm test` (1722) and clippy's 27 warnings.

**Findings**

1. **Blocker.** The owner's decision 4 is contradicted. `docs/DECISIONS.md:25` (approved by the owner) says F6 and Shift-F6 are "rebindable in Settings > Keyboard". `focus.region.next` and `.prev` are no longer in `SETTINGS_ORDER` (`crates/perch-native/src/keymap.rs:541-655`). `docs/NATIVE.md:122` and `docs/MOD-SDK.md:495` still say they are rebindable, while `NATIVE.md:127` and `DECISIONS.md:30` say they are not. The new `DECISIONS.md:30` line sits inside the owner's dated entry. Either the owner approves this first and all four places are fixed, or the native-only commands go back on the page as their own group at the end (as the web lists "Package commands") and the gate is taught about that group.

2. **Important.** People lose the only way to bind 10 commands. Those 10 of the 15 have no default key, and the key help skips any command without a key (`keymap.rs:1157`). The search uses the same rows. So `agent.consent.stop`, `global.storage`, `terminal.kill`, `terminal.takeControl`, the two page scrolls, the two take-backs, `global.needsYouPrev` and `sidebar.organize` now appear nowhere in the app. The worst case is `agent.consent.stop`: the owner's "own key for Stop" (DECISIONS 2026-12-01, `docs/ARCHITECTURE.md:1166`) can now only be set by hand-editing the core's settings JSON. No doc gives that file's path or the command ids.

3. **Important.** Recording a key can silently remove a hidden binding, with no way to undo it from the page. `Keymap::record` (`keymap.rs:1323-1329`) takes the key off every overlapping command in the full table, hidden ones included. For example, recording F6 for "Toggle sidebar" (function keys need no modifier) unbinds `focus.region.next`, and there is no row with ↺ to restore it. The only recovery is Reset all, which wipes every other choice too. Also, `hasOverrides` (`src/mods/perch.rs:2656`) counts hidden bindings, so Reset all is enabled when no visible row was changed. Pressing it erases bindings the person cannot see (`settings-props.js:147`).

4. **Important.** `settings_keyboard_press` (`tests/screen_engine_measure.rs` around lines 791-830) proves less than the docs say.
   - It has no `screen_error("settings")` check and does not check that the page opened or that the focus moved. A render cut off by the budget would still pass, with cheap presses. The sidebar's `tab_press` has those checks.
   - It presses Tab 30 times from the top. That covers the 14 Settings navigation stops and about 8 rows, never the part of the page that has to scroll, or the wrap.
   - So the report's "the whole page draws inside the 50 ms render budget" has no release assertion. `mods_responsive` only checks the page draws in a debug build, which allows twice the budget. NATIVE.md's "(240 stops) 12 ms" overstates what was measured.

5. **Important.** The accepted reason for the `settings/keyboard` visual failure (`e2e/native-parity/accepted-failures.json:58-64`, `docs/TESTING.md:520`) is not supported.
   - The web reference hides scrollbars: `*::-webkit-scrollbar { display: none; }` in `web-reference.spec.ts:281-282`.
   - The web's General page also overflows its window (content down to y 1304 in a 720 px window), in the same scroll area. It sits at x 306, the same as native. Only the web's Keyboard page is at 303, so the "classic scrollbar" cause is contradicted.
   - The 53 px difference on row #14 is different text, not drawing. Native has "New session: pick a computer, a project, then an agent or terminal" (`src/actions.rs:48-51`); the web has "…pick a project, then an agent, terminal or file" (`packages/web/src/keybinds.ts:121`). It is the only one of the 113 titles that differs. The native captures carry no text, so the gate cannot see this, and the reason hides a drift that is easy to fix.

6. **Important.** The report's acceptance list claims more than its tests cover.
   - `keyboard_nav_window.rs:5-7` says it does not cover the bots and Quickchat headers, the fold saved in the sidebar's settings file, or the value a switch stores. Return folding Bots is covered (`tabbing.test.mjs:197`). Quickchat, `.sidebar.json` persistence and "Space changes that setting" are not covered by any test the report names.
   - `FULL_SUITE_PLACEHOLDER` (no full `cargo test -p perch-native` result) and `REVIEW_PLACEHOLDER` are still in the report, yet the phase file says `status: done` (`phase-05-docs-and-owner-check.md:4`).

7. **Minor.** The committed report still says the native-only commands "are in the key help", which is false for the unbound ones. Only the uncommitted edit in the working tree fixes it.

8. **Minor.** `NATIVE.md:131`, TESTING.md and the test's comment say "240 stops". The gate compares 241, and 14 of those are Settings' own navigation; the page itself has 227.

9. **Minor.** `MOD-SDK.md:492-493` and `NATIVE.md:117-118` say Space presses a link. It does not, and it does tick check boxes and radio buttons (`renderer.mjs:358-361`).

10. **Minor.** `NATIVE.md:113` says the keys work "in every stock screen". Toasts and the tab-drag ghost never take the keyboard (decision 6).

11. **Minor.** The reason for `KEYBOARD_RESULT_ROWS` is stale (`mods/settings/main.js:94-97`). The page now draws all 113 rows, but a search still shows at most 8 matches, where the web lists every match.

12. **Minor.** `SETTINGS_ORDER` is a hand copy of the web's list. The keymap test (`keymap.rs:2003-2029`) checks only that each id exists once. Drift shows up only when the Playwright references are regenerated, and any new native command silently gets no row. A test that reads `keybinds.ts`, as `settings.test.mjs` already does for xterm's limits, would catch it cheaply.

13. **Minor.** Six files lost their trailing newline: `accepted-failures.json`, `fixtures/settings.json`, `fixtures/tabs.json`, `settings.test.mjs`, `settings-props.js` and `mods/settings/main.js`.

14. **Minor.** In `git_many_files_window.rs`, the pass without names never checks for a screen error. Its load and update times stay at zero, so the release 50 ms assertion at lines 372-375 can never fail for that pass. The comment at line 352 ("25-35 ms") also disagrees with the report and NATIVE.md (about 20 ms median, 28 ms worst).

15. **Minor.** Step 5 of the owner's check says "Tab walks every row's key, clear and reset buttons". Reset is only a stop on rows that were changed, and clear only on rows that have a key.

16. **Minor, already there before this branch.** `NATIVE.md:127` says the page "lists the commands the web lists", but the web also lists package commands under "Package commands" (`KeybindingsSection.tsx:48`), and native lists none.

**Unresolved questions**
- Does the owner accept the native-only commands leaving the page? Findings 1 to 3 depend on that answer.
- What actually shifts the web's Keyboard page 3 px left (finding 5)?
