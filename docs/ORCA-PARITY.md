# Orca reference, not a roadmap

Perch learns from [Orca](https://github.com/stablyai/orca), but is not a port or
a completeness exercise. [ROADMAP](ROADMAP.md) owns priorities;
[PUBLIC-ALPHA](PUBLIC-ALPHA.md) owns release gates.

This selected inventory replaces the old tiered grep survey, whose missing
markers had become stale. Refreshed 2026-11-21 against `56a0fe69` and Orca's
public README and CLI docs (`plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`);
not a fresh runtime comparison. Orca now ships a Chat or Terminal view, a
coordinator that starts worker agents, bots, schedules and webhooks, iOS and
Android apps and cloud VMs, so most rows below are shared ground. The skills, orchestration, agent hooks and worktree
setup rows were compared against Orca `c65c4996` on 2026-11-30 ([comparison](../plans/261130-2054-agent-skills-and-hooks/comparison.md)).

| Area | Perch implementation | Relevant gap / deliberate limit |
|---|---|---|
| Real CLI agents/shells | Provider manifests, native observations and OSC-title fallback; an agent's exit ends its tab. | Provider-specific evidence differs; not a second harness/chat product. |
| Chat or terminal view | UI/CLI per device: a chat view over the same real CLI (web, the native macOS app through Settings > General, phone). | No stream-json mode; the open rows are in [NATIVE-UI-PARITY](NATIVE-UI-PARITY.md). |
| Worktrees | Background local create/cancel/retry, start-from, include/shared paths, external discovery, rename/pin/nesting and guarded deletion. | Remote workspace inventory/jobs incomplete; per-user shared paths and squash-merge detection are not implemented. |
| Tabs and splits | Mixed terminal/file/review/browser order and splits, shared through the core by every device; remote file and diff surfaces route to their host. | Not arbitrary grouping/tear-off. |
| Continuity | Local perchd, retained history, screen repaint, tri-state liveness and bounded queues. | Bounded history, not infinite transcript; app/core survival is not reboot/daemon survival. |
| Attention | Local Needs You / Welcome Back, toasts/sound and desktop notifications on both desktop apps. | Remote event relay, per-user read state and notification deep links deferred. |
| Terminal extras | Ghostty's engine (native) and xterm.js (web): search, OSC 52, kitty keyboard and graphics, links, IME, bounded context copy. | No need to treat these as missing because an old inventory did. |
| Navigation | Navigator (Cmd-P) for sessions, agent launch, ranked file search, Run and saved commands. | Native Navigator gaps are in ROADMAP. |
| Files | Drafts/conflicts, a native editor on macOS (CodeMirror on the web), Markdown, images with zoom, Quick Look or in-app media, archive extraction/download, default-app open. | Richer Open With and unknown-file fallbacks remain. |
| Git/review | Status/diffs, commit/push, inline anchored comments and agent packets; a native diff on macOS. | Thin PR/status/checks integration later. |
| Context handoff | Local bounded Context Bridge; explicit send to Claude, Codex, Pi and OMP at an empty prompt, otherwise Copy. | No arbitrary PTY injection; remote and further safe provider transports later. |
| Usage/profiles | Plan usage windows, API-equivalent spend estimates and threshold alerts; iTerm/Ghostty profiles. | Not an account manager; Warp import not implemented. |
| Remote/phone | Perch federation, reduced direct SSH/tmux, a paired browser/PWA through LAN, Tailscale or a relay the person deploys, shared CLI input. | Full managed remote workspace remains; no native phone app (an iOS spike only); no hosted relay or cloud VMs (DECISIONS 2026-11-21). |
| Browser | Browser tabs/drawer; native WebKit panes on macOS with failed loads, Find, zoom, popups, downloads and profiles. Agents read and drive local pages with `perch browser` after the person's Allow; Design mode sends notes to an agent (ARCHITECTURE-BROWSER-AGENTS). | Computer use is a proposed plan, not built; frames of another origin are a closed box to agents; no phone or remote-host browser verbs. |
| Agent-facing CLI and coordination | `perch` with a per-session token: guide, spawn, suggest, list, read, stop, send, inbox, steer, interrupt, report, exec, memory, mod. A lead session coordinates its sub-sessions through it. | Depth 1, a live-children cap the owner sets; no tasks, gates or coordinator loop that plans on its own (ROADMAP). |
| Skills | A pointer appended to every Perch-launched session's Instructions, for Claude, Codex, Pi and OMP and agents typed into a Perch shell (`agent_identity.rs` `POINTER`); `perch guide` is compiled into the binary (`perchd/src/guide.rs`). Nothing is installed into `~/.claude`, `~/.codex` or a repository. | No skill for agents started outside Perch: every agent command needs a session token ([comparison](../plans/261130-2054-agent-skills-and-hooks/comparison.md) rows 1-3; DECISIONS 2026-11-30). |
| Orchestration | `perch spawn`, `suggest`, `list`, `read`, `stop`, mail with receipts, `perch report` and quiet notes (`sub_sessions.rs`, `agent_mail.rs`). | No tasks, gates, group addresses or coordinator approvals, by decision ([comparison](../plans/261130-2054-agent-skills-and-hooks/comparison.md) rows 4-10; DECISIONS 2026-11-06 and 2026-11-30). |
| Agent hooks | Per-launch bridges: Claude's `--settings` file, Codex's private app-server, Pi's and OMP's extension, OpenCode's plugin, and the same through shell shims (`native_ui/`, `shell_integration.rs`). The repository's and the person's own hooks still run; `launch_keeps_user_and_repo_hooks` pins Perch's side. | Agents started outside Perch are not observed; no tool-deciding hooks; Claude's merging of `--settings` hooks with the others is Claude's behaviour ([comparison](../plans/261130-2054-agent-skills-and-hooks/comparison.md) rows 11-15). |
| Worktree setup | A project's setup command, saved in Perch's settings and run once in a new checkout's own Run terminal when the create form has it ticked; for agents' checkouts only with the project's switch on (ARCHITECTURE "Run, and a project's worktree setup command"). | Not read from the repository (no `orca.yaml`), local only, no archive hook, and a sub-session does not wait for setup ([comparison](../plans/261130-2054-agent-skills-and-hooks/comparison.md) rows 16-17). |
| Bots and automations | Bots (Settings > Bots and the sidebar): a named, always-running lead session that people message from Telegram, Slack, GitHub or Linear, with schedules ([CONNECTING-BOTS](CONNECTING-BOTS.md)). | Perch's own design (DECISIONS 2026-11-22, 2026-11-26 and 2026-12-02), not Orca parity. |
| Desktop weight | Native GPUI app on macOS, 44 MB with one terminal (ROADMAP). | macOS only; Linux and Windows native builds untried. |

## Not parity tasks

Orca features such as floating terminals, kanban, its run/task/gate orchestration,
schedules and webhooks, account hot-swap and issue-system suites do not become Perch requirements by
appearing in a comparison. Browser design mode, agent browser verbs and computer use are goals since 2026-11-30
(DECISIONS).
Bots are built on Perch's own terms (DECISIONS 2026-11-22), not as Orca parity.

For current Perch contracts read [ARCHITECTURE](ARCHITECTURE.md); for dated
competitive research see [PRODUCT-STRATEGY](PRODUCT-STRATEGY.md). Consult Orca
source for ideas/invariants, not a file layout or an implicit to-do list.
