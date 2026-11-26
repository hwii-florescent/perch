# Code review: core security, Run and Quick Open (c510a52b..main)

Date: 2026-11-26. Effort: high. Scope: the diff c510a52b..main restricted to the paths in the task. That covers 22 files and about 2,480 added lines: `ssh.rs`, `hosts.rs`, `source_control.rs`, `worktree.rs`, `filesystem.rs` and `filesystem/search.rs`, `server/{mod,local_authority,config,workspace,session,fs,dispatch}.rs`, `perch-desktop/src/main.rs`, web `links.ts`, `runs.ts`, `workspaceActions.ts`, `recentFiles.ts`, `Navigator.tsx`, `FileEntryMenu.tsx`, and native `terminal/links.rs` and `files/markdown.rs`. Read-only. Nothing in the repository was edited.

## Verdict

**Not clean.** There is 1 high finding, 2 medium, 1 low and 2 nits. The high finding is a denial of service: a hostile repository's `.gitignore` can make Quick Open hang. I reproduced it.

## Checks run

- `cargo test -p perch-core --lib -- filesystem ssh:: hosts:: source_control::tests::status_never worktree::tests content_tests remote_content_tests forward_tests run_state_tests saved_commands the_desktop_core adding_and_opening no_secret a_loopback_caller`: 68 passed, 0 failed.
- `npx vitest run src/links.test.ts src/runs.test.ts src/components/Navigator.test.tsx` (packages/web): 88 passed.
- `cargo test -p perch-desktop -- a_link_never open_in_default_app`: 1 passed.
- A scratch copy of `search.rs` `glob()` was built with `rustc -O` to time adversarial patterns (outside the repo). Results are under H1.
- Not run: the native `perch-native` link tests (a GPUI build). Their diff was read only.

## Findings

### High

**H1. A repository's own `.gitignore` can hang Quick Open, and every search pins a blocking thread.** `crates/perch-core/src/filesystem/search.rs:172` (`glob`), called per entry from `crates/perch-core/src/filesystem.rs:532`.
- `glob` backtracks recursively. It has no memo and no abort, so `*` and `**` (search.rs:175-195) blow up combinatorially.
- Measured on one path of 60 `a` characters with the pattern `**a` repeated k times and then `**b` (k=4: a 13-character line): k=4 took 12 ms, k=6 took 0.98 s, k=8 took **52.5 s**. A path a few characters longer, or k=10, does not finish.
- The 20k-entry and 2 s budget in `search_ranked` is only checked between entries. Cancellation by a newer generation is checked at the same places. So one `ignored()` call is never interrupted.
- **Failure scenario:** a cloned repository ships `.gitignore` with `**a**a**a**a**a**a**a**a**b`, plus any long path made mostly of the letters in the pattern. The person opens the project and types in Cmd-P.
  - Each keystroke starts a new `spawn_blocking` search (`server/fs.rs` `spawn_fs_task`), and that search spins for minutes or more.
  - The Navigator shows "searching" forever, and the CPU stays at 100%.
  - Repeated typing piles stuck threads into Tokio's blocking pool, so other blocking file work in the core is starved.
- Git's own wildmatch does not behave like this.
- **Suggested fix:** memoise `glob` on `(pattern index, text index)`, which makes it O(p·t). The alternative is the iterative wildmatch algorithm with the `WM_ABORT_ALL` and `WM_ABORT_TO_STARSTAR` early exits. Also cap the rule length and the number of stars per rule. Add a regression test that times an adversarial pattern on a long path.

### Medium

**M1. `shows_when_opened` is a short denylist. Several macOS types that launch or redirect when opened pass it.** `crates/perch-core/src/filesystem.rs:2048-2077`, now shared by the desktop `open_in_default_app(link: true)` and native `terminal/links.rs::resolve`.
- `RUNNABLE_KINDS` lists only app, command, terminal, tool, workflow, scpt, scptd, pkg, mpkg and dmg.
- These pass when they are not executable:
  - `.webloc` / `.inetloc`: open their stored URL with any scheme (`vscode://`, `x-apple.systempreferences:`, `file://…/X.app`).
  - `.fileloc`: opens its target, which can be an app.
  - `.jar`: runs with Java when installed.
  - `.prefPane`, `.saver`, `.mobileconfig`: these install.
  - `.shortcut`: imports a Shortcut.
- The `.webloc`/`.inetloc` case defeats the http(s)-only rule that the same lane enforces for `open_external` and `openExternal` (`docs/evidence/security-gates-2026-11.md`, External open).
- A file from a git checkout carries no quarantine flag, so Gatekeeper does not prompt.
- **Failure scenario:** an agent or build prints `/Users/me/proj/docs/setup.inetloc`, a file committed to the repository. The person clicks it (Cmd-click in the web, or a click in the native terminal), and `open` follows the URL inside it to a custom scheme or a local app bundle.
- Verdict: PLAUSIBLE. This is based on documented macOS open semantics. I did not launch anything on this computer.
- **Suggested fix:** use an allowlist of known passive document kinds (text and source, images, pdf, audio and video, md, json, csv, and so on). Failing that, at least add webloc, inetloc, fileloc, url, jar, prefpane, saver, mobileconfig, shortcut, action, kext, plugin and bundle. Extend `only_a_file_that_shows_may_be_opened_from_a_link` to cover them.

