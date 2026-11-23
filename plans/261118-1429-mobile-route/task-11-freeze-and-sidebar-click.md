# Two native responsiveness questions (installed perch.app)

Own worktree/branch nm/responsiveness from main for any fix. Read AGENTS.md, crates/perch-native/AGENTS.md (script budgets),
docs/NATIVE.md, docs/TESTING.md. Never touch the installed app's daemon or core state, never take focus, never push.
Commit messages carry no Co-Authored-By or Claude-Session lines.

## 1. Freeze at about 23:08-23:10 on 2026-11-18: was it Perch or other apps?
Facts so far: the installed window was pid 60019 (perch-native); a new one, pid 64211, started about 23:10:10, so the owner
probably quit or force-quit it. The core (pid 28799) kept running. Keyboard events kept being delivered to 60019 until at
least 23:08:28. A JetsamEvent (memory pressure kill) was logged at 22:49:22 (/Library/Logs/DiagnosticReports/). Several heavy
cargo builds/tests from Perch sub-sessions (a GPUI release build, window-test bisects) were running around then.
Note: in this shell `log` is shadowed; use /usr/bin/log. Find: did 60019 hang (main thread stuck: look for
spindump/hang/"not responding"/ExcUserFault/crash reports, WindowServer unresponsive-app events, perch-native's own logs
under ~/.perch), and how it ended (quit, force quit, crash); system memory pressure, swap, CPU and thermal state at
23:07-23:11 (memorystatus, kernel, powerd/thermal, JetsamEvent around then); which processes used the CPU/memory (cargo,
rustc, Xcode/simctl, other apps). Conclude Perch-caused vs system load, with evidence lines. If Perch-caused, find the code
path (what the main thread was doing) and fix it with a test.

## 2. Sidebar clicks feel delayed, the strip's do not
Switching tabs by clicking the strip is instant; clicking a session row in the sidebar has a noticeable delay (clicks only,
not keyboard shortcuts). Compare the two click paths end to end: stock sidebar row (packages/web/src/stock-ui/sidebar/*,
regenerated into crates/perch-native/mods/sidebar) vs strip tab (stock-ui/tabs/main.tsx): does the sidebar act on mouseup or
after a double-click wait (rows have rename on double-click), a drag threshold, a hold/long-press timer, a core round trip
(focus request awaited before showing), or a full script re-render of the sidebar (mods/react-runtime runtime.mjs dispatch,
screen.js, the 50 ms render budget)? Measure the latency from mouse-down to the new tab drawn on both paths in a native window
test (real core child, scratch dirs, timestamps), prove the cause, make sidebar clicks as fast as the strip's, keep the test
as a regression (sidebar click-to-switch within the strip's latency plus a small margin).
Report via perch report: freeze verdict with evidence, sidebar cause (file:line), commits, checks, Status.
