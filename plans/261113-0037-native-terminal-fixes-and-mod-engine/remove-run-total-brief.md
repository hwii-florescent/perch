# Brief: remove the "Sub-sessions per run" limit, keep only the live limit

Owner, 2026-11-16: with "Live sub-sessions per run" (8 at once), the total per run (`runLimits.total`, 16, stopped
ones included) serves no purpose and blocks long runs where the lead stops finished children. Remove it. Model:
Sonnet. Rules: `agent-rules.md` in this folder. Worktree `/Users/hwiii/Github/perch-wt/run-total` on
`fix/run-total` from `main`.

- Core: drop the total check and the `total` field from run limits (`crates/perch-core/src/settings.rs`,
  `sub_sessions.rs`, `server/sub_sessions.rs`, `server/suggestions.rs`, `server/config.rs`, db helpers if only used for
  it). Old settings files that still carry `runLimits.total` must load without error (ignored). The spawn refusal and
  `perch spawn` help text mention only the live limit.
- Web: remove the "Sub-sessions per run" row from Settings (and its validation "at least the live limit"); keep
  protocol compatibility (`protocol.rs` / `protocol.ts` field-for-field; make the field optional/ignored rather than
  breaking older peers).
- Docs: DECISIONS entry 2026-11-16 (owner removed the per-run total; the live limit stays), ARCHITECTURE/TESTING
  where they mention it.

Done means: tests updated (a run past 16 children spawns while live < 8; an old settings file with `total` loads),
`cargo test -p perch-core`, `npm test`, fmt, clippy no new warnings. Local commits on `fix/run-total`; fast-forward
`main` in `/Users/hwiii/Github/perch` only if main has not moved, else leave it for the lead; merge `main` into
`feat/native-mods` in `/Users/hwiii/Github/perch-wt/native-mods` (merge commit). Do not rebuild the installed app.
`perch report`, `cargo clean`, remove the worktree, stop.
