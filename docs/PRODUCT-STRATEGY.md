# Perch: product and technical strategy

## Status, authority, and reading order

Recorded 2026-10-04 from the product/architecture research and subsequent owner discussion. Implementation baseline: `1212d5e1e554b646e97827a51dfa9d1ad47b2b6d`. Local Orca reference: `564f1352`.

**Owner direction:** aim for the earliest **differentiated** public release, not the earliest release of the current agent-terminal application. Durable terminals alone are insufficient. Build and validate a coherent project workspace before launch.

This is long-term rationale and dated research, not the current backlog or an implementation certification. [ROADMAP.md](ROADMAP.md) tracks remaining work; [ARCHITECTURE.md](ARCHITECTURE.md) describes current contracts; [DECISIONS.md](DECISIONS.md) records approved departures from proposals here. The research found no exclusive feature moat; differentiation remains a hypothesis to validate against alternatives.

**Updated 2026-12-10.** The 2026-10 research that has been built or overtaken (the competitor snapshot, the target
architecture proposals, the original feature classification, the original experiments and the sources) is in
[archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md). What stays here is the thesis, the users,
the 2026-11 competitor update, the performance budgets and security boundaries, the risks and the decision discipline.
Computer use, design mode and the native chat view, which the 2026-10 text rules out, were decided later: see DECISIONS
2026-11-05, 2026-11-30 and 2026-12-01.

Read together:

- [PUBLIC-ALPHA.md](PUBLIC-ALPHA.md): bounded release requirements, acceptance scenarios and evidence gates; the whole strategy is not a launch prerequisite.
- [UI-UX-DIRECTION.md](UI-UX-DIRECTION.md): interaction proposals and shared UI conventions; newer decisions take precedence.
- [ROADMAP.md](ROADMAP.md): current status, gaps and priorities; replaces historical build sequences.
- [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md): current ownership/safety and verification guidance.
- [ORCA-PARITY.md](ORCA-PARITY.md): selected comparison, not requirements.

### Evidence conventions

- **FACT:** inspected source or documented external behavior. Product documentation establishes a documented capability, not independently tested quality.
- **INTERPRETATION:** a conclusion from the evidence.
- **RECOMMENDATION:** the proposed Perch contract. Unless otherwise labeled, target designs and budgets below are recommendations.

Research covered source in perch-core, perchd, perch-desktop, shared/web, terminal/session, filesystem, Git/review, worktrees, remote routing, protocol and native-agent bridges. It also used current official repositories, docs and release discussions linked in section 25. Competitors were not installed or benchmarked. No Perch performance measurements were taken in this research. Source risks are not reproduced incident reports. External sources are a dated research snapshot, not a compatibility guarantee; verify supported versions again before implementation/release.

## 1. Final product thesis

> **Perch is a lightweight, durable workspace for terminal-led development. It keeps real shells and coding agents alongside the files, changes, and app previews needed to understand their work, across local and remote projects.**

The install-worthy promise:

> Open a project, leave its work running, and return to the same terminals, files, and decisions—locally or remotely—without changing your CLI or editor.

Browser-like means opening resources in tabs, scoped contexts, splitting related work, simple navigation, and reliable restoration. It does not mean building a general browser, automatically archiving development work, or treating a process like a disposable web page.

### Beyond Ghostty + Claude Code + worktrees + an editor

That combination can reproduce most individual capabilities. Perch should remove recurring coordination work:

- Remember which execution belongs to which checkout and machine.
- Reattach to a surviving process rather than accidentally start another.
- Bring a real question to the user without inspecting every terminal.
- Put the relevant resource/diff beside the execution.
- Preserve drafts and context through crashes and reconnects.
- Safely stop owned execution when its tab/context is explicitly removed.
- Offer the same resource workflow remotely without hand-assembled tools.

**INTERPRETATION:** Perch is valuable when managing continuity costs more attention than writing commands. The product is the coherent workflow, not a collection of individually unique features.

**RECOMMENDATION:** Validate reduction in navigation, reconstruction and uncertainty. Do not market ordinary terminals, worktrees, generic tabs, Rust, or provider count as unique.

## 2. Users and core workflow

### Primary user

An individual developer who already prefers CLI tools, uses one or several coding agents, works across projects/parallel checkouts, sometimes uses a remote workstation, and wants an editor available without making the editor own every workflow. Design for two to five concurrent streams of work, not fifty agents.

Secondary users include remote-Linux developers on macOS, developers handling logs/reports/screenshots/data alongside code, and people checking progress or answering a question from a phone. Team administration, no-code users, and production autonomous-agent operations are not the design center.

