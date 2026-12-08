# Review round 1: docs and whole-flow check

Reviewer: `pi` on `main...HEAD` (commit `feb05a4a`). It read the code and the pictures and ran no builds or suites.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | blocker | Acceptance 6 asks for folding by keyboard, and the native window has none. | Open, for the lead and the owner. Tab moves between the buttons of no native stock screen, which is older than this work and belongs to the screen engine, not to three headers. The owner's decision asks for folding "from their header" and does not name the keyboard; the plan's acceptance does. It is in `docs/NATIVE.md` and in the phase's record as not met. |
| 2 | important | The automatic attach uses an open that can start an agent, so one on its way when the bot is deleted could start the agent Delete just stopped. | Rejected on evidence: the core refuses it ("persisted terminal process is no longer available"), also the second time in a row, and nothing is started. An attach-only variant was built and compared; it changed nothing. The case is now in `bot_session_window`. |
| 3 | important | A refusal that arrives after the sidebar heard of the start is never tried again. | Fixed: each start is tried once, whichever comes first. The test holds the refusal back until after the start. |
| 4 | important | The walk pressed Retry and Dismiss in Terminal and Post in Chat, not each in both, and does not say whether a schedule was set. | Recorded: the phase names the tests that cover the other pairings, and says the walk used the fake source and no schedule, and why. |
| 5 | important | The parity captures and the render numbers are not tied to the final code, and the checks' outcomes are not recorded. | Done again on the final screens; the outcomes are in the phase file. |
| 6 | nit | ARCHITECTURE says every session row's menu has Close. | Fixed. |

Regressions: `tests/bot_session_window.rs` (2, 3).

VERDICT: REQUEST_CHANGES
