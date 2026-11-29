# Bots home, round 7 fixes

Branch `nm/bots-home`, worktree `~/.perch/worktrees/perch/bots-home-and-form`. This round answers [adversarial-review-261129-bots-home-round-7.md](adversarial-review-261129-bots-home-round-7.md), which found one blocker and one should-fix.

## Blocker: Start left the old run's children attached when the lifecycle record had not caught up

**Cause, confirmed by test.** `settle_exit_before_launch` promoted the old lead's children only when the lifecycle record said `Exited`. A lead that ended while the core was closed comes back `Reconnecting`, and recovery records no exit for it (`server/mod.rs`, `server/recover.rs`). `state_of` reads perchd, so the bot is listed stopped and Start goes ahead, but the gated helper skipped the promotion. The new lead then inherited the child.

**Fix (9312df96).** `start_with` already confirms that the old lead's whole process group is gone (`group_gone`) before it records or launches anything. That check now runs under `agent_operation_lock`, and the children are promoted under the same lock (`promote_children_of`). It no longer matters what the lifecycle record says.
- If the group is `Alive` or `Unknown`, Start refuses before it writes any record, as it did before.
- A person's **Close all** is kept: `promote_children_of` still skips a lead in `leads_closing_children`.
- A **Keep** Stop had already promoted the children, so a later Start finds nothing to promote.

The lifecycle-gated `settle_exit_before_launch` is deleted. `replacing_launch` now only holds the lock around the launch, which still stops an exit worker from detaching the new launch's children.

**Test.** `server::bots::tests::start_promotes_the_earlier_runs_children_on_a_confirmed_group_exit_with_a_stale_record` sets up a bot lead with a running child and a lifecycle record left at `Reconnecting`. The lead's agent has exited, but a helper it started still runs.
- While the helper runs, Start is refused, nothing launches and the child stays the lead's.
- Once the helper is gone, Start launches, and the launcher (run inside `replacing_launch`) asserts that the child is already detached.

Revert check: without the new promotion, that assertion fails ("promoted before the launch"). The round-6 test still covers the worker-first ordering, and its replacement-first half now checks only that the old exit decides nothing.

## Should-fix: the backup permission test changed the umask of the whole test process

**Fix (e6d4d889).** `db::bots::tests::a_kept_backup_is_private_whatever_the_umask` re-runs its own test binary with only itself selected (`--exact`, one thread, `PERCH_TEST_BACKUP_UMASK` set). That child process sets umask `022`, builds the disposable database and checks both backups are `0600`. The parent checks that the child exited successfully with "1 passed". Tests running in parallel never see the changed umask.

Revert check: without `.mode(0o600)` in `keep_backup`, the child fails (`420 != 384`) and so does the parent.

## Checks

- `cargo test -p perch-core`: 1196 passed, 1 ignored.
- `cargo test -p perchd`: all passed.
- `cargo test -p perch-native --lib`: 344 passed.
- `npm test`: 179 files, 1525 tests passed.
- `cargo clippy --workspace --all-targets`: no new warnings. The two perch-core warnings are in files this round did not change (`agent_runtime.rs:291`, `db/mod.rs:1615`).
- `cargo fmt --check -p perch-core`: clean. The workspace-wide `cargo fmt --check` fails on perch-native and vendored files this branch did not change; that is logged in findings and not fixed here.

## Live probe (claude-haiku-4-5)

The probe was isolated with `fixtureRuntimeEnv` (PERCH_DB, PERCH_HOSTS, PERCH_SETTINGS, PERCHD_DIR and a fixture HOME), plus `PERCH_SECRETS=file` and its own perchd. It opened no window. The banner was read through `/terminal/read` and named Haiku each time before anything was sent. Result: **pass.**

1. Saved a Claude bot (`approval: start`) and started it.
2. Through the owner's chat, asked the lead to run `perch spawn --agent claude --model claude-haiku-4-5 …`. The child appeared as the lead's sub-session.
3. Stopped the core.
4. Ended the lead's agent while the core was down (SIGTERM, exit 143). perchd confirmed its group gone; the child kept running.
5. Started the core again. The child was still the lead's, the lead's lifecycle record read `reconnecting`, and the bot was listed `stopped`.
6. Started the bot. It resumed the same lead session, the child had no sub-session record and was still running, and the new lead answered "pong" to a prompt.

All probe processes were stopped and the fixture folders removed. The probe script was a scratch file and is not in the repo.

## Deferred

Nothing.
