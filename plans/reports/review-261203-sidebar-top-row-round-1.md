The branch needs changes before merge: the top-row buttons fall below 44 px in a supported phone layout, and Search loses its keyboard-visible shortcut hint.

1. **Important — `packages/web/src/stock-ui/sidebar/content.tsx:59`.** Rotate a touch phone to an 844 × 390 viewport and open the switcher. Perch still uses the phone layout, but the `min-[701px]` rules make Search 28 × 28 px and New session 28 px tall. Use the switcher’s `compact` state to keep both targets at least 44 px, regardless of viewport width.
2. **Important — `packages/web/src/stock-ui/sidebar/content.tsx:61`.** Tab to Search sessions in the web sidebar without moving the pointer. The button is focusable and has an accessible name, but its `title` tooltip does not appear on keyboard focus. Previously, focusing Search revealed its shortcut keycap. Make the tooltip available on focus as well as hover.
3. **Important — `packages/web/src/stock-ui/sidebar/content.test.tsx:63`.** Restoring `flex-col` on the wrapper would put the buttons back on separate rows without failing this test: they would still be adjacent siblings with the same class tokens. The test also passes if the magnifier is removed. Assert the icon and check rendered bounds at desktop width and in the landscape phone switcher.

The Bots `+` uses the always-visible style when empty and the existing hover style when populated; its test distinguishes those states. New session retains its disabled guard without disabling Search. The parity entries and generated native export are present. No security issues found, and neither `protocol.rs` nor `protocol.ts` changed. `git diff --check` and generated JS/JSON syntax checks passed. I did not run the test suite or rebuild under the read-only constraint.

VERDICT: REQUEST_CHANGES
