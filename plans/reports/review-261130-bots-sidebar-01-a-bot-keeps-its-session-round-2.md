# Review round 2: a bot keeps its session

`pi` with `gpt-6.2-sol` failed again: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill
at high effort on `main...HEAD` (commits `85c62e5a` and `ed7fdfba`). It ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | Native did not have the sidebar's new rules: `crates/perch-native/mods/sidebar` is tracked and was not exported again. Round 1 rows 4 and 7 were therefore fixed on the web only. | Fixed: `npm run build:mods-runtime`, and its `--check` is now one of the checks. |
| 2 | important | Web: after a bot's exit the pane opened its agent again with a launching open, which a deletion at that moment could turn into a new run. | Fixed: it names the ended process, so the core attaches to that one or refuses. |
| 3 | important | Web: closing a bot also took away a file open in its home. | Fixed: the workspace stays while a file is open in it, with the file on screen. |
| 4 | important | The trash button of a bot's row in the folder list did nothing. | Fixed: a bot's row has none. |
| 5 | important | Web: closing a bot's tab that is not on screen did nothing. | Fixed: a closed bot's tab leaves the strip (`putAway`, kept while the page is open) until it is opened again, as on native. |
| 6 | important | Web: closing a bot that is a Project's last session showed the start screen instead of the open file. | Fixed with 3. |
| 7 | important | Close all chats stopped at a bot's lead. | Fixed: it leaves bots out. |
| 8 | pre-existing | Web: closing the former session of a deleted bot shows a start picker in the bot's old home. | Deferred: it is older than this change and starts nothing by itself. |
| 9 | nit | A folder that holds only bots offered "Close all 0 sessions". | Fixed: not offered. |
| 10 | nit | A bot's exit could attach its pane twice. | Fixed: once for each ended view; the test now gives a new `onClose` with every render, as the app does. |

VERDICT: REQUEST_CHANGES
