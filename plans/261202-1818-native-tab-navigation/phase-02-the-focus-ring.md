---
phase: 2
title: "The focus ring"
status: pending
priority: P2
effort: "0.5-1d"
dependencies: [1]
---

# Phase 2: The focus ring

Status: done, reviewed by claude opus via claude -p (pi's codex model hit its usage limit after round 1 FAIL; rounds 2 and 3 PASS), 2026-12-03

## Goal

The engine draws CSS `outline`, so the web's focus ring shows natively from the same stylesheet: a 2px accent ring
inside the box of every focused button-like control (`packages/web/src/styles/base.css:76-79`), and the outlines that
screens set with `focus-visible:[outline...]` utilities. Owner decision 2 (recommended: the web's look).

## Context (read first)

- `crates/perch-native/mods-runtime/react/describe.mjs`: `engineStyles` / `reportDeclarations`. Today outline is
  only reported as unsupported, "no outline in the engine (no focus ring)" (line 494). Border colours are encoded with
  theme tokens (`colorOut`, `encode`, lines 347-361 and 441).
- `crates/perch-native/mods-runtime/react/css.mjs`: the `outline` shorthand is parsed (line 399), and
  `outline-style: none` zeroes the width (line 1058).
- `crates/perch-native/mods-runtime/react/gpui.mjs`: `toGpui` builds each node's element; children are appended with
  `el.child(...)`; `retainKey` / `kit.reuse` keep unchanged subtrees (lines 214-290). Ids: a node the parity table
  names gets that name, the rest `~<id>`. Tests that read named elements skip the `~` ones (header, lines 13-18).
- `:focus-visible` is already matched from the element's state (`css.mjs:921`). After phase 1, a key's focus is
  visible and a press's is not.

## Files

- Modify `crates/perch-native/mods-runtime/react/describe.mjs`: emit `outline` on the node and drop the
  "unsupported" report for a drawable outline.
- Modify `crates/perch-native/mods-runtime/react/gpui.mjs`: draw it.
- Modify `crates/perch-native/mods-runtime/react/test/gpui.test.mjs` and `.../test/css.test.mjs` (or a new
  `test/outline.test.mjs`).
- Do not touch `packages/web/src/styles/*`.
- Regenerated: run `npm run build:mods-runtime` after the changes and before the tests, and commit what it writes
  under `crates/perch-native/mods/`. `node crates/perch-native/mods-runtime/react/build.mjs --check` must pass.

## Steps

1. **Describe.** In `engineStyles`, when the computed `outline-style` is not `none` and `outline-width` is more than
   0, set `extra.outline = { w, offset, color }`. Here `w` and `offset` are in px, and `color` is `colorOut(outline-color)`
   encoded as `border_color` is, so a theme's `--accent` follows the theme through `tokens`. `currentcolor` resolves
   to the element's text colour. Supported styles are `solid`, plus `auto` drawn as `solid`. Report
   `dashed`/`dotted`/`double` as "approximated: drawn solid". Keep the existing report for anything else.
2. **Radius.** Take the element's `border-radius` (the four `rounded_*` values already in `style`). The ring's radius
   is that radius plus `offset + w`, but never below 0, as browsers draw it.
3. **Draw.** In `toGpui`, after the node's own children, if `node.outline` is set, append one more child:
   `kit.div().absolute()` with `top/right/bottom/left = -(offset + w)` px, `border(w)` with `border_color`, the
   radius from step 2, no background and no listeners. With an offset of -2px and a width of 2px the inset is 0, and
   the ring sits inside the box, as the web's does. A node with no children of its own (an icon button) gets the same
   overlay. Do not give it an id unless `gpui_shell::probing()` is on (`files.probing`, or the flag `toGpui` already
   reads). Then name it `focus-ring:<data-testid or element id>` so phase 4's window test can see which element
   has the ring.
4. **Kept frames.** Make `retainKey` (or what it hashes) include `node.outline`, so a subtree kept from the last
   frame cannot keep a ring that has gone or miss a new one. Add a test that fails without this.
5. **Hover budget.** The ring is part of the description, so it changes only when the focus does. Pointer moves run
   no script, as before.

## Tests

- `describe` of a `<button>` with `state.focus = true` (and `pointerFocus` false) under the real sheet (`loadSidebar`)
  gives `outline: { w: 2, offset: -2, color: <accent token> }`. With `pointerFocus` true, it gives no outline. A
  `focus:outline-none` field gives none.
- `toGpui` with a fake `kit` (the existing `gpui.test.mjs` pattern) appends exactly one absolute child with
  `border(2)` and insets of 0. A second render with the focus moved draws the ring on the new element only, including
  through `kit.reuse`.
- The visual parity gate, from the repository root, with fresh outputs: `rm -rf e2e/artifacts-native-parity/web
  e2e/artifacts-native-parity/native`, `(cd e2e && npx playwright test -c native-parity/playwright.config.ts)`,
  `cargo test -p perch-native --test mods_sidebar --test mods_chrome_capture --test mods_floating_gate`, then
  `node e2e/native-parity/compare.mjs --web-dir e2e/artifacts-native-parity/web --native-dir
  e2e/artifacts-native-parity/native --out e2e/artifacts-native-parity/report`. No new failure: at rest nothing has
  the focus, so nothing changes.

## Acceptance

- `npm run build:mods-runtime`, then `npm run test:mods-runtime`, pass.
- `cargo test -p perch-native --test mods_render --test mods_responsive --test mods_chrome_capture` pass, with no new
  script renders on hover.
- The describe report for the sidebar no longer lists `outline` as unsupported.

## Risks

- An ancestor with `overflow: hidden` clips a ring drawn outside its child's box. The web's inset ring (-2px) avoids
  this on purpose (`base.css:68`). Rings with a positive offset may be clipped, as on the web.
- The ring is a positioned child, so a source `:last-child` selector would not see it: it is never in the script DOM,
  only in the GPUI tree.
