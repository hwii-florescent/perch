Phase 10C is not ready to merge. Agent input can still open native UI, shown pages can take the keyboard, and the probe does not enforce the no-native-UI rule.

1. **Blocker — Agent clicks can open a macOS file picker.** `crates/perch-native/src/browser/unseen.rs:182` only denies file panels on agent-owned pages. On a person-owned tab, a trusted click on an ordinary “Attach” button can activate a hidden file input. The target check sees only the button, and the delegate forwards the request to wry’s modal `NSOpenPanel`.

2. **Blocker — Trusted input can land on a different control than the one checked.** `crates/perch-core/src/browser_agent_page.js:842` calls `focus()` without confirming where focus landed. Pressing Space on a non-focusable ref while a native select still has focus can open that select. The pointer path has the same gap: `crates/perch-native/src/browser/view.rs:1098` sends saved coordinates without rechecking the target. A picker that replaces the checked button before dispatch can receive the click.

3. **Blocker — Shown pages can take the terminal’s keyboard.** `crates/perch-native/src/browser/view.rs:913` enables first-responder suppression only for parked views; `agent_acted()` at line 961 does not enable it. An agent clicking a text field in a shown split can move first responder away from the terminal before the fallback restores it. The plan requires that it never move.

4. **Blocker — Native dispatch has the wrong Objective-C return signature.** `crates/perch-native/src/browser/input.rs:172` and `:213` declare `performSelector:withObject:` as returning `()`. The macOS runtime reports an object return (`@`). With objc2’s debug signature checks enabled, the first native click or key panics before WebKit receives it.

5. **Important — Valid uploads can exceed the WebSocket frame limit.** `crates/perch-core/src/browser_agent.rs:1569` includes the first file in both `file` and `files`. Two allowed 5 MiB files produce 20 MiB of base64 before JSON overhead, above the native client’s default 16 MiB receive-frame limit (`crates/perch-native/src/client.rs:471`). The person can approve the upload and then lose the connection instead of uploading it.

6. **Important — Dialogs are attributed to the last command, not the action that raised them.** `crates/perch-native/src/browser/unseen.rs:126` keeps one answer per view for ten seconds, while `crates/perch-core/src/server/browser_agent.rs:1949` normally samples effects for less than a second. A confirm raised two seconds after a click is missing from that click’s effects; an intervening command can also overwrite its answer. Notes omit the initiating frame’s origin, so a dialog from an ungranted intermediate page can be reported under the granted page’s origin if the tab returns there before settling.

7. **Important — Custom select can choose from the wrong list or leave a list open.** `crates/perch-core/src/browser_agent_page.js:657` searches every visible listbox or menu when there is no explicit association. If a sidebar already shows “Blue,” selecting “Blue” on a closed colour combobox can click the sidebar instead. On a miss, line 694 tries Escape and a second click but never verifies closure; a list that closes only on outside click is reported as `no_option` with `mayHaveStarted: false` while still open.

8. **Important — An older core silently changes the meaning of new CLI flags.** `crates/perchd/src/agent_cli.rs:2123` and `:2287` send the new fields with an otherwise valid `click` request. `main` ignores those unknown fields, so `click --right` can activate the button with a plain left click. The Rust and TypeScript message fields remain compatible; the compatibility gap is in the request semantics, before the new window capability gate can help.

9. **Important — The probe can pass without proving the required behavior.** `crates/perch-native/tests/browser_webkit.rs:1534` accepts an empty `contextmenu` log, so removing that event still passes. At `:1541`, the drag check verifies press and release but would pass without pointer movement or a reordered list. The no-popup check at `:1579` inspects the reply and DOM log, not native UI creation; it cannot prevent a regression from opening UI during the test.

`git diff --check main...HEAD` and the page-script syntax check passed. I did not run Cargo tests or the WebKit probe under the read-only and no-native-UI constraints.

VERDICT: REQUEST_CHANGES
