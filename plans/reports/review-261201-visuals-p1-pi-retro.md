# Visuals phase 1, pi review after merge (openai-codex/gpt-6.2-sol, high), run by the lead

The diff reviewed is merge 87fe92b0. Earlier rounds used only the Claude fallback, because pi was out of usage.

1. **important — `packages/web/src/views/nativeChat/uiBlocks.ts:52`.** A bars item with `"value":{"toString":1}` makes `Number(i.value)` throw. The JSON parses, but the exception escapes `parseUi`, so native chat reports a render error instead of showing the malformed block as code.

2. **important — `packages/web/src/views/nativeChat/UiBlocksView.tsx:91`.** A valid 20-column table in a 375 px phone viewport is clipped. The cells need 480 px for horizontal padding alone, and the new `overflow-hidden` wrapper removes the previous way to scroll to the remaining columns. The table test counts DOM cells, so it passes even when those cells are unreadable.

3. **important — `crates/perch-native/mods-runtime/react/markdown.mjs:93`.** An unclosed code fence inside a list item can swallow the next top-level `perch-ui` block. If a list item starts an indented `text` fence and the reply then dedents to a closed `perch-ui` fence, the web ends the list and draws the block. The native scanner keeps the list fence open and leaves the valid block as code.

4. **important — `crates/perch-native/mods-runtime/react/markdown.mjs:90`.** A reply with `See [docs].` before a valid `perch-ui` block and `[docs]: https://example.com` immediately after its closing fence loses the link on native. The web recognizes the definition without a blank line; the native scanner does not carry it across the split.

5. **nit — `crates/perch-native/tests/chat_window.rs:57`.** The window fixture never sets `live: true` on the assistant block and only feeds closed fences. Dropping `streaming` from the stock chat’s `Markdown` call would make native lift a block as soon as its JSON parses, but the window test and the direct scanner test would still pass.

6. **nit — `e2e/native-parity/named-elements.json:3639`.** The parity gate measures the bar row, not the colored fill. A native regression that collapses every fill to zero width would leave the named boxes unchanged and pass the gate; pixel differences are only reported.

VERDICT: REQUEST_CHANGES
