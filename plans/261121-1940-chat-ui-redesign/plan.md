---
title: Chat (UI) redesign, built
status: in-progress
created: 2026-11-21
mode: fast
source: proposal.md (Owner answers 2026-11-21 override it), research.md, mockup.html
---

# Plan: build the approved Chat (UI) redesign

**Outcome.** A lead's Chat view reads as a conversation: the transcript fills the pane; Perch's own records are one
row or one chip until asked for.

**Owner decisions applied.** D1: no sub-session block, chip or popover in the chat (FamilyStrip leaves it; children live
in the sidebar). D2+D3: suggested tasks and held messages go into the Terminal view's Pending decisions dialog
(`stock-ui/terminal-decisions`), reused through `@perch/sdk` (a screen may not import another screen's files), with a
"Messages waiting for you" section; the chip counts both; the inbound mode select leaves the chat (the session menu
already has it, `inboundMenuItems`). D4: no toolbar status line; the send button plus a 12 px "now" line; connection
loss and exit stay visible. D5: sender cards become folded inline rows, reports labelled as claims. Tasks: a
"Tasks n/m" chip with a popover. D6: the places for queue actions and Rewind are reserved, not built.

**Constraints.** Every approved behaviour in the proposal's Constraints stays. `stock-ui/chat` is changed once (both
clients run it), never forked in `crates/perch-native/mods`. The Terminal view's chip and dialog look and act as before
(the new section and "Do it here" appear only when the chat passes them). Script budgets: chat renders under 50 ms.

**Non-goals.** No core or protocol change. No queue Edit/Remove, no Rewind. `SuggestionCards` stays (the web Terminal
view's `TerminalSuggestions.tsx` still draws it).

**Acceptance.**
- With 11 children, 2 suggestions, 1 held message and a task list, at least 75% of a 900 px pane is transcript.
- jsdom test for each changed component; retired tests retired on purpose (FamilyStrip: its UI left the chat).
- `npm test`, `npm run build` (re-exports mods), parity references recaptured, gate shows no new unaccepted failure.
- `PERCH_MEASURE=chat screen_engine_measure` under 50 ms.
- DECISIONS 2026-11-21 entry; the 2026-11-07 card entry and the 2026-11-21 "cards are unchanged" line amended.

| Phase | File | Status |
|---|---|---|
| 1 | [phase-01-decisions-and-chips.md](phase-01-decisions-and-chips.md) | pending |
| 2 | [phase-02-transcript-rows.md](phase-02-transcript-rows.md) | pending |
| 3 | [phase-03-verify-and-record.md](phase-03-verify-and-record.md) | pending |
