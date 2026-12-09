# Native client (`crates/perch-native`)

The macOS GPUI client and, since 2026-11-21, the macOS product: another view of the same `perch-core`
as the Tauri app, aiming to look and behave the same. Agents: start with [`crates/perch-native/AGENTS.md`](../crates/perch-native/AGENTS.md)
(module map, hard rules, test commands). This file holds the behaviour contracts that cross modules.

## How a screen is drawn

- **Rust views:** the window frame (`shell.rs`), terminals (`terminal/`), and the engines under stock
  screens: file browser and editor (`files/`, `editor/`), diff list (`diff/`), Git store (`git/`), browser
  panes (`browser/`, WebKit).
- **Stock screens:** sidebar, tab strip, tab-drag ghost, pane header, status bar, Files, Git/review,
  settings, dialogs, palette and so on are the web's `packages/web/src/stock-ui/<id>/`, exported by
  `npm run build` into `crates/perch-native/mods/<id>/` and run on QuickJS through our React runtime
  (`mods/react-runtime`, `mods-runtime/react`: a DOM shim, a CSS cascade, and `describe` → `gpui.mjs`, which
  builds gpui-kit elements). Same source as the web, so a fix there fixes both.
- **Data:** a screen reads `@perch/sdk`. Natively that is `src/mods/perch.rs`, split into **parts** (`store`,
  `view`, `window`, `sidebar`, `workspaces`, ...). A screen re-renders only when a part it read moves. Put
  fast-changing data (pointer, drag geometry) in its own part, or the whole window re-renders.
- **User mods:** `<data dir>/native-mods/<id>/` replaces the stock screen of that id (hot reload).
  `docs/MOD-SDK.md` is the API.
- **GPUI:** pinned at `gpui-pre =0.3.13` (the release that publishes `gpui-pre-ios`) in perch-native and
  vendored gpui-kit, with `vendor/gpui-pre*` patched where marked `PERCH:` (herdr's API gpui-shell names,
  the idle display-link pause on macOS 12/13, `PERCH_NATIVE_PERF` frame logs); see `THIRD_PARTY_NOTICES.md`.
  Moving the pin moves every `gpui-pre-*` crate and `Cargo.lock` together.

## Performance budgets

| Budget | Value | Where |
| --- | --- | --- |
| Script `render()` call | 50 ms, then cut off (last good render stays, error banner) | `vendor/gpui-kit/crates/shell/src/engine/quickjs/sandbox.rs` `Budgets` |
| Script event handler or task | 500 ms | same |
| Module load | 5 s | same |
| Terminal parse turn | 6 ms live, 250 ms replay | `terminal/view.rs` |
| Product targets | mounted tab switch p95 ≤ 50 ms, restore inactive view p95 ≤ 150 ms | `PRODUCT-STRATEGY.md` |

QuickJS has no JIT. Hover, drag following and scrolling run in Rust with zero script renders
(`tests/mods_responsive.rs`). During a tab drag no screen other than the strip and its ghost
re-renders; their script stays under 4 ms a move with 20 tabs (`tests/tab_order_window.rs`, release). Measure hot paths with `tests/screen_engine_measure.rs`.

## Workspaces and tabs

- **A workspace's strip** shows every session the core lists for that workspace (agents and plain
  terminals, in the core's order with the person's drag order on top), plus this device's file,
  review and browser tabs of that workspace. Parity source: the web's `workspaceTabs.ts`,
  `store/selectors.ts` `activeWorkspaceSessions`, `tabOrder.ts`, `splitSets.ts`. Opening any session
  shows its workspace's strip, with that session active.
- **Shared tabs:** a workspace's strip and splits are the core's (`workspace.tabs`): each change is
  written back, and a change from another device is merged in (`tabs::merge`, as the web's
  `sharedTabs.ts`). Sessions closed here without ending stay out of this window's strip only.
- **Per viewer:** the active tab, zoom, previews, drawer tab and widths are this window's. The
  order the sidebar shows (`workspace.order`) is the core's and is changed only by a person's reorder
  (`workspace.order.set`, the whole list from the latest core order).
