# Review of fix-native-idle-cpu, round 2

Reviewer: Claude's `code-review` skill at high effort, on `main...HEAD` at 50b0eac6. This is the review gate's first
fallback. pi (openai-codex/gpt-6.2-sol) was out of usage at 04:27 and 05:42 UTC: "Codex error: The usage limit has
been reached".

The reviewer found nothing wrong with the `ps` snapshot cache in `crates/perch-core/src/agent_runtime.rs`. It made
seven findings, most severe first.

1. **Important, `scripts/native-memory-budgets.py:72`.** Every native memory run is now judged on idle CPU, wakeups
   and the shown window, not only the idle run. The defaults (SETTLE=10, CPU_SECONDS=4) put 13 ms of CPU at the
   0.2 s/min budget, and a memory run with the display asleep fails on the shown window.
   - Scenario: `measure-native-memory.sh --apps native --states a,t,e` dies with every memory budget held, and so
     does `bench-peers.sh --perch`.
2. **Important, `crates/perch-native/src/mods.rs:805`.** The collector arms its watch only after the start-up script
   has run, so start-up garbage waits for the next script entry. The old loop collected it at the first POLL.
3. **Important, `scripts/measure-native-memory.sh:483`.** The wakeups division can divide by zero. With SAMPLES=1,
   CPU_SECONDS is 0 and the elapsed time can be 0 s, so awk aborts and `record` writes a line of two fields. The
   budget script then raises ValueError on it.
4. **Nit, `scripts/measure-native-memory.sh:337`.** If the FIFO cannot be created, `read -u 3` returns at once and
   the measured shell spins at 100% CPU.
5. **Nit, `crates/perch-core/src/agent_runtime.rs:2852`.** `process_trees_follow_a_child_starting_and_ending` can be
   flaky. The first change seen can be bash's fork before it execs `sleep`, and the exec then changes the
   fingerprint again before the "nothing changed" assert.
6. **Nit, `crates/perch-native/src/mods.rs:811`.** A second caller of the public `ModHost::next_script_call` closes
   the collector's watch, and the collector then stops for good.
7. **Nit, `crates/perch-core/src/agent_runtime.rs:2512`.** A process in a terminal's tree with 256 or more children,
   or a walk past 4096 processes, quietly brings back a `ps` every second.

## Verification and fixes

I checked each finding against the code, and all seven hold. Each is fixed as follows.

1. Idle cost is judged only when the run sampled for at least 60 s, as the idle check documented in
   docs/TESTING.md does. Memory runs keep only their memory budgets. A failed, missing, negative or NaN reading,
   or a shown window off screen, is still unmeasured and fails a run that is judged.
2. The collector now waits one POLL, collects, and only then waits for script, arming its watch in the same update
   as the collection. Start-up garbage is collected at the first POLL, as it was before. A step in `mods_js_heap`
   checks this after start with no frame drawn.
3. An elapsed time of zero gives `nan` (unmeasured) instead of a division.
4. The driver removes a stale FIFO first and exits if it cannot open one. The run then fails at "shell to start"
   instead of measuring a spinning shell.
5. The test waits until the tree has held still for 100 ms before asserting that nothing changed.
6. `ModHost::next_script_call` is private to the collector. gpui-shell's `next_script_call` keeps its documented
   contract of one waiter at a time.
7. The child list grows by doubling instead of giving up at 256. The 4096-process limit stays, with a ponytail
   note.

VERDICT: REQUEST_CHANGES (all findings fixed; see round 3)
