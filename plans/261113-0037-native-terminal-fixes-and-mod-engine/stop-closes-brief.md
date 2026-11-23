# Brief: a stopped sub-session closes its tab and row

Owner, 2026-11-15, with a screenshot of the Tauri app (built from `main` at `4a17233e`). Rules: `agent-rules.md` in this
folder. Worktree `/Users/hwiii/Github/perch-wt/stop-closes`, branch `fix/stop-closes`, made from `main`.

## Seen

The lead (`7bc3c981`) ran `perch stop <id>` on finished sub-sessions; each answered "<id> is stopped". Afterwards:

- Their tabs stay open in the strip, and their rows stay in the sidebar under the lead (one as "Done", others as plain
  rows). Opening one shows "Agent unavailable / Retry CLI" and the toast "provider terminal failed: persisted terminal
  process is no longer available".
- After the core restarted, `perch list` shows the sessions stopped before it as `reconnecting [stopped]`, not
  `exited`.
- Same in the native client (`feat/native-mods`): tabs and rows stay until clicked.

The owner: a stopped sub-session's tab must close by itself, and this is not harmless.

## Outcome

- A **confirmed** `perch stop` (and a lead stopping a child any other way the product allows) ends the session the same
  way a person's Close does: its tabs close in every window and its row leaves the sidebar. Follow the safety contract
  in `AGENTS.md` and ARCHITECTURE: only after the stop is confirmed; an unconfirmed or failed stop changes nothing and
  says so. Keep whatever the run keeps for a stopped child that should survive (its report and notes for the lead,
  `perch list` history) and decide, with the existing DECISIONS on runs and children, what `perch list` shows for it.
- After a core restart, a child that was confirmed stopped before shows as exited/stopped, never `reconnecting`.
- Sessions already in this state on the owner's machine (stopped children still listed, as in the screenshot) are
  cleaned up by the same rule on the next start, without touching anything that is not a confirmed-stopped child.
- Both apps: the web (Tauri) and the native client react to the same core message; check the native client on
  `feat/native-mods` handles it (if it needs a change there, list it for the lead rather than editing that branch).

## Done means

- Tests in `perch-core` (stop closes, restart state, startup cleanup) and in the web if it needs a change;
  `cargo test -p perch-core`, `cargo test -p perchd`, `npm test` if web changed, fmt, clippy with no new warnings.
- Docs: ARCHITECTURE (lifecycle of children) and DECISIONS (2026-11-15 entry: a stopped child closes like Close).
- Local conventional commits on `fix/stop-closes`; fast-forward `main` in `/Users/hwiii/Github/perch` to it only if
  `main` has not moved, else leave it for the lead. Do not rebuild or restart the installed app.
- Final `perch report`: cause, what changed, what the native client needs, checks.
