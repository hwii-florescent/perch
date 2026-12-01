# Review round 2: visuals-p1

Reviewer: Claude `code-review` skill at high effort, on `main...HEAD` after merging main (3fbd2338). pi was not retried: it failed at 06:50 UTC with "Codex error: The usage limit has been reached".

Verdict: REQUEST_CHANGES (2 important, 5 nits).

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | important | `DEFINITION` matched any `[label]: text` line, so a paragraph like `[Note]: the numbers are estimates.` was copied into other runs and drawn there; a run also got its own definitions twice. | Fixed: only a valid one-line definition (destination, optional quoted title) is carried, and only to runs that do not hold it. |
| 2 | important | The element budget did not charge headers, captions, titles or callouts, so "at most 400 elements" was not true. | Fixed: `uiShown` charges each block's fixed elements and its items; a block that does not fit is left out with the ones after it, under a "N more blocks not shown" line. |
| 3 | nit | While streaming, the first run's engine document is recreated when a fence closes. | Declined: keeping one slot would add a wrapper to every message; it happens once per block, while streaming. |
| 4 | nit | Wide tables wrap on the web instead of scrolling sideways. | Declined: the flex layout is the one both clients draw; cells wrap rather than overlap since round 1. |
| 5 | nit | Columns past the 20th are dropped silently. | Fixed: "N more columns not shown". |
| 6 | nit | The "more rows" line was a child of `role=table`. | Fixed: the lines sit under the table, outside it. |
| 7 | nit | The ink scan in `chat_window` could index past the picture. | Fixed: clamped to the picture. |
