---
phase: 6
title: "Tauri app and phone"
status: pending
priority: P2
effort: "10h"
dependencies: [3, 4, 5]
---

# Phase 6: Tauri app and phone

The Tauri app shows the same cards, bar and Settings section as the native window, and a phone can see that an agent
is using an app on the Mac and stop it.

## Files to touch

- `crates/perch-desktop`: nothing domain-side, because the core it embeds already runs the helper. Check that the
  embedded core finds `Perch Computer Use.app` in the Tauri bundle, and add it to `scripts/reinstall-desktop.sh` if
  the owner wants the Tauri app to carry it (it is not reinstalled unless asked, AGENTS.md).
- `packages/web/src/components/AgentConsent.tsx`, `ComputerAgentBar.tsx` and the `settings-computer-use` stock
  screen already render in the web; wire them to the Tauri page's store if phase 3 wired only the native host.
- `packages/web/src/stock-ui/mobile-*` (the phone's screens): a read-only "using &lt;app&gt;" line on the session, with
  Stop, from `computer.grants` and `computer.activity`. No consent buttons (question 6).
- `e2e/native-parity/`: add the card, the bar and the Settings section to the parity states.

## Steps

1. Confirm both clients render the same card and bar from the same stock source, and that a card answered in one closes
   in the other.
2. On a phone, show the activity and Stop only. A phone never receives `agent.consent.request` for an app target.
3. A plain browser viewer (not on this Mac) gets the same read-only view as a phone.

## Validation

- `node e2e/native-parity/compare.mjs` passes with the new states.
- `npm test -- AgentConsent ComputerAgentBar` covers the phone's read-only variant and the refusal of an answer from a
  phone.
- `cargo test -p perch-core agent_consent`: an answer from a viewer that is not on this Mac is refused.

## Risks

- "On this Mac" must be decided by the core from the connection (local authority, `server/local_authority.rs`), not
  claimed by the client.
