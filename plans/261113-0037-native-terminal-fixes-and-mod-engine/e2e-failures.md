# e2e failures: mixed-tabs.spec.ts and stock-ui-clones.spec.ts (2026-11-16)

**Verdict: no regression from feat/native-mods.** The same 42 of 62 tests fail on both trees; 20 pass on both. Nothing fails only on feat/native-mods.

- feat/native-mods at bc976fcb (the tip when I started; it has since moved to c8003856, not re-run): 41 failed, 21 passed.
- main 51dcb5da (the merge-base of feat/native-mods, so the base): 41 failed, 21 passed.
- The two lists differ by two order-dependent tests: "docked pane menu" passed on feat/native-mods and failed on main in the full run, "shell toolbar and the dock" the reverse. Run alone, both fail on both trees. So the union is 42, all failing on both.
- Run as in docs/TESTING.md: headless Chromium (Chrome for Testing 149, Playwright 1.65.1), main config on :7799/:7800, private PERCH_DB/HOSTS/SETTINGS/PERCHD_DIR/HOME from the config, no paid turns, perch-native shims stripped from PATH. Full runs took 19 and 17 min.

## Causes

- **A (37 tests; confirmed on one, same symptom on the rest).** `mods.ts` sits in the lazily loaded `App-*.js` chunk. It reads the core's capabilities from the `server.info` message, which arrives before that chunk has run, and nothing replays it, so `modsAvailable()` stays false for the page's whole life. The page never sends `mods.list`; Settings > Mods shows "Installed mods: Loading…" and no `e2e-*` package, clone or layout ever appears. Evidence: the core answers `mods.list` correctly with the files in place (probe over its socket); the page sends none (frame log); holding `server.info` back 3 s on the page's socket makes the list load. Code: `packages/web/src/mods.ts:44-47`, `ws.ts` (no replay). The safe-mode, base-path, newer-Perch and 240 s-timeout tests show the same missing `mod-view-e2e-my-*` or `layout-mod:e2e-esm`; I did not isolate each beyond that symptom.
- **B (1 test).** The review diff's file header is `sticky top-0` (`stock-ui/review/review.tsx:833`, added in 97983bd9, 2026-11-10); the test (`mixed-tabs.spec.ts:107`, written 2026-10-25) allows only horizontally sticky nodes. Stale test or unintended CSS. Same on main.
- **C1 (1 test).** The popup copies the opener's sessionStorage viewer id and keeps it: `navigator.locks.query()` shows the opener holds no `perch.viewer.<id>` lock 2 s after load, although a lock taken from the page by hand works, so `claimViewer` (`viewer.ts`) sees the id as free. Why the app's lock is missing is not found.
- **C2 (1 test).** After a restart only the terminal tab comes back (file and review tabs missing). Same viewer-id/lock family as C1; not isolated.
- **D1 (1 test).** After closing the terminal tab the active tab is not the review tab (poll at `mixed-tabs.spec.ts:626`). Not diagnosed: my isolated rerun with a debug line timed out at 2 min before reaching it.
- **D2 (1 test).** `perch: PERCH_TOKEN is not set` in the scripted agent's shell, so no `perch mod` command ran. Not diagnosed; my stripped PERCH_* environment may matter.

## Table

