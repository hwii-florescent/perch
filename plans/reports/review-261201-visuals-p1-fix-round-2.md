# visuals-p1-fix review, round 2 (Claude code-review skill, high effort, on main...HEAD)

pi was tried first and failed at 11:08 UTC with: `Codex error: The usage limit has been reached`. This round used the first fallback.

The reviewer compared `uiSegments` with the web's `marked.lexer`, on this branch and on main, over 3 seeds of 20,000 random messages. About 0.5% of messages were regressions (the branch disagreed with marked where main agreed), and the branch fixed about 22% that main got wrong.

1. **important — `markdown.mjs:72`.** An HTML start indented 1 to 3 spaces right under a paragraph line opened a raw HTML block, which marked does not do. Example: `Title\n  <div>\n` then a block: web 1, branch 0, main 1.
2. **important — `markdown.mjs:56`.** A `>` line less indented than a list item did not end the item natively, but marked ends it there.
3. **important — `markdown.mjs:148`.** An empty list item (`-`, `1.`) stayed open; marked ends it at the next less indented line, or after one blank line.
4. **important — `markdown.mjs:72`.** `text\n<!--\n---` is a setext heading in marked, not a paragraph that HTML ends.
5. **pre_existing — `markdown.mjs:135`.** The line after a raw HTML block's closing line (`</pre>`, `-->`) did not start a block: a list item or a definition there was missed.
6. **nit — `markdown.mjs:57`.** `endsItem` built a new RegExp per call, which is costly in QuickJS on every streamed update.
7. **nit — `UiBlocksView.tsx:98`.** The scrolling table block could not be reached by keyboard.
8. **nit — `docs/NATIVE-UI-PARITY.md:108`.** The doc said each column is at least about 8 characters wide; 8 is the cap of the least width, not its floor.

VERDICT: REQUEST_CHANGES

## What was done

All eight are fixed in the commit after this report. Each of the reviewer's messages is now a case in the test that compares with marked, and so are the definition after a comment and the table's focus. Fuzzing 3 seeds of 20,000 random messages afterwards found 5 to 7 regressions against main per seed (about 0.03%; each mixes an empty item with quoted fences and stray closing tags), against about 5,200 fixed.
