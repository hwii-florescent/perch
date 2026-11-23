---
title: "Finish the native macOS release, then open the bots track"
description: "Land the in-flight chat work, close the release ledger, run the cloud remote test, ship a signed and notarized native DMG with a README, review the iOS branch, then settle with the owner what a Perch bot is."
status: pending
priority: P1
effort: 6-9d of lead time, plus owner waits
branch: main
tags: [native, release, ux, remote, ios, bots, docs]
blockedBy: []
blocks: []
created: 2026-11-22
---

# Finish the native macOS release, then open the bots track

## Overview

Source: `plans/handoffs/perch-lead-release-then-bots-20261122-1205.md`. This is the lead's execution plan for what
is left of [the release plan](../261121-1519-macos-release-readiness/plan.md) (its phases 3, 5 and 7, which stay the detailed contracts), plus the two
tracks the handoff adds: the iOS branch review and the bots brainstorm. Mode: deep. Phase 1 is planned in full; every
later phase starts with its own scout pass, because the tree moves under several sessions.

## Scope challenge (HOLD SCOPE, no `--yagni`)

- **Already exists:** the reinstall script and procedure, the parity gate, the ledger, `release.yml` (Tauri only),
  phase files 03, 05 and 07 of the release plan, the iOS spike's plan and evidence.
- **Requested:** finish the release, then start bots. Nothing added beyond the handoff's list.
- **Complexity:** six phases with different owners and gates (owner VM, owner signing, owner design). They are not
  merged because each waits on a different person or decision.

## Constraints

