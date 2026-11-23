---
phase: 1
title: "Land the in-flight chat work and resync the release plan"
status: pending
priority: P1
effort: "3-5h"
dependencies: []
---

# Phase 1: Land the in-flight chat work and resync the release plan

<!-- Updated: Validation Session 1 - owner: another session is reviewing this work. This lead does not touch the six
files; the steps below are kept for whoever lands it. -->

## Goal

The scroll-jump fix that sub-session `aa0ee13a` left in the shared tree is committed, reviewed on a clean checkout and
installed, and the release plan says what is true at HEAD, so phase 2 can pick rows without guessing.

## Context

- Handoff: `plans/handoffs/perch-lead-release-then-bots-20261122-1205.md` (Current state, Reinstall procedure).
- Release plan: `plans/261121-1519-macos-release-readiness/plan.md`; ledger `ux-ledger.md` in the same folder.
- `crates/perch-native/AGENTS.md` (window tests, script budgets), `docs/TESTING.md` (window test list, parity gate).

## Key insights (scouted 2026-11-22 12:08)

- **This run cannot see `aa0ee13a`.** It belongs to the previous lead's run: `perch read aa0ee13a` answers "that is
  not one of your sub-sessions", and `perch list` shows only this lead. Its report will not reach this lead. Only the
  owner can see, message or stop it.
- Its uncommitted work (last write 11:59): `crates/perch-native/Cargo.toml` (+ `[[test]] chat_click_place`),
  `crates/perch-native/mods/chat/chat/chat.js` (+25), `packages/web/src/stock-ui/chat/chat.tsx` (+23),
  `vendor/gpui-kit/crates/shell/src/materialize/components/scrollbar.rs` (+5/-1, a `capture_any_mouse_down` that
  releases the bottom hold, inside the existing `PERCH:` comment), and new
  `crates/perch-native/tests/chat_click_place.rs`, `packages/web/src/stock-ui/chat/chat.place.test.tsx`.
- `mods/chat/chat/chat.js` is the exported build of `stock-ui/chat`; it must equal a fresh `npm run build` of the
  committed `chat.tsx`, never a hand edit.
- `vendor/gpui-kit/Cargo.lock` is untracked since 2026-11-21 23:29, a by-product of a build in the vendor folder.
  It is not part of this work and must not be committed.
- The release plan's phase table is stale: phase 8 is done (handoff), phase 2 is done, phase 3 is in progress.
- The installed app is `8b19c81a`; HEAD `32b25478` (composer growth, chip, menu) is not installed yet.

## Files

| File | Action | Size | Test impact |
|---|---|---|---|
| the six `aa0ee13a` files above | commit as found, or fix after review | ~80 lines + 2 test files | `chat_click_place`, `chat.place.test.tsx` |
| `THIRD_PARTY_NOTICES.md` | modify only if the scrollbar change is not already described | 1-3 lines | `notices_name_every_perch_change_and_the_bundled_react` |
| `plans/261121-1519-macos-release-readiness/plan.md` | modify phase table | 4 cells | none |
| `crates/perch-native/mods/react-runtime/runtime.mjs` | only if `build:mods-runtime` shows it stale | generated | `npm run test:mods-runtime` |

## Steps

1. **Ask the owner about `aa0ee13a`** (it is theirs to see): still running, finished, or abandoned? Offer three
   courses: (a) it commits and reports on its own and the lead watches `git log -- packages/web/src/stock-ui/chat`;
   (b) the owner stops it and the lead takes its files over; (c) the owner tells it to commit now. Do nothing to the
   files before the answer.
