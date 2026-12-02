# Review round 5: terminal link rule (fallback reviewer)

pi failed again with "Codex error: The usage limit has been reached", so Claude's `code-review` skill ran at high effort on main...HEAD.

| Finding | Severity | Disposition |
| --- | --- | --- |
| Web: a drag that selects inside a link still opens it | important | Fixed: a plain click is ignored while the terminal has a selection (xtermSetup.ts). |
| Web: Shift-click on a link under mouse reporting does nothing | important | Fixed: Shift is no longer the program's click (`linkClickIsProgram`), tested. |
| Native: Shift-click on a link does not open it | nit | Rejected: Shift-click extends the selection in the native terminal, as in xterm; Shift-Cmd-click opens the other place. |
| Native: double-click opens the link twice | nit | Fixed: only a first click arms the link (`click_count == 1`). |
| Native: hover underline stale after the program turns mouse reporting on | nit | Not fixed; it corrects on the next pointer move. |
| Web: Cmd/Ctrl state never reset | nit | Rejected: every mouse report follows a mousedown that sets it. |

No blocker.
