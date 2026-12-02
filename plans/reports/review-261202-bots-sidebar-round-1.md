# Review of the bots sidebar plan, round 1

Reviewer: the `code-review` skill at high effort on `main...HEAD` (commit `7dcdbe24`), the first fallback of the review
gate. It ran in its own context and read the code of `main` at `1eb73eaa`. One round, as asked. The reviewer gave no verdict line; five
important findings amount to a request for changes. Each was checked again in the code before the plan changed. All
eight hold and are fixed. The fixes were not reviewed again.

| # | Severity | Finding | Checked in | Fix |
| --- | --- | --- | --- | --- |
| 1 | important | A stopped bot's held replies and cards could not be answered: every answer needs an input lease, and a stopped lead gives none. Its Needs you could be cleared only by starting it. | `server/inbound.rs` `act`, `server/suggestions.rs` `handle_act`, `server/terminal.rs` | Phase 2 steps 5 and 6: no lease for the actions that type nothing while the bot is confirmed stopped, with tests |
| 2 | important | The count depended on the lead's current run, which changes without an announcement (`observe_run_boundary`). | `db/agent_runs.rs`, `server/native_ui.rs` | Phase 2 counts pending cards of every run, so a run change cannot alter it |
| 3 | important | The chip counts cards of every run and the row would have counted the current run only. | `server/suggestions.rs` `cards`, native `workspace/suggestions.rs` `pending` | The same change: both use `suggestions_of` |
| 4 | important | Opening a bot's settings from the sidebar could replace unsaved edits to another bot. | `settings-bots/main.tsx`, one `settings:bots:draft` | Phase 3 step 4: a kept draft is never replaced, and the page says so |
| 5 | important | A refusal note that failed to send is a `bot_posts` row, so a stranger could put a bot in Needs you. | `server/bot_engine.rs` (`kind: "refusal"`) | Phase 2 leaves out `refusal` posts, with a test |
| 6 | nit | Bots without a session vanished while the core was away. | phase 3 step 2 | Names stay; only the state is left out |
| 7 | nit | "If no" of owner decision 1 named the wrong phase. | `plan.md` | Phase 2 drops out |
| 8 | nit | Acceptance 2 promised a resumed conversation that some agents do not get by decision. | `server/bots.rs` `rereads_on_resume` | The criterion says when |

VERDICT (as recorded by the plan's author from the findings): REQUEST_CHANGES, all findings fixed.
