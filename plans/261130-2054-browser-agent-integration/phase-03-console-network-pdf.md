---
phase: 3
title: "Console, network, PDF and Web Inspector"
status: pending
priority: P2
effort: "10h"
dependencies: [1]
---

# Phase 3: Console, network, PDF and Web Inspector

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
