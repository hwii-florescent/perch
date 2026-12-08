The landscape-phone fix is in place, but the top row can exceed 28 px at the minimum desktop sidebar width.

1. **Important — `packages/web/src/stock-ui/sidebar/content.tsx:52`.** In the macOS web client, resize the sidebar to its supported 180 px minimum with enough sessions to show a persistent scrollbar. After reserving space for Search, padding, the plus, the gaps, and the keycap, only about 66 px remains for “New session.” The label measures about 75 px in the macOS system font. It wraps, making the row taller than 28 px and stretching Search out of its square. The class-based unit test and the default-width parity comparison miss this case. Make the contents fit at the minimum width and assert the rendered bounds there.
2. **Nit — `packages/web/src/stock-ui/sidebar/content.test.tsx:61`.** The test passes `compact` directly. If `MobileSwitcher` stopped passing it, Search would shrink to 28 × 28 px on an 844 × 390 phone and this test would still pass. Assert both buttons’ bounds in the existing landscape-phone test.

Search retains its accessible name, focus styling, shortcut tooltip, command, and test ID. Disabling New session leaves Search available. The Bots test distinguishes the empty and populated styles, and the parity entries and native export reflect the source changes.

No security issues found. Neither `protocol.rs` nor `protocol.ts` changed. `git diff --check` and generated JS/JSON syntax checks passed. I did not run the suites or rebuild under the read-only constraint.

VERDICT: REQUEST_CHANGES
