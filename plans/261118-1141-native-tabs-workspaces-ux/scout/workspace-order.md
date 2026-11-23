# Workspace (project) order jumps back in the native sidebar

Read-only scout of `/Users/hwiii/Github/perch-wt/native-mods` (feat/native-mods). Nothing was run or edited.

## Verdict

The stored order is not what reverts. Nothing writes it except a user gesture. The native sidebar's **"Sort by attention" view setting**
is what puts the old order back. It differs from the web in two ways:

1. Its default is **on** in native. In the web it is **off**.
2. It is **in memory only** in native. In the web it lives in `localStorage`.

Manual drag and Move are disabled while attention sort is on. So the user must have turned it off, reordered, and then lost that
choice on the next window or app restart. After that the tree sorts by urgency again and the manual order only survives as the
tie-break. That looks like "it jumped back to an older order".

Confidence: high that this mechanism exists and is a parity bug. Medium that it is the user's exact trigger, because "after some time"
fits a relaunch (rebuild and relaunch is frequent in this workflow) but I could not observe the user's session. I found no in-session
stale writer (see "Ruled out").

## Evidence: the setting

- Web read side: `packages/web/src/stock-ui/sidebar/parts.tsx:17-19` has `readFlag(key, on) = localStorage.getItem(key) === on`.
  `overview.tsx:71` calls `readFlag(SORT_KEY, "attention")`. With nothing saved this is `null === "attention"`, so **false**, so manual order.
  Only the menu item (`overview.tsx:679`) turns it on, and it is saved in `localStorage` (survives restarts).
- Native default: `crates/perch-native/src/mods/perch.rs:62-70` has `Default for SidebarSettings` with `sort_by_attention: true`,
  commented "The web's defaults". That is wrong for this field. The stock mod's storage shim `mods/react-runtime/host.js:232` maps
  the setting to `"attention"` / `"manual"`, so the exported `overview.js:55` (`readFlag(SORT_KEY, "attention")`) reads **true** on first launch.
- Native is memory only: `SidebarSettings` is a field of `Shared.data` (`perch.rs:189`), set by `set_sidebar` (`perch.rs:797-800`) and
  `setSidebarSettings` (`perch.rs:1598-1606`). Nothing reads or writes a file. `grep` finds no other `set_sidebar` caller except the
  test hook (`test_mode.rs:219`). Window chrome, by contrast, is kept in a file (`shell.rs:84-119`, `Chrome::kept_in`). So
  `sortByAttention`, `organize`, `showTerminals`, `collapsedProjects` and `foldedSessions` all reset on every launch.
- What attention sort does: `sidebar/navigation.rs:1018-1020`, `shown.sort_by_key(|e| (!e.1, e.2, e.0))`: favourite, then urgency, then
  manual index. Web equivalent: `navigation.ts:207`. Both mark the tree `reorderable: false` while it is on
  (`navigation.rs:1135`, `navigation.ts:240`), so the user cannot reorder with it on. That is why they had to switch it off first.
- Tauri app: `localStorage` persists the manual choice, so it does not show the bug.

## Ruled out (with sources)

- **Stale full-list writers.** The only writers of `workspace.order.set` are:
  - web: `modCommands.ts:401` (project move) and `workspaceTabs.ts:74` (session scope), both on a user gesture;
  - native: `workspace.rs:2308`, `2994-2997`, `3027-3030`, also on a user gesture (`ui.rs:285` → `client.rs:1634` → `order_frame`, `client.rs:1761`).
  There is no timer, refresh, resync or reconnect write. Core writes only in `handle_workspace_order_set` (`server/workspace.rs:879-916`,
  the single `set_workspace_order` call, `db/workspace_order.rs:62-74`). No re-sort and no prune on a timer.
- **Scoped writes use the live list.** `write_scope` (`navigation.rs:592`, mirrors `sidebarOrder.ts:46`) keeps out-of-scope ids in
  place, so a project move cannot clobber the session list (`projects` and `sessions` are separate keys, and absent lists are untouched).
- **Host id keying.** Native sends `moved.host_id` and the view uses the same host (`workspace.rs:3002-3030`); `hostId` is dropped for
  `local` as in the web (`client.rs:1762`). The hub strips foreign-host ids from remote writes (`hub/workspace.rs:158-170`) and ignores a
  relayed host's order (`hub/workspace.rs:476`), so a remote's order is its own.
