---
title: "Storage: find and clean coding leftovers"
description: "A Storage popup that scans the home folder and known tool locations for rebuildable coding leftovers, shows sizes, and deletes only what the person approves."
status: completed
priority: P2
effort: 24h
branch: main
tags: [feature, backend, frontend, native]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Storage: find and clean coding leftovers

On the owner's Mac about 330 GB is coding leftovers: 184 GB of Chrome copies, about 125 GB of Rust build output and
23 GB of Perch test folders. Simulators and caches add more. Nothing in Perch shows this today.
Evidence: [storage investigation](#evidence).

## Contract

- **Outcome:** a Storage popup scans and lists rebuildable leftovers by category, with size, path and age.
  The person ticks items and confirms, and Perch deletes them and shows the space freed. Anything in use
  is shown as locked, with the reason, and can't be ticked.
- **Constraints:**
  - The core owns scanning and deleting (`crates/perch-core`). The popup is a stock screen, identical on web and native.
  - Only fixed rules and locations are used. The client sends item ids from the latest scan, never paths.
  - Each item is checked again just before deletion: the same file identity, inside its allowed root, not a symlink, not in use.
  - The WebSocket already refuses agent tokens (`server/mod.rs` `authorize_request`), so only a person's client can clean.
  - No new crates: std, `libc` and tool commands with fixed arguments.
  - macOS-protected folders (Desktop, Documents, Downloads, iCloud Drive, Pictures, Movies, Music) are scanned only when
    Full Disk Access is already granted (perchd's non-prompting check, `crates/perchd/src/permissions.rs`).
    Otherwise they are listed as "not scanned". A scan never triggers a consent prompt.
- **Decisions (owner, 2026-11-30):**
  - v1 categories: build output, Chrome and other apps' leftover copies, Xcode and simulators, package caches, Perch's own leftovers.
  - Build output is searched across the whole home folder.
  - Items are deleted outright, not moved to Trash.
  - Every clean needs the person's approval.
  - It opens as a popup from the app menu (top left, under Settings…) and from a row in Settings > General.
- **Non-goals:**
  - a general disk explorer
  - scheduled or automatic cleaning
  - non-coding apps (CrossOver, Steam, Photos)
  - remote hosts
  - user-added paths
  - fixing the Perch tests that leave `perch-*` temp folders (a separate bug)
- **Acceptance:**
  1. On this Mac the scan finds `~/Github/perch/target` and the `bots-merge` worktree's `target`,
     the Chrome copies, simulators and caches, and it does not list `cross-lidar-demo/data` (data, not build output).
     Sizes are within 5% of `du -sk`.
  2. Cleaning a ticked `target/` removes it, and the totals update without a full rescan.
  3. A `target/` that cargo is building in shows as locked. So does Chrome's copy while Chrome runs.
  4. A symlink, or an item swapped after the scan, is refused at clean time with a reason.
  5. The `storage.rs` tests pass on a test home folder; the protocol parity test passes; the screen test passes.
  6. Native and web popups match (`node e2e/native-parity/compare.mjs`).

## Phases

| # | Phase | Effort | Depends on | Status |
|---|---|---|---|---|
| 1 | [Core scanner and rules](phase-01-core-scanner.md) | 8h | none | completed |
| 2 | [Protocol, scan job and clean](phase-02-protocol-and-clean.md) | 5h | 1 | completed |
| 3 | [Storage popup screen](phase-03-storage-screen.md) | 5h | 2 | completed |
| 4 | [Entry points](phase-04-entry-points.md) | 3h | 3 | completed |
| 5 | [Checks, docs and decisions](phase-05-checks-and-docs.md) | 3h | 1-4 | completed |

## Trade-offs

- **Core job plus stock popup (chosen).** This depends on the core process being able to read the home folder; it can,
  outside the protected folders. It breaks first if the scan is slow on a big home folder. Mitigations: the scan
  streams progress, skips `~/Library`, never descends into a found build folder, and stays on one volume.
- **A `perch clean` command only.** Smaller, but people won't find it, and it would need its own guard against
  agents. Rejected by the owner's choice of a popup.
- **Move to Trash.** Undoable, but it frees nothing until the Trash is emptied. Rejected by the owner.

Better approaches: none. The requested popup is the smallest form that keeps deleting person-only, and the
background-job pattern already exists (`server/worktree_jobs.rs`).

## Evidence

Measured 2026-11-30 with `du` on this Mac:
- `/private/var/folders/…/X/com.google.Chrome.code_sign_clone`: 128 copies, 184 GB, Nov 12–15.
- `~/Github/perch/target`: 81 GB. `~/.perch/worktrees/perch/bots-merge/target`: 39 GB. `vendor/gpui-kit/target`: 5.3 GB.
- `$TMPDIR/perch-*`: 22.8 GB in 17,815 folders.
- `/Library/Developer/CoreSimulator`: 36 GB. `~/Library/Developer`: 20 GB.
- Caches: `~/.cache` 4.3 GB, `~/.npm` 1.5 GB, `~/.cargo` 2.4 GB, `ms-playwright` 1.4 GB.

## Risks

- **Deleting something that is not rebuildable.** Each rule names a rebuild source:
  - a Rust `target/` is cargo's, and must contain `CACHEDIR.TAG`;
  - other build folders count only when git ignores them;
  - caches are re-downloaded by their tools.
- **Deleting while in use.** Each category has a lock check, and the lock is checked again at clean time.
- **Slow scans.** Progress streams per root, and the person can cancel.

## Unresolved questions

- Should Perch's own session logs (`~/.perch/daemon/history`) be offered for sessions that were deleted in Perch?
  They hold old terminal scrollback. Phase 1 assumes yes, only for sessions the core no longer lists.
