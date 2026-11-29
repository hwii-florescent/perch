# Bots home: round-6 fixes

Branch `nm/bots-home`, worktree `bots-home-and-form`. Follows `adversarial-review-261129-bots-home-round-6.md` (4 blockers, 2 should-fix). Every finding is fixed; nothing deferred.

## Commits

- a56d340e fix(worktree): `base_ref` verifies that `origin/HEAD`'s target holds a commit, else a new branch starts from `HEAD`. This is the shared resolver for every worktree create and the picker, so a bot's job, which job eligibility already admits by a valid local `HEAD`, now places where eligibility said it could. `job_workspace` requires the Project's main-checkout Workspace instead of falling back to its first row. Blocker 1.
- 92ec030e fix(bots): Stop returns an error when a launch copy cannot be removed, so Delete keeps the bot and a retry removes the copy. `forget_launch_copies` treats only a missing session (404) as "nothing to remove"; a failed lookup is an error. Blocker 2.
- 693b13e2 fix(db): one `HistoryDb::keep_backup` for `.pre-bots.bak`, `.pre-run-identity.bak` and `.pre-quickchat.bak`. It writes into a `.partial` sibling created 0600 (`VACUUM INTO` fills an empty file and keeps its mode), checks it (`quick_check` ok and a `sessions` table), then renames it. An existing backup must pass the same check. If it fails, the caller changes nothing: the Quickchat cleanup keeps the old Chats rows and logs the error each minute. Blockers 3 and 4.
- bf276a7c fix(bots): Start measures the Codex app-server argument the way the runtime encodes it (`instructions::launch_args` over the pin with the Perch pointer from `agent_identity::with_pointer`). `agent_runtime::with_instructions` is now `pub(crate)` so the test can record the real encoding. Should-fix 1.
- 784728e7 fix(bots): `bots::replacing_launch` holds `agent_operation_lock`. Before the launch replaces the lead's record, it settles a natural exit whose promotion is still pending (`sub_sessions::settle_exit_before_launch`), so the new launch never takes the old launch's children. Should-fix 2.

## Regression tests (each fails with its fix reverted)

- `worktree::tests::a_dangling_remote_default_falls_back_to_head`
- `server::bots::tests::a_delete_that_cannot_remove_a_launch_copy_keeps_the_bot_for_a_retry` (a non-empty folder where the copy was: Delete fails and the bot stays; once the folder is cleared, Delete succeeds and the copy is gone)
- `db::bots::tests::a_kept_backup_is_private_whatever_the_umask` (umask 022, 0600 source; `.pre-bots.bak` and `.pre-quickchat.bak` are both 0600)
- `server::session::quickchat_tests::an_unusable_quickchat_backup_keeps_the_old_chats` (an empty backup refuses and keeps the rows; on the next run, with a cut-off `.partial` beside it, a whole backup is kept and only then are the rows removed)
- `server::bots::tests::a_codex_bots_launch_text_past_one_argument_is_refused`, rewritten: a recording launch encodes the argument exactly as the runtime does. At `MAX_ARGUMENT_BYTES` it starts; one byte more is refused.
- `server::sub_sessions::tests::a_lead_exit_promotes_its_children_before_a_new_launch_in_either_order`. Start first: the worker waits, the group ends, Start wins the lock and the children are promoted, then the worker finds the record superseded. Worker first: it promotes and the Start after it finds nothing. Launches are told apart by provider session (`first`, `second`, `third`). The test asserts that the second registration's exit sequence equals the first's, so it never relies on the counter.

## Checks

- cargo test -p perch-core: 1195 passed, 1 ignored. -p perchd: all passed. -p perch-native --lib: 344 passed, 1 ignored.
- npm test: 179 files, 1525 tests passed.
- clippy --workspace --all-targets: no new warnings (the two perch-core ones predate this round). fmt --check -p perch-core -p perchd: clean. The perch-native and vendor fmt diffs already exist on `main`.

## Live probes

Each probe was isolated: `fixtureRuntimeEnv` (PERCH_DB, HOSTS, PERCHD_DIR, SETTINGS, fixture HOME), its own perchd, no PERCH_* variables, no Perch shims on PATH, no window. Codex got a private CODEX_HOME with copied auth and only the bot's home trusted. The nest Project is a Git repository whose `origin` does not exist and whose `origin/HEAD` points at `refs/remotes/origin/gone`. The banner was read through `/terminal/read` before any message. Messages went through the owner's chat (`agent.ui.prompt`). The job's child ran on claude-haiku-4-5.

- Claude, claude-haiku-4-5 (banner "Haiku 4.5"): **pass.** Start; "remember Otter"; Stop; Start brings back the same lead, which answers "Otter". The job printed `started …`, and its checkout is a worktree of nest at nest's `HEAD`. Delete succeeded, the bot is gone and no launch copies are left.
- Codex, gpt-5.6-luna (banner "GPT-5.6-Luna default"): **pass**, same steps. The usage limit has reset.
- Pi, openai-codex/gpt-5.6-luna (footer "gpt-5.6-luna • high"): **pass**, same steps. Right after the resume, the first prompt was refused for a few seconds ("pi is no longer running in this tab"); a retry went through. Logged in findings.
- OMP: not probed.

All probe processes were stopped, including the pi-computer-use bridges the Pi probes started, and the fixture folders were removed. The bridge from `perch-home-xtzYAm` (Nov 10) was not started by this run and was left running.