### End-to-end workflow

1. Explicitly add a local or remote project folder.
2. Use the original checkout or request an isolated context.
3. Open a shell or installed agent; no compulsory task/model/account wizard.
4. Open relevant files and changes beside it.
5. Explicitly run a known project command when needed.
6. Switch away; execution continues.
7. Respond when trustworthy evidence says attention is needed.
8. Review changes, use Git/PR tools, and close completed work.
9. Quit and return without reconstructing context.

Install to reduce coordination between terminals, paths, worktrees, machines and agent attention. Keep using Perch because restoration, reconnection, terminal input and closure become predictable enough to stop thinking about.

### Deliberate noncompetition

No best-model/harness race, comprehensive code intelligence, full debugger platform, Git history/branch-management replacement, issue tracker, orchestration engine, general browser, or provider account management (Perch reports plan usage, estimated spend and threshold alerts from local data; it does not hot-swap accounts or bill). External editors remain first-class companions.

## 3. Competitive analysis

The following are documented capabilities, not comparative performance or reliability scores. Do not infer a missing feature from a brief comparison.

### 2026-11 update

**FACT** (READMEs, release notes and blog posts, read 2026-11-21; sources in `plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`):

| Product | What it owns (Nov 2026) | Interpretation for Perch |
|---|---|---|
| Orca (MIT) | Worktree per agent, about 35 CLI agents, Chat or Terminal with lossless switching, a coordinator that starts worker agents, bots triggered from Slack, Linear and GitHub, schedules and webhooks, iOS and Android apps, SSH, remote server and cloud VMs, computer use, design mode, plugin catalog, account switching, `SOUL.md`/`MEMORY.md` memory. | Covers almost every Perch feature; feature parity is lost, so do not measure against it. Its weak spots are weight (Electron) and surface complexity. |
| Zed | Native editor; parallel agents (Apr 2026) in a threads sidebar grouped by project, optional worktree per thread, terminal threads for `claude`/`codex`/`amp` (May 2026), the ACP registry. | Already the fast native app with agents beside the code. Perch should not become an editor; treat Zed as the companion editor. |
| MausBot / OpenMausBot (Apache-2.0) | Agent CLIs as chat-contact bots: channels, team playbooks, a chief-of-staff agent, routines and schedules, webhooks, Composio's apps, voice, VM computer use, approval cards, an MCP control plane. | The "AI team" and automation lane for a different user. Perch's bots, when they come, stay later and smaller (DECISIONS 2026-11-21). |
| cmux | Swift/AppKit with libghostty: a native terminal and browser for supervising CLI agents, notifications. Mac only. | Owns "native terminal for agents" on macOS. Perch's native app adds the project model, files, review and phone, and must ship to count. |
| Superset, Conductor, T3 Code, Emdash | Worktree, agent, review and PR loops. | Commodity. |

**INTERPRETATION:** Practitioners (Addy Osmani, Pragmatic Engineer, Simon Willison) report that review, not generation, is now the bottleneck, and that each extra agent adds context-switch cost. The products above are built to start more agents, not to reduce that cost. This is where Perch's honest state, receipts-versus-claims and small attention queue point.

**RECOMMENDATION:** Native GPUI is the macOS product (DECISIONS 2026-11-21); compete on spending less of the person's attention and never misleading it, not on feature count. The 2026-10 table below is kept as the earlier snapshot.

### 2026-10 snapshot

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the sixteen-product table of 2026-10 and its three closing judgments. The 2026-11 update above is the current comparison.

## 4. Commodity versus differentiator matrix

| Capability | Market position | Appropriate investment |
|---|---|---|
| Multiple agents | Commodity | Reliable launch and observation; not provider count. |
| Worktree creation | Commodity | Optional isolation and safe lifecycle. |
| Terminal tabs/splits | Commodity | Fidelity, bounded resources, restoration. |
| Durable terminals | Established | Strong failure semantics, not uniqueness claims. |
| Git status/diff/commit | Commodity | Enough to understand and finish work. |
| Explorer/text editor | Commodity | Fast, general-purpose and safe, not IDE breadth. |
| Common previews | Commodity individually | Consistent resource/actions and external fallback. |
| Remote SSH | Established | Complete workflow parity and honest reconnect. |
| Embedded browser | Common and costly | Narrow app-preview use, later. |
| Review-to-agent feedback | Increasingly common | Reuse anchors/packets and trustworthy delivery. |
| Agent dashboard | Commodity | Small attention queue instead. |
| Orchestration | Crowded, volatile | Leave to agents/external tools. |
| Cross-surface continuity | Integration-quality opportunity | Primary investment. |
| Low overhead with many resources | Potential differentiator | Measure and enforce. |
| No required editor/harness/cloud lock-in | Product distinction | Preserve across every feature. |

