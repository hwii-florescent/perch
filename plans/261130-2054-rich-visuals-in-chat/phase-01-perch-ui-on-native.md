# Phase 1: `perch-ui` blocks drawn natively

Status: done, reviewed by Claude code-review at high effort (REQUEST_CHANGES, round 3; its two important findings and one nit fixed after it), 2026-12-01
Post-merge fixes: the pi retro's findings (`plans/reports/review-261201-visuals-p1-pi-retro.md`) fixed on visuals-phase-1-review-fixes, reviewed by Claude code-review at high effort because pi was out of usage (REQUEST_CHANGES, round 3; its findings fixed after it), 2026-12-01

The web draws `perch-ui` blocks; the native chat shows them as code, because its `Markdown` hands the whole message
to the `chat-markdown` engine. This phase draws them natively from the same source as the web, so the native app
matches the web and what `perch guide showing` already promises. No protocol change, no web view.

## Files to touch

- `crates/perch-native/mods-runtime/react/markdown.mjs`: a fence-aware line scan, `uiSegments(text)`, beside
  `edgeMargins`. It lifts each closed ```perch-ui` fence that the web's `parseUi`
  (`packages/web/src/views/nativeChat/uiBlocks.ts`) accepts, and leaves everything else, an invalid block included, in
  the Markdown segment around it (drawn as code, as on the web).
- `crates/perch-native/mods-runtime/react/sdk.mjs`: `Markdown` draws the segments in order: a `chat-markdown` engine
  slot per Markdown segment (keys stable by position) and the web's `PerchUi`
  (`packages/web/src/views/nativeChat/UiBlocksView.tsx`) per block, imported the way `CopyButton` is.
  `edgeMargins` applies to each segment.
- `crates/perch-native/mods-runtime/react/build.mjs`: only if the import mapping needs an entry.
- `crates/perch-native/mods-runtime/react/test/`: a test file for `uiSegments`.
- `crates/perch-native/tests/chat_window.rs`: a case for a message holding blocks.
- `e2e/native-parity/fixtures/chat.json`: a state whose assistant message holds a callout, stats, a table, steps and
  bars.
- `docs/NATIVE-UI-PARITY.md`: the "Inline visuals" row (native draws `perch-ui`; Orca has HTML visuals at
  `c65c4996`, `src/shared/native-chat/visuals/`).

## Steps

1. Write `uiSegments` and its test first: fences in ```` and `~~~`, a fence inside a longer fence, an unclosed fence
   while streaming (stays Markdown until it closes, as the web shows it), invalid JSON, more than 20 objects, two
   blocks in one message, text before and after.
2. Use it in the native `Markdown`. While a message streams, lift only closed fences.
3. Run the chat state in the parity harness. Where the runtime draws a `PerchUi` class differently (bar widths in
   percent, the stats grid), fix it once in the shared source or in the runtime's CSS, never in a fork.
4. Measure the render cost of the largest allowed block (200 rows, 20 columns).

## Validation

- `node --test crates/perch-native/mods-runtime/react/test/<ui-segments test>`: the cases in step 1.
- `cargo test -p perch-native --test chat_window`: a message with a stats block draws the tile's label and value as
  text and no code card for it; a message with an invalid block draws the code card.
- `PERCH_MEASURE=chat cargo test -p perch-native --release --test screen_engine_measure`: a message with the largest
  block renders within the 50 ms script budget.
- `node e2e/native-parity/compare.mjs`: the new chat state matches the web.
- The existing `packages/web/src/views/nativeChat/UiBlocksView.test.tsx` (text only, no HTML or links) still passes.

## Risks

- A 200 by 20 table is 4,000 cells described in QuickJS. If it passes the budget, cap the rows drawn on both clients
  in the shared component, with a line saying how many more there are.
- Several engine slots per message: a text selection cannot cross a block, where the web's can. Accept and note it
  in the parity checklist.
