# Review round 9: browser everyday browsing (after the round 8 fixes)

pi (openai-codex/gpt-6.2-sol) failed again with a usage error ("Codex error: The usage limit has been reached"), so this round also ran the code-review skill at high effort against `git diff main...HEAD` (6 commits).

## Findings

```json
[
  {
    "file": "crates/perch-desktop/src/everyday.rs",
    "line": 90,
    "summary": "When a page moves to another profile or its profile is removed in the desktop app, its popups and their data are left behind. `close_and_wait` (used by `browser_show` and `browser_remove_profile`) just calls `view.close()`. It skips what `browser_close` does: `forget()`, which closes the page's popups and clears its failure, and `release_focus`. Popup windows are never added to `STORES`, so `browser_remove_profile` cannot see them either. Fix: have `close_and_wait` do the same cleanup as `browser_close` (release focus, then `forget`, which closes the popups). Also close or wait for the popups opened from the store before calling `remove_data_store`.",
    "failure_scenario": "A page on profile Work opens a `target=_blank` popup (a popup window in the same named store). The person removes Work in Settings. `browser_remove_profile` closes only the tab's view, and the popup still uses the store. `remove_data_store` is refused or the store survives, so Work's cookies stay on disk after the person confirmed 'Remove Work and its data'. The popup also keeps running, signed in, in a profile that no longer exists. A profile switch also leaves the old page's failure banner state and popups behind.",
    "severity": "important"
  },
  {
    "file": "packages/web/src/components/WorkspaceBrowser.tsx",
    "line": 206,
    "summary": "In the desktop app, a page with a light or dark viewport goes back to the system appearance after its profile changes. `sync` resets `look` to 'system' and sends `show` (which closes and remakes the view under `STORE_CHANGES`, waiting up to 2 s) and `appearance` together without awaiting either. `browser_appearance` takes no lock, so it runs against the old view or finds none. The new view then gets the default appearance, and `look` already says it is dark, so the call is never sent again. Fix: send `appearance` only after the `show` promise resolves (chain it), or apply the appearance inside `browser_show` when the view is made.",
    "failure_scenario": "Viewport row open with Dark selected. The person picks profile Work in the toolbar. `show(profile=Work)` waits on close_and_wait while `appearance(dark)` sets the old WKWebView. The old view closes and the new one is made with no appearance. The page renders light while the toolbar's Dark segment is pressed, and it stays that way until the person toggles appearance again.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/mods/browser-toolbar/main.js",
    "line": 161,
    "summary": "In the native app before macOS 14, an agent's page shows a 'Clear data…' button that does nothing, and the button names the wrong profile. The toolbar wrapper's `props()` rebuilds `profile` without `canClear`, so the `canClear: false` that `everyday.rs` `profile_props` sends never reaches the screen, and `canClear !== false` shows the button. Without named stores the options list leaves out Agent, so the name lookup for `current: \"agent\"` falls back to 'Default'. Fix: pass `canClear: raw.profile.canClear !== false` through in `props()`. Also add the current profile to the options (or name Agent) when it is not listed.",
    "failure_scenario": "macOS 13, an agent's page, profile row open. The toolbar shows 'Clear data…'. The confirm reads 'Clear Default's cookies and site data? You are signed out of its sites.' Clicking Clear runs `browser.profileClear`, then `clear_store(Some(AGENT_STORE))`, which returns early in `webkit::clear_store` because there are no named stores. Nothing is cleared and nothing is reported, after a confirm that named the wrong profile.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/src/workspace.rs",
    "line": 3825,
    "summary": "With 'Open web links in: Perch' set, links that Settings screens mean to open in the system browser open in a hidden Perch tab instead. `link.open` used to call `handoff::open_link` (system browser); now it calls `open_web_link`, which follows `browserLinks`. `settings-props.js` `openExternal` (pairing and agent docs links) and `host.js` `openLink` both send `link.open`, and neither passes `shift`, so Shift-click cannot pick the other place from those screens. Fix: give `openExternal` a path that always uses the system browser (for example `{url, external: true}`, or a separate command). Pass the click's `shiftKey` from `host.js` `openLink`.",
    "failure_scenario": "browserLinks = \"perch\". In Settings > Devices or Agents the person clicks a docs or pairing link that calls `openExternal`. Before this change it opened in Safari. Now `open_web_link` opens a browser tab in the shown workspace behind the Settings overlay, so the click seems to do nothing. The web app's own `openExternal` still uses `window.open` externally, so the two apps now behave differently.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/src/browser/everyday.rs",
    "line": 477,
    "summary": "In the native app, removing a profile can leave its data on disk. `set_profiles` closes the views on the removed profile (`set_profile` → `view.close()`) and calls `remove_store` in the same call, before WebKit has released the store. Popups that were never adopted as tabs (still in `window.popups`) are not moved off the store at all. `remove_store` only logs a failure with `eprintln`. Fix: remove the store once its views are gone (defer to a later poll or retry until removal succeeds), close un-adopted popups of those pages first, and report a failed removal to the person.",
    "failure_scenario": "Profile Work has one open page. The person removes Work. The page's WKWebView is closed and `remove_data_store` is called right away. WebKit refuses because the store is still in use (a deallocation pending, or a popup still open). The error goes to stderr only, and Work's cookies and logins stay on disk with no settings entry left to find or clear them.",
    "severity": "important"
  },
  {
    "file": "crates/perch-core/src/settings.rs",
    "line": 648,
    "summary": "Two apps editing profiles at about the same time can delete a newly made profile and its data. `browserProfiles` is patched as the whole list, built from each client's last copy (settings-general `add` and Remove send `[...profiles, …]` or `profiles.filter(...)`), and the core replaces the list outright. Every app treats an id missing from the new list as removed and deletes that store (WorkspaceBrowser's `remove_profile` subscription, native `set_profiles`). Fix: patch profiles by operation (add, rename, remove id) or with a version check, so a stale list cannot drop entries it never saw.",
    "failure_scenario": "The person adds profile Work in the desktop app's Settings and signs into sites on it. Before the native app's Settings receives the new list, they remove profile Old there. The native app sends `[...]` without Work. The core stores that list, and both apps then call `remove_profile` / `remove_store` for Work, deleting its cookies and logins the person never asked to remove.",
    "severity": "important"
  },
  {
    "file": "packages/web/src/components/WorkspaceBrowser.tsx",
    "line": 107,
    "summary": "A page can load in a profile the toolbar has no control for. `profile` is computed from the kept `chosen` id whether or not `profilesKept` (capability `browser.profiles.v1`) is true. It is then passed to `browser_show`, which makes the view in that named store, while the toolbar's profile row is hidden. The native app does the same: `set_profiles` returns early on None, so kept profiles are never reset. Fix: use `profile = profilesKept ? … : \"\"`. In native, treat a missing capability as an empty list for page placement only, without removing stores.",
    "failure_scenario": "A page was on profile Work. The app then connects to a core without `browser.profiles.v1` (older core, or capabilities not loaded yet). The page is made in Work's store, signed into Work's sites, but there is no profile button to see or change that.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-desktop/src/everyday.rs",
    "line": 107,
    "summary": "In the desktop app, 'Clear data' reloads only the page it was clicked on. `browser_clear_data` clears the profile's whole store but reloads only that tab's view, so other tabs on the same profile keep showing signed-in pages until they navigate. The native app's `poll_downloads` reloads every page whose profile maps to the cleared store. Fix: in the completion callback, reload every label in `STORES` whose store equals the cleared one.",
    "failure_scenario": "Two desktop tabs on profile Work. Clear data from tab A. Tab A reloads signed out, while tab B still shows the signed-in app until the person navigates and finds the session gone.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/perch-sdk.d.ts",
    "line": 2955,
    "summary": "Mod authors reading the SDK types see the wrong docs on two toolbar props. The JSDoc for `viewport` sits directly above the JSDoc for `profile`, so the `profile` property carries both comments and `viewport` (declared after it) has none. Fix: move the viewport comment down to just above `viewport?: {`.",
    "failure_scenario": "Hovering `BrowserToolbarProps['profile']` in an editor shows the viewport's description, and `viewport` shows no documentation.",
    "severity": "nit"
  }
]
```

## Dispositions

Fixed in "fix(browser): a removed profile's store goes once its pages let go, Settings links leave Perch".

1. Desktop profile move or removal left popups behind: fixed. Tab close is one function (`close_view`: focus, asked file, `forget` with its popups, then the view), which `close_and_wait` uses, and it waits for the page's popups to go too.
2. Desktop appearance racing the remake: not changed. `browserCall` queues every call behind the previous one (`browserNative.ts` `queue.then(...)` returns the invoke's promise), so `appearance` runs only once `show` has resolved, after the view was made again. The WorkspaceBrowser test checks that `appearance dark` follows the last show.
3. Native Clear data before macOS 14: fixed. The toolbar wrapper passes `canClear`, and an agent's page before macOS 14 lists Agent, the profile it is on; native test.
4. Settings screens' links followed browserLinks: fixed. `openExternal` sends `link.open {url, external: true}`, which always goes to the system browser. `host.js` `openLink(url)` gets no event, so it passes no Shift; a mod that has the click passes `shift` to `perch.run('link.open')` itself.
5. Native removal while a view had the store open: confirmed on WebKit ("data store is currently opened") and fixed. A refused removal is tried again by the window's poll each second, 30 times (`ponytail:` note); the desktop does the same after closing the pages. The WebKit probe now removes the profile while the page is on it and checks the store is gone.
6. Two apps patching the whole list at once: deferred, with a `ponytail:` note in `settings.rs`. Closing it needs patches by operation (a protocol change). The window is one settings push between two apps editing profiles.
7. Kept profile used where the core lacks the capability: not changed. Moving the page to Default would put it in the person's own cookies, which is what a profile is chosen to avoid. Before the server's capabilities arrive, the kept profile is also what keeps a page from loading first in another store.
8. Desktop Clear data reloaded only one tab: fixed. Every tab on the cleared store reloads.
9. SDK doc comments swapped: fixed.

Checks: native lib 415, web 1676, perch-core settings tests pass, web typecheck clean; WebKit probe (cookies, removal in use) and desktop shortcut probe pass.
