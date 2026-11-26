---
title: "Commit main, then every owner-unblocked non-bots item"
status: completed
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
| 0 | Review, test and split-commit the working tree on main | review sub-session + lead | none | done (cd2b29e5..c9e9c2d2) |
| 1 | Phase 2 polish batches A to F | Sonnet sub-sessions, worktrees | 0 | done: all batches merged (screen polish 5e4be4c6, editor and tabs 4647ca13, navigator parity 93a7f150) |
| 2 | iOS spike review (read-only, temp worktree test merge) | Opus sub-session | 0 | done: plans/reports/code-review-261123-ios-spike.md (five decisions await the owner) |
| 3 | Quick Open (fuzzy, recent, .gitignore, shared action targets) and Run (saved commands, running state) | Sonnet sub-session, worktree | 0 | done: merged into main |
| 4 | Security gate tests and fixes | Opus sub-session, worktree | 0 | done: merged (de656ea3); git filters kept on by the owner |
| 5 | Performance evidence on this Mac | Sonnet sub-session | 1, 3 | done: docs/evidence/perf-2026-11.md; one gate ticked; attach hang fixed in perchd (3b8b2b3d) |
| 6a | Remote runtime design | Opus sub-session, read-only | none | done: remote-runtime-design.md |
| 6b | Remote runtime build plus localhost-SSH probe | Opus sub-session, worktree | 6a, 0 | done: A-F merged, localhost-SSH probe; D3 unproven (no real host) |
| 8 | Settings cleanup, all four batches (owner, 2026-11-23) | Sonnet sub-session, worktree | 1 (A, C, D) | done: merged (b74a2fed) |
| 7 | Isolated final review, docs to HEAD, reinstall, cleanup | review sub-session + lead | all | done: three Opus reviews, 17 findings fixed (3324ec17), parity gate PASS 394/430 with 36 accepted, docs 6fe23aaf, app reinstalled 2026-11-26 |

Landing: each lane's worktree branch is reviewed by the lead (commits read, checks rerun) and merged into local main.
No push, no GitHub issues. Out-of-scope bugs go to `plans/reports/findings-261123-non-bots-run.md`.

## Decisions made by the lead

- The 48 formatting-only vendored gpui-kit files were committed alone (f33bbdb1) rather than discarded, because the
  brief says every tracked change is committed and discarding is irreversible; `git revert f33bbdb1` drops them.
  The untracked `vendor/gpui-kit/Cargo.lock` (a by-product of that fmt run) is left uncommitted.
- Review findings fixed before commit: the notices line for `text_tooltip`, stale comments after `go_to`, native
  typings `shortcut`, and Workspace redraws only when the hints change. The tooltip-key web test was skipped as trivial.
- Remote design questions: a different process is attached only on a person's click; a remote download is capped at
  256 MiB (marked `ponytail:`).
- The tunnel's `-A` agent forwarding is the security lane's fix, not the remote lane's.
- The final review was split into three isolated Opus reviews (core security/Run/Quick Open, remote runtimes, native
  client/screens/settings) because the run spanned 264 files; every finding was fixed with a regression test.
- "Forward my SSH agent" now also applies to SSH-only agent tabs (their own connection with -A), rather than hiding
  the switch, because agents run git there.
- The 2,048-message web viewer queue cap stays: it disconnects a viewer about 2 MiB behind, which then reconnects and
  replays (designed bounded-queue behaviour); a byte-led bound is a possible follow-up.
