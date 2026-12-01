Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I'm requesting changes. The PDF verb leaks the secret query values and fragments in link addresses, and I reproduced it on this Mac. The rest of the phase holds up:

- **Protocol:** `browserWebInspector` is optional on both sides and defaults to off.
- **Capability:** `browser.capture.v1` is advertised.
- **Older windows:** they answer `no_capture` or `no_pdf`.
- **Page reach:** no native handler is reachable from the page.

**Checks run, all passing:** `cargo test -p perch-core browser_agent` (28) and `settings` (23), the perchd console/network/pdf test, `perch-native --lib browser` (29), vitest for settings-general (2), and the hidden-window WebKit probe with `PERCH_WEBKIT_PROBE=1`, which ended `browser_webkit: ok`.

## Findings

**1. Blocker: a PDF hands the agent unredacted link addresses.**
- **Where:** `crates/perch-core/src/server/browser_agent.rs:551-556` saves WebKit's PDF byte for byte. The PDF is made at `crates/perch-native/src/browser/capture.rs:309`.
- **What happens:** WebKit's `createPDF` turns every `<a href>` into a link annotation that holds the full URL.
- **Reproduced:** an offscreen `WKWebView` on macOS 27.2 loaded `<a href='http://localhost:3000/next?token=abc#frag'>`. The PDF contained `/URI`, `token=abc` and `#frag`.
- **Scenario:** a local dev page links to `/reset?token=…` or carries a `#access_token=` link. `perch browser pdf` gives the agent the token, which `snapshot` would have shown as `REDACTED`.
- Text the page shows also lands in the PDF as text the agent can copy out, while `text` redacts addresses in it.
- This breaks acceptance criterion 4 and the plan's constraint on credentials.
- **Why no test catches it:** the probe fixture has exactly this link (`browser_webkit.rs:165`), but `:599` only checks that the file starts with `%PDF`. The core would refuse the fixture anyway, because it has another site's frame and typed secret fields. The core test uses a fake `%PDF-1.7 rest`.
- **Possible fix:** have the page script count links whose address has a secret query key, a fragment or user info, and refuse the PDF the way `secret_field` is refused. Then add a probe case that passes the core's checks.

**2. Important: the console hook walks and reads the page's objects.**
- **Where:** `console_hook.js:34-38`. `short()` calls `Object.keys(value)` on every object logged, then reads up to ten of its properties.
- **Typed arrays:** they list every index as a key. In JavaScriptCore, 4M keys took 1.0 s, and 20M was still running after 120 s.
- **Freeze scenario:** `console.log(ctx.getImageData(0,0,1920,1080).data)` has 8.3M entries. It freezes the page for seconds, only in Perch, and up to 100 times a second.
- **Side-effect scenario:** reading the properties runs the page's getters and Proxy traps. A Vue 3 `watchEffect(() => console.log(state))` starts depending on `state`'s keys and runs again whenever they change, only in Perch.
- That contradicts DECISIONS: the hook should only hand text over, never trigger anything else.
- **Possible fix:** describe values without enumerating them, for example a type tag for non-plain objects and no reads of the page's own properties.

**3. Important: messages the rate limit drops can go uncounted.**
- **Where:** `console_hook.js:49-61`. The dropped count only rides along on the next message that gets through.
- **Scenario:** a page logs 1,000 errors in one burst at load, then goes quiet. The agent sees 100 messages and no "dropped" note.
- That is silent truncation, against the "refused, never cut" rule, and the guide promises a count.

**4. Important: no test runs the page-side bounds.**
- **Where:** `capture.rs:644-652` only searches the script text for the constants (`RATE = 100`, `MAX_ENTRIES = 500`, `MAX_CHARS`).
- **What breaks unseen:** you could delete the eviction loop in `push` or the `sent >= RATE` check in the hook and every test would still pass. The probe never floods the console.
- **Effect:** the ring would grow without bound in the page, and the core would then refuse every console read as `too_large`.
- The plan's flooding risk depends on exactly these bounds.

**5. Nit: oversized hook messages vanish uncounted.**
- **Where:** `capture.js:81` drops any message whose JSON is over 8,192 characters, without counting it.
- **Scenario:** `console.log(binaryString)` with 2,048 control characters becomes about 12,288 characters of JSON and disappears.

**6. Nit: a huge PDF is copied before it is refused.**
- **Where:** native `capture.rs:284-298` copies all of WebKit's data with `to_vec()` before checking the 10 MiB cap.
- **Scenario:** a 200 MB PDF of a very long page is copied in full, then refused.
- **Fix:** read `length` first.

**7. Nit: the document's status can go stale.**
- **Where:** native `capture.rs:95,113`. The response's address and status are noted even when wry turns the response into a download. A later commit without a response then reports them as the document's.
- **Scenario:** the person clicks a link to `report.zip`, then goes Back to a page restored from WebKit's back-forward cache. `network` reports `document 200 …/report.zip`.

**8. Nit, inferred and not run: Web Inspector will show Perch's hook as the source of every message.**
- WebKit records the calling function as a console message's location, and that is now the wrapper.
- So with the new Web Inspector setting on, every log points at the hook instead of the page's own code.

**9. Nit, already in phase 1: frames inside closed shadow DOM are missed.**
- `foreignFrames` and `secretFields` cannot see into closed shadow roots, so another site's frame inside one is never counted.
- A PDF covers the whole page, not just the viewport, so this gap now covers more of the page.

**10. Nit: plan bookkeeping and wording.**
- `phase-03` and `plan.md` still say the phase is pending.
- The spike was meant to record which macOS versions give what, but the code only notes macOS 27.
- Validation asked `network` to list the fetch's 404. WebKit gives no status for the page's own requests, so only the document's 404 appears. The guide says so.
- The new setting also shows in Tauri and the web, where it does nothing yet (that client work is phase 5).

VERDICT: REQUEST_CHANGES
