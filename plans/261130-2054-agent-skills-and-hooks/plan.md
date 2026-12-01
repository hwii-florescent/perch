---
title: "Agent skills, orchestration and hooks against Orca's"
description: "What Perch already has against Orca's installable skills, orchestration and agent hooks, and a plan for the one gap worth building: a person-written worktree setup command."
status: done
priority: P2
effort: 14h
branch: main
tags: [feature, backend, frontend, native, docs]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Agent skills, orchestration and hooks against Orca's

The owner, 2026-11-30: "I think currently we don't have orchestration skills or hooks like orca yet?"

**Short answer.** Perch has its own version of both, built differently on purpose. Agents learn the `perch` CLI from a
short pointer appended at launch, not from an installed skill. Sub-sessions, messages, reports and stops are Perch's
orchestration, without Orca's tasks, dependency graph and decision gates, which DECISIONS ruled out. Status comes from
per-launch hooks, a private Codex app-server and Perch's own Pi, OMP and OpenCode bridges, so nothing is written into
`~/.claude` or `~/.codex`. The real gap is Orca's and T3 Code's **worktree setup command** (for example
`pnpm install` after a worktree is made). The row-by-row table is in [comparison.md](comparison.md).

## Contract

- **Outcome:**
  - The comparison above, with a verdict per row.
  - A worktree setup command the person writes once per Project. It runs in a visible terminal in each new checkout,
    for worktrees a person creates (confirmed in the create form) and, only when the person allows it per Project,
    for worktrees `perch spawn --worktree` creates.
  - Guard tests that keep the repo's and the person's own Claude and Codex hooks loading, and docs that say what
    Perch has.
- **Constraints:**
  - AGENTS.md: unknown runtime state is not exit; never relaunch, destroy bookkeeping or fall back to local execution
    on uncertainty. Domain logic stays in `crates/perch-core`; the native GPUI client comes first and the web is at
    parity through the shared stock screens. `protocol.rs` and `protocol.ts` stay field-for-field compatible,
    new fields optional, the new message capability-gated.
  - Nothing is written to `~/.claude`, `~/.codex` or the repository. Repository files (`orca.yaml`, a T3 Code
    project file, `package.json` scripts) are never read as a command.
  - The Run contract holds (ROADMAP "explicit Run in a new owned terminal"): host, folder and command are shown
    before anything runs; the command runs in a new owned terminal as one argument of the wrapper shell, never typed
    into a PTY; the admission is durable and one-shot, and an unknown outcome is reported, never retried. The standing
    per-Project opt-in for agent-created worktrees extends that contract and needs the owner (question 1).
  - Local workspaces only, as Run is today.
- **Decisions that bind this plan** (DECISIONS and ROADMAP): an appended pointer, not a skill (2026-11-06); no
  decision gates (2026-11-06); `wait` and `tasks` not planned (ROADMAP step 3); Perch never splits, assigns,
  retries or summarises work; no scheduler, planner or agent kanban ("Not the goal"); reports are claims.
