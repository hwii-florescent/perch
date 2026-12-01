# Benchmark: Perch's native client against Orca, T3 Code, Paradev and Emdash

Measured on 2026-11-30 between 20:16 and 21:00 EST (America/New_York) with `scripts/bench-peers.sh --perch` and `scripts/measure-native-memory.sh` (branch `benchmark-perch-vs-electron-peers`). The raw logs are in `/private/tmp/claude-501/-Users-hwiii--perch-worktrees-perch-benchmark-perch-vs-electron-peers/2f0e847e-e34b-4973-9780-9ff54395eed6/scratchpad/bench-full/` (session scratch, which a reboot can clear; the samples themselves are in the appendix).

## Verdict

In every state that could be measured, Perch's total footprint (native client, core and perchd together) was well below every peer's. With terminals drawing, it used 268 to 449 MB against Orca's 954 to 1,126 MB in the same states, between a quarter and two fifths of Orca's footprint, and at idle it used 99 to 137 MB against 293 MB (Paradev), 472 MB (T3 Code), 735 MB (Orca) and 1,969 MB (Emdash). Under the steady-output workload Perch used about a third of Orca's CPU with four terminals (5.1 s against 15.8 s per minute), but idle Perch used more CPU than any peer (about 1.9 s per minute against 0.06 to 1.30 s), and only Orca could be driven past idle.

## Results

Footprint is the median of three `footprint` samples taken 20 s apart after a 60 s settle, summed over the processes listed under Setup. CPU is the change in `ps -o time` (user plus system) over 60 s from the first sample, so 60 s would be one full core. "Drawn" says whether the window was actually rendering: a locked console gives a window no frames.

| App | State | Footprint (MB) | CPU (s per 60 s) | Processes | Drawn |
|---|---|---:|---:|---:|---|
| Perch, window (client + core + perchd) | a. idle, first window | 101.6 (90.0 + 8.1 + 3.5) | 2.05 (1.88 + 0.16 + 0.01) | 3 | no: console locked |
| Perch, window | b. one terminal | 122.3 (92.0 + 18.3 + 12.0) | 2.26 (1.93 + 0.24 + 0.09) | 3 | no: console locked |
| Perch, window | c. four terminals | 449.4 (328.9 + 70.0 + 50.5) | 5.10 (4.32 + 0.56 + 0.22) | 3 | yes |
| Perch, window | d. full-screen TUI | 315.2 (283.2 + 19.9 + 12.1) | 2.86 (2.63 + 0.21 + 0.02) | 3 | yes |
| Perch, offscreen renderer | a. idle | 99.1 (87.1 + 8.5 + 3.5) | 1.65 (1.50 + 0.15 + 0.00) | 3 | yes, every 16 ms |
| Perch, offscreen renderer | b. one terminal | 272.5 (239.7 + 19.3 + 13.5) | 5.68 (5.26 + 0.34 + 0.08) | 3 | yes, every 16 ms |
| Perch, offscreen renderer | c. four terminals | 354.1 (281.4 + 42.5 + 30.2) | 12.80 (12.08 + 0.50 + 0.22) | 3 | yes, every 16 ms |
| Perch, offscreen renderer | d. full-screen TUI | 268.0 (234.0 + 20.2 + 13.8) | 2.80 (2.57 + 0.22 + 0.01) | 3 | yes, every 16 ms |
| Orca 1.4.284 | a. idle, first window | 734.5 | 1.30 | 8 | yes |
| Orca 1.4.284 | b. one terminal | 1,023.2 | 7.48 | 8 | yes |
| Orca 1.4.284 | c. four terminals | 1,125.6 | 15.83 | 8 | yes |
| Orca 1.4.284 | d. full-screen TUI | 953.8 | 3.56 | 8 | yes |
| T3 Code 0.1.13 | a. idle, first window | 471.8 | 0.44 | 6 | yes |
| Paradev 2.0.13 | a. idle, first window (sign-in) | 293.3 | 0.06 | 5 | yes |
| Emdash 1.2.13 | a. idle, first window | 1,968.6 | 0.39 | 20 | yes |

