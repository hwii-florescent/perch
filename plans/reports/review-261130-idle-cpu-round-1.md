# Review of fix-native-idle-cpu, round 1 (pi, openai-codex/gpt-6.2-sol, high), run by the lead

The process cache can keep showing an agent after it exits or miss an invocation entirely. The idle benchmark also has paths that pass without measuring the intended condition.

1. **Important — `crates/perch-core/src/agent_runtime.rs:486`: A `ps` snapshot can be cached under the wrong fingerprint.** If a refresh fingerprints an idle shell, a short-lived foreground agent starts before `ps` samples it, and the agent exits before the next tick, the tree is back to its original fingerprint. The cache can then show the departed agent for nearly 30 seconds. On `main`, the next successful poll would clear it. The new test at `:2797` checks that the fingerprint changes, but never checks that the cached rows match it.

2. **Important — `crates/perch-core/src/agent_runtime.rs:469`: The 30-second cap does not guarantee detection.** If a foreground Node helper is already cached and then `exec`s a recognized Node agent entrypoint without changing the fingerprint, Perch keeps classifying it as a shell. If the agent runs for 10 seconds and exits before expiry, Perch can miss the entire invocation and never attach its native bridge. Enter wakes the observer but does not bypass the cache. The new child test does not cover same-PID exec or expiry.

3. **Important — `scripts/measure-native-memory.sh:446`: Failed CPU accounting can pass the budget.** A failed `proc_pid_rusage` call contributes zero. If the endpoint query fails after a successful baseline, the resulting negative CPU and wakeup deltas pass both upper limits. Missing measurements also pass the judge at `scripts/native-memory-budgets.py:65`. I verified both cases with the checker.

4. **Important — `crates/perch-native/tests/mods_js_heap.rs:298`: The heap test does not prove automatic collection still runs.** If the script notification stops firing, the idle budget rewards the resulting inactivity, and the heap-growth assertion still measures after the test forces GC. A mod that allocates a large unreachable cycle and goes quiet could retain it until a later allocation triggers QuickJS GC without failing either check. Heap reporting itself is unchanged: `PERCH_JS_HEAP_LOG` still reads current bytes and object count without forcing collection.

5. **Important — `scripts/measure-native-memory.sh:568`: The “shown” gate can pass with the window off screen.** The script logs visibility after sampling but does not require it. The report’s new-fixture run did exactly that on another Space, so a CPU regression that only occurs while the window is on screen could pass.

Outside those cache cases, a child start or exit changes the tree, and PID reuse changes the recorded start time. PTY exit callbacks and OSC terminal titles still arrive independently of `ps`; the stale-data risk is in foreground provider and bridge ownership, not raw title or PTY exit delivery.

The budget self-test, shell syntax check, and `git diff --check` passed. I did not rerun Cargo tests or the live benchmark because they write files.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch
