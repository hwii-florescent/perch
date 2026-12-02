---
phase: 10D
title: "Local pages: requests, frames and styles"
status: pending
priority: P2
effort: "5 to 7 days"
dependencies: [10A; 10B for tabs of the agent]
---

# Phase 10D: Local pages: requests, frames and styles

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

## Risks

- A wrapped `fetch` can change how a page behaves. The probe runs the same page with and without it.
- The page can lie to the hook. The rows are page content: labelled, bounded and never used for a decision.