## 5. Four durable differentiation directions

These are defensible engineering investments, not exclusive moats.

1. **Execution continuity as a tested contract.** Surviving process identity, explicit recovery, uncertainty, no duplicate launch or invisible managed execution. Requires agreement across daemon, database, protocol and UI.
2. **Workspace independent of agent/editor choice.** Useful without an agent, with a manually launched CLI, an external editor, and a non-Git folder. Product discipline can survive provider churn.
3. **Local/remote resource continuity.** Execution, files, Git, worktrees, review and search share a host-qualified context. SSH alone is not the feature.
4. **Low interaction and resource overhead.** Few compulsory concepts, quiet attention, lazy views, bounded memory and quick switching. Must be demonstrated, not inferred from Rust.

The alpha must exhibit a useful portion of all four. The complete long-term feature set is not required; see the separate release contract.

## 6. Implementation research and follow-up

The source survey below originated at the 2026-10-04 baseline. Follow-up status
was refreshed against `8dae768`; it is source inspection, not candidate acceptance
evidence. Do not turn historical observations into new bug reports without
checking the current path.

### Foundations to keep

| FACT from inspected implementation | Decision |
|---|---|
| Rust domain modules plus thin server adapters, especially filesystem/source-control/review. | Keep domain logic out of React and independent of wire handlers. |
| Axum HTTP/WS shared by desktop and browser. | Keep one client boundary. |
| SQLite metadata and durable buffer/save-intent/receipt machinery. | Keep; do not replace with client-only state. |
| Filesystem root descriptors, no-follow traversal, bounded reads, hashes and atomic publication. | Preserve in every new opener and streaming endpoint. |
| Git argv, timeouts, output bounds and preview-based confirmations. | Reuse for mutations; do not reimplement Git bookkeeping. |
| perchd raw bytes, retained logs and ordered replay/live attachment. | Keep PTYs detached from app/core lifetime. |
| Generation-bound input/resize leases. | Preserve one PTY size and explicit control. |
| AgentLifecycleRegistry and provider manifests. | Extend, do not add a second state machine. |
| OpenSSH CLI transport and ControlMaster reuse. | Keep users' SSH authentication/configuration. |
| Tauri/React/Dockview/xterm; terminal-profile import and faithful input. | Keep pending measurements. |
| Review anchoring, packets and delivery receipts. | Improve their placement in the canvas, not rewrite them. |

### Source-risk follow-up

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the 2026-10 list of source risks and the code they were read from.

## 7 to 17. Target architecture

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the 2026-10 target designs for ownership, the terminal, the desktop frontend, the core protocol, surfaces and tabs, files, actions, agent capabilities, attention, projects and worktrees, and remote. Most are built; [ARCHITECTURE](ARCHITECTURE.md) describes them as they are, and sections 18 and 19 below (budgets and security boundaries) stay here.

## 18. Performance budgets and methodology

**Proposed targets, not measured results.** Calibrate from a baseline before advertising. Alpha gates distinguish correctness blockers from targets that may have a documented limited exception.

Reference machines: Apple Silicon Mac with 16 GB RAM/SSD and a representative 16 GB Linux machine/SSD. Release build, fixed fonts/window/grid (120×40), documented populated scrollback, no model requests. Measure Perch-owned processes separately from agent/build-tool children; publish both.

| Metric | Initial target |
|---|---|
| Cold launch → interactive restored shell | p95 ≤ 2 s |
| Warm launch/reattach → interactive shell | p95 ≤ 1 s |
| Mounted local tab switch | p95 ≤ 50 ms |
| Restore inactive resource view | p95 ≤ 150 ms, excluding large decode |
| Empty settled desktop aggregate | ≤ 200 MiB target; investigate > 300 MiB |
| Core idle | ≤ 40 MiB |
| perchd idle resident | ≤ 15 MiB |
| perchd with 20 ordinary idle PTYs | ≤ 80 MiB excluding child processes |
| Desktop/core/daemon, one populated terminal | ≤ 250 MiB |
| Same, five terminals | ≤ 350 MiB |
| Same, twenty terminals, mostly inactive | ≤ 600 MiB |
| Settled idle CPU | < 1% of one core aggregate |
| Local keystroke → visible echo | p95 ≤ 30 ms; p99 ≤ 60 ms |
| Echo under output flood | p95 ≤ 75 ms |
| ASCII parse/render | ≥ 5 MiB/s defined workload |
| ANSI-heavy parse/render | ≥ 1 MiB/s defined workload |
| Daemon capture, no viewer | ≥ 20 MiB/s defined workload |
| Project metadata opening | p95 ≤ 150 ms warm / 400 ms cold |
| First directory page | p95 ≤ 100 ms local, bounded page |
| Open 100 KiB text | p95 ≤ 100 ms warm / 250 ms cold |
| Git status, defined ~10k tracked-file repo | p95 ≤ 500 ms warm / 1.5 s cold |
| Remote reattach after transport available | p95 ≤ 2 s with bounded replay |
| Remote echo overhead beyond RTT | p95 ≤ 30 ms |

