# Brief: install Perch's Electron peers in this macOS account and benchmark them against Perch

Report: /Users/hwiii/Github/perch/plans/reports/benchmark-261130-1943-perch-vs-electron-peers.md
Context:
- /Users/hwiii/Github/perch/plans/261130-1616-launch-and-demo-videos/plan.md, phase 2.
- /Users/hwiii/Github/perch/plans/reports/research-261130-1437-perch-position-editors-ades.md.

## Task
The owner wants a fair, rerunnable memory and CPU comparison: Perch's native client against Orca, T3 Code, Paradev (formerly Superset) and Emdash. Conductor is optional, only if it reaches an idle window without signing in. The owner has approved installing these apps in this macOS user account and leaving them installed.

## Rules
- **Downloads:**
  - Only from each project's official GitHub releases or official domain.
  - Before installing, check the signature and notarization (`codesign -dv --verbose=2`, `spctl -a -vvv`). Record the version, the download URL and the SHA-256.
  - Install into /Applications. If an installer needs admin rights (sudo or a .pkg), stop and report.
- **Launching:**
  - Use `open -g` so an app does not take focus.
  - Never post key or mouse events, never script the UI (no osascript, System Events or cliclick), and never send AppleEvents to an app; they make macOS ask the owner. Windows appearing is approved.
- **No accounts and no paid turns:**
  - Never sign in, never enter credentials, and run no paid agent turns.
  - If an app needs an account before it shows a terminal, measure only its idle state and say so.
- **Terminals inside the peers:** create them only through that app's own documented CLI (for example `orca`, `t3`, Paradev's CLI). If an app has no such path, measure idle only.
- **Workload:** the same for every terminal of every app:
  - a steady-output loop: `while :; do date; ls -la /usr/bin | head -40; sleep 0.2; done`;
  - one full-screen `top -s 1`.
- **Measuring:**
  - Physical footprint (`footprint`) summed over everything the app runs: the main process, Electron helpers (GPU, renderer, utility) and background daemons, which keep running after quit by design (Orca's daemon, Paradev's pty-daemon, Emdash's workspace-server).
  - Find the processes by bundle path and parent tree, and list them in the report.
  - After a 60-second settle, take 3 samples 20 seconds apart and use the median.
  - CPU: the change in `ps -o time` over 60 seconds.
- **States:** (a) idle with the first window; (b) one terminal; (c) four terminals; (d) one full-screen TUI. Use only the states each app allows under the rules above.
- **Perch:**
  - Don't measure the installed /Applications/perch.app: the owner is using it with live terminals.
  - Use `scripts/measure-native-memory.sh --build` in your worktree. It runs isolated release builds in states a to d and never takes focus; read its header.
  - Report the native client, the core and perchd separately, and their sum.
- **Cleanup after each app:**
  - Stop it with `kill -TERM` on its own pids, never `killall` or a broad `pkill`.
  - Stop the background daemons it started, then check that none of its processes remain.
  - Never touch any other process. Leave the apps installed.
- **AGENTS.md** applies: isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS for any Perch core you start, and never use the installed app's daemon.

## Deliver
- A script (`scripts/bench-peers.sh`, or extend the existing measurement script) that reruns the peers' measurements. Commit it on your worktree branch with a conventional commit. Don't push, merge or reinstall anything.
- **The report:**
  - **Verdict:** two or three sentences.
  - **Results:** a table of footprint and CPU per app and state.
  - **Setup:** hardware, macOS version, each app's version and SHA-256, and the processes counted for each app.
  - **Limits:** what could not be measured and why.
  - **Raw samples** in an appendix.
- Write complete sentences; no arrow chains. If a result makes Perch look worse, report it plainly.

Working directory: your worktree of /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
