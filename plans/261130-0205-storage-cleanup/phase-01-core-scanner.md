---
phase: 1
title: "Core scanner and rules"
status: completed
priority: P2
effort: "8h"
dependencies: []
---

# Phase 1: Core scanner and rules

## Goal
A pure Rust module finds every leftover by category, measures it, and decides whether it is locked. It has no network or UI code.

## Files to Create / Modify
- Create: `crates/perch-core/src/storage.rs` (the module, with a `//!` header stating the safety rules)
- Modify: `crates/perch-core/src/lib.rs` (add `pub mod storage;`)
- Read first: `crates/perchd/src/permissions.rs` (the non-prompting Full Disk Access check; find how the core reads it,
  as `packages/web/src/components/MacPermissions.tsx` shows it) and `crates/perch-core/src/worktree.rs`

## Model
`Item { id, category, label, path, bytes, modified_ms, lock: Option<String>, remove: Removal }`.
`Removal` is either `DeleteDir`, or `Tool { argv }` for items a tool owns (`xcrun simctl …`, `brew cleanup`).
`id` is a hash of the path plus the device and inode numbers, so a swapped folder gets a new id.

## Rules per category
1. **Build output.** Walk `$HOME` and `~/.perch/worktrees`.
   - Skip: `~/Library`, `~/.Trash`, symlinks (never followed), other volumes (`st_dev` differs) and dot-folders
     other than `~/.perch`. Skip the protected folders unless Full Disk Access is granted; list them as "not scanned".
   - Rust `target/`: only when it contains `CACHEDIR.TAG` (cargo writes it). Locked while
     `target/*/.cargo-lock` is held (try `flock(LOCK_EX|LOCK_NB)` and release) or a live Perch session's cwd is inside the project.
   - `node_modules`, `.next`, `.turbo`, `dist`, `build`, `.gradle`: only inside a git checkout and only
     when `git check-ignore -q` says ignored, with one git call per checkout (`git check-ignore --stdin`). Lock rule as for Rust.
   - Never descend into a found item. Depth cap 10.
2. **Leftover app copies.** `<DARWIN_USER_TEMP_DIR>/../X/*.code_sign_clone/*`, via `libc::confstr(_CS_DARWIN_USER_TEMP_DIR)`.
   Label by bundle id. Locked while an app with that bundle id runs (`lsappinfo find bundleid=<id>`).
3. **Xcode and simulators**, only when `xcrun` exists:
   - `~/Library/Developer/Xcode/DerivedData/*` (locked while Xcode runs)
   - `~/Library/Developer/Xcode/iOS DeviceSupport/*`
   - unavailable devices (`xcrun simctl list devices unavailable -j`; removal `xcrun simctl delete unavailable`)
   - simulator runtimes (`xcrun simctl runtime list -j`; removal `xcrun simctl runtime delete <id>`), locked while a device on that runtime is booted
4. **Package caches.** Each is locked while its tool runs (process name check):
   - `~/.npm/_cacache`
   - `pnpm store path`
   - `~/Library/Caches/Yarn`
   - `~/.cargo/registry/{cache,src}`
   - Homebrew (`brew --cache`; removal `brew cleanup --prune=all`)
   - `~/Library/Caches/ms-playwright/<browser>-<rev>`, except the newest revision per browser
   - `~/Library/Caches/pip`, `~/.cache/uv`
5. **Perch's own:**
   - `~/.perch/replaced-apps/*` except the newest
   - folders in `~/.perch/worktrees/*` that git doesn't list as worktrees and no session uses
   - `$TMPDIR/perch-*` older than 24 h and not held open by a process
   - `~/.perch/daemon/history/*` for sessions the core no longer lists. Removal goes through perchd's own cleanup if it
     has one; check `crates/perchd/src/server.rs` `load_sessions` / cleanup first. If it has none, leave this rule out of v1.

## Measuring
- Measure with `symlink_metadata` and `blocks * 512` (on-disk size, as `du` reports). Count hard links once per scan by `(dev, ino)`.
- Run the scan on a blocking thread and report progress per root through a callback.

## Tasks & Steps
1. Write the model and one finder per category, each returning items and "not scanned" notes.
2. Write `recheck(item) -> Result<(), String>` for clean time: same `(dev, ino)`, not a symlink, inside its root, lock re-run.
3. Unit tests on a test home folder. perch-core has no `tempfile`: use a small guard that removes the folder on drop,
   so these tests don't add to the leftover `perch-*` temp folders.
   - `target/` with and without `CACHEDIR.TAG`
   - git-ignored vs tracked `dist/`
   - a symlinked `target` not followed
   - a held `.cargo-lock` gives locked
   - hard links counted once
   - a swapped folder fails `recheck`

## Verification
- `cargo test -p perch-core storage::`
- A manual `cargo test -p perch-core storage::scan_this_home -- --ignored --nocapture` prints totals. Compare them with `du -sk` on the same paths (within 5%).