How to read the Perch rows:

- The window rows for a and b were taken while the console was locked and the display asleep, so the window drew nothing and those footprints understate a visible window. A shorter run earlier the same evening, with the console unlocked (5 s settle, two samples 3 s apart), gave 137.2 MB at idle (124.8 + 8.9 + 3.5) and 297.7 MB with one shown terminal (279.2 + 12.2 + 6.3); that terminal was static rather than running the loop.
- The offscreen rows use `examples/measure_offscreen`, the same client with GPUI's headless Metal renderer presenting every 16 ms whether or not anything changed. It draws regardless of the lock, so its footprints are the most complete Perch set, but its CPU overstates a real window (compare c: 12.08 s offscreen against 4.32 s for the drawn window).
- Compared with Orca in the same states, Perch's footprint was 3.4 to 3.8 times smaller with one terminal (Perch 272.5 or 297.7 MB), 2.5 to 3.2 times smaller with four terminals, and 3.0 to 3.6 times smaller with `top`. Perch's CPU was a third of Orca's with four terminals and 20 % lower with `top` (2.86 s against 3.56 s). With one terminal, Perch's CPU lies between 2.26 s (not drawn) and 5.68 s (offscreen), against Orca's 7.48 s.
- Idle CPU is the result that makes Perch look worse: its client used 1.5 to 2.0 s per minute in state a in every mode, hidden, locked or offscreen, which is more than Orca (1.30 s), T3 Code (0.44 s), Emdash (0.39 s) and Paradev (0.06 s). `docs/evidence/perf-2026-11.md` recorded 1.3 % CPU and 125 wakeups per second, then 0.01 to 0.13 %, for a real window. This run's 60 s settle did not reach that low state, and the cause was not investigated.

## Setup

**Machine:** MacBook Pro (Mac16,8), Apple M4 Pro with 14 cores (10 performance and 4 efficiency), 24 GB, macOS 27.2 (26B123). The built-in display is 3024 by 1964 pixels (Retina, 1512 points wide). Power and load were not controlled; the owner was using the Mac while the peers ran.

**Perch:** release builds of `perch-native`, `perch-core` and `examples/measure_offscreen` from commit d3ca2dc9 (`measure-native-memory.sh --build`). The scripts run their own core and perchd with private `HOME`, `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS` in a scratch directory. They never use the installed `/Applications/perch.app` or its daemon. The client runs with `PERCH_NATIVE_TEST=1`, so its 1512 by 949 window is ordered in without being activated. Each shell runs the same workload as the peers: the `date; ls -la /usr/bin | head -40; sleep 0.2` loop in b and in all four panes of c, and `top -s 1` in d.

**Peers:** each was downloaded from its project's official GitHub releases page, checked with `codesign -dv --verbose=2` and `spctl -a -vvv`, and copied into `/Applications` from the DMG. None needed admin rights. All four are notarized and accepted by Gatekeeper.

| App | Version (Electron) | Download URL | SHA-256 of the DMG | Signed by |
|---|---|---|---|---|
| Orca | 1.4.284 (45.4.1) | https://github.com/stablyai/orca/releases/download/v1.4.284/orca-macos-arm64.dmg | `ecf5bde6a0bf45feae9d907bfc4d3dfb90859bc138cc9c15069d6fa430f3bbeb` | Lovecast LLC (6CX3WHS9HZ), notarization stapled |
| T3 Code (Beta) | 0.1.13 (44.10.1) | https://github.com/pingdotgg/t3code/releases/download/v0.1.13/T3-Code-0.1.13-arm64.dmg | `dfdc4e87a7e56ac11fb5c7ec3cf608db854b3e9c4f755acc75b13f266a9478fa` | T3 Tools, Inc. (ARK85ZXQ4Z), notarization stapled |
| Paradev | 2.0.13 (44.10.0) | https://github.com/ParadevAI/Paradev/releases/download/desktop-v2.0.13/Paradev-2.0.13-arm64.dmg | `7236894906a094830bc2b5ec725ed365ccecd41a0ef4527a3bd123e9a45777ad` | Satya Patel (2HVBK29S3C), notarization stapled |
| Emdash | 1.2.13 (40.10.2) | https://github.com/generalaction/emdash/releases/download/v1.2.13/emdash-arm64.dmg | `8d211435f224cff658e8db3dabc71290c8b274c0a2c000757d923c523ff9cefb` | Arne Strickmann (2AZ6648627), notarized |