- **Non-goals:**
  - tasks, dependencies, completion authority, decision gates, group addresses, coordinator approvals
  - an installable Perch skill, a skills page or skill updates
  - OSC 7501, tool-deciding hooks, a status-hook switch
  - archive or teardown hooks, agent-set card status
  - setup on remote workspaces, staged setup progress (T3 Code's `worktreeSetup.ts`), importing `orca.yaml`
- **Acceptance:**
  1. A Project without a setup command behaves exactly as today: no new field is sent and nothing runs.
  2. A person saves a setup command for a Project. It is checked like a saved Run command and kept in the Project's
     settings in Perch's database, never in the repository.
  3. Creating a worktree from the create form with the setup box ticked starts exactly one owned terminal in the new
     checkout running that command, and the form showed the host, the folder and the command before the click.
     Unticked, nothing runs.
  4. If the saved command changed between showing the form and creating, nothing runs and the result says why.
  5. `perch spawn --worktree` runs the setup command only when the Project's "also for worktrees agents create"
     switch is on. The spawn answer says whether setup started or was skipped, and why. The sub-session starts at
     once either way (question 2).
  6. A lost reply, a core restart or a retried create never runs setup twice; an unconfirmed start is reported as
     unknown and never retried.
  7. A client that does not see the capability shows no setup controls; a newer client against an older core sends
     nothing new.
  8. The native client and the web show the same controls (one stock screen); `node e2e/native-parity/compare.mjs`
     shows no difference on the worktree screen.
  9. Guard tests fail if Perch ever adds `--bare` or `--setting-sources` to a Claude session launch, or sets
     `CODEX_HOME` for a Codex session itself.
  10. ORCA-PARITY, ARCHITECTURE (Run), ROADMAP and, once the owner approves, DECISIONS describe the result.

## Phases

| # | Phase | Effort | Depends on | Check | Status |
|---|---|---|---|---|---|
| 1 | [Worktree setup in the core](phase-01-worktree-setup-core.md) | 6h | owner answers 1 and 2 | `cargo test -p perch-core worktree_setup`, `cargo test -p perch-core --test protocol_parity` | done |
| 2 | [Setup controls in the native and web clients](phase-02-worktree-setup-clients.md) | 5h | 1; owner answers 5 | worktree screen test, `frames_match_the_core_protocol`, `e2e/worktree-setup.spec.ts` | done |
| 3 | [Hook guards and docs](phase-03-hook-guards-and-docs.md) | 3h | guards: none; docs: 1 and 2 | `cargo test -p perch-core launch_keeps_user_and_repo_hooks` | done |

## Evidence

- Perch: `agent_identity.rs` `POINTER`, `instructions.rs`, `shell_integration.rs`, `native_ui/claude.rs` `settings`,
  `native_ui/codex.rs` `LAUNCHER`, `sub_sessions.rs`, `agent_mail.rs`, `server/terminal.rs` `handle_workspace_run`,
  `server/workspace.rs` `handle_worktree_create` and `handle_project_commands`, `server/worktree_jobs.rs`,
  `server/sub_sessions.rs` `make_worktree`, `crates/perchd/src/agent_cli.rs` and `guide.rs`.
- References: [comparison.md](comparison.md) names each Orca and T3 Code file, and what was not verified.

## Unresolved questions

**Owner answers, 2026-11-30:** 1 yes, both (a) and (b), with the per-Project switch off by default; 2 start at once;
3 no installed skill; 4 tasks and gates stay out; 5 a "Setup command…" view in the worktree screen; 6 the setup
terminal stays like any Run tab. Phases 1 to 3 are approved for implementation.

1. **Run contract.** May a setup command run (a) when a person ticks it in the worktree create form, which shows
   host, folder and command, and (b) for worktrees agents create, only after the person turns on a per-Project switch?
   (a) fits the current contract; (b) is a standing approval the contract does not have today. Recommended: yes to
   both, switch off by default.
2. **Agent start.** Should a `perch spawn --worktree` sub-session start at once while setup runs beside it (T3 Code's
   default, Orca's `start-immediately`), or wait for setup to exit? Recommended: start at once, and add one line to
   the sub-session's task saying setup is running in its own terminal. Waiting needs a confirmed exit and a failure
   path; it can come later.
3. **Skill.** Keep "no installed skill" (recommended: outside Perch every agent command refuses without a session
   token), or add a print-only `perch guide skill` whose output the person may save into a skill folder themselves?
4. **Tasks and gates.** Confirm they stay out (DECISIONS 2026-11-06, ROADMAP "not planned: `wait`, `tasks`").
5. **Where the command is edited.** Recommended: a "Setup command…" view inside the worktree screen, opened from the
   Project's worktree menu, so no new stock screen is added. The alternative is a field in the create form itself.
6. **The setup terminal after success.** Recommended: it stays like any Run tab (Exited) so its output can be read;
   the person closes it. As built, the tab stays a login shell in the checkout after the command ends, as every
   Run tab does, so it never shows Exited (DECISIONS and ARCHITECTURE say so).
