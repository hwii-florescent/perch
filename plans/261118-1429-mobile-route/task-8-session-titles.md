# Sessions name themselves, as Claude Code and Codex do

Own worktree/branch `nm/session-titles` from `main`. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`,
`crates/perch-native/AGENTS.md`, `/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md`
(isolation, no focus stealing; real agent turns only with claude-haiku-4-5 or gpt-5.6-luna, verify the banner first; never push).

Owner (2026-11-18): a session's automatic title comes from its first prompt today, so `/ak-debug '/Users/…/x.png'` became
`/ak-debu'/Users/hwiii/.pe…`. The owner wants sessions to name themselves the way Claude Code and Codex do.
1. Research first (write `task-8-titles-research.md` here): where the core sets titles now (grep the title/first-prompt
   path in crates/perch-core), and what each provider already produces that Perch can read without extra model calls:
   Claude Code's session JSONL (e.g. `summary`/AI-generated title records under ~/.claude/projects), Codex's thread/session
   name, Pi and OMP if they have one. Note the exact record shapes from local files and current docs, and when each appears.
2. Implement: the core adopts the provider's own title when it appears and updates it when the provider changes it; until then,
   a cleaned first prompt (drop a leading /command, file paths and pasted-image paths, collapse whitespace; if nothing is left,
   the command name such as "ak-debug"). A title the person set by rename always wins and is never overwritten. Sessions
   without any provider title keep the cleaned fallback. Keep protocol.rs/protocol.ts parity if anything goes on the wire.
3. Tests: core unit tests for the cleaner and for "rename wins"; a test that reads a recorded Claude Code JSONL fixture and a
   Codex fixture (from real local files, redacted) and adopts their titles.
Checks: cargo test -p perch-core, npm test, fmt, clippy. Record the rule in DECISIONS.md. Report via perch report: commits,
checks, which providers give a title and which do not, Status.
