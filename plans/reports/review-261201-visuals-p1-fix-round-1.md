# visuals-p1-fix review, round 1 (Claude code-review skill, high effort, on main...HEAD)

pi was tried first and failed at 10:55 UTC with: `Codex error: The usage limit has been reached`. This round used the first fallback.

The reviewer checked each finding by running the message through the web's `marked.lexer` and through `uiSegments`, on this branch and on main. The ui-segments node tests (13), the nativeChat vitest suite (37) and `build.mjs --check` passed.

1. **important — `crates/perch-native/mods-runtime/react/markdown.mjs:109`.** A marker line that cannot start a list after a paragraph (`2. this`, an empty `-`) is tracked as a list item. An unclosed fence under it then ends early, and a perch-ui fence after it is lifted. Example: `I like\n2. this\n   \`\`\`text\n   foo\n` and a block: web 0 blocks, branch 1, main 0. Regression.
2. **important — `markdown.mjs:50`.** `ENDS_ITEM` ends an item at any line starting with `<`; marked only at an HTML start (`<tag…>`, `<!--`). A code line `<= 5 ms` or `<3` less indented than the item ends its fence early, and the item's closing fence then holds the block as code. Web 1, branch 0, main 1. Regression.
3. **important — `markdown.mjs:113`.** List markers inside a raw HTML block are tracked as items. `<div>\n- a\n  \`\`\`text\n  x\n</div>\n` and a block: web 0, branch 1, main 0. Regression.
4. **pre_existing — `markdown.mjs:104`.** marked ends an item at a less indented line starting with any `#`, and when the line before was a heading or rule. `1. Build:\n   \`\`\`c\n   int x;\n#include <stdio.h>\n   \`\`\`\n` and a block: web 0, native 1 on the branch and on main.
5. **nit — `packages/web/src/views/nativeChat/uiBlocks.ts:24`.** A bar value `true` or `[3]` drew as 1 or 3 before and now draws as 0; only the values that throw needed catching.

VERDICT: REQUEST_CHANGES
