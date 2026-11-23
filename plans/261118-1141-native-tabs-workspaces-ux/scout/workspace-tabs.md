# Native workspace tabs: scout report

Worktree read: `/Users/hwiii/Github/perch-wt/native-mods` (feat/native-mods). No source edited. Line numbers are from that tree.

## Root cause in one line

The web **derives** a workspace's strip from the core's session list on every render. The native app **accumulates** a strip of the tabs opened during this run (`Tabs.strip`, `tabs.rs:243`), and on disk it keeps only one "last shown" session per workspace plus regular file tabs. So after a relaunch every workspace strip starts empty, and clicking a session puts only that session in it.

## (a) Grouping tabs per workspace and restoring them

### Web/Tauri
- `workspaceTabs()` (`packages/web/src/workspaceTabs.ts:29-43`) builds the strip as `activeWorkspaceSessions(nav)` plus the file, review, browser and mod tabs whose `workspaceId` is the shown workspace. A drag order from `tabOrder.ts` goes on top, then the core's chat order (`applySessionOrder`, using `workspaceOrderByHost`).
- `activeWorkspaceSessions` (`store/selectors.ts:98-107`) returns **every** core session where `workspaceId === ws.id`, or legacy `hostId + cwd === ws.path`, oldest first. This covers agents and plain terminals.
- Restore: sessions come back from the core (persisted in SQLite; perchd keeps the PTYs). Resource tabs are kept in viewer localStorage `perch.fileTabs` (`fileTabs.ts:59-72, 118`). Split sets are kept in localStorage (`splitSets.ts:324`), and so are drag orders (`tabOrder.ts:33`). Nothing tab-related has to be "re-opened": the strip is recomputed.

### Native
- One `Tabs` per workspace: `tabs` + `tabs_of` for the workspace on screen, and `parked: HashMap<workspace, (Tabs, History)>` for the others (`workspace.rs:209-219`). `enter_workspace` swaps them (`workspace.rs:436-448`).
- A session gets into a strip in only two ways. One is `on_open`, after a sidebar click, a launch or a tab pick (`workspace.rs:2074-2096`): `enter_for(id)` then `self.tabs.open(&id)`, which adds **that one id** (`tabs.rs:280-285`). The other is `open_sub_sessions` (`workspace.rs:2330-2420`), which adds only sub-sessions of a lead that is already open.
- `follow_order` (`workspace.rs:2248-2267`) reorders the tabs a strip already holds by `navigation::shown_strip_of_workspace`. `Tabs::follow` never adds missing ids (`tabs.rs:432-460`).
- On disk, under `mods::user_dir()`'s parent and `user_dir()`:
  - `native-last-tabs.json`: `{workspaceId: sessionId}`, one session per workspace (`workspace.rs:90-100`, written in `remember_shown` at `2486-2509`).
  - `native-mods/.window.json`: drawer tab, widths, and `files` = regular file tabs only (`shell.rs:77-87, 91-112, 179-183`, `keep_file_tabs` at `workspace.rs:4766-4780`). On load they are appended to `parked[workspace]` (`workspace.rs:425-432`).
  - `native-mods/.browser.json`: browser page metadata (url, title, icon) and the drawer page (`browser/mod.rs:256-290`). It does **not** list strip tabs.
  - Not kept at all: session tabs, review tabs, browser tabs, mod tabs, split sets, drag order, the active tab per workspace.
- The comment at `workspace.rs:3078-3081` admits the gap: "The window opens no tab of a workspace until it is shown, so after a launch its strip is empty". `workspace.open` then shows `last_tabs[id]`, or else the newest session, again as a single tab.

### Relaunch, then click the 2nd agent of perch
1. `parked` holds only the file tabs from `.window.json`, and there are no session tabs.
2. The sidebar click fires `OpenSession` and `on_open` runs (`2074`). `enter_for` switches to perch's strip, which is empty or has only files. `ensure_pane` attaches agent 2, then `tabs.open(agent2)`.
3. `open_sub_sessions` adds nothing, because agent 1 is not its lead. `follow_order` only reorders.
4. The strip is `[agent2]`. Agent 1 shows up only after it is clicked too. The same happens with plain terminals of the workspace.

The helper the fix needs already exists: `navigation::shown_strip_of_workspace(store, session)` (`sidebar/navigation.rs:444`) returns the workspace's sessions in the sidebar's order, sub-sessions nested. `mods/perch.rs:2641 workspace_mates` does a similar job for the tab menu.

## (b) Non-agent tabs across resets and restarts

