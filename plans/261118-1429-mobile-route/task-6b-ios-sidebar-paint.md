# iOS spike, part 2: why the stock sidebar paints nothing

Continue in the existing worktree /Users/hwiii/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-6 (branch nm/ios-spike; cd there). Read its spike report
(plans/261118-1429-mobile-route/task-6a-spike-report.md on that branch), task-6-ios-research.md, plan.md decision E and the
"Status notes" at the end of plan.md (in the main checkout), AGENTS.md, crates/perch-native/AGENTS.md.
State: GPUI 0.3.13 window/touch/keyboard pass on the iOS simulator; libghostty Vt renders; gpui-shell on the QuickJS
interpreter (Cranelift off) draws the example mod; the stock sidebar mounts React and builds its 50 KB description in ~250 ms
but nothing paints. Goal: prove why, on the simulator only (headless simctl, screenshots as evidence). Compare against the
desktop path: the same sidebar description through perch-native's own host on macOS can be checked headless with an existing
GPUI test/render harness (crates/perch-native/tests/sidebar_render.rs draws without a window). Bisect the description
(first N elements), check the host stubs the spike provides vs perch-native's host.js/screen.js (layout size, fonts, a missing
host call that throws silently), and the element tree size limits. Do NOT open a macOS window or take focus; if you truly need
one, perch report and wait for the owner. Then make the sidebar paint, commit on nm/ios-spike, update the spike report with
cause and evidence, and give an updated go/no-go and the next step (desktop GPUI bump on its own branch). Commit messages
carry no Co-Authored-By or Claude-Session lines. Report via perch report with Status.
