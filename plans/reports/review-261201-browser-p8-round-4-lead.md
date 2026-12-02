# Lead review, round 4 (Claude Opus fallback; pi out of usage)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I found six problems that hold: four important and two nits. Of the round-3 fixes, the one the author called partly fixed (the desktop quarantine fallback) does nothing at all, and the narrower popup-close rule brings back the round-2 re-download bug for any download link that redirects.

## Important

**1. Pages can open popups without a click, as many as they like, and each one takes the keyboard.**
- Where: `crates/perch-native/src/browser/view.rs:179`, `crates/perch-native/src/workspace/browser_everyday.rs:28`, `crates/perch-native/src/browser/everyday.rs:227`, and on desktop `crates/perch-desktop/src/everyday.rs:67`.
- Cause: on macOS, WebKit lets pages call `window.open` without a click unless the app turns that off. I checked: `WKPreferences().javaScriptCanOpenWindowsAutomatically` prints `true` on this Mac, and nothing in Perch, wry or Tauri sets it.
- `POPUP_DEPTH` limits how deep popups nest, not how many one page opens.
- Hidden pages keep running (`Page::hide` only hides the view).
- Scenario (native): a page left open in a background workspace calls `setInterval(() => window.open(url), 2000)`. Each popup switches the window to that workspace (`enter_workspace`), opens a tab and gives it the keyboard (`focus_pending`). Whatever the person was typing in a terminal, a `sudo` password for example, lands in the hostile page. The tabs and WebKit views also pile up without limit.
- Scenario (desktop): each popup is a new focused window, with the same effect.
- Fix: set `javaScriptCanOpenWindowsAutomatically = NO` on each page's configuration. WebKit then allows `window.open` only during a click, as Safari does.

**2. A desktop popup window's title can lie about which site it shows.**
- Where: `crates/perch-desktop/src/everyday.rs:76` (`.title(url.host_str())`), plus line 75 (`.window_features(features)`).
- The popup window has no address bar. Its title is set once, from the address it was opened at, and nothing updates it afterwards.
- Line 75 also lets the page choose the window's position and size, with no limits.
- Scenario: a page calls `w = window.open('https://accounts.google.com/…')`, then `w.location = 'https://evil.test/fake-login'`. An opener may always move its popup. The window still says "accounts.google.com" while showing the fake login page.
- Fix: keep the title in step with the page's real host, or show the address.

**3. Round-3 item 3 (the "partly fixed" one): the desktop quarantine fallback never runs.**
- Where: `crates/perch-desktop/src/everyday.rs:42-51`.
- It only matches `DownloadEvent::Finished { path: Some(path), .. }`. On macOS, wry always sends `path: None` (`wry-0.55.1/src/wkwebview/download.rs:98`), and Tauri's own docs say the path "is always empty, due to API limitations".
- So a download from a tab's first load, before its watch is installed, still gets no quarantine attribute from Perch and no shelf row. The race the report calls closed is still open.
- `docs/ARCHITECTURE.md:1115` and the round-3 report both say the opposite.
- Fix: in the `Requested` event, remember the `destination` by its URL, and quarantine that path on `Finished`. Or install the watch before the first load.

**4. A popup whose download link redirects stays open as an empty tab and downloads again after a restart (round-2 item 3 again).**
- Where: `crates/perch-native/src/browser/webkit.rs:259-262` and `:431`.
- A popup now closes only if the download's `originalRequest` URL exactly equals the address it was opened at.
- When a response becomes a download, WebKit builds the download's request from the page's request after redirects. So any redirecting link no longer matches.
- Scenario: a `target=_blank` link to a GitHub release asset redirects (302) to `objects.githubusercontent.com`. The popup tab stays, saved with the link as its address (`everyday.rs:219-229`). After a restart it is an ordinary tab, loads the link, and writes the file again as "app (1).dmg".
- On desktop, an empty popup window stays open.
- I did not run WebKit to confirm this; it comes from reading WebKit's request handling. The WebKit probe only covers a direct link (`/report.bin`).

## Nits

**5. On desktop, `window.open('')` returns `null`.**
- Tauri fails to parse the empty URL and refuses the window (`tauri-runtime-wry-2.11.4/src/lib.rs:4912`) before `everyday::popup` runs.
- So the "open a blank popup, then set its location after an await" pattern (common in OAuth flows) works in the native client (`view.rs:180`) but not in the desktop app.

**6. The shelf can hide a file's real extension.**
- Where: `packages/web/src/stock-ui/browser-toolbar/main.tsx:175`.
- Names are cut off at the end, so a file named `Invoice.pdf` + many spaces + `.command` shows as "Invoice.pdf…".
- `quarantined: false` is sent to the shelf but never shown, so a download without the attribute looks like any other.

## Checked and fine
- **Close Tab:** with a popup window in front, it closes that window.
- **Popups close with their opener:** they close with the tab or popup that opened them and with the main window, with no loops or locks.
- **Retry:** it is always a plain request, so a form is never sent again.
- **Download paths:** names stay directly in Downloads, with no `..`, no hidden names, and a new name when one already exists.
- **Desktop popups and IPC:** they share the opener tab's IPC handler, which has no permissions, so every call is refused.
- **Find and zoom keys:** they are taken only when a page has the keyboard, and never affect terminals or the app's zoom.

I edited nothing in the repo. I ran one Swift one-liner to read the WebKit default above. One grep accidentally wrote `/tmp/.h`, which I then deleted.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch

## Dispositions (author)

All six fixed.

1. **Fixed** (db06ff27, a83687c2, fc482d1f). `webkit::watch` turns off `javaScriptCanOpenWindowsAutomatically` for every page, native and desktop, before the native page's first load.
   - The WebKit probe checks that a page's `window.open` with no click opens nothing. Turning the setting back on makes that check fail, so it tests the fix.
   - A popup comes forward only from the page that has the keyboard. In the native client any other popup waits as a tab of its opener's workspace, without switching workspace or taking the keyboard. A desktop popup window is made unfocused unless the app is active, its window is key and the opener holds the keyboard.
2. **Fixed** (fc482d1f). A desktop popup window's title is the host of each document it commits (punycode for an IDN), or its address cut to 60 characters. The page's size and position are kept on the opener's screen, at least 320 by 240.
3. **Fixed** (fc482d1f). `on_download` keeps the place wry chose at `Requested` by address and quarantines it at a successful `Finished`. ARCHITECTURE and the round-3 report are corrected. A shelf row for a download from a desktop tab's very first load can still be missed.
4. **Fixed** (db06ff27). A popup opened at an address closes after its download if it never showed a document, whatever the download's URL. The probe covers a popup sent through a 302 to the file.
5. **Fixed** (fc482d1f). A script in every frame of a desktop tab turns `window.open()` and `window.open('')` into `about:blank`. Popups inherit it through the shared configuration. I checked the script with node; the desktop GUI was not driven.
6. **Fixed** (this commit). The shelf drops characters that reorder or hide text and runs spaces together. It splits each name so that only its start is cut and its last 8 to 16 characters (the extension) always show. A finished download without the quarantine attribute is marked "Not quarantined".
