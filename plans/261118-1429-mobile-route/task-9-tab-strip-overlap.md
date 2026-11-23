# Native tab strip: tabs overlap when the lead tab is focused

Own worktree/branch `nm/strip-overlap` from `main`. Read `AGENTS.md`, `crates/perch-native/AGENTS.md`, `docs/NATIVE.md`,
`docs/TESTING.md`. Ask the owner before anything takes focus; never touch the installed app; never push.
`nm/subsession-layout` (another session) is changing where sub-session tabs go in the strip: keep your diff narrow and say
in your report if the cause sits in code that branch also touches.

Owner report, screenshot `assets/tab-strip-overlap.png` (installed perch.app): after sub-sessions were reopened (a lead
`/resume` with four children: "Sub-session layout", "Quickchat, no project", "iOS GPUI spike", "Session self-titles", plus
an `/ak-debu…` session), the strip draws tabs on top of each other: "Sub-session layout" and "/ak-debu'/Users/…" overlap and
the focused lead tab is not visible at all; the strip starts mid-way with empty space on the left. It looks normal when
another tab is focused; it breaks only while the lead tab is focused.
Suspects: the strip's scroll-into-view of the focused tab, a hidden/collapsed tab still taking or not taking width, layout
measured before the shared-tabs row arrived, the separator logic around the focused tab, or the sub-session placement in
the shared tabs order (a tab listed twice or an id that is both a lead and a child). Reproduce in a window test (real core
child, scratch dirs): a lead with four children and one more session, focus the lead, read the tab boxes' bounds and assert
no overlap and the focused tab fully visible. Prove the cause, fix it once, keep the test.
Checks: cargo test -p perch-native (lib + new test + tab harnesses), npm test if stock-ui changes, fmt, clippy.
Report via perch report: cause (file:line), commits, checks, Status.
