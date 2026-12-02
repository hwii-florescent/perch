# Review round 1: the Bots group

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `188bbfaf`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | A folded bot that is Unknown or Stopped says only "Working" of its jobs. | Fixed: its own word stays, with the jobs' state beside it. |
| 2 | important | A folded terminal lead that has finished hides that its sub-sessions are working, because its own row says no state. | Fixed: the lead's own state counts only where its row says it. |
| 3 | important | Rename in the session menu of a bot's row seems to do nothing, because the row keeps the bot's name. | Rejected: the item is "Rename tab", and the tab strip shows the session's title, so the tab is renamed. The row shows the bot's name by the approved decision. Where the window knows its bots, the row's menu has no Rename. |
| 4 | nit | A project made by a mod's `project.new` stays hidden while Projects is folded. | Rejected: the fold is the person's, and only their own Add project opens it. The folded header's count goes up. |
| 5 | nit | The row of a bot without a session is made again at each update, so its memo never holds. | Fixed: one object per bot. |
| 6 | nit | The refusal in a stopped bot's session names a sidebar menu that the web does not have. | Fixed: it says that menu is in the desktop app. |
| 7 | nit | ARCHITECTURE says only Settings > Bots starts a bot. | Fixed. |

Regressions: `stock-ui/sidebar/bots.test.tsx` (1, 2).

VERDICT: REQUEST_CHANGES
