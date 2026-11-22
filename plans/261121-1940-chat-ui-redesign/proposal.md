# Proposal: Chat (UI) mode as a chat window

Status: **proposal, awaiting the owner's approval.** Nothing is built. Research: [research.md](research.md). Mockups:
[mockup.html](mockup.html) (open in a browser; Dark, Light or both). Before: [owner screenshot](before-owner-subsessions-strip.png)
and the "Before" frame in the mockup.

## Contract

- **Outcome:** a lead's Chat view reads as a conversation. The transcript fills the pane; Perch's own records (sub-sessions,
  suggested tasks, held messages, the agent's tasks) are each one line or one chip until the person asks for more.
- **Constraints:** every approved behaviour stays: the send button's states (Send, Steer turn, Queue message, Cancel turn,
  Sending…, Stopping…), the CLI's permission prompts and questions answered with number keys or arrows and Enter,
  receipts, the outbox's "Not confirmed — Edit and resend", Take control and the input lease, the composer of 2026-11-08,
  find and the prompt rail, family actions (Message, Steer, Interrupt, Stop with confirm) and their receipts worded by the
  core. Perch rules: a report or summary is a claim and is labelled as one; unknown state is never shown as idle; Terminal
  and Chat are two views of the same PTY. Perch's tokens, `components/ui/`, the soft borderless language of 2026-11-04.
