# Native client idle CPU: cause, fix and numbers

Branch `fix-native-idle-cpu` (worktree `~/.perch/worktrees/perch/fix-native-idle-cpu`) on 15bd615c. Nothing was pushed,
merged or installed.

| Commit | What it does |
|---|---|
| 6882dbe6 fix(native): measure the mod heap only after script has run | the client fix |
| 776e2985 perf(core): ask ps for foreground jobs only when a terminal's tree changed | the core fix |
| d51bb564 test(scripts): budget the idle CPU and wakeups of the native client and core | the check |
| dde45a81 fix(core): keep a ps snapshot only under the trees it sampled; ask afresh on a nudge | review round 1 |
| 180af1dd test(native): script garbage is collected between frames once script goes quiet | review round 1 |
| 50b0eac6 test(scripts): an idle reading not taken, or a shown window off screen, fails | review round 1 |
| 5f6ddf5f fix(native): collect what the mods' start leaves at the first POLL | review round 2 |
| ec4139e7 fix(core): read every child of a terminal's processes; steady test trees | review round 2 |
| cc8e430f fix(scripts): judge idle cost only in an idle run; never divide by zero | review round 2 |
| f79bc567 docs(plans): reviews of the native idle CPU branch | review records |
| 98c6544c fix(core): fingerprint another user's processes from their short info | review round 3 |
| 27575587 fix(scripts): judge the shown run by the client's own window; label CPU | review round 3 |
| 3461fc89 docs(plans): third review of the native idle CPU branch | review records |
| 6556d711 Merge branch 'main' into fix-native-idle-cpu | main at 3fbd2338, no conflicts |

## Result

Perch's idle cost came from two timers that did real work whether or not anything had changed:

- **Client:** every 250 ms it measured the whole QuickJS heap of the mods.
- **Core:** every second, while any terminal was open, it ran `ps -ax`.

With both fixed, an idle native client uses no measurable CPU: 0.00 to 0.03 CPU seconds a minute and 0.3 wakeups a
second, down from 0.66 to 0.72 s/min and 3.7 wakeups/s on the same fixture. The idle core dropped from 2.1 to 2.5
s/min to 0.23 to 0.34 s/min. perchd was already idle and is unchanged. The core still wakes about 15 times a second at
almost no CPU, and that is not fixed.

## Method

- **Builds.** Release builds. "Before" is main's sources at 15bd615c, built into a separate folder. "After" is this
  branch. Both run under `scripts/measure-native-memory.sh` with the same fixture.
- **Isolation.** The script isolates `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS` in a scratch directory and
  starts its own core and perchd.
- **Command.** `SETTLE=60 SAMPLES=3 SAMPLE_GAP=20 CPU_SECONDS=60 scripts/measure-native-memory.sh --apps native --states a`,
  plus the same with `--offscreen`. State a is one project with idle shells.
- **CPU** is user plus system time from `proc_pid_rusage`, including the children each process reaped. The core's
  `ps` runs are charged to its reaped children, not to its own `ps -o time`. That is why the earlier peers benchmark
  reported the core at 0.16 s/min.
- **Wakeups** are interrupt wakeups per second.
- **Machine.** Apple M4 Pro with about 800 processes. The display was awake (`CGDisplayIsAsleep` 0) and the
  console unlocked in every run.
- **Window on screen.**
  - The runs at 05:46 to 05:50 UTC on December 1 had the shown window on screen (`kCGWindowIsOnscreen` true).
  - The earlier new-fixture runs had it off screen: the owner's display was showing a full-screen Vivaldi Space,
    and a window ordered in without activation lands on another Space. I did not take focus to change that.
  - The check now treats a shown window that is off screen as unmeasured.
- **Fixture.** The fixture's idle shells used to fork `sleep 0.2` five times a second, which a person's idle shell
  does not do. That changed the process trees every tick and defeated the core fix. The shells now wait on a FIFO
  and start no processes.

## Cause, ranked by idle CPU

1. **Core: `ps -ax -o pid=,ppid=,stat=,comm=,args=` every second** while any terminal is open.
   - Where: `refresh_current_providers`, from the 1 s lifecycle tick.
   - Cost: about 35 ms of CPU each with 800 processes, so 2.1 to 2.5 s/min at idle.
   - Evidence: `posix_spawn` and `process_snapshot` in the core's `sample`.
2. **Client: `JS_ComputeMemoryUsage` every 250 ms.**
   - Where: the heap collection loop in `mods::start_host`. It walked every object, about 8 ms on a 50 MB heap.
   - Cost: 0.66 to 0.72 s/min and 3.7 wakeups/s.
   - Evidence: it was the only busy stack on the client's main thread.
   - The owner's installed app, read only with `ps`, `top -l` and `sample`, had perch-native at 3.7% CPU and perch-core
     at 3.0% with many sessions. Its sample showed the same stack.
3. **Core: about 15 wakeups/s at almost no CPU.** These are tokio timers:
   - the 1 s lifecycle tick;
   - the 2 s open-file check and bot-engine poll, whose `spawn_blocking` calls keep blocking-pool threads alive;
   - the 5 s git poll, the 15 s health check and the hibernation tick.