Large repo/document, slow disk, DNS, MFA and SSH authentication timings get separate results. Do not hide them inside ambiguous exclusions. Terminal-count budgets cannot be met by dropping state or killing idle shells.

### Benchmark method

Record backend/UI ready, input send, PTY output, parser completion, presentation, queue depth, replay lag, CPU/wakeups, JS heap and native/WebView/GPU memory. Linux PSS and macOS physical footprint avoid misleading summed RSS; explain attribution differences.

Use deterministic ASCII/ANSI streams, recorded realistic TUI patterns, Unicode/combining characters, alternate screen and resize storms. Run 1/5/20 terminals with one/multiple visible. Test 20/80/150 ms RTT, slow consumers, disconnects, history compaction, disk-full/write failure and app/core restart.

Verify byte accounting inside the supported retention interval. A 100 MiB throughput stream does not imply retaining all 100 MiB in an 8 MiB log. Report explicit truncation, never unexplained loss. Collect repeatable distributions, not a single best run.

Follow isolated/headless repo testing rules. Hidden/headless timing is not proof of foreground presentation performance; corroborate actual interactive latency with manual measurement rather than silently running focused automation. Keep benchmarks independent of paid model latency. Use cheap allowed models only for provider end-to-end checks and verify the CLI banner before prompting.

## 19. Security boundaries

Perch runs tools with the user's authority. File API confinement is not a sandbox for launched shells/agents. Same-user malicious code is not excluded by worktrees or ordinary tokens; describe guarantees honestly.

### HTTP/WS and device authority

Keep existing Origin/Host/loopback defenses. Recommend loopback-only default, explicit network exposure, authenticated desktop bootstrap, exact origin validation, revocable device credentials, scoped automation credentials, TLS outside SSH, and bounded connections/messages/requests/queues. Avoid tokens in logged URL queries.

The fixed-port core and desktop ephemeral loopback binding differ today. Network defaults are an explicit release decision. Browser Origin checks and native-client authentication serve different purposes; neither replaces the other. A websocket capability list is not a permission grant.

### Project trust and commands

Inert browsing is allowed without auto-running project scripts, hooks, agents, plugins, package installs or repository-defined providers. Git mutations can execute hooks; diff helpers/textconv/external commands need safe policy too. Approve executable configuration, invalidate approval on relevant changes, and show host/cwd/argv. A project being added is not blanket approval of every future command.

Use argv where possible. Shell snippets are explicitly executable content. Do not execute a filename because the user opened/dropped it, infer scripts from arbitrary names, or inject into a busy terminal. Destructive actions reuse fresh previews/receipts.

### Terminal content and process lifetime

Treat titles, links and escape sequences as untrusted: bound/sanitize metadata, allowlist URL schemes, no clipboard reads, suppress replay side effects, and never turn output into privileged actions. Sending terminal input is execution authority.

A process-group kill does not universally kill all descendants: jobs may change groups or detach. Test supported shells/agents, track managed ownership, and use platform containment where warranted. Promise cleanup of Perch-managed execution, not containment of deliberately escaping processes without a sandbox. Failed/uncertain closure stays visible and retryable.

### Resources/previews

Preserve no-follow/root-descriptor confinement. Handle symlinks intentionally. No active HTML/SVG in privileged DOM; bound decode/parse/cache/archive work. No truncated-save overwrite. Keep the existing archive extraction's traversal, escaping-link and decompression-bomb defenses in every extension.

Live previews need a separate unprivileged security context with no Perch credentials/native commands, constrained navigation/download/permission policy and explicit local-network handling. Different origin alone is not the whole policy. Use external browser fallback until isolation is demonstrated.

Current Tauri permissions are narrow but allow loopback URL patterns. Never navigate that privileged window to arbitrary localhost content or broaden it into general filesystem/launch authority. OS external-open adapters must validate targets and require user intent.

