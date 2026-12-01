# Review round 3: visuals-p1

Reviewer: Claude `code-review` skill at high effort, on `main...HEAD` (pi: "Codex error: The usage limit has been reached", 2026-12-01 06:50 UTC).

Verdict: REQUEST_CHANGES (2 important, 3 nits). This was the last of the three rounds; the findings that held were fixed after it and checked, not reviewed again.

| # | Severity | Finding | Disposition |
|---|---|---|---|
| 1 | important | Link definitions were appended to a run that ends inside an open code fence (streaming, or unclosed), and drawn as code. | Fixed: a run that ends in an open fence gets no definitions. |
| 2 | important | Any number of fences each drew a box, a line and a Markdown slot between them, outside the budget. | Fixed: a message draws at most 20 fences as blocks (`MAX_UI_FENCES`) on both clients; a later one shows as code. |
| 3 | nit | A definition line in the middle of a paragraph was carried; duplicates were found by text. | Fixed: a definition counts only at the start, after a blank line or after another definition; a run's own definitions are found by line. One in a raw HTML block is still carried (noted in the code). |
| 4 | nit | The cap hides content on the web too. | Declined: the phase asks for the cap on both clients in the shared component. |
| 5 | nit | The first run's slot is recreated (a possible one-frame blank) when a fence closes while streaming. | Declined, as in round 2: a stable slot needs a wrapper on every message or a different key lifetime. |
