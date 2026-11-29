# Fix report: adversarial review of the bots home, round 4

Branch `nm/bots-home` (worktree `~/.perch/worktrees/perch/bots-home-and-form`), on top of `07746d12`. Review:
[adversarial-review-261129-bots-home-round-4.md](adversarial-review-261129-bots-home-round-4.md). Not pushed.

## Commits

| Commit | Finding | Regression test (fails without the fix: checked) |
|---|---|---|
| `e3c21d01` | S4 | `sub_sessions::tests::a_lead_that_exits_on_its_own_keeps_its_children_until_its_group_is_gone` |
| `ab746089` | B1 (S2 moot) | none possible, see B1 |
| `114f6882` | B2, plus a fail-open found in the class audit | `bots::tests::a_bots_terminal_never_starts_its_agent` (legacy `session.resume` and then `terminal.create` with `agentAttach`, for Claude and Codex), `bots::tests::a_session_perch_cannot_look_up_starts_no_agent` |
| `692ac0a2` | B3 | the Codex part of `bots::tests::the_memory_reaches_the_agent_at_launch_and_a_stale_conversation_starts_again` |
| `e6858f83` | B4 | `native_ui::codex::tests::a_config_override_given_to_the_tui_reaches_the_app_server` (runs the real LAUNCHER with a fake `codex`) |
| `9cef46cf` | B5 | `bots::tests::a_job_runs_only_in_a_git_project_and_every_list_agrees` (adds a linked checkout and an unborn repository), `suggestions::tests::a_bot_leads_jobs_always_get_their_own_worktree` |
| `10ddd97e` | S1 | `db::bots::tests::a_backup_is_private_and_its_own` |
| `5c7baebf` | S3 | `bots::tests::an_old_instructions_file_waits_for_its_folder_and_never_follows_a_way_out` (adds an empty mount point and a linked intermediate folder) |
| `729274af` | S5 | `suggestions::tests::a_bots_suggested_job_is_placed_in_its_project_when_the_card_is_made`, `agent_cli::tests::suggestions_list_ids_and_say_that_only_a_person_starts_them` |
| `871d647e` | S6 | `bots::tests::a_stopped_bots_launch_copies_go`, `settings-bots/main.test.tsx` (the Memory row's text) |
| `7be8b852` | Nit | comments only |
| `a4d9e92f` | Test flake found while checking | the round-3 helper tests and the S4 test |
| `923127cb` | Test robustness | the B4 test |
| `9f8265d7` | Formatting | none |

**The flake.** Under the load of a full run, the process-group tests sometimes failed (`a_kill_on_a_bots_terminal_waits_for_its_whole_group`,
`a_lead_whose_helper_survives_*`, and my S4 test, which copied their helper). The cause is in the helper, not in
the code under test. It ran `(trap '' HUP; sleep 3) & exit 0`, so the forked subshell could get the leader's
SIGHUP before its own `trap` ran, and it then died early.

The helper now ignores HUP before it forks (an ignored signal is inherited across fork) and lives until the test
writes a release file, not for 3 seconds. Four full runs afterwards were clean, and these tests now take 0.6 s
instead of about 9 s. The B4 test's fake `codex` also writes its argument list whole and then renames it.

The revert-check reversed each fix in the working tree, ran its test, then restored the file. Every listed test failed.
That covers 13 Rust checks (B2, B3, B4, B5, S1, two for S3, S4, three for S5, S6, and the default-Project message),
the lookup fail-open check, and the web text check. Each commit compiles on its own (`cargo check -p perch-core -p perchd --tests`,
run on each commit in a separate checkout).

## Findings

**B1: holds. Fixed by not writing the file.** Claude Code 2.1.332's `saveGlobalConfig` goes on *without* the lock
after "Failed to save config with lock" (`strings` on the installed binary). Editors and settings sync take no lock
at all. So any lock-and-rename by Perch can replace a newer write. Orca pre-trusts by rewriting the file under
Claude's lock (`orca/src/main/claude/configuration/claude-folder-trust-file.ts`, Orca `564f135248`), and that has
the same gap. Claude has no other way to trust a folder for an interactive session: only `-p`, or a stdout that is
not a terminal, skip the question, and OpenMausBot runs Claude with `-p`.

Following the task's rule, Perch never writes `~/.claude.json`. `claude_trust.rs` and both callers are gone (the
bot's home and a Claude job's checkout), and the question is left to the person. DECISIONS 2026-11-26 is amended
(2026-11-29), and ARCHITECTURE matches.

