Phase 10C is not ready to merge. Native input can still reach an unchecked control, and the WebKit probe can display the UI it is supposed to prevent.

1. **Blocker — A trusted click can open a native picker.** `crates/perch-native/src/browser/input.rs:148` sends coordinates checked earlier by the page script. If a page replaces the checked button with a native `<select>` before dispatch, WebKit clicks the select instead. The file-panel delegate does not guard select menus. A double-click also sends its second click without checking whether the first changed the target.

2. **Blocker — The probe detects native UI only after it may have appeared.** `crates/perch-native/tests/browser_webkit.rs:1596` exercises a real select, but `:1660` only compares window classes after the entire sequence. If the synthetic fallback regresses, the native menu can appear before the assertion, or close before the final comparison. The hidden host window is not a safeguard: the spike recorded a visible context menu from that setup. The probe needs to intercept presentation before it reaches the screen.

3. **Blocker — Dialog effects can disclose an ungranted origin’s content.** `crates/perch-native/src/browser/unseen.rs:137` records dialog text without the initiating frame’s origin. `crates/perch-core/src/server/browser_agent.rs:1976` checks only the final page URL. If a click visits an ungranted origin that raises an alert and then redirects back, the alert can be reported under the granted origin.

4. **Important — A delayed action can still take the terminal’s keyboard.** `crates/perch-native/src/browser/view.rs:979` turns off first-responder suppression after three seconds. If an agent click starts a request whose completion focuses a field four seconds later, WebKit can move first responder before the fallback restores it. That fails the plan’s requirement that first responder never change.

5. **Important — Dialog answers are tied to the last command, not the action that raised the dialog.** `crates/perch-native/src/browser/unseen.rs:107` overwrites one answer per view, while `crates/perch-core/src/server/browser_agent.rs:1949` normally stops sampling effects within a second. A click with `--dialog accept` that raises a confirm after two seconds can get the next command’s default dismissal and never appear in the originating click’s effects. The probe reads cumulative notes, so it would not catch that misattribution.

6. **Important — Custom select can choose an option from the wrong widget or leave a list open.** `crates/perch-core/src/browser_agent_page.js:683` checks visible options before populating the baseline. An unrelated sidebar list containing “Blue” can stop a closed colour combobox from opening and receive the click instead. At `:698`, a list that closes only on outside click can remain open after a miss; reporting that it remains open does not meet the phase’s requirement.

7. **Important — A drag can start at stale coordinates, and the probe does not test reordering.** `crates/perch-core/src/browser_agent_page.js:751` measures the source before scrolling the destination into view. On a long list, that scroll can put a different row at the saved source point. The fixture at `crates/perch-native/tests/browser_webkit.rs:245` only logs a mouse-up on a fixed target, so it can pass without reordering anything.

8. **Important — An older core can silently turn a right-click into a left-click.** `crates/perchd/src/agent_cli.rs:2124` sends `button: "right"` with the existing `click` verb. The core on `main` ignores that field, so a right-click intended to inspect a destructive button can activate it instead. `protocol.rs` and `protocol.ts` remain compatible at the message level; the window capability check does not protect this CLI-to-core path.

9. **Important — The upload card can misstate the files being approved.** `crates/perch-core/src/agent_consent.rs:187` splits paths on newlines. One valid workspace file named `report.txt\nnotes.txt` is displayed as two files, neither with its actual name. The WebKit probe supplies two payloads directly and bypasses the consent card, so it cannot catch this.

`git diff --check main...HEAD` and the JavaScript syntax check passed. I did not run Cargo tests or the WebKit probe under the read-only and no-native-UI constraints.

VERDICT: REQUEST_CHANGES
