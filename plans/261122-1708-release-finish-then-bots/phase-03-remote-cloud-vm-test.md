---
phase: 3
title: "Remote core on a real cloud VM"
status: blocked
priority: P1
effort: "4-6h once the VM exists"
dependencies: [owner VM]
---

# Phase 3: Remote core on a real cloud VM

<!-- Updated: Validation Session 1 - owner: skip for now, focus on bots. -->

Contract (steps, output, done-when): [release plan phase 5](../261121-1519-macos-release-readiness/phase-05-remote-cloud-test.md).
Evidence goes to `docs/evidence/remote-cloud-2026-11.md`.

## Blocked on

The owner creates an Ubuntu 24.04 VM (Oracle Always Free A1 or GCP e2-micro) with key login and adds it to
`~/.ssh/config`, then tells the lead the alias. No ports beyond SSH.

## Scout pass before starting

- **Which binary to install.** Settings > Hosts "Install perch-core" downloads `perch-core-<os>-<arch>` and its
  `.sha256` from a GitHub release (`crates/perch-core/src/machine.rs`, `release.yml` job `core`). Nothing is pushed,
  so the newest release assets are old. Check what the published release holds; if it does not match HEAD's protocol,
  cross-build locally (musl, aarch64 for A1 or x86_64 for e2-micro; Zig is already installed for Ghostty) and copy
  it, recording which path was used. Do not build on an e2-micro.
- Reuse `scripts/machine-over-real-ssh.sh` and `scripts/check-machine-ssh-failure.py` where they fit.
- Network drop without focus: `sudo pfctl` needs the owner's password, so ask the owner to run the block and unblock
  commands with `! <command>`, or drop the SSH connection from the VM side (`ss -K` / firewall rule) instead.

- No agent credentials go to the VM: the test needs a plain shell, not an agent turn.
  <!-- Updated: red team - no credentials on the VM -->

## Execution

One Opus medium sub-session (`--quiet-after 60`) with the phase file, the VM alias and the isolated `PERCH_*` paths.
The lead reviews the evidence file and any ledger rows it files.

## Success criteria

Steps 1 to 5 recorded with versions and results, failures filed with logs, ROADMAP alpha item 1 updated, the VM left
clean.
