# New session, launcher and Add project fixes

Branch nm/session-fixes, fast-forwarded into feat/native-mods (/Users/hwiii/Github/perch-wt/native-mods, cb0d5e14). Not pushed.
Commits: d77b1ad7 (Cmd+T), 06b4e3ec (fmt), 781562d0 (launcher), ca51f36f (dialog scroll), cb0d5e14 (test helper).

## 1. Cmd+T
Cause: "tabs.new" asked the strip only when a tab was open; otherwise it fell back to the sidebar's sessions.new, whose observer opened the legacy unscoped new-session screen at (0,0).
Fix: Cmd+T always asks the strip. The observer no longer opens a screen and open_new_session is deleted. Sidebar New session opens the launcher. Quickchat (nests.scratchpad, quickchat.new) focuses the Chats project and shows its start page, like the web's newScratchpad (needed Tabs::hide, root focus, and the perch sync keeping workspace_id when no session is shown).
Test (mods_floating_window): Cmd+T with a tab and on the start page both open the strip's menu below the "+"; no unscoped form.

## 2. Launcher wrapping
Cause: a box sized by its own text got that text's width rounded to a device pixel (36.08 -> 36); GPUI rounds the line up to a whole logical pixel, so a letter broke onto a second line. The old "projects" state had it too (perch, notes); the gate checks boxes, not wrapping.
Fix (snapRows in gpui.mjs): such boxes get nowrap and flex-shrink 0. Also a row with an ml-auto item lost its gap; fixed there.
New web state launcher/long-path passes in both themes; unit test in gpui.test.mjs. Other row screens unchanged in the full gate.

## 3. Add project dialog
Cause: GPUI hands a wheel step to every scroll area under the pointer, so the dialog panel and its list scrolled together.
Fix (toGpui): a scroll area inside another takes the wheel alone. Limit (ponytail): at the list's end the step does not pass to the dialog.
Added a `scroll` step to both parity harnesses and folder-browser/nested-scrolled (passes). Window check in mods_chrome_screens_window with 20 folders: the list moves, the path row and Use this folder stay. Before the fix the path row moved 32 px.

## Images (this folder)
cmd-t-start-page.png, new-session.agents.dark.side-by-side.png, launcher.long-path.dark/light.side-by-side.png, add-project-before.png, add-project-scrolled.png, folder-browser.nested-scrolled.dark.side-by-side.png

## Checks
- cargo test -p perch-native (alone, --no-fail-fast): all pass
- npm test: 1363 pass; npm run test:mods-runtime: 60 pass
- cargo fmt --check ok; clippy --workspace --all-targets: only the two old warnings (perch-core db/mod.rs:1523, perch-desktop browser.rs:309)
- Gate: 314 of 336 (was 310 of 332). Same 22 failing states as before; the 4 new states pass.

## Other files touched
mods/react-runtime/runtime.mjs (rebuilt), fixtures launcher.json, folder-browser.json, two new fixtures/sdk files, harness/main.tsx, tests/common/parity_screens.rs. npm ci was run in the worktree and in e2e/. Port 7810 free.

## Not done
The Add project dialog has no web reference of its own (the gate has the folder browser alone); head-fixed behaviour is checked by the window test.

## Unrelated findings
- Start page heading "Quickchat" is clipped at the last letter in native; it was there before.
- Closing the last tab leaves focus on the removed terminal, so Cmd+T may not reach commands until a click. Only fixed for the Quickchat path.
