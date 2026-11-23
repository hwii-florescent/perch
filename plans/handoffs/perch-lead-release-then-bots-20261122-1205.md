---
handoff-version: 1
generated: 2026-11-22T17:05:00Z
generator: ak-handoff
focus: "take over as Perch lead: finish the macOS release, then start the bots track"
workspace: /Users/hwiii/Github/perch
branch: main
head: c510a52b
---

# HANDOFF: Perch lead — finish the macOS release, then start bots

## Mission and current status

"take over as Perch lead: finish the macOS release, then start the bots track"

Outcome: an outsider-ready macOS native (GPUI) Perch, installed with `scripts/reinstall-desktop-native.sh`.
After that, the next feature track is **Perch bots**, which has no approved design yet.

Done (2026-11-21 to 22, about 104 commits on `main`, none pushed):
- Release plan phases 1, 2, 4, 6 and 8 done. See `plans/261121-1519-macos-release-readiness/plan.md`.
- Chat (UI) mode is native, matches the Tauri chat (accepted drift: chat/find, inline-diff and transcript, up to 4 px),
  and was redesigned (`plans/261121-1940-chat-ui-redesign/proposal.md` and its owner answers).
- Pending decisions chip and dialog (Terminal and Chat), Chrome-like tab strip, a sub-session state dot,
  tab close goes to the last-used tab, paste, drop and picker attachments, a picture in the sent bubble,
  drag and drop matching Tauri in CLI mode (`drag-drop-parity.md`), and the subagent status fix.
- A code review by Pi gpt-6.2-sol (`plans/reports/code-review-261122-pi-release-work.md`): all 14 findings resolved
  (13 by code, 1 by a doc wording fix).
- Composer growth, the chip thumbnail and the "+" menu single highlight (32b25478).

Remaining:
- Scroll jump on click and the press render budget fixed (0ef7a942, 108718fb, c510a52b; reviewed, installed from
  c510a52b). No sub-sessions are running.
- Phase 3: polish items P1-P10 and the unverified rows in `ux-ledger.md`.
- Phase 5: remote core on a real cloud Linux VM. **Blocked on the owner** creating a VM
  (Oracle Always Free ARM or GCP e2-micro) and adding it to `~/.ssh/config`.
- Phase 7: root README, signed and notarized DMG, clean-account install, release notes.
- iOS branch `nm/ios-spike` (worktree `/Users/hwiii/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-6`):
  proven on the simulator, not merged. It needs an independent review and five owner decisions (see Open risks).
- Bots: brainstorm with the owner first, then plan. Nothing is built.

Urgency: release first; bots after the release work is waiting only on the owner (VM, signing).

## Scope and guardrails

- Workspace: `/Users/hwiii/Github/perch`, branch `main`, shared by several sessions at once.
- In scope: leading sub-sessions, reviewing their commits, small direct fixes, docs and plans, reinstalling the app.
- Out of scope until the owner approves: bots implementation, Orca's run/task/gate model, browser or computer use,
  Windows/Linux client builds, a hosted relay (wanted but unfunded), any web-only (Tauri) feature work.