- **Reconnect replay.** The core sends the current stored order on connect (`server/mod.rs` ~2441, `order_message`
  `server/workspace.rs:866`). `remote_orders` (`hub.rs:229`) caches only remotes' own latest broadcast. That is not stale.
- **Tauri app re-sending its order.** `setWorkspaceOrder` has two callers, both gestures. `workspace.order` handler
  (`store/index.ts:2617`) only reads.
- **Default sort for unlisted ids.** `order_by` (`navigation.rs:353`) puts unknown ids first, newest-updated first. A written order
  lists every shown project, so only a project added after the move floats to the top. That is by design and matches the web (`sidebarOrder.ts:20-27`).

## Minor, not the cause (transient flicker)

Two fast moves: the client applies move 2 optimistically, then the broadcast of move 1 arrives and overwrites the store
(`sidebar.rs:693-701` has no request-id guard; web `store/index.ts:2617` is the same). The order snaps back for a moment, then
move 2's broadcast fixes it. Both clients behave the same, so it is out of scope here. If wanted: ignore a broadcast whose
`requestId` is older than the newest local pending one.

## Proposed fix (smallest, cause-aligned)

1. **Default off** in `SidebarSettings::default` (`perch.rs:68`): `sort_by_attention: false`, matching the web. Fix the comment.
   Callers that assumed `true`: `tests/common/parity.rs:160` (`unwrap_or(true)`, mirrors a web fixture default; change to `false`
   with the web fixture, or leave if the fixtures always set it). Check `mods_navigation_parity.rs:72`.
2. **Persist the settings** like `Chrome` does: load `SidebarSettings` from a small JSON file next to the chrome file when the
   window's `Perch` is created, and write it in `set_sidebar` (or in `setSidebarSettings` after `patch` succeeds). Reuse the
   `to_json`/`patch` pair (`perch.rs:75-125`) as the file format, so no new schema. A missing or broken file means the defaults,
   as `Chrome::kept_in` does (`shell.rs:90`). Tests must not touch the user's file: use the same injected path hook the chrome
   file uses (`Perch::new` stays path-free; add `with_file(path)` called from `main.rs`/`workspace.rs` where chrome is opened).
3. Docs: add one line to the native sidebar mod note that these are per-device settings kept on disk (no new doc file).

Do (1) alone if persistence is out of scope: the user would then never see attention sort unless they turn it on, though it would
still reset on restart if they did.

## Unit tests

- `perch.rs` tests (next to `sidebar_settings_take_the_web_names_and_refuse_a_wrong_value_whole`, line ~3158):
  - `assert!(!SidebarSettings::default().sort_by_attention)`.
  - Round trip: `set_sidebar` with `sort_by_attention=false, collapsed_projects=["p"]`, create a second `Perch` with the same file,
    assert it reads back the same, and that a corrupt file gives the defaults.
- Existing order logic already has coverage (`navigation.rs:1375-1399` for `write_scope`, `tests/mods_sidebar_actions.rs:548-648` for
  `SetOrder`); no change needed there.
- Optional regression for the symptom: `navigation()` with `sort_by_attention=false` and an order `["b","a"]` returns `b, a` regardless
  of urgency; with it `true` the same input follows urgency. (`navigation.rs:1018` branch.)

## Open check I could not do without running the app

Whether the user toggled "Sort by attention" off in the native menu at all, or reordered through the `project.move` command
(`workspace.rs:3000-3031`). That command ignores `reorderable` and writes the manual order built with a default `View`
(attention off) while the display stays attention-sorted, so with the default-on setting a move through the command would show
no visible change and still store the order. Worth confirming which path the user used.

Status: DONE_WITH_CONCERNS
Summary: Native sidebar defaults to attention sort (web defaults to manual) and keeps the setting in memory only, so a manual order
reverts to urgency order on every restart. No stale or periodic order writer exists in core, native, or web.
Unresolved questions:
- Did the user relaunch the app before seeing the jump? (Not observable from the code.)
- Should persistence be one file for all sidebar view settings, or only `sortByAttention`?
