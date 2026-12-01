---
phase: 1
title: "Spikes: focus, identity, pictures, indicator"
status: pending
priority: P2
effort: "16h"
dependencies: []
---

# Phase 1: Spikes: focus, identity, pictures, indicator

Find out what macOS allows before anything is promised, and record it, so phases 2 to 5 build on measured facts.
No product code changes: the spike code lives under `plans/261130-2136-computer-use/spike/` or a throwaway branch
and is deleted after the report.

## Files to touch

- Create `plans/261130-2136-computer-use/reports/spike-focus-identity.md`: the results tables and the decisions they
  support.
- Throwaway code only: a small Rust binary using the plain C accessibility and CoreGraphics calls and the workspace's
  `objc2` crates, plus a fixture AppKit app (one window with a text field, a secure field, a checkbox, a pop-up
  button, a table and a button that changes a label).

## Steps

1. **Ask the owner first.** Every step below acts on another app on the owner's Mac. Run each probe only with the
   owner's yes for that session, start the fixture and test apps hidden (`NSWorkspace` with `activates = false` and
   `hides = true`), and never on the owner's own documents.
2. **Identity (D1).** Build a helper bundle `Perch Computer Use.app` with its own bundle id
   (`dev.hwii.perch.computer-use`), `LSUIElement`, nested in a copy of the app, signed like
   `scripts/reinstall-desktop-native.sh` signs `perch-core`. Launch it from a stand-in for `perch-core` three ways:
   a plain spawn, a LaunchServices launch without activation, and a spawn with responsibility disclaimed. For each,
   record which identity System Settings lists after `AXIsProcessTrustedWithOptions` with the prompt, and whether
   granting the helper alone makes `AXIsProcessTrusted` true in it while Perch stays untrusted. Prefer the public
   launch that works.
3. **Focus matrix.** On the fixture app, TextEdit, Notes, Finder, Safari, Calculator, one Electron app and one
   Catalyst app, try each operation in three modes: public calls in the background, Orca's private SkyLight path in the
   background (for the record, D3), and in front with restore. Operations: read the tree; `AXPress`; set `AXValue`;
   insert through `AXSelectedText`; select a row; scroll by scroll bar; press a menu bar item; `AXShowMenu`;
   `CGEventPostToPid` keys; a pointer click at an element's frame. For each, record: did it work, and did the front
   app, the key window, the first responder of the person's front window, or the pointer position change.
4. **Quiet window.** Confirm that `CGEventSourceSecondsSinceLastEventType` reads the person's last input without a
   permission prompt, and that restoring the front app and pointer after a foreground action works on macOS 12 and the
   newest macOS available.
5. **Pictures.** Capture one window with `SCScreenshotManager` (14 and later), a one-frame `SCStream` (12.3 to 13),
   and `CGWindowListCreateImage` (below 12.3). Record the time, the memory, whether the window must be on screen,
   whether minimized and other-Space windows work, which permission prompt appears, and whether newer macOS asks again
   later. Record whether raw `objc2` calls are enough or `objc2-screen-capture-kit` is needed (question 9).
6. **Refs.** Read the same window twice and confirm that `CFEqual` and `CFHash` on `AXUIElement` identify the same
   element across reads, and that a removed element answers `kAXErrorInvalidUIElement`.
7. **Indicator.** Open a non-activating panel from the helper (an `NSPanel` with the non-activating style at the
   pop-up level on all Spaces, as GPUI's `WindowKind::PopUp` does in `vendor/gpui-pre-macos/src/window.rs`, lines 1116
   to 1117 and 1331 to 1338). Confirm that showing it and clicking its Stop button never change the front app or the
   key window, in full screen too.
8. **Identifiers.** Confirm the bundle ids of the refused apps on macOS 12 to 15 (Keychain Access, Passwords, System
   Settings and its extensions, SecurityAgent, the LocalAuthentication UI agent, `coreautha`, `loginwindow`), and how
   a locked session reports itself (Orca reads `CGSSessionScreenIsLocked`, `Core/SessionLockProbe.swift`).
9. **Hangs.** Point the reader at an app stopped with `SIGSTOP` and confirm that `AXUIElementSetMessagingTimeout`
   bounds each call.

## Validation

- The report holds a table per step with the macOS version, the app and version, and the observed result, and names
  what could not be tested.
- The focus matrix's "front app, key window, first responder, pointer" columns come from reads before and after each
  operation, not from watching the screen.
- The owner reads the report and answers D1 and D3 from it.
- No spike process is left running (`pgrep -f perch-computer` and the fixture's name are empty), and the spike code is
  deleted.

## Risks

- A spike on one Mac does not cover every app; the report says which apps it covers and phase 4 reports unverified
  actions honestly where coverage ends.
- The identity result depends on signing; an unsigned build can mislead. Use the same identity as the installed app.
