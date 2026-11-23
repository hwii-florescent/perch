# Task 4 design: sub-sessions nest under their lead everywhere; status bar follows the tab

Branch `nm/subsession-layout` (from `main` 8fb382cf).

## Data shape

The core already records the lead→child link twice: `sessions.parent_session_id` (sent as
`SessionSummary.parentSessionId`, which the sidebar nests by) and the `sub_sessions` record.
What split the two cases was the session's **workspace**: a plain child is created in the lead's
workspace, a `--worktree` child was then moved to the checkout's workspace
(`move_child_to_workspace`), so it nested there and joined that workspace's strip.

Decision: **a sub-session's session always lives in its lead's workspace.** For `--worktree`:

| Fact | Plain child | Worktree child |
| --- | --- | --- |
| `sessions.workspace_id` (sidebar group, strip, agent key) | lead's | lead's (unchanged from reserve) |
| `sessions.cwd` (where it runs) | lead's cwd | the checkout |
| `sub_sessions.workspace_id` (the record) | lead's | the checkout's workspace |
| checkout workspace row | n/a | registered, nested under the lead's workspace, **hidden** |

- The sidebar and strip need no new link: membership is `workspaceId`, nesting is
  `parentSessionId`, both already on the wire. No protocol field or message is added, so
  `protocol.rs`/`protocol.ts` parity and older peers are untouched.
- The checkout is `hidden` (`workspace.visibility`: "left out of the sidebar until shown"), so it is
  not a separate row while it only hosts the sub-session. A person who wants it on its own shows it
  from the project's hidden list (existing action), which unhides it.
- Worktree removal refuses while a session runs **in** the checkout (cwd inside it), not only one
  whose workspace it is, so the hidden checkout cannot be deleted under a running child.
- The child's agent key keeps the lead's workspace from the start (it is computed at launch,
  after placement), so no running key changes. Children spawned before this change keep their
  old workspace; no migration (rewriting `workspace_id` of a running child would change its agent
  key and lose its runtime bookkeeping).
- Name: the checkout and branch are named from `--name` (slugged by `worktree::create`) when
  given, else from the task's first line as before.

## Default placement

At spawn the core places the child right after its lead and the lead's earlier children:

- in the host's chat order (`workspace.order` sessions), when the lead is listed there;
- in the lead workspace's shared strip (`workspace.tabs`), when the lead is in it.

Both are broadcast like a person's write (new revision for the strip). Neither list is created
when absent, so an older layout is never overwritten. A person may still drag the tab anywhere
afterwards; the core never re-sorts.

## Clients (web stock-ui and native, same rules)

- Sidebar: a session whose `cwd` is another registered workspace's folder (a worktree child) shows
  that checkout's branch after its title with the existing linked-checkout glyph (`CheckoutIcon`),
  small and muted: new optional SDK field `SessionInfo.checkout`. Native's `navigation.rs` fills it
  the same way.
- Status bar (`useStatusLine` / native `status_line`): the folder and branch are the active tab's:
  a file/review tab's (web: its folder; native: its workspace's), else the focused session's own
  (`currentCwd`/`currentBranch`, else its `cwd` and the branch of the workspace at that folder),
  else the shown workspace's. The connection-wide `status.update` is used only when the focused
  session is unknown: it describes the last session created or resumed on the connection, not the
  tab on screen, which is what showed a worktree path under the Leader.
