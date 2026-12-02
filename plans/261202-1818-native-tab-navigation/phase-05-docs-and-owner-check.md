---
phase: 5
title: "Docs and the owner's check"
status: pending
priority: P2
effort: "0.5d"
dependencies: [4]
---

# Phase 5: Docs and the owner's check

## Goal

Record the contract and the owner's answers where agents and people look. Then hand the owner a short check on the real
app, because a person's pass on a lit screen is required before UI work is called done (`docs/DECISIONS.md`).

## Files

- `docs/DECISIONS.md`: a dated entry, "Keyboard navigation in native stock screens", with the owner's answers to
  decisions 1-7 as given (not as recommended, if they differ).
- `docs/NATIVE.md`: a "Keyboard focus" section with the contract. Focus lives in each screen's script DOM; Tab follows
  the web's order (WebKit Option-Tab); a key's focus shows the web's `:focus-visible` ring and a click's does not;
  Return and Space press; F6 and Shift-F6 move between parts of the window in their order; Tab past an in-flow
  screen's end continues; modal screens wrap; Escape returns the keyboard; terminals, the editor and browser pages
  keep Tab; a click never moves the keyboard. Add the `focus.region.*` keys to the "Kept on this device" or keys
  text only if `keys.json` docs list commands. Remove "no focus ring" wherever NATIVE.md or the parity notes list it.
- `crates/perch-native/AGENTS.md`: one line in "Hard rules" or the Keys row: "Tab, Return and Space are the runtime's
  default actions (`renderer.mjs` `key`); a stock screen changes them only through its own `preventDefault`."
- `docs/TESTING.md` "Native client": add `keyboard_nav_window`, `tab_press` and the `tabOrder` parity gate.
- `docs/MOD-SDK.md`: a user mod's screen gets Tab, the ring and Return/Space from the runtime. Name the two new
  commands where window commands are listed.
- `docs/ROADMAP.md`: add VoiceOver (decision 7) as the follow-up. Mark keyboard navigation for native as done only
  after the owner's pass in step 3 is recorded; until then it reads "built, waiting for the owner's check".

## Steps

1. Write the docs above. Check each claim against the code as merged (file and line), and keep them short.
2. Run `npm run build` and `npm test` (no web source changed, but the export check runs), `cargo fmt --check`,
   `cargo clippy --workspace --all-targets`, `cargo test -p perch-native` and `npm run test:mods-runtime`.
3. Do not reinstall the app or run it yourself. After review, the lead rebuilds and relaunches `/Applications/perch.app`
   with `PERCH_SKIP_RELAY=1` (root `AGENTS.md`, `docs/NATIVE.md`); that installer opens the app without taking
   focus. The owner then runs this check by hand, and the lead records the result in `docs/ROADMAP.md` and this plan:
   - With a terminal focused, press F6 until the sidebar's first control shows the accent ring (the order is drawer,
     status bar, sidebar; Shift-F6 goes the other way).
   - Press Tab until "Bots" has the ring, then Return. Bots folds. Press Space, and it unfolds. Do the same for
     Projects and Quickchat.
   - Keep pressing Tab. The focus moves on to the tab strip and the pane header. In the terminal, Tab completes in the
     shell again.
   - Press Cmd-, to open Settings, Tab around (it wraps), and flip a switch with Space. Escape closes Settings.
   - Click a sidebar button. Typing still goes to the terminal, and no ring shows.
   - Open a browser tab on a page with links and click into the page. Tab moves between the page's links. F6 leaves
     the page (the next part shows its ring), and Shift-F6 comes back through the toolbar to the page, where Tab
     works again.

## Acceptance

- Every check in step 2 passes. Docs make no claim the code does not back.
- The plan stays "built, waiting for the owner's check" until the owner's pass is recorded.
- The plan's acceptance items 1-6 are each named with the test that proves them in the phase report.
