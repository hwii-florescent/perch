# Project answer missing from Settings: investigation

Date: 2026-12-02. Branch `project-answer-missing-from-settings` (fast-forwarded to main `116b9e07`, which has browser phase 10B).

## Result

None of the suspected events ends a Project's answer ("Allow local pages in this Project until Perch quits"). It reaches
Settings > General > Browser and lasts as DECISIONS 2026-12-02 (browser) says through the run ending, a new run, a closed
page, `Consents::forget` / `no_window_grant`, and `perch stop` of a sub-session.

The review found one real, narrow race that can produce the owner's symptom with no restart, and it is fixed. The core
built a grants message under the table's lock and broadcast it after releasing the lock. A message built just before a
Project answer (for example the 2 s sweep after any run ended) could reach the window after the answer's own message.
The window then ends a confirmed Project answer that the grants no longer list, while the core keeps it. Later messages
never bring it back. `Consents::publish` now sends every consent message under the lock and rebuilds each grants message
at send time, so the last grants a window hears is always the table as it stands. The core test
`a_grants_message_taken_before_a_projects_answer_never_reaches_a_window_after_it` fails without the fix (`left: Some([])`).
The race window is microseconds wide, so it is not likely to be what the owner hit.

The second review found the same ordering problem on a link that falls behind its queue (or starts watching with older
messages queued): the core sent a fresh snapshot, then the queued older grants after it. `Consents::resync` now drains
that queue under the same lock as the snapshot, drops queued grants and cards (the snapshot repeats them), and keeps
cards closing and agents' activity, sent first. `a_resync_drops_grants_still_queued_so_the_snapshot_is_the_last_a_window_hears`
fails without it.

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
| A new run after that stop opens a page | listed | no (the core still holds the answer) |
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

1. Plain "Allow local pages" was pressed (most likely). It sits right next to the Project answer, its label is a prefix of it, and it
   grants only that run, so the run works the same and Settings shows no row.
2. The grants-ordering race above (fixed here), if another consent change landed in the same instant.
3. The window's connection or consent link to the core dropped and came back. By design, that ends the answer on both
   sides. It leaves no log in the installed app, so it cannot be checked after the fact.

## Review

- Round 1 (pi, `openai-codex/gpt-6.2-sol`): REQUEST_CHANGES. Fixed: the grants-ordering race; the test now builds `perch`,
  pins zsh for the typed lines, bounds the sign-in read and the window's run, and checks a run after `perch stop`.
- Round 2: REQUEST_CHANGES. Fixed: the lag resync above; `perch` is built into the test's own profile; `found/`, which
  holds the window's token, is created owner-only. Not changed: the reviewer asked the test to wait for the core's
  confirmation in the window. The post-stop run opening without a card shows the core still holds the answer, the new
  core tests assert the grants list the Project, and the window's confirming of a listed Project is covered by
  `a_projects_answer_lets_its_runs_use_local_pages_here_until_it_ends`; exposing the private `confirmed` flag only for this
  test would add API. Deferred (nit, already on main): the shared test harness's core uses the per-user native bridge
  directory and leaves the lead shell's wrapper files there.

- Round 3: pi hit its usage limit ("Codex error: The usage limit has been reached"), so Claude's `code-review` skill ran
  at high effort instead. No blocker or important finding. Its nits were applied. Its one pre-existing finding (a card
  message sent outside the lock can outlive its close) was already on main and is deferred.

## Unresolved

- Whether the installed app's link dropped between the answer and the Settings check. That needs a log line on
  `Update::ConsentLost`, which does not exist today.
