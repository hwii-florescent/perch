---
phase: 6
title: "Phone visibility"
status: pending
priority: P2
effort: "10h"
dependencies: [2]
---

# Phase 6: Phone visibility

A paired phone sees what an agent does in a desktop page (its actions and still pictures) and can answer the agent's
consent cards. The phone still shows no browser tab (DECISIONS 2026-11-18). Waits for D4.

From [10B](phase-10b-background-pages.md) on, an agent's page may run as a tab that nobody looks at, so this card is also
how a person away from the Mac sees it. A phone never gives the third answer ("local pages in this Project until Perch
quits"): that grant belongs to the window it is given in.

## Files to touch

- Modify `crates/perch-core/src/server/browser_agent.rs` (watch subscriptions, picture throttle) and
  `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`: `browser.watch`, `browser.picture`
  (capability `browser.watch.v1`).
- Modify `crates/perch-native/src/browser/view.rs` and `crates/perch-desktop/src/browser.rs` (JPEG still pictures on
  request from the existing view).
- Modify the phone's session view in `packages/web/src/stock-ui/chat` (a "Browsing" card under the agent's turn) and
  reuse `BrowserConsent.tsx` at phone width.

## Steps

1. A phone that shows an agent's session subscribes to that session's browser activity. The core asks the hosting
   window for a picture only while someone watches and an agent acted on the page in the last 30 s.
2. Pictures: JPEG, at most 1280 px wide and 200 KB, at most one every 2 s per page, from the existing view's snapshot.
   No second view. Through a relay they travel sealed like every frame.
3. The card shows the page's redacted address, the last actions and the latest picture, with Stop (revoke grants).
   Consent cards are answerable from the phone; the first answer from any device wins (phase 2).
4. Unsubscribing, a phone disconnect or the session ending stops pictures at once.

## Validation

- `cargo test -p perch-core browser_agent::watch`: throttle, the 30 s window, cleanup on disconnect, no picture
  request without a watcher.
- A phone-width Playwright spec `e2e/browser-phone-watch.spec.ts` against an isolated core with a fake page host: the
  card appears, a consent answer from the phone reaches the core. No paid agent turns.
- `node e2e/relay.check.mjs` still passes (frame sizes within the relay's budget).

## Risks

- Pictures can contain private page content on a phone; D4 decides, and pictures exist only while an agent acts.
- Relay bandwidth: the size and rate caps bound it.
