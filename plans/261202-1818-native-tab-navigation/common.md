<!-- Copied on 2026-12-02 from the main checkout's plans/261130-2203-phase-build-wave-1/common.md, so this plan's
     builders have it in their worktree. Use this plan's slug in the review file names. -->

# How to build one phase (shared by every phase sub-session)

The owner asked for parallel sub-sessions, one per plan phase, each in its own worktree, each reviewed by OpenAI before it reports done (2026-11-30).

## Before you start
- Read AGENTS.md, your plan's plan.md (including its "Owner answers" lines) and your phase file. Read the docs those name (ARCHITECTURE, DECISIONS, CONTEXT-BRIDGE and others).
- Read crates/perch-native/AGENTS.md before touching that crate.
- The plan files are committed, so they are in your worktree.
- Other sub-sessions are building other phases at the same time in other worktrees. Keep to your phase's files. Where you must touch shared files (protocol.rs, protocol.ts, DECISIONS, ARCHITECTURE), make small additive edits, so merges stay easy.

## Skills
Load them with the Skill tool and follow them:
- **`ak-cook`:** implement the phase.
- **`ak-plan`:** use it first only to validate the phase file, if it leaves a design choice open.
- **`ak-debug`:** prove a failure's cause before fixing it.
- **`ak-test`:** for tests.

Do not use these skills: ak-atoz, ak-orchestrate, ak-team, ak-vibe, ak-ship, ak-review-pr or pushing git skills. They open GitHub issues or PRs, push, or start sessions, and a Perch sub-session cannot start sub-sessions (depth 1). Nothing is pushed.

## Rules
- Conventional commits with no AI references. Don't push, merge or reinstall the app.
- Isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS for anything you start. Never use the installed app's daemon. Stop every process you start.
- **Never take focus on the owner's screen:** no window activation, posted keys or foreground apps. If a step needs focus, don't run it. Report it as blocked with the exact command for the owner to run.
- Real agent turns inside tests or probes use only `claude-haiku-4-5` or `gpt-5.6-luna`, banner checked first. The review below is the owner's own choice of model and is not such a test.
- **Checks:**
  - the focused regression checks your phase file names;
  - `cargo test -p` for each touched crate;
  - the native tests you touch;
  - `npm test` for touched web code;
  - `cargo fmt --check`;
  - `cargo clippy --workspace --all-targets` with no new warnings.

## Review gate (required before you report done)
1. Commit everything.
2. From the worktree root, run (no session saved, read-only tools):
   ```sh
   pi -p --no-session --model openai-codex/gpt-6.2-sol --thinking high --tools read,bash "<prompt>" 2>&1 | tee plans/reports/review-261130-<your-slug>-round-<N>.md
   ```
   The prompt:
   > You are reviewing git branch <branch> against main, which implements <phase file path> of <plan.md path>. Do not edit, create or delete any file; read and run read-only commands only. Run `git diff main...HEAD` and read the phase file and plan.md. Check that the phase's steps, acceptance criteria and validation are met; correctness and edge cases; security against the plan's constraints; protocol.rs and protocol.ts compatibility; and whether the tests would fail if the behaviour broke. Report findings most severe first, each with file:line, a concrete failure scenario, and a severity (blocker, important or nit). End with exactly one line: VERDICT: APPROVE or VERDICT: REQUEST_CHANGES.
3. Verify each blocker and important finding yourself. Fix the ones that hold up, and note with evidence why any is rejected. Re-run the checks, commit, and review again. At most 3 rounds. If round 3 still says REQUEST_CHANGES, report DONE_WITH_CONCERNS with the open findings.
4. **Fallback,** only if pi fails for usage, quota, rate limit, auth or an unavailable model (quote the error in your report). Use one of these, the first that works, and say which:
   - Claude's `code-review` skill at high effort on `main...HEAD`;
   - the `ak-code-review` skill;
   - a headless adversarial reviewer: `claude -p --model opus "<the same prompt>, and act as an adversarial reviewer: try to break it"`, saved the same way.
5. Mark the phase done: put `Status: done, reviewed by <reviewer> (<verdict>, round <N>), 2026-11-30` on the first line under the phase file's title. Commit.

## Report
Use `perch report --outcome succeeded|failed|blocked --files <changed files> <text>`. Include:
- what was built;
- the commits;
- each check with its result;
- the reviewer used, the verdict and the rounds;
- anything deferred or blocked.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional

Timezone America/New_York, language en-US. Write complete sentences.
