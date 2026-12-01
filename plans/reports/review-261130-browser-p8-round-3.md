# Review round 3: browser-p8

pi failed before reviewing: `Codex error: The usage limit has been reached`. Fallback per the review gate: the `code-review` skill at high effort, on `git diff main...HEAD` (commits 52d2bd63 to cde5dcf2). This was the last round the gate allows; the fixes below were checked but not reviewed again.

## Findings (verbatim summaries) and what was done

1. **important**: `crates/perch-desktop/src/everyday.rs:48`. Cmd+W with a desktop popup window in front closed a tab or session in the main window. **Fixed**: `close_tab` closes a focused `popup-*` window first and stops.
2. **important**: `crates/perch-native/src/browser/webkit.rs:260`. A blank popup its opener filled by script (`window.open('')`) closed itself when the person downloaded from it. **Fixed**: a popup closes only when it has shown nothing and its download is the very address it was opened at; a blank popup never does.
3. **important**: `crates/perch-desktop/src/browser.rs:404`. A desktop tab's first load can run before its watch is in, so a download from it could miss the shelf and Perch's quarantine fallback. **Partly fixed**: the desktop app's download handler now quarantines every finished download itself, so the security property no longer depends on the watch. The shelf row for such a download (a tab opened straight at a file, whose watch was not yet in) can still be missed; starting at about:blank would put a blank page in Back's history, so that stays. **Correction after round 4:** that fallback never ran. It matched a finished download with a path, and wry always sends none on macOS. It now keeps the place wry chose when the download starts, by address, and quarantines it when it ends.
4. **important**: `crates/perch-desktop/src/everyday.rs:60`. Desktop popup windows outlived the tab that opened them and the main window. **Fixed**: each popup's opener is kept, a closing tab or popup closes the popups it opened, and every popup closes when the main window is destroyed.
5. **nit**: `packages/web/src/components/WorkspaceBrowser.tsx:311`. A status poll in flight could show a failure again after Retry. **Fixed**: a status answer asked for before the latest Retry does not set the failure.
6. **nit**: `crates/perch-desktop/src/everyday.rs:50`. `opener` was unused outside macOS. **Fixed**: the opener bookkeeping is now on every platform.
7. **nit**: `crates/perch-native/src/browser/everyday.rs:136`. The Retry doc said a crashed page reloads, but it asks for the page's address again. **Fixed**: the doc now says what it does (a plain request, so a form is never sent again; a failure with no address reloads), which is the intended behaviour.

VERDICT: REQUEST_CHANGES (four important findings; the skill gives no verdict line, so this is the lead's reading of it)
