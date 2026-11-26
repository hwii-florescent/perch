# Final review: native client, stock screens and settings (c510a52b..main)

Scope: `crates/perch-native` (src, mods-runtime, tests, generated mods checked against their sources), `packages/web/src/stock-ui`, `packages/web/src/components` (not Navigator.tsx or FileEntryMenu.tsx), `components/ui`, `keybinds.ts`, `sdk.ts`, `perch-sdk.d.ts`, `e2e/native-parity`, `vendor/gpui-kit` and `THIRD_PARTY_NOTICES.md`. High effort, read-only. I left out the known items listed in the task.

## Verdict

**Not clean: 1 important finding and 3 nits.** I found no security issue, no broken AGENTS invariant and no mistake from merging the lanes.

## Findings

### Important

**1. "Forward my SSH agent" is offered and saved for "SSH only" hosts, but has no effect there** (CONFIRMED)

- Where: `packages/web/src/stock-ui/settings-hosts/host-fields.tsx:50` (also in the native export `crates/perch-native/mods/settings/settings-hosts/host-fields.js`).
- The problem: the switch is drawn whenever `more` is set, whatever the mode. The edit panel always passes `more`. The port, direct URL and start command rows are limited to `draft.mode === "perch"` (line 37), but the switch is not. In the core, `forward_agent` is read only by the hub's tunnel to a host that runs Perch (`hub.rs:914-926`, `ssh::tunnel_args`, `ssh::agent_socket_export`). The SSH-only paths never add `-A`: `direct_host.rs:58-66` builds the CLI's argv without it, and `run_remote` does not add it either.
- Failure: a person opens Edit on an SSH-only host, turns on "Forward my SSH agent" and presses Save. The page says "Lets commands on this host use the keys in this computer's ssh-agent… Saving reconnects to the host to apply it." `hosts.json` now has `forwardAgent: true`. A `git push` in that host's agent session still finds no agent. Nothing is forwarded, so this is a broken promise, not a leak.
- The test `packages/web/src/components/settingsRoutes.test.tsx:188` turns the switch on for a `mode: "direct"` host and expects the save, so it locks in the no-op.
- Suggested fix: move the "Forward my SSH agent" row into the `draft.mode === "perch"` block. Point the edit test at a "Runs Perch" host, and assert the row is absent for SSH only. The other option is to make direct mode honour it: add `-A` to `direct_host.rs` argv and to `run_remote` when `host.forward_agent` is set. That is a product choice for the owner; the 2026-11-23 decision only speaks of "a remote host's tunnel".

### Nits

**2. On native, Save or Forget a saved command closes the Navigator; the web keeps it open** (CONFIRMED)

- Where: `packages/web/src/stock-ui/navigator/main.tsx:70-77` marks these rows `keepOpen: true` and catches the rejection into `runError`. On native, every `actions.x` call becomes `closeWith({ action })` (`crates/perch-native/mods/react-runtime/screen.js:116`). The window then handles it in `workspace.rs:1536`.
- Failure: on native, type `> npm run lint` and pick "Save command npm run lint". The palette closes and the typed text is gone. A refusal (for example `invalid_command`) appears as the window's notice, not in the palette. On the web, the palette stays open and next shows "Forget saved command".
- Suggested fix: give the navigator screen an `options.props` mapping that sends `saveCommands` as a request that does not close the screen. The window can already answer a `project.commands` request. Or record the difference in docs/NATIVE.md.

**3. On the web, every Shift press re-renders each `useWorkspaceTabs` reader** (efficiency, CONFIRMED)

- Where: `packages/web/src/sdk.ts:257` now calls `useTabShortcutHints`. Its `useHeldModifiers` (`packages/web/src/keybinds.ts:292`) keeps every distinct modifier combination in state.
- Failure: while a person types capitals into a terminal or the chat, each Shift down and up re-renders the tab strip, every pane header and the `sdk.ts:307` reader. Shift alone hints no tab, so nothing on screen changes. The native window avoids exactly this: `on_modifiers_changed` compares `shortcut_hints` before and after.
- Suggested fix: keep the computed hints (or a string key of them) in state instead of the raw modifiers. `setState` then bails out when the hints are unchanged.