- Constraints (owner):
  - Read `AGENTS.md` first, then `crates/perch-native/AGENTS.md` before touching native code.
  - Start sub-sessions with `perch spawn` (auto-start is on), not a harness subagent tool. Opus at medium effort for
    audits, plans and cross-module bugs; Sonnet at high effort for contained fixes. The cap is 8 running.
  - Never push. Commit locally with conventional commits and the session attribution line.
  - Live agent turns only on `claude-haiku-4-5` or `gpt-5.6-luna`.
  - Probes isolate `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS`; never use the installed app's daemon.
  - Ask before anything takes focus on the owner's Mac. Read-only screenshots of the owner's app are allowed.
  - After reviewing a batch, rebuild and reinstall `/Applications/perch.app` without asking (procedure below).
  - Vendored GPUI: changes only with a `PERCH:` marker, listed in `THIRD_PARTY_NOTICES.md` (the test
    `notices_name_every_perch_change` enforces it). Anything in `vendor/gpui-pre*` beyond that needs the owner.
  - The web/Tauri client is being retired. Do not propose web-only work. Stock screens in
    `packages/web/src/stock-ui/` are still the source native runs, so fix them there and re-export.
  - Check `docs/DECISIONS.md` before proposing a UX change, and never propose reversing an approved decision without
    saying it is one (for example the Git view's per-file horizontal scrollbar).
  - Claude auto memory is off for this repo (`.claude/settings.local.json`). Put durable facts in docs, not memory.
- Safety boundaries: in the shared checkout never stash, reset, checkout or fmt files you did not change; stage only
  your own hunks. Commit `crates/perch-native/mods/react-runtime/runtime.mjs` only as built from HEAD plus the
  committed sources. Never print secrets. Keep the owner's email private.

## Current state

- Branch: `main`
- HEAD: `c510a52b` (fix(native): a press in a long chat no longer re-describes and rebuilds the whole transcript)
- Working tree: no tracked changes when written; about 100 untracked plan artifacts from other sessions
  (`plans/261118-1429-mobile-route/`, `plans/261113-0037-native-terminal-fixes-and-mod-engine/`). Leave them alone.
- Intentional local modifications: none of this session's.
- Installed app: `/Applications/perch.app` built from `c510a52b`. Clean build worktree:
  `/Users/hwiii/.perch/worktrees/perch/release-build` (detached; `target` and `third_party/ghostty` symlinked; the
  gitignored `crates/perch-desktop/tauri.macos.conf.json` signing config is copied in).

## Decisions and rationale

- Native GPUI is the macOS product, and Tauri will be removed. The owner said so on 2026-11-21, and it is recorded in DECISIONS.
- Chat (UI) redesign: transcript first. Sub-sessions only in the sidebar (D1, "same as Terminal mode"). Suggestions
  and held messages go in the Pending decisions dialog (D2, D3). No toolbar status line (D4). Folded sender rows
  (D5). Queue and Rewind places reserved but not built (D6). Source: the owner's answers in `proposal.md`.
- Accepted parity drift: GPUI rounds text boxes to device pixels, so up to 4 px over long stacks is accepted.
  The owner rejected patching the layout. Native side-by-side diff at 1000 px and up is wanted; the web is not updated.
- Subagent (the agent's own in-turn helper) and sub-session (`perch spawn`, own tab) are never one word. See DECISIONS.
- Drag and drop: the root fix is in gpui-pre (`FileDrop` counts as mouse input, `PERCH:` marked, approved by the
  owner). CLI drop copies to `~/.perch/uploads/<session>/<uuid>/` and pastes quoted paths, as Tauri does.
- Mods are trusted but get no more than a web mod, so clipboard and files come only from real gestures, through
  opaque handles (00575017).
- Pending owner decision: a one-frame jump when an older chat page loads. Fixing it needs a gpui-pre layout patch;
  do it only if the owner sees the jump and approves.

## Work performed

- Sub-sessions spawned with `perch spawn`, each reviewed (commits read, checks run on a clean checkout) and stopped.
- Reinstall procedure used every time (observed to work):
  1. `cd /Users/hwiii/.perch/worktrees/perch/release-build && git checkout -q -f --detach <HEAD>`
  2. `npm run build:mods-runtime`, then `git diff --quiet -- crates/perch-native/mods/react-runtime/runtime.mjs`. If it is
     stale, commit the rebuilt bundle on `main` without touching others' working-tree copy
     (`git hash-object -w` plus `commit-tree` on a temp index).
  3. `npm run test:mods-runtime`, which must show no "committed bundle is current" failure.
  4. `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig PERCH_SKIP_RELAY=1 ./scripts/reinstall-desktop-native.sh`
- Lead-made commits today include the notices fixes (1e9fc182, 1f859a83, 8b19c81a), the DECISIONS wording fix and the
  agent-control test update (78106b0b).

## Verification

- On the clean checkout at 00575017 and 8b19c81a: perch-core 972 pass and 0 fail; `perch-native --lib` 341 pass and 0 fail;
  mods-runtime 78/78; window tests chat_window, chat_scroll_window, terminal_drop_window, mods_agent_control_window,
  workspace_lifecycle and mods_perch all pass.
- 32b25478: chat_window composer, chip and menu cases pass. Parity across 428 states: 388 pass, 38 accepted. The only
  unaccepted failure is `tabs/overflow` dark and light (tab strip 46.5 vs 44 px), which fails at HEAD too.
- Known noise: in the shared tree, two mods-runtime tests (gpui "hover-only named elements" and sidebar "lead's chevron
  folds") fail from other sessions' uncommitted files; they pass on clean commits.
- Not run: the live e2e chat specs (paid turns), a real macOS file picker (tests inject the answer), and Linux systemd.

## Open risks and blockers

- Phase 5 is blocked until the owner provides a cloud VM over SSH.
- Phase 7 needs the owner's decision on signing and notarization with the existing Developer ID.
- iOS (`nm/ios-spike`) open decisions: Rust phone view vs web stock screens; perch-core linked whole on iOS; the
  Rust relay phone role; the unpair edge case; the TerminalView IME placeholder. An independent review was promised
  before merging.
- `tabs/overflow` parity failure (tab strip 2.5 px taller): not yet fixed.
- `docs/PRODUCT-STRATEGY.md` is over 800 lines (the docs limit).
- Bots: no definition. The repo's only references are competitor notes (Orca: bots from Slack, Linear and GitHub;
  MausBot: agent CLIs as chat-contact bots, playbooks, routines) and DECISIONS 2026-11-21 "bots are a later
  feature, not a reason to adopt Orca's run/task/gate model".

## Exact next actions

1. **First safe step**: run `perch guide`, read `AGENTS.md`, `docs/DECISIONS.md` (2026-11-21 and 22 entries) and
   `plans/261121-1519-macos-release-readiness/plan.md`, then run `git log --oneline -15` and `perch list` to confirm
   that HEAD and the running session match Current state.
2. Ask the owner to try the latest build (chat scroll, composer, paste/drop/picker) and log anything new in
   `ux-ledger.md`.
3. Spawn phase 3 polish in batches (Sonnet, high), choosing rows from `ux-ledger.md` that no running session owns.
   Also fix `tabs/overflow` parity.
4. Ask the owner for the VM (phase 5) and the signing decision (phase 7). Do not start those phases without them.
5. Bots track: start an `ak-brainstorm` with the owner to settle what a Perch bot is (trigger sources, where it runs,
   how it maps to sessions and sub-sessions, approvals, and what stays out). Use the research report and Orca/MausBot
   only as references. Record the result in DECISIONS and a plan under `plans/`. No code before approval.

## Source pointers

- `AGENTS.md`, `crates/perch-native/AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/NATIVE.md`,
  `docs/TESTING.md`, `docs/ROADMAP.md`, `docs/MOD-SDK.md`
- Release plan: `plans/261121-1519-macos-release-readiness/` (`plan.md`, phase files, `ux-ledger.md`,
  `chat-parity-report.md`, `drag-drop-parity.md`)
- Chat redesign: `plans/261121-1940-chat-ui-redesign/` (`proposal.md`, `research.md`, `mockup.html`)
- Research: `plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`
- Code review: `plans/reports/code-review-261122-pi-release-work.md`
- Parity gate: `e2e/native-parity/` (`compare.mjs`, `accepted-failures.json`, `fixtures/`, `named-elements.json`)
- Reinstall: `scripts/reinstall-desktop-native.sh`; clean worktree `/Users/hwiii/.perch/worktrees/perch/release-build`
