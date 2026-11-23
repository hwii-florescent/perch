# Remove the pinned Chats folder; phone omits browser tabs

Base: `main` (8fb382cf or newer). Own worktree/branch `nm/quickchat-home`. Read `AGENTS.md`, `crates/perch-native/AGENTS.md`,
`docs/DECISIONS.md` (Quickchat vocabulary entry: "Scratchpad stays an internal name"), `docs/TESTING.md`,
`/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md` (isolation, never steal focus,
no paid agent turns, commit verified slices, never push). Another session (`nm/subsession-layout`) edits the sidebar and tab
strip at the same time: keep your diff narrow there.

Owner decisions (2026-11-18):
1. Remove the pinned Chats folder (`~/.perch/scratch`). Nothing uses it any more. A Quickchat is plain default terminal
   behaviour: it opens at the home directory (`~`). Remove the scratch pin/project/workspace concept wherever it still lives
   (core: session.rs, db/sessions.rs, layouts.rs, worktree.rs, source_control.rs; native: sidebar, workspace, actions, keymap,
   client, mods; web: chatSession.ts, terminalScope.ts, workspaceNav.ts, NewSessionDialog, StartScreen, keybinds, surfaceSync,
   modCommands; stock screens/mods). Grep -i "scratch" to find all, and distinguish it from unrelated uses.
   Known bug this fixes: the pin is the scratch folder but chats run in home, so after a chat `effectiveActiveProject`
   (packages/web/src/store/selectors.ts) never matches a project and the desktop falls back to the newest project. After the change,
   a Quickchat must not change or lose the active project.
   Safety: never delete the folder `~/.perch/scratch` or its files, and keep existing sessions whose cwd is that folder working
   (they open where they are; at most they show under Quickchat). If a DB migration is needed, keep it additive or a no-op on old
   rows, and back up per the rules. Keep protocol.rs/protocol.ts parity; an old peer that still sends the scratch field is ignored, not rejected.
2. The phone's tab row (components/MobileTabRow.tsx, stock mobile header) omits browser tabs for now: do not show them, and a
   browser tab never becomes the phone's active tab. The desktop keeps them in the shared tabs unchanged.
Tests: a web test that a Quickchat keeps the active project; one that the phone row leaves out browser tabs; a core test for
Quickchat cwd = home if the core decides it; native lib/window tests updated. Update DECISIONS.md with both decisions.
Checks: cargo test -p perch-core, cargo test -p perch-native, npm test, npm run build, fmt, clippy; rerun
e2e shared-tabs-phone.spec.ts and desktop-launcher-with-phone.spec.ts headless. Report via perch report: commits, checks, Status.