**4. `navigator_run_window` leaves the new result paths and the `recent` frame untested** (test coverage)

- Where: `crates/perch-native/tests/navigator_run_window.rs`. It never drives `openFile` or `saveCommands` (`workspace.rs:1520` and `1536`). `recent_files()` checks only the stored list, although the module header says the list "goes to the next search".
- Failure: these regressions would all pass the test: `store.rs:700` stops adding `recent` to `fs.search`; `saveCommands` sends another project's id; `openFile` opens in the focused workspace instead of the one the Navigator opened on.
- Suggested fix: after `recent_files`, run a search and assert the sent `fs.search` frame carries `recent: ["src/a.rs", "src/b.rs"]`. Drive "Save command make" and assert one `project.commands` request with `projectId: "p"` and `commands: ["npm test", "make"]`.

## Checked and fine

- **Vendored code.** The vendor changes in the range are exactly `f33bbdb1` and `f2f92b38`; no merge carried extra changes. `f33bbdb1` is formatting only: with whitespace, trailing commas and braces stripped, every file is token-equal or a pure reordering (imports, `mod` order, `;` added after `return`). `f2f92b38` (`text_tooltip`) has `PERCH:` marks on all three items and an entry in `THIRD_PARTY_NOTICES.md`.
- **Run.** Native Run (`run_confirmed`) needs a connected local workspace with `workspace.run.v1` and sends one request, never retried. When no answer comes, it says the outcome is unknown and tells the person to check the terminals. A `workspace.run` request is a state change, so it is never kept while the core is away. Run rows show running, exited and unknown only as the core reports them.
- **Terminal links.** A link printed in a remote terminal never opens a file on this computer (`links::resolve(.., here)`). Markdown links and images are refused unless they are plain https.
- **Protocol.** The fields the native client now reads (`unlistedSessionIds`, `WorktreeJobs.hostId`, `forwardAgent`, `runState`, `fs.search.recent`) are optional or default on both sides of the protocol. The per-host worktree job lists replace only their own host's rows.
- **Drafts.** The sub-session limit and model drafts kept their old `settings:notifications:*` keys, so a draft in progress survives the move to the new page.
- **Removal confirmations.** Removing a mod or a host now asks first. The native Mods page is only a notice, with nothing to remove.
- **Generated mods.** The export is current: `build.mjs --check` reports "mods-runtime bundle is current (97 files)".
- **Request ids.** `answer_of` treats a broadcast `project.updated` that carries a `requestId` as an answer. Ids are counted per connection (`native-N`), so two native processes on one core could in theory resolve each other's requests. This matching already existed for other answers, so I am not reporting it.

## Checks run

- `vitest run src/stock-ui src/components src/keybinds`: 76 files, 598 tests passed.
- `node crates/perch-native/mods-runtime/react/build.mjs --check`: current.
- `cargo test -p perch-native --lib`: 343 passed, 1 ignored.
- `cargo test -p perch-native --test` for `navigator_run_window`, `split_quickchat_window` (a real core, isolated), `workspace_keys_window` and `files_toolbar_window`: all ok.
- `cargo fmt --check -p perch-native`: clean.
- `tsc --noEmit` (packages/web): no errors.
- Lib build warnings: the only one, an unused `panel` field in `diff/element.rs`, was there before this run.
- Not run: `cargo clippy --workspace --all-targets`, the full native suite, and the parity compare (`e2e/native-parity/compare.mjs`).

## Open questions

- Should "Forward my SSH agent" work for "SSH only" hosts (add `-A` in direct mode), or only for hosts that run Perch (hide the switch)? This decides the fix for finding 1.
