Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I'm requesting changes. The round-1 fixes hold, but I found two new important bugs, and no test would catch either one.

**What holds up**
- **PDF links:** the PDF no longer carries link addresses. I checked an offscreen WKWebView on this Mac: WebKit's raw PDF had `/URI` and `token=abc`, the stripped one had neither, and no page URL is in the PDF's metadata.
- **Console hook:** it no longer walks logged objects.
- **Dropped messages:** messages the hook drops are now counted, and the probe checks the rate limit and the ring's bounds for real.
- **Protocol:** `browserWebInspector` matches in `protocol.rs` and `protocol.ts` and is optional on both sides.
- **Older peers:** an older window answers `no_capture` or `no_pdf`, and an older core is named as such by the CLI.
- **Checks run, all passing:**
  - `perch-core` `browser_agent` (28 tests) and `settings` (23).
  - The perchd console/network/pdf test.
  - `perch-native --lib browser` (30).
  - The hidden-window probe with `PERCH_WEBKIT_PROBE=1`, which ended `browser_webkit: ok`.

## Findings

**1. Important: `network` gives an agent the addresses of other sites the person tried to open.**
- **Where:** `crates/perch-core/src/browser_agent/capture.rs:244` and native `crates/perch-native/src/browser/capture.rs:162`. Failed loads are passed on without the loopback check.
- **Reproduced:** WKWebView on `http://localhost:3000/`, then a load of `https://intranet.invalid/projects/acme-merger?id=42`. After the failure, `webView.URL` is `http://localhost:3000/` again, and `NSErrorFailingURLKey` is the full intranet address.
- **Effect:** both loopback checks pass, so `network` prints `document failed https://intranet.invalid/projects/acme-merger?id=42 (…)`. Only secret query values are removed; the path and other values stay.
- **Why it matters:** phase 1 hides every address that isn't a local page (`tabs` shows only `local: false`). Under the plan's consent model, another site needs consent.
- **Fix:** in the core, show a non-local failure as "(another site)" or drop it, and add a unit case.

**2. Important: one split emoji or lone surrogate breaks `console` for up to 500 messages.**
- **Where:**
  - The cut at the 2048 limit: `console_hook.js:74` (`text.slice(0, MAX_TEXT)`) and `capture.js:24` (`flat.slice(0, max - 1)`).
  - The parse that fails: `view.rs:348`, `serde_json::from_str`.
- **What happens:**
  - Each cut works on UTF-16 units, so it can split a surrogate pair.
  - JavaScriptCore writes the lone half as `\ud83d`. I confirmed this: `JSON.stringify` of 2047 `a`s plus 😀, cut to 2048, ends `aaaa\ud83d"}`.
  - serde_json 1.0.150 refuses an unpaired surrogate when reading a string (`parse_unicode_escape`).
- **Scenario:** a dev page logs a long JSON response with emoji, or logs `str.substring(0, n)` of emoji text.
  - Every `perch browser console` answers `engine_error`, "the page may have navigated: try again".
  - Trying again changes nothing until 500 newer entries push the bad one out, or the page reloads.
- **Fix:** never cut inside a pair, and replace lone halves with U+FFFD before an entry is stored. Add a probe line that logs `"a".repeat(2047) + "😀"`.

**3. Nit: the PDF's text keeps the addresses that `text` redacts.**
- **Reproduced:** with link annotations removed, a page showing `http://localhost:3000/x?token=vis` still gives that exact string through `PDFDocument.string`.
- **Why tests miss it:** the page text is in compressed streams, so the probe's byte search cannot see it.
- **Compared with `shot`:** a picture shows the same words, but here they are exact text and cover the whole page.
- **Fix:** the guide (`guide.rs:448`) says only that a PDF has no links. It should say the text is not redacted.

**4. Nit: the hook still runs one kind of Proxy trap.**
- **Where:** `console_hook.js:35`. `value instanceof ErrorType` walks the prototype chain, which runs a Proxy's `getPrototypeOf` trap.
- **Why tests miss it:** the probe's Proxy has no such trap.
- **Effect:** Vue and MobX proxies don't define it, so the practical impact is low. The header's "reads nothing" is still not quite true.

**5. Nit: some console addresses are not redacted.**
- **Where:** `browser_agent.rs:407` (phase 1 code). It redacts only `http://` and `https://` addresses.
- **Scenario:** `ws://` and `wss://` addresses, and relative ones like `/api?token=…`, pass through. Console text is where WebSocket addresses with tokens usually appear.

**6. Nit: gaps in what the tests would notice.**
- **Delegate wrapper:** the new wrapper (`capture.rs:91`) now sits in front of wry's navigation policy, which refuses `file:` pages. No live check confirms that refusal still holds, or that downloads still behave.
- **Web Inspector:** `set_inspectable` (`view.rs:694`) is only checked against the fake view. If the real call were wrong, nothing would fail.

**7. Nit: carried over from round 1.**
- `plan.md:161` and the phase file still say the phase is pending.
- The spike notes only macOS 27, not which versions give what.
- The new setting shows in Tauri and the web, where it does nothing yet.
- Inferred, not run: with Web Inspector on, every logged message probably points at Perch's hook instead of the page's own code.
- The hook runs on every page, including ones that aren't local. Sites that check whether `console.log` is still native code may treat Perch as a bot. Limiting the hook to local pages until consent exists would avoid that.

VERDICT: REQUEST_CHANGES
