# Where Perch stands among editors, ADEs and agent apps (2026-11-30)

Perch at `8df6467f` (local `main`, unreleased 0.0.1). Competitor facts come from web searches on 2026-11-30. Most of them are vendor posts or secondary write-ups, and I did not install or run any competitor.

## Verdict

Perch is a terminal-led ADE. In shape it sits with Orca, Conductor, Emdash, Paradev (formerly Superset) and T3 Code. It is not an editor; it keeps its own editor and "open in your editor" both (owner's decision, 2026-11-30).

**Correction after reading the sources (2026-11-30, 16:20).** Agents that survive the app are not unique to Perch:
- Orca and Paradev also keep agent terminals in a daemon.
- Orca also keeps remote terminals alive on the remote host.

What stays Perch's own:
1. It is native (Rust, GPUI, libghostty-vt) where those peers are Electron.
2. Its daemon's screen is Ghostty's engine, where Orca's is `@xterm/headless`.
3. Its Chat is a view over the real CLI, where Orca's and T3 Code's drive Anthropic's Agent SDK.
4. It is GPL with no account, and no analytics library was found in its source.

The first claim still has to be measured (see the launch plan).

## Checked in the competitors' code and docs

| App | Do agents survive quitting the app? | How | Source |
| --- | --- | --- | --- |
| Orca (MIT, Electron) | Yes: quit, crash and auto-update. Gone after a reboot; layout and scrollback are restored from disk. | A background daemon owns the PTYs and runs an `@xterm/headless` emulator with durable scrollback checkpoints. Remote PTYs are leased by a relay on the remote host. | `docs/site/content/docs/model/session-restore.mdx`, `docs/.../ssh.mdx`, `src/main/daemon/`, `package.json` (`@xterm/headless`), commit `c65c4996` |
| Paradev, formerly Superset (ELv2, Electron) | Yes, across app restarts. | A Node `pty-daemon` that hands its live PTY file descriptors to a newer daemon on upgrade, so even a daemon update keeps sessions. Perch's perchd cannot do that yet. | `packages/pty-daemon/src/main.ts`, `Server/Server.ts` (handoff), blog `terminal-daemon-deep-dive.mdx`, commit `849d222a` |
| T3 Code (MIT, Electron) | Not by default: the desktop stops its backend on quit. With `t3 service install` the server runs as a background user service and its sessions keep running. | Node server with node-pty; Claude runs through `@anthropic-ai/claude-agent-sdk`. | `apps/desktop/src/app/DesktopApp.ts`, `docs/user/background-service.md`, `apps/server/package.json`, commit `97f10b9e` |
| Emdash (Electron) | Only for tmux-backed sessions; direct PTYs belong to a desktop worker. | Optional tmux wrapping of the same invocation. | `agents/risky-areas/pty.md`, commit `05eb322` |
| Conductor (closed source) | No: "If you close the app or shut down your Mac, those sessions end." Cloud workspaces keep running. | Not open. | conductor.build/llms-full.txt |
| Claude Code desktop | Local: not documented. Cloud sessions "continue even if you close the app". | Not open. | code.claude.com/docs/en/desktop.md |

## The landscape

| Kind | Examples (2026) | What they own | Perch against them |
| --- | --- | --- | --- |
| Editors with an agents window | VS Code (Agents window; Agent Host lets one session show in several windows, over SSH or in the cloud), Cursor 3 (Agents Window: local, worktree, cloud and SSH agents), Zed (parallel agents and terminal threads, ACP), JetBrains Air in IDEs (EAP, uses installed agents) | Code intelligence (LSP, debugger, extensions) and the place where people already edit | Perch has editing (CodeMirror on the web, a native file editor), Quick Open and review with syntax colour, but no LSP or debugger. It has to live beside one of these, not replace it. |
| Vendor agent apps | Claude Code desktop (parallel sessions, worktrees, diff review, previews, Dispatch from the phone, nested sessions since October), Codex app (worktrees, automations, cloud threads, Mac and Windows) | The best support for their own agent, and the provider's login and cloud | They commoditise the one-provider case. Perch's case is several providers in one place, and work that survives the app. |
| Multi-agent ADEs and control panels | Orca (MIT, "10 to 100 agents", fan-out and compare, Design Mode, CLI, mobile app), Conductor (Mac, worktree per task, PR flow, cloud workspaces), Emdash (about 22 CLIs, SSH), Paradev, formerly Superset (ELv2), Sculptor, T3 Code (MIT, translates each CLI's event stream into one UI, desktop, web and mobile, about 45k stars), JetBrains Air standalone, OpenCode Rune (its own agent only) | Orchestration UX, worktree-per-task flows, distribution and community | Perch's closest peers, shipped and with users. Orca and Paradev already keep agents alive in a daemon. Perch's difference is native code, Ghostty's engine and a chat that is the real CLI. |
| Agentic terminals | Warp (open-sourced its ADE in 2026, Oz cloud agents), herdr (GPUI with libghostty-vt, the stack Perch's native client follows) | The terminal itself | Perch is closest to these at its core, with files, review, preview and bots around it. |

## Where Perch leads (verified)

1. **Native, not Electron.** Orca, Paradev, T3 Code and Emdash ship Electron apps (their build configs). Perch's native client budgets itself at 120 MB idle (`scripts/measure-native-memory.sh`). Nobody has published a like-for-like benchmark yet, so the first to publish one owns the claim.
2. **Ghostty's engine in the daemon.** perchd's screen is libghostty-vt, with an exact repaint checked against the live screen. Orca's daemon uses `@xterm/headless`, and Paradev and T3 Code keep byte history. Today's audit found Perch's use sound, and its two bugs are fixed.
3. **The chat is the real CLI.** Chat is a view over the same PTY, so hooks, skills, plugins and slash commands behave exactly as in the terminal. Orca's Chat and T3 Code drive the Agent SDK, Zed uses ACP, and Rune runs only OpenCode's agent.
4. **Open and accountless.** Perch is GPL-3.0, with no account and no analytics library in its source. Orca documents telemetry (`docs/site/content/docs/telemetry.mdx`), and Paradev is source-available (ELv2).
5. **Several providers on one task**, through `perch spawn` sub-sessions with receipts, plus Projects memory. Orca's CLI lets agents add worktrees and post checkpoints, so this is a smaller lead than it looked.

Now table stakes, not leads: agents that survive the app (Orca, Paradev), a phone app (Orca, T3 Code, Conductor, Claude Dispatch), bots (Orca has `src/main/bots`) and SSH remotes (Orca, Cursor, VS Code, Emdash).

## Where Perch trails

1. **It isn't shipped.** It is unreleased 0.0.1, Mac-only for the alpha, with no Windows and an experimental Linux desktop. Release builds are ad-hoc signed and not notarized (`.github/workflows`), so first launch needs a Gatekeeper override. Every peer above is shipped.
2. **"Light" isn't true yet.** The daemon fell from 477 MB to 93 MB after today's fix. The native window's climb past 400 MB is still unexplained, and each terminal is held in three full emulators.
3. **The remote path isn't proven on a real Linux host (D3).** It is the roadmap's first priority.
4. **No cloud agents.** That is deliberate (local-first), but Cursor, Codex, Conductor, Warp and Claude all offer them.
5. **No editor depth.** Perch depends on handing off well to the user's editor.
6. **Orchestration UX.** Orca's fan-out-and-compare and Conductor's PR flow are more polished task flows. Perch's decisions rule out task ceremony, so this is a choice, but it is the feature these products sell on.

## Recommendation

Don't chase editor features or Orca parity, and don't lead with "survives the app": Orca and Paradev say it too. Lead with what only Perch can show, each claim backed by a check anyone can run:
1. **Light:** a published benchmark against Orca, T3 Code and Paradev.
2. **Exact:** the same full-screen TUIs redrawn after a restart.
3. **Real:** the chat over the real CLI, with your own hooks.
4. **Yours:** GPL, no account.

The plan is in `plans/261130-1616-launch-and-demo-videos/`.

## Main at `2c721671` (checked 2026-11-30)

The merges since `8df6467f`:
- The Storage popup finds rebuildable coding leftovers and deletes only what the person approves.
- The review redesign (one toolbar row, a quieter changes rail, Compare offers Branch).
- Git status names where HEAD left the default branch.
- A dropdown that draws in place from its first frame.

Checked in a clean worktree:
- **Rust tests:** perch-core (1,269) and perchd pass.
- **Build and formatting:** `npm run build` passes and `cargo fmt --check` is clean.
- **Clippy:** no new warnings; every warning dates from Nov 13-21.
- **`npm test`: 4 failures**, all in `packages/web/src/components/chromeViews.test.tsx` ("… sessions have one full-row selection and a sibling menu button"). They are not from these merges. They started at `4e3dbc66` ("quieter 28 px rows … hover-only row actions"): the test passes at `4e3dbc66^` and fails at `4e3dbc66`. The row's select button now sits in a `<span>`, not directly in the row.
- **Storage popup:** its delete path follows the rules in `storage.rs`'s header. Fixed rules, items named by scan id and not by path, a recheck of device, inode and symlinks just before deleting, anything in use locked, and terminal history removed only by perchd.
- **Not run:** `cargo test -p perch-native` and the parity compare (the merging session's brief required both).

## Unresolved questions

- Is the `chromeViews` failure a stale test or a real regression in the sidebar rows' semantics? It belongs to the sidebar lane.

## Sources

- VS Code: https://code.visualstudio.com/blogs/2026/10/28/vscode-wrapped, https://code.visualstudio.com/docs/agents/run/agents-window
- Cursor 3: https://cursor.com/changelog/3-0
- Zed: https://zed.dev/blog/parallel-agents
- JetBrains Air: https://blog.jetbrains.com/blog/2026/09/22/introducing-jetbrains-air/, https://blog.jetbrains.com/ai/2026/10/air-in-ides-eap/
- Claude Code desktop: https://code.claude.com/docs/en/desktop.md
- Codex app: https://developers.openai.com/codex/app
- Orca: https://github.com/stablyai/orca
- Conductor: https://www.conductor.build/docs
- T3 Code: https://raw.githubusercontent.com/pingdotgg/t3code/main/README.md
- Emdash: https://raw.githubusercontent.com/generalaction/emdash/main/README.md
- Paradev (formerly Superset): https://github.com/superset-sh/superset (cloned at `849d222a`)
- Warp: https://www.warp.dev/newsroom/2026/4/28/warp-open-sources-its-agentic-development-environment
- Earlier comparison and audits: research-261130-0211-perch-vs-rune-memory-and-benefits.md, audit-261130-0211-ghostty-vt-vs-rune-herdr.md
