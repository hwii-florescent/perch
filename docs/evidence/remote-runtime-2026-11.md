# Owned remote runtimes: loopback and localhost-SSH evidence (2026-11)

Date: 2026-11-23. Base: `main` at `efc1ed1e` (phases A-E of the remote runtime design landed),
plus the branch's tunnel fix and probe. Development evidence, **not D3**: every check below runs
both cores on this Mac. A real Linux host, its platform and a real network stay unproven.

## What was checked

| Check | Result |
|---|---|
| `sh scripts/remote-runtime-over-real-ssh.sh` (ignored `tests/remote_runtime_ssh.rs` through a user-mode `sshd` on 127.0.0.1) | Passed 3 times in a row after the fixes below, about 20 s of test time each; no temp folder or process left. |
| `cd e2e && npx playwright test -c remote-workspace.config.ts` | 17 tests: RR1-RR7, RW1-RW6 and RG1-RG3 passed; RG4 failed until it was updated (below), then `remote-git.spec.ts` passed 4/4. No paid turns. |
| `cargo test -p perch-core` | Passed (998 unit tests, protocol parity, `machine_install`). |
| `cargo test -p perchd` | Passed. |
| `npm test` | Passed: 1516 tests in 175 files. |
| `cargo fmt --check`, `cargo clippy --workspace --all-targets` | Clean; no new warnings. |

Platform: macOS 27.2 Apple Silicon, OpenSSH from the system, tmux from Homebrew.

## The localhost-SSH probe

The script makes a throwaway host key and user key, starts `/usr/sbin/sshd` on a free 127.0.0.1
port with key login only, and forces every remote command through a wrapper that sets a temp
`$HOME`, a private tmux server (`TMUX_TMPDIR`) and records its pid. The hub core runs with its own
temp `HOME`, `PERCH_DB`, `PERCH_HOSTS`, `PERCH_SETTINGS`, `PERCHD_DIR` and `PERCH_SSH` (a wrapper
that adds `-F` and records each tunnel's pid). The remote install is the same build copied to the
remote's `~/.local/bin/perch-core`.

What one run proves, over real OpenSSH and the hub's own code paths:

1. **Connect and auto-start.** `hosts.upsert` for host `box`; the hub health-checks over ssh,
   opens its `ssh -L` tunnel, starts the remote core with tmux, reads the remote's token from
   `core.json` and connects. The host relays `runtime.relay.v1`.
2. **A remote-owned shell.** In a session whose Terminal provider was started (`agent.terminal.open`),
   `terminal.open` returns a `remote:` terminal id, `hostId` and a perchd incarnation. Input
   `printf 'PID_%s_END\n' $$` comes back with the shell's pid. The remote's perchd recorded the
   shell; the hub's own perchd ran nothing in the fixture.
3. **Dropped tunnel.** SIGKILL of the tunnel's ssh. The hub reports the host down; typed keys are
   refused `input_not_delivered` and a close is refused `remote_unavailable` (nothing sent).
4. **Reconnect, attach-only.** The hub reconnects on its own (a new tunnel); `terminal.list` shows
   the pane running with the same incarnation; `terminal.open` with `expectedIncarnation` attaches
   the same terminal; the shell prints the same pid. The refused keys never appear on screen, and
   the remote's perchd has no new process record.
5. **Hub restart.** SIGTERM of the hub core and a new one on the same state: the host reconnects
   and the same incarnation and pid reattach, still with no new record.
6. **Close in flight.** The tunnel's ssh is paused (SIGSTOP), a close is written into it, then the
   tunnel is killed: the close is answered `remote_outcome_unknown`, once. After the reconnect a
   read (`terminal.list`) shows the same incarnation still running (the remote never got the
   close), and a close naming that incarnation is confirmed (`terminal.closed`); the shell's pid
   is gone and no process record was added.

Not covered by the SSH probe (covered only through the loopback hub): typing into a provider
terminal under a lease (RR5), Run (RR6), worktree jobs (RR7) and media (RW2).

## Found and fixed

- **The tunnel never stayed up on a macOS host.** The tunnel's remote command was
  `exec sleep infinity`; BSD `sleep` (macOS 27.2) prints its usage and exits 1, so ssh exited and
  every attempt ended "SSH tunnel exited early (exit status: 1)". It became `exec sleep 2147483647`,
  and is now `exec cat >/dev/null` (below). Regression:
  `ssh::tests::the_tunnel_command_runs_until_its_stdin_closes` runs the command under this
  machine's `/bin/sh` and fails if it exits at once or outlives its stdin.
- **RG3 and RG4 were stale tests, not regressions.** RG3 opens Git from the workspace menu, which
  shows the review in the drawer; since `a4d8ecf6` (2026-11-18, "one vertical scroller per
  column") a review 700 px wide or less shows the diff and keeps the changes list behind its
  header's "Show files" toggle, so the select-all checkbox was mounted but hidden. RG4 ran after it
  in a serial block and was skipped; once reached, it failed because the remote now relays
  `worktree.job` (`1b93f0e8`), so Create runs as a background job and closes the popover. Both
  tests now follow the UI (click "Show files"; reopen the menu until the new branch is listed, as
  `worktrees.spec.ts` does).

## Limits seen while probing

- A SIGSTOP of the remote core does not hold its reply: the remote core runs in a tmux pane, and
  tmux sends SIGCONT to a stopped pane process at once. The probe pauses the tunnel's ssh instead.
- The hub routed a remote session only by its host's `session.list`, which omits a session with
  neither messages nor CLI activity, so such a session's shell panes answered
  `invalid_remote_identity` after a reconnect or hub restart. Fixed later the same day: the hub asks
  `withUnlisted` and routes those ids without listing them
  (`hub::runtime::tests::a_session_the_remote_does_not_list_still_routes_its_panes`).
- sshd left a dropped tunnel's remote `sleep` running (a command without a pty gets no hangup):
  each run of the probe stopped four. Fixed later the same day: the remote command is `cat` on a
  stdin the hub holds open, which sshd closes with the session, and the probe now fails if any
  remote command outlives its ssh session.

## Follow-up fixes (2026-11-23, later)

- Closing a docked remote shell's panel now closes the shell on its host, naming its incarnation,
  and the panel goes only once the close is confirmed (`DockviewShell.test.tsx`).
- Two views of one shell on a page get only their own frames (`workspaceTerminals.test.ts`).
- A lost `worktree.job.start` reply is answered `remote_outcome_unknown` once, never resent, a late
  reply settles nothing, and the remote's next `worktree.jobs` (sent to each new connection) shows
  the job (`hub::workspace::tests::a_lost_job_start_reply_is_unknown_never_resent_and_reconciled_by_the_next_list`).
- PUBLIC-ALPHA's "Reconnection reconciles uncertain operations" stays unticked: shell closes and
  stops, Run, file saves and job starts are proven, but a lost reply to the other relayed
  mutations (Git stage/commit, review edits, `fs.mutate`, project and worktree create/remove) is
  only answered unknown; no test shows the UI reconciling each of them.

## Still unproven

- D3 on an authorized real Linux host: its platform, a real network, a remote core and perchd
  installed and updated by consent, and the provider runtimes a person would run there.
- Attention across hosts (not relayed).
- Reconciling a lost reply to the other relayed mutations (Git, review, `fs.mutate`, project and
  worktree create/remove) after a reconnect.
