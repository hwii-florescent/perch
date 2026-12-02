# Review round 2: docs and whole-flow check

Reviewer: `pi` on `main...HEAD` (commit `cbdad0fc`). It read the code and the pictures and ran no builds or suites.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | blocker | Acceptance 6 asks for folding by keyboard, and the native window has none (same as round 1). | Open, for the lead and the owner, as in round 1: Tab reaches the buttons of no native stock screen, which is older than this work and belongs to the screen engine. It is in `docs/NATIVE.md` and in the phase's record as not met. |
| 2 | important | A title set by the last output of an agent that ended can start a turn after the exit and make it work again. | Fixed: `signal()` in `agent_fleet.rs` ignores any output or turn start of an agent that exited. The test now sends a turn start before the exit's output. |
| 3 | important | The retry of a started bot's tab is spent before the core is found. | Fixed: it is spent only when the restart was submitted. |
| 4 | important | In By status a long reason is cut off and the tooltip gives the folder, not the reason. | Fixed: the tooltip is the reason, then the folder; `bots.test.tsx` asserts it. |
| 5 | important | The walk used a fake source and no schedule, and the native suite has no all-green run on the final commit. | Recorded as in round 1 (the phase names the tests that cover the schedule and the source). The whole native suite is re-run on the final commit; its result is in the phase file. |
| 6 | nit | The decision says the bot "runs on" after its agent ends. | Fixed: it says so only after a closed tab; Stop is explicit. |

Regressions: `agent_fleet` test `output_that_arrives_after_the_exit_does_not_make_the_agent_work_again` (2), `bot_session_window` (3), `bots.test.tsx` (4).

VERDICT: REQUEST_CHANGES
