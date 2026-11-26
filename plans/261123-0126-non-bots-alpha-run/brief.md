Objective: Review, test and split-commit the in-flight work on main, then deliver all non-bots, owner-unblocked work, landing each piece on local main.
Done means:
 0. All 85 tracked changes are committed in topic commits, plus one docs(plans) commit for untracked plans/reports. An isolated review report exists, and cargo test -p perch-native --lib, npm test and clippy show no new failures.
 1. Every open ledger row (V12, V13, P1-P6, P9, P10) is "fixed <commit>" with a test, or "deferred: <reason>". The parity gate exits 0 with accepted-failures.json no longer than before.
 2. plans/reports/code-review-*-ios-spike.md holds the findings, the merge cost from a test merge in a temp worktree, and the five decisions for you. The spike is not merged.
 3. Quick Open does fuzzy ranking, shows recent files and honours .gitignore; menu, shortcut and palette share action targets. Run has saved project commands and a running/exited state in Navigator. Each has tests.
 4. Security gate tests exist and pass: Origin/Host/auth on WS, HTTP and binary endpoints, plus adversarial Markdown/SVG. Real gaps are fixed. Evidence is in docs/evidence/.
 5. docs/evidence/perf-2026-11.md records startup, memory and idle CPU for 0/1/5/20 terminals, and throughput, on this Mac. Anything needing focus is marked not measured.
 6. Owned remote shell/agent routing with incarnation reconciliation, remote background worktree jobs and a bounded authenticated remote download are built and pass core tests plus a localhost-SSH probe. D3 stays marked unproven.
 8. (Added by the owner 2026-11-23) Settings cleanup: every batch of settings-cleanup-proposal.md is built, including the G3 and H5 renames (docs and CLI help updated) and the Hosts Edit panel with "Forward my SSH agent"; the live sub-session range stays 1-16; the parity gate and web/native tests pass.
 7. An isolated final review is clean, ROADMAP and PUBLIC-ALPHA match HEAD, /Applications/perch.app is rebuilt, and no worktree or process from this run is left behind.
Out of scope: bots (nm/bots-merge), phase 3 cloud VM, phase 4 signing/DMG/README, merging the iOS spike, push/PRs/issues, the Tauri reinstall, P8, the user study, a hosted relay.
Constraints: AGENTS.md (perch spawn, max 4 sub-sessions; live turns only on claude-haiku-4-5 or gpt-5.6-luna; isolated PERCH_* env; no focus-taking; protocol parity; PERCH: marks in vendored code); conventional commits without AI refs; never stash or reset others' files.
Stop and ask only if: a destructive action not named here; a change to a Done-means item; spending money or posting externally; a failure unexplained after an advisor pass; a UX change that contradicts DECISIONS.md.
Owner decisions 2026-11-23: Git clean filters stay on (accepted risk, DECISIONS 2026-11-23); Settings cleanup added (item 8).
