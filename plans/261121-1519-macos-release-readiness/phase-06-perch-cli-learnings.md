---
phase: 6
title: "perch CLI learnings from Orca"
status: pending
owner: sonnet sub-session
---

# Phase 6: perch CLI learnings from Orca

Comparison and rationale: `plans/reports/research-261121-1454-perch-gaps-and-differentiation.md`
and the Orca CLI reference (https://orca.dev/docs/cli/reference). Keep Perch's advantages: scoped
tokens, Start cards, idle-only delivery with receipts, push wake instead of polling, mods.

## Items, in order

1. **Topic-split guide.** `perch guide` is 349 lines today and every agent reads it. Keep the core
   (identity, sub-sessions, messages, rules) under about 120 lines; move mods, memory, showing
   results into `perch guide <topic>`, listed at the end of the core text. Test: line-count bound
   and every topic resolves.
2. **Consistent `--json`.** Every read command (`whoami`, `list`, `inbox`, `suggestions`, `memory`,
   `mod`, `read`, `search`) takes `--json` with stable field names. Test per command.
3. **Structured report.** `perch report [--outcome succeeded|failed|blocked] [--files a,b] <text>`.
   Still a labelled claim; the family strip and Project home show the outcome. Protocol field
   optional in both `protocol.rs` and `protocol.ts`.
4. **`perch open <path>[:line] | --diff [path]`.** Shows a file or the changes to the person in their
   window without taking focus, scoped to the agent's Workspace. Refuses paths outside it.
5. **Headless core as a service** on Linux (systemd user unit) and macOS (LaunchAgent), for the
   remote host in phase 5: `perch daemon service install|status|uninstall [--dry-run]`.

6. **Suggestion cards in Terminal view** (owner 2026-11-21). In Terminal view a Start card is never
   drawn, so `perch suggest` looks dead. Show the waiting tasks as a native bar above the terminal tab
   (Start, Start all, Dismiss), the same records and limits as the chat card. Until then, the
   `perch suggest` receipt tells the agent to relay "type `! perch start all`" to the person.
   Test: a window test in Terminal view that starts a suggested task from the bar.
7. **A sub-session chooses its harness, model and effort** (owner requirement 2026-11-21). Every way
   of starting a sub-session takes all three: `perch spawn`, `perch suggest`, the Start card's
   Options, and the Terminal-view bar from item 6. `--agent` and `--model` exist; add `--effort`.
   - Map effort to each harness's own launch flag, read from its installed `--help` (record the
     version): Claude 2.1.330 `--effort low|medium|high|xhigh|max`; Codex `-c model_reasoning_effort=…`;
     Pi and OMP, their thinking-level flag if they have one. Validate against that harness's list;
     never put free text into argv.
   - A harness without an effort setting refuses `--effort` with a clear message, never ignores it silently.
   - Record the requested and effective harness, model and effort on the sub-session, and show them
     in `perch list` (and `--json`) and on the family strip, so the lead can check what actually started.
   - With no `--effort`, the harness's own default applies (today the person's saved default).
   - Accept `--quiet-after` on `suggest` as well, as on `spawn`.
   - Tests: argv per harness for each level, refusal for an unsupported harness, `perch list` shows the values.

## Not taking from Orca

Runs, tasks, dispatches and gates; a polling `check --wait` loop; browser automation, computer use,
Linear, automations; worker nesting beyond depth 1.

## Done when

Each item has its test, `perch guide` documents it, and ARCHITECTURE's agent CLI section is updated.
