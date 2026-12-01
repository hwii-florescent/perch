# Browser phase 3 review fixes, review round 3 (fallback)

pi failed again: `Codex error: The usage limit has been reached` (2026-12-01 10:59 UTC). Fallback: Claude's `code-review` skill, high effort, on main...HEAD at 6c72691c. It found no blocker or important finding: "Redaction ... handled every leak case I traced", "Console hook: it runs no Proxy traps", "page_changed recount: the PDF and picture flows are correct", and `browser.pages` stays compatible both ways.

1. Pre-existing: browser_agent.rs:397. A secret inside a percent-encoded address in a value (`next=%2Fcb%3Fcode%3Dabc`) is not redacted.
2. Pre-existing: browser_agent.rs:479. An absolute address swallows the sentence's punctuation after it.
3. Nit: server/browser_agent.rs:273. A window built from main between the phase 3 merge and this branch records pages but names no capability, so the core answers `no_capture` for it.
4. Nit: view.rs:440. The box comparison in `counted_alike` cannot fail now that the second count is over the pictured box; its test case suggests movement detection that does not exist.
5. Nit: browser_agent.rs:441. A path word loses any fragment, `/docs#install` included.
6. Nit: console_hook.js:73. A WebKit without `Error.isError` names every Error `[object]`.
7. Nit: view.rs:422. The second count of a picture does not check the document, so a navigation between the counts goes unseen.

No blocker or important finding (no VERDICT line was given; read as APPROVE).

## Disposition (after round 3; not reviewed again, the gate allows three rounds)

- 2 fixed: punctuation after an absolute address stays outside it (test row added; fails without it).
- 4 and 7 fixed together: the dead box comparison is replaced by a document check, carried in the picture's and PDF's answers, so a page that loaded another document between the counts answers `page_changed` (unit test; fails without it).
- 1 not changed: pre-existing, outside these findings.
- 3 not changed: that window and its core come from the same build; only a core newer than its window can meet it.
- 5 not changed: a fragment may hold a bare token, which is why absolute addresses drop theirs too.
- 6 not changed: no trap-free way to tell an Error exists without `Error.isError`; the guide says so (round 2, item 2).
