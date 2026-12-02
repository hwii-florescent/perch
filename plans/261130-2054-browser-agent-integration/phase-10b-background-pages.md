---
phase: 10B
title: "Pages nobody is watching"
status: done
priority: P2
effort: "6 to 9 days"
dependencies: [10A]
---

# Phase 10B: Pages nobody is watching

Status: done, reviewed by pi (REQUEST_CHANGES, round 3), 2026-12-02. After round 3 two of its findings were fixed and tested,
not reviewed again: Stop for all runs reaches the core with no run left, and a page with a very long title or address still
counts. Open: the live run with the signed app (steps under Validation). Kept on purpose, each described in ARCHITECTURE: a
Stop pressed in another window just after the tab was added cannot unsend the page's first request; a page only another
window has asks again there (step 4: each window checks its own answer); `close` ends a page whose window does not answer.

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

## What step 1 measured

macOS 27.2, display awake, 2026-12-02, with a throwaway window (GPUI and wry, as the app's). The page ran a 50 ms
interval, a 1 s interval, an animation frame loop and a `fetch` every 100 ms or so, for 20 to 24 s a case.

| Where the page was | 50 ms interval | Animation frames | `fetch` |
|---|---|---|---|
| Hidden, or in a window that is covered or not shown | about 1 a second (19 in 24 s) | none | works; slowed only by its own timer |
| Parked outside the window, WebKit's occlusion check off, window on screen and fully covered | 462 in 24 s (full speed) | 1,442 (60 a second) | 232 in 24 s (full speed) |
| The same, window not shown at all | about 7 a second with two more WebKit switches off; about 1 without | none | works |

So an agent's page is parked, not hidden: it stays attached and runs at full speed while the Perch window is open, also
behind other windows. With the window minimised or hidden its timers slow and no frame runs, and the guide says so. The
switches are WebKit's own (private) and are left out where a macOS lacks them. A sleeping display and another Space were
not measured.

| Live pages, over a window without any | Client and WebKit's helpers |
|---|---|
| 1 simple page | +45 MB (25 of it once, for the GPU and Networking helpers and the client) |
| 2 | +66 MB |
| 4 | +110 MB |

A heavy page (4,000 styled rows, 200,000 objects) had a 128 MB process of its own whether it was shown, parked or hidden.
Four simple pages that always animate used at most 0.13 CPU seconds a second together.

The budget (`docs/DECISIONS.md`) is +100 MB for each browser pane. Four simple pages cost 110 MB together, so the cap is
4. `SHOWN=0 scripts/measure-native-memory.sh --build --apps native --states a,g,h` on this build: idle 88.6 MB; one browser
pane +67.4 MB (budget +100); after its close the WebContent process is gone and +32.5 MB is left (budget +40). Read as one
limit for all of an agent's pages together, +100 MB would hold three.

## Where the shape shared with computer use lives

Failures, `--expect` and cut reads: `crates/perch-core/src/agent_answer.rs`. Grants, cards, Stop and the answer for a
Project: `crates/perch-core/src/agent_consent.rs` and the window's `workspace/browser_consent.rs`. Computer use's plan says
so too (`research-ai-use.md`, "What Perch should take").

## Validation

- `cargo test -p perch-core --lib -- browser_agent agent_consent`: the third answer covers local pages of that Project only, ends
  with Stop and with the window, and never an upload, another site or another Project; `close` refuses other pages;
  `--fresh` keys.
- `cargo test -p perch-native --lib browser`: an agent's `open` makes one view without showing it; a verb on a person's
  unshown page still makes none.
- The WebKit probe: an unseen page loads, is read, clicked and pictured, and the window's first responder never changes.
- Protocol parity tests; an older window is never sent the new answer.
- One live run with `claude-haiku-4-5` (banner checked): test a fixture app while another tab is in front. Not run: only the
  signed, installed app may show and answer a card, and it needs its window on the owner's screen. After the merge and
  reinstall, with the owner's yes:
  1. `mkdir -p /tmp/perch-fixture && printf '<title>Shop</title><button onclick="document.title=p.textContent=%s">Buy</button><p id=p></p>' "'Order placed'" > /tmp/perch-fixture/index.html && python3 -m http.server 8123 --bind 127.0.0.1 --directory /tmp/perch-fixture`
  2. In Perch, start a Claude session with `claude-haiku-4-5` in a Project and check the banner names that model. Keep
     another tab in front and type in it during the run.
  3. Prompt: "Use perch browser to open http://127.0.0.1:8123/, click Buy expecting the text Order placed, take a shot of
     the page, then close it. Tell me each command and its answer."
  4. Answer the card with "Allow local pages in this Project until Perch quits". Expect one card only, a background tab
     with the agent's mark that goes at the end, and every typed letter in the tab in front.
  5. Settings > General > Browser lists the Project; "Ask again" removes it. Stop the server (Control-C).

## Risks

- A hidden page costs memory and CPU that nobody sees. The tab, its mark and the cap are the answer; the probe in step 1
  decides the cap.
- The wider local grant reaches every local port, including tools that trust local callers. The card says so.
