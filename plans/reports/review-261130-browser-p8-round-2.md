# Review round 2: browser-p8

pi failed before reviewing: `Codex error: The usage limit has been reached`. Fallback per the review gate: the `code-review` skill at high effort, on `git diff main...HEAD` (commits 52d2bd63 to 5ccc1a86).

## Findings (verbatim summaries) and what was done

1. **important**: `crates/perch-desktop/src/everyday.rs:61`. A desktop popup was built at its own address, so wry requested it and WebKit then loaded the original request too (a GET before a form's POST; a one-time link used up). **Fixed**: the popup window is made at `about:blank`, as Tauri's own `on_new_window` example does, and WebKit's load is the only one.
2. **important**: `crates/perch-desktop/src/everyday.rs:34`. Outside macOS every download was refused. **Fixed**: the download handler is attached on macOS only; elsewhere the engine keeps its own downloads, as before this branch.
3. **important**: `crates/perch-native/src/browser/everyday.rs:219`. A popup whose first navigation became a download stayed as an empty tab that downloaded the file again when restored. **Fixed**: a page that has shown no document of its own (not `about:`) says it closed once the download's file is chosen; only a popup's tab acts on it, as Safari closes such a popup. The WebKit probe opens a popup straight to a file, sees its tab close, and finds the file done on the opener's workspace's shelf.
4. **important**: `packages/web/src/components/WorkspaceBrowser.tsx:189`. A drawer page's downloads had no workspace in the desktop app. **Fixed**: a drawer page's workspace comes from the drawer's pages. Test: `WorkspaceBrowser.test.tsx` (status asked with the drawer page's workspace).
5. **important**: `crates/perch-native/src/browser/webkit.rs:251`. A download kept the name its page had when it started, so a popup's download before adoption had no workspace. **Fixed**: a download reads its page's live name, and a popup tab remembers the name it had before adoption (`popup_tab`), so a close or download WebKit still sends under that name is the tab's. Tests: `everyday.rs` (download under the old name lands on w1's shelf) and the probe.
6. **nit (unconfirmed)**: `crates/perch-desktop/src/everyday.rs:195`. The desktop popup's script cleanup and watches run on the main thread's next task. **Not changed**: the popup is now made blank, and its first document commits only after a network round trip through WebContent and Networking, after that task has run.
7. **nit**: `packages/web/src/components/WorkspaceBrowser.tsx:23`. A page's zoom outlived its tab. **Fixed**: `browserPageZooms` forgets a page when its tab or drawer page closes. Test: `WorkspaceBrowser.test.tsx`.
8. **nit**: `crates/perch-desktop/src/everyday.rs:173`. The accepted limit (a tab's workspace is known from its first status poll) was not marked. **Fixed**: a `ponytail:` comment names it and the way to lift it.

VERDICT: REQUEST_CHANGES (five important findings; the skill gives no verdict line, so this is the lead's reading of it)
