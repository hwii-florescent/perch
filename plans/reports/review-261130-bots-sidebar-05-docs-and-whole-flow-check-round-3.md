# Review round 3: docs and whole-flow check

Reviewer: `pi` on `main...HEAD` (commit `7c9cc507`). It read the code and ran no builds or suites.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | important | The first idle title of a short-lived bot, read after its exit, takes the direct `transition` to Idle and bypasses the guard in `signal()`, so the tab can miss the confirmed exit. | Fixed: the output reader uses `transition_while_running`, which changes nothing once the process has exited. `agent_fleet`'s late-output test asserts it. |
| 2 | important | The walk skipped Chat in Perch and the schedule, and Retry in native Chat is not exercised end to end. | Open, as recorded in rounds 1 and 2: the walk used the fake source and no schedule, and Retry was pressed in Terminal; the native window test exercises Dismiss and the Chat component test uses a callback. Not fixed in this phase. |

The keyboard folding of the native sidebar was not repeated, as the prompt said it is a recorded open item.

Regressions: `output_that_arrives_after_the_exit_does_not_make_the_agent_work_again` (1).

VERDICT: REQUEST_CHANGES
