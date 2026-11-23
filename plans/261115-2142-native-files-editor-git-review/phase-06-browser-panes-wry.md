---
phase: 6
title: "Browser panes on a lazy wry child view"
status: pending
effort: 2.5 weeks
depends_on: [2, 3]
---

# Phase 6: browser pages on a lazy wry child view

Scouted 2026-11-15 on `feat/native-mods` at `5bfd0a47` (worktree `perch-wt/editor-p6`, branch `nm/editor-p6`).
Phases 1-3 had no commits yet; what this phase takes from them is listed under "Needs from earlier phases".

## Context (what the code does today)

- **Native client.** No web view exists. The drawer's Browser tab (`src/shell.rs` `Tools::Browser`) draws "Browser
  for this workspace opens in the Perch app for now" and an Open in Perch button (`src/workspace.rs:4078-4148`,
  `hand_off(Place::Browser)`). Tabs are sessions only (`src/tabs.rs` `Tabs`, ids are session ids); phase 3 adds file
  and preview tabs. `src/client.rs` knows only `browser.history.clear` (Settings).
- **Web contract to match** (`packages/web/src`):
  - Two places show pages: the drawer's Browser section, the stock screen `stock-ui/browser/main.tsx`
    (`useBrowserPages(workspaceId)`: `pages, shownId, tabCount, open, select, close, closeAll, setUrl`, store
    `drawerBrowsers.ts`, kept under `perch.drawerBrowsers`), and browser tabs in the main area (`fileTabs.ts` kind
    `"browser"`, path = URL or `blank:<uuid>`, `openBlankBrowser`, command `browser.open`, New session dialog's
    Browser). Both draw `WorkspaceBrowser.tsx` (engine `BrowserPage` in the SDK).
  - `WorkspaceBrowser.tsx`: toolbar `stock:browser-toolbar` (`BrowserToolbarProps`: `native, started, icon, address
    {value, rows, picked, onChange, onFocus, onBlur, onKeyDown...}, onChoose, onRemove, onBack, onForward, onReload,
    onOpenExternal`); the page is hidden while settings or any cover is open (`BROWSER_COVERS`: dialogs, menus,
    listboxes; the address suggestions are a listbox, so an open list hides the page); a page restarts at its last
    address (`browserPages.ts`, `perch.browserPages`: `url, title, icon` by page key); the address follows the page
    (1 s poll of `url` and `info`), and each new address or title is recorded in the core's history
    (`browserHistory.ts`: `browser.history.record/search/remove`, `browser.suggest`, capabilities
    `browser.history.v1`, `browser.suggest.v1`). Address parsing `links.ts` `browserAddress`, rows
    `addressSuggestions.ts` `addressRows` (with tests).
  - DECISIONS 2026-10-27 (address bar, history, suggestions off by default), 2026-10-26 (search engine setting),
    the "Browser limit" line (native page square at the bottom, toolbar rounded at the top).
- **The Tauri app already solved most of this** in `crates/perch-desktop/src/browser.rs` (707 lines), `shortcuts.rs`
  (694) and `glass.rs`: one child webview per page id, show/hide/position, `browser_focus` with `responder_in`
  (first responder inside the WKWebView) and `release_focus`, `nsurl_string` (wry 0.55's `url()` aborts on a nil
  URL), `browser_info` (title + `ICON_SCRIPT`), `on_new_window` keeping `target=_blank` in the page, rounded layer,
  `snapshot_png` (`takeSnapshot`), and an `NSEvent` local key monitor that resolves the app's keymap while a page
  has focus. This phase ports those pieces to `perch-native` without Tauri; they are the reference, not a dependency.
- **Prototype** (`nm/editor-measure` `src/main.rs:79-107`): `wry::WebViewBuilder::new()...build_as_child(window)`
  works on a GPUI `Window` (it implements `HasWindowHandle`). wry 0.55.1 is already in `Cargo.lock` (Tauri).
