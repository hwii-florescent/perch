# Review of fix-native-idle-cpu, round 3

Reviewer: Claude's `code-review` skill at high effort, on `main...HEAD` at f79bc567. pi was still out of usage at
05:42 UTC: "Codex error: The usage limit has been reached".

The reviewer found the mod-heap wake-up correct: renders, events and job drains all go through
`with_js`/`time_script`, so each one wakes the collection loop. It made five findings, most severe first.

1. **Important, `crates/perch-core/src/agent_runtime.rs:2490`.** `proc_pidinfo(PROC_PIDTBSDINFO)` is refused for
   another user's process, such as a root shell under `sudo`, so a constant was hashed for it. A stop, exec or
   foreground-group change there goes unseen for up to 30 s.
2. **Nit, `crates/perch-native/tests/mods_js_heap.rs:331`.** The test drives the heap by `memory_used_size`, while
   the triggers read `malloc_size`, so the test may be flaky.
3. **Nit, `scripts/measure-native-memory.sh:454`.** Perch's CPU now counts reaped children and the peers' does not,
   so `bench-peers.sh`'s comparison is not like for like.
4. **Nit, `crates/perch-native/src/mods.rs:816`.** A second waiter on the script watch would stop the collector for
   good. The reviewer suggests re-arming instead of exiting.
5. **Nit, `scripts/measure-native-memory.sh:245`.** `on_screen` passes when any window of the client is on screen,
   not only its own window.

## Verification and fixes

1. **Holds, fixed.** A Python check confirmed that `PROC_PIDTBSDINFO` returns 0 bytes for launchd, which root owns.
   `PROC_PIDT_SHORTBSDINFO` returns all 64 bytes.
   - `process_fields` now falls back to the short info, which gives the parent, group, state and name. Only the
     foreground group and the start time are missing from it, and the terminal's own shell, the root of the
     tree, still gives the foreground group.
   - The locked libc lacks the struct, so it is declared locally (64 bytes).
   - The test `another_users_process_is_read_in_short` reads launchd's parent and name.
2. **Rejected.** The test runs on a simulated clock and allocates the same way every time, so it gave the same
   41.66 MB of garbage in each of four runs. Both failure modes the reviewer describes stop on an assertion, never
   on a false pass: either "script left …" or "garbage … is collected".
3. **Holds, fixed by labelling.** `bench-peers.sh`'s header and its table title now say that Perch's CPU also counts
   the children it reaped and the peers' does not. With `ps` now gated, those children cost about 0.07 s/min at
   idle.
4. **Rejected.** `ModHost::next_script_call` became private in round 2, and the collector is its only waiter. The
   one-waiter contract is written on gpui-shell's method. Re-arming on replacement would make two waiters close each
   other's watch in a tight loop.
5. **Holds, fixed.** `on_screen` now requires `onscreen=true layer=0`, the client's own window. It accepts the live
   run's window, and it rejects both an off-screen run and a panel-only case.

VERDICT: REQUEST_CHANGES (finding 1 and two nits fixed; two nits rejected with reasons above)