**M2. A lost remote Run reply can be reported as "nothing ran" from a session list that is not that host's fresh one.** `packages/web/src/runs.ts:45` (`reconcileLostRun`).
- After the host's `host.info` goes away and comes back, the *first* `session.list` of any origin settles the outcome. Lacking `run-<requestId>`, it is judged "Run was not started on the host; nothing ran."
- The hub keeps the remote session cache across a disconnect. It is not cleared at `hub.rs:655-661`, and it is replaced only when that host's own `session.list` reply arrives (`hub.rs:1187-1217`). Any `session.list` that reaches the browser between "connected" and that reply carries the stale pre-drop cache:
  - another host's list broadcast (`broadcast_merged_session_list` sends every host's cache);
  - the browser's own `session.list` (`store/index.ts:1056`).
- **Failure scenario:** there are two remote hosts A and B. A Run on A loses its reply as the tunnel drops, and A did start `run-<id>`. A reconnects. B's list update lands before A's list reply. The UI states with certainty that nothing ran, so the person runs the command again (a deploy or a migration) and it runs twice.
- This breaks "unknown is not exit".
- **Suggested fix:** settle only on a list known to include host A's post-reconnect state. One option is for the hub to tag the merged list it sends after host X's fresh list (`refreshedHostId`). Another is to have the hub send a per-host "sessions synced" marker. Until then, keep the outcome unknown. Add a `runs.test.ts` case with a second host's list arriving first.

### Low

**L1. The web decides "link from a remote host" by the focused workspace, not by the terminal that printed the link.** `packages/web/src/links.ts:73`.
- `effectiveWorkspace` is `activeWorkspaceId` first. It is not the terminal's own session.
- When no workspace resolves (`!workspace`), the link is treated as local. That happens, for example, for a remote session whose host's workspaces are not loaded, or when no workspace is selected.
- The native client gets this right: it passes `self.host_id() == "local"` per terminal (`perch-native/src/terminal/view.rs:1802`).
- **Failure scenario:** a remote agent's chat or terminal prints `/etc/hosts` or `/Users/me/notes.md` while no remote workspace record is effective. Clicking it opens the local file of that name. `shows_when_opened` limits this to passive files, so the impact is confusion or disclosure on screen, not code execution.
- **Suggested fix:** pass the originating session's `hostId` into `openTerminalLink` (xterm setup and ChatMarkdown know their session). Treat an unknown host as remote.

### Nits

**N1. A merge put `forward_or_fail` between `route_to_remote_host_or_fail`'s doc comment and its function.** `crates/perch-core/src/server/mod.rs:2950-2975`. rustdoc now shows "Forward a request to the remote host that owns `session_id`… Returns `true` when…" on `forward_or_fail`, which returns `()`, and `route_to_remote_host_or_fail` has no doc. Move the first paragraph back above `route_to_remote_host_or_fail`.

**N2. `no_secret_reaches_the_log` installs a process-wide trace-level subscriber for the whole lib test binary.** `crates/perch-core/src/server/local_authority.rs:349`.
- Every later test in the binary then logs `perch_core=trace` into an unbounded in-memory `Vec`.
- Any future test that sets a subscriber panics on `expect`.
- Consider capturing only a bounded window, or putting the test in its own integration test binary.

## Verified and found sound

- **SSH:** `validate_ssh_host` gates every argument builder (`base_args`, `base_args_plain`, `tunnel_args`, `scp_command`, `copy_file`, `stage_upload`). The hub also validates before its raw health-check and auto-start ssh invocations (`hub.rs:842`), and so does Add machine (`config.rs:249`). Agent forwarding is off unless `forwardAgent` is set. `protocol.rs` and `protocol.ts` match field for field (`forwardAgent?`, container-level `serde(default)`).
- **Git:** `-c core.fsmonitor=false` and `GIT_OPTIONAL_LOCKS=0` are on both `GitService` and `worktree::run_git`, with tests that fail without them. Clean filters stay on per the owner decision.
- **Remote media:** never a local fallback (503 or 504 per code), a capability gate (`fs.content.v1`), per-chunk version pinning, a 256 MiB cap, SVG served as an attachment, and the CSP sandbox kept.
- **Run state:** `unknown` unless confirmed. Transport loss maps to unknown, not exit. Lock order is consistent with the existing session-summary locks.
- **Saved commands:** re-checked by `check_run_command`, deduplicated, capped at 20, local projects only (the web gates on local plus `project.commands.v1`). The boot test proves saving, re-adding and reconnecting runs nothing.
- **forward_or_fail:** a disconnected host now gets `host_unavailable` instead of a silent drop.
- **New wire fields** (`recent`, `withUnlisted`, `unlistedSessionIds`, `runState`, `viewId`, `fs.content.*`, `project.commands`) are optional or defaulted and capability-gated, and they match field for field.
- **Quick Open recents:** stat'd through the confined `FileService`, so `../etc/passwd` is dropped (tested). Files opened through a scope outside the workspace are not recorded.
- **Frozen targets** in the Navigator and FileEntryMenu.

## Unresolved questions

- M1: should link-open be an allowlist of passive kinds? That is stricter and may refuse some legitimate documents, so it is the owner's call.
