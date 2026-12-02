# Review round 10: browser everyday browsing (after the round 9 fixes)

pi (openai-codex/gpt-6.2-sol) failed a third time with a usage error ("Codex error: The usage limit has been reached"), so this last round also ran the code-review skill at high effort against `git diff main...HEAD`.

## Findings

```json
[
  {
    "file": "packages/web/src/components/WorkspaceBrowser.tsx",
    "line": 206,
    "summary": "On the desktop, moving a page with a Light or Dark viewport to another profile leaves the new page in the system's appearance, while the toolbar still says Light or Dark. `sync` sends `show` (which closes and remakes the view in the new store) and `appearance` together without awaiting, so `browser_appearance` runs against the old view or finds no view, and `look` is then marked as sent. Fix: send `appearance` only after the `show` promise resolves when the profile changed, or pass the appearance to `browser_show` so a newly made view gets it.",
    "failure_scenario": "Viewport row: Phone + Dark. Pick profile Work. The show call waits in close_and_wait (at least 50 ms) while browser_appearance finds the old view or none. The new view is made with a nil NSAppearance and nothing re-sends 'dark', so the page renders light under a toolbar showing Dark.",
    "severity": "important"
  },
  {
    "file": "crates/perch-desktop/src/browser.rs",
    "line": 371,
    "summary": "After a profile switch, the remade page's downloads lose their workspace until the next status poll. `note_workspace` runs before `close_and_wait`, and that calls `close_view` → `everyday::forget`, which removes `heard.workspaces[label]`, so the new view's first load starts with no workspace. Fix: call `note_workspace` after the `store_moved`/`close_and_wait` block, or again just before the builder.",
    "failure_scenario": "Move a page to profile Work. The page is remade and its first load (or an auto-download in the first second) triggers a download. on_download finds no workspace for the label, so the download goes to no workspace shelf and the toolbar's downloads row never shows it.",
    "severity": "important"
  },
  {
    "file": "crates/perch-desktop/src/browser.rs",
    "line": 375,
    "summary": "`browser_show` now waits on `STORE_CHANGES` before it touches the view, so a later `browser_hide` or `browser_close` can finish first and the waiting show then shows or makes the page again. Before this change, show had no await before `get_webview`, so commands ran in the order sent. Fix: after taking the lock, check that the tab is still meant to be shown (for example a per-label generation that hide and close bump), or route hide and close through the same lock.",
    "failure_scenario": "A profile is removed in Settings, so browser_remove_profile holds the lock for up to 2 s per page. The UI re-shows a page in Default (show waits on the lock), and the person closes that tab meanwhile (browser_close finds nothing and returns). The lock frees and show makes a new child webview for a tab that no longer exists. That orphan page sits over Perch and nothing closes it.",
    "severity": "important"
  },
  {
    "file": "crates/perch-desktop/src/browser.rs",
    "line": 377,
    "summary": "If closing the old view times out, the page can stay in its old profile while it is recorded as being in the new one. `close_and_wait` has already removed the label's STORES entry through `forget` before it returns Err. On the next show `store_moved` is false (no entry), `note_store` records the new store, and `get_webview` returns the still-alive old view, which is reused. Fix: on timeout, put the old store back in STORES (or note a pending move) so the next show retries the remake instead of reusing the view.",
    "failure_scenario": "WebKit holds the old view past 2 s. Show returns 'did not close in time'. The next show reuses the old view (Default store) while STORES says Work, so the page browses with the person's Default cookies, and Clear data and Remove profile act on the wrong store.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/src/workspace/browsing.rs",
    "line": 1102,
    "summary": "In the native app, every address-bar key resets the known browser profiles to unknown. `read_prefs` builds Prefs with `profiles: None`, and `browser.addressKey` and `address_lookups` assign it to `pages.prefs`. Until the next frame's `set_profiles`, the profile button and row disappear and `set_profile` refuses made profiles. Because `set_profiles` works out which stores to remove by comparing against `prefs.profiles`, a removal it handles right after this reset finds no removed stores, so the profile's data store is never removed. Fix: keep the current profiles when rebuilding Prefs (`profiles: pages.prefs.profiles.clone()`), or set only engine, suggestions and inspectable.",
    "failure_scenario": "The person types in the address bar (prefs.profiles becomes None), and a settings push removing profile Work is handled before the next set_profiles. set_profiles moves Work's pages to Default but computes removed = [], so remove_store never runs and Work's cookies and logins stay on disk despite 'Remove Work and its data?'.",
    "severity": "important"
  },
  {
    "file": "crates/perch-native/src/browser/view.rs",
    "line": 235,
    "summary": "On macOS 14 and later, agents' pages are no longer private and empty per page: they all share one persistent named store (AGENT_STORE), but the comment above `agent_page` still says each uses a non-persistent store. Cookies and logins an agent picks up now persist across launches and are shared by every agent in every workspace, and by any of the person's own pages moved to Agent. Fix: update the comment; if sharing across workspaces is not intended, make the Agent store per workspace.",
    "failure_scenario": "An agent in workspace A signs into a site on its page. An agent in workspace B, with a grant only for its own origin, later opens the same site and is already signed in as A's account, which the old per-page non-persistent store prevented.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-native/mods/react-runtime/host.js",
    "line": 655,
    "summary": "In the native app, Shift-clicking an https link in a mod screen can never open it in the other place. The runtime's anchor default action calls `openLink(url)`, which sends `link.open` with `{url}` only, even though the click event has `shiftKey`. Fix: pass the click's shiftKey through (`openLink(url, shift)` → `{url, shift}`) from the dispatch in runtime.mjs.",
    "failure_scenario": "browserLinks=system. In a native mod screen, Shift-click an https anchor. The window gets link.open without shift and opens the system browser, not a Perch tab, contrary to the Settings text 'Hold Shift as you click one to open it in the other'.",
    "severity": "nit"
  },
  {
    "file": "packages/web/src/components/WorkspaceBrowser.tsx",
    "line": 108,
    "summary": "On the desktop, the profile row says 'Profiles need macOS 14 or later.' and lists only Default until the first status poll answers. `named` starts as false and is set only from the status response. Fix: start `named` as unknown (null) and hide both the made profiles and the notice until the first status arrives.",
    "failure_scenario": "On macOS 15, open a page's profile row right after the tab mounts: for up to a second it shows only Default with the macOS 14 warning, then the made profiles appear.",
    "severity": "nit"
  },
  {
    "file": "crates/perch-native/src/browser/everyday.rs",
    "line": 279,
    "summary": "The doc comment 'Give page `key` a viewport (the toolbar's or an agent's); the toolbar's row shows it.' sits on `ask_viewport`, above that function's own doc line, while `set_viewport` (which it describes) has no doc. Fix: move that line onto `set_viewport`.",
    "failure_scenario": "rustdoc shows ask_viewport with two contradictory descriptions, and set_viewport with none.",
    "severity": "nit"
  }
]
```

