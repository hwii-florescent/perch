---
phase: 2
title: "Protocol, scan job and clean"
status: completed
priority: P2
effort: "5h"
dependencies: [1]
---

# Phase 2: Protocol, scan job and clean

## Goal
The core runs one scan job at a time, broadcasts its state, and deletes approved items after rechecking each one.

## Files to Create / Modify
- Create: `crates/perch-core/src/server/storage.rs` (job table in `AppState`, after `server/worktree_jobs.rs`)
- Modify: `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts` (field for field)
- Modify: `crates/perch-core/src/server/dispatch.rs` (route the messages), `crates/perch-core/src/server/mod.rs` (capability `storage.v1`)

## Messages
- `storage.scan` starts a scan, or restarts one that is finished. `storage.cancel` stops one that is running.
- `storage.state` is broadcast whole on every change:
  `{ scanning, progress: { root, done, total? }, items: [Item without path internals], notScanned: [..], freedBytes, results: [{ id, ok, error? }] }`.
- `storage.clean { ids }` takes only ids from the latest scan. Unknown ids are refused.

## Clean
- For each id: run `recheck`. Then `std::fs::remove_dir_all` (symlink-safe in std) or run the tool's fixed argv.
  Record the result and subtract the bytes.
- After a clean, rescan only the affected items' parents. No full rescan.
- Agent tokens never reach this path: the WebSocket refuses them (`authorize_request`).
  Add a test that `storage.clean` sent with an agent token is refused.

## Tasks & Steps
1. Add the protocol types in both files and update the parity test (`frames_match_the_core_protocol` in perch-native, plus the core's own protocol tests).
2. Add the job: a cancellable blocking task that broadcasts progress at most every 250 ms.
3. Add clean with per-item results. One failure doesn't stop the others.
4. Tests: a scan on a test home folder broadcasts state; clean removes a ticked item; an unknown id is refused;
   a swapped item is refused; an agent token is refused.

## Verification
- `cargo test -p perch-core storage`
- `cargo test -p perch-native --lib frames_match_the_core_protocol`
