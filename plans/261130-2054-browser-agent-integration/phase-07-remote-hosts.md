---
phase: 7
title: "Remote hosts"
status: pending
priority: P2
effort: "20h"
dependencies: [2]
---

# Phase 7: Remote hosts

An agent on a remote host drives the desktop's pages of its remote workspace (7A). Optionally, a page on the desktop
reaches a dev server on the remote host's loopback without manual port forwarding (7B, macOS 14 and later).

"Local pages" in the consent card's third answer ([10B](phase-10b-background-pages.md)) means loopback of this Mac, for a
Project on this Mac. A remote host's agent never gets it through the relay, and a page reached through 7B's tunnel does
not count as local for it. The relay carries the failure fields and the waits of
[10A](phase-10a-waits-small-reads-errors.md) unchanged.

## Files to touch

- Modify `crates/perch-core/src/server/browser_agent.rs` (route a command to the connection that reported the page,
  which for a remote workspace is the hub) and `crates/perch-core/src/hub/runtime.rs` or a sibling
  `crates/perch-core/src/hub/browser.rs` (relay `browser.*` both ways, routed by `hostId`).
- Modify `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`: capability `browser.relay.v1`.
- 7B only: `crates/perch-core/src/ssh.rs` or the hub connection (a stream relay to the remote core's loopback), a
  loopback SOCKS5 listener in the hub, and `crates/perch-native/src/browser/view.rs` (a data store per remote host
  with `proxyConfigurations`).

## Steps

1. **7A, relay.** The hub reports the pages it shows for a remote workspace to that host's core as `browser.pages`,
   with the remote's own workspace ids (never guessed from paths; ARCHITECTURE "Remote and network boundaries"). The
   remote core routes its agent's commands to the hub's connection; the hub forwards to its window and returns the
   result. Consent cards from the remote core reach the desktop the same way and are answered there.
2. A host without `browser.relay.v1` gets no relay; the remote agent's verbs answer `no_window_for_workspace`. Never
   fall back to a local page. A disconnect answers `unconfirmed`, never a resend.
3. Notes for remote workspaces: Context Bridge stays local in v1; Copy and Share work, and `perch browser notes` on
   the remote reads shared notes through the relay.
4. **7B, remote dev servers** (unresolved question 7). Pages of a remote workspace use a WebKit data store for that host
   whose proxy points at a loopback SOCKS5 listener in the hub. Each connection is carried to the remote core, which
   connects only to its own loopback ports. The page keeps its `localhost` origin, as T3 Code's
   `apps/desktop/src/preview/LoopbackTunnel.ts` does. macOS 13 and older answer that it needs macOS 14.

## Validation

- `cargo test -p perch-core hub`: routing by `hostId`, refusal when the host lacks the capability, `unconfirmed`
  on disconnect, a remote page id never resolves to a local page.
- Two isolated local cores as hub and remote in a regression test (as the remote runtime specs do); this is not the
  alpha's real-remote evidence (PUBLIC-ALPHA D3).
- Evidence: an authorized real Linux host, a remote agent (`claude-haiku-4-5`) runs `perch browser snapshot` on a
  desktop page of its workspace; recorded under `docs/evidence/`.
- 7B: a loopback dev server on the remote host loads in a desktop page; a connection to any non-loopback address is
  refused by the remote core.

## Risks

- 7B makes the remote core open connections on request; it is limited to its own loopback ports and to pages of that
  host's workspaces.
- No real remote host available means blocked evidence, not a substitute (ROADMAP).
