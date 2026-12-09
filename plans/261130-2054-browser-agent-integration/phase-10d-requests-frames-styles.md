---
phase: 10D
title: "Local pages: requests, frames and styles"
status: done
priority: P2
effort: "5 to 7 days"
dependencies: [10A; 10B for tabs of the agent]
---

# Phase 10D: Local pages: requests, frames and styles

Status: done, reviewed by Claude opus as an adversarial reviewer (pi's `openai-codex/gpt-6.2-sol` was out of quota: "The usage limit has been reached") (APPROVE, round 3), 2026-12-08

On a local page an agent can see that a request failed, read inside same-site frames, ask how an element is styled, and
follow a link that opens a tab. Approved in DECISIONS 2026-12-02. `eval` is **not** approved: look at it again only when
these are in use and not enough.

## Files to touch

- Modify `crates/perch-core/src/browser_agent/capture.js` and `capture.rs`, `browser_agent_page.js`, `browser_agent.rs`,
  `server/browser_agent.rs`.
- Modify `crates/perch-native/src/browser/{mod,view}.rs`.
- Modify `crates/perchd/src/{agent_cli,guide}.rs`, `docs/ARCHITECTURE.md`.

## Steps

1. **Method and status** of the page's own `fetch` and `XMLHttpRequest`, on local pages only. The page-world hook that
   records the console is widened, and posts only method, address, status and time. It never holds headers or bodies, and
   its `fetch` behaves as the page's own (errors, aborts, streams). The core redacts addresses as before and treats the
   rows as what the page claims.
2. **`network --failed`** keeps requests with an error or a status of 400 and over.
3. **Same-site frames** appear in `snapshot`, `text` and actions, with their own origin checked against the run's grants.
   A frame of another site stays a closed box.
4. **`style <ref>`**: a fixed list of computed styles, the one that Design mode uses, for one element. A secret field gives
   its layout only.
5. **Links and popups** of an agent's page open a tab of the agent's own, which counts towards its pages per run, with the
   opener kept where WebKit allows it. The effects name the new page id.
6. **A download's file name** appears in the effects, inside the envelope. The agent still cannot read the file or choose
   where it goes.

## Validation

- The WebKit probe: a failed `fetch` shows its status, a body or header never appears in any answer, a non-local page has
  no hook, a same-site frame is read and clicked, a cross-site one is not, `style` on a password field gives no value, a
  popup becomes the agent's page.
- `cargo test -p perch-core browser_agent`; `cargo test -p perchd agent_cli guide`.

## As built

- Frames: the page script reads a frame whose document it can reach and whose origin equals the page's (`contentDocument`, 3 levels deep); the core drops rows said to come from any other origin. A frame of another origin, the same site on another port included, stays a closed box, so a local app that frames another port (`localhost:3000` in `localhost:5173`) gets that frame's row (`closed`) and nothing inside it. Reading it takes native work not done here: `evaluateJavaScript:inFrame:inContentWorld:` with the `WKFrameInfo` the navigation delegate is given for each frame, the page script in every frame, refs and a grant per frame and a click's coordinates added up through frame elements.
- Popups: a popup of an agent's page is the agent's own page (the window reports its `opener`; the core adds it to the run's pages). Past the run's 4 pages the newest popups are closed again at the run's next action, and the effects say so.

## Risks

- A wrapped `fetch` can change how a page behaves. The probe runs the same page with and without it.
- The page can lie to the hook. The rows are page content: labelled, bounded and never used for a decision.
