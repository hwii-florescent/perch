# Sub-sessions look the same everywhere; status bar follows the active tab

Base: `main` (8fb382cf, includes shared tabs). Own worktree/branch `nm/subsession-layout`. Read `AGENTS.md`,
`crates/perch-native/AGENTS.md`, `docs/DECISIONS.md` (2026-11-15 "Sub-sessions in the sidebar", the later "no filled rows"
entry, the vocabulary entry that says sub-sessions and worktrees "nest" under their parent), `docs/ARCHITECTURE.md` (shared tabs),
`/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md` (isolation, never steal focus,
no paid agent turns, commit verified slices, never push). Screenshot: `assets/subsession-layout.png` (owner's native perch.app).

Owner's report (2026-11-18), three problems:
1. Vertical and horizontal disagree. Sidebar: Leader, then its sub-session "Review shared tabs" nested under it, then Terminal.
   Tab strip: Leader, Terminal, Review shared tabs. A lead's sub-sessions must sit right after their lead in the strip, in the
   sidebar's order, the same way the sidebar nests them (new sub-sessions inserted there; a person may still drag a tab, but
   default placement follows the lead).
2. Sub-sessions started with `perch spawn --worktree` look different: each shows up as its own worktree workspace row
   ("read-and-execute-users-hwii…", named from the task text) above the lead's workspace, with the child under it, and is not
   in the lead's strip. Sub-sessions without --worktree nest under the lead. Universalise: every sub-session nests under its
   lead in the sidebar and follows it in the strip, whatever checkout it runs in; a worktree child is marked with its branch
   (small, quiet; reuse the existing branch/worktree glyph) and its own cwd is kept. Its worktree must not also appear as a
   separate workspace row while it only hosts sub-sessions (it reappears if a person opens it on its own). Also name a spawned
   worktree/branch from `--name` (slugged) instead of the task's first words.
3. The status bar's bottom-left path shows a worktree path (…/read-and-execute-…-plans-2) while the active tab is the Leader in
   `perch main`. It must show the active tab's cwd and update on every tab switch (and for file/review tabs, their workspace's).

Decide the data shape first (core owns the lead→child link already; check how a worktree child's workspace and the shared tabs
row of the lead's workspace should reference it; keep protocol.rs/protocol.ts parity and capability-gate anything new), write
`task-4-design.md` here, then implement in core, the stock sidebar/tab screens (both apps per DECISIONS: native mods and
packages/web stock-ui) and native. Tests: a core test for spawn placement and naming, a native window test (real core child) that
spawns a worktree sub-session and a plain one and checks both nest under the lead in the sidebar and sit after the lead in the
strip, and a status bar test across a tab switch. Record the owner's decision in docs/DECISIONS.md (this replaces the separate
worktree-row behaviour for sub-sessions). Checks: cargo test -p perch-core, cargo test -p perch-native, npm test, fmt, clippy.
Report via perch report: commits, checks, open questions, Status.
