# Bots in the left sidebar: Orca and OpenMausBot against Perch

Skill: ak-xia, `--improve`. Date: 2026-12-02. Owner's request: "what is the UX experience for bots like in orca or
mausbot, can we copy that and improve our current left sidebar?"
Plan: [plans/261202-0000-bots-sidebar/plan.md](../261202-0000-bots-sidebar/plan.md). Nothing is implemented.

**Answer.** Copy four behaviours, not the look: a bot's row says in words what it needs from you, every saved bot has a
row, a bot's work sits under it, and the bot is started and stopped from its row. Leave out avatars, two-line rows,
previews, unread dots, per-section tools and templates. Perch already decided against most of those.

How this was checked: both sources were read as code, docs and screenshots, never run. Perch was read on `main` at
`1eb73eaa`, not run either. Behaviour described below as Perch's is what the code does on reading.

## Source manifest

| Source | Revision read | License | What may be used |
| --- | --- | --- | --- |
| `stablyai/orca` | `fd2d488e544a06eb63673950975c3bf310b6f339` (2026-12-01); the given checkout `c65c4996` was one day behind | MIT, Copyright (c) 2026 Lovecast Inc. | Ideas and behaviour. Copied code would need the notice. |
| `milind-soni/OpenMausBot` | `2cdf1fddc15e7b97972ceb92d53fe307ff277e74` (2026-12-02); the given checkout `8eb147a7` was three days behind | Apache-2.0 with a NOTICE file; `enterprise/` is source-available and was not used | Ideas and behaviour. Names and the mascot are trademarks. |

The plan copies no code, text or art from either, so no attribution file changes. The bot sidebar files named below did
not change between the given and the fresh revisions, apart from Orca's `SidebarBotsSection.tsx`, which gained a setting
that hides its onboarding card, and refactors.

## Source anatomy

| Layer | Orca (`src/renderer/src/components/bots/`, `src/shared/bots/`) | OpenMausBot |
| --- | --- | --- |
| Place | A Bots section above Projects with its own scroll area (`SidebarBotsSplit.tsx`) | The sidebar is the bot list (`Sidebar.tsx`) |
| Row | Face, name, age, and one line chosen by one function, `selectBotRowLine` (`bot-row-line.ts`) | 36 px avatar, name, time, and one line from `botPreview` (`sidebar-preview.ts`) |
| Line order | paused; asking in chat; "N need you"; reading; working; last activity; waiting until; purpose | waiting for you; waiting on a teammate; working; last line |
| What needs you | `bot-now.ts` alone decides: chat, side chat, worker session, connector, access, paired ask. A failed scheduled run is not a need. Runs stopped by one sign-in count once. | `sidebarBotStatus`: waiting, working, failed, teammate, queued. Waiting and failed look different. |
| Its work | Its chats, each with its workers nested; at most 8 lines, older ones folded | Threads under the bot; in simple mode only those that wait or are unread. A scheduled run has a row only while it runs. |
| Schedules | Not in the sidebar. The bot's right panel lists them (`BotUpcomingSection.tsx`). | An Automations page |
| Lifecycle | Pause and Resume in the row menu; a paused row is dimmed. A bot always has a row. | The same; "Paused" is written under the name (`docs/pausing-bots.md`) |
| Settings | Row menu, Bot settings… | The bot's own panel |
| Unread | Bold row, Mark Read and Unread | One dot; waiting beats unread (`SidebarRowMarkers.tsx`) |

## Head to head

| Aspect | Sources | Perch today | Recommendation |
| --- | --- | --- | --- |
| What waits for you | The row says what, and the fold counts it | Job cards, held replies, failed posts and messages that may not have arrived reach only the bot's open chat. `server/attention.rs` admits only questions, failures, finishes and exits. The row can look idle while three replies wait. | Adopt. The core adds one derived attention event per bot. |
| A bot without a running agent | Row stays, dimmed, Resume in the menu | No lead session, no row (deferred 2026-11-26). A stopped bot with a lead looks idle. | Adopt: every saved bot has a row, and a stopped one says so. |
| Its session when its agent ends | The bot and its chat stay | With the tab open, the client deletes the session once the agent has exited: native `workspace.rs:2676` (`TerminalEvent::Finished`), web `PersistentAgentTerminal.tsx` (`finished`, then `onClose`). `bots::stop` ends the agent and keeps the session, so by the code a Stop with the tab open also loses the row and the conversation that Start should resume. | Fix first. It contradicts 2026-11-22 ("Start resumes"). |
| Its jobs | Nested under the bot | `sub_sessions.rs` `start_with` puts a job in the Project's workspace. `nestUnderLeads` nests only within one list, so it is an unmarked row in that Project. 2026-11-18 says every sub-session nests under its lead. | Adopt: under its bot, with the Project's name muted. |
| Start, stop, create | In the sidebar | Only in Settings > Bots | Adopt Start, Stop, Bot settings… and "+", nothing more. |
| Place | Top | Last, after Projects and Quickchat | Adopt: above Projects, only when there are bots. |
| Reordering | Drag, saved order | Sorted by name, yet rows drag and offer Move up and down, which write an order the group ignores | Keep the name order and remove the dead controls. |
| Schedules | Elsewhere | Settings > Bots | Keep. |
| Look | Faces, two lines, previews | One 28 px line, state in words | Keep Perch's. |

## Dependency matrix

