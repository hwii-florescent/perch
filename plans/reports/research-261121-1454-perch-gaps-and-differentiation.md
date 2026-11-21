# Perch: what is left, and how to stand out

> **Corrections (2026-11-21, owner review):**
> - The native GPUI app is in daily use: `scripts/reinstall-desktop-native.sh` installs it as
>   `/Applications/perch.app`, and it has Files, Git, diff, editor, browser and stock screens. The
>   "not used, not packaged, Tauri-only" statements below came from a stale ROADMAP section.
> - The Chat/CLI switch and a `perch`-CLI coordinator already exist.
> - "No vendor cloud" is not a selling point. A hosted relay is wanted but unfunded, so
>   user-deployed relays fill the gap for now; pillar D below is withdrawn.
> - Bots are a later feature. The current priority is fixing bugs and UX for a macOS release:
>   `plans/261121-1519-macos-release-readiness/plan.md`.

Researched 2026-11-21 14:54 EST. Sources: `docs/ROADMAP.md` (audited 2026-11-07), `docs/PRODUCT-STRATEGY.md`,
`docs/PUBLIC-ALPHA.md`, `docs/ORCA-PARITY.md`, repo state, and web research (links at the end).

## Bottom line

Perch has no shortage of features. Its main gap is that almost nobody can use it yet. The repo
has no README, the only release is `v0.0.1-beta.1` (2026-10-07), the GitHub repo has 0 stars, and
1,221 commits have landed since October 1. Meanwhile the features Perch treats as its edge have
become standard. Orca now ships a Chat/Terminal switch, a coordinator with worker agents, bots,
automations, mobile apps, SSH hosts and cloud VMs. Zed ships parallel agents in a threads sidebar
with terminal threads for Claude and Codex. MausBot ships a cross-provider bot roster with
schedules, voice and computer use. Building more features will not set Perch apart.

Perch should compete on what the others have not owned: **the person's attention is the
bottleneck, and Perch is the workspace that wastes the least of it and never misleads it.**
Several of Perch's existing decisions already point this way: honest state, reports treated as
claims and not proof, a small attention queue, and low overhead. The next step is to make that
the product, ship it, and prove it on real users.

## 1. What is left

Condensed from ROADMAP and PUBLIC-ALPHA. Items are grouped by what they block.

| Area | Remaining | Blocks |
|---|---|---|
| **Release** | README and demo, packaged install/upgrade proof, signing, security/privacy/retention docs, release notes. D1–D3 evidence and the five-user differentiation gate have not been run. | Anyone trying Perch |
| **Remote (alpha item 1)** | Owned remote shells and agent runtimes, remote Run, remote background worktree jobs, remote media and download, consent-based runtime install, D3 on a real Linux host. | The "local and remote" promise |
| **Quick Open / Run** | Fuzzy ranking, recent files, `.gitignore` handling, shared action targets, session-free connect. Saved project commands, and a running/exited state in Navigator. | Daily ergonomics |
| **Native GPUI client** | No person has used it, and it is not packaged. Layout restore, tab drag and tab menu, closed-tab history, the rest of the terminal parity list. Files and editor, review, browser, chat view, Project home, memory, usage, mods, settings, notifications and updates still run only in Tauri. Linux and Windows are untried. | The "lightweight" claim, which is measured only on native (44 MB against roughly 231 MB for Tauri) |
| **Chat (UI) mode** | Queue cards, Steer, Rewind, `/compact`, prompt recall, background-task strip. OMP approval shapes. Optional Claude stream-json mode. | Matching Claude desktop and Orca chat |
| **Subagents and sub-sessions** | Read-only child transcripts. Codex, Pi and OMP subagents and teams. Live runs for non-Claude receivers, `--worktree`, phone layout, inbound control. | Credible "cross-provider" claim |
| **Projects** | View of the repo's own `CLAUDE.md`/`AGENTS.md`, remote Projects, file picker, reference list and search on Project home, PR refresh. | Matching Claude Projects |
| **Later** | Honest reopen/resume with the provider conversation ID, thin PR/checks workflow, opt-in OSC 133 shell integration, Dock badge, listening ports, sleeping idle Workspaces. | Polish |

