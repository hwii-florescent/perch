# Chat UI research: T3 Code, Orca and Claude desktop

Researched 2026-11-21 for the Chat (UI) mode redesign. Read-only; no app code changed, no paid agent turns.

Sources: T3 Code at `047fb5b1` (MIT), Orca at `be0284a9` (MIT), Claude desktop's
Code tab from its public docs ([code.claude.com/docs/en/desktop](https://code.claude.com/docs/en/desktop)); the desktop
app is closed source, so its rows below are what the docs say, not what its code does.

## The finding in one paragraph

Both open-source products keep the transcript a transcript. Everything that is not the conversation sits in one of three
places: **a one-line status row in the transcript** (tool runs, approvals waiting, a subagent's update), **a single
collapsed strip on the composer's top edge** (background agents, the goal, a temporary worker), or **a side panel /
pane opened on demand** (thread details, related threads, background tasks). Nothing that is a list of N items is
open by default above the composer. Perch's current chat breaks exactly this rule: the Sub-sessions strip is a
`<details open>` with four lines per child and inline buttons, so 11 children fill the pane
([owner screenshot](before-owner-subsessions-strip.png)).

## T3 Code

| What | How T3 shows it | Source |
|---|---|---|
| Reading column | One max width, `--chat-content-max-width: 46rem` (settings: 72rem or full), shared by the timeline, the queue and the composer. | [index.css:131](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/index.css#L131), [ComposerSurface.tsx:15](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ComposerSurface.tsx#L15) |
| Tool runs | `WorkLogRow`: one 24px line (`min-h-6`, `text-sm leading-relaxed`, 24px icon slot, `text-secondary-label`), truncated; detail opens below indented `ms-7`, max 24rem, scrolls, follows live output. A turn's tools fold into one group header ("Ran 6 commands") that expands. | [WorkLog.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/WorkLog.tsx), [TimelineWorkGroupRows.tsx:689](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/TimelineWorkGroupRows.tsx#L689) |
| Timestamps | Hidden; shown on row hover or focus. | [TimelineRowParts.tsx:15](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/TimelineRowParts.tsx#L15) |
| Approvals | An inline work-log row, not a card: the command in mono, then "⛨ Waiting for approval · Decline · **Approve** · More". Approve and Decline are inline text buttons; "Always allow this session" and Cancel live under More. If the provider process is gone the row says so instead of offering buttons. | [TimelinePendingApprovalRow.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/TimelinePendingApprovalRow.tsx), [ComposerPendingApprovalActions.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ComposerPendingApprovalActions.tsx) |
| Child approvals | A child thread's approval is lifted into the parent above the composer ("Approval needed from &lt;title&gt;"), bounded to `max-h-80` and scrolling. | [ChildThreadApprovals.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ChildThreadApprovals.tsx) |
| "What is happening now" | `ThreadNow`: at most four 12px muted lines at the end of the timeline, in a fixed order: what needs you elsewhere (announced as an alert), background work, sync state, the goal. Each is icon, title, faint detail, inline actions. | [ThreadNow.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ThreadNow.tsx), [ThreadStatusLine.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ThreadStatusLine.tsx) |
| Queue | Queued messages are right-aligned, quiet user bubbles above the composer, not cards; at most 3 shown, then "Show N more". Each has Send now (with the reason it may steer, skip compaction or start a turn), Edit (into the composer) and Remove; "Saving" while unacknowledged. | [QueuedRunsControl.tsx:255](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/QueuedRunsControl.tsx#L255) |
| Subagents / related threads | Not in the chat. They live in the **Thread details** side panel (17.5rem) as a "Related threads" group: collapsed with a count, a "N failed" status, 6 rows then "Show 12 more". | [ThreadRelationshipsControl.tsx:140](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ThreadRelationshipsControl.tsx#L140), [threadDetailsPanelStyles.ts](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/threadDetailsPanelStyles.ts) |
| Inside a subagent | The composer is replaced by a read-only bar: model, live status and elapsed time, "Runs on its own", **Open parent**. | [ProviderSubagentBar.tsx](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/ProviderSubagentBar.tsx) |
| Type scale | 14px rows, 12px status lines and meta, 13px panel rows; nothing below 11px except badges. | [threadDetailsPanelStyles.ts](https://github.com/pingdotgg/t3code/blob/047fb5b1627c67d3f7a9d7e70c10af2536551b7e/apps/web/src/components/chat/threadDetailsPanelStyles.ts) |

Hidden by default: timestamps, tool output, grouped tool calls, reasoning, related threads, thread details.

## Orca (chat mode)

| What | How Orca shows it | Source |
|---|---|---|
| Reading column | Same 46rem default (wide 60rem, full); the transcript column has `gap-5` (20px) between rows and a 5px inner inset. | [native-chat-appearance-style.ts:26](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/appearance/native-chat-appearance-style.ts#L26) |
| Tool runs | `NativeChatToolRun`: one sentence row (`min-h-6 text-sm`), faint check when done, call counts in 12px; members open on demand. | [NativeChatToolRun.tsx:177](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/tools/runs/NativeChatToolRun.tsx#L177) |
| Turn diffs | One rollup per turn: "N changed files +a −r", 20 files then "Show N more", each file opens to its diff cards; can be hidden by a setting. | [NativeChatTurnDiffRollup.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/tools/diffs/NativeChatTurnDiffRollup.tsx) |
| Background agents | **One strip above the composer**, collapsed to an 32px header line: icon + count per kind ("3 agents · 1 shell"), with "needs you" as a status dot. It expands to 24px rows (`max-h-40`, scrolls) with an inline Stop; narrow panes keep only icons and numbers, the words in a tooltip. | [NativeChatBackgroundTasksStatus.tsx:235](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/tools/tasks/NativeChatBackgroundTasksStatus.tsx#L235), [NativeChatCrewStripHeader.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/tools/tasks/NativeChatCrewStripHeader.tsx) |
| Composer tab strips | Goal, temporary worker, MCP tray: a one-line tab glued to the composer's top edge (`rounded-t-md`, 12px), stacking with the agents strip so they read as one object. | [NativeChatComposerTabStrip.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/composer/controls/NativeChatComposerTabStrip.tsx), [NativeChatWorkerLifetimeStrip.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/worker-lifetime/NativeChatWorkerLifetimeStrip.tsx) |
| Inside a subagent | The composer is replaced by a 40px status bar: state, elapsed, tokens, Stop, "Back to main agent". | [NativeChatSubagentStatusBar.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/subagents/NativeChatSubagentStatusBar.tsx) |
| Messages from other agents | `NativeChatAgentMessageCard` is a **status row**, not a card: the sender's agent mark with its worker's state dot, "Update from &lt;name&gt;", and the message folded below. | [NativeChatAgentMessageCard.tsx:48](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/messages/rows/NativeChatAgentMessageCard.tsx#L48) |
| Worker approvals | Open prompts are pinned above the composer as cards, bounded to 40% of the pane and the first to shrink; an answered or lapsed one becomes a **one-line receipt in the transcript at the time it was asked**. | [NativeChatWorkerApprovals.tsx:56](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/worker-approvals/NativeChatWorkerApprovals.tsx#L56) |
| Queue | A bordered list above the composer with a header (count, Pause/Resume, Clear) that collapses; each card can Steer, Edit or Delete. | [NativeChatQueuedMessageList.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/queue/NativeChatQueuedMessageList.tsx) |
| Cards that remain | One frame for the few real cards (offers, imports): same fill as the user's bubble, a state as dot + word ("the word carries the meaning, the colour only repeats it"), at most one filled primary. | [NativeChatCardFrame.tsx](https://github.com/stablyai/orca/blob/be0284a9a5176728987c6ce8fbc00ce0021da26c/src/renderer/src/components/native-chat/NativeChatCardFrame.tsx) |

Hidden by default: tool members, the agents roster (strip collapsed), settled tasks, diffs past 20 files.

## Claude desktop, Code tab (docs only)

- **Session details panel** beside the chat holds where the session runs, Changes (with `+12 −1` that opens the diff
  pane), what it runs and Context; it hides when the chat is narrow. Background tasks (subagents, shells, workflows) are a
  **pane you open**, not a chat strip; clicking an entry shows its output or stops it.
- **Cross-session messages** arrive as a card labelled with the sending session's title and a link back, quoted and
  attributed; inbound controls apply.
- **Suggested tasks** are a card in the chat with Start, Do it here, Options, Start all. Perch's owner has already moved
  away from this for the Terminal view (DECISIONS 2026-11-21).
- **Mid-turn input**: Enter sends a correction without stopping; the stop button interrupts. Permission mode, model and
  the usage ring sit in the row under the prompt box.
- **Permission prompts**: a card with Allow once / Always allow / Deny; Manual mode shows a diff with Accept/Reject.

## What to take, and what not

Take:
1. One reading column, 46rem, everything aligned to it (all three do this; Perch already does).
2. Status as rows, not cards: tool runs, approvals receipts, sender messages and subagent groups are 24px lines that open.
3. One collapsed strip on the composer's top edge for "work running beside this chat" (Orca), with the attention count
   in the header and rows only on demand.
4. A short "now" line at the end of the transcript for what needs the person (T3 `ThreadNow`), instead of a toolbar word.
5. Queued messages as quiet right-aligned bubbles with Send now / Edit / Remove (T3), only where Perch can do them.
6. When a view cannot type (another view has the lease, a child view), replace the composer's controls with a status bar
   that names the way forward (T3, Orca).

Do not take: T3's side panel for related threads (Perch's sidebar already nests sub-sessions, DECISIONS 2026-11-15, so a
second list is redundant); Orca's pinned approval stack for workers (Perch's children answer their own prompts in their own
tab; the lead only needs to know one waits); Claude desktop's in-chat suggested-task cards (superseded by the owner's chip
and dialog).

## Unresolved

- Claude desktop's exact visual treatment (sizes, spacing) is not public; its rows above are from docs.
- The queue's Edit and Remove need a provider queue Perch can read back; today only the outbox and the CLI's own queue exist
  (ROADMAP "Not yet: queue cards, Steer, Rewind").