2. **Review the diff** (its commit, or the working tree under course b):
   - The bug's root cause is stated and the fix sits at the shared place (the kit scroll area), not per caller.
   - The vendor hunk stays under a `PERCH:` comment; `THIRD_PARTY_NOTICES.md` already names `scrollbar.rs`
     (lines 287, 298, 344); add the new behaviour to the matching item if the notices test or the text needs it.
   - `chat.js` equals the export of the committed `chat.tsx`: `npm run build` in a clean checkout, then
     `git diff --quiet -- crates/perch-native/mods/chat/chat/chat.js`.
   - The click keeps what is under the pointer only for a press in the area; a wheel or a new message at the end
     still behaves as before (`chat_scroll_window` covers the end hold).
3. **Under course b only:** commit just those six paths with `git add -- <paths>` (no `-A`), one conventional
   commit (`fix(native): ...`) with the attribution line. Leave `vendor/gpui-kit/Cargo.lock` and every `plans/` file
   of other sessions untracked.
4. **Clean-checkout checks** in `/Users/hwiii/.perch/worktrees/perch/release-build`
   (`git checkout -q -f --detach <HEAD>`, `npm run build`):
   - `cargo test -p perch-native --test chat_click_place`
   - `cargo test -p perch-native --test chat_scroll_window`
   - `cargo test -p perch-native --test chat_window`
   - `cargo test -p perch-native --lib` (341 passed at 8b19c81a; `notices_...` included)
   - `npm test -- chat` (vitest; `chat.place.test.tsx` and the chat suites)
   - `npm run build:mods-runtime`, `git diff --quiet -- crates/perch-native/mods/react-runtime/runtime.mjs`, then
     `npm run test:mods-runtime` (78/78, no "committed bundle is current" failure)
   - `cargo clippy --workspace --all-targets` with no new warnings on `perch-native` and `gpui-kit`
5. **Reinstall** from the same worktree:
   `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig PERCH_SKIP_RELAY=1 ./scripts/reinstall-desktop-native.sh`. It quits the
   running window (terminals survive in perchd); that is the approved standing permission, not focus-taking.
   Confirm `/Applications/perch.app` launched and record the commit installed.
6. **Resync the release plan**: phase table rows 2, 3, 8 (done, in progress, done with commits), and list the open
   ledger rows for phase 2. One `docs(plans): ...` commit of that file only.
7. **Send the owner the blocking questions** of plan.md (VM alias; Developer ID and notary credentials) in the same
   report, so their waits start now.

## Todo

- [ ] Owner's answer on `aa0ee13a`
- [ ] Diff reviewed (root cause, `PERCH:`, notices, export equals source)
- [ ] Committed (by the session or the lead), `Cargo.lock` left out
- [ ] Clean-checkout checks green
- [ ] Reinstalled, commit recorded
- [ ] Release plan table resynced
- [ ] Owner asked for VM and signing

## Test matrix

| Path | Priority | Check |
|---|---|---|
| Press in the chat transcript opens or folds a block; the row under the pointer stays put | critical | `chat_click_place` |
| At the end, a new block still keeps the view at the end | critical | `chat_scroll_window` |
| A wheel scroll still releases the end hold | high | `chat_scroll_window` |
| Composer, chip, + menu from 32b25478 still right | high | `chat_window` |
| Notices name every `PERCH:` change | high | `--lib` notices test |
| The runtime bundle is built from committed sources | high | `test:mods-runtime` |

## Success criteria

The fix is one reviewed commit on `main` whose checks pass on a clean checkout, the installed app runs it, and the
release plan's table matches HEAD.

## Risks

- **The session is still writing.** Committing under it splits its work. Mitigation: step 1 waits for the owner.
- **Click handling steals the end hold too eagerly** (a press on the composer or the scrollbar). Mitigation: the
  handler is on the scroll area only; check a press on the scrollbar thumb keeps the end hold when at the end, and
  ask the session (through the owner) or file a follow-up if it does not.
- **A dirty shared tree hides failures** (two mods-runtime tests fail from others' files). Mitigation: judge only on
  the clean worktree.

## Security

No secrets involved. The signing identity in `tauri.macos.conf.json` stays in that gitignored file.