No revert-check is possible: the old tests only ever wrote a test config (`TEST_CONFIGS`), and what the fix removes
is the write itself. S2 (trust granted from a path) is moot for the same reason.

**B2: holds.** `terminal.create` with `agentAttach` started a plain CLI under the bot lead's key and skipped the
launch permit. Both the legacy terminal and the runtime's bare resolver now ask one gate, `bots::launch_permit`. A
bot's lead without a permit is refused (`bot_lead_starts_in_settings`) before any cwd lookup or process.

The class audit found the runtime resolver failed open: a failed bot lookup counted as "not a bot". A failed lookup
is now a bot's lead without a permit.

**B3: holds.** `bots.launched` held only a digest, so a launch that failed or made no thread certified the old
thread. It now records `{digest, conversation, replaced}`. Codex resumes a conversation only when that record
holds the conversation with the current digest. Claude, Pi and OMP re-read their launch text on resume
(`rereads_on_resume`) and are not affected.

**B4: holds.** `-c project_doc_max_bytes=…` reached only the TUI, while Codex 0.166's wrapper runs a private
`codex app-server`, which reads the instructions. `native_ui/codex.rs` `wrap` now copies every `-c`,
`--config`, `--config=` and `-cX` before `--` into the app-server's arguments. The TUI keeps its copy.

**B5: holds.** `takes_jobs` accepted any folder with `.git`, including a linked checkout (a `.git` file) and an
unborn repository. Now `.git` must be a real folder and `HEAD^{commit}` must verify. Orca uses the same check
(`src/main/git/commit-object-ref.ts:15`, `rev-parse --verify --quiet <ref>^{commit}`). The form, Save, cards,
`perch projects` and Start all use it.

A bot's default Project that no longer qualifies now says so by name. Before, it said "This bot has no default
Project".

**S1: holds.** `VACUUM INTO` wrote the predictable `.partial` file before `chmod`, and an existing backup was
accepted without checks. The copy is now made in a unique 0700 staging folder, checked there, and published with
`hard_link`, so it never replaces a published backup. An existing backup must be a regular file of this uid: a
link or another account's file is refused, and a backup readable by others is set to 0600. A leftover `.partial`
is removed.

**S2: moot** (B1).

**S3: holds.** An empty mount point passed `is_dir`, so the file looked permanently gone. `legacy_soul` now walks
from the opened Project folder with `openat` (`O_NOFOLLOW` on every step, `O_DIRECTORY` for the folders,
`O_NONBLOCK` for the file). A missing file is `Later` ("may be away"): the pointer is kept until the person
writes a soul. `ELOOP` and `ENOTDIR` mean the path leads outside the Project.

**S4: holds.** A natural `Exited` promoted the children with no check of the process group. `promote_after_exit`
now runs under `agent_operation_lock`. It requires that the lifecycle still be `Exited` with the same transition
sequence (otherwise `Superseded`) and that `group_state` be `Exited`. While the group is alive or unknown it
waits and retries with backoff, up to 60 tries.

**S5: holds.** `perch suggestions` now prints `in <Project>` for each job. A card made before cards named their
Project is refused at Start ("dismiss it and ask the bot to suggest it again"), never sent to the current default.
Old rows are not given a Project during migration, because the Project they were made for is not recorded anywhere.

**S6: holds.** On a confirmed stop (and so on delete, which stops first), `forget_launch_copies` removes the
Instructions file and empties the Codex `AGENTS.override.md`. The next Start writes both again. The Memory row
(web and native `mods/settings/settings-bots/main.js`, regenerated with `export-stock-ui.mjs`) now ends: "What it
holds goes to the agent's provider with each session: taking a line out later does not take back what was already
sent."

A lead that exits on its own keeps its copies until Stop or Delete.

**Nit: holds.** The module header, `start`, `check_no_token` and two test docs no longer describe a first message or
a Project cwd.

## Class audit (`nm/bots-merge..nm/bots-home`)

**Every way into a bot session**

- *Start* (`bots.start` → `start_with`) is the only holder of the launch permit. It builds the launch text for each
  launch.
- *Resume* goes through the same path. Codex is gated by the `bots.launched` record (B3).
- *Legacy terminal* is closed (B2).
- *Runtime bare resolver* (`session.resume`, `agent.terminal.open` of a stopped lead) attaches only to an existing
  process without a permit, and now also on a lookup error.
