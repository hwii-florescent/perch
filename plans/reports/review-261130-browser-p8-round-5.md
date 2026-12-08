Request changes. The branch implements parts of Phase 8, but popup focus and lifecycle handling, download quarantine, and shelf controls still have gaps.

1. **Important — Background popups can activate Perch.** `crates/perch-native/src/browser/view.rs:207`, `crates/perch-desktop/src/everyday.rs:222`. Wry 0.55.1 activates the macOS application when it builds a webview, even when the view is hidden or the window is marked unfocused. If a popup request is processed after the user switches to another app, Perch can come to the foreground and interrupt their typing. The native WebKit probe runs with activation prohibited, so it cannot catch this.

2. **Important — The desktop quarantine fallback can mark the wrong file.** `crates/perch-desktop/src/everyday.rs:55`. If two downloads from the same URL overlap and the second fails first, its failure removes the first download’s destination. When the first succeeds, the fallback tries to quarantine the second path. If the first download started before its webview watch was installed, Perch never checks or applies quarantine to the completed file. The FIFO test at `crates/perch-desktop/src/everyday.rs:597` only exercises in-order completion.

3. **Important — A native popup that closes in a background workspace leaves a dead tab.** `crates/perch-native/src/workspace/browser_everyday.rs:46`, `crates/perch-native/src/workspace/browsing.rs:736`. Start a sign-in popup, switch workspaces, and let it call `window.close()`. The handler destroys the view but removes the tab only from the current workspace’s strip. Returning to the original workspace leaves a tab whose page state is gone. The WebKit probe closes the browser model directly, bypassing the workspace handler.

4. **Important — Early desktop downloads can disappear from the shelf or appear in the wrong workspace.** `crates/perch-desktop/src/browser.rs:384`, `crates/perch-desktop/src/everyday.rs:367`. Opening a tab directly at an attachment starts the load before the watch is installed, so the shelf can miss it entirely. If the watch catches it before the first status poll, the download is stored without a workspace and appears on every shelf. The drawer test checks the poll arguments, not what happens before the poll.

5. **Important — The shelf clips the controls it promises.** `packages/web/src/stock-ui/browser-toolbar/main.tsx:182`. In a narrow split with several downloads, the non-shrinking filename endings, status labels, and buttons overflow the row. `overflow-hidden` clips them with no way to scroll or expand the shelf, so an older active download can have no reachable Cancel button. The jsdom tests check that the buttons exist and dispatch callbacks, not that users can reach them.

6. **Important — The tests do not exercise real Find or Retry.** `packages/web/src/components/WorkspaceBrowser.test.tsx:293`, `crates/perch-native/tests/browser_webkit.rs:840`. The desktop test mocks both operations. The native probe observes a failed load, then navigates away instead of clicking Retry, and never invokes WebKit Find. A broken Find implementation or a Retry that reloads the wrong URL could pass both tests.

**Scope and validation:** Phase 8 is not complete: profiles remain blocked on Phase 2, and link routing and viewport emulation are still open. Native popups are workspace tabs; Tauri popups are standalone windows. Neither `protocol.rs` nor `protocol.ts` changed, and the new Tauri commands do not add a core wire message. `git diff --check main...HEAD` passed. I did not run the build, tests, memory measurement, or GUI probes because they can write files; runtime validation remains unverified.

VERDICT: REQUEST_CHANGES

## Dispositions (author)

pi ran this round. Five findings are fixed and one is fixed in part. The fixes have not been reviewed again.

1. **Fixed.** `webkit::may_make_popup` refuses a popup unless the app is in front, or can never come forward (a background process such as the WebKit probe). It applies to the native client and to the desktop app's tab and popup handlers. I confirmed in wry 0.55.1 (`wkwebview/mod.rs:692`) that building any web view, child views included, activates the app. The refusal while another app is in front is not exercised, because that would take focus. The probe covers the allowed path.
2. **Fixed.** When a download from an address finishes, every remembered place for that address that now holds a file is marked. Places that are still empty wait for a later finish. A test covers downloads that finish out of order.
3. **Fixed.** A popup tab that closes itself is also removed from the strips of workspaces not on screen. No automated test covers this; the workspace handler needs a GPUI window.
4. **Partly fixed.** The UI passes the workspace when it first shows a desktop tab, so an early download is no longer shelved with no workspace. A shelf row for a download from a tab's very first load can still be missed (the file is quarantined either way). Fixing that needs the watch installed before the first load, which costs an about:blank entry in Back.
5. **Fixed.** The shelf row scrolls sideways when its downloads do not fit.
6. **Fixed.** The WebKit probe now runs Retry against a listener started on the address that failed, and checks the page and that the failure clears. It also runs WebKit's Find for text that is on the page and text that is not.
