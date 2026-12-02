# Review round 1: a bot keeps its session

`pi` with `gpt-6.2-sol` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at
high effort on `main...HEAD` (commit `85c62e5a`). It ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | Web: closing a bot's tab left its tab in the strip and a start picker for the bot's home, where the core refuses sessions (`closeGuard.ts`). | Fixed: `dismissBot` leaves the bot's home for the app's home screen, or goes to a neighbouring tab. |
| 2 | important | Web: a bot in a pane that is not the active session became a blank pane when its agent ended (`AgentPane.tsx`). | Fixed: it leaves its split; a pane that stays (a layout's, a peek's) attaches afresh and offers Retry. |
| 3 | important | Native: a bot's tab stayed in its own strip when its agent ended while another workspace was on screen (`put_away`). | Rejected: `sync_strips` runs on every change and on entering a workspace, and drops a tab in `put_away` from parked strips too (`away`). A new step of `bot_session_window` stops the bot while another workspace is on screen and passes without any fix. |
| 4 | important | Web and native: Close all sessions stopped at a bot's lead, because `session.close` now refuses it (`overview.tsx`, `folders.tsx`). | Fixed: bulk closes leave bots out. |
| 5 | pre-existing | Web: a bot stopped and started while its terminal was off screen opened as a frozen terminal. | Fixed: a parked terminal of a bot is dropped when its process exits. |
| 6 | nit | The refusal said to stop or delete the bot, and neither removes the session; docs said the session "goes only with its bot". | Fixed: the texts say that a bot keeps its session and that Stop ends its agent. |
| 7 | nit | The bulk-close question counted bots as agents that stop. | Fixed: a bot cannot be part of a selection. |
| 8 | nit | Native's command list and the SDK did not say that `session.close` refuses a bot's session. | Fixed. |

VERDICT: REQUEST_CHANGES
