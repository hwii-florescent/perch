# Phase 1: workspace tab sets, persistence, drawer scope

Worktree `/Users/hwiii/Github/perch-wt/nm-tabs-model`, branch `nm/tabs-model`. Scout: `scout/workspace-tabs.md` (read fully;
its "Proposed fix" 1-4 and test list are the spec). Also read `scout/tab-drag.md` item 2 (strip nesting).

Do:
1. Derive session tabs from the core: `Tabs::sync_sessions` fed by `navigation::shown_strip_of_workspace` on entering a
   workspace and on every store change (where `follow_order` runs). Removed sessions leave the strip; files/splits stay.
   Owner's repro: relaunch, click the 2nd agent of a workspace with 2 agents -> strip shows both.
2. Strip order follows the web (`workspaceTabs.ts:29-43` + `tabOrder.ts` + core chat order): do NOT force sub-sessions
   right after their lead in the strip (scout tab-drag item 2); a person's drag order wins and is persisted.
3. Persist per workspace on this device: every non-session tab (file incl. review `\0review`, browser `\0browser\n...`),
   their order among sessions, split sets, the active tab, and `put_away` (closed-without-ending stays closed). Replace
   `.window.json files` + `native-last-tabs.json` with one record; read the old files once for migration. A broken file
   gives defaults.
4. Drawer follows the focused terminal: port `terminalScopeId` (`packages/web/src/terminalScope.ts`, match its test
   vectors) and use it in `shown_workspace` for Files and Git when the active tab is a local session whose
   `current_cwd` differs from its workspace path. File tabs opened there are keyed `<scope>\n<path>` and filed in the
   owning workspace's strip (`tab_workspace` must map `term:`/`dir:` scopes to their workspace); visibility follows the
   web's rule (`workspaceTabs.ts:34`); the tab survives its terminal closing (core grant).
Tests: the scout's list (sync_sessions unit, relaunch repro through the test_mode/workspace harness, state round trip
with review+browser+file+split, terminal_scope_id vectors).
