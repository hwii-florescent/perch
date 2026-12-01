# Review round 1: browser-p8

pi failed before reviewing: `Codex error: The usage limit has been reached`. Fallback per the review gate: the `code-review` skill at high effort, on `git diff main...HEAD` (commits 52d2bd63, e3f756b0, 25c4f7ce).

## Findings (verbatim summaries) and what was done

1. **important**: `crates/perch-desktop/src/everyday.rs:67`. A link or `window.open` in a popup that is already one level deep did nothing in the desktop app; `on_new_window` returned Deny with no in-place navigation. **Fixed**: one level too deep, the popup goes there itself if it may, as a tab's page does.
2. **nit**: `crates/perch-desktop/src/everyday.rs:161`. Downloads a desktop popup starts had no workspace, so they showed on every shelf, and `forget` left the label's workspace behind. **Fixed**: a popup takes its opener's workspace when it is made, and `forget` removes it. A download a tab starts before its first status poll (under a second) still has no workspace and shows on every shelf; that is accepted.
3. **nit**: `crates/perch-native/src/browser/webkit.rs:411`. Ended downloads stayed in `flights` when nothing else was active. **Fixed**: they are also let go when another download starts, never from inside one of their own delegate calls. At most the last batch of ended downloads is held until the next download or poll.
4. **nit**: `crates/perch-desktop/src/browser.rs:400`. The desktop tab's watch is installed after the first load starts. **Not changed**: the watch is the main thread's next task after the view is made, while a failure needs a round trip from the UI process through WebContent and Networking and back. Starting at about:blank would put a blank page in Back's history.
5. **nit**: `packages/web/src/components/WorkspaceBrowser.tsx:70`. The desktop page's own zoom reset when its view remounted. **Fixed**: kept per browser id outside the component. Test: `WorkspaceBrowser.test.tsx` remounts and still shows 110%.
6. **nit**: `crates/perch-native/src/browser/everyday.rs:146`. The Find key again while Find was open left the keyboard nowhere (native) or in the page (desktop). **Fixed**: Find counts `asked`, and the toolbar's field takes the keyboard and selects its text each time it changes. Tests: `everyday.rs` (asked 2, the page released again) and `browser-toolbar/main.test.tsx`.

VERDICT: REQUEST_CHANGES (one important finding; the skill gives no verdict line, so this is the lead's reading of it)
