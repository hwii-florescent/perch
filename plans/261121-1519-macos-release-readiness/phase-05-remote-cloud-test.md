---
phase: 5
title: "Remote server on a real cloud VM"
status: blocked
blockedBy: owner creates the VM and shares SSH access
owner: opus sub-session
---

# Phase 5: remote server on a real cloud VM

## Owner setup (agents cannot create cloud accounts)

Pick one free option and create a small Ubuntu 24.04 VM with SSH key login:

- **Oracle Cloud Always Free:** Ampere A1 (ARM). Reported limits changed in 2026 (2 OCPU / 12 GB
  or 4 / 24 GB depending on account type); one A1 with 1 OCPU and 6 GB is plenty. Needs a card at signup.
- **Google Cloud e2-micro:** always-free in us-west1, us-central1 or us-east1, 1 GB RAM, 30 GB disk.
  Tight for building; ship a prebuilt Linux binary instead of compiling there.

Then add the host to `~/.ssh/config` (for example `Host perch-cloud`) and tell the lead its alias.
Open no extra ports: Perch federates over SSH.

## Test (the D3 demonstration in `docs/PUBLIC-ALPHA.md`)

1. Build or cross-build the Linux `perch-core` and `perch` (aarch64 for Oracle A1, x86_64 for
   e2-micro) and install them on the VM through Perch's consent-based path if it exists, else by
   copy, recording which.
2. Add the host in Settings > Hosts. On the Mac, using an isolated Perch: browse files, edit a file
   with a draft, Git status and review, open a terminal, run an explicit command.
3. Drop the network (disconnect Wi-Fi or `sudo pfctl` block for that host) for 60 s and restore.
   Expect: stale indicators while offline, no relaunch, no duplicate terminal, drafts preserved,
   unknown outcomes reported, not retried.
4. Restart the remote core; expect reattachment to the surviving terminal.
5. Teardown: stop owned processes on the VM, remove installed files, record the cleanup.

## Output

`docs/evidence/remote-cloud-2026-11.md`: host type, versions, each step's result, failures with
logs, and what remains unverified. Any bug found goes to the ledger with a reproduction.

## Done when

Steps 1 to 5 are recorded. Failures are filed, not hidden. ROADMAP alpha item 1 is updated.