Root `AGENTS.md` and `crates/perch-native/AGENTS.md` first. Sub-sessions only through `perch spawn` (Sonnet high for
contained fixes, Opus medium for audits, plans and cross-module bugs; owner cap 8, this run's cap 4). Never push.
Never stash, reset, checkout or fmt others' files in the shared tree; stage only own hunks. Live turns only on
`claude-haiku-4-5` or `gpt-5.6-luna`. Probes isolate `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS`.
Ask before taking focus. Vendored GPUI changes carry `PERCH:` and a `THIRD_PARTY_NOTICES.md` line. Stock screens are
fixed in `packages/web/src/stock-ui/`. Check `docs/DECISIONS.md` before any UX change.

## Non-goals

Bots implementation (phase 6 ends at an approved decision), Orca's run/task/gate model, browser or computer use,
Windows/Linux client builds, a hosted relay, web-only (Tauri) features, the gpui-pre older-page jump patch (owner
has not approved it).

## Phases

| # | Phase | Owner | Depends on | Status |
|---|---|---|---|---|
| 1 | [Land the in-flight chat work and resync the release plan](./phase-01-start.md) | another session (owner) | none | owned elsewhere |
| 2 | [Polish batches, open ledger rows and the tab strip parity](./phase-02-polish-batches-and-tab-parity.md) | Sonnet sub-sessions | 1 | on hold (owner: bots first) |
| 3 | [Remote core on a real cloud VM](./phase-03-remote-cloud-vm-test.md) | Opus sub-session | owner VM | deferred (owner: skip for now) |
| 4 | [Signed native DMG, README and release notes](./phase-04-signed-native-dmg-readme-and-notes.md) | lead | 2, 3, owner signing | blocked (Apple Developer Program not paid yet) |
| 5 | [iOS branch review and owner decisions](./phase-05-ios-branch-review.md) | Opus sub-session | none | on hold (owner: bots first) |
| 6 | [Bots brainstorm and decision](./phase-06-bots-brainstorm-and-decision.md) | lead with owner | none | done: DECISIONS entry and `plans/261122-1731-perch-bots/` on `nm/bots` |

## Dependency map

```text
1 ──> 2 ──┐
          ├──> 4 (also needs owner: Developer ID cert + notary credentials)
owner VM ─> 3 ┘
1 ──> 5 (independent of 2 to 4; touches no main files until merge is approved)
6 runs now (owner 2026-11-22), in its own worktree
```

Owner, 2026-11-22: focus on bots now, in a separate worktree. Phases 2 and 5 resume when the owner says so; phase 3
when a VM exists; phase 4 when the Apple Developer Program is paid. Phase 1 is reviewed by another session.

## Acceptance criteria

- [ ] The scroll-jump work is committed, reviewed on a clean checkout and installed (phase 1).
- [ ] The release plan's phase table and `ux-ledger.md` say what is true at HEAD (phase 1, then each batch).
- [ ] Every open ledger row (V12, V13, P1 to P6, P8 to P10) is fixed with a test, or deferred with a reason the owner
      accepted; the parity gate has no unaccepted failure, `tabs/overflow` included (phase 2).
- [ ] `docs/evidence/remote-cloud-2026-11.md` records steps 1 to 5 of the release plan's phase 5 (phase 3).
- [ ] A Developer ID signed, notarized and stapled DMG of the native app installs and pairs a phone from a clean macOS
      account; root `README.md` matches it; release notes and a local tag exist (phase 4).
- [ ] `nm/ios-spike` has an independent review report and the owner's answers to its five decisions (phase 5).
- [ ] A DECISIONS entry says what a Perch bot is and is not, and a bots plan exists under `plans/`; no bot code (phase 6).
- [ ] After each reviewed batch: touched window tests, `cargo test -p perch-native --lib`, `npm test`, mods-runtime and
      `cargo clippy --workspace --all-targets` with no new failures, then a reinstall, said in the report.

## Red Team Review

Run inline by the lead (the repo routes delegation through `perch spawn`, and a four-session red team of a plan is
not worth its cost). 6 findings with file evidence: 5 accepted, 1 rejected.

| # | Sev | Lens | Finding | Evidence | Disposition |
|---|---|---|---|---|---|
| 1 | High | Assumption | Phase 4 feared the hardened runtime; it is already in use and works. The real notarization gaps are timestamps and the JIT dependency. | `scripts/reinstall-desktop-native.sh:99`, `vendor/gpui-kit/crates/shell/Cargo.toml:30` | Accept, phase 4 |
| 2 | High | Assumption | "Signed with the existing Developer ID" (release plan) is false: only an Apple Development identity exists. | `crates/perch-desktop/tauri.macos.conf.json:4`, `security find-identity` | Accept, plan.md and phase 4 |
| 3 | High | Failure | A pushed tag drafts a Tauri macOS release, not the native app. | `.github/workflows/release.yml:52` | Accept, phase 4 step 3 |
| 4 | Medium | Scope | P8 asks to change an approved design (the stack's "−"). | `docs/DECISIONS.md:186` | Accept, owner question |
| 5 | Medium | Failure | The iOS test merge in the spike's own worktree could disturb another session. | `git worktree list` | Accept, phase 5 |
| 6 | Medium | Security | Phase 3 could need agent credentials on the VM. | release phase 5 steps 1 to 5 use no agent | Reject: none needed; a guard line was added anyway |

### Whole-Plan Consistency Sweep

No plan file still says "existing Developer ID" or treats the hardened runtime as a risk; phase 4's facts, steps and
risks agree. Unverified: P9a's text location (phase 2 scout). No contradictions left.

## Validation Log

### Verification Results
- Claims checked: 13 (release.yml Tauri build, machine.rs asset name, notices lines, DECISIONS "−", Ask agent at
  files.tsx:647, test files, ssh scripts, identity list, notarytool, the guide's 4-per-run cap, reinstall identity
  guard, entitlements, the lib notices test name)
- Verified: 12 | Failed: 0 | Unverified: 1 (P9a)
- Tier: Full (6 phases)

### Session 1 (2026-11-22, owner)

| Question | Answer | Effect |
|---|---|---|
| What happens to `aa0ee13a`'s work? | Another session is reviewing it; start a new worktree for bots instead | Phase 1 owned elsewhere; this lead does not touch those six files |
| Signing | Later: the Apple Developer Program is not paid yet | Phase 4 blocked; no README or notes work now |
| Cloud VM | Skip for now, focus on bots | Phase 3 deferred |
| P8 stack "−" | Keep it | P8 deferred: approved design (DECISIONS 2026-11-18) |

Propagated to phases 1, 2, 3, 4 and 6.

### Whole-Plan Consistency Sweep (session 1)

Phase 6 no longer waits on phases 2 to 4. No phase asks this lead to touch `aa0ee13a`'s files. Phase 4 and plan.md
both say signing waits on the owner's payment.

## Owner decisions this plan waits on

1. Phase 3: which VM, and its `~/.ssh/config` alias.
2. Phase 4: the only signing identity on this Mac is an **Apple Development** certificate. Notarization needs a
   **Developer ID Application** certificate and notary credentials (`xcrun notarytool store-credentials`). Either the
   owner creates them, or the release ships ad-hoc/development signed with a "right-click Open" note.
3. Phase 5: the five iOS decisions (listed there).
4. Phase 6: the brainstorm answers.
