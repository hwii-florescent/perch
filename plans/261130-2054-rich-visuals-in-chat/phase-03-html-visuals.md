# Phase 3: HTML visuals (needs the owner's approval)

Status: round 5 fixes done (fallback review, 2026-12-01; `plans/reports/review-261201-visuals-p3-round-5.md`); two
gaps open (below)

An agent runs `perch show report.html`. Every client draws a card in the transcript (title, "Page", Open), as
Claude.ai shows an artifact. Open shows the page beside the chat in a sandbox that may run the page's own scripts
but reaches no network, no storage, no Perch page and no file. The card keeps a long chat light on every client;
inline frames are not drawn in this phase.

This is the only place a web view is unavoidable: GPUI cannot run scripts. On the web and the phone the page is a
sandboxed iframe in a page that is already a web view. On native it is a WebKit view, created when the person opens
a page and released when it closes, within the browser pane's budget.

## Owner decisions this needs

- Agent-written scripts may run, sandboxed (amends the spirit of DECISIONS 2026-11-28, which keeps program-written
  HTML from running).
- A WebKit view for visuals on native (amends DECISIONS 2026-11-15, "a web view only for browser panes").
- Where Open shows the page: a tab of the session's workspace, shown beside the chat (the plan's assumption), or the
  drawer.
- Scripts only (Orca's `sandbox="allow-scripts"`), or also forms and popups (T3's
  `apps/server/src/http.ts:80`). The plan says scripts only.

## Rules (in `perch-core`)

- `perch show` accepts an HTML document: UTF-8, at most 512 KiB (Orca's `NATIVE_CHAT_VISUAL_MAX_BYTES`), kind
  `html`. Libraries and data must be inline; nothing is fetched.
- `GET /visual?id=` serves it with `content-security-policy: sandbox allow-scripts; default-src 'none';
  script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src 'none';
  connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; manifest-src 'none';
  form-action 'none'; base-uri 'none'; frame-ancestors 'self'`, plus `referrer-policy: no-referrer`, `nosniff`,
  same-origin CORP and `private, no-store`. The header, not a meta tag, so the page cannot loosen it.
- The core puts Perch's small bootstrap before the page's markup (after any doctype), as T3's
  `injectHtmlRenderBootstrap` does: Perch's theme tokens as CSS variables, a size report to the parent, and link
  requests. Built in Rust, the same bytes for every client.

## Files to touch

- Core: `crates/perch-core/src/visuals.rs` (the `html` kind, its cap and the bootstrap),
  `crates/perch-core/src/server/visuals.rs` (the headers), `protocol.rs` and `protocol.ts` (`kind: "html"`).
- Native first: `crates/perch-native/src/browser/visual.rs` (new, inside the browser engine): a WebKit view with a
  non-persistent data store, a `perch-visual:` scheme handler that serves only this visual's bytes and headers
  (fetched from the core), a navigation policy that allows only the first load, and message handlers only for size
  and link; `crates/perch-native/mods-runtime/react/sdk.mjs` (`ChatVisual` html card), the workspace tab model for
  a visual tab (`crates/perch-native/src/tabs.rs`, `src/workspace.rs`).
- Web at parity: `packages/web/src/views/nativeChat/ChatVisual.tsx` (the card) and a visual view that frames the
  page with `sandbox="allow-scripts"` (never `allow-same-origin`), `referrerPolicy="no-referrer"` and the route as
  `src`; it trusts a size message only from its own frame's window and clamps it to 80 to 2000 px; a link opens
  only for http(s), only within 5 s of a press in the frame, through `openTerminalLink`.
- Phone: Open is a full-screen sheet holding the same frame (`stock:mobile-*` screens).
- `crates/perchd/src/guide.rs`: how to write a page: self-contained, no network, theme variables with fallbacks
  (`var(--background, #fff)`), no `100vh`.
- `scripts/measure-native-memory.sh`: states for an opened and a closed visual.
- `docs/evidence/security-gates-2026-11.md`: the new evidence.

## Steps

1. Core kind, headers and bootstrap with tests.
2. Native visual view and its card; then the web card and frame; then the phone sheet.
3. The adversarial page run on the web and native.
4. Optional, last: a still thumbnail on the card, taken by native WebKit's snapshot (`takeSnapshotWithConfiguration`,
   already used in `browser/view.rs`) and kept by the core as a picture, so every client shows the same one.

## Validation

- `cargo test -p perch-core visuals`: `serves_html_with_the_script_sandbox_and_no_network`,
  `puts_the_bootstrap_before_the_page_and_keeps_its_doctype`, `refuses_html_over_512_kib`.
- `npm test -- ChatVisual`: the frame's `sandbox` is exactly `allow-scripts`; a size message from another window is
  ignored; a link request with no recent press is ignored.
- `cd e2e && npx playwright test chat-visuals.spec.ts`: a page shown from a test session (no paid turn) tries
  `fetch`, a WebSocket, an `<img>` to a test server, `top.location`, `window.open`, `parent.document`,
  `localStorage` and a form submit; the test server receives nothing and the app's page is unchanged.
- `cargo test -p perch-native --test <visual view harness>`: the view's data store is non-persistent, a navigation
  away is refused, the scheme serves only its own id.
- `scripts/measure-native-memory.sh`: an opened visual within +100 MB, returned within 5 s of closing (10 MB slack).

## Risks

- Agents used to CDN chart libraries must inline them; 512 KiB fits a small library and data, not a large one. Raise
  the cap only with the owner, and never by allowing a CDN.
- WebKit's `srcdoc` and sandbox quirks (Orca retires a frame that reloads without answering a ping,
  `NativeChatVisualFrame.tsx`): serving from the core's route avoids `srcdoc`; keep the retire check.
- A page can still spin the CPU: the view lives only while open, and closing it ends it.

## Open gaps (2026-12-01)

- Memory: a page that uses Mermaid is over the +100 MB budget while it is open. Measured natively (release, window
  hidden, client plus WebKit helpers over idle): Chart.js +59.9 MB, KaTeX +56.3, Mermaid 12.4 +106.6, all three +148.2.
  Mermaid's official `tiny` build (no mindmap or architecture diagrams, no KaTeX in labels), measured swapped in:
  Mermaid +76.9, all three +119.0. Proposed: ship the tiny build (the lead decides; no library is dropped without
  asking). A page with all three would still be about 19 MB over. Figures and method:
  `docs/evidence/security-gates-2026-11.md`.
- WebKit web clients (Safari, the phone, the Tauri desktop): a connection hint a page's script builds
  (`rel=preconnect`) still makes WebKit resolve a host and open a connection to it, whatever the page policy says.
  Chromium and native WebKit open none. Taken to the owner by the lead.
