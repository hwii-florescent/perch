---
phase: 6
title: "Bots brainstorm and decision"
status: completed
priority: P2
effort: "2-4h with the owner, then a plan"
dependencies: []
---

# Phase 6: Bots brainstorm and decision

<!-- Updated: Validation Session 1 - owner: start now, in a separate worktree. -->

Worktree `/Users/hwiii/.perch/worktrees/perch/bots`, branch `nm/bots` from `main` at `32b25478`. The DECISIONS entry
and the bots plan are written and committed there; merging to `main` is the owner's call.

## Goal

The owner and the lead agree what a Perch bot is, recorded as a DECISIONS entry and a plan under `plans/`. No code.

## Starting point

- DECISIONS 2026-11-21: bots are a later feature and not a reason to adopt Orca's run, task and gate model.
- `docs/ORCA-PARITY.md`: "Bots are wanted later on Perch's own terms." Competitor notes only as references: Orca
  (bots from Slack, Linear and GitHub, schedules, webhooks), MausBot (agent CLIs as chat-contact bots, playbooks,
  routines) in `plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`.
- What Perch already has that a bot could reuse rather than rebuild: a session per agent CLI, `perch spawn` and
  `perch suggest`, the Pending decisions chip and dialog for approvals, held messages, `perch report`, the headless
  core on local and remote hosts, the project memory folder.

## Brainstorm (`ak-brainstorm`, one question at a time)

1. **Trigger sources:** which first (a GitHub issue or PR comment, a Linear issue, Slack, a schedule, a local event
   such as a failed CI run or a file change), and which never.
2. **Where it runs:** on the person's own core (local or a remote host), with no hosted service; what happens while
   the computer sleeps.
3. **Mapping:** is a bot a saved launch recipe (agent, model, effort, project, task template) that starts an ordinary
   session, or a long-lived session that receives events as messages?
4. **Approvals:** does every trigger land as a Pending decision card first, and which may auto-start under the
   existing "leads may start without asking" setting?
5. **Credentials and trust:** where tokens for GitHub, Linear or Slack live, what an event's text may cause (it is
   untrusted input to an agent), and the limits (concurrency, cost, live model rules).
6. **Out of scope:** scheduler semantics, multi-step pipelines, gates, an integrations catalog.

## Output

- `docs/DECISIONS.md` entry "Perch bots" with the answers, marked owner-approved.
- `plans/<date>-perch-bots/plan.md` via `/ak-plan`, sized to the smallest first slice the owner picks.

## Success criteria

The owner approved the DECISIONS text; the plan exists; nothing under `crates/` or `packages/` changed.
