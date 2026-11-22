---
phase: 7
title: "Linear"
status: done
priority: P2
effort: "2-3d"
dependencies: [2]
---

# Phase 7: Linear

## Goal

A bot takes jobs from Linear: an issue assigned to it, labelled for it, or a mention in a comment; replies as a comment.

## Requirements

- [x] A personal API key in the secret store (an OAuth app is a later option); GraphQL polling by `updatedAt` for the
  chosen team, deduplicated by comment and issue ids.
- [x] Allowlist by Linear user id; the refusal note is a comment.
- [x] The job's sub-session report is posted as a comment and the issue link is in its task.

## Tests

- [x] Recorded-response unit tests against a mock GraphQL endpoint on 127.0.0.1 (random port, injected URL):
  `crates/perch-core/src/bots/sources/linear/tests.rs`, fixtures beside it; the Settings fields in
  `packages/web/src/stock-ui/settings-bots/sources/linear.test.tsx`.
- [ ] A live check on the owner's test team: waits for the owner's key (opt-in below).

## What was built

- `crates/perch-core/src/bots/sources/linear.rs` (`LinearSource`), registered in `server/bot_engine.rs` `source_for`.
  Blocking `reqwest` with the same TLS setup as the Telegram source. The key (slot `apiKey`) and the bot's Linear
  settings are read on each call, so a key or team changed in Settings applies at the next round. The key is sent bare
  in `Authorization`, as Linear asks for personal keys.
- Settings: `config.team` (the team key, as in ENG-123; required) and `config.label` (optional). The one change to
  shared validation: `bots.rs` `config_fields` names them for `linear`, and `validate` checks them with
  `linear::settings_of`. Shown by `stock-ui/settings-bots/sources/linear.tsx` with setup help.
- In: one GraphQL query per read asks for `viewer`, the team (a missing or invisible team is an error that names it),
  issues of the team updated since the cursor that are assigned to the key's user or carry the label, and the team's
  comments updated since then by anyone else (`last: 50, orderBy: updatedAt`, oldest first, sorted again here).
  An issue is the event `issue:<id>`, sent by whoever assigned or labelled it (its history), else its creator; a
  comment is `comment:<id>` when it mentions the bot (`@displayName` as a whole word, or a link to its profile).
  The message text starts with the issue's identifier, title and link, so the lead has the link for a job's task.
- Cursor: `{"viewer","issues","comments"}`, the newest `updatedAt` read of each kind (skipped items included), read
  again with `gte` so an item at the boundary is not lost; the engine keeps each event id once. A new bot starts five
  minutes back (a clock a little off from Linear's loses nothing). A key for another Linear user starts afresh.
  Reads are at most one per 10 s (the engine's round is 2 s; Linear limits each key per hour).
- Out: `commentCreate` on the issue; a reply to a comment goes in that comment's thread (`parentId` of the root;
  thread `<issue id>[:<root comment id>]`). A refusal is a comment in the same place, since Linear has no private
  message. `Failed` only when Linear certainly made nothing (no connection, GraphQL errors, `success: false`);
  a timeout, a dropped connection, a 5xx, an internal-error answer or an unreadable one is `Unknown`.
- Errors: `reqwest` errors lose their URL and every text has the key replaced by `<key>`; a refused key and a rate
  limit get plain words; nothing in the connector logs (the engine logs the returned error).
- Job reports: the engine already posts a job's `perch report` to the thread of the message it was started for
  (`bot_engine::job_report`); for Linear that is a comment on the issue.

## Taken from

- **Telegram phase survey (OpenClaw, OpenMausBot, Orca)**: polling with no inbound port, the restart point saved only
  with the events (the engine's transaction), allowlists of stable ids rather than names, "who can ask" per bot, and
  an injected API root so tests talk to a local server.
- **OpenClaw ecosystem**: its Linear connectors (`openclaw-linear`, `openclaw-channel-linear`, third-party) are
  webhook or Agent Session (OAuth app) based. Perch keeps to the approved polling (no inbound port); an OAuth app with
  Agent Sessions is the later option the requirements name.
- **Linear's official schema** (`linear/linear` `packages/sdk/src/schema.graphql`): `isMe` user filters,
  `eqIgnoreCase`, `labels.some`, `IssueHistory.toAssigneeId`/`addedLabels`, `last` + `orderBy: updatedAt` for
  oldest first, `CommentCreateInput.parentId`, error `extensions.code` (`AUTHENTICATION_ERROR`, `RATELIMITED`).
  Fixtures follow those shapes with fake ids and a fake key.
- Days-to-date conversion for the start time: Howard Hinnant's public-domain algorithm, written here, no code copied.
  Nothing was added to `THIRD_PARTY_NOTICES.md`.

## Live check (opt-in, skipped by default)

With an isolated probe core (`PERCH_SECRETS=file` and its own `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
`PERCH_SETTINGS`, `HOME`) and the key entered in its Settings > Bots:

```sh
PERCH_BOTS_LIVE_SECRETS=<probe data dir>/bot-secrets.json \
PERCH_BOTS_LIVE_LINEAR='<bot id>/linear.apiKey' \
PERCH_BOTS_LIVE_LINEAR_TEAM=<test team key> \
PERCH_BOTS_LIVE_LINEAR_ISSUE=<an issue id, optional: comments one line> \
cargo test -p perch-core linear::tests::live_check
```

It reads the last five minutes once (this also checks the query against the live schema). The end-to-end run (an
assigned issue answered as a comment, a stranger's mention refused, a job report on the issue, haiku) is still the
plan's acceptance, done once the owner gives a key and a team.

## Known limits

- Files: `perch reply --file` to a Linear thread fails before anything is sent (Linear's upload is a separate signed
  PUT); the text alone can be posted.
- A page of 50 items that all share one `updatedAt` millisecond cannot move the cursor past it.
- An issue is one event: assigned again later, it is not delivered again (deduplicated by issue id, as required).