**Structural risk:** three frontends are being built at once (React web, the Tauri shell and
GPUI native) on top of a mod SDK whose stock screens can be cloned. Any feature planned for both
Tauri and native is built twice. That is the main reason the release keeps slipping.

## 2. Where the competitors are now

| Product | What it owns (Nov 2026) | Implication for Perch |
|---|---|---|
| **Orca** (MIT, YC, about 132k stars per its README) | Worktree per agent, about 35 CLI agents, Chat or Terminal with lossless switching, a coordinator that starts worker agents, bots triggered from Slack, Linear and GitHub, schedules and webhooks, iOS and Android apps, SSH, remote server and cloud VMs, computer use, design mode, plugin catalog, account switching, `SOUL.md`/`MEMORY.md` memory. | Orca covers almost every feature Perch has. Feature parity is lost, so stop measuring against it. Orca is Electron-class and has a very large surface; its weak spots are weight and complexity. |
| **Zed** | Native editor. Parallel agents (Apr 2026), a threads sidebar grouped by project, optional worktree per thread, terminal threads for `claude`/`codex`/`amp` (May 2026), the ACP registry. | Zed already is the fast native app with agents beside the code. Perch should not try to become an editor. Treat Zed as the companion editor. |
| **MausBot / OpenMausBot** (Apache-2.0, about 26k stars) | Agent CLIs as chat-contact "bots". Channels, team playbooks, a Chief of Staff, routines and schedules, webhooks, Composio's 500+ apps, voice, cloud or local VM computer use, approval cards, an MCP control plane. | This is the "AI team" and automation lane, aimed at a different user. Perch's no-scheduler, no-coordinator stance is correct here: do not follow it. |
| **cmux** | Swift/AppKit with libghostty, a native terminal and browser for supervising CLI agents, notifications. Mac only. | Owns "native terminal for agents" on macOS. Perch native is cross-platform GPUI with a real project model, but only once it ships. |
| **Superset / Conductor / T3 Code / Emdash** | Worktree, agent, review and PR loops. | Commodity. |

**What users say hurts** (Addy Osmani, Pragmatic Engineer, Simon Willison, practitioner posts):
review is now the bottleneck, not generation. Each extra agent multiplies context-switch
recovery, and some experienced developers run fewer parallel agents because they cannot review
the output. None of the competitors above is built around reducing that cost. They are built to
let you start more agents.

## 3. How Perch can be unique

These build on what Perch already has. In order of leverage:

### A. "Proof, not claims": verified evidence for agent work (strongest, nearly vacant)

Every tool shows what an agent says it did. Perch already separates lifecycle, needs-you,
receipts and claims (DECISIONS 2026-11-06), records per-turn change snapshots, and reads OSC 133
command marks with exit codes. Combining these gives each finished turn an **evidence card**:
files changed (from snapshots), commands actually run and their exit codes (from the PTY, not
the transcript), whether tests ran after the last edit, and "claimed tests pass, but no test
command was observed" mismatches. This targets the review bottleneck directly, works for every
provider because it reads the PTY and Git, and fits Perch's "unknown is not success" stance.
Orca and Zed show diffs, but neither checks claims.

- Prerequisite: opt-in OSC 133 shell integration (already a listed follow-up).
- Keep it observe-only. Perch never re-runs or judges code.

### B. A review queue across every session

Replace "watch N terminals" with one ordered queue: what is ready to review, what is blocked on
you, what failed. Each item carries its evidence card and annotate-and-send-back. Perch has the
parts already (By status, Project home groups, anchored review packets, family strip). The
change is that review becomes the home screen, not attention plus a diff tab. Measure it:
minutes from "agent finished" to "landed or rejected".

### C. Lightest native agent workspace that is not an editor

GPUI native measured 44 MB against Electron-class peers. Zed is native but is an editor; cmux is
native but Mac only and terminal-first. "Native, cross-platform, about 50 MB, survives restarts,
works with your editor" is a real position, but only after native ships. **Choose native as the
product on macOS, freeze new feature work in Tauri, and port review and the editor next.**
Otherwise this advantage stays hypothetical.

### D. Remote and phone with no vendor cloud

