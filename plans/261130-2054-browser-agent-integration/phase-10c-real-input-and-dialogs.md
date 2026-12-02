---
phase: 10C
title: "Real input and dialogs"
status: pending
priority: P2
effort: "1 day, then 5 to 7 days"
dependencies: [10A]
---

# Phase 10C: Real input and dialogs

Agents' clicks and keys do what a person's do, or say that they did not, and a page that asks "Are you sure?" can be
tested. Approved in DECISIONS 2026-12-02.

## Files to touch

- Modify `crates/perch-core/src/browser_agent_page.js`, `browser_agent.rs`, `server/browser_agent.rs`.
- Modify `crates/perch-native/src/browser/{view,keys}.rs`: native events, if the spike allows them, and the WebKit UI
  delegate's dialogs.
- Modify `crates/perchd/src/{agent_cli,guide}.rs`, `docs/ARCHITECTURE.md`.

## Steps

1. **Spike (one day).** Can `NSEvent`s go straight to the WKWebView as trusted mouse and key input, without making its
   window key, without moving the first responder or the pointer, and on a view that is not on screen? Use only a hidden
   probe window. Write the result here. Anything that needs the person's screen goes back to the lead as a command.
2. **Refuse a covered element** (`covered`), naming what covers it inside the envelope: the point that a click uses must
   hit the element or something inside it. This does not depend on the spike.
3. **More clicks:** double, right, and with modifiers. **Drag** from one ref to another. Native events if the spike passed,
   otherwise the DOM's own, reported as synthetic.
4. **Keys** carry `code` and `keyCode`. With native events, arrows, Home and End move carets and sliders.
5. **`select`** opens a custom list, finds the option by its text and chooses it, or refuses with nothing left open.
6. **Upload** takes several files; every file is named on the card, and one answer covers that one upload.
7. **Dialogs.** `alert`, `confirm` and `prompt` that an agent's action raises are answered by what the agent chose for that
   action (`--dialog accept|dismiss|<text>`, dismiss by default) and appear in its effects. A dialog that the person's own
   input raises stays theirs.

## Validation

- The WebKit probe, per step: `isTrusted` as claimed, a covered button refused and not clicked, a sortable list reordered,
  a custom list chosen, two files uploaded, each dialog answered and reported, and the first responder unchanged.
- `cargo test -p perch-core browser_agent`; `cargo test -p perchd agent_cli guide`.

## Risks

- Trusted input without focus may not be possible. Then results stay marked synthetic, and the guide names what cannot be
  tested: CSS `:hover` menus, canvas, and pages that check `isTrusted`.
- A dialog that nobody answers blocks the page. Every one gets an answer, the default is dismiss.
