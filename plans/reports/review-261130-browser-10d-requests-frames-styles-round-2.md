Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
The round-1 fixes mostly hold, but I'm requesting changes. One round-1 finding (#2, the reused `XMLHttpRequest`) is only partly fixed. The new popup cap also adds a bug of its own. I did not run cargo; the three JS files pass a syntax check.

## Round-1 findings

| # | State | How I checked |
|---|---|---|
| 1 Real input into a frame of another origin | Fixed | `plainHit` now refuses an `iframe`/`frame` it cannot read (`browser_agent_page.js:684`). The `press` path goes through it. `type` refuses as `not_editable`. The probe checks the click; nothing checks `press`. |
| 2 Reused XHR | **Partly** | See finding 1. |
| 3 Base address | Fixed | `document.baseURI`, and the probe checks it. |
| 4 Forged request events on non-local pages | Fixed | `capture.js:105` uses the same local test as the hook. |
| 5 Popups beyond the 4-page cap | Fixed, with a new bug | See finding 2. The unit test now rules out `New{instead: None}`, so it can fail. |
| 6 Tab inside a frame | Fixed | `focusable(node.ownerDocument)`. |
| 7 The person's popups named | Fixed | `popups_of` filters by run. |
| 9 Address clipping | Partly | See finding 3. |
| 10 Fresh popups | Fixed | `view.rs:257` gives a fresh key its own store again after a restart. No unit test covers it. |
| 12 Docs drift | Partly | See finding 5. |
| 13 Hidden frames in `text` | Partly | See finding 4. |

## Findings, most severe first

**1. Important: an XHR reused from its own `load` or `readystatechange` handler is recorded as failed with status 0.**
- **Where:** `crates/perch-core/src/browser_agent/console_hook.js:290-291`.
- **Why the fix misses it:** `once` plus capture only orders listeners of the same `loadend` event. The XHR spec fires `readystatechange` (state 4), then `load`, then `loadend`, with no state check between `load` and `loadend`. WebKit decides on `load`/`loadend` before it fires `readystatechange`.
- **Scenario:** a chained fetcher does `xhr.onload = () => { if (more) { xhr.open('GET', next); xhr.send(); } }`.
  - Request A's `loadend` fires after B was opened and sent. Both A's and B's once-listeners run while the XHR is in state OPENED, so `status` reads 0.
  - The rows are `GET 0 /a` failed and `GET 0 /b` failed, with B's duration near 0. B's real finish then has no listener left.
  - Every request in the chain shows under `network --failed`, and no real status is ever recorded. Resource Timing is switched off once `hooked` is set, so nothing corrects it.
- **Why the probe passes:** it only reuses the XHR after awaiting `loadend`.
- **Fix:** read the status before any page handler can reopen the XHR: a capture listener on `readystatechange` at `readyState === 4`. Drop any finish whose `info !== known.get(this)`.

**2. Important: the popup cap counts pages the person already closed, so a link's new window is closed while the run is under its limit.**
- **Where:** `crates/perch-core/src/server/browser_agent.rs:759-776` (`popups_over_cap`), run from `act` at `:1821-1828`.
- **Why:** `opened` is pruned only in `open_slot` (`:682`) and `unslot`. `open_slot` deliberately leaves out pages no window reports; `popups_over_cap` counts every entry.
- **Scenario:** the agent `open`s 4 pages and the person closes 2 of those tabs. The agent then clicks a `target=_blank` link (for example an OAuth login). The entry count is 5, so the popup is closed again with "you may have 4 pages (perch browser close <page> frees one)". The run actually has 3 live pages, and `tabs` shows 3. The cap stays wrong until the next `open`.
- **Same function, two more effects:**
  - A popup adopted after settle is closed at the run's next action, even when that action is `--page <that popup>`. The agent's page disappears right after it acts on it.
  - If the person is using an over-cap popup, `close_page` waits `QUIET_WAIT` (5 s) on every later agent action, then fails, and the next action does the same.
- **Fix:** count only pages a window reports, plus those with `seen_at == None`, as `open_slot` does. Never close `target.key`.

**3. Nit: addresses are clipped only for string inputs.**
- `fetch(new Request(url))` / `fetch(new URL(...))` (`console_hook.js:207`) and `xhr.open(m, urlObject)` are not clipped.
- An address over about 16K is dropped by `capture.js:112` without being counted, and its Resource Timing row is skipped too.
- Separately, on a reused XHR each `abort` once-listener stays attached until an abort happens, so a long-running poller collects one closure per send.

**4. Nit: a 0×0 frame still shows in `text`.**
- `browser_agent_page.js:237`: `getClientRects().length` is non-zero for a frame sized 0×0. Only `display:none` gives an empty list.

**5. Nit: docs drift is still there.**
- `guide.rs:196` says `style` needs "a local page", but the server only checks the window's capability (`server/browser_agent.rs:1405`).
- The phase file still says `status: pending` and promises "same-site frames" (`phase-10d…:4,12,42`); so does `plan.md:188`. The cut to same-origin is recorded only in ARCHITECTURE, not in the phase file or DECISIONS.
- The new rule that popups beyond the limit are closed again is not in the guide (`:566-567`, which only says "counts against the 4 pages") or in ARCHITECTURE (`:1175`).
- `snapshot --within <ref inside a frame>` rows still have no `frame` mark (`browser_agent_page.js:352`, `inFrame = null`).

**6. Nit: the guarantee that real input never goes into another origin's frame holds only at check time.**
- `plainHit` checks what is under the point when the script runs. A hostile local page could move a frame of another origin under the point (from a `mousemove` handler) before the native click lands.
- That is low risk on a developer's own page, but the code comment and the guide say "never". Either word it as "is not aimed at", or add a `ponytail:` note.

**7. Nit: one test comment is wrong, and some new paths have no test.**
- `server/browser_agent.rs:3617` says "Five more make 8: the newest four are over". The test adds four (`2..6`), and three are over.
- No test covers:
  - `press` into a closed frame;
  - `act` actually closing popups beyond the limit (`popups_closed`);
  - a popup of a `--fresh` page getting a fresh key;
  - an XHR reused from `onload`.

VERDICT: REQUEST_CHANGES