Line numbers are feat/native-mods (main's are 2 lower from about line 1700).

| # | Test | Title | feat/native-mods | main | Cause |
|---|---|---|---|---|---|
| 1 | mixed-tabs:74 | Files and Git share the drawer shell across every theme without making canvas panes transp… | FAIL | FAIL | B |
| 2 | mixed-tabs:626 | closing the only terminal keeps the open file, and closing the last tab keeps the workspac… | FAIL | FAIL | D1 |
| 3 | mixed-tabs:703 | a window opened by another window is its own viewer… | FAIL | FAIL | C1 |
| 4 | mixed-tabs:713 | a restart without sessionStorage gets the selected file back… | FAIL | FAIL | C2 |
| 5 | stock-ui-clones:85 | a package of ES modules runs on the shared React, and a broken edit keeps the last good vi… | FAIL | FAIL | A |
| 6 | stock-ui-clones:137 | a package's CSS and assets come from its revision, and an edit retires the old styles… | FAIL | FAIL | A |
| 7 | stock-ui-clones:213 | stock keybind help runs from its package; an untouched clone passes the same checks and an… | FAIL | FAIL | A |
| 8 | stock-ui-clones:323 | the status bar, tabs and pane headers run from stock packages; a clone chosen in their pla… | FAIL | FAIL | A |
| 9 | stock-ui-clones:433 | the sidebar runs from its stock package; a clone in its place behaves the same, a deep edi… | FAIL | FAIL | A |
| 10 | stock-ui-clones:532 | a sidebar copy regroups the sessions by agent, then project, with pins first and its own k… | FAIL | FAIL | A |
| 11 | stock-ui-clones:690 | the review runs from its stock package; a clone in its place shows the same review, keeps … | FAIL | FAIL | A |
| 12 | stock-ui-clones:772 | the files surface runs from its stock package; a clone in its place opens the same files, … | FAIL | FAIL | A |
| 13 | stock-ui-clones:842 | a live terminal moves into a peek and a package's Layout and back: the same process and in… | FAIL | FAIL | A |
| 14 | stock-ui-clones:916 | the drawer's browser runs from its stock package; a clone in its place shows the same page… | FAIL | FAIL | A |
| 15 | stock-ui-clones:998 | the confirmation and the notifications run from their stock packages; an untouched clone i… | FAIL | FAIL | A |
| 16 | stock-ui-clones:1171 | Instructions, Memory, the worktree form and the file menu run from stock packages; a clone… | FAIL | FAIL | A |
| 17 | stock-ui-clones:1277 | Settings > Mods never runs the person's copy, and on a phone it puts Perch's own screen ba… | FAIL | FAIL | A |
| 18 | stock-ui-clones:1335 | an agent with only the perch command clones the status bar, puts it in place, edits it and… | FAIL | FAIL | D2 |
| 19 | stock-ui-clones:1385 | a clone that stops the page while starting is turned off on the next load, and Perch's own… | FAIL | FAIL | A |
| 20 | stock-ui-clones:1425 | Perch's window is the editable layout stock:main: a copy made in Settings is used at once,… | FAIL | FAIL | A |
| 21 | stock-ui-clones:1518 | a package's keyed window comes back where it was put and as big as it was made, and a kept… | FAIL | FAIL | A |
| 22 | stock-ui-clones:1576 | a package's command shows in Settings > Keyboard: a taken key leaves it unbound with the r… | FAIL | FAIL | A |
| 23 | stock-ui-clones:1615 | a Settings page runs from its stock package; a clone in its place keeps the unsaved form, … | FAIL | FAIL | A |
| 24 | stock-ui-clones:1701 | the docked pane menu runs from its stock package; a clone in its place acts on the same pa… | pass (fails alone) | FAIL (fails alone) | A |
| 25 | stock-ui-clones:1738 | the close-agent warning runs from its stock package; a clone in its place guards the same … | FAIL | FAIL | A |
| 26 | stock-ui-clones:1816 | the start screen, the editor menu and the terminal's find bar run from stock packages; clo… | FAIL | FAIL | A |
| 27 | stock-ui-clones:1956 | the phone-size notice runs from its stock package; a clone in its place takes the terminal… | FAIL | FAIL | A |
| 28 | stock-ui-clones:1994 | Split with session runs from its stock package; a clone in its place offers the same sessi… | FAIL | FAIL | A |
| 29 | stock-ui-clones:2029 | the slash popover runs from its stock package inside the chat; a clone in its place lists … | FAIL | FAIL | A |
| 30 | stock-ui-clones:2080 | a phone runs the person's copy only on its own screens and only once turned on there; off … | FAIL | FAIL | A |
| 31 | stock-ui-clones:2228 | the shell toolbar and the dock's tabs and group buttons run from stock packages; clones in… | FAIL (fails alone) | pass (fails alone) | A |
| 32 | stock-ui-clones:2257 | the browser toolbar runs from its stock package; a clone in its place keeps the typed addr… | FAIL | FAIL | A |
| 33 | stock-ui-clones:2301 | the agent terminal's chip runs from its stock package; a clone in its place says how each … | FAIL | FAIL | A |
| 34 | stock-ui-clones:2435 | a customized copy survives a newer Perch: the newer stock version is named and the copy ke… | FAIL | FAIL | A |
| 35 | stock-ui-clones:2487 | a core started with PERCH_MODS=off runs Perch's own screens though a copy is chosen, and r… | FAIL | FAIL | A |
| 36 | stock-ui-clones:2530 | under a proxy base path the stock screens and a person's copy load from that path; the ser… | FAIL | FAIL | A |
| 37 | stock-ui-clones:2617 | 100 edits of a package keep one stylesheet and one view, and what the module loader keeps … | FAIL | FAIL | A |
| 38 | stock-ui-clones:2858 | a package's throwing cleanups are reported when it is replaced or closed, and never take P… | FAIL | FAIL | A |
| 39 | stock-ui-clones:2906 | an expired revision says so: code still showing an old revision the core no longer keeps g… | FAIL | FAIL | A |
| 40 | stock-ui-clones:3003 | a core restart in the middle of a swap keeps the last good view and the draft, says why, t… | FAIL | FAIL | A |
| 41 | stock-ui-clones:3066 | blocked storage and bad mod data: a page whose storage refuses writes still runs the chose… | FAIL | FAIL | A |
| 42 | stock-ui-clones:3144 | 100 edit cycles of a package that holds a live terminal, a draft, a command, timers, a dat… | FAIL | FAIL | A |

## Not done

Nothing was fixed. C1, C2, D1 and D2 are open. Cause A decides most of the suite.
