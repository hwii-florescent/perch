# Review round 3: what waits for the person

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `aaa2833c`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | A session made for a Start whose launch fails is listed nowhere, so the bot's item points at a row no client has (`server/bots.rs`). | Fixed: it is listed as soon as it is the bot's. Regression in `a_lead_replaced_after_an_agent_change_leaves_no_launch_copy`. |
| 2 | important | Web Terminal: the dialog opens by itself when the next reply or job arrives, because `open` outlives the last answer (`TerminalSuggestions.tsx`). | Fixed, with a regression in its test. |
| 3 | important | Native Terminal: a short loss of the connection closes the open dialog and loses the reply being edited (`workspace/suggestions.rs`). | Fixed: what was known stays until it is asked for again. Regression in `bot_session_window`. |
| 4 | important | A dismissed reply that may have been sent reads "not sent: dismissed" (`BotPosts.tsx`). | Fixed: it reads "Reply to … dismissed". |
| 5 | pre-existing | After a bot starts in a new session, clients keep showing the old one as the bot's. | Fixed: the old session is listed again as an ordinary one. Same regression as 1. |
| 6 | nit | Native: if `inbound.get` fails while `suggestions.get` succeeds, the chip waits for the next change or reconnect. | Left: both are answered by the core on this computer over one connection, and a lost connection asks for both again. |
| 7 | nit | `docs/ARCHITECTURE.md` states the old lease rule and not the bot's event. | Fixed. |

The fixes were made after this last round and have the checks of the phase, not another review.

VERDICT: REQUEST_CHANGES
