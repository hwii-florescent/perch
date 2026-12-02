---
phase: 5
title: "Tauri and web parity"
status: pending
priority: P2
effort: "12h"
dependencies: [1, 2, 3, 4]
---

# Phase 5: Tauri and web parity

The Tauri app drives pages the same way as the native client, and every surface added by phases 1 to 4 looks and
behaves the same in the web's stock screens. A page in a plain browser stays a viewer.

New work does not target the Tauri app (DECISIONS 2026-12-01), so phases 10A to 10D are native only. What is left here for
the web is showing the card's third answer and the mark of an agent's background tab
([10B](phase-10b-background-pages.md)) as the native window does.

## Files to touch

- Modify `crates/perch-desktop/src/browser.rs`: run the core's page script in an isolated content world on macOS (the
  same objc2 call as the native client), answer `browser.command`, the picker view, pictures, PDF.
- Modify `packages/web/src/browserNative.ts`, `packages/web/src/components/WorkspaceBrowser.tsx`,
  `packages/web/src/drawerBrowsers.ts` and `packages/web/src/ws.ts`: report live pages and relay commands to the
  desktop layer when running inside Tauri.
- Modify the stock screens touched in phases 2 to 4 only where parity checks find a difference.
- Modify `e2e/native-parity/` fixtures for the new screens.

## Steps

1. Tauri on macOS uses WKWebView too, so it runs the same script and the same isolated world. On Linux and Windows
   builds the engine answers `engine_unavailable`; nothing pretends.
2. A plain browser or a phone shows pages in a sandboxed frame it cannot read, so it reports no pages. It still shows
   consent cards, the agent bar, activity and notes made elsewhere (read only).
3. The same capability gates apply: the web sends `browser.pages` only to a core that advertises
   `browser.agent.v1`.
4. Focus: the Tauri close shortcut and focus rules (`docs/TESTING.md`, "Native shortcut regression") must still hold
   while an agent acts on a page.

## Validation

- `npm test -- WorkspaceBrowser browserNative drawerBrowsers`.
- `cargo run -p perch-desktop --example close_shortcut_probe` passes unchanged.
- `node e2e/native-parity/compare.mjs` passes for the toolbar, notes tray, consent card and agent bar.
- `npm ci && npm run build`.

## Risks

- The Tauri app is not the macOS product (DECISIONS 2026-11-21); parity work there is kept to what it already shares
  with native code paths.
