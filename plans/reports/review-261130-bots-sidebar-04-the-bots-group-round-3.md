# Review round 3: the Bots group

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `f244fe6c`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | The folded Bots header says "Done" or "Working" for a bot whose own row says Stopped or Unknown. | Fixed: such a bot's own session does not count there; its jobs do, and so does a bot that needs you. |
| 2 | pre_existing | A Shift-click range takes sessions that are not between the two rows, because the views that are not shown also list their rows. Rows in a folded section stay selected for the same reason. | Fixed: each view is made only where it is drawn. |
| 3 | nit | A click on a stopped bot leaves an earlier selection in place. | Fixed. |
| 4 | nit | The keyboard cannot reach why Start is refused. | Fixed: the item takes the focus and does nothing. |
| 5 | nit | In By status and In one list, the workspace keys' hints are pushed down by the bots. | Fixed: the bots come after the projects there. |
| 6 | nit | Two doc comments on `MenuItem`, of which one counts. | Fixed. |

Regressions: `stock-ui/sidebar/bots.test.tsx` (1 to 4). This was the last round, so these fixes have had the checks but
no review of their own.

VERDICT: REQUEST_CHANGES