- **Spike, 2026-11-15** (scratch Swift, hidden borderless window, never ordered front; WKWebView loading
  example.com, helpers found by pid diff, `footprint`):
  - releasing the view (what wry's `Drop` does: `removeFromSuperview` and release) leaves **all three helpers
    alive 40 s later** (WebContent 21 MB, GPU 16 MB, Networking 6 MB), with a non-persistent store, a fresh
    `WKProcessPool` per view, or the default store alike;
  - calling WebKit's `_close` on the view before releasing it ends **WebContent within 2 s**; GPU (12-16 MB) and
    Networking (6-7 MB) stay for the life of the app (WebKit shares them process-wide). `_killWebContentProcess`
    does not end it; `_terminateAllWebContentProcesses` on the pool also ends it.
  - So the outline's "WebKit helpers gone within 5 s" is not reachable; see requirement 1 for the revised number.
- **Gating spike, 2026-11-15 (passed).** A standalone binary built against the vendored GPUI and wry 0.55.1 ran a
  hidden window (`show: false`, `ActivationPolicy::Prohibited`, frontmost pid unchanged, process gone after). Events
  were built in process and given to `-[NSWindow sendEvent:]` or `-[NSApplication sendEvent:]` only. Results:
  - wry makes the page first responder on `build_as_child`, even with `with_focused(false)`: the host must hand
    first responder back to GPUI's view right after creating a page.
  - With the page as first responder, keys (Cmd chords included) go only to the page; GPUI's view does not catch
    them through `performKeyEquivalent`. A local `NSEvent` monitor sees each key with the page as first responder,
    so the monitor is required, and it is sufficient.
  - `makeFirstResponder:` to GPUI's view gives the keys back, and GPUI's focused handle is intact. Throughout,
    GPUI still reports its handle as focused while the page has the keys. GPUI cannot tell, so the window keeps
    its own "a page has the keyboard" flag (to blur the terminal caret and choose the key owner).
  - Synthetic presses given to a hidden, non-key window reached neither view and moved no first responder. AppKit's
    own click-to-focus cannot be proven headless. The monitor (left mouse down) therefore sets first responder
    explicitly: a press inside a shown page's frame gives that page the keys; a press anywhere else gives them to
    GPUI's view. The event then continues unchanged. Proven both ways through `NSApplication sendEvent:`.
  - `_close` through wry's `WebViewExtMacOS::webview()`, then drop: WebContent is gone within 1 s; GPU and
    Networking stay, as in the Swift spike.
  Spike source: the session scratchpad (`focus-spike/`). It was not committed.

## Requirements

1. **Lazy and returned.** No `wry`/WebKit code runs until the first page is shown. Every page's view is created on
   its first show and destroyed with `_close` (guarded by `respondsToSelector:`, then plain release) when its page or
   tab closes. Within 5 s of the last page closing: WebContent pids gone, and native + remaining helper footprint
   within **+25 MB** of the pre-page baseline (GPU and Networking stay; measured, not assumed).
2. **One view per page**, keyed by page key (drawer page `drawer\n<id>`, tab `fileTabKey`, as the web), positioned
   to its slot's painted bounds after every frame, shown only while its slot painted this frame; a page whose drawer
   tab or browser tab is not on screen is hidden and keeps its state (as the web: closing is how memory returns).
3. **Covers.** While any floating screen other than `toast` is open (menus, palette, dialogs, keybind help, tab drag,
   new session), while the page's address suggestion list is open, or while Settings is open, each shown view is
   hidden and a still snapshot (`takeSnapshotWithConfiguration:completionHandler:`) is drawn in its slot until the
   cover closes (owner decision 5). Until the snapshot arrives the slot draws `surface-dim`. Same set as the web's
   `BROWSER_COVERS` (the web hides on any cover, not only intersecting ones: kept, it is simpler and matches).
4. **Focus and keys.**
   - A press on a page gives it the keyboard, and a press anywhere else gives it back. The monitor (left mouse down)
     sets this explicitly rather than leaving it to AppKit (spike). A new page hands first responder back to GPUI's
     view at once, because wry takes it on creation. Opening or picking a page in the drawer, or Enter in the
     address bar, focuses the page (`makeFirstResponder`, never `activate`). The window keeps a "page has the
     keyboard" flag, since GPUI's own focus does not change.
   - While a page has the keyboard, an `NSEvent` local monitor (installed with the first view, removed with the
     last) resolves each key-down with the window's own `keymap.rs` (`Keymap::resolve`, scopes `Any` and
     `OutsideTerminal`, leader chord state included); a hit is consumed and sent over a channel to the workspace,
     which runs it on its next tick; anything else reaches the page. IME composition (`hasMarkedText`) is never a
     shortcut. Repeat follows the binding's own rule.
   - Taking the keyboard back restores GPUI's focus as it was (spike). Hiding or closing a focused page first hands first responder back
     to GPUI's view (`release_focus`), restoring GPUI's last focused handle.
   - Escape goes to the page (sites use it: dialogs, full screen), as the desktop; a click or a window shortcut
     takes focus back (lead, 2026-11-15).