## Dispositions

Fixed in "fix(browser): a page remade in another store keeps its shelf and order, prefs keep the profiles". This was the last round allowed, so these fixes were not reviewed again.

1. Desktop appearance racing the remake: not changed (as round 9, finding 2). `browserCall` (`browserNative.ts`) puts every call on one queue and each waits for the invoke before it, so `appearance` runs only after `show` resolved with the new view made; the WorkspaceBrowser test checks `appearance dark` after the last show.
2. Remade page lost its downloads' workspace: fixed. `note_workspace` runs after the close, which forgets what was heard of the old view.
3. A hide or close overtaking a waiting show: fixed. `browser_hide` and `browser_close` take the same store-change lock (FIFO), so they run after it. (The UI's single call queue already ordered them.)
4. A timed-out close left the page recorded in the new store: fixed. The old store is noted again when the close fails, so the next show tries the remake again.
5. Native address keys reset the known profiles: fixed. `Browsers::set_prefs` keeps the profiles `set_profiles` compares against; the native profile test resets the prefs right before a removal and still sees the store removed.
6. Agent store comment: fixed. One persistent Agent store shared by every agent's page on macOS 14 and later is the plan's Agent profile (where a person signs in for agents); listed in the report as a decision for the lead.
7. Shift on native screen links: deferred. Native screen clicks carry no modifier keys to the renderer today (its events default `shiftKey` to false and the window sends none), so passing it needs input plumbing. Terminal and Markdown links in the native app, and every web link, follow Shift.
8. Desktop row said "Profiles need macOS 14" before the first status: fixed. `named` is unknown until then; no notice and no made profiles meanwhile.
9. Doc comment on `ask_viewport`: fixed.

Checks: native lib 415, web 1676 tests pass, web typecheck clean; WebKit probe (viewport, separate cookies, removal while a page is on the profile) and desktop shortcut probe pass; clippy shows only warnings already on main.
