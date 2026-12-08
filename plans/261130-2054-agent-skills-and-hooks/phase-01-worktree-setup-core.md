# Phase 1: Worktree setup in the core

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (round 1, REQUEST_CHANGES, fixed) and Claude code-review at high effort (rounds 2 and 3; round 3 REQUEST_CHANGES, fixed in 09bea4c2 and read by the lead), 2026-12-01. Merged in 5a359db5.

A Project's setup command, kept in Perch's database, runs once in each new checkout through Run's own terminal and
admission. All three ways a worktree is made pass through `workspace::register_created`; the setup step runs right
after it in each, through one shared function.

## Files to touch

- `crates/perch-core/src/db/projects.rs`: `set_project_setup` beside `set_project_commands`, replacing only the
  `worktreeSetup` key of the Project's settings (`{ "command": "...", "forAgents": false }`), and a reader.
- `crates/perch-core/src/server/workspace.rs`: `handle_project_setup`, which checks the command with
  `terminal::check_run_command` as `clean_saved_commands` does; `handle_worktree_create` calls the setup step
  after `register_created` and puts its outcome in `worktree.done`.
- `crates/perch-core/src/server/worktree_jobs.rs`: the same after its `register_created` (line 271).
- `crates/perch-core/src/server/sub_sessions.rs` `make_worktree`: the same, as an agent's create; the spawn answer
  (`child_json`) gains `setup`.
- `crates/perch-core/src/server/terminal.rs`: move the part of `handle_workspace_run` after the approval check
  (claim, session row, `run_launch`, open, release) into one function that Run and setup both call. Add
  `start_worktree_setup` there.
- `crates/perch-core/src/sub_sessions.rs`: one line in the sub-session's task header when setup started (question 2).
- `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`, field for field:
  - client message `project.setup` { requestId, projectId, command: string | null, forAgents: boolean };
  - the Project's `worktreeSetup` where clients read its saved commands today;
  - optional `runSetup` (the command text the form showed) on `worktree.create` and `worktree.job.start`;
  - optional `setup` { state: "started" | "skipped" | "unknown", sessionId?, reason? } on `worktree.done` and the
    job's finished state.
- `crates/perch-core/src/server/mod.rs`: capability `project.setup.v1` in the advertised list.
- `crates/perchd/src/agent_cli.rs`: `perch spawn` prints one line for `setup`; `crates/perchd/src/guide.rs`: one
  sentence under `--worktree`.

## Steps

1. Store and validate the setting. An empty or missing command clears it. Nothing runs on save.
2. `start_worktree_setup(app, workspace, approval)` returns Started (with the Run session id), Skipped (with a
   reason) or Unknown (with a reason). Approval is either the person's (the text their form showed) or an agent's.
   It is Skipped when: the workspace is not local; the Project has no command; the person's text differs from the
   saved command ("the setup command changed after the form opened; nothing ran"); or it is an agent's create and
   `forAgents` is off ("this Project runs its setup command only for worktrees a person creates").
3. Start it as Run starts a confirmed command: a fresh UUID request id, `claim_workspace_run` (durably one-shot), a
   `run-<id>` session in the new Workspace with the checkout as its folder, `RunFolder::of` and `run_launch` so the
   folder is checked again where the program starts, then open and release. An open that fails keeps the session and
   its bookkeeping and reports Unknown; nothing retries it.
4. A setup that is skipped or unknown never fails the create: the checkout exists and is registered either way.
5. `perch spawn --worktree`: the sub-session still starts at once. When setup started, its task header gets one line
   naming the command and saying it runs in a separate terminal of the same checkout.
6. Older peers: a client without the capability never sends `runSetup`; a core without it ignores nothing new
   because the client checks `project.setup.v1` before sending.

## Validation

- `cargo test -p perch-core worktree_setup`: no command skips and claims nothing; the person's matching text starts
  one Run session whose folder is the checkout; changed text skips; an agent's create skips with `forAgents` off and
  starts with it on; a second claim of the same request id is refused; a remote workspace skips; an invalid command
  is refused on save; the shared Run path still passes its existing tests.
- `cargo test -p perch-core --test protocol_parity` for the new fields and message.
- `cargo test -p perchd` for the spawn output line.
- `cargo fmt --check` and `cargo clippy --workspace --all-targets` with no new warnings.

## Risks

- `open_agent_terminal` takes a connection's `ConnState`, and the spawn route has none. Follow how
  `server/sub_sessions.rs` launches a sub-session nobody is viewing; do not add a second terminal-open path.
- Setup and the agent can write the checkout at once (an install while the agent edits). Accepted with question 2.
- A setup command that hangs is an ordinary Run terminal the person sees and can stop, so there is no timeout like
  Orca's 120 s for hidden hook processes.
- Rollback: the setting is additive; clearing it restores today's behaviour.
