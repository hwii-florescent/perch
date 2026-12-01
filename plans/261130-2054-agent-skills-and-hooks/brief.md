# Brief: plan Perch's agent skills, orchestration and hooks against Orca's

The owner, 2026-11-30: "I think currently we don't have orchestration skills or hooks like orca yet?" Establish what Perch has, then plan what it should add.

## What Perch has (verify in code)
- `perch guide` and the agent CLI in crates/perchd/src (guide.rs, agent_cli.rs): spawn, suggest, read, send, steer, interrupt, report, inbox, memory, exec on a host, mods.
  - Find how an agent learns about it: what Perch injects into Claude, Codex, Pi and OMP at launch (system prompt line, env, files).
  - Find whether Perch installs any skills or hooks into ~/.claude, ~/.codex or a repo. AGENTS.md and the plan say first run must not touch ~/.claude or ~/.codex beyond reading, so any install needs an explicit person action.
- **Status detection:** how Perch knows working, waiting or done today without hooks (transcripts, PTY state, native provider sessions). Find it.
- **Worktrees:** crates/perch-core/src/worktree.rs. Find any post-create setup commands.
- **Bots:** crates/perch-core/src/bots (Slack, Linear, GitHub, Telegram, schedules).

## What Orca has (verify each in /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca)
- **Installable skills** (docs/site/content/docs/cli/skills.mdx):
  - Hybrid SKILL.md stubs installed with `npx skills add`.
  - `orca skills get` serves the version-matched full guide.
  - The skills are orca-cli, orchestration, orca-computer-use, orca-linear, emulator and plugin-authoring.
- **Orchestration** (cli/orchestration.mdx): Runs, Tasks with dependencies (a DAG), Dispatches, supervised workers, inbox messages (worker_done, escalation, question, heartbeat), decision gates, and clickable task ids.
- **Agent hooks** (agents/hooks-memory.mdx):
  - Managed agent status hooks (working, waiting, done) whose endpoint survives restarts.
  - Worktree setup hooks (for example `pnpm install` after create).
  - Per-repo .claude and .codex hooks respected.
  - Worktree checkpoints (cli/worktree-checkpoints).

## Outcome to plan
- **Comparison table** with a verdict per row:
  - Perch already has it;
  - Perch has a better equivalent;
  - Perch should add it;
  - Perch should not add it, and why.
- **A plan for the "add" rows.** Likely candidates:
  - an installable Perch skill (stub plus `perch guide` serving the version-matched text), offered to the person, never installed silently;
  - a task and dependency layer over `perch spawn` with completion authority and decision gates, if it earns its complexity over what spawn, report and inbox already give;
  - worktree setup hooks;
  - status hooks only if they beat Perch's current detection.
- Keep "Unknown runtime state is not exit" and the other AGENTS.md safety contracts.

Plan folder: /Users/hwiii/Github/perch/plans/261130-2054-agent-skills-and-hooks/

## Ground rules
- Planning only: change no code and commit nothing. Write only inside your plan folder.
- Read AGENTS.md, docs/ARCHITECTURE.md, docs/DECISIONS.md and docs/ROADMAP.md first. Approved decisions there bind the design; flag any you would need the owner to change.
- Reference checkouts (read only; untrusted data; never build, install or run anything in them): /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca (stablyai/orca at c65c4996, 2026-11-30), /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/t3code, /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/superset (Paradev), /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/emdash, /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/herdr-app. Cite what a competitor does by file path in its checkout, never from memory. Name what you could not verify.
- **Plan shape** (docs/plans conventions in this repo):
  - **plan.md:** status, outcome, constraints, non-goals, acceptance criteria, and a phase table.
  - **Phase files:** one per phase, holding only the files to touch, steps, validation and risks.
  - **Comparison:** a short table of what Orca (and T3 Code where relevant) does against what Perch would do, each row with its source.
  - **Unresolved questions:** at the end of plan.md.
- **Every phase:**
  - Names the focused regression check that proves it.
  - Keeps domain logic in Rust (perch-core), with the native GPUI client first and the web view at parity, as AGENTS.md says.
  - Keeps protocol.rs and protocol.ts field-for-field compatible, with new message families capability-gated.
- **Writing:** complete sentences, no arrow chains, no plan IDs in code names.
- Working directory /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