| Tab kind | Web (Tauri) | Native |
|---|---|---|
| Plain terminal or shell session | Kept: a core session, so it is listed by `activeWorkspaceSessions` | **Lost from the strip.** The session lives on in core/perchd, but nothing re-adds it, same cause as (a). |
| Agent session | Kept: derived from the core | **Lost**, except one per workspace via `native-last-tabs.json` once the workspace is opened |
| File tab (regular) | Kept: `perch.fileTabs` | Kept: `.window.json files` |
| File tab (preview) | Kept, as a preview | Dropped on purpose (`keep_file_tabs` filters `is_preview`) |
| Review ("Changes") tab | Kept (`kind:"review"` in `perch.fileTabs`) | **Lost**: `file_tab()` excludes review ids (`workspace.rs:4783-4786`) |
| Browser tab | Kept: the tab is in `perch.fileTabs`, its page in `browserPages` storage | **Tab lost.** The page meta is kept in `.browser.json`, but no strip entry is restored, because `keep_file_tabs` drops ids starting with `\0` (`\0browser\n`, `browsing.rs:38`). |
| Mod tab (project home and others) | Kept (`kind:"mod"`) | Not modelled |
| Split sets | Kept (`splitSets.ts:324`) | Lost (`Tabs.sets` lives only in memory) |
| Drag order (file tabs among sessions) | Kept (`tabOrder.ts`) | Lost. Session order comes back through the core's chat order, but file positions do not. |

"Reset" covers several cases. A core restart and a perchd restart keep the core sessions, so web strips are unaffected. Native panes reattach (`REATTACH_*`), but its strip memory is per process, so only an app relaunch loses it.

## (c) The drawer follows the focused tab's directory

### Web
- `useToolsContext(..., scoped=true)` (`components/WorkspaceTools.tsx:24-38`) works from the focused session (`state.sessionId`). When the drawer was not asked for a specific workspace and the session is in the shown workspace, `scopeId = terminalScopeId(state, session)`.
- `terminalScopeId` (`terminalScope.ts:33-37`) applies only to a local session with `currentCwd` set and `currentCwd !== workspace.path`. It returns `term:<sessionId>:<b64url(currentCwd)>`. `currentCwd` (and `currentBranch`) is a core field on `SessionSummary` that the core keeps from the shell's working directory. All Files and Git requests then use that scope id instead of the workspace id.
- Core: `resolve_scoped_workspace` (`perch-core/src/server/session.rs:428-493`) accepts the scope only if the path equals `session.cwd` or `agent_runtime.cwd_seen(session, path)`. The first verified use writes `terminal_scope_grants(scope_id, workspace_id)` to SQLite (`db/sessions.rs:406-425`). After that, the scope resolves even when the session is gone ("A scope verified once outlives its terminal", `session.rs:474`).
- File tabs opened from the scoped drawer carry `scope` (`FileTab.scope`, key `${scope ?? workspaceId}\n…`, `fileTabs.ts:14,27`). `workspaceRecord` rebuilds the root from the decoded path even without the session (`terminalScope.ts:48-72`).
- **Survives the terminal closing:** yes. The tab stays in localStorage. `workspaceTabs.ts:34` shows a scoped tab when its terminal is on screen **or** "has closed" (`!nav.sessions.some(...)`), and the core grant keeps reads and saves working.
- **But the web's root is still owned by the tab while the terminal lives:** the same filter **hides** the scoped file tab whenever another tab of the workspace is focused, because `scopeSessionId(tab.scope) !== nav.sessionId`. That conflicts with "the dir root must be global, not owned by the tab" and is worth confirming with the user.

### Native
- The drawer's directory comes from `shown_workspace` (`workspace/browsing.rs:305-322`): the start page's picked place, else the active file tab's workspace, else `session.workspace_id`. Files (`workspace.rs:746-757`), Git (`workspace/review.rs:41-49`) and Browser all use it. **`current_cwd` and `term:` scopes are never used.** So in Quick chat, after `cd ~/Github/perch; claude`, the native drawer keeps showing the scratch folder of the Chats workspace, while the web shows perch.
- `current_cwd` is already read elsewhere (`sidebar.rs:1394`, `workspace.rs:1208, 1404`, `mods/perch.rs:2211`). `mods/perch.rs:660-669` already understands `term:` ids for Git targets, so the stock mods can take a scope id.
- File tabs open as `<workspace_id>\n<path>` (`workspace.rs:723-737`), with no scope. That makes them "global" today, but only because they can never be rooted outside the workspace. If scope ids are introduced, `tab_workspace` (`workspace.rs:455-473`) would treat `term:…` or `dir:…` as a workspace key and file the tab in a separate, phantom strip. It has to map a scope to its owning workspace: `term:<sid>:…` to that session's workspace (or the grant's), and `dir:<ws>:…` to `<ws>`.

