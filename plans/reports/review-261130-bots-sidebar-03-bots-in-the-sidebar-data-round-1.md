# Review round 1: bots in the sidebar's data

`pi` failed: "Codex error: The usage limit has been reached". Fallback used: the `code-review` skill at high effort on
`main...HEAD` (commit `2fa24f44`). It read the code and ran no tests.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | A new bot that was just saved still counts as unsaved, because the core keeps it in its own form (`settings-bots/main.tsx`). | Fixed: the page remembers what the editor opened with or last saved, and compares the draft with that. |
| 2 | important | After Save of a kept draft, the bot asked for could open and close again, when the new list came before the answer. | Fixed by the same change: the draft is unsaved until the Save has answered. |
| 3 | pre_existing | A screen can stop or delete a bot without a press through `perch.ask`. | Fixed: both need a press from any screen but Settings, whose answer about the jobs comes back from the confirmation. |
| 4 | nit | An agent chosen for a new bot did not count as a change. | Fixed by the change for 1. |
| 5 | nit | Dragging a bot's job rewrites the tab order while its row stays. | Fixed: no row of the Bots group moves. |
| 6 | nit | "Save or cancel", but the button of a saved bot's draft says Done. | Fixed: it says Cancel while there are unsaved changes. |
| 7 | nit | New bot opened before the agents are listed has no agent. | Fixed: the form waits for them. |
| 8 | nit | `perch.d.ts` for native mods lacks `bots` and `savedBots`. | Fixed. |

Regressions: `settings-bots/main.test.tsx` (1, 2, 4, 6, 7), `mods/perch.rs` (3), `StatusSidebar.test.tsx` (5).

VERDICT: REQUEST_CHANGES