Each peer was started with `open -g -n` on a scratch profile: Orca with `--user-data-dir`, `--orca-background-open` and `ORCA_USER_DATA_PATH` for its CLI; T3 Code with `T3CODE_HOME`; Paradev with `SUPERSET_HOME_DIR`, `PARADEV_HOME_DIR` and `--user-data-dir`; Emdash with `EMDASH_USER_DATA_DIR`. Orca's terminals were made only with its bundled CLI (`Contents/Resources/bin/orca`): `terminal send` runs the loop or `top -s 1` in the terminal Orca opens at start, and three `terminal split --command` calls make the other three panes of c. Each app was stopped by `kill -TERM` on its own main process, then `launchctl bootout` of the launchd job it had registered (Orca's terminal daemon), then TERM on any of its own processes that remained. After every app and at the end, no process from these bundles or scratch profiles remained and no launchd job of theirs was loaded.

**Processes counted.** A process was counted when its executable is inside the app's bundle or its command line names the app's scratch profile; its descendants were listed but not counted. Shells and the workload they run are not counted for any app, Perch included. These are the counted processes, with their footprint in the first idle sample:

- **Perch (3):** `perch-native` (the client), `perch-core` (headless) and `perchd`. The window rows count the client; the offscreen rows count `measure_offscreen` instead.
- **Orca (8):** main process (213 MB), GPU helper (271 MB), renderer (146 MB), node service utility (52 MB), terminal daemon `Orca Agents daemon-entry.js` (46 MB; launchd job `com.stablyai.orca.terminal.<id>.v65`, which outlives the app until booted out), `parcel-watcher-process-entry.js` (15 MB), network service (9 MB) and `chrome_crashpad_handler` (2 MB). Listed but not counted: the `login` and `zsh` of each terminal, a `/bin/sh` running `/usr/bin/log stream` that watches TCC prompts, and a `git` fetch of Orca's community plugins.
- **T3 Code (6):** main process (97 MB), its server, the app binary run as Node with `compileCache.cjs` (206 MB), renderer (122 MB), GPU helper (37 MB), network service (8 MB) and `t3-resource-monitor` (3 MB).
- **Paradev (5):** main process `Superset` (126 MB), renderer (120 MB), GPU helper (38 MB), network service (9 MB) and `chrome_crashpad_handler` (3 MB). Its pty-daemon did not start in the idle state.
- **Emdash (20):** main process (199 MB), renderer (177 MB), GPU helper (84 MB), network service (7 MB) and 16 Node utility processes, one per runtime: workspace-registry (164 MB), file-search (163 MB), automations (163 MB), conversations (163 MB), pull-requests (158 MB), agent-config (84 MB), tui-agents (80 MB), acp (79 MB), git (60 MB), files (57 MB), terminals (57 MB), scripts (56 MB), mementos (55 MB), host-settings (55 MB), fs-watch (55 MB) and resource-usage (54 MB). Its workspace-server did not start in the idle state.

## Limits

