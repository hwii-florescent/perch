# Lead review, round 6 (pi gpt-6.2-sol)

1. **important — A desktop popup can show a trusted host before loading it.** `crates/perch-desktop/src/everyday.rs:251` sets the title from the requested URL, not the document on screen. If a sign-in destination is slow, the opener can populate the initial `about:blank` document while the title already names the sign-in provider. The title is corrected only when a navigation commits.

2. **important — A macOS desktop tab can run before popup blocking and download tracking are installed.** `crates/perch-desktop/src/browser.rs:387` starts the real URL during `add_child`, but the watch is installed at `crates/perch-desktop/src/browser.rs:419`. A fast local page can request a popup on load while WebKit still has its default setting. A tab opened directly to an attachment can likewise start downloading before the watch and never get a shelf row or Cancel button.

3. **important — Popup focus still has gaps on native and Linux.** `crates/perch-native/src/workspace/browser_everyday.rs:25` decides whether to select a queued popup using the window’s first responder, without checking whether the window is still active. If the user switches apps between popup creation and event delivery, they can return to find the popup selected instead of its opener. On Linux, `crates/perch-desktop/src/everyday.rs:194` checks only whether the containing window is active: a delayed popup request can take the keyboard after the user has moved focus from the opener to a terminal in that same window.

4. **important — The quarantine fallback can mark an unrelated file.** `crates/perch-desktop/src/everyday.rs:55` retains failed destinations, and `crates/perch-desktop/src/everyday.rs:87` treats existence as proof that a path belongs to the completed download. If a download fails, the user moves a local file into that vacant path, and a retry succeeds under a numbered name, Perch quarantines the local file too.

5. **important — A redirected download popup can still be restored as a native tab.** `crates/perch-native/src/browser/everyday.rs:235` saves the popup’s requested URL on adoption, and `crates/perch-native/src/workspace.rs:5442` persists the strip without excluding pending popups. If the user quits while a redirecting attachment is waiting for response headers, the close event has not happened. Relaunch restores the tab and requests the attachment again.

6. **important — The shelf can still obscure extensions and controls.** `packages/web/src/stock-ui/browser-toolbar/main.tsx:184` lets each download item shrink below the combined width of its nonshrinking suffix, status, and buttons. With several downloads in a narrow split, those contents can overlap; scrolling the list does not separate them. Independently, `packages/web/src/stock-ui/browser-toolbar/main.tsx:39` puts only the last 16 code points in the protected suffix, so a longer extension loses its dot and leading characters when the name truncates. Unfiltered zero-width characters such as U+034F can consume that allowance without displaying anything.

7. **nit — `window.open('')` is still broken inside Linux desktop popups.** `crates/perch-desktop/src/browser.rs:388` installs the empty-URL shim on tabs, but `crates/perch-desktop/src/everyday.rs:247` does not install it on popups. Wry gives the related GTK view a new user-content manager, so it does not inherit the shim. A sign-in popup that opens a second blank window can still get `null` when Tauri rejects the empty URL.

VERDICT: REQUEST_CHANGES

## Dispositions (author)

All seven are fixed (commits 5551975f, 01da1395, 2d42c3e9), then reviewed by pi in round 7.

1. **Fixed.** A desktop popup window starts titled `about:blank`, the document it shows. Its title then follows each commit: wry fires `PageLoadEvent::Started` on `didCommitNavigation` (macOS), `LoadEvent::Committed` (GTK) and `ContentLoading` (WebView2), so the address it asked for is never shown before a page commits.
2. **Fixed.** Every desktop tab is built at about:blank, which Tauri does not load (`tauri-runtime-wry` skips `with_url` for it), so nothing lands in Back. Its watch then goes in: it turns `javaScriptCanOpenWindowsAutomatically` off and installs the download delegate. Only after that does it navigate or load its file. Both steps run queued, in order, on the main thread. A popup is watched in `popup()`, on the main thread, before WebKit loads into it.
3. **Fixed.**
   - Native: a popup comes forward only while the GPUI window is active (from the workspace's activation observer) and its opener still has the keyboard. Both are checked when the popup becomes a tab.
   - Linux desktop: Tauri cannot tell whether the opener's own webview has focus, so a popup there never comes forward.
4. **Fixed.** The fallback is gone. Since every desktop tab and popup is watched before its first load, the watch quarantines each download it started, at the path WebKit gave it.
5. **Fixed.** A native popup sent to an address is a page with no tab, and is not saved, until `didCommitNavigation` reports its first document or a load fails. A popup sent straight to a file, through a redirect too, is never a tab. Covered by a unit test and two WebKit probe checks.
6. **Fixed.**
   - Shelf items are `shrink-0`; only the name's start truncates (at most 10rem).
   - The whole extension after the last dot is kept, its last 16 characters when longer.
   - `\p{Cf}`, `\p{Default_Ignorable_Code_Point}` (U+034F, U+3164 and the rest) and combining marks with no letter before them are removed.
   - The regex runs in the native client's QuickJS engine too.
7. **Fixed.** Desktop popups install the empty-URL shim too.
