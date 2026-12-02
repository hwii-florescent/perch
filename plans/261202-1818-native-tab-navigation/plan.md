---
title: "Keyboard navigation in the native stock screens"
description: "Tab and Shift-Tab move a visible focus between the controls of every stock screen the native engine draws, Space and Return press them, and the keyboard can reach and leave each screen."
status: pending
priority: P2
effort: 4.5-6.5d
branch: plan-keyboard-navigation-for-native-screens
tags: [feature, native, frontend, accessibility]
blockedBy: []
blocks: []
created: 2026-12-02
---

# Keyboard navigation in the native stock screens

**Status: plan only, waiting for the owner's answers to the decisions below.** The goal is owner approved
(2026-12-02). Written against `main` at `d3ca2dc9`. Scout findings with file and line evidence:
[reports/scout-report.md](reports/scout-report.md).

## Today and proposed

```text
TODAY (native)                               PROPOSED (native = web in Chrome)
Tab in the sidebar: nothing happens.         F6 puts the keyboard on the sidebar's first control.
Buttons never take the keyboard.             Tab / Shift-Tab walk the controls in the web's order.
No focus ring: the engine has no outline.    The focused control shows the web's 2px accent ring.
Return or Space on a button: nothing.        Return or Space presses it; "Bots" folds.
                                             Tab past the last control goes to the next part of
                                             the window; a terminal or editor that gets it keeps Tab.
```

## Contract

- **Outcome.** In every stock screen the native engine draws (sidebar, tab strip, pane header, status bar, Settings,
  Chat, Files, Review, the browser toolbar, dialogs and menus), Tab and Shift-Tab move the focus between controls in
  the order the web client's browser uses for the same screen, the focused control shows a visible focus ring, and Space
  or Return presses a button. Bots, Projects and Quickchat fold from the keyboard (bots-sidebar acceptance 6).
- **Constraints.**
  - Stock screens stay unforked: their source is `packages/web/src/stock-ui/<id>`. The work lives in the shared runtime
    (`crates/perch-native/mods-runtime/react`, `crates/perch-native/mods/react-runtime/screen.js`) and in Rust.
  - Script budgets (`crates/perch-native/AGENTS.md`): `render()` 50 ms, a handler 500 ms. A Tab press costs one
    handler call and one describe of what changed. Pointer moves still run no script.
  - A terminal, editor or browser page that has the keyboard keeps Tab and every other key, as xterm.js, the web
    editor and a browser page do on the web.
  - A click does not move the keyboard to a button. That is today's rule (`renderer.mjs` `pressFocus`), and WebKit
    behaves the same way, so a click on the sidebar leaves typing in the terminal.
  - No new dependency. No GPUI pin move. No protocol change.
  - Never take focus on the owner's screen in a probe. Tests are headless (`dispatch_keystroke`).
- **Non-goals.**
  - VoiceOver support (see "VoiceOver" below).
  - Arrow-key movement inside lists, menus and radio groups beyond what each source already handles.
  - Making the web client's mouse-only controls focusable. The seven found are all dialog backdrops or a row's
    presentation strip; Escape and the row's own button cover them.
  - A setting UI for keyboard navigation (see decision 1).
- **Acceptance.**
  1. In a headless window, F6 puts the keyboard on the sidebar. Tab steps through its controls in the same order the
     web's sidebar gives in jsdom with `user-event` (one shared fixture). Return on "Bots" folds the bots, and Space
     unfolds them. The fold is saved in `.sidebar.json`, as a click saves it.
  2. In Settings, Tab and Shift-Tab wrap inside the dialog, and Space on a switch changes that setting.
  3. Exactly one element shows the ring: the focused one, after a key put the focus there. A click shows no ring.
  4. With a terminal focused, Tab writes `\t` to its PTY. With the editor focused, Tab is the editor's. Neither moves
     the focus.
  5. A Tab press in a 40-session sidebar costs no more than 16 ms of script time (release, `screen_engine_measure`).
     `tests/mods_responsive.rs` still sees zero script renders on hover.
  6. `npm run build`, `npm test`, `npm run test:mods-runtime`, `cargo test -p perch-native`, `cargo fmt --check`,
     `cargo clippy --workspace --all-targets` and `node e2e/native-parity/compare.mjs` pass, with no new warnings.

