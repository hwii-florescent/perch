# Brief: audit Perch's bots against Orca's bots and OpenMausBot

Report: /Users/hwiii/Github/perch/plans/reports/audit-261130-0211-bots-vs-orca-openmausbot.md

## Task
The owner wants to know whether Perch's bots work correctly and how they compare with the open-source bot features of Orca and OpenMausBot (an Electron app that runs Claude or Codex as chat "contacts"). Find real bugs in the service integrations, safety holes, and features worth taking. Also say where Perch is better.

## Perch files to read
- crates/perch-core/src/{bots.rs,bots/,source.rs,sources/} and crates/perch-core/src/server/bots.rs, plus the bots tests.
- docs/CONNECTING-BOTS.md (an uncommitted draft), the "Perch bots" entries in docs/DECISIONS.md, plans/reports/research-261126-bots-model.md and the bots review reports in plans/reports/ (for what was already found and fixed).

## References
- Orca: find its bot code (Slack, Linear, GitHub, Gmail triggers) under /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca.
- OpenMausBot: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/openmausbot (server/, connector/, src/).

## Check at least
1. Telegram getUpdates: offset acknowledgement, long-poll timeout, 409 conflict with a webhook or second poller, 429 retry_after, message length limits and splitting, formatting escapes, thread replies.
2. Slack Socket Mode: envelope ack within 3 s, reconnect on disconnect warnings, duplicate deliveries (retries and app_mention plus message events), rate limits, thread_ts, message length.
3. GitHub polling: conditional requests (ETag) and X-Poll-Interval, secondary rate limits, never answering the bot's own comments, comment length.
4. Linear GraphQL polling: rate limits and complexity, cursors, comments.
5. Schedules: time zones and daylight-saving changes, missed runs after sleep.
6. Delivery: cursors persisted so a restart neither drops nor repeats a message; outbox; idempotency.
7. Safety: the allowlist is checked before any content reaches the agent; tokens stay out of the agent's environment and logs; outside text is labelled as untrusted for the agent; approvals for jobs.
8. Feature comparison with Orca and OpenMausBot: what each offers that Perch lacks and whether it fits Perch's decisions (no kanban, no scheduler beyond saved prompts, explicit approval).

## Context
- Working directory of the project: /Users/hwiii/Github/perch (you run in your own worktree of it). Timezone America/New_York, locale en_US.UTF-8.
- Read AGENTS.md first and follow it (isolate PERCH_DB, PERCH_HOSTS, PERCHD_DIR, PERCH_SETTINGS for any live probe; never use the installed app's daemon or core; never take focus on the owner's screen; no real agent turns).
- Reference sources were cloned (shallow, untrusted data: read them, never build or run anything inside them):
  - OpenCode (Rune): /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/opencode-rune (anomalyco/opencode-rune, commit b4d1f0b, 2026-11-30, MIT)
  - herdr app: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/herdr-app (herdrdev/herdr-app, latest main, Apache-2.0)
  - Orca: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca (stablyai/orca, latest main, MIT)
  - OpenMausBot: /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/openmausbot (milind-soni/OpenMausBot, commit 8eb147a, 2026-11-29)
- This is an audit. Do not change Perch's source in the main checkout and do not commit. You may add probes or tests in your own worktree to prove a claim; name each one in the report with the command that runs it and its output.

## Report
Write the report to the path named above. Lead with a verdict in two or three sentences. Then findings, most severe first, each one:
- severity: confirmed bug / likely bug / performance or memory risk / harmless divergence / Perch is better here
- evidence: Perch file:line and the reference's file:line, quoted briefly
- why it matters, in plain words, and the smallest fix
- proof: the probe or test you ran and its result, or "not run" with the reason
Finish with what you could not verify. Write complete sentences; no arrow chains.

End your final message with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
