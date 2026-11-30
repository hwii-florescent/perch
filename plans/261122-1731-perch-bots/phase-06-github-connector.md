---
phase: 6
title: "GitHub"
status: done
priority: P2
effort: "3d"
dependencies: [2]
---

# Phase 6: GitHub

## Goal

A bot takes jobs from GitHub: a mention on an issue or PR, a label, a failed check, and replies as a comment.

## Requirements

- [x] Credentials: a token the owner gives in Settings (fine-grained, the repositories chosen), kept in the secret store.
  Using the `gh` login instead was checked (below) and not taken: it would be the person's whole account.
- [x] Polling by `since` (issue and PR comments per repository) and by id (new issues and PRs, issue events for the
  label, failed workflow runs), with ETags to stay inside the rate limit; catch-up after sleep is the same query.
- [x] Allowlist by GitHub's numeric account id (Settings takes logins, looked up on Save); the refusal note is a public
  comment, as Orca's, so its text is kept short and neutral.
- [x] A job started from GitHub gets a worktree on a branch named for the issue; its report is posted as a comment.

## Tests

- [x] Recorded-response unit tests against a mock REST API on 127.0.0.1 (random port, injected base URL):
  `crates/perch-core/src/bots/sources/github/tests.rs`, fixtures beside it; settings UI in
  `packages/web/src/stock-ui/settings-bots/sources/github.test.tsx`.
- [ ] A live check on the owner's test repository: waits for the owner's token and repository (opt-in below).

## What was built

- `crates/perch-core/src/bots/sources/github.rs` (`GithubSource`), registered in `server/bot_engine.rs` `source_for`;
  its settings `repositories` (owner/name, at most 20), `label` and `checks` registered in `bots.rs` `config_fields`
  and checked by `github::check_config` (a refusal never repeats a value). Blocking `reqwest` with rustls, the same
  dependency lines as the Telegram branch. Token (slot `token`) and settings are read on each round, so a change in
  Settings applies at the next one.
- In, per repository, at most every 30 s (the engine asks every 2 s): `issues/comments?sort=updated&direction=asc&since=`
  one page per round (a catch-up continues round by round); `issues?state=all&sort=created`, `issues/events` and
  `actions/runs?status=failure` newest first, paged back to the last id seen (at most 10 pages). The first read of a
  repository only notes where it is. Cursor: JSON `{repos: {owner/name: {comments, issue, event, run}}}`.
- What passes: a comment or a new issue/PR whose text mentions the token's own login (`GET /user`, taken out of the
  text, case-insensitive, whole login only); a `labeled` event with the bot's label (any actor; the engine's
  allowlist decides); a failed run whose triggering actor is on the bot's list (a stranger's red CI is not a question,
  and its refusal would be a public comment). Bot accounts (`type: Bot`) and Perch's own comments (they end with
  `<!-- posted by Perch -->`) never pass, so the owner's own account can be the token's.
- Event ids `owner/name:comment|issue|event|run:<id>`; threads `owner/name#<n>` (issue or PR) or `owner/name@<sha>` (a
  failed push run). Each event's text ends with the job hint "start it with `perch spawn --name gh-<repo>-<n>`", so the
  job's worktree branch (`sub_sessions::checkout_name`) is named for the issue. The job's `perch report` is posted by the
  engine to the same thread as a comment.
- Rate limit: page 1 of each list is asked with its ETag (304 is not counted by GitHub). An ETag is used only after the
  engine handed back the cursor that read returned, so a read whose events were not kept is asked again in full. A
  spent limit (`x-ratelimit-remaining: 0` with `x-ratelimit-reset`, or `retry-after`) stops reads until then.
- Out: `POST /repos/{repo}/issues/{n}/comments` or `.../commits/{sha}/comments`, cut at 65 536 characters; a file is
  named ("Perch did not attach …: GitHub comments take no files"), not attached. `Failed` only when GitHub made nothing
  (no connection, a 4xx, a spent limit); a timeout, a dropped connection or a 5xx is `Unknown`. A refusal is the same
  comment with the shared note.
- Errors: `reqwest` errors lose their URL, the token is only in the `Authorization` header and is replaced by
  `<token>` in any GitHub message; nothing logs. A 401 reads "GitHub did not accept the token"; a repository the token
  cannot read (403/404) is named in the source's problem and does not stop the others.
- Settings: `stock-ui/settings-bots/sources/github.tsx` (setup help, repositories, label, failed checks), registered in
  `main.tsx`; the allowlist hint reads "GitHub logins". Native export regenerated.

## Review fixes

From [the review](../reports/code-review-261122-pi-bots-github.md) (lines at `c59e55c9`), all accepted by the lead. Each
has a regression in `crates/perch-core/src/bots/sources/github/tests.rs` unless named otherwise.

- **H1, ids not logins.** Every event's `sender_id` is GitHub's numeric account id; the login is `sender_name` only.
  `BotAllowEntry` gained an optional `name` (protocol.rs and protocol.ts). Save looks up each new GitHub login with the
  bot's own token (`server/bots.rs` `resolve_github_logins`, `github::resolve_allowlist`/`lookup_login`) and keeps
  `{userId: <id>, name: <login>}`; a login GitHub does not have, or an organization, is refused and nothing is saved;
  with no token yet Save says to set it first. An entry kept by login alone (from before) is kept as it was, never looked
  up again, and matches no one (`bots::allowed`); Settings lists it under "GitHub logins to add again". Tests: a renamed
  account keeps its place, a reused login with a new id does not (comments and failed runs), a kept login-only entry is
  not looked up; `github.test.tsx` for the Settings side.
