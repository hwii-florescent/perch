---
phase: 3
title: "Console, network, PDF and Web Inspector"
status: done
priority: P2
effort: "10h"
dependencies: [1]
---

# Phase 3: Console, network, PDF and Web Inspector

Status: done, reviewed by `claude -p --model opus`, the fallback since pi was out of usage every round (REQUEST_CHANGES, round 3; its one important finding, PDFs staged as `.png`, fixed and tested after it), 2026-12-01 Post-merge fixes for pi's retro review: reviewed by Claude's `code-review` skill at high effort, the fallback since pi was out of usage every round (no blocker or important finding, round 3), 2026-12-01.

Agents can read a page's console errors and network requests in a bounded, redacted form, save a page as PDF, and the
person can open Safari's Web Inspector on a page.

## Files to touch

- Modify `crates/perch-core/src/browser_agent.rs` (entry shapes, limits, redaction of URLs and messages) and
  `crates/perch-core/src/server/browser_agent.rs` (verbs `console`, `network`, `pdf`).
- Modify `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts` only if a new message is needed;
  the verbs ride `browser.command`, gated by capability `browser.capture.v1`.
- Modify `crates/perch-core/src/browser_agent_page.js` (what the isolated world can observe).
- Modify `crates/perch-native/src/browser/view.rs` (ring buffers per page, navigation failures, PDF, inspectable) and
  `crates/perch-native/src/browser/mod.rs`.
- Modify `crates/perch-core/src/settings.rs` and `packages/web/src/stock-ui/settings-general` (Settings > General >
  Browser: "Allow Safari Web Inspector on browser pages", off by default).
- Modify `crates/perchd/src/agent_cli.rs`.

## Steps

1. **Spike, half a day.** In the isolated world, check what arrives: `error` and `unhandledrejection` events from
   page scripts, `PerformanceObserver` resource entries and whether `responseStatus` is present on this WebKit.
   Record which macOS versions give what.
2. **If the spike shows console text is unreachable from the isolated world**, and only with D2 approved: a page-world
   script at document start wraps `console.error`, `console.warn` and `console.log` and posts bounded strings to a
   handler registered for the page world, which only appends to the page's ring buffer. It never answers the page and
   never triggers anything else. Otherwise errors only.
3. **Buffers.** Per page, in the client: the last 500 console entries and 500 requests, 64 KiB each, cleared on a new
   document. Capture is always on while a page has a view; nothing is kept after the view closes.
4. **Network entries.** Method if known, redacted URL, resource type, status if known, size, duration, and failures of
   the main document from the navigation delegate. Never headers, cookies or bodies; the guide says so.
5. **Output** goes through the phase 1 envelope: console text is page content, so it is labelled untrusted.
6. **PDF.** `perch browser pdf [file]` uses WebKit's `createPDF` (macOS 11 and later), staged like pictures.
7. **Web Inspector.** With the setting on, pages are made inspectable (`isInspectable`, macOS 13.3 and later); on older
   systems the setting says it needs 13.3. Person-only; no verb turns it on.

## Validation

- `cargo test -p perch-core browser_agent::capture`: limits, the redaction of URLs inside console text, refusal past
  the size, labels present.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`: the fixture throws an error and fetches
  `/missing?token=abc`; `console` lists the error; `network` lists the 404 with `token` redacted and no headers; the
  PDF file starts with `%PDF`.
- `cargo test -p perch-core settings` for the new optional setting; `npm test -- settings`.

## Risks

- WebKit may expose less than Chromium's DevTools; the guide states what is and is not captured.
- A page can flood its console; the ring buffer and size caps bound it, and the hook (if built) drops past a rate.

## Outcome

- **Spike (macOS 27.2, the only system run).** The isolated world receives `error` and `unhandledrejection` events
  (with the thrown value's stack) and `PerformanceObserver` resource entries. WebKit has no `responseStatus` and no
  method on them, so a subresource's status is unknown; the main document's comes from
  `decidePolicyForNavigationResponse`, and its failed loads from `didFail(Provisional)Navigation`. Console text is not
  reachable from the isolated world, so the hook was built. By API: `WKContentWorld` and `createPDF` need macOS 11
  (before it a page records nothing and `pdf` answers `engine_unavailable`), `isInspectable` macOS 13.3. Other
  versions were not run.
- **The hook** (`browser_agent/console_hook.js`) runs on local pages only. It hands text to the isolated world as a
  `__perch_console` DOM event, so no script message handler exists at all. It names a logged object only by its kind,
  so no getter or Proxy trap runs, and counts what its rate of 100 a second drops. DECISIONS 2026-11-30 names it.
- **Validation as run.** The probe's fetch of `/missing?token=abc` is listed with the token redacted but no status
  (WebKit gives none). The 404 is checked on the main document, `/missing?token=abc`, as `document 404` with the
  token redacted. A PDF carries no link annotations (PDFKit removes them) and its text is not redacted, as in a
  picture.
- **Deferred.**
  - The Tauri client ignores the Web Inspector setting until phase 5.
  - With Web Inspector on, logged messages show the hook as their source.
  - Frames and secret fields in closed shadow roots are not counted (phase 1); browser phase 2 refuses pictures
    and PDFs over them.
- **Fixes after pi's post-merge review** (`plans/reports/review-261201-browser-p3-pi-retro.md`, 2026-12-01). A
  picture or PDF counts other sites' frames and secret fields again once WebKit made it and answers `page_changed`
  when either changed. Relative addresses in text (`GET /cb?code=…#…`, `#access_token=…`) are redacted. `console`,
  `network` and `pdf` go only to a window whose `browser.pages` names `browser.capture.v1`. The rings count UTF-8
  bytes. The hook tells an Error by `Error.isError` and reads only its own name and message, so logging a Proxy
  runs none of its traps (a WebKit without `Error.isError` names an Error `[object]`); a DOMException is named through its own
  interface getters. A picture is counted again over the box it was taken of, and both in the same document. The probe checks each.
  - The memory probe was not run on this branch (`scripts/measure-native-memory.sh --build --apps native --states
    a,g,h`): it opens real windows.
