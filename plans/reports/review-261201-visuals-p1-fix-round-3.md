# visuals-p1-fix review, round 3 (Claude code-review skill, high effort, on main...HEAD)

pi was tried first and failed at 11:23 UTC with: `Codex error: The usage limit has been reached`. This round used the first fallback.

The reviewer fuzzed `uiSegments` on this branch and on main against the web's `marked.lexer` (5 seeds of 20,000 messages). With uppercase tags in the pool there were 60 to 75 regressions per seed, almost all uppercase tags; without them 4 to 9. The branch fixes about 2,500 per seed that main got wrong.

1. **important — `markdown.mjs:81`.** An uppercase tag (`<Div>`, `</DIV>`, `<P>`, `<PRE>`) under a paragraph line opened a raw HTML block; marked's paragraph only ends at a lowercase one. `text\n<Div>\n` then a block: web 1, branch 0, main 1.
2. **important — `markdown.mjs:47`.** A tab after a list marker (`-\ttab`) was not read as an item, so a following `</div>` opened an HTML block that held the block.
3. **important — `markdown.mjs:162`.** A list right after indented code or a one-line declaration was not tracked, because those lines did not count as block ends.
4. **important — `markdown.mjs:79`.** Processing instructions, declarations and CDATA were not read as raw HTML blocks.
5. **nit — `UiBlocksView.tsx:99`.** Every table block became a tab stop with no role or name.

VERDICT: REQUEST_CHANGES

## What was done after it (not reviewed again: 3 rounds is the limit)

All five are fixed in the commit after this report. Only lowercase tags end a paragraph. A tab after a marker counts as 3 spaces, as in `marked`. Indented code and HTML kinds 3 to 5 end where `marked` ends them. The table block is a region named by its caption (or "Table"). Each failure scenario is a case in the test that compares with `marked`, and the random test's pool now has uppercase tags, tab markers, declarations, `<?` and CDATA; both fail on the commit before. Fuzzing 5 seeds of 20,000 messages with those lines found 4 to 7 regressions against main per seed (about 1 in 4,000, each an empty list item with deeper lines before an HTML line), against about 6,000 fixed. That ceiling is noted in `uiSegments`'s header.