5. **Security.** No IPC handler, no initialization script, no custom protocol on any page view (asserted on the
   builder config in tests). Only `http(s)`, `about:blank` and, as the shipped desktop does, a local file an agent
   printed (`file:` with no host or `localhost`, an existing file, loaded with `loadFileURL:allowingReadAccessToURL:`
   rooted at its folder, port of `perch-desktop` `web_url`/`is_local_file`/`load_file`) load;
   `with_navigation_handler` refuses every other scheme. New windows (`target=_blank`, `window.open`) navigate
   the same page (`with_new_window_req_handler` returning deny after navigating). The native client has no web
   cookies, so the core's `perch_local` cookie cannot leak; pages use WebKit's default persistent store so a person
   stays signed in to sites. Downloads: `with_download_started_handler` saves only into `~/Downloads` under a unique
   name (navigation-started downloads only follow a person's click in WebKit's own policy).
6. **Toolbar and address.** `stock:browser-toolbar` on the mod engine with the web's `BrowserToolbarProps`, one
   in-flow copy per page keyed `browser-toolbar#<page key>`. The address draft, its suggestions and their keys are
   the host's (Rust), as `WorkspaceBrowser.tsx` keeps them out of the screen: `browserAddress` and `addressRows`
   ported to Rust with one JSON case table read by both the web tests and the Rust tests; history and suggestions
   through the core's existing `browser.history.*` and `browser.suggest` (capability-gated; without them, no rows),
   suggestions only when the `browserSearchSuggestions` setting is on, after a 150 ms pause, stale answers dropped.
   Back, Forward, Reload, Open externally (`handoff::open_link`), address follows the page (1 s poll of URL, title,
   icon while shown, as the web), each new address/title recorded in history.
