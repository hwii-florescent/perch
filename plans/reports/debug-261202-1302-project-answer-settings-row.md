# Project answer missing from Settings: investigation

Date: 2026-12-02. Branch `project-answer-missing-from-settings` (fast-forwarded to main `116b9e07`, which has browser phase 10B).

## Result

No bug was found. A Project's answer ("Allow local pages in this Project until Perch quits") reaches Settings > General >
Browser, and none of the suspected events ends it early. It behaves as DECISIONS 2026-12-02 (browser) says.

## Evidence

A live run against a real core and an offscreen native window, both started from a throwaway signed bundle so the
consent link is the app's real one (`crates/perch-native/tests/project_answer_window.rs`). A stand-in `pi`, typed into a
shell of the Project, runs `perch browser open http://127.0.0.1:8123/`. The test clicks the card's Project answer and then
checks the window's Settings feed (`Workspace::local_access`) after each step:

| Step | Settings row | Card asked again |
| --- | --- | --- |
| Right after the answer | listed | n/a |
| The run that asked has ended | listed | n/a |
| A second run of the Project opens a page | listed | no |
| A run opens a page and closes it (`perch browser close`) | listed | no |
| A lead spawns a sub-session that opens a page; the lead runs `perch stop` on it | listed | no |
| Settings > General is opened and scrolled to Browser | draws `settings-browser-local-access-end` (Ask again) | n/a |

The consent link came up once and never dropped (`linked 1, lost 0`). A mutation check confirmed the test can fail: when
the core's `retain_runs` also ended the run's Project answer, the test failed with "after a second run: left []".

## What can end the answer, by the code

- In the core (`crates/perch-core/src/agent_consent.rs`), `Inner::projects` loses an entry only through
  `end_project` (Settings' Ask again), `stop` (the agent bar's Stop, or the `agent.consent.stop` key, sent as
  `agent.consent.revoke`) and `unpin` (the window's consent link closed). `retain_runs` (the run ending, which
  includes `perch stop` via `stop_child` revoking the run's identity) and `forget` (the window's `no_window_grant`) change
  only runs' grants, never `projects`.
- In the window (`crates/perch-native/src/workspace/browser_consent.rs`), `Consent::projects` empties only on Settings,
  Stop, the key, a grants message that no longer lists the Project, a lost consent link (`lost`) or a new connection
  (`server.info`). A `no_window_grant` refusal does not touch it.
- `perch stop` (`server/sub_sessions.rs` `stop_child`) stops the runtime and closes the session's tabs. It sends no consent
  revoke.

## Likely explanations for the owner's observation

1. Plain "Allow local pages" was pressed. It sits right next to the Project answer, its label is a prefix of it, and it
   grants only that run, so the run works the same and Settings shows no row.
2. The window's connection or consent link to the core dropped and came back. By design, that ends the answer on both
   sides. It leaves no log in the installed app, so it cannot be checked after the fact.

## Unresolved

- Whether the installed app's link dropped between the answer and the Settings check. That needs a log line on
  `Update::ConsentLost`, which does not exist today.