| Needed | Perch | State |
| --- | --- | --- |
| One owner of "needs you" shared by the count, By status and the next-session key | `server/attention.rs`; both clients already treat any event with `requiresAction` as a need and print its `summary` (`attention.ts`, `navigation.rs` `needs_you`, `need_reason`) | EXISTS |
| The waiting items | `bot_posts` states `held`, `failed`, `unconfirmed`, `unresolved`; `suggestions_of` with state `Pending` | EXISTS |
| Telling clients when they change | `bot_engine.rs` `announce` and `suggestions.rs` `announce` reach only the open chat | NEW: also send the attention snapshot |
| Clearing every item that waits | A failed post can only be retried (`bot_engine.rs` `act`). The Terminal's Pending decisions lists job cards only. A stopped bot's items cannot be answered at all, because every answer needs an input lease. | NEW: Dismiss for failed posts; held and failed replies in the Terminal's dialog; answers without a lease for a stopped bot |
| Bot state and live jobs | `bots.list` → `BotInfo` (`state`, `lead_session_id`, `sub_sessions`, `source_problems`); `bots.changed` | EXISTS |
| Bots in the native sidebar's data | `Store` has sessions only | NEW: keep the last `bots.state` |
| Start, Stop | `bots.start`, `bots.stop`, refused while unknown; the Stop question in `settings-bots` | EXISTS; commands for the sidebar are NEW |
| Opening Settings at a page | native `open_screen("settings", {page})` | EXISTS; a bot argument is NEW |
| Session of an ended bot kept | `session.delete` removes a bot's lead | CONFLICT with 2026-11-20 "an exit closes the tab" and with "Closing a lead stops its bot" (ARCHITECTURE) |
| Job rows in one list with the bot | Sidebar list and tab strip are one order (2026-11-18) | CONFLICT, small: the job stays in its Project's strip |
| Rows, words, menus, confirm | `SessionRow`, `StateBadge`, `RowMenu`, `FoldedCount`, `ConfirmDialog` | EXISTS |

## Anti-patterns to replace while adopting

1. **A mark with no findable cause.** OpenMausBot's `docs/hidden-routine-unread.png` shows an unread dot on a bot whose
   visible threads are all read. Perch counts an item only if it can be answered, or dismissed, in the view the row opens.
2. **The same fact worked out in several places.** Orca needed `bot-now.ts` to end that. Perch derives it in the core.
3. **Live phrases that flicker.** OpenMausBot holds each phrase 5 s to hide it. Perch shows no activity text.
4. **A long row menu.** OpenMausBot's `SidebarBotMenu.tsx` is 484 lines. Perch's bot menu has two items.
5. **A second scroll area in the sidebar.** Orca's split needs a resizer. Perch's group folds and scrolls with the rest.
6. **Everything failing is a need.** Both sources keep a failed scheduled run apart from a need. So does the plan.

## Challenge

| # | Question | Source's answer | Perch's answer | If the assumption is wrong | Critical |
| --- | --- | --- | --- | --- | --- |
| 1 | Is this needed, or only its idea? | A bot list is the product | Only the idea: the row must say what waits, and the bot must not vanish | Rows are quieter than hoped; more can be added | no |
| 2 | Is there a simpler way? | A summary service per bot | One derived event in a snapshot both clients already draw | A client that ignores unknown kinds shows nothing new; none was found | no |
| 3 | Does counting these make "Needs you" noisy? | Orca counts them; OpenMausBot's design guide allows a mark on its own row and no summary above the list | Count only what Ask and Hold made the owner's to decide, and replies that did not go out | The chip stops being trusted, the cost PRODUCT-STRATEGY warns of | yes (owner decision 1) |
| 4 | Can closing a tab leave a bot running? | Yes in both | 2026-11-30 removed "dismiss this view" because agents ran on unseen; a bot always keeps its row | A bot runs on and spends money when the owner thought it was closed | yes (owner decision 2) |
| 5 | Does keeping an ended lead break "unknown is not exit"? | Not applicable | No: nothing is relaunched, and only Start starts it | None found | no |
| 6 | Does every client pay for `bots.list`? | In-memory state | It asks perchd once per bot, so the client asks on connect and on change, one request at a time | Slower answers with many bots | no |
| 7 | Is it useful without an agent or Git? | No | Unchanged: without bots nothing is drawn | None | no |

Critical assumptions: 2. **Risk: Low** by the framework (0 to 2), and both are owner decisions.

## Decision matrix

| # | Decision | Source's way | Local way | Hybrid | Risk | Choice |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | What waits for you | Own summary per bot | Attention events from agents only | One derived event per bot in the attention snapshot | medium | hybrid, **owner 1** |
| 2 | Ended or closed bot tab | Bot and chat stay | Session deleted | The tab closes, the session stays, Stop is explicit | medium | hybrid, **owner 2** |
| 3 | Bots without a lead | Always a row | No row | A row that opens the bot's settings | low | source, **owner 3** |
| 4 | Jobs | Under the bot | Under the Project | Under the bot, Project named, still in the Project's tab strip | low | hybrid, **owner 4** |
| 5 | Place | Top | Last | Top, only when there are bots | low | source, **owner 5** |
| 6 | Start, Stop, New bot | Row menu and "+" | Settings only | Two menu items and "+", editing stays in Settings | low | hybrid, **owner 6** |
| 7 | Row look | Face, two lines, preview, age | One line, state word | One line with one muted reason, only when there is one | low | local |
| 8 | Unread | Bold or dot | Removed 2026-11-03 | none | low | local |
| 9 | Schedules | Panel or page | Settings > Bots | none | low | local |
| 10 | Order | Drag and sort modes | By name | none; dead drag and Move removed | low | local |
| 11 | Source problems | Connector counts as a need | Settings only | Muted reason on the row, not counted | low | hybrid |
| 12 | Templates, share, groups, per-section search and filter, face strip, hover card, inbox row | Present | Absent | none | low | reject |

## Unresolved questions

The six owner decisions in the plan. Nothing else blocks the work.