- **Non-goals:** no change to the core, the protocol or what any action does; no new provider features (queue Edit/Remove
  and Rewind stay where the roadmap has them, see below); the Terminal view's chip and dialog are unchanged; the GPUI client
  follows once the web stock screen is approved (NATIVE: native runs the web's stock screens).
- **Acceptance:** with 11 children, 2 suggested tasks, 1 held message and a task list, at least 75% of a 900px-tall pane is
  transcript (today: under 10%); every approved action above is reachable in at most two clicks; existing jsdom tests for
  `FamilyStrip`, `SuggestionCards`, `HeldMessages`, `SenderCard` and `sendState` keep their assertions on words and
  outcomes (test ids may move with the components).

## The layout

```
┌─ pane ─────────────────────────────────────────────────────────┐
│                      46rem reading column                      │
│  [Show earlier messages]                                       │
│                                   ┌───────────────────────┐    │
│                                   │ person's message      │    │  user bubble (unchanged)
│                                   └───────────────────────┘    │
│  ›  Read 6 files, ran 2 commands · 1 failed                    │  run row, 24px, collapsed
│  Assistant text at 15px, full width, full contrast…            │
│  ↳ Report from "Phase 3 batch" · claim · 7:21 PM            ›  │  sender row, 24px
│  ›  4 files changed  +120 −8                                   │  changes row
│  ● Working · 1m 12s · Running npm test                         │  "now" line, 12px
│                                                                │
│ ┌ ● 11 sub-sessions · 2 working · 1 waits on you ⌄ ┐  Pending decisions (3)  Tasks 3/7 │  chip row, 28px
│ ╭──────────────────────────────────────────────────────────╮   │
│ │ Message this CLI…                                        │   │  composer (2026-11-08)
│ │ +  ▢ perch  Ask ▾            claude-opus  high ▾  ◔  (↑) │   │
│ ╰──────────────────────────────────────────────────────────╯   │
└────────────────────────────────────────────────────────────────┘
```

Type scale (system sans, Perch's `--chat-font-scale` still applies to messages): messages 15px/1.6; rows 13px/24px;
status and meta 12px; nothing below 12px. Spacing on a 4px rhythm: 20px between turns, 4px between rows of one turn,
16px pane padding, 8px between chips. Colour only for state: amber for "waits on you", red for failed or not confirmed,
green/red only inside diffs. No outlines around cards; the few real cards use `surface-0` fill.

## Where each Perch element goes

| Today | Proposed | Why |
|---|---|---|
| Toolbar line with "Ready" / "Working" / "Waiting for you" | **Removed.** The state is the send button and a 12px "now" line at the end of the transcript ("Working · 1m 12s · Running npm test", "Waiting for you — answer below", "Reconnecting…", "CLI exited"). Connection loss and exit stay visible as an alert line. | T3 `ThreadNow`; UI-UX-DIRECTION "idle/ready labels disappear unless needed". |
| **FamilyStrip**: `<details open>`, 3–4 lines per child, Message and ⋯ on every row | **One sub-sessions chip** on the composer's top edge: dot + "11 sub-sessions · 2 working · 1 waits on you", collapsed by default, amber dot when any child waits. It opens a **popover** above the composer (max 60% of the pane, scrolls): one 28px row per child (state dot, name, state word, "Open"), newest traffic first, children that wait on you pinned on top. A row expands in place to what the strip shows today (latest message and its receipt, report labelled "Reported — its claim" or "Summary by haiku — not verified", details list) with **Message** and **⋯** (Steer, Interrupt, Stop with confirm). Escape closes; keyboard: arrows, Enter opens a row. | Orca background-tasks strip; the sidebar already nests children (2026-11-15), so the chat needs a count and quick actions, not a second list. |
| **SuggestionCards** in the chat (approved 2026-11-07, kept "unchanged" on 2026-11-21) | **The Terminal view's "Pending decisions (N)" chip and dialog**, the same component, right-aligned in the chip row. Start, Do it here, Options and Start all keep their `suggestion.act` records. | One way to answer a lead's suggestions in both views; the owner already found the cards too tall in Terminal. **Owner decision D2.** |
| **HeldMessages** panel (only when holding or refusing) | **Folded into Pending decisions**: the dialog gets a second section "Messages waiting for you" with Deliver / Discard / Deliver all; the inbound mode select moves to the session's menu (it is already there for "accept"). The chip counts both. | Held messages are decisions too; one chip instead of a second panel. **Owner decision D3.** |
| **DockedTasks** `<details open>` list | **A "Tasks 3/7" chip** in the same row; its popover is today's list. While a task is in progress the chip shows its active form ("Running tests 3/7"). | Claude desktop's tasks pane; keeps the plan one click away without a permanent block. |
| **SenderCard** (filled card, outlined, full body) | **A quiet inline row** in the transcript: `↳` + "Report from “Phase 3 batch”" or "Message from Codex “api”" or "You steered this session" + time + "Open", body folded (first line as a faint preview); a click opens the full body, "Full text (N characters)" path and Copy. Perch's status rosters ("Status from your sub-sessions") open to one line per child. | Orca `NativeChatAgentMessageCard`; a peer's words are information, not the person's, so they should not look like a bubble or a card. |
| **RequestCard** (CLI permission prompt / question) | **Kept as the one real card**, at the end of the transcript, docked just above the chip row while it waits. Restyled: `surface-0` fill, amber 6px dot + "Claude asks" heading instead of the accent outline, options as rows with their number key. Focus, number keys, ↑↓ Enter and "Take control to answer here, or answer in Terminal" unchanged. | It blocks the agent, so it earns a card (T3 also keeps the decision next to the composer). |
| **Receipts** list under the transcript | **Inline rows at the place asked**: "✓ Answered “Yes, allow” — Bash(npm test)". | Orca worker-approval receipts. |
| **SubagentRoster** (Claude's own subagents in a turn) | Unchanged in substance: one collapsed row after the spawning block, restyled to the run-row type scale. | Already the right shape. |
| **RunRow** / **TurnDiffRollup** / **ChangedFiles** | Same rows, unified style: 13px, 24px, chevron, muted until hover. The latest turn's Git card becomes the same single row "4 files changed +120 −8 ›" that opens to the files; "Open diff" goes to Git. | Claude desktop Changes card; T3 work groups. |
| Outbox (Sending… / Not confirmed) | Unchanged words and actions; drawn as the person's bubble with a faint state line. | Approved. |
| Hint text in the composer ("Viewing agent", "Another view is typing in this agent") | **A control bar replaces the composer's controls** when this view lacks the lease: "Viewing · another view is typing in this agent · **Take control**". The textarea stays for drafting where allowed today. | T3 `ProviderSubagentBar`, Orca subagent status bar. |
| "Ran /cmd in the CLI. Its output is in CLI view." | Kept, as an inline row in the transcript with "Show in Terminal". | Terminal and Chat share the PTY; the row says where the output is. |

## Queue, steer, rewind

- **Steer** (approved, built): a draft sent while working goes into the running turn; the bubble carries "Steered into the
  running turn". The send button already says "Steer turn".
- **Queue** (`whileWorking: "queue"`): the message shows as a right-aligned dimmed bubble at the end of the transcript,
  "Queued · sent after this turn". **Send now / Edit / Remove** appear only once Perch can read the CLI's queue back
  (ROADMAP: "Not yet: queue cards"); the mockup shows where they go.
- **Rewind** (ROADMAP, not built): a hover action on the person's message beside Copy, "Rewind to here", enabled only while
  idle and only for a provider that confirms it. The proposal reserves the place; it does not build it.

## Removed

The toolbar status line; the always-open Sub-sessions strip and its per-row inline buttons at rest; suggestion cards and the
held-messages panel in the chat (moved to the dialog); the docked task block; outlines around Perch cards; "Press a number,
or ↑↓ and Enter." as visible text (it becomes the request card's tooltip and screen-reader description); the empty-state
sentence "You can switch to CLI at any time" (the view switch is visible in the header).

## Approaches considered

1. **Chip row on the composer's top edge** (recommended). Depends on the chips staying few (sub-sessions, decisions, tasks).
   Fails first if a fourth or fifth kind of chip arrives; then the row wraps, and the answer is to merge, not to add.
2. **A details panel beside the chat** (T3, Claude desktop). Depends on a wide pane; fails first in a split or on the phone,
   where the panel disappears and the attention count with it. Also duplicates the sidebar's nested children.
3. **Sidebar only** (drop sub-sessions from the chat). Cheapest; depends on the sidebar being visible; fails when it is
   collapsed or on the phone, and loses the lead-side Message/Steer actions the owner approved on 2026-11-07.

Better approaches: none beyond (1) — it is the shape Orca ships for the same data, and the owner's Terminal chip already
uses it.

## Decisions the owner must make

- **D1.** Sub-sessions in the chat: one collapsed chip with a popover (recommended), a side panel, or sidebar only.
- **D2.** Replace the chat's suggested-task cards with the Terminal view's Pending decisions chip and dialog (amends
  2026-11-07 and the "chat view's cards are unchanged" line of 2026-11-21).
- **D3.** Fold held messages from other sessions into the same Pending decisions dialog, with the inbound mode moved to the
  session menu.
- **D4.** Remove the toolbar status line in favour of the send button and the end-of-transcript "now" line.
- **D5.** Sender cards become inline rows with the body folded (the first line shown faintly), instead of cards with the
  full body.
- **D6.** Approve where queue (Send now / Edit / Remove) and Rewind will live, without building them now.

## Owner answers (2026-11-21)

- **D1: same as Terminal mode.** The Chat view draws no sub-session block, chip or popover. Sub-sessions live in the
  sidebar, nested under their lead with a state dot, and anything that needs the person shows in Pending decisions. To
  message, steer or stop a sub-session, open it from the sidebar (its own tab). The FamilyStrip leaves the chat.
- **D2 and D3: approved.** Suggested tasks and held messages both go into the Pending decisions chip and dialog;
  the inbound mode moves to the session menu.
- **D4, D5, D6 and the Tasks chip: approved.**
- **Timing:** build after the native parity session finishes, once, in the web stock screen that both clients run; the
  parity references are then recaptured for the new design.

## After approval

A plan in this folder with phases per component (chip row + popovers; Pending decisions in chat; sender and receipt rows;
now line and control bar; RequestCard restyle), each with its jsdom test, one Playwright spec over the fixture core with 11
children, then the GPUI client's stock screen and `tests/mods_*_window.rs`. A DECISIONS entry records what the owner chose.
