**Important — `packages/web/src/stock-ui/sidebar/content.tsx:59`.** On an 844 × 390 touch phone, opening the switcher gives Search a 28 × 28 px target instead of the required 44 × 44 px. `packages/web/src/responsive.ts:18` keeps short, touch-only screens in phone mode even above 700 px. Main already used the 28 px height at that width, but Search was full-width; the 28 px width is new. Keep both buttons at least 44 px in `compact` mode and assert their rendered bounds in the landscape switcher. The current unit test checks class names, and desktop parity checks that web and native agree, not that phone targets meet the minimum.

**Nit — `packages/web/src/stock-ui/sidebar/content.test.tsx:72`.** The tooltip test would still pass if it displayed the alternate Navigator shortcut instead of `shortcutLabel("global.navigator")`. Assert the exact title to catch that regression.

The desktop row otherwise meets the decision: New session keeps its plus, label, and hover/focus keycap; compact mode omits that keycap; and disabling New session leaves Search available. Search retains its accessible name, focus styling, command, and test ID. Its `title` follows the sidebar’s tooltip convention. The Bots test distinguishes the empty and populated styles, and the parity entries and generated native export reflect the source changes.

No security issues found. Neither `protocol.rs` nor `protocol.ts` changed. `git diff --check` and generated JS/JSON checks passed. I did not run the suites or rebuild under the read-only constraint.

VERDICT: REQUEST_CHANGES