- **Closing:** closing a session tab ends the session (as the web's `closeGuard.ts`); a tab only
  watching another view's session just closes, and stays closed after a relaunch. Closing a bot's tab
  asks nothing and ends nothing: the bot runs on, and its row in the sidebar opens the tab again. A tab
  opened while its bot is stopped is refused (only Start starts a bot) and attaches once the bot runs.
- **Drawer (Files, Git, Browser):** follows the focused tab. For a local terminal whose current
  directory differs from its workspace's path, Files and Git show that directory through a
  `term:<session>:<b64url dir>` scope (web `terminalScope.ts`; the core verifies it and keeps a
  grant). A file tab opened there belongs to the owning workspace's strip and outlives the terminal.
- **Sidebar peek (native app only):** with the sidebar hidden (⌘B), the pointer staying 80 ms within
  6 px of the window's start edge slides the sidebar over the content (0.18 s in, 0.13 s out; a fade
  under Reduce Motion). Leaving it, Escape or a choice in it (opening a session, workspace, new
  session or chat, the Navigator or Settings) puts it away. It never moves the content or takes the
  keyboard, and the rest is timed by the window: no script runs while the pointer moves along the
  edge (`tests/sidebar_peek_window.rs`). Showing the sidebar with ⌘B ends a peek.
- **The review's diff (native app only):** the stock review screen draws its diff with the window's
  `DiffView` (`src/diff/`). Each file header is flat: the status letter, the file's icon, its name and folder, `+N −M`,
  then quiet icons for Ask agent, Open file (`onOpenFile`) and Viewed; pressing the name folds the file. The number
  column fits each file's own numbers, and the hover ＋ stands in for the number. "N unmodified lines" rows stand before and between hunks; a press shows
  every line (`onShowAllLines`). A wheel or trackpad scroll that brings another file to the top tells the screen
  (`onTopFile`, once per file), so the toolbar's ← → and position follow the reader. A paired deletion and addition tint the part that changed. Lines take
  the editor's syntax colours: each side of a file is parsed in order (a deletion from the old text, an
  addition from the new) on a thread of its own when a diff arrives, below the UI thread's priority. Lines
  draw plain until it ends, and a new diff or a closed view stops it. The web's review has none of these
  rows or colours: the parity gate accepts the review states that differ.

## Kept on this device