7. **Places.** (a) The drawer's Browser tab draws `stock:browser` (`useBrowserPages`, `BrowserPage`) in place of the
   hand-off text. (b) Browser tabs in the main area (phase 3's tab kinds), opened by `browser.open`, the New session
   panel's Browser entry and test mode; a browser tab's pane is the page (toolbar + view), split like any pane.
   Pages, last address/title/icon and drawer selection persist per window in `browser.json` beside the window's
   frame file (`Chrome::kept_in`'s directory), as the web keeps them per window.
8. **Zoom and look.** The window's zoom (`src/zoom.rs`) is the page's zoom (`set_zoom`); the view's layer is rounded
   at the bottom corners only (`maskedCorners`) under a toolbar that is rounded at the top, as DECISIONS'
   "Browser limit" asks.
9. **For phase 7's gate** (lead note, 2026-11-15): test mode opens a browser tab at a URL and closes the active tab;
   the overlay snapshot is a named element (`browser-snapshot#<page key>`) the fake can draw; the teardown probe
   reports WebKit helper pids before, with and after. Gate states named `<screen>.<state>`:
   `browser-toolbar.toolbar` and `browser.pane-hidden-under-menu` are phase 7's to add.

## Design

```text
 stock:browser (drawer, React)      browser tab pane (Rust)
   useBrowserPages ── host data        │
   <BrowserPage pageKey> ─ engine ─────┤
                                       ▼
            BrowserSlot element (perch-native, GPUI)
            ├─ toolbar: ModView of stock:browser-toolbar#<key> (props from Browsers)
            └─ page area: records painted bounds; draws snapshot / blank / nothing
                                       │ after each frame
                                       ▼
            Browsers (per window, no GPUI types): pages, drafts, covers, focus, lifecycle
                                       │ PageView trait
                     ┌─────────────────┴──────────────────┐
              WryPage (macOS, wry 0.55)              FakePage (tests: records calls)
              + keys.rs NSEvent monitor ── channel ──► Workspace runs the command
```

- `src/browser/mod.rs`: `Browsers` owns `HashMap<PageKey, Page>` (`url, title, icon, draft, rows, picked,
  started, shown_this_frame, covered, snapshot`), `drawer: Vec<DrawerPage>`, `active` per workspace, and
  `Box<dyn PageFactory>`. `reconcile(painted: &[(PageKey, Bounds)], covered: bool, zoom)` runs after each frame:
  creates on first show, moves, shows, hides, asks for a snapshot on the first covered frame. `close(key)` releases
  focus, then `_close`s. Pure logic over the trait, unit-tested.
- `src/browser/view.rs`: `trait PageView { set_bounds, show, hide, navigate, back, forward, reload, url, info,
  focus, has_focus, snapshot(cb), set_zoom, close }` and `WryPage` (`#[cfg(target_os = "macos")]`), with
  `nsurl_string`, `ICON_SCRIPT`, `responder_in`, `release_focus`, `round_bottom`, `snapshot_png`, `close_page`
  (`_close`) ported from `perch-desktop`.
- `src/browser/keys.rs`: the `NSEvent` monitor (key-down mask only), `NSEvent -> gpui::Keystroke`, the
  composing check, and the channel to the workspace. One file, narrow API (`install(tx, keymap_snapshot)`,
  `remove()`), as the outline's risk asks.
- `src/browser/address.rs`: `browser_address(input, engine)`, `address_rows(typed, history, suggestions, engine)`,
  and the toolbar key handling (arrows, Enter, Escape) as `WorkspaceBrowser.tsx`'s `onKeyDown`.
- `src/browser/slot.rs`: the `BrowserSlot` element and the `browser` engine for phase 2's engine node
  (`files.engine("browser", key)` resolved through `host.js`, as phase 2 adds `"code-editor"`).
- `src/mods/perch.rs`: `useBrowserPages` data and actions for `stock:browser`, toolbar props and `ask` kinds for
  `stock:browser-toolbar` (callbacks as results, as every native screen).
- `mods/browser/`, `mods/browser-toolbar/` (`main.js`, `mod.json`, hand-written as other screens); `SCREENS` in
  `mods-runtime/react/build.mjs` gains both; `sdk.mjs` gains `useBrowserPages`, `BrowserPage` (engine node),
  `openBrowserTab` already exists.

## Files

- New: `crates/perch-native/src/browser/{mod.rs,view.rs,keys.rs,address.rs,slot.rs}`,
  `crates/perch-native/mods/{browser,browser-toolbar}/{main.js,mod.json}`,
  `packages/web/src/addressCases.json` (shared case table), `scripts/measure-webview/teardown.sh` (probe).
- Change: `crates/perch-native/Cargo.toml` (`[target.'cfg(target_os = "macos")'.dependencies] wry = { version =
  "0.55", default-features = false, features = ["os-webview"] }`, plus `objc2`, `objc2-foundation`, `block2` at the
  versions `perch-desktop` already locks), `src/lib.rs`, `src/workspace.rs` (drawer Browser, browser tab panes,
  reconcile after frame, covers, command channel), `src/tabs.rs` (browser tab kind on phase 3's model),
  `src/keymap.rs` (`browser.open` if absent; `Keymap` snapshot for the monitor), `src/client.rs`
  (`browser.history.record/search/remove`, `browser.suggest`), `src/test_mode.rs` (`browser <url>`, `close`),
  `src/mods/perch.rs`, `mods-runtime/react/{sdk.mjs,build.mjs}`, `mods/react-runtime/host.js` (engine `browser`),
  `mods/perch.d.ts`, `packages/web/src/addressSuggestions.test.ts` and `links.test.ts` (read the JSON table).
- New tests: `crates/perch-native/tests/browser_pane.rs` (`harness = false`, offscreen window, `FakePage`),
  unit tests in `browser/mod.rs` and `browser/address.rs`.

## Steps

1. **Spike (done 2026-11-15, passed; see Context).** As planned: In a hidden test-mode client
   (`PERCH_NATIVE_TEST=1 PERCH_NATIVE_HIDDEN=1`, isolated env, frontmost watcher): create a wry child, confirm
   (a) `_close` through wry's `WebViewExtMacOS::webview()` ends WebContent as in the Swift spike, (b) a synthetic
   `makeFirstResponder` to the page and back to GPUI's view leaves GPUI's focus handle and key dispatch intact
   (no real key events: `NSWindow sendEvent` of a constructed `NSEvent` to the hidden window only), (c) the local
   monitor sees events sent that way. If (b) fails, stop and report before building on it.
2. `address.rs` + JSON table; web tests switched to read it; Rust tests pass the same cases.
3. `Browsers` + `PageView` + `FakePage`: lifecycle, reconcile, covers, snapshot request, focus release order,
   persistence to `browser.json`. Unit tests first.
4. `WryPage` (port from `perch-desktop`), navigation/new-window/download handlers, rounded bottom layer, zoom.
5. `BrowserSlot` + engine `browser`; drawer Browser through `stock:browser`; browser tab panes on phase 3's tabs;
   `browser.open`, New session's Browser, test mode steps.
6. Toolbar screen props/asks, history and suggestions through the client, 1 s poll while shown.
7. `keys.rs` monitor and the command channel; Escape and IME rules.
8. Teardown/memory probe; numbers appended to `editor-plan/measurements.md`.

## Tests and acceptance

- `browser/address.rs` unit tests: every case of `addressCases.json` (addresses, ports, localhost/IP to http,
  search per engine, refused schemes, row order and caps); `npm test` reads the same file.
- `browser/mod.rs` unit tests (`FakePage`):
  `no_view_exists_until_a_page_is_first_shown`, `closing_the_last_page_closes_every_view`,
  `a_page_not_painted_this_frame_is_hidden_and_kept`, `bounds_follow_the_slot_each_frame`,
  `any_floating_screen_but_toast_covers_and_requests_one_snapshot`, `the_suggestion_list_covers_its_own_page`,
  `uncovering_shows_the_view_and_drops_the_snapshot`, `hiding_a_focused_page_releases_focus_first`,
  `pages_and_last_address_survive_a_reload_of_browser_json`, `page_config_has_no_ipc_no_script_no_protocol`,
  `only_http_https_about_blank_and_existing_local_files_navigate`, `new_window_requests_navigate_the_same_page`,
  `downloads_go_to_downloads_with_a_unique_name`.
- `tests/browser_pane.rs` (offscreen GPUI, `FakePage`, window events only):
  `drawer_browser_opens_a_page_and_draws_toolbar_and_slot`, `browser_tab_opens_from_command_and_closes`,
  `split_browser_tab_follows_its_pane_bounds`, `menu_over_page_draws_named_snapshot_element`
  (`browser-snapshot#<key>` present, view hidden), `address_enter_navigates_and_focuses_page`,
  `address_arrows_pick_rows_and_escape_closes_then_restores`, `test_mode_browser_and_close_steps`,
  `monitor_hit_runs_window_command_and_miss_reaches_page` (monitor logic over a fake event source),
  `composing_key_is_never_a_shortcut`.
- Probe `scripts/measure-webview/teardown.sh` (isolated core and client, hidden window, frontmost watcher, a local
  static page served from scratch): prints WebKit helper pids and footprint before, with one page, and 1/5/10 s after
  the last close. **Acceptance:** one page within +100 MB over the no-page baseline; WebContent pids gone within
  5 s; native + remaining helpers within +25 MB of baseline after 5 s; no frontmost change during the run.
- Plan validation checks (plan.md) pass; `cargo clippy` adds no warnings; `cargo test -p perch-native` alone.
- Phase 7 records a person's pass on a lit screen: clicking into and out of a page, window shortcuts from a page,
  menus over a page.

## Risks

- **First responder and GPUI focus** (most fragile): GPUI may not expect another view to take first responder;
  step 1 proves the hand-off before anything else, and all AppKit focus code stays in `view.rs`/`keys.rs`.
- **Private selector `_close`** (accepted by the lead, with a comment in code naming why) may change in a macOS release; guarded by `respondsToSelector:`, fallback is plain
  release (memory then stays until quit) and the probe catches it. Not App Store relevant today.
- **Snapshot latency**: the snapshot arrives a frame or two after the cover opens; the slot draws `surface-dim`
  meanwhile (a brief flat fill rather than a page drawn over the menu).
- **GPU and Networking helpers** (about 20 MB) stay after first use until quit: WebKit's design, accepted in
  requirement 1.
- Linux and Windows: `wry` is macOS-only behind `cfg`; elsewhere the drawer keeps today's hand-off text.

## Rollback

Additive behind the first page: without the `browser` module wired into `workspace.rs` the drawer falls back to
today's hand-off and no browser tab kind is offered. Reverting the merge removes `wry` from `perch-native`.

## Needs from earlier phases

- Phase 2: the engine node (`data-perch-engine`, `files.engine(name, key)` in `host.js`) and the rule that keys a
  native element takes are not also sent to the screen; in-flow screen copies keyed per instance.
- Phase 3: tab kinds in `tabs.rs` (file and preview tabs) so a `browser` kind slots in, the pane drawing a
  non-terminal tab, Back/Forward over non-session tabs, and the close path for them.
- Nothing from phase 1. Phase 6's drawer half (requirement 7a) needs only phase 2; the tab half needs phase 3.

## Decisions (lead, 2026-11-15)

Plan approved. `file://` matches the shipped desktop; Escape goes to the page; private `_close` accepted, guarded,
with a comment; plan.md's budget and dependencies (2 and 3, 2.5 weeks) were updated to match this file.

## Next steps (checkpoint 2026-11-16 05:30 UTC)

Branch `nm/editor-p6` at 0b14e370 (clean, build output cleaned), worktree `/Users/hwiii/Github/perch-wt/editor-p6`. Not
merged into feat/native-mods. Done: engine, WebKit view, key monitor, address bar (shared case table), browser tabs
(`<ws>\nurl` / `<ws>\nblank:<n>`), drawer `stock:browser` on phase 2's engine node (`browser` kind), toolbar screen,
history and suggestions, tests `browser_pane`, `browser_tabs_window`, `browser_webkit` (PERCH_WEBKIT_PROBE=1).

1. Merge feat/native-mods; when phase 7's test_mode parser is there, fill `open_browser` (and `close_tab` if phase 3
   has not): the code is in the session scratchpad `test-mode-openers.diff` (`browser.open {url}` until ok, then wait
   for a browser tab shown; close = `tabs.close` on the active tab).
2. When phase 3 lands: `tab_kind`/`workspace_tabs` give browser tabs `kind: "browser"` (title from `browser_title`),
   Back/Forward and close over them, New session's Browser entry runs `browser.open`.
3. Name the gate states `browser-toolbar.toolbar` and `browser.pane-hidden-under-menu` for phase 7.
4. Run `npm run parity:web` in e2e/ before `npm run test:mods-runtime` (45 failures are only the missing reference).
5. Then merge into feat/native-mods, mark the phase done in plan.md, `perch report`, remove the worktree.

### Update 2026-11-16 10:40 UTC

Merged into feat/native-mods at c5fedd50. Browser tab ids are the web's `fileTabKey` (`<ws>\n\0browser\n<url|blank:n>`);
`file_tab()` excludes them. Remaining: step 1 (phase 7's `open_browser`/`close_tab` stand-ins, once merged) and step 3
(gate state names); Back/Forward over non-session tabs is phase 3's. Then mark done, report, remove the worktree.