4. **perchd: 2.5 wakeups/s at 0.00 to 0.01 s/min.** These are the 500 ms idle-exit check and the 2 s watchdog.
5. **Offscreen harness: about 50 wakeups/s**, from its 16 ms tick, which is by design.

The display link, cursor blink and spinners were already paused when nothing changes.

## Fix

**Client** (`crates/perch-native/src/mods.rs`, plus PERCH-marked patches in vendored gpui-kit's `metrics.rs` and
`engine/quickjs/mod.rs`):

- gpui-shell counts each outermost script entry (renders, events, timers, jobs) in `Metrics::time_script`.
  `ShellRuntime::next_script_call()` resolves when the next one ends, with one waiter at a time.
- The collector waits one `POLL` (250 ms) and collects if the heap has grown by half. It then waits for the next
  script entry, arming that watch in the same update so no script runs between the two unseen. The start-up
  script's garbage is collected at the first `POLL`. While no script runs, nothing wakes.
- `ModHost::next_script_call` is private, since a second waiter would close the collector's.
- A forced collection (`js_heap(true)`) now also resets the between-frames trigger.
- gpui-shell gained `eval`, one entry into script from outside, which tests drive the runtime with.

**Core** (`crates/perch-core/src/agent_runtime.rs`, `server/mod.rs`):

- `process_trees` fingerprints each terminal's process tree through libproc: pid, parent, process group, the
  terminal's foreground group, state, name and start time. The child list grows until it is whole. macOS refuses that
  read for another user's process (a root shell under `sudo`). For those it reads the short info (parent, group,
  state, name), and the terminal's own shell still gives the foreground group.
- `process_table` reuses the last `ps` output while the fingerprint holds, for at most 30 s.
- A new snapshot is kept only when the fingerprint is the same after `ps` returns as before it ran. Otherwise a
  short-lived process seen starting would be shown after it ended.
- A nudge (a line entered, or a process ended) always takes a fresh `ps`.
- The roots are the same terminals the consumer reads.
- Other platforms, and trees of more than 4096 processes, ask `ps` every tick as before.

## Before and after

CPU seconds a minute (reaped children included) and interrupt wakeups a second, with 60 s of CPU after 60 s of
settling.

| Process and window | Before | After |
|---|---|---|
| Client, hidden | 0.66 to 0.68 s/min, 3.7/s | 0.00 s/min, 0.3/s |
| Client, shown on screen (05:46 to 05:50 UTC) | 0.71 s/min, 3.7/s | 0.03 s/min, 0.3/s |
| Client, shown off screen (earlier) | 0.72 s/min, 3.8/s | 0.00 s/min, 0.3/s |
| Client, offscreen harness | 0.78 s/min, 49.3/s | 0.07 s/min, 52.6/s (harness tick) |
| Core, hidden | 2.22 to 2.47 s/min, 15.1 to 15.6/s | 0.23 to 0.32 s/min, 14.8/s |
| Core, shown | 2.14 to 2.47 s/min, 14.9 to 15.8/s | 0.23 to 0.34 s/min, 15.5 to 15.7/s |
| Core, offscreen | 2.49 s/min, 15.0/s | 0.24 s/min, 15.3/s |
| perchd, every mode | 0.00 to 0.01 s/min, 2.5/s | 0.00 to 0.01 s/min, 2.5 to 2.6/s |

The on-screen pair is the cleanest comparison: same fixture, same hour, window on screen, display awake. With the old
forking fixture, the before client measured 1.3 to 1.6 s/min. Client memory is unchanged, at about 85 MB in state a.

## The check

The check is `SETTLE=60 CPU_SECONDS=60 scripts/measure-native-memory.sh --apps native --states a`. It takes about five
minutes and needs the display awake. It is named in `docs/TESTING.md`.

- It exits 1 when the client or the core is over its idle budget in `scripts/native-memory-budgets.py`:
  - client: 0.2 CPU s/min and 2 wakeups/s;
  - core: 0.5 s/min, its `ps` included, and 25 wakeups/s.
- A reading that is missing, negative or NaN (a process that could not be read) is unmeasured, and so is a shown
  window that was not on screen with the display awake before and after sampling. Unmeasured fails too.
- Idle cost is judged only in a run that sampled 60 s or more. Memory runs sample about 4 s and stay judged on memory.
- perchd and the offscreen harness are reported, not judged.

On this machine at 05:46 to 05:50 UTC, the check exited 1 for the before build and 0 for this branch (dde45a81), with
the shown window on screen.

On the final code (3461fc89) at 06:31 UTC:
- The hidden run passed: client 0.00 s/min and 0.3/s, core 0.25 s/min and 15.1/s.
- The shown run read client 0.00 s/min and core 0.23 s/min, but it was unmeasured: the display had gone to sleep
  (`asleep=1`). The check exited 1, as it should. I did not wake the display or take focus. `python3 -I scripts/native-memory-budgets.py --self-test` covers the judge.

