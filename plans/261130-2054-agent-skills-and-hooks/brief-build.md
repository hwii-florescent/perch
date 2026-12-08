# Brief: build the worktree setup command (phases 1 to 3)

The plan is /Users/hwiii/Github/perch/plans/261130-2054-agent-skills-and-hooks/: read plan.md, comparison.md and the three phase files. The owner approved phases 1 to 3 on 2026-11-30, and the answers are under "Unresolved questions" in plan.md:
1. **When it runs:**
   - Setup runs when the person ticks it in the worktree create form.
   - For worktrees agents create (`perch spawn --worktree`), it runs only when a per-Project switch is on. The switch is off by default.
2. A sub-session starts at once while setup runs beside it, and its task gets one line saying so.
3. No installed skill.
4. Tasks and gates stay out.
5. The command is edited in a "Setup command…" view inside the worktree screen.
6. The setup terminal stays like any Run tab (Exited) after it finishes.

## Rules
- **The command:** it is only what the person writes into Perch's Project settings, never read from the repository. It runs through Run's own terminal and one-shot admission (`workspace.run.v2`, `server/terminal.rs` `handle_workspace_run`), and all create paths go through `workspace::register_created`.
- **Run contract:** record the change for agent-created worktrees as a DECISIONS entry dated 2026-11-30 (owner). Update ARCHITECTURE, ROADMAP and TESTING where the contract is described.
- **Protocol:** keep protocol.rs and protocol.ts compatible, with new fields optional and capability-gated for older peers. The native client comes first and the web view at parity, reusing `components/ui/`. Read crates/perch-native/AGENTS.md before touching that crate.
- **Checks:** each phase has the focused regression check its phase file names. Run cargo test -p perch-core, the native tests you touch, npm test for touched web code, cargo fmt --check, and clippy with no new warnings.
- **Phase 3 live probe:** the probe of Claude merging hook layers needs a real turn. Use only `claude-haiku-4-5` and check the banner first. Isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR and PERCH_SETTINGS, and never use the installed app's daemon.
- **Process:** work in your worktree. Use conventional commits with no AI references. Don't push, merge or reinstall. Never take focus on the owner's screen, and stop every process you start.
- **Report:** /Users/hwiii/Github/perch/plans/reports/cook-261130-2145-worktree-setup-command.md. Cover what changed, the checks run with their results, and anything deferred. Write complete sentences.
- Working directory: your worktree of /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
