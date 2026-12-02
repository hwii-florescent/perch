# Review round 2: the Bots group

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `b7e4f6fe`). It ran 8 of the web test files (213 tests pass) and no Rust, e2e or parity suite.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | A folded bot that is Stopped or Unknown still hides that its jobs are working when its own session has an unread answer. | Fixed: a lead's own state counts only where its row says it, and a bot's row that says Stopped or Unknown does not. |
| 2 | nit | The tooltip of a bot with a source problem or an unknown state leaves out its name, which the row may cut. | Fixed: the name comes first. |
| 3 | nit | "In the desktop app" is also the Tauri app, whose sidebar has no bot menu. | Fixed: the refusal says the sidebar's menu "where that has one", and ARCHITECTURE names the native client. |
| 4 | nit | Folding Projects hides a worktree that is being made or that failed. | Fixed: those rows stay under the folded header. |

Regressions: `stock-ui/sidebar/bots.test.tsx` (1, 2, 4).

VERDICT: REQUEST_CHANGES
