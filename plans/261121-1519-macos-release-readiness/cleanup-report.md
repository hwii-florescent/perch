# Cleanup report (phase 4a)

Scanned 2026-11-21 at `56a0fe69` on `main`. Nothing has been deleted yet. Items marked
**propose delete** are clearly dead and wait for the lead's go-ahead; everything else needs an owner
decision or is kept on purpose. `stock-ui/review`, `stock-ui/select` and `components/ui/select*` were
not scanned for removal (phase 2 owns them).

## 1. Dead code

### TypeScript (web and shared)

No `knip` or `ts-prune` is installed, so the scan was a script: every `export` in `packages/web/src`
and `packages/shared/src` (tests and stock screens excluded) checked for a whole-word reference in
any other file of `packages/web/src`, `packages/shared/src`, `packages/web/scripts`, `e2e` and
`crates/perch-native/mods-runtime`. 349 exports have no outside reference; 337 of them are used in
their own file (the `export` keyword is redundant, not dead code, and not worth a sweep). 12 are not
referenced anywhere:

| Export | File | Verdict |
|---|---|---|
| `commandMarksOf` | `packages/web/src/commandMarks.ts:39` | **propose delete**: no caller since it landed 2026-11-01 (`0abd6778`). |
| `setPackageFetcher` | `packages/web/src/mod-runtime.ts:158` | **propose delete** with its `fetchPackageFile` indirection if nothing else swaps it; added 2026-11-09 (`cbf06a08`), no caller or test. |
| `WorkspaceLifecycle` | `packages/web/src/store/index.ts:64` | **propose delete**: an alias type nobody imports. |
| `CATALOG_ACTION`, `SECTION_TITLE`, `FIELD_ROW`, `CHECKBOX_ROW`, `MODEL_ROW` | `packages/web/src/components/ui/settings.ts` | **propose delete**: not imported by any page, by `sdkSettings.ts` (the SDK's list) or by native runtime code. |
| `WS_BIN` | `packages/web/src/relay/wire.ts:22` | Keep: mirrors `crates/perch-core/src/relay/wire.rs:36`, which uses it. |
| `FileRead`, `WriteResult`, `FilePreview` | `packages/shared/src/protocol.ts:831-852` | Keep: protocol mirror of `protocol.rs`; field-for-field compatibility rule in root `AGENTS.md`. |

### Rust

- `#[allow(dead_code)]` outside `vendor/`: test helpers (`perch-native/tests/common/{mod,parity,parity_screens}.rs`),
  examples (`perch-native/examples/measure_offscreen.rs`, three `perch-desktop/examples/*_probe.rs`),
  `perch-desktop/src/open_url.rs` (non-macOS cfg only). All legitimate.
- `crates/perch-core/src/hub.rs:145`: `HubConnection.host_id` is never read ("retained for logging").
  **Propose delete** the field, or use it in a log line; it is a three-line change either way.
- No `cargo-udeps`, `cargo-machete` or `warnalyzer` is installed, so unused `pub` Rust items were not
  scanned. Clippy already catches private dead code; a crate-wide unused-`pub` scan needs one of those
  tools and is not proposed here.

### Stock screens and mods nobody loads

- Every `packages/web/src/stock-ui/<id>` is in the web catalog (`npm run build` exports all of them).
  None is unloaded on the web.
- `crates/perch-native/mods/example/` is used by `mods.rs` tests (`find_mod(&dir, "example")`) and
  `parity-probe/` is embedded by `mods.rs:310`. Keep both.
- `crates/perch-native/mods/worktree/`: the window places it nowhere (`src/mods/screens.rs` header); the
  sidebar draws its own copy. Keep (it is the sidebar's dependency), but it is not a placed screen.

## 2. Tauri-only paths (list only; ask the owner before deleting)

Since 2026-11-18 both installers write `/Applications/perch.app` (`scripts/reinstall-desktop.sh:15`,
`scripts/reinstall-desktop-native.sh:25`), so one machine has one or the other. What only the Tauri app uses:

- `crates/perch-desktop/` (2,647 lines: `browser.rs`, `glass.rs`, `main.rs`, `menu.rs`, `notify.rs`,
  `open_url.rs`, `permissions.rs`, `shortcuts.rs`) and `scripts/reinstall-desktop.sh`.
- Web modules that branch on the Tauri bridge: `browserNative.ts`, `notifications.ts`
  (`invoke("notify_session" | "notification_*")`), `openRequest.ts`, `links.ts`, `modApp.ts`,
  `modCommands.ts`, `navigation.ts`, `keybinds.ts`, `components/{LayoutRoot,StockWindow,MacPermissions,
  SettingsPage,FileEntryMenu,WorkspaceBrowser}.tsx`, `views/nativeChat/ChatMarkdown.tsx`,
  `stock-ui/tabs/main.tsx`. These are mostly small `if (tauri)` branches; the web and phone UIs stay.
- **A real bug the release would expose:** the native client's "Open in Perch" hand-off
  (`crates/perch-native/src/handoff.rs`, the `handoff.open` command at `workspace.rs:3498`) opens
  `perch://open?place=settings`. The native app now registers `perch://` itself (`63b3a638`), so the
  link comes back to the same window, which shows Settings again. Callers: Settings > Mods and
  Settings > Permissions (`mods/settings/main.js:33-40`, "managed in the Perch desktop app") and the
  remote host "Log in" action (`mods/react-runtime/settings-props.js:232`). A person who presses them
  gets nothing. Options: build those pages natively, hide them, or say plainly that they are not in
  this build. **Phase 1 or 3 should ledger it**; once decided, `handoff.rs` and `Place::{Files,
  Changes,Browser,Chat}` have no reason to exist (Files, Changes and Browser are native now).

## 3. Logic duplicated between `packages/web` and `crates/perch-native`

The native client ports web rules so its stock screens get the same data. 32 native modules say
"as the web's" or "rule for rule". The ones that are domain rules rather than view glue, and so could
move into `perch-core` so both clients read one answer:

| Rule | Web | Native port | Note |
|---|---|---|---|
| Sidebar navigation, grouping, attention | `navigation.ts`, `store/selectors.ts` (333 + lines) | `src/sidebar/navigation.rs` (1,643 lines) | Largest duplicate. A core projection would also serve the phone. |
| Shared tab merge, order, splits | `sharedTabs.ts`, `tabOrder.ts`, `splitSets.ts`, `workspaceTabs.ts` | `src/tabs.rs` (`tabs::merge`) | Core already stores `workspace.tabs`; the merge could be core's. |
| Settings page props (save paths, host forms, pairing link) | `components/SettingsPage.tsx` and its sections | `mods/react-runtime/settings-props.js` (321 lines) | JS duplicate of React wiring; drifts silently. |
| Terminal scope `term:<session>:<dir>` | `terminalScope.ts` | `workspace/*` | Core verifies it already; keep the encoder shared. |
| Address bar parsing | `addressCases.json` cases | `src/browser/address.rs` | Already pinned by a shared fixture. Fine as is. |
| `perch://` link grammar | `openRequest.ts`, `perch-desktop/src/open_url.rs` | `src/handoff.rs::parse_link` | Three copies; one goes with the Tauri app. |

None of these is a release blocker. Moving navigation into core is the one with real payoff and is a
planned piece of work, not a cleanup.

## 4. Stale branches, tags and untracked clutter (list only)

Merged into `main`, safe to delete locally: `feat/macos-permissions`, `feat/native-gpui-ghostty`,
`feat/native-mods`, `fix/lead-mail`, `fix/perchd-lock`, `fix/run-total`, `fix/stop-closes`,
`tw-git-review`, `tw-native-chat`, and `read-and-execute-users-hwiii-github-perch-plans` plus `-2`…`-14`
(14 Perch worktree branches).

Not merged, with every commit already on `main` (`git cherry` shows none left): `feat/native-perch-app`,
`nm/perf-audit`.

Not merged, with commits not on `main`:

| Ref | Date | Unpicked commits | Note |
|---|---|---|---|
| `nm/ios-spike` | 2026-11-18 | 4 | Checked out in `~/.perch/worktrees/perch/read-and-execute-…-6`. Spike; report is on `main` (`60af8e06`). |
| `nm/js-leak` | 2026-11-16 | 2 | Check whether the fix landed another way. |
| `nm/editor-measure`, `spike/native-editor` | 2026-11-15, 11-12 | 1 each | Measurements and a spike. |
| `backup/pr4-before-rebase-4992ab4` | 2026-10-04 | 2 | Pre-rebase backup. |
| tag `backup/native-mods-before-remerge` | 2026-11-15 | 10 ahead | Backup tag. |
| tag `backup/nm-responsive-before-trailer-strip` | 2026-11-15 | 9 ahead | Backup tag. |
| tag `way1-sidebar-builders` | 2026-11-13 | 0 ahead | On `main`'s history; tag only. |

Keep tag `v0.0.1-beta.1` (the only release).

Untracked `plans/`: 32 files under `plans/261118-1429-mobile-route/` (plus 34 in its `assets/`), 14
briefs and folders under `plans/261113-0037-native-terminal-fixes-and-mod-engine/`, and single files in
`plans/261118-1141-native-tabs-workspaces-ux/`, `plans/261115-2142-native-files-editor-git-review/`,
`plans/reports/` and this plan. These are sub-session briefs and reports; the owner decides whether to
commit them as records or remove them.

## 5. Half-built features the release would expose

From `docs/ROADMAP.md`, the native code and the stock screens the native client does not run:

| Feature | State in the native app | Suggestion |
|---|---|---|
| Settings > Mods, Settings > Permissions, remote host Log in | "Open in Perch" loops back (section 2). | Fix or hide before release. |
| Chat (UI) view | Not in native (`mods/` has no `chat`). Settings > General still offers "UI / CLI" (`stock-ui/settings-general/main.tsx:34`), and `handoff.open {place: chat}` loops. | Hide the UI/CLI choice natively, or document "terminal only". |
| Project home | No `project-home` screen natively; `project.home` shows the project's start screen. | Document. |
| Closed-tab history, Reopen | No command in `keymap.rs`. ROADMAP's own "honest reopen" item. | Document. |
| `perch://open` through LaunchServices on the installed bundle | Built, never recorded. | Phase 7 evidence. |
| Linux and Windows native builds | Untried. Non-goal for this release. | Document as macOS only. |
| Editor syntax colours | Landed; "Git review diffs are not highlighted" (ROADMAP). | Document. |

## Proposed deletions (waiting for the go-ahead)

1. Web: `commandMarksOf`, `setPackageFetcher` (and its indirection if unused), `WorkspaceLifecycle`,
   and the five `components/ui/settings.ts` constants. One commit, `npm test` and `npm run build`.
2. Core: `HubConnection.host_id` in `crates/perch-core/src/hub.rs`. One commit, `cargo test -p perch-core`.
3. Local branches already merged (section 4 list). `git branch -d`, which refuses anything unmerged.

Owner decisions, not deletions: the native hand-off (`handoff.rs`) once Mods/Permissions/Log in are
decided; the Tauri app and its web branches; unmerged spikes and backup tags; untracked `plans/` files.
