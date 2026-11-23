---
status: planned (owner decisions recorded 2026-11-18)
branch: feat/native-perch-app (then a new branch per phase)
evidence: scout.md (read main before the native perch.app install; gap 1 there is already fixed)
---

# Mobile route now that perch.app is the native client

## Where it stands (2026-11-18)

- The phone's host is fixed: `/Applications/perch.app` (native) starts its bundled `perch-core` on
  47788, which serves the web build from `Contents/Resources/web-dist`, the LAN/Tailscale listener
  (Settings > Phone access) and the relay link. Order and settings already mirror through the core.
- Broken or missing: the relay (phone's page over Cloudflare) is no longer redeployed by any install;
  pairing from the native Settings > Devices has never been run; the phone does not follow the
  desktop's tabs, active session or focus (per-viewer by the 2026-11-03 rule); `perch://` links have no
  receiver; phones have no push.

## Outcome

The phone is a remote reflection of the desktop: same projects, order and sessions, and (if decided)
the same open tabs and the session the desktop shows, with touch layouts; reachable on LAN, Tailscale
or the relay, always on the same web build as the desktop's core.

## Phases

| # | Phase | Size | Depends on | Status |
| --- | --- | --- | --- | --- |
| 1 | Relay redeploy in `reinstall-desktop-native.sh` (stamp-based, never fails the install), plus `--relay-only` | S | — | done `d61b18a6`, core restart on install `260ea555`
| 2 | Pairing and phone access check: an isolated-core probe that pairs a fake phone through `device.pair.start`, joins over the LAN listener and over a local relay (`wrangler dev`), and loads the mobile stock screens; then the owner pairs a real phone once | M | 1 | done `65bb1446` (owner's real-phone pairing pending; device-pairing.spec resize check still fails)
| 3 | Shared tabs (decision A): each workspace's open tabs (order, files, review, browser, splits) live in the core, written by native and web alike, and every device draws them; the native `.window.json` strips become a cache of the core's. Which tab is active and the UI/CLI view mode stay per device | L | decision A |
| 4 | Mobile screens catch up with this week's desktop work: the drawer's `term:` folder scope, the review's inline comments and agent picker, tooltips irrelevant (touch) | M | — |
| 5 | `perch://` in the native bundle: register the scheme, open session/workspace links (notifications, phone "Open on desktop") | S | — |
| 6 | iOS shell on a device, then relay-aware push (ROADMAP open item) | L | 2 |

## Acceptance criteria

1. A native install leaves the relay serving the same web build as the core (stamp matches), or says why not.
2. The probe pairs, connects over LAN and relay, and lists the desktop's projects in the desktop's order.
3. The phone shows each workspace's open tabs in the desktop's order; a tab opened, moved or closed on
   either device shows on the other. The phone's UI/CLI mode and its active tab never change the desktop's.
4. Mobile Files/Git honour a terminal's folder scope; the review's inline comments work by touch.
5. `cargo test -p perch-core`, `cargo test -p perch-native`, `npm test` pass; each new path has a focused test.

## Decisions (owner, 2026-11-18)

- **A. Tabs are shared:** the phone mirrors the desktop's open tabs. Per device are only view settings
  such as UI mode or CLI mode; a phone in UI mode does not change the desktop. Replaces the 2026-11-03
  per-viewer rule for tabs.
- **B. Focus is independent:** each device picks the session it shows; no live following.
- **D. Phone tab row (2026-11-18):** the phone draws a workspace's shared tabs as a horizontally scrollable row under the
  mobile header, in the desktop's order; tapping a tab switches only the phone (decision B).
- **E. iOS app runs the native client (2026-11-18):** GPUI's iOS backend (`gpui-pre-ios`) with the same stock screens, per
  `task-6-ios-research.md`; a simulator spike comes first and nothing on the desktop changes until it passes. Phones are app-only:
  no browser-only phone access once packages/web goes (the relay becomes a plain encrypted pipe). The phone omits browser tabs for now.
- **F. One order, stacks (2026-11-18):** the strip's session/terminal order is the sidebar's; a lead and its sub-sessions
  are a Vivaldi-style stack that moves as one, folds with the sidebar, and only reorders inside; files/browser/review tabs
  sit between stacks (`task-4b-one-order.md`).
- **C. The core keeps running** when the desktop window closes, so the phone stays reachable.

## Non-goals

A separate phone-only design, Android, App Store distribution.

## Status notes (2026-11-18 evening)

- iOS spike (`nm/ios-spike`, `task-6a-spike-report.md`): GPUI 0.3.13 window, touch and keyboard pass on the simulator;
  libghostty Vt renders; the stock sidebar mod builds but paints nothing (cause unknown). Paused by the owner. Next:
  find why the sidebar does not paint (a macOS run of the spike needs the owner's OK, it opens a window), then the
  desktop GPUI bump on its own branch.
- Before any push: strip Co-Authored-By / Claude-Session lines from unpushed commits in one pass, once running
  branches are merged and no session is committing to main (owner).
