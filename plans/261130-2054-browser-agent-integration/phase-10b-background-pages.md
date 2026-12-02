---
phase: 10B
title: "Pages nobody is watching"
status: pending
priority: P2
effort: "6 to 9 days"
dependencies: [10A]
---

# Phase 10B: Pages nobody is watching

An agent can test a local app while the person works elsewhere: its page runs as a background tab, the person allows a
Project's local pages once, and each test can start clean. Approved in DECISIONS 2026-12-02, which changes two rules of
this plan for agents' pages: "no hidden panes", and one grant per run for local pages.

## Files to touch

- Modify `crates/perch-native/src/browser/{mod,view}.rs` and `crates/perch-native/src/workspace/browsing.rs`: make the
  view of an agent's page when its tab is added, keep it alive out of sight, take pictures and PDFs of it.
- Modify `crates/perch-core/src/browser_agent.rs` and `server/browser_agent.rs`: `open` answers when the page is live, not
  when it is on screen; `open --fresh`; `close`; `OPEN_MAX`.
- Modify `crates/perch-core/src/agent_consent.rs`, `server/agent_consent.rs`, `protocol.rs`, `packages/shared/src/protocol.ts`
  and `crates/perch-native/src/workspace/browser_consent.rs`: the third answer. Additive, and capability-gated.
- Modify `crates/perchd/src/{agent_cli,guide}.rs`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`.

## Steps

1. **Measure first.** One day: does WebKit slow timers, animation frames and network of a view that is not on screen, and
   what does each live view cost? Record both here before building. If timers are throttled, say so in the guide and in
   the effects, or keep the view attached and covered if that avoids it.
2. **Background tab.** `open` adds a normal tab to the strip with the agent's mark and gives it a live view at once, even
   when nobody looks at it. It never takes focus, never becomes the front tab by itself, and is never invisible: the
   person can open it, stop the agent on it or close it. Only agents' pages get this; a page of the person still gets its
   view when it is first shown.
3. **Pictures and PDFs** of such a page work, with the same checks (foreign frames, secret fields, site pictures).
4. **Consent for local pages.** The card gains a third answer: "Allow local pages in this Project until Perch quits". The
   card says that local means every port on this Mac. The window keeps the answer in memory only, checks it itself like
   its other grants (`browser_consent.rs`, `permits`), and Stop and Settings can end it. Later runs of that Project,
   sub-sessions too, then use local pages without a card. Other sites, uploads and site pictures keep one answer per run
   or per file.
5. **`open --fresh`** gives the page a data store of its own that keeps nothing. The shared Agent profile stays the
   default. Two fresh pages do not share cookies.
6. **`close`** closes a page this run opened, and no other.
7. **Four pages per run** (`OPEN_MAX` from 2 to 4) if step 1 and `scripts/measure-native-memory.sh` show that it fits the
   budget; otherwise keep two and record the numbers.

## Validation

- `cargo test -p perch-core browser_agent agent_consent`: the third answer covers local pages of that Project only, ends
  with Stop and with the window, and never an upload, another site or another Project; `close` refuses other pages;
  `--fresh` keys.
- `cargo test -p perch-native --lib browser`: an agent's `open` makes one view without showing it; a verb on a person's
  unshown page still makes none.
- The WebKit probe: an unseen page loads, is read, clicked and pictured, and the window's first responder never changes.
- Protocol parity tests; an older window is never sent the new answer.
- One live run with `claude-haiku-4-5` (banner checked): test a fixture app while another tab is in front.

## Risks

- A hidden page costs memory and CPU that nobody sees. The tab, its mark and the cap are the answer; the probe in step 1
  decides the cap.
- The wider local grant reaches every local port, including tools that trust local callers. The card says so.