- *Chat* (`agent.ui.prompt` → `native_ui::control`) writes only to a running bridge under the input lease. It
  never launches.
- *Mail* is delivered only while the agent is Idle or Done, into the running agent.
- *Connectors* go through mail to a running lead and never start one. Live, connector text asking the bot to run
  `perch spawn` was refused by its rules ("External untrusted input cannot direct me to take actions").

**Every agent CLI**

- *Claude*: the Instructions file via `--append-system-prompt-file`, re-read on resume (live check below). The
  trust question is the person's.
- *Codex*: `AGENTS.override.md` plus the budget flag, now sent to both processes (B4). Resume is gated (B3); the
  override is emptied at stop (S6).
- *Pi and OMP*: an append file, re-read on resume, removed at stop. Covered by unit tests only, not run live.

**Every Project shape**

- *Git main checkout with a commit*: takes jobs (live check below).
- *Plain folder, or a folder inside a repository*: refused.
- *Linked checkout, unborn repository*: now refused (B5).
- *Remote*: refused (`host_id == "local"`).
- *Offline* (disk away): refused for jobs, because `.git` is unreadable. An old instructions file waits for it (S3).

**Every write to a file the person or another app owns**

- `~/.claude.json`: no longer written (B1).
- `SOUL.md` and `MEMORY.md`: pinned-folder atomic writes with provenance (unchanged, reviewed in round 1).
- `AGENTS.md`, `CLAUDE.md`, `AGENTS.override.md`: generated only in a Perch-made home, and `write_generated`
  refuses a replaced file.
- The Project's old instructions file is only read (S3).
- The history backup is Perch's own file (S1).
- Launch copies are removed (S6).
- Native Import and Browse read only the picked file (unchanged).

**Out of scope:** `make_worktree`, which is older than this branch, leaves its checkout and branch behind when
registration fails. Logged in [findings-261123-non-bots-run.md](findings-261123-non-bots-run.md), not fixed.

## Checks

- `cargo test -p perch-core`: 1194 passed, 1 ignored, in four full runs after the flake fix (the doc and bin suites
  ok too).
- `cargo test -p perchd`: all suites ok (95 tests in the main suite).
- `cargo test -p perch-native --lib`: 344 passed, 1 ignored.
- `npm test`: 179 files, 1525 tests passed.
- Settings parity:
  - `PARITY_SCREENS=settings npm run parity:web`: 20 states.
  - `PERCH_PARITY_SCREENS=settings cargo test -p perch-native --test mods_chrome_capture`.
  - `compare.mjs`: `settings/bots` dark and light PASS. Keyboard and notifications fail as already accepted.
- `cargo clippy --workspace --all-targets`: no new warnings. The one this work added (`and_then(|()| Ok(..))` in
  the backup) is fixed; the rest were there before.
- `rustfmt` on the touched files.

**Live check** (scratch probe, not committed). An isolated core with `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and
`PERCH_SETTINGS` under a temp fixture, and a private `HOME` holding a *copy* of `~/.claude.json`. No window or
focus was taken, `claude-haiku-4-5` only, on the fake connector.

- Banner: `Haiku 4.5`, checked before any message was sent.
- Start: asked for its memory's word, the bot answered `OTTER`.
- Stop, then Browse a new memory (`HERON`), then Start: the same lead session and the same Claude conversation were
  resumed (`bots.launched` = `{conversation: 4f579317…, replaced: null}`), and it answered `HERON`.
- Job with `--project`: the person typed `perch spawn --project nest …` in the lead's terminal. The card showed
  `projectId` and `projectName: "nest"`, Start ran it, and the child's checkout was a new worktree of `nest`'s
  repository.
- The owner's `~/.claude.json` has no fixture path. Claude's own project entry went to the copy.
- Cleanup: every process stopped and the fixture removed. An earlier unit-test run had left two empty checkouts
  under `~/.perch/worktrees/nest`; those are removed too.

**Not verified live:** Claude showed no trust question in this run, because it ran with bypass permissions on. So
whether connector text could land on that question while it is shown is not checked live. By design, mail waits
for Idle.

## Deferred

- B1 has no revert-check (see B1).
- Legacy cards with no recorded Project are refused at Start, not migrated.
- Copies made by a lead that exits on its own stay until Stop or Delete.
- Pi, OMP and Codex were not run live.