All under the native mods folder (`mods::user_dir()`, beside the core's database). A missing or broken
file gives defaults.

| File | Holds |
| --- | --- |
| `.window.json` | drawer tab, column widths, per-workspace strips (a cache of the core's shared tabs, for a relaunch and offline): non-session tabs and their order, split sets, active tab, tabs closed without ending |
| `.browser.json` | browser pages (URL, title, icon) and the drawer's page |
| `.sidebar.json` | sidebar view settings: organize, sort by attention (off by default), show terminals, folded rows |
| `keys.json` | chosen keys (`keymap.rs`) |

## The installed app

Since 2026-11-18 the native client is `/Applications/perch.app` (owner), built by
`scripts/reinstall-desktop-native.sh`: the window, `perch-core`, the `perch` CLI and the web build in one
bundle with the Tauri app's identifier and signing identity (grants are kept). The window starts the
bundled core when `core.json` names none that is running, on port 47788; the core outlives the window
and serves the phone and terminals. Replaced bundles are kept in `~/.perch/replaced-apps/`.
`scripts/reinstall-desktop.sh` still builds the Tauri app.

For a local-only reinstall, run:

```sh
PERCH_SKIP_RELAY=1 ZIG=/opt/homebrew/opt/zig@0.16/bin/zig sh scripts/reinstall-desktop-native.sh
```

Use a checkout with the gitignored `crates/perch-desktop/tauri.macos.conf.json` for signing. The
installer keeps the signature, restarts the core to serve the new web assets, and opens the app
without taking focus. Without `PERCH_SKIP_RELAY=1`, it also attempts to deploy the phone's web app
through [scripts/deploy-relay.sh](../scripts/deploy-relay.sh).

## Keyboard focus

Tab, Shift-Tab, Return, Space, F6 and Escape work in the stock screens that take the keyboard (not the toasts or the tab-drag ghost) ([decision](DECISIONS.md), plan
`plans/261202-1818-native-tab-navigation`). Always on; it does not follow macOS's Keyboard navigation setting.

- Focus lives in each screen's own script DOM (`document.activeElement`), not in GPUI. Tab and Shift-Tab follow the web's
  order, which `e2e/native-parity` gates for seven screens against WebKit's Option-Tab (a keyboard result is never
  waived). Return presses a button, link or summary and Space a button, summary or `role=button`, and ticks a check box or radio
  (`renderer.mjs` `key`: the runtime's default actions); a screen changes them only with its own `preventDefault`.
- A key's focus shows the web's `:focus-visible` ring (2px accent outline); a click shows none and hides one. A click
  never moves the keyboard to a button, so typing stays in the terminal.
- F6 and Shift-F6 (`focus.region.next` and `.prev`, rebindable in Settings > Keyboard, in its last group) move the keyboard between the
  parts of the window: sidebar, tab strip, pane header, content, drawer, status bar. Tab past an in-flow screen's last
  control continues into the next part. Modal screens (Settings, dialogs, menus) wrap inside themselves, which the
  web's confirm does not (an accepted difference). Escape with nothing to cancel gives the keyboard to the active pane.
- A terminal, the editor and a browser page that hold the keyboard keep Tab. The window's own shortcuts run first.
- Settings > Keyboard lists the web's commands (not its package commands), in its order, all on one page (`SETTINGS_ORDER` in
  `keymap.rs`), then a last group, "Only in this app", of the commands the web has not (copy, paste, the region keys,
  ...), so every command can be rebound there. The gate leaves that group's Tab stops out (`keyboardNativeOnly` in the
  fixture) and expects them on native only, at the end, as many as `keyboardNativeOnlyStops`. Reset all clears a native-only binding too, and the web's page clears the web's rule the same way.
- Budget: a Tab press is one handler call and one describe. Release, 44 sessions: median 8.5 ms, worst 14 ms of
  script; Settings > Keyboard (261 stops: the web's 241 and the last group's 20) a median of 14 ms, worst 15 ms over 180 presses, with no script error. A 300-file Review misses the 16 ms target (about 20 ms median, 28 ms
  worst; `git_many_files_window` prints it and asserts 100 ms): the cost is the focus change on a rail row
  (restyle and describe), not release code: a debug build costs as much.
- Not done: VoiceOver does not read the stock screens (the script's focus is not an AccessKit node); see the
  [roadmap](ROADMAP.md#native-desktop-client-gpui).

## Not yet the same as the Tauri app

- Settings > Mods and Settings > Permissions are not the web's pages: they say what the section is and
  where this app keeps it (the `native-mods` folder; System Settings). There is no "Open in Perch": a
  `perch://` link from here comes back to this window.
- The chat cannot attach images yet (it says so and points to the CLI view).
- No closed-tab history or Reopen.
- The chat says "Connecting to CLI…" when its terminal could not attach (an agent that did not start). A bot's lead
  says nothing until the core answers whether the bot is stopped, then that it is stopped and how to start it
  (`data-state` `checking`, then `stopped`). The reason and Retry CLI are in the Terminal view.
- `perch://open?place=<files|changes|browser|chat|settings>[&session=<id>]` is handled here: `Info.plist` declares the
  scheme, the app queues links from the system, and `Workspace::open_link` (`workspace/links.rs`) shows the place
  (session tab; files = the drawer's Files; changes = the review tab; browser = a blank browser tab; settings). The
  grammar is the Tauri receiver's (`handoff::parse_link`). It only navigates. A link whose session the core has not
  listed yet (the window is starting) waits up to 30 s, the latest replacing an older one; a link that is malformed,
  not ours, or names no session is ignored with a log line. Without a session, files/changes/browser use the shown
  workspace (the browser, else the computer's first).
- Remaining differences and visual gate failures: `plans/261113-0037-native-terminal-fixes-and-mod-engine/next-steps.md`
  and `node e2e/native-parity/compare.mjs`.
