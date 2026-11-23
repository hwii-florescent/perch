---
phase: 5
title: "iOS branch review and owner decisions"
status: pending
priority: P2
effort: "4-6h review + owner answers"
dependencies: [1]
---

# Phase 5: iOS branch review and owner decisions

Branch `nm/ios-spike` (`36e1b00b`, worktree
`/Users/hwiii/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-6`): proven on the simulator
(plan `plans/261121-1620-ios-native-remote-control/plan.md` on that branch), 78 commits behind `main`, 73 files and
about 16,700 added lines against the merge base, much of it a vendored `portable-pty` and `spikes/ios-gpui/`.

## Goal

An independent review report, a test merge with current `main`, and the owner's five answers, so the merge is one
decision. No merge to `main` in this phase.

## Scout pass

Diff the branch against the merge base by area: `crates/perch-ios`, `crates/ghostty-sys`, `vendor/portable-pty`,
`vendor/gpui-kit`, `crates/perch-native` (the `TerminalView` iOS placeholder), `spikes/`. Note what desktop code
it touches.

## Review (Opus medium sub-session, read-only in the branch's worktree)

- Root AGENTS invariants: unknown is not exit, nothing relaunched on uncertainty, the core owns facts.
- Vendored code: `PERCH:` marks and `THIRD_PARTY_NOTICES.md` entries for `portable-pty` and the gpui-kit changes;
  whether `spikes/ios-gpui/` (including a 994-line `gpui-kit.patch`) belongs on `main` at all.
- Security: the device bearer token in the Keychain, pairing link parsing, what the phone can reach.
- Desktop regressions: in a fresh `git worktree add` on a temporary branch (not the spike's own worktree, which
  another session may still use, and never the shared tree), merge `main` into the spike and run
  <!-- Updated: red team - test merge in its own worktree -->
  `cargo test -p perch-native --lib`, `cargo test -p perch-core`, `cargo clippy --workspace --all-targets`.
- Report: `plans/reports/code-review-261122-ios-spike.md` with findings by severity and the merge cost.

## Owner decisions to put (from the handoff)

1. Rust GPUI phone view (built) vs the web's `mobile-*` stock screens on native later.
2. Link `perch-core` whole on iOS vs a `perch-protocol` crate.
3. The relay's phone role in Rust (phone outside the LAN or Tailscale).
4. The unpair edge case (computer turns phone access off: a LAN phone keeps its pairing).
5. `TerminalView`'s one-character IME placeholder on iOS.

## Success criteria

Review report written, test merge result recorded, the five answers recorded in DECISIONS, and a merge or park
decision from the owner.
