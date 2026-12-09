---
phase: 10C
title: "Real input and dialogs"
status: pending
priority: P2
effort: "1 day, then 5 to 7 days"
dependencies: [10A]
---

# Phase 10C: Real input and dialogs

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (REQUEST_CHANGES, round 3; rounds 1 and 2 fixed, round 3's fixed where they held and the rest open in the report), 2026-12-08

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

   **Result (2026-12-08): passed for mouse and keys, with three limits.** Probe: `PERCH_WEBKIT_PROBE=1 PERCH_INPUT_SPIKE=1
   cargo test -p perch-native --test browser_webkit` (add `PERCH_SPIKE_SUPPRESS=1` for the keyboard switch below): a
   window that is never ordered in, the app never active, `NSEvent`s built in the process.
   - **Passed.** An event sent to the `WKWebView` itself (`mouseDown:`, `mouseUp:`, `mouseDragged:`, `keyDown:`,
     `keyUp:`) reaches the page as trusted input: `isTrusted` is true on `pointerdown`, `mousedown`, `mouseup`, `click`,
     `dblclick` (`detail` 2), `keydown`, `input`, `keyup` and `dragstart`. A shift flag arrives as `shiftKey`, typed text
     lands in the focused field, and ArrowLeft moves its caret. The window never became key, the app never became active
     and `NSEvent.mouseLocation` did not move.
   - **Only the view takes them.** `-[NSWindow sendEvent:]` and `-[NSApplication sendEvent:]` deliver nothing to a page
     in a window that is not shown, so the client calls the view's own methods.
   - **The first responder moves unless WebKit is told not to.** A click that focuses a field makes WebKit take the
     window's keyboard for the page (GPUI's view to the `WKWebView`, counted). With WebKit's own
     `_setShouldSuppressFirstResponderChanges:` on (parked pages already have it, `unseen::keep_keyboard`) it never
     moved: not for the click, not for the keys, and not when the switch went off again 800 ms later. A shown page
     turns it on for the action and its settle time, and `keep_keyboard_out` stays as the second line.
   - **Limits.** (1) `mouseMoved:` and `mouseEntered:` are ignored; a `mouseDragged:` with no button down gives
     `mouseover` and `mousemove` and `:hover` applies, so `hover` can be native. (2) HTML5 drag and drop does not
     finish: `dragstart` fires, and `dragenter`, `drop` and `dragend` never do (no drag session without a window server).
     Drags that follow `mousemove` work. A page's `draggable` source gets the DOM's own drag events, marked synthetic.
     (3) A native right click opens WebKit's own context menu, an `NSPopupMenuWindow` at level 101 that is visible even
     though the page's window is not. A probe must not show that, so a right click stays the DOM's own events (button 2,
     `contextmenu`), marked synthetic, and the guide says so. This was measured four times before it was understood
     and is not repeated.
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
