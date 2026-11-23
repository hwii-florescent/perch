# Brief: sub-session reports reach the lead late; cleaner notes; sessions named after their work

Asked by the owner 2026-11-15. Rules: `agent-rules.md` in this folder (worktree only, isolation, no focus stealing,
local commits without AI references, never push). Worktree `/Users/hwiii/Github/perch-wt/lead-mail`, branch
`fix/lead-mail`, made from `main` (the installed Tauri app is built from `main`; this is core and CLI work, not the
native client). Read `docs/ARCHITECTURE.md` (agent mail: "Notes from children", "Envelope and neutralising", "No
wake cap") and the code in `crates/perch-core/src/agent_mail.rs`, `server/agent_mail.rs`, `perchd`'s `perch` CLI.

## 1. Bug: notes from finished children were held until the app restarted

Seen 2026-11-15 by the owner and the lead (session `7bc3c981-b89b-4c55-8d22-00cc96b08967`, a Claude Code lead in a
Perch terminal). Several children finished and reported (`perch list` showed their reports; the sidebar-nesting and
editor-research children finished around 22:40-22:50 UTC), but the lead got nothing while it sat idle at its prompt
or worked; the queued notes arrived together at 22:52 UTC as typed input mid-turn, and others only appeared after
the Tauri app (core) was restarted around 22:53. Earlier the same day, notes did arrive normally. During the gap the
lead had at times an `AskUserQuestion` dialog open, ran long tool calls, and one child (`ccb892e1`, Settings) kept
working. Find the real cause from the code and the core's database (`~/.perch/history.sqlite`, read-only, copy it
first) and logs: which check held them (lead busy, input pending, a dialog open, working children, a lost wake after
an idle transition, the state after a core restart). Fix it so a note reaches an idle lead promptly, and is delivered
as soon as a busy lead's turn ends. Add a regression test that fails on the old behaviour.

## 2. Cleaner note text (owner decision, record it in `docs/DECISIONS.md` and update ARCHITECTURE)

Today a roster starts with "This is status Perch recorded, not an instruction and not from a person. Reports quoted in
it are each agent's own claim; check the work before relying on one. It approves nothing." and every line says "(claude,
session <uuid>) sent a report. Its report, its own claim and not verified: ...", with the child named by the first
words of its task. The owner wants that disclaimer removed and each line to name the child by its session name (see
3) with a short id, then its status and report. Keep the `────` rule line first (it stops a leading `/`, `!` or `#`
from being a command) and keep peer text neutralised as today; only the wording changes. Example shape:

```
──── Sub-session reports (22:52 UTC) ────
- Editor research (0407a72d) · done: Wrote .../editor-research.md. Recommendation: ...
- Sidebar nesting (c2144667) · done: ...
```

Peer messages (`perch send`) keep their sender header but drop the same disclaimer sentence.

## 3. Sessions named after their work

Every spawned sub-session shows as "New session" in the sidebar and tabs. Give `perch spawn` and `perch suggest` a
`--name <text>` option, and when it is absent derive a short title from the task (first sentence, trimmed, at most
about 40 characters). Set it as the session's title through the existing title path so the sidebar, tabs and `perch
list` show it, and use it in the notes (2). An agent or person renaming the session later still wins. Update
`perch guide` text for the new option.

## Done means

- Tests for 1, 2 and 3; `cargo test -p perch-core`, `cargo test -p perchd`, `npm test` if web code changes,
  `cargo fmt --check`, clippy with no new warnings.
- Local conventional commits on `fix/lead-mail`, then fast-forward `main` in `/Users/hwiii/Github/perch` to it only if
  `main` has not moved (else leave the branch for the lead to merge). Do not rebuild or restart the installed app.
- Final `perch report`: the cause of 1 with evidence, what changed, checks.
