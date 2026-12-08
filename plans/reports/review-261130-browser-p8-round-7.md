Request changes. The branch implements the popup, load failure, Find, zoom, and download slices, but it does not complete Phase 8, and the implemented slices have lifecycle and validation gaps.

1. **Important — A pending native popup can outlive its opener with no way to close it.** `crates/perch-native/src/browser/everyday.rs:242`, `crates/perch-native/src/browser/mod.rs:482`. If a sign-in endpoint accepts the connection but stalls before sending a document, the popup already has a live WebKit view but no tab. Closing the opener only closes its own view, leaving the pending popup alive with no tab to cancel it. The WebKit probe covers popups that commit or download, not this cleanup path.

2. **Important — One stalled Find can block every Tauri browser pane.** `crates/perch-desktop/src/everyday.rs:493`, `packages/web/src/browserNative.ts:17`. Find waits for WebKit without a deadline on the same global queue used for navigation, hide, and close. If an unresponsive page never answers Find, switching panes or closing the tab cannot hide or destroy its native view through that queue. The UI test mocks `browserCall`, so it cannot catch this.

3. **Important — Cancel can hide a successfully completed download.** `crates/perch-desktop/src/everyday.rs:517`, `crates/perch-native/src/browser/shelf.rs:121`. If a download finishes after the shelf marks it Cancelled but before the queued WebKit cancellation runs, the completion is discarded and WebKit has nothing left to cancel. The file exists in Downloads, but the shelf says Cancelled and offers no Reveal. The cancellation test covers a later failure, not a completion that wins the race.

4. **Important — Tauri popups do not meet the same-workspace tab requirement.** `crates/perch-desktop/src/everyday.rs:195`, `plans/261130-2054-browser-agent-integration/phase-08-everyday-browser-and-profiles.md:37`. A sign-in popup opens as a separate OS window, so it remains outside the opener’s workspace tab strip and layout when the user switches workspaces. The branch documents this difference, but the phase still specifies a same-workspace tab.

5. **Important — The tests do not verify Tauri popup isolation end to end.** `crates/perch-desktop/src/everyday.rs:569`, `crates/perch-native/tests/browser_webkit.rs:808`. The Tauri test checks geometry and title formatting; the native probe checks `window.opener` in a different host. Both could pass if a Tauri popup lost its opener or gained Perch IPC access after navigating to loopback. The main-only capability is correct on inspection, but the actual Tauri popup boundary needs a regression test.

**Scope and validation:** Profiles are blocked on Phase 2; link routing and viewport emulation remain open. Neither `protocol.rs` nor `protocol.ts` changed, and the new Tauri commands add no core wire messages. `git diff --check` and JavaScript syntax checks passed. I did not run the test suites, WebKit or shortcut probes, or memory measurement under the read-only restriction, so runtime and memory acceptance remain unverified.

VERDICT: REQUEST_CHANGES

## Dispositions (author)

Findings 1, 2, 3 and 5 are fixed (commits 6022ed39, c26e6d6c). Finding 4 is kept as designed. The fixes have not been reviewed again.

1. **Fixed.** Closing a page also closes the popups it opened that are still waiting for their first document. Such a popup has no tab, so nothing else could close it. A unit test closes an opener with one waiting popup and one shown popup: only the waiting popup goes, and its view goes with it.
2. **Fixed.**
   - `browser_find` waits at most 2 s for WebKit's answer, then fails. A hung page no longer holds the browser call queue.
   - The web UI shows no answer as no status, not "No matches", as the native client does.
   - The native client's Find is an event and never blocked anything.
3. **Fixed.** A `Done` that arrives after Cancel marks the download done: the file is in Downloads and Reveal works. A failure after Cancel still stays Cancelled. The shelf test covers both.
4. **Kept as designed.**
   - Tauri 2.11's `on_new_window` can only answer with a window (`NewWindowResponse::Create { window }`). It cannot adopt WebKit's popup view as a child webview of the main window.
   - The desktop popup window was reviewed and refined in rounds 4 to 6, and `ARCHITECTURE.md` documents it.
   - The phase's "same-workspace tab" holds for the native client. Changing the desktop app is the lead's call.
5. **Fixed.** `close_shortcut_probe` (headless, activation policy Prohibited) now runs these steps:
   - opens a loopback tab with the production `browser_show`;
   - calls `window.open` by script, which counts as a click;
   - checks the popup page reports `window.opener` and that Perch's IPC refuses it (`["/seen?opener=true", "/seen?ipc=refused"]`);
   - checks no report reached the main-only command, the popup window stays hidden over the hidden opener, and it closes with its opener's tab.

   For the probe to show no window, a popup is now visible only when its opener's window is. Popups come only while Perch is in front, so in the app this changes nothing.

Checks:
- `cargo test -p perch-desktop` (26 passed);
- `cargo test -p perch-native --lib` (385 passed);
- the WebKit probe;
- `close_shortcut_probe`;
- `npm test` on the browser files (37 passed);
- `cargo fmt --check`;
- clippy: no new warnings.
