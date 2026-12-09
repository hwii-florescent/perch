Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
**VERDICT: REQUEST_CHANGES.** The core of the branch works: method and status of a local page's requests, `network --failed`, `style`, reading and clicking a frame of the page's own origin, download names and adopting a popup. But one security hole contradicts the phase's own promise about frames of another origin, and five correctness bugs would give an agent wrong answers. I did not run cargo (as instructed), so the phase's validation commands are unverified by me.

## Findings, most severe first

**1. Blocker: a frame of another origin is not a closed box to real input.**
- **Where:** `crates/perch-core/src/browser_agent_page.js:677` (`plainHit`). The guide now says "nothing reaches it" (`crates/perchd/src/guide.rs:565`).
- **Scenario:** a `localhost:3000` page embeds `https://accounts.example.com/login` or `http://localhost:5173`.
  - `perch browser click e7` on the iframe's own row (state `closed`): `topAt` stops at the iframe, `inside(hit, target)` is true, and `plainHit` does not exclude `iframe`. So a real click lands in the middle of the other origin's document.
  - `perch browser press h`: `activeOf` returns the iframe element, which passes `plainHit`, so real keys go into the other origin's focused field, a password field included.
  - Neither that origin's grant nor the secret-field rule is ever checked.
- **Status:** the hole has existed since 10C. It still fails this phase's validation item "a cross-site one is not [clicked]", and no probe check covers it.
- **Fix:** make `plainHit` refuse an `iframe`, `frame`, `object` or `embed` that `frameDoc` cannot read, and refuse `press` when the focus is on such a frame.

**2. Important: a reused `XMLHttpRequest` gives duplicate rows with the wrong address.**
- **Where:** `crates/perch-core/src/browser_agent/console_hook.js:288-289`. Every `send` adds a `loadend` listener that is never removed.
- **Scenario:** a poller reuses one XHR. It sends GET `/api/a` (200), then POST `/api/b`, which answers 500.
  - `network` shows `GET 500 /api/a` (old address, new status, duration counted from the first start) as well as `POST 500 /api/b`.
  - `--failed` therefore blames `/api/a`. The Nth reuse gives N rows.
- **Fix:** add the listeners with `{ once: true }`.

**3. Important: relative addresses are resolved against `location.href` instead of the document's base URL.**
- **Where:** `console_hook.js:186`.
- **Scenario:** an Angular app with `<base href="/">` calls `api/heroes/11` through HttpClient (which uses XHR) from the route `/detail/11`.
  - The real request goes to `/api/heroes/11`.
  - `network` shows `/detail/api/heroes/11`, so the agent chases a path the app never used.
- **Fix:** resolve against `document.baseURI`, or read `responseURL` / `response.url` after the request finishes.

**4. Important: the recorder believes `__perch_request` events on every page, local or not.**
- **Where:** `crates/perch-core/src/browser_agent/capture.js:104`.
- **Scenario:** a non-local page the agent is allowed to observe dispatches `new CustomEvent("__perch_request", {detail: '{"hooked":true}'})`.
  - All of its real `fetch` and XHR rows disappear from `network`.
  - It can also inject rows with a made-up method and status, although the phase says "local pages only" and the intro text says only local pages have them.
- **Status:** this is a regression. Before this branch, a page could not suppress its Resource Timing rows.
- **Fix:** apply the hook's `local` test in `capture.js` before using these events.

**5. Important: popups get around the cap of 4 pages per run.**
- **Where:** `crates/perch-core/src/server/browser_agent.rs:273-297` adopts every popup with no limit, and an agent's click counts as a user gesture.
- **Scenario:** the agent clicks a `target=_blank` link ten times. That leaves 10 live agent pages kept running in the background, against the 4-page memory budget that was approved "if memory allows". A later `open` only reuses the least recently used page; the popups are never closed.
- **Test gap:** the test's last assertion, `Slot::New { .. } | Slot::Reuse(_)` (`:3588`), matches every variant. It would pass even if popups were not counted at all.

