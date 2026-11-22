---
title: "macOS release readiness for native Perch"
description: "Make the native GPUI Perch outsider-ready: UX audit and fixes, cleanup, a real cloud remote test, perch CLI learnings from Orca, README and release build."
status: pending
priority: P1
effort: 2-3w
branch: main
tags: [native, ux, remote, cli, release]
blockedBy: []
blocks: []
created: 2026-11-21
---

# macOS release readiness

## Outcome

Someone outside the project can install the native Perch on macOS, use the core screens
(sidebar, tabs, terminal, Files, Git/review, chat, settings, phone pairing) without hitting a
known bug or an odd interaction, connect to a remote Linux core in the cloud, and read a README
that explains what Perch is. The docs, ROADMAP above all, describe what actually ships.

## Constraints

- Fix stock screens in `packages/web/src/stock-ui/<id>/` and re-export with `npm run build`.
  Never fork them inside `crates/perch-native/mods/`. Data and commands are fixed in Rust.
- Script time budgets and the no-script-per-pointer-move rule in `crates/perch-native/AGENTS.md`.
- Bug fix means a proven root cause plus one regression test (window test, jsdom or Rust unit).
  Fix the shared component once, not each caller.
- Probes isolate `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS`; never the installed
  app's daemon. Read-only screenshots of the owner's running app are allowed (owner 2026-11-21);
  ask before anything takes focus.
- Live agent turns only on `claude-haiku-4-5` or `gpt-5.6-luna`. Never push.
- After the lead reviews a batch, rebuild and reinstall with `scripts/reinstall-desktop-native.sh`.

## Non-goals

Bots (a later feature), Orca's run/task/gate orchestration model, browser automation and computer
use, Windows and Linux client builds, a hosted relay (wanted but unfunded; user-deployed relays
stay the path).

## Phases

| # | Phase | Owner model | Depends on | Status |
|---|---|---|---|---|
| 1 | [UX audit sweep and bug ledger](phase-01-ux-audit-ledger.md) | Opus | none | done (80088e96) |
| 2 | [Known bugs: narrow Git view, inline comments, dropdown toggle](phase-02-known-bugs.md) | Sonnet | none | done (c4d06b96..5c906a39) |
| 3 | [Ledger fixes in batches](phase-03-ledger-fixes.md) | Sonnet | 1 | in progress |
| 4 | [Cleanup scan and docs truth](phase-04-cleanup-and-docs.md) | Opus | none (lands after 2) | done (8a385103..537344ba) |
| 5 | [Remote server on a real cloud VM](phase-05-remote-cloud-test.md) | Opus | owner creates the VM | blocked |
| 6 | [perch CLI learnings from Orca](phase-06-perch-cli-learnings.md) | Sonnet | none | done (3442c866..340558fa) |
| 7 | [README and release build](phase-07-readme-and-release.md) | lead | 2, 3, 4, 5, 8 | pending |
| 8 | [Port the Chat (UI) view and Project home to native](phase-08-native-chat-and-project-home.md) | Opus | 2, 6, Git view budget fix | pending |

Phases 1, 2, 4 and 6 can run at the same time; they touch different files. Phase 2 owns
`stock-ui/review`, `stock-ui/select`, `components/ui/select*` and the native diff host. Phase 4
must not edit those until phase 2 lands. Phase 3 picks files from the ledger and checks for
conflicts with running phases before starting.

## Acceptance criteria

- [ ] Git/review is usable at 300 px drawer width: no overlapping or clipped header controls, the
      diff scrolls horizontally rather than clipping silently. Window test at that width.
- [ ] An inline comment composer and comment cards stay attached to their diff line while the diff
      scrolls, and match the approved visual language. Regression test.
- [ ] Every dropdown closes when its trigger is pressed again, by mouse and by keyboard. One test on
      the shared select.
- [ ] `plans/.../ux-ledger.md` exists; every entry is fixed with a test or deferred with a reason.
- [ ] ROADMAP's native section and the "Still Tauri-only" list match the installed app.
- [ ] A cloud Linux VM runs a headless core; from the Mac: connect, browse files, Git review, a
      terminal, disconnect and reconnect with no relaunch, and clean teardown. Evidence file in `docs/evidence/`.
- [ ] `perch guide` core text is under about 120 lines with topics; `--json` on every read command;
      `perch report --outcome`; `perch open`.
- [ ] Root `README.md` and a signed native build installed from a clean account.
- [ ] `cargo test -p perch-native --lib`, touched window tests, `npm test`, `cargo clippy` show no new failures.

## Execution

The lead (this session) puts each phase in front of the owner with `perch suggest`, reviews each
sub-session's commits, runs the checks above, then reinstalls the native app. Phase 5 starts only
after the owner gives SSH access to a VM (setup in the phase file).

## Evidence behind this plan

- Research report (competitors, CLI comparison): `plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`
- Orca CLI: https://orca.dev/docs/cli/reference, https://orca.dev/docs/cli/orchestration
- Owner screenshot 2026-11-21 of the Git view at narrow width (header controls overflow, branch chip
  overlapped, diff lines clipped).

## Unresolved questions

- Which cloud VM the owner creates (Oracle Always Free ARM or GCP e2-micro); phase 5 waits on it.
- Whether the release build is signed with the existing Developer ID and notarized (phase 7).