- **Only Orca reached states b to d.** T3 Code's documented CLI (`t3`) manages servers, threads and workflows but has no command that opens a terminal. Paradev's first window is its sign-in screen, and its terminals are behind an account. Emdash has no CLI. Under the rules, all three were measured idle only, so their terminal costs are unknown. Their idle footprints still bound them from below: T3 Code and Emdash at idle already exceeded Perch with four drawn terminals.
- **Console lock.** The owner's console was locked for parts of the run. Perch's window states a and b ran while it was locked and the display was asleep, so those two rows understate a drawn window; the offscreen rows and the short unlocked run cover them. Perch's window c and d and every peer state ran with the console unlocked (each peer row records this); the offscreen renderer draws whether or not the console is locked. A full rerun with the console unlocked and the display awake would give one consistent set; the command is `scripts/bench-peers.sh --perch`.
- **Perch's core and perchd carry earlier states.** `measure-native-memory.sh` uses one core and one perchd for the whole pass. It makes two sessions first (the second runs `top` in d), and each c run adds three split sessions that stay alive. So in window c, the core and perchd held eight sessions, of which only four were in the window: three were left from the hidden-window c run just before and one from d. They also held the scrollback of earlier states. Perch's core and perchd figures are therefore an upper bound. The offscreen c row, with five sessions, is the closer match to Orca's four terminals.
- **Orca's first window.** Orca opens its onboarding dialog ("How do you want to work with agents?") over the workspace and a terminal in the home directory. It was left as is, because answering it would need UI input. Orca's idle state therefore includes one idle shell, and its terminals ran behind the dialog. Orca also fetched its community plugin repository with `git` during the idle state.
- **Window sizes.** The script does not resize windows, since that would need UI scripting. Orca, Paradev and Perch opened at 1512 by 949 points, T3 Code at 1100 by 780, and Emdash at 1400 by 900.
- **T3 Code's Electron profile is shared.** `T3CODE_HOME` isolates its server state, but its Electron profile is fixed at `~/Library/Application Support/t3code-v2`, which the benchmark created in the owner's account and left in place.
- **Summing footprints.** Each process's physical footprint was added, as the brief asks. Memory shared between processes, such as IOSurfaces passed between an Electron GPU helper and its renderer, can be counted twice. This applies the same way to every app.
- **Variation.** This is one run on one machine with the owner active. Emdash's third sample was 364 MB lower than the first two (1,604.6 MB against about 1,969 MB); the median was used. Orca's idle samples fell from 754.6 to 715.8 MB over 40 s.
- **Focus.** `open -g` keeps Orca and Perch in the background, but T3 Code, Paradev and Emdash activate themselves when their windows show. Before launching each of them, the script waited until the keyboard and mouse had been idle for 20 s. Each was frontmost for about two minutes, at 20:43 (T3 Code), 20:45 (Paradev) and 20:47 (Emdash), while the owner's Perch app was frontmost before and after. At 20:28, right after the owner unlocked, the measured Perch window was frontmost twice for a few seconds. The client's own launch check saw no activation, so this was most likely a click. Every change of the frontmost app is in `frontmost.log`.
- **Paradev's network prompt.** Paradev made macOS ask for Local Network access during the exploratory runs. The prompt was left for the owner and was not answered.
- **Orca was already installed.** `/Applications/Orca.app` was version 1.4.220 before this work. It was replaced with 1.4.284 from the official release, and the old copy is in the scratch directory.
- **Conductor was skipped.** Its documentation says to download it and sign in before use, so it cannot reach an idle window without an account.
- **No agents.** No app was signed in, no credentials were entered, and no agent turn ran in any app.

## Appendix: raw samples

Peers (median footprint, CPU over 60 s; process lists and per-sample breakdowns are in `raw.log`):

