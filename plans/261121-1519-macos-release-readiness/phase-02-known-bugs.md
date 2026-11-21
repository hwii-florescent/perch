---
phase: 2
title: "Known bugs: narrow Git view, inline comments, dropdown toggle"
status: pending
owner: sonnet sub-session (escalate to opus if the cause spans the diff host and script)
---

# Phase 2: known bugs

Each bug: reproduce, prove the root cause, fix the shared place once, add one regression test,
then commit. Do not fix by symptom.

## 2a. Dropdowns do not close when the trigger is pressed again

- Symptom: in the Git view (and likely everywhere), opening a select and pressing its trigger again
  leaves it open.
- Start: `packages/web/src/components/ui/select.tsx`, `menu.ts`, `submenu.tsx`,
  `packages/web/src/stock-ui/select/main.tsx`, and how the native host opens popovers
  (`crates/perch-native/src/mods/`). Likely cause to prove or reject: an outside-press handler
  closes the popover on pointer down, then the trigger's click reopens it; or the native popover is
  a separate screen, so the trigger never learns it is open.
- Fix in the shared component so every caller gets it. Escape and click-outside keep working.
- Test: `select.test.tsx` (jsdom) plus one native window test that opens and re-presses a trigger.

## 2b. Git/review at narrow width

- Symptom (owner screenshot, about 300 px): the commit hash runs under the
  "Terminal · terminal" chip, the header rows wrap into four rows of controls, diff lines clip at
  the right edge with no visible horizontal scroll.
- Start: `packages/web/src/stock-ui/review/review.tsx` (header and toolbar layout),
  `crates/perch-native/src/diff/` (element and host: horizontal scroll and width).
- Direction: at narrow widths collapse the target/compare/file selectors into fewer rows (for
  example one row with the file picker, the rest behind an overflow), truncate the target chip with
  an ellipsis, never overlap. The diff either wraps (existing wrap toggle) or shows a horizontal
  scrollbar.
- Test: a native window test at 300 px asserting no overlapping header boxes, and a diff scroll
  assertion.

## 2c. Inline review comments move with scroll and look poor

- Symptom: the inline comment composer and cards do not stay on their line while the diff scrolls.
- Start: `review.tsx` around `renderCommentCard` and the composer opened "inside the diff"
  (comment near line 1092), and how `crates/perch-native/src/diff/` places script overlays. Likely
  cause to prove or reject: the composer is positioned from a one-off line offset while the native
  diff scrolls in Rust, so the overlay is not in the scrolled content.
- Fix: the composer and cards become rows in the diff's own scrolled content (as GitHub and Orca
  draw them), so scrolling is native and needs no script per scroll (AGENTS script-budget rule).
- Look: follow `docs/DECISIONS.md` and `components/ui/` (`composer.ts`, `button.ts`); quiet card,
  line-range label, Cancel/Comment buttons aligned to the composer's right edge.
- Test: a native window test that opens a composer, scrolls the diff and asserts it stays on its line.

## Done when

All three are fixed with their tests passing, `npm run build` has re-exported the stock screens,
and the lead has reviewed the commits and reinstalled the native app.
