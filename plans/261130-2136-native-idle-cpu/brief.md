# Brief: find and fix why Perch's native client uses more CPU at idle than every Electron peer

Status: done, reviewed by Claude's code-review skill at high effort (REQUEST_CHANGES, round 3: important finding fixed, two nits rejected with reasons), 2026-12-01. Report: plans/reports/debug-261130-2136-native-idle-cpu.md.

The owner, 2026-11-30: "Yes look into it, perch in theory should be much lighter."

## Evidence
- plans/reports/benchmark-261130-1943-perch-vs-electron-peers.md:
  - **Perch's client:** in state a (idle, first window) it used 1.5 to 2.0 CPU seconds per minute in every mode (window hidden, console locked, offscreen).
  - **The peers at idle:** Orca 1.30, T3 Code 0.44, Emdash 0.39 and Paradev 0.06 seconds per minute.
  - **Core and perchd:** it also records their CPU per state; check whether they add idle CPU too.
- docs/evidence/perf-2026-11.md recorded 1.3 % CPU and 125 wakeups per second, then 0.01 to 0.13 % for a real window after settling. The benchmark's 60 s settle never reached that low state, so find out why: a regression since, a different state, or a slower settle.
- Tools in the repo:
  - scripts/measure-native-memory.sh (read its header; `--offscreen`, `WORKLOAD=peers`, CPU columns);
  - scripts/bench-peers.sh;
  - crates/perch-native/AGENTS.md, which you must read before working in that crate.

## Task
1. **Prove the cause before changing behaviour.**
   - Measure idle CPU and wakeups of an isolated release build (`measure-native-memory.sh --build --apps native --states a`, or its pieces).
   - Find what wakes the client at idle:
     - `sample <pid>` (no sudo);
     - timers and intervals in GPUI and the client (frame loop, cursor blink, spinners, polling of the core, git or file watchers, the QuickJS mods' timers, sidebar refresh, usage polling);
     - the core connection;
     - core and perchd at idle (their loops, polling intervals, SQLite, watchers).
   - Rank the wakers by CPU.
   - You may read the owner's running /Applications/perch.app with `ps`, `top -l` and `sample` as evidence. Read only: no input, no quitting, no use of its daemon or sockets.
2. **Fix the root causes in the shared code**, not per caller. Idle means:
   - no frames drawn when nothing changed;
   - no polling where an event exists;
   - timers that stop when hidden or idle.
   Keep behaviour: cursor blink and spinners still animate while visible, and agent status still updates.
3. **Leave one runnable check** that fails if idle CPU or idle wakeups regress. For example, an idle-CPU budget in measure-native-memory.sh, or a test that counts frames or timer ticks over N seconds of idle. Name it in docs/TESTING.md.
4. **Report** before and after numbers from the same method:
   - client, core and perchd separately;
   - idle with the window shown (needs the display awake: say so if it was not), hidden, and offscreen.

## Rules
- Work in your worktree. Use conventional commits with no AI references. Don't push, merge or reinstall.
- Isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS for anything you start, and never use the installed app's daemon.
- Never take focus: no window activation and no key or mouse events (the native test platform presses keys without focus).
- Stop every process you start.
- **Report:** /Users/hwiii/Github/perch/plans/reports/debug-261130-2136-native-idle-cpu.md. Cover cause, evidence, fix, before and after, the check, and anything not fixed.
- Write complete sentences.
- Working directory: your worktree of /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
