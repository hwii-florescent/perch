Phase 10C is not ready to merge. Agent input can still open native UI or move first responder, and the WebKit probe can display a file picker if the production guard regresses.

1. **Blocker — A trusted double-click can open a native select menu.** `crates/perch-native/src/browser/input.rs:183` sends both clicks at coordinates checked before the first click. If the first click replaces the button with a `<select>`, the second can hit it. The page-side guard at `crates/perch-core/src/browser_agent_page.js:596` is best-effort: an earlier capture listener can stop it without canceling WebKit’s default action.

2. **Blocker — The WebKit probe can open a real file picker.** `crates/perch-native/tests/browser_webkit.rs:1637` clicks a button that activates a hidden file input. If the production delegate stops denying the request, wry runs a modal `NSOpenPanel`. The window comparison at `:1663` happens after presentation, and an empty file list cannot distinguish denial from a person canceling the panel.

3. **Blocker — Dialog answers can cross an origin boundary.** `crates/perch-native/src/browser/unseen.rs:130` chooses the answer by view and timestamp, not by the initiating frame’s origin. If an approved click redirects to an ungranted site that raises a prompt, that site can receive the agent’s `--dialog` text. Filtering the reported note afterward does not prevent the answer from reaching the site.

4. **Blocker — A delayed action can still move first responder.** `crates/perch-native/src/browser/view.rs:979` ends suppression after three seconds. If a click starts a request that focuses a field four seconds later, WebKit can take first responder before the key monitor restores it. The probe at `crates/perch-native/tests/browser_webkit.rs:2359` explicitly expects that transient takeover, contrary to the plan.

5. **Important — Delayed dialogs can get the next action’s answer and disappear from the original action’s effects.** `crates/perch-native/src/browser/unseen.rs:107` stores only the latest answer for a view, while `crates/perch-core/src/server/browser_agent.rs:1949` samples effects for less than a second. A click with `--dialog accept` that raises a confirm two seconds later can receive a subsequent action’s default dismissal. The probe at `crates/perch-native/tests/browser_webkit.rs:1651` reads cumulative notes, so it cannot verify attribution to the originating action.

6. **Important — An older core can turn a right-click into a left-click.** `crates/perchd/src/agent_cli.rs:2124` adds `button: "right"` to the existing `click` request. The core on `main` ignores the field, so a right-click intended to inspect a destructive button can activate it. `protocol.rs` and `protocol.ts` are unchanged and wire-compatible; the new window capability gate does not protect the CLI-to-core request.

7. **Important — A failed custom selection can leave the list open.** `crates/perch-core/src/browser_agent_page.js:709` only attempts cleanup if the command opened the list. Selecting nonexistent “Mauve” from an already-expanded combobox returns `no_option` and leaves the list open without reporting it. The probe at `crates/perch-native/tests/browser_webkit.rs:1619` starts from a closed list, so it misses this case.

8. **Important — The two-file probe bypasses upload consent.** `crates/perch-native/tests/browser_webkit.rs:1630` supplies both file payloads directly to the window. It would still pass if the core’s card named only the first file while sending both, so it does not verify the phase’s requirement that one approval name and cover every file.

`git diff --check main...HEAD` and the JavaScript syntax check passed. I did not run Cargo tests or the WebKit probe under the read-only and no-native-UI constraints.

VERDICT: REQUEST_CHANGES
