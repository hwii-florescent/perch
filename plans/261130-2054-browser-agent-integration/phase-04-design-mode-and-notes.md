---
phase: 4
title: "Design mode and notes"
status: done
priority: P2
effort: "24h"
dependencies: [1]
---

# Phase 4: Design mode and notes

Status: done, reviewed in five rounds (rounds 1 to 4 by pi openai-codex/gpt-6.2-sol; round 5 by Claude code-review at high effort because pi was out of usage). Round 4 asked for changes: 7 of 9 findings fixed, 2 documented. Round 5 asked for changes: all 6 findings fixed, not re-reviewed. 2026-12-01

The person points at elements on a page, writes several notes, draws on their pictures, and sends them to an agent
through Context Bridge. The picker is invisible to the page.

## Files to touch

- Create `crates/perch-core/src/browser_notes.rs` (pure: the note model, limits, the packet text with its labels),
  `crates/perch-core/src/db/browser_notes.rs` (a bounded table; the migration backs up the database first, as the
  Quickchat migration did with `<db>.pre-quickchat.bak`), `crates/perch-core/src/server/browser_notes.rs`.
- Modify `crates/perch-core/src/context_bridge.rs` (`ContextSource::Browser { pageId, noteIds }`) and
  `crates/perch-core/src/server/context_bridge.rs` (prepare reads the notes; capability `context.bridge.browser.v1`).
- Modify `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`: `browser.notes.*` (capability
  `browser.notes.v1`).
- Modify `crates/perch-core/src/browser_agent_page.js` (element at a point, element details, focusable walk).
- Modify `packages/web/src/stock-ui/browser-toolbar` (Design mode toggle) and create
  `packages/web/src/stock-ui/browser-notes` (tray, note editor, drawing on the picture); its save, delete, share and
  send actions are Perch's, passed as props (DECISIONS 2026-11-09).
- Modify `crates/perch-native/src/browser/view.rs` (a transparent picker view over the page that takes the mouse only
  while picking, draws the highlight, and crops the picture), `crates/perch-native/src/workspace/context_bridge.rs`
  (browser source), `packages/web/src/components/ContextBridge.tsx` (browser source).
- Only with D3 approved: reuse the per-provider delivery of `crates/perch-core/src/server/agent_mail.rs`, under
  `dispatch_under_current_lease` (`crates/perch-core/src/agent_runtime.rs`), for direct send to Codex, Pi and OMP.
- Modify `crates/perchd/src/agent_cli.rs` (`perch browser notes`).

## Steps

1. **Picker.** While Design mode is on, a transparent native view over the page takes mouse moves and clicks. It asks
   the page script for the element at the point and draws the highlight itself, so the page receives no events and
   cannot see or block the picker. Esc leaves; Tab and Shift-Tab walk focusable elements; Enter picks.
2. **A note** holds: tag, role, accessible name, a short CSS selector, text snippet, a bounded HTML snippet, a fixed
   set of computed styles, the box, the redacted page URL and title, a cropped picture from the view's snapshot, the
   person's comment, an intent (fix, change, question) and optional drawing strokes. Attribute values pass an allowlist
   and a secret check, as Orca's `safeAttributes` does (`src/main/browser/element-grab/browser-grab-payload.ts`).
3. **Source hints.** When the page exposes React's debug source (development builds; not verified on React 19), use it
   as Orca does. Also search the workspace (`fs.search`) for the element's distinctive text and class names and list
   up to three likely files with lines, under "Likely source (a guess)".
4. **Drawing.** Pen, arrow and box on the note's picture, drawn in the stock screen; the flattened PNG and the strokes
   are saved with the note. Undo per stroke. Keyboard users can add a box around the picked element in one key.
5. **Storage.** Notes are the host's unsent work: durable in the core (unresolved question 9), at most 50 per page and
   200 per workspace, pictures under `~/.perch/browser-notes/`, removed with the note.
6. **Send.** The tray's Send opens the Context Bridge dialog with the browser source. The packet puts the person's
   notes under "Your notes" and every page-derived field (text, HTML, styles, URL, title) inside the untrusted block,
   lists picture paths, and keeps Context Bridge's 48 KiB limit (oversized means fewer notes, never a silent cut).
   Claude gets direct send as today. With D3 approved, Codex, Pi and OMP get direct send through agent mail's per
   provider transports, under the same draft and quiet-window checks; otherwise Copy context.
7. **Share for pull.** "Share with agents in this workspace" on the tray marks chosen notes readable; `perch browser
   notes` lists only shared or sent notes of the agent's workspace. Unshared notes never reach an agent.
8. **Remote workspaces** stay Copy only until phase 7 (Context Bridge is local only in v1).

## Validation

- `cargo test -p perch-core browser_notes`: packet layout and labels, 48 KiB refusal, attribute secret redaction,
  share rules (an unshared note is invisible to `perch browser notes`).
- `cargo test -p perch-core context_bridge`: the browser source is idempotent per operation id and refused for a
  remote workspace.
- `npm test -- browserNotes ContextBridge`; `crates/perch-native/tests/browser_notes_window.rs` (picker over a fake
  page, three notes, one drawing).
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`: the fixture page counts zero mouse events
  while the person picks.
- `cd e2e && npx playwright test -c context-bridge.config.ts` with a browser-notes case (`claude-haiku-4-5`).
- With D3: one probe per provider (`gpt-5.6-luna` for Codex) shows a half-typed draft survives a refused send.

## Risks

- Source hints by search can be wrong; they are labelled as a guess and never used to edit anything.
- Pictures can show private data on the page; the dialog shows them before Send, as Context Bridge shows text.

## Deviations (as built)

- **Picker.** The native window's key monitor takes every mouse event over a picking page and the picking keys before
  AppKit dispatches them. There is no separate transparent view: the monitor already sees every event first, and a view
  over a `WKWebView` would still need the same hit-testing. The highlight is a plain layer-bordered view over the page.
  Picking ends with each pick, and the tray's **Pick an element** starts it again.
- **Zero mouse events.** A never-shown window's WebKit dispatches no DOM mouse event even when not picking, so the
  WebKit probe's proof is AppKit's: a press on the page gives it the keyboard, and a press while picking does not. The
  page's script also records none.
- **Source hints.** React's `_debugSource` lives in the page's own world, which the isolated script cannot read. Hints
  come from a bounded `git grep` of the workspace (`fs.search` matches file names only) and from dev builds'
  `data-inspector-*` attributes.
- **Drawing.** The stock screen records strokes; the core flattens them onto the picture (`<id>-drawing.png`), so a
  screen copy cannot hand in a different picture. The native runtime draws a stroke when the pointer is released, not
  while dragging (no script work per pointer move).
- **Web.** The web lists, edits, draws on, shares and sends notes, but has no picker (its pages are not Perch's views).
- **Refresh.** A tray re-lists its page's notes on open and after its own actions; changes from another window show at
  the next of those.
- **Remote workspaces** have no notes (Context Bridge is local only), as step 8 says.