## Phases

| # | Phase | Effort | Depends on |
|---|-------|--------|------------|
| 1 | [Tab order and key presses in the runtime](phase-01-tab-order-and-activation-in-the-runtime.md) | 1-1.5d | - |
| 2 | [The focus ring](phase-02-the-focus-ring.md) | 0.5-1d | 1 |
| 3 | [The keyboard reaches and leaves each screen](phase-03-the-keyboard-reaches-and-leaves-each-screen.md) | 1.5-2d | 1 |
| 4 | [Parity, window and budget tests](phase-04-parity-window-and-budget-tests.md) | 1-1.5d | 1, 2, 3 |
| 5 | [Docs and the owner's check](phase-05-docs-and-owner-check.md) | 0.5d | 4 |

Phases 2 and 3 touch different files and can be built in parallel after phase 1. Each phase follows
`/Users/hwiii/Github/perch/plans/261130-2203-phase-build-wave-1/common.md` (checks, review gate, report).

## How it works

```text
key down ─▶ Workspace.capture_key_down (keymap; F6 = focus.region.next) ─▶ terminal / editor engine (keeps Tab)
                                                     │
                                                     ▼ screen holds the keyboard (modal, or in-flow while held)
                       screen.js on_key_down ─▶ handle.key(init)        renderer.mjs
                                                 1. DOM keydown to document.activeElement (source may preventDefault)
                                                 2. default action, as a browser's:
                                                    Tab/Shift-Tab ─▶ next tab stop (tabbables in dom.mjs)
                                                    Return/Space  ─▶ click / toggle on button, a[href], summary, box
                                                    else          ─▶ text-field typing (unchanged)
                                                 3. at the end of the order: modal wraps; in-flow returns "edge"
                                                    ─▶ host.leaveKeyboard(dir) ─▶ Workspace moves to next region
focus change ─▶ :focus-visible state ─▶ cascade ─▶ describe: node.outline ─▶ gpui.mjs: overlay box (the ring)
```

Focus stays inside each screen's script DOM (`document.activeElement`), with one GPUI focus handle per screen, as
today. GPUI's own tab stops (`Window::focus_next`) are not used: they would need a GPUI focus handle per DOM element and
a translation of every `tabIndex`, and they cannot see the script's `preventDefault`.

## Owner decisions

Each has a recommendation; the phases are written for the recommended answer, and the phase that changes if the
answer differs is named.

1. **Always on, or follow macOS's Keyboard navigation setting?** With that setting off (the macOS default), Mac apps
   and WebKit move Tab only between text fields and lists. The Tauri app runs on WKWebView, so it most likely follows
   the setting; Chrome is always on. **Recommendation: always on.** The goal asks for it, and a setting the owner must
   find in System Settings would hide it. Cost of the other answer: phase 1 reads `AppleKeyboardUIMode` through a new
   `perch.keyboardNavigation()` and skips buttons when it is off (about 0.5 day).
2. **The focus ring's look.** **Recommendation: the web's own CSS**, a 2px accent outline inside the box
   (`packages/web/src/styles/base.css:76-79`), plus each control's own `focus-visible:` styles, drawn from the same
   stylesheet. Parity holds, and a theme's accent changes both clients. Alternative: macOS's keyboard focus colour
   with a soft halo outside the box. That would be native-only and would break the parity gate. Phase 2.
3. **Does Tab leave a screen for the next part of the window?** **Recommendation: yes for in-flow screens, no for
   modal ones.** In the web, Tab past the sidebar's last control goes on to the tab strip, the pane and the drawer,
   because the page is one document. Native matches that order: sidebar, tab strip, pane header, the pane's content
   (terminal, chat, files or review), drawer, status bar. A terminal or editor that receives the keyboard keeps Tab,
   as on the web. Modal screens (Settings, dialogs, menus) wrap inside themselves. The web's dialogs let Tab escape to
   the page behind them; that is a web gap, not something to copy. Alternative: every screen wraps, and only F6
   moves between screens (phase 3 drops the hand-off step, about -0.5 day).
4. **How the keyboard first reaches a screen.** **Recommendation: F6 and Shift-F6 move it to the next or previous
   part of the window, in the order of decision 3, rebindable in Settings > Keyboard.** VS Code and Chrome use the
   same keys. Cost: F6 no longer reaches terminal programs that use it, such as Midnight Commander's Move, unless the
   owner rebinds it. Alternatives: Ctrl-F6, or a leader key followed by a letter. A click on a button still does not
   move the keyboard (constraint above).
5. **Escape in an in-flow screen with nothing to cancel.** **Recommendation: Escape gives the keyboard back to the
   focused pane** (its terminal, editor or chat). This is native-only: the web has no such key, and leaving it out
   makes F6 or a click the only way back. The key applies only when the source did not take Escape and the focused
   element is not a text field. Phase 3.
6. **Pane header and status bar.** These screens never take the keyboard today, but on the web they are in the Tab
   order. **Recommendation: include them** (`keyboard: "in-flow"`, the same hold rule as the sidebar). The toast
   stack and the tab-drag ghost stay out: notifications never take the keyboard (existing decision). Phase 3.
7. **VoiceOver.** **Recommendation: a separate plan after this one ships** (see below).

## VoiceOver

- **What this plan gives.** A person who uses the keyboard without a screen reader, including people who use Full
  Keyboard Access, can reach and press every control, and can see where the focus is.
- **What it leaves out.** VoiceOver will still not read the stock screens. The pinned GPUI builds an AccessKit tree
  (`vendor/gpui-pre/src/window/a11y.rs`), and gpui-kit accepts `role` on an element
  (`vendor/gpui-kit/crates/shell/src/materialize.rs:3977`). But `gpui.mjs` sends no role, label or state, and the
  focus this plan moves lives in the script DOM, not in GPUI. To VoiceOver, the focused control is invisible.
- **What a follow-up needs.** Map `role`, `aria-label`, `aria-expanded` and `aria-selected` and the element's text
  onto AccessKit nodes in `gpui.mjs`. Report the script's `activeElement` as AccessKit's focus. Handle AccessKit's
  Click action as a press. Whether the pinned GPUI lets an element set a label and an expanded state has not been
  checked. If it does not, the work needs a `PERCH:` patch or a pin move, which needs the owner.

## Risks

- **A key the window used to get.** Tab, Return and Space that a screen did not use went nowhere before. After this,
  they act. Each source's own `preventDefault` still wins. Phase 4's tests cover the chat composer, the Settings
  keyboard recorder and terminal search.
- **Render budget.** A focus move restyles the old and new elements and every `:focus-within` ancestor. A big Review or
  Files tree could then cost more than one frame. Phase 4 measures it, and the order walk uses the last description,
  not a fresh cascade.
- **Keyboard held by mistake.** F6 into the sidebar makes it hold the keyboard. If it never let go, typing would not
  reach the terminal. The existing `holdKeyboard` and blur rules apply unchanged, Escape gives the keyboard back, and
  phase 4 tests that a click on a terminal takes it back.
- **Hidden controls.** Hover-only buttons (`opacity-0`) stay in the order, as in a browser, and show through their
  `focus-visible:opacity-100` styles. Buttons with `visibility: hidden` or `display: none` are skipped.
- **Overlay ring and layout.** The ring is an absolutely positioned child with no listeners, so it neither takes
  presses nor moves the layout. An `overflow: hidden` ancestor clips it, as the web's inset outline expects.

## Rollback

Each phase is its own commit or commits. Reverting phase 3 removes the region keys and the hand-off; Tab then works
only inside a screen that already has the keyboard. Reverting phase 2 removes the ring and nothing else. Reverting
phase 1 removes everything (phases 2-4 depend on it). No data, protocol or settings format changes. A keys.json that
binds `focus.region.next` reports an unknown command after a revert, as any removed command does.
