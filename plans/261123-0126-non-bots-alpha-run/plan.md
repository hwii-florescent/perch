---
title: "Commit main, then every owner-unblocked non-bots item"
status: in-progress
priority: P1
branch: main
created: 2026-11-23
---

# Commit main, then every owner-unblocked non-bots item

Contract (confirmed by the owner 2026-11-23): `brief.md` in this folder. Detailed contracts reused:
[release-finish plan](../261122-1708-release-finish-then-bots/plan.md) phases 2 and 5, [ROADMAP](../../docs/ROADMAP.md)
items 1 to 3, [PUBLIC-ALPHA](../../docs/PUBLIC-ALPHA.md) security and performance gates.

| # | Lane | Owner | Depends on | Status |
|---|---|---|---|---|
| 0 | Review, test and split-commit the working tree on main | review sub-session + lead | none | in progress |
| 1 | Phase 2 polish batches A to F | Sonnet sub-sessions, worktrees | 0 | pending |
| 2 | iOS spike review (read-only, temp worktree test merge) | Opus sub-session | 0 | pending |
| 3 | Quick Open (fuzzy, recent, .gitignore, shared action targets) and Run (saved commands, running state) | Sonnet sub-session, worktree | 0 | pending |
| 4 | Security gate tests and fixes | Opus sub-session, worktree | 0 | pending |
| 5 | Performance evidence on this Mac | Sonnet sub-session | 1, 3 | pending |
| 6a | Remote runtime design | Opus sub-session, read-only | none | in progress |
| 6b | Remote runtime build plus localhost-SSH probe | Opus sub-session, worktree | 6a, 0 | pending |
| 7 | Isolated final review, docs to HEAD, reinstall, cleanup | review sub-session + lead | all | pending |

Landing: each lane's worktree branch is reviewed by the lead (commits read, checks rerun) and merged into local main.
No push, no GitHub issues. Out-of-scope bugs go to `plans/reports/findings-261123-non-bots-run.md`.