## Proposed fix: one native workspace-tabs model

Change the native model so a strip holds only what the web cannot derive, and sessions are derived from the core, as in the web.

1. **Derive session tabs** (`workspace.rs`, `tabs.rs`). Add `Tabs::sync_sessions(&mut self, live: &[String])`. It appends missing session ids from `navigation::shown_strip_of_workspace` (in that order, through the existing `follow`) and removes session ids the core no longer lists for the workspace. It keeps files and splits, and leaves out ids in `put_away` and `store.deleted`. Call it from `enter_workspace` (for the strip coming on screen) and from the store-change path that already runs `follow_order`. Then a click on agent 2 after a relaunch fills the strip with `[agent1, agent2, …terminals]`, and `on_open` only picks the active tab. Panes stay lazy: `ensure_pane` already runs only for shown tabs, and `MAX_PARKED` already bounds attached terminals, so this attaches no extra PTYs.
   - Decide about `put_away`: it is in-memory only, so a "closed without ending" session would come back after a relaunch. The web has no such state, because a closed tab ends its session (`closeGuard.ts`). Either persist `put_away` with the window state, or accept that it comes back.
2. **Persist every non-session tab and the layout per workspace.** Replace `.window.json files` with a per-workspace record `{strip: [non-session ids in order, plus session ids for position], sets, active, previews?}`. It keeps review (`\0review`), browser (`\0browser\n…`) and later mod tabs, not only `file_tab` ids. Widen `keep_file_tabs` (`workspace.rs:4766`) to all non-session ids plus sets, and let `with_window_state` (`425`) rebuild `parked` from it. Then `native-last-tabs.json` becomes the stored `active`, and the separate file can be dropped.
3. **Drawer follows the focused terminal.** Add `terminal_scope_id(store, session)`, a port of `terminalScope.ts:33-37` (local session, `current_cwd` is set and differs from the workspace path, `term:<id>:<b64url>`). Use it in `shown_workspace` for the Files and Git drawer when the active tab is a session, as the web does with `scoped=true`. Base64 is already a dependency through the core.
4. **Scope-aware file tabs, root global.** Key a file tab opened from a scoped drawer by the scope (`<scope>\n<path>`, the same as the web's `fileTabKey`). Teach `tab_workspace` and `file_tab` users to map a scope to its owning workspace, so the tab sits in that workspace's strip. Do **not** copy the web's "hide while the terminal is not focused" filter (`workspaceTabs.ts:34`). The core grant already keeps the root after the terminal closes.

### Tests that prove it (`cargo test -p perch-native`)
- `tabs.rs` unit: `sync_sessions` on an empty `Tabs` with live `[a1, a2, t1]` returns strip `[a1, a2, t1]` with active untouched. File tabs keep their slots. A removed session leaves the strip.
- `workspace.rs` (`test_mode` harness): restore from a written state file, then `on_open(agent2)` gives strip `[agent1, agent2]`. This is the user's repro.
- A round-trip of the state file with a review, browser and file tab plus one split set gives back the same strips.
- `terminal_scope_id` unit: same cwd gives `None`; another cwd gives `term:` with the web's encoding (match the `terminalScope.test.ts` vectors). A remote host gives `None`.

## Status: DONE
**Summary:** The native app keeps per-workspace strips as "tabs opened this run" and persists only one session per workspace plus regular file tabs. The web derives session tabs from the core, so after a relaunch native strips are empty and a click shows one tab. Review, browser, split and plain-terminal tabs are lost in native. The native drawer ignores `current_cwd` and `term:` scopes and always follows the session's workspace. The fix: derive session tabs from `shown_strip_of_workspace`, persist all non-session tabs and sets per workspace, and port `terminalScopeId` plus scope-keyed file tabs.

**Unresolved questions**
1. Should a scoped file tab stay visible while its (still-open) terminal is not focused? The web hides it today (`workspaceTabs.ts:34`), and "dir root global" suggests no. If so, the web needs the same change.
2. Should "closed here without ending" sessions (`put_away`) stay closed across relaunches? This decides whether `put_away` is persisted.
3. Quick chat: the web lists every quick chat in the Chats workspace strip. Should native match that, or is a per-chat strip wanted there?
