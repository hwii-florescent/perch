# Re-record the native-parity fixtures after Quickchat moved to ~

Own worktree/branch nm/parity-quickchat from main. Read AGENTS.md, crates/perch-native/AGENTS.md, docs/TESTING.md
(native parity section). Quickchat is no longer a project at ~/.perch/scratch; it is a plain terminal at ~ (DECISIONS).
The web captures in e2e/native-parity/fixtures/ (sidebar.json, launcher.json, start.json, folder-browser.json,
sdk/*.json, and any others) were recorded before that change and still say /Users/dev/.perch/scratch, so
mods_navigation_parity, mods_screen_capture and one more native test fail (`by-project.navigation.quickchat.path: web
"/Users/dev/.perch/scratch" / native "/Users/dev"`). Re-record them with the repo's own capture script from the current web
build (do not hand-edit unless the script cannot run, and then say why). Check no other fixture change slipped in beyond
the Quickchat path (diff review); if one does, explain it. Also check packages/web/src for leftovers of the old path
(surfaceSync.ts, keybinds.ts, nativeShortcutBindings.fixture.json, chromeViews.test.tsx) and remove only real leftovers.
Checks: those native tests, cargo test -p perch-native --lib, npm test, test:mods-runtime. Commit without Co-Authored-By or
Claude-Session lines. perch report: what changed, checks, Status.