- **H2, comment boundary.** The cursor is `{since, ids, page}`: the boundary time and the ids seen at it, which GitHub's
  inclusive `since` returns again. The enrollment read pages the newest comments down to the end of that time; later
  reads page on while pages are full, and resume from the last page when the 10-page limit stops them inside one time.
  An ETag is kept only for a page that held the rest of the list. Tests: the historical boundary mention is not
  delivered; a time shared across two pages is read through.
- **H3, failed runs.** Each read asks `status=failure` runs created in the last 72 h (on the hour, so the ETag holds) and
  keys each failing attempt `<run id>:<attempt>` (event `owner/name:run:<id>:<attempt>`), so an older run failing late
  is seen and a rerun that fails again is a new job. The gate is the attempt's `triggering_actor` id. Known ceiling
  (ponytail): a run failing more than 3 days after it was created is missed. Test from the review.
- **H4, ETags.** Promoted only on `Source::committed(cursor)`, a new default-no-op trait method the engine calls after
  `record_bot_events` succeeds (`server/bot_engine.rs` `poll`). Test: an uncommitted eventful read handed back its own
  cursor sends no ETag.
- **H5, writes.** Writes use a client with redirects off; `Posted` only on 201 with the new comment's `id`; a 3xx is
  `Failed` (nothing made), any other success `Unknown`. Tests: 301 to a list endpoint (no GET follows), 200 list and 201
  without id, plus the existing dropped connection.
- **M1, run threads.** A pull request's run is answered on its one pull request in the watched repository (the run's
  own list filtered by base repository id and head sha, else `pulls?head=<owner>:<branch>` filtered by base repository);
  none or several is said in the event and its thread `owner/name!run-<id>` posts nothing (`Failed` with the reason).
  A commit thread only for push, schedule and manual runs. Tests: fork PR, ambiguous association.
- **M2, secondary limits.** A 429, or a 403 whose message says rate limit, without a usable header waits 60 s, doubling to
  15 min while it repeats; headers are honoured. Reads and new posts share the wait; a post refused by it is `Failed`
  (Retry is the person's). A permission 403 stays the repository-access problem.
- **M3, case.** Repositories are lower-cased and deduplicated in settings, cursors (old keys folded in) and event ids.
- **M4, per-repository progress.** A failing repository keeps its position and is named in the problem; the others'
  events and positions are returned. A rate limit stops further calls and returns what was read. Tests in both orders.
- **L1** Setup help and the access problem name Contents read and write for commit replies (still to be confirmed with
  the opt-in live check). **L2** The hint is `gh-<n>-<repo>`, so the 48-character slug keeps the number. **L3** A label
  shaped like a GitHub token is refused with a generic message.
- Not done here: source problems in Settings (the lead wires them at the merge; `problem()` is ready). The branch's
  earlier cursor shape (`comments` a string) is not read: unreleased, so no migration.
- **One Perch core per token.** The ETags, the rate-limit wait and the backoff live in memory in the core that reads the token, so only one Perch core may
  read it: a second core (another computer's, a second install) holding the same token is not seen by them. Two cores
  would spend one rate limit without knowing of each other.

## Token vs the `gh` login

- **Fine-grained token (taken).** Limited to the chosen repositories and permissions (Issues and Pull requests read and
  write, Contents read and write for a reply on a commit, Actions read), expires, revocable on its own, and kept by Perch in the Keychain or the 0600 file; the agent
  never sees it. Works with every endpoint used here. Not with `/notifications` (GitHub does not serve it to
  fine-grained tokens), which is why the source polls per repository.
- **`gh auth token` (not taken).** An OAuth token with the `repo` scope (often `workflow`, `read:org` too) over every
  repository the person can reach, with no expiry, and it already lives where the agent can run `gh`: borrowing it
  makes every comment the person's own and widens what a misled bot could do. It would only save one paste.

## Taken from

- **GitHub REST docs**: conditional requests (ETag/`If-None-Match`, a 304 not counted), `since` on issue comments,
  `x-ratelimit-*` and `retry-after`, "list repository issues" returning PRs, `workflow_runs` with `status=failure` and
  `triggering_actor`, fine-grained token permissions and the notifications limit.
- **Octokit** (`@octokit/fixtures`, `nock` in `octokit/rest.js`): tests replay recorded API responses against a stubbed
  base URL, never the network; here a mock on 127.0.0.1 with trimmed recorded shapes.
- **Orca** (orca.dev/docs/bots): the refusal on a public source is a short neutral public note, and "Who can ask" is
  the per-bot allowlist.
- **OpenClaw** (channels docs) and **OpenMausBot**: polling from a saved position with no inbound port, the position
  moved only once events are durably kept; an injectable API root for tests.
- No code was copied, so nothing was added to `THIRD_PARTY_NOTICES.md`.

## Live check (opt-in, skipped by default)

With an isolated probe core (`PERCH_SECRETS=file` and its own `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
`PERCH_SETTINGS`, `HOME`) and the token entered in its Settings > Bots:

```sh
PERCH_BOTS_LIVE_SECRETS=<probe data dir>/bot-secrets.json \
PERCH_BOTS_LIVE_GITHUB='<bot id>/github.token' \
PERCH_BOTS_LIVE_GITHUB_REPO=<owner/name> \
PERCH_BOTS_LIVE_GITHUB_ISSUE=<an issue number, optional: posts one comment> \
cargo test -p perch-core github::tests::live_check
```
