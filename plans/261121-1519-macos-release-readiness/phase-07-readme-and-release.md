---
phase: 7
title: "README and release build"
status: pending
owner: lead
depends_on: [2, 3, 4, 5]
---

# Phase 7: README and release build

## README.md (repo root; none exists today)

- One-sentence pitch, a 30 to 60 second GIF of the native app (terminal + agent, Git review, phone).
- Install (download and, if set up, a Homebrew cask), requirements (macOS version, agent CLIs the
  person already has), first run.
- What Perch is and is not (from `docs/PRODUCT-STRATEGY.md` §1, not marketing copy).
- Phone access: LAN, Tailscale, and "deploy your own relay" until a hosted one is funded.
- Links to `docs/`, license (GPL-3.0-only), privacy statement (verify what, if anything, leaves the machine).

## Release build

- `scripts/reinstall-desktop-native.sh` produces the installed app; add or reuse a release script
  that signs with the existing identity and notarizes (check `crates/perch-desktop/tauri.macos.conf.json`
  and the release workflow), then a DMG.
- Install from a clean macOS user account: first launch, permissions prompts, agent launch, phone pairing.
- Release notes from the commits since `v0.0.1-beta.1`. Tag locally; the owner pushes.

## Done when

A clean account installs, launches and pairs a phone from the DMG, and the README matches it.