An end-to-end sealed relay on the user's own free Cloudflare Worker, Tailscale, LAN, and a
headless core on the user's own Linux box. Orca offers cloud VMs; MausBot's mobile access is
unfinished. For privacy-minded and company-laptop developers, "no Perch account, no Perch
servers, your subscription, your machine" stands out. It needs remote item 1 (owned runtimes)
and a deployed reference relay.

### E. (Optional, novel) Agents that customize Perch itself

The mod SDK, with every stock screen cloneable, means "ask your agent to build the panel you
want" is possible. Nobody markets this. It is a strong demo, but it adds surface area, so
pursue it only after A–C.

### Avoid

Bots, schedules, webhooks, Composio-style integrations, computer use, design mode, provider
count, account switching, a coordinator, kanban. Orca and MausBot own these, and they contradict
Perch's approved decisions.

## 4. How to attract users

1. **Ship a release people can read.** A root `README.md` with a one-sentence pitch, a 30–60 s
   GIF, `brew install --cask`, and a "Perch vs Orca / Zed / cmux" page that admits where Perch is
   worse (cmux's compare pages show the format works).
2. **One demo that only Perch can do honestly:** start Claude and Codex, close the laptop, answer
   a question from the phone through your own relay, reopen, and find the same processes and
   drafts with an evidence card showing "tests ran, 2 failed" where the agent claimed success.
3. **Run the five-user gate in PUBLIC-ALPHA §9 now**, before more features. It is already
   written and has never been run.
4. **Post where the pain is discussed:** reply to review-bottleneck posts with the evidence-card
   and review-queue demo. Lead with "spend less attention", not "run more agents".
5. **Keep the license and privacy story short and visible:** GPL-3.0, local-first, no telemetry
   (confirm first), no account.

## 5. Next steps

1. Decide the frontend: native GPUI as the macOS product, with Tauri feature-frozen. (Owner decision.)
2. Write `README.md` and a demo, and cut `v0.0.2-beta` from current main with packaged install proof.
3. Spec the evidence card: OSC 133 opt-in integration, then card data from `agent_change_snapshots`
   plus command marks plus Git. Add one Rust projection test.
4. Make the review queue the default Project home view, reusing the existing Overview groups.
5. Run PUBLIC-ALPHA §9 with five users; update PRODUCT-STRATEGY §3 with the 2026-11 competitor table above.
6. Close remote item 1 (owned remote runtimes) to make pillar D real.

## Unresolved questions

- Is native GPUI the macOS product, with Tauri frozen? That changes where every next feature goes.
- Is a hosted reference relay acceptable, or must it stay strictly bring-your-own?
- Does Perch send any telemetry? The privacy pitch depends on the answer.
- The Orca star count (about 132k) comes from a single README fetch and looks high. It does not
  change the conclusion.

## Sources

- [Orca README](https://github.com/stablyai/orca), [Orca releases (Releasebot)](https://releasebot.io/updates/stablyai/orca)
- [OpenMausBot README](https://github.com/milind-soni/OpenMausBot), [ScriptByAI review](https://www.scriptbyai.com/openmausbot-grok-bot-alternative/)
- [Zed: Parallel Agents](https://zed.dev/blog/parallel-agents), [Zed: Terminal Threads](https://zed.dev/blog/terminal-threads), [Zed parallel agents docs](https://zed.dev/docs/ai/parallel-agents), [ACP Registry](https://zed.dev/blog/acp-registry)
- [cmux comparisons](https://cmux.com/compare), [Superset vs T3 Code](https://superset.sh/compare/superset-vs-t3-code), [Nimbalyst: 8 open-source agent workspaces](https://nimbalyst.com/blog/open-source-agent-workspace-alternatives-2026/)
- [Addy Osmani: The Orchestration Tax is You](https://addyosmani.com/blog/orchestration-tax/), [Addy Osmani: Your parallel agent limit](https://addyosmani.com/blog/cognitive-parallel-agents/), [Pragmatic Engineer: parallel agents](https://blog.pragmaticengineer.com/new-trend-programming-by-kicking-off-parallel-ai-agents/), [Simon Willison: parallel coding agents](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/)
