---
title: "Phase 8 remaining slices: link routing, viewport, profiles"
status: in-progress
created: 2026-12-01
---

# Phase 8 remaining slices

Implements the three open slices of
[phase 8](../261130-2054-browser-agent-integration/phase-08-everyday-browser-and-profiles.md), in this order, each
committed on its own. The rules are those of `plans/261130-2203-phase-build-wave-1/common.md` (Review gate at the end).

## Outcome

- **Link routing.** Settings > General > Browser has "Open web links in": System browser (default, as native does
  today) or Perch. Terminal, chat and Markdown links follow it. Shift held with the link's click inverts it for that
  click: Shift-Cmd-click in a terminal, Shift-click or Shift-Cmd-click elsewhere. In Perch, a page of the same
  workspace already showing that address is shown. Otherwise the link opens as a new browser tab: beside the source
  pane when no browser is on screen, else as a tab beside the browser on screen.
- **Viewport.** One page can have a width and height, or a preset (Phone 390x844, Tablet 820x1180, Laptop
  1280x800), and Light, Dark or System appearance. The page is drawn centred inside its slot. When it does not fit, it
  is scaled down by page zoom so `innerWidth` stays the chosen width. The toolbar has the control. Agents use
  `perch browser viewport`, an act verb (consent as `goto`). The viewport is not kept between launches.
- **Profiles.** Default (the person's store), Agent (the store agent-opened pages use: named and persistent on macOS
  14+, non-persistent before) and profiles the person creates (named stores, macOS 14+). The toolbar picker switches a
  person's page between them; an agent's page stays on Agent and no verb changes a profile. Clear data, with a
  confirm, is the person's. Profile names live in core settings; clients see them only when the core advertises
  `browser.profiles.v1`.

## Decisions taken here (the phase leaves them open)

1. The link setting is one core setting for both clients, default System browser. The web's plain terminal-link click
   opened a Perch tab until now; it now follows the setting, and Cmd/Ctrl-click stays a system-browser escape there.
2. Appearance uses the view's `NSAppearance` (prefers-color-scheme), not a CSS override.
3. A page's profile is kept with the page (the native kept-pages file; the web's tab state); a removed profile's pages
   fall back to Default.
4. Tauri: profiles and viewport follow natively where Tauri exposes the API (`data_store_identifier`, bounds and
   zoom). Clearing Default is not offered in the desktop app, whose default store also holds Perch's own UI data
   (BROWSER-INTEGRATION boundary 6).

## Non-goals

Cookie import, agent profile switching, geolocation or offline overrides, device pixel ratio or touch emulation,
user-agent changes.

## Validation

Per slice: `cargo test -p perch-core`, `cargo test -p perch-native --lib browser`, `npm test` for touched web code,
the WebKit probe (two profiles keep separate cookies; a viewport page reports its `innerWidth`), the desktop shortcut
probe, `cargo fmt --check`, clippy with no new warnings. Then the pi Review gate.
