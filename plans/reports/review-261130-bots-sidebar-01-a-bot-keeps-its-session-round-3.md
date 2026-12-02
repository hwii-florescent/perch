Phase 1 protects bot sessions in the core, but the web client still leaves bot tabs visible or selected in several close and exit paths.

1. **Important — `packages/web/src/sdk.ts:254`: The desktop tab strip ignores `putAway`.** Close a bot tab in a workspace that stays open, such as one with an open file. The stock strip still renders the bot tab because the SDK omits `putAway` from the state it passes to `workspaceTabs`. The close-guard test calls the selector with the full store, so it passes even when the rendered strip is wrong.

2. **Important — `packages/web/src/chatSession.ts:115`: Stopping a bot in Chat mode leaves its tab open.** Open a bot in Chat mode and stop it from Settings. The exit handler clears the transcript and tells the user to switch to CLI view to restart; it never dismisses the tab or split. The new web exit tests mount only the terminal, so they miss this desktop and phone path.

3. **Important — `packages/web/src/views/PersistentAgentTerminal.tsx:161`: An off-screen exit drops the terminal but not the tab.** Open a bot, switch workspaces, stop the bot from Settings, then return to its workspace through an open file. The parked terminal is discarded, but the bot tab was never marked as put away. The off-screen test checks that reopening creates a fresh terminal, not that the ended tab leaves the strip.

4. **Important — `packages/web/src/workspaceTabs.ts:35`: Closing a bot can hide its only open file.** If the only remaining file is scoped to the bot’s terminal directory, dismissal keeps the workspace and selects that file. The strip and canvas then filter it out because the bot session still exists but is no longer active. The file-preservation test uses only workspace-scoped files.

5. **Nit — `crates/perch-native/tests/bot_session_window.rs:169`: Resume after `/exit` is not verified.** The test checks `--resume` after Settings Stop, but after `/exit` it only checks that the same session ID launches a third process. A regression that starts a new conversation in the same session would pass.

`git diff --check main...HEAD` passed. The Rust and TypeScript wire definitions are unchanged and compatible. The core refuses deletion before stopping the bot or its jobs, and the new terminal reattach uses the existing attach-only incarnation check. I did not run the test suites because they write build or runtime files.

VERDICT: REQUEST_CHANGES

## Outcome of each finding (added by the builder; no reviewer has read these fixes)

1. Fixed: the strip (`sdk.ts`) and the split canvas (`SplitCanvas.tsx`) pass `putAway`. The test reads the strip's own hook.
2. Fixed: `AgentPane` closes a bot's tab when its agent ends in the chat. The test fails without it.
3. Fixed: an exit off screen closes the tab as one on screen does (`endedOffScreen`).
4. Fixed: a file of a closed bot's own directory stays in the strip, as one of a closed terminal does. No test of its own.
5. Fixed: `bot_session_window` checks `--resume` with the same conversation after `/exit` too.
