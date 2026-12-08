# Review round 2: bots in the sidebar's data

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `8f86eb31`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | A kept draft typed back to its saved text for a moment is replaced by the other bot's editor (`settings-bots/main.tsx`). | Fixed: the other bot opens only when the editor is closed by Save, Done or Cancel. |
| 2 | important | Settings opened at a bot shows an older, unchanged draft of it, and Save writes the old values. | Fixed: a draft without changes is replaced by what the core says. |
| 3 | important | A saved bot stays `unknown` after the daemon answers again (`sidebar.rs`). | Fixed: the bots are asked for again when the daemon's health comes back. |
| 4 | pre_existing | A slow Save's answer closes or overwrites what is in the editor by then. | Fixed: the answer is applied to the draft that was sent; what was typed since stays, and Cancel waits for the answer. |
| 5 | nit | A press outside an element (`on_mouse_down_out`) counts as a press in the screen. | Fixed in the shell: only a press on the element holds the gesture. |
| 6 | nit | The same drag past a hidden job gives another order on native than on the web. | Fixed: native moves one tab in the whole strip, as the web does. |
| 7 | nit | A job whose program is a plain terminal has no icon in the native sidebar. | Fixed: the session lookup reads the Bots group too. |

Regressions: `settings-bots/main.test.tsx` (1, 2, 4), `sidebar.rs` (3), `bot_session_window.rs` (5; it fails without the fix),
`navigation.rs` and `navigation.test.ts` (6). 7 is one line and has no test of its own.

VERDICT: REQUEST_CHANGES