**6. Important: Tab inside a frame jumps to the top page.**
- **Where:** `browser_agent_page.js:738`, used at `:1012-1016`. `focusable()` lists only the top document's controls.
- **Scenario:** the focus is on the frame's username field, so its index is -1. `press Tab` moves the agent's focus to the top page's first control, and the next `type` goes there. That could put a password into a plain field of the outer page.
- **Fix:** use `node.ownerDocument` to build the list.

**Nits**

7. Popups of a person's page are called "now yours" (`crates/perch-core/src/browser_agent.rs:2860`). `popups_of` matches any page with that opener, so clicking a `target=_blank` link on the person's page names the person's own tab.
8. The method is uppercased (`capture.rs:172`). `fetch` sends a lowercase `patch` unchanged, which servers often answer with 405 or 400. `network` shows `PATCH 405`, which hides the cause.
9. The hook does not clip addresses, and `capture.js:107` drops any event over about 16K characters. A long query string or `fetch(dataUrl)` then disappears without being counted, and its Resource Timing row is skipped too.
10. A popup of an `--fresh` page gets an ordinary agent key (`everyday.rs:362`) but lives in the fresh store. `open_slot` (`:702`) can then hand it to an ordinary `open`, which breaks the rule that a fresh page's store is its own.
11. A ref into a frame that has since navigated still passes `lookup`, which only checks `isConnected` and the main document's id. The agent gets a TypeError reported as `engine_error` instead of `stale_ref`, and `wait --gone` on such a ref never ends.
12. Docs drift:
    - The guide (`:194-196`) lists "visibility" among the styles (it is not in the list) and says `style` needs "a local page" (nothing enforces that).
    - The header of `local.rs` says it checks frames; that check is in `check_snapshot`.
    - `snapshot --within` with a ref inside a frame returns rows without their `frame` mark.
    - The phase file and `plan.md` still say 10D is pending and promise "same-site frames".
13. `pageText` (`:233`) skips only frames with `display:none`. A frame hidden with `visibility:hidden` or a size of 0×0 still shows in `text` and `wait --text`.

## Would the tests catch a break?
- **Yes** for: the core dropping rows from a frame of another origin, `--failed`, `style` on a secret field, download names in the effects, popup adoption, and the probe that runs the same requests through a wrapped and an unwrapped `fetch`.
- **No** for:
  - The effects naming a new popup (the unit test fills in `effects.popups` by hand).
  - Popups counting towards the cap (the assertion is vacuous).
  - Clicking or pressing into a frame of another origin.
  - A reused XHR, a `<base>` address, forged rows on a non-local page, Tab inside a frame.
  - `window_too_old` for `style`.

## Protocol
- `opener` is added field for field in `protocol.rs` and `protocol.ts`, optional on both sides, and nothing rejects unknown fields. Compatible.
- `browser.local.v1` keeps `style` away from older windows.

## The deliberate choice: reading only frames of the page's own origin
It is justified for this phase, but recorded wrongly.
- **What is true:** from a script, a frame of another origin has a null `contentDocument`, and relaying through `postMessage` would be visible to the page and forgeable by it.
- **What the docs overstate:** they say WebKit gives no way in without a message handler. The native side has one: since macOS 11, `evaluateJavaScript:inFrame:inContentWorld:` runs a script in a given frame. The `WKFrameInfo` it needs comes from `navigationAction.targetFrame` in the navigation delegate, which Perch already wraps.
- **Why deferring is still fair:** that route is large work (refs per frame, matching a frame to its iframe element, coordinates, a grant per origin). That matches the research's "L for others".
- **What to fix:** the owner approved "same-site frames", and a local app embedding another port (an auth server, micro-frontends) is the main same-site case on local pages. The cut should be recorded in the phase file or DECISIONS, and the ponytail comment should name the `inFrame:` route as the upgrade path.

VERDICT: REQUEST_CHANGES