### Credentials, remotes and extensions

Keep provider-owned authentication, prefer host-local credentials, disable default SSH agent forwarding, use private/OS secret storage, and protect transcripts/history/drafts as sensitive data. Bound retention and explain deletion. External plugins are executable code unless isolated; signatures do not sandbox them. A future agent token must not grant desktop-wide authority.

## 20. Extensibility

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md). Mods and stock screens (MOD-SDK, DECISIONS 2026-11-08 and 2026-11-09) replaced it.

## 21. Features and roadmap

### Classification

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the 2026-10 core/important/deprioritize table. Several rows were overtaken (computer use and design mode, the chat view, orchestration); [ROADMAP](ROADMAP.md) and [DECISIONS](DECISIONS.md) are current.

### Current scheduling

[ROADMAP.md](ROADMAP.md) is the single remaining-work list. Mixed local canvas,
local attention, PDF/media viewing, Context Bridge and production WebGL have
landed since this research. Do not repeat the original NOW/NEXT sequence or
schedule from parity tiers. [PUBLIC-ALPHA](PUBLIC-ALPHA.md) still controls launch
evidence; source implementation does not automatically pass a gate.

## 22. Technical risks and mitigations

| Risk | Mitigation |
|---|---|
| Transport loss becomes exit | Typed liveness, incarnation, confirmed stop receipts. |
| Incorrect terminal restoration | Explicit gaps, ordered sizing, checkpoint/corpus tests. |
| Slow viewers exhaust memory | End-to-end queue bounds and processed-output ACKs. |
| Agent integration churn | Version capabilities, recorded fixtures, terminal-only fallback. |
| Frontend/domain competing ownership | Qualified resources and viewer presentation, one lifecycle path. |
| Remote split-brain | Execution-host authority, cached projections, qualified IDs. |
| Lost drafts/external-write races | Preserve base/draft/save-intent recovery and fault tests; no overclaim of locking against unrelated external editors. |
| Worktree removed under live work | Revalidated preflight, explicit stop and visible pending/error state. |
| Daemon updates interrupt sessions | Adopt compatible version, explicit incompatible migration. |
| Preview compromises local authority | Unprivileged context or external fallback. |
| Lightweight claim fails | Reproducible aggregate benchmarks and regression gates. |
| Adapter becomes new chat product | Separate metadata/control from frozen transcript UI. |
| Too many platforms | Mac/Linux/browser foundation; explicitly supported alpha matrix. |
| Scope outruns quality | Three differentiating scenarios and release checklist, not parity count. |

## 23. Original bounded experiments

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the five 2026-10 experiments, most since built.

## 24. Twelve-month end state

With focused small-team development, Perch opens quickly into the last project with a shallow context list and mixed tab strip. Real shells/agents, files/documents and diffs are peers; selected app previews exist only if their security cost is justified. An original checkout needs no workspace lesson; parallel contexts are explicit.

Users split a resource beside an agent, switch projects, quit and return without reconstruction. Remote projects behave consistently; disconnect means unknown, reconnect finds the same surviving process, and unsupported actions are explained rather than simulated locally. Needs You contains actual questions/actions, not all completions. External editors remain one action away.

Lightweight claims cite release measurements. Restoration, replay, closure and draft safety are fault-tested. The product does not manage subscriptions, reinvent the editor, or become an orchestration console.

Success: “Perch remembers where my work lives and what needs me. I still use my tools, but no longer hold their coordination in my head.” If that is not meaningfully easier than cmux/Orca or the existing terminal/editor combination, more integrations will not fix positioning.

## 25. Research sources

Moved to [archive/PRODUCT-STRATEGY-2026-10.md](archive/PRODUCT-STRATEGY-2026-10.md): the links the 2026-10-04 research read.

## 26. Decision discipline

Record deliberate product/safety changes in [DECISIONS](DECISIONS.md) and the
affected contract. AGENTS is a brief contributor entry point, not a detailed
behavior specification. Documentation alone does not enact a migration.

The original ratification checklist is retired: local mixed surfaces/viewers,
watcher close, fail-closed launch and opt-in hibernation are now implemented.
Do not reopen approved choices or call implemented work missing. Remaining
remote/action/restore work lives in [ROADMAP](ROADMAP.md); release support,
security policy and measured performance decisions live in [PUBLIC-ALPHA](PUBLIC-ALPHA.md).
System-sans chrome and picker reordering are not implicitly approved by this
proposal, nor prerequisites hidden inside an architecture migration.