## Tests

- **perch-core:** `cargo test --release -p perch-core --lib` on the merged result gives 1314 passed and 2 ignored.
  - `another_users_process_is_read_in_short` reads launchd's parent and name, which needs the short info.
  - `process_trees_follow_a_child_starting_and_ending` checks that the fingerprint follows a child starting and ending.
  - `a_process_table_is_kept_only_for_the_trees_it_sampled` checks three things: the snapshot is reused while the
    trees hold; a nudge asks again; and a snapshot that saw a child start is not reused once the child has ended.
  - Both passed 5 runs of 5.
  - One unrelated test, `worktree::tests::cancelling_mid_add_leaves_nothing_behind`, failed once and then passed 4 of 4.
- **perch-native:** `cargo test --release -p perch-native --test mods_js_heap --test mods_render` passes.
  - `mods_js_heap` checks that the start-up heap is collected with no frame drawn.
  - It also has script leave 41.7 MB of cyclic garbage on a 56.8 MB heap and go quiet. The heap is back to 56.8 MB
    a moment later, with no frame drawn and no collection forced.
- **Mutation checks:** each check fails when its fix is removed.
  - Without the after-`ps` check, the stale snapshot is shown.
  - Without the script notification, 98.5 MB is left.
  - One check does not tell the old loop order apart: the start-up step passes with it. In the harness, the start's
    own promise jobs enter script after the watch is armed.
- **Lint:** `cargo fmt --check` is clean. `cargo clippy -p perch-core -p perch-native --all-targets` and
  `-p gpui-shell --lib` add no warnings in changed code; `type_complexity` on `size_before_phone` predates this branch.
  gpui-shell's own test targets do not compile on main (`tempfile` is missing in `code_cache.rs`).
- **Not run:** the npm build and tests, Playwright, and live agent turns.

## Not fixed

- **Core wakeups, about 15/s.** These come from periodic tasks. Moving them to events is a larger change: kqueue
  `EVFILT_PROC` on terminal roots, and FSEvents for open files and git.
- **Same-name exec.** An exec that keeps the process name (`node a.js` becoming `node b.js`) with no line entered is
  seen up to 30 s late, and an agent so started and gone within that is missed. It is noted with a ponytail
  comment; hashing each process's arguments (`KERN_PROCARGS2`) would close it.
- **Kept ps text.** The core still parses it each second, about 1 ms.
- **perchd: 2.5 wakeups/s**, unchanged.
- **Heap walk during activity.** While script runs, the client still walks the heap at most every 250 ms. A cheaper
  size counter needs a patch to the QuickJS fork.
- **Other platforms.** Linux and others still run `ps` every tick.
- **Offscreen harness.** It still wakes every 16 ms by design.

## Review gate

- **Round 1.** The lead ran pi (openai-codex/gpt-6.2-sol, high). It returned REQUEST_CHANGES with five important
  findings; all five held and were fixed (dde45a81, 180af1dd, 50b0eac6).
- **Rounds 2 and 3.** pi was out of usage at 04:27 and 05:42 UTC ("Codex error: The usage limit has been reached"), so
  both used the gate's first fallback, Claude's `code-review` skill at high effort on `main...HEAD`.
  - Round 2 made seven findings, three of them important. All seven held and were fixed (5f6ddf5f, ec4139e7,
    cc8e430f).
  - Round 3 made one important finding and four nits. The important finding and two nits were fixed (98c6544c,
    27575587). Two nits were rejected with reasons:
    - **Heap-test metric.** The test is deterministic on a simulated clock, and both failure modes stop on an
      assertion, never on a false pass.
    - **A second script-watch waiter.** The only waiter is private, and re-arming would make two waiters close each
      other's watch in a tight loop.
- **Records.** `plans/reports/review-261130-idle-cpu-round-1.md`, `-round-2.md` and `-round-3.md` on the branch.
- **Main merged.** Main (3fbd2338) was merged into the branch (6556d711) with no conflicts. On the merged result,
  every check above passes: perch-core gives 1314 passed. `npm run build:mods-runtime` and
  `node crates/perch-native/mods-runtime/react/build.mjs --check` pass, and the bundle is current.

Status: DONE_WITH_CONCERNS
Summary: The idle client now uses no measurable CPU, 0.00 to 0.03 s/min against 0.66 to 0.72 before, and the idle core
uses 0.23 to 0.34 s/min against 2.1 to 2.5. The client collects its heap only after script runs. The core runs ps only
when a terminal's process tree changes or a line is entered, and keeps a snapshot only under the trees it sampled. A
five-minute budget check, named in docs/TESTING.md, fails the old build and passes the new one.
Concerns/Blockers:
- Review round 3 still said REQUEST_CHANGES. Its fixable findings are fixed, and two nits were rejected with reasons,
  but no fourth round was allowed.
- The core still wakes about 15 times a second.
- The final build's shown run was unmeasured because the display had gone to sleep. Its hidden run passed.

