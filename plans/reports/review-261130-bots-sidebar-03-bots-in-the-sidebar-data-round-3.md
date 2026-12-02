# Review round 3: bots in the sidebar's data

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `3094f22a`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | Round 2's question after the daemon's recovery is never asked: the client takes the health after every message (`sidebar.rs`). | Fixed: every health message asks, and the core sends one only when the health changes or at connect. |
| 2 | important | A slow first Save of one new bot can give its id to another new bot's draft (`settings-bots/main.tsx`). | Fixed with 4: no other new bot is started while a Save is out. |
| 3 | important | While the daemon gives no answer, the bots keep their last state. | Fixed with 1: the core then answers `unknown`. |
| 4 | pre_existing | Leaving the page while a new bot's Save is out, then Save again, makes two bots. | Fixed: that a Save is out is kept with the draft, so Save and Cancel stay disabled until it answers. |
| 5 | nit | A lost and returned connection replaces an editor that says "Press Done to open X". | Fixed: once held back, the other bot opens only when the editor is closed. |
| 6 | nit | Mixed-case names are in another order on native than on the web. | Fixed: both native lists ignore case. |
| 7 | nit | A bot's job on screen also lights the Project's row when the Project lists no session. | Fixed: that row does not stand in for a row of the Bots group. |

Regressions: `sidebar.rs` (1, 3), `settings-bots/main.test.tsx` (2, 4, 5), `navigation.rs` (6), `StatusSidebar.test.tsx` (7; it fails
without the fix).

This was the last of three rounds, so these fixes have had no review of their own.

Left open: on the web, a Save whose answer comes after its page was left is not seen (the page that asked takes the
answer), so a new bot's draft kept from it has no id. Native takes the answer. This is older than this work.

VERDICT: REQUEST_CHANGES