- orca 1.4.284, state a: Orca reported 1 terminal(s) before the settle.
- orca 1.4.284, state a: 754.6 734.5 715.8 MB; CPU 1.30 s over 60 s.
- orca 1.4.284, state b: Orca reported 1 terminal(s) before the settle.
- orca 1.4.284, state b: 1058.8 1023.2 1011.2 MB; CPU 7.48 s over 60 s.
- orca 1.4.284, state c: Orca reported 4 terminal(s) before the settle.
- orca 1.4.284, state c: 1148.5 1120.9 1125.6 MB; CPU 15.83 s over 60 s.
- orca 1.4.284, state d: Orca reported 1 terminal(s) before the settle.
- orca 1.4.284, state d: 1007.7 953.8 936.8 MB; CPU 3.56 s over 60 s.
- t3 0.1.13, state a: 473.7 471.7 471.8 MB; CPU 0.44 s over 60 s.
- paradev 2.0.13, state a: 295.3 293.3 287.4 MB; CPU 0.06 s over 60 s.
- emdash 1.2.13, state a: 1970.2 1968.6 1604.6 MB; CPU 0.39 s over 60 s.

Perch, window (`perch.log`; the hidden-window rows are the same client with its window hidden):

- native a window hidden client samples: 90.0 90.0 90.0 MB; CPU 1.96 s over 60 s.
- native a window hidden core samples: 8.3 8.1 8.1 MB; CPU 0.15 s over 60 s.
- native a window hidden daemon samples: 3.5 3.5 3.5 MB; CPU 0.01 s over 60 s.
- native a window shown client samples: 90.0 90.0 90.0 MB; CPU 1.88 s over 60 s.
- native a window shown core samples: 8.1 8.1 8.1 MB; CPU 0.16 s over 60 s.
- native a window shown daemon samples: 3.5 3.5 3.5 MB; CPU 0.01 s over 60 s.
- native b window hidden client samples: 91.3 91.3 91.3 MB; CPU 1.75 s over 60 s.
- native b window hidden core samples: 16.3 16.8 17.1 MB; CPU 0.24 s over 60 s.
- native b window hidden daemon samples: 11.5 11.7 11.8 MB; CPU 0.09 s over 60 s.
- native b window shown client samples: 92.0 91.9 92.0 MB; CPU 1.93 s over 60 s.
- native b window shown core samples: 18.1 18.3 19.0 MB; CPU 0.24 s over 60 s.
- native b window shown daemon samples: 12.0 12.0 12.4 MB; CPU 0.09 s over 60 s.
- native d window hidden client samples: 91.3 91.2 91.2 MB; CPU 1.79 s over 60 s.
- native d window hidden core samples: 19.0 19.0 19.0 MB; CPU 0.19 s over 60 s.
- native d window hidden daemon samples: 12.0 12.0 12.0 MB; CPU 0.02 s over 60 s.
- native d window shown client samples: 260.5 283.2 283.2 MB; CPU 2.63 s over 60 s.
- native d window shown core samples: 19.8 19.9 20.0 MB; CPU 0.21 s over 60 s.
- native d window shown daemon samples: 12.1 12.1 12.1 MB; CPU 0.02 s over 60 s.
- native c window hidden client samples: 91.8 91.7 91.7 MB; CPU 1.32 s over 60 s.
- native c window hidden core samples: 41.3 43.5 44.8 MB; CPU 0.36 s over 60 s.
- native c window hidden daemon samples: 30.7 32.0 32.7 MB; CPU 0.24 s over 60 s.
- native c window shown client samples: 328.4 329.8 328.9 MB; CPU 4.32 s over 60 s.
- native c window shown core samples: 67.9 70.5 70.0 MB; CPU 0.56 s over 60 s.
- native c window shown daemon samples: 50.1 51.8 50.5 MB; CPU 0.22 s over 60 s.

Perch, offscreen renderer (`perch-offscreen.log`):

