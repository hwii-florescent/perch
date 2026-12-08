---
phase: 8
title: "Everyday browser and profiles"
status: done
priority: P2
effort: "24h"
dependencies: [2]
---

# Phase 8: Everyday browser and profiles

Status: done, all slices (popups, load failures, find and zoom, downloads, link routing, viewport, profiles). The first four were reviewed by pi gpt-6.2-sol (REQUEST_CHANGES, round 7; findings 1, 2, 3 and 5 were fixed after it and not reviewed again, finding 4 is kept as designed; rounds 1 to 3 by the Claude code-review skill while pi was out of quota, round 4 by the lead, round 6 by the lead with pi). Link routing, viewport and profiles were reviewed in rounds 8 to 10 by the Claude code-review skill, because pi answered each round with its usage limit; the findings were fixed or given dispositions in each report, and round 10's fixes were not reviewed again. Deferred: patching profiles by operation, and Shift on native screen links. 2026-12-02

Profiles, link routing, popups, load failures, find and zoom, a downloads shelf and viewport emulation, each as its own
small slice. Only profiles depend on phase 2; the other slices can land in any order. Folds BROWSER-INTEGRATION phase 3B and phase 4 slices 1 to 3 (D7); its passkey phases stay there.

Added since (DECISIONS 2026-12-02): `perch browser open --fresh` gives one page an empty store that keeps nothing. The
shared Agent profile stays the default, and agents still choose no other profile
([10B](phase-10b-background-pages.md)).

## Files to touch

- Profiles: `crates/perch-native/src/browser/view.rs` (named persistent data stores, macOS 14 and later),
  `crates/perch-core/src/settings.rs` (profile names; optional fields), `packages/web/src/stock-ui/browser-toolbar`
  (profile picker), protocol fields behind `browser.profiles.v1`.
- Link routing: `crates/perch-native/src/terminal/links.rs` (`open_in_system` callers), `packages/web/src/links.ts`,
  `crates/perch-core/src/settings.rs`, `packages/web/src/stock-ui/settings-general`.
- Popups, load failures, find and zoom, downloads: `crates/perch-native/src/browser/view.rs` and `mod.rs`,
  `crates/perch-desktop/src/browser.rs`, `packages/web/src/components/WorkspaceBrowser.tsx`,
  `packages/web/src/stock-ui/browser-toolbar`.
- Viewport: `crates/perch-native/src/browser/slot.rs` (a page frame smaller than its slot) and the toolbar.

## Steps

1. **Profiles.** Default (the person's), Agent (clean; the store agent-opened pages use, non-persistent before macOS
   14), and profiles the person creates. The toolbar's picker switches a page's profile; agents cannot. Clearing a
   profile's data is the person's, with a confirm. No cookie import (BROWSER-INTEGRATION boundary 5).
2. **Link routing.** Settings > General > Browser: open web links from terminals, chat and Markdown in Perch or in the
   system browser; Shift-Cmd-click inverts for one click. In Perch, reuse a page already showing that address in the
   same workspace, else open beside the source pane when no browser is on screen (Orca's rule, `overview.mdx`).
3. **Popups.** A real popup keeps its opener (BROWSER-INTEGRATION 3B), opened as a new tab in the same workspace and
   profile; no Perch IPC; nested popups limited.
4. **Load failures, find, zoom** (BROWSER-INTEGRATION 4.1 and 4.2): a failed load shows the reason and Retry; Cmd-F
   finds in the page; page zoom never changes terminal text or the app's zoom.
5. **Downloads shelf** (BROWSER-INTEGRATION 4.3): active and recent downloads with cancel and reveal; never open a
   download; check the quarantine attribute.
6. **Viewport.** A width and height (or a phone preset) for one page, drawn letterboxed inside its slot so the page's
   `innerWidth` is real; light or dark through the view's appearance. Agents use `perch browser viewport`, an act
   verb.

## Validation

- Per slice: `cargo test -p perch-native --lib browser` (fake factory: profile and viewport frames), `npm test --
  WorkspaceBrowser links settings`, and `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`
  (two profiles keep separate cookies; a popup keeps `window.opener`; a download lands in Downloads with quarantine).
- `scripts/measure-native-memory.sh --apps native --states g,h`: still +100 MB per pane at most, returned within 5 s.
- `cargo run -p perch-desktop --example close_shortcut_probe` for the Tauri focus rules.

## Risks

- Named stores need macOS 14; older systems get Default and a non-persistent Agent store only, and the picker says so.
- Link routing changes where a person's clicks go; it defaults to today's behaviour (system browser).