- native a offscreen client samples: 87.1 87.1 87.1 MB; CPU 1.50 s over 60 s.
- native a offscreen core samples: 8.5 8.6 8.5 MB; CPU 0.15 s over 60 s.
- native a offscreen daemon samples: 3.5 3.5 3.5 MB; CPU 0.00 s over 60 s.
- native b offscreen client samples: 239.6 239.7 239.9 MB; CPU 5.26 s over 60 s.
- native b offscreen core samples: 18.9 19.3 19.7 MB; CPU 0.34 s over 60 s.
- native b offscreen daemon samples: 13.3 13.5 13.6 MB; CPU 0.08 s over 60 s.
- native d offscreen client samples: 234.0 234.0 236.7 MB; CPU 2.57 s over 60 s.
- native d offscreen core samples: 20.2 20.3 20.2 MB; CPU 0.22 s over 60 s.
- native d offscreen daemon samples: 13.8 13.8 13.8 MB; CPU 0.01 s over 60 s.
- native c offscreen client samples: 281.3 281.4 282.5 MB; CPU 12.08 s over 60 s.
- native c offscreen core samples: 41.3 42.5 44.2 MB; CPU 0.50 s over 60 s.
- native c offscreen daemon samples: 29.3 30.2 31.6 MB; CPU 0.22 s over 60 s.

Perch, short unlocked run before the full run (5 s settle, two samples 3 s apart, CPU over 5 s, static terminal content; from 20:08:47 the console was locked, so the window rows for d and c did not draw):

- native a window hidden client samples: 97.4 97.4 MB; CPU 0.13 s over 5 s.
- native a window hidden core samples: 8.5 8.5 MB; CPU 0.01 s over 5 s.
- native a window hidden daemon samples: 3.5 3.5 MB; CPU 0.00 s over 5 s.
- native a window shown client samples: 124.8 124.8 MB; CPU 0.15 s over 5 s.
- native a window shown core samples: 8.9 8.9 MB; CPU 0.01 s over 5 s.
- native a window shown daemon samples: 3.5 3.5 MB; CPU 0.00 s over 5 s.
- native b window hidden client samples: 98.4 98.4 MB; CPU 0.13 s over 5 s.
- native b window hidden core samples: 9.9 9.9 MB; CPU 0.02 s over 5 s.
- native b window hidden daemon samples: 4.4 4.5 MB; CPU 0.01 s over 5 s.
- native b window shown client samples: 279.0 279.5 MB; CPU 0.33 s over 5 s.
- native b window shown core samples: 12.0 12.5 MB; CPU 0.03 s over 5 s.
- native b window shown daemon samples: 6.1 6.6 MB; CPU 0.01 s over 5 s.
- native d window hidden client samples: 98.1 98.2 MB; CPU 0.16 s over 5 s.
- native d window hidden core samples: 13.4 13.0 MB; CPU 0.01 s over 5 s.
- native d window hidden daemon samples: 7.3 7.3 MB; CPU 0.00 s over 5 s.
- native d window shown client samples: 98.7 98.7 MB; CPU 0.13 s over 5 s.
- native d window shown core samples: 13.0 13.0 MB; CPU 0.01 s over 5 s.
- native d window shown daemon samples: 7.3 7.3 MB; CPU 0.00 s over 5 s.
- native c window hidden client samples: 98.4 98.4 MB; CPU 0.09 s over 5 s.
- native c window hidden core samples: 15.6 17.3 MB; CPU 0.03 s over 5 s.
- native c window hidden daemon samples: 9.7 11.4 MB; CPU 0.02 s over 5 s.
- native c window shown client samples: 98.7 98.7 MB; CPU 0.08 s over 5 s.
- native c window shown core samples: 21.3 23.0 MB; CPU 0.03 s over 5 s.
- native c window shown daemon samples: 15.0 16.7 MB; CPU 0.02 s over 5 s.

Status: DONE_WITH_CONCERNS
Summary: Perch's total footprint was 2.5 to 3.8 times smaller than Orca's in every terminal state and below every peer at idle, and its CPU was a third of Orca's with four busy terminals. Its idle CPU was higher than every peer's.
Concerns/Blockers: Perch's window states a and b were measured with the console locked, so they need a rerun with the display awake. T3 Code, Paradev and Emdash could only be measured idle. Perch's idle CPU (1.5 to 2.0 s per minute) needs a look.
