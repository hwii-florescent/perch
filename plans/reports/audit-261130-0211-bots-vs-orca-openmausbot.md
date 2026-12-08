# Audit: Perch bots against Orca and OpenMausBot

Date: 2026-11-30. Perch read at `d3ca2dc9` (worktree `bots-audit-vs-orca-openmausbot`). Orca at the shallow clone of `stablyai/orca` main, OpenMausBot at `8eb147a`, both under the brief's scratchpad `refs/` folder.

## Verdict

Perch's bots are built carefully and its delivery rules are stricter than either reference: events and cursors are kept in one transaction, a post that may have gone out is never sent again on its own, and the allowlist is decided before anything reaches the agent. All 227 bot tests pass. I found no message loss or double delivery. The real problems are at the edges: anyone can make a bot post one refusal per message (on GitHub these are public comments that can use up the token's rate limit), a stopped bot keeps reading and refusing, Slack replies are not escaped, and Telegram is read by short polling every 2 seconds.

Neither reference talks to Telegram, Slack, GitHub or Linear directly. Orca receives Slack, Linear and GitHub events through its own cloud relay (`src/main/connector-cloud/connector-poll-client.ts:1`, "one held poll, two confirmations per delivery"). OpenMausBot's Slack goes through its hosted Admin (`server/team-slack.ts:1-6`, "Slack's events arrive at the Admin"). So the transport checks below are measured against each service's own API rules. The references are used for features and for policy.

## Findings, most severe first

### 1. A stranger can make the bot post without limit; on GitHub this can block the bot's own reads

- **Severity:** likely bug (abuse and rate limit).
- **Evidence:** `crates/perch-core/src/server/bot_engine.rs:203-227` refuses every undecided event from a sender who is not on the list, one refusal post each time. Nothing limits this per person or per thread. On GitHub and Linear the refusal is a public comment (`bots/sources/github.rs:1495-1498` "GitHub has no private message: the note is a comment where they wrote"; `linear.rs:1081-1083`). GitHub's rate limit waits are shared by reads and posts (`github.rs:29-34`), and `github.rs:1319` skips every read while one is running. Orca's refusals come from its relay and have no copy of this path.
- **Why it matters:** in a public repository anyone can mention the bot 50 times. The bot then writes 50 public comments under its account. That can trip GitHub's secondary limit on posting ("content creation"), and once it trips, the bot stops reading every listed repository until the wait ends. Allowed people's questions then wait as well. On Telegram and Slack the refusals are private, but a determined stranger can still make the bot send one per message.
- **Smallest fix:** send at most one refusal note per sender, per source, per day (or per thread). Every later message from that sender still becomes a `refused` row in the bot's chat, without a post. A lookup over `bot_posts` for an earlier `refusal` to the same `sender_id` inside the window, done in `decide`, is enough.
- **Proof:** `cargo test -p perch-core audit_a_stranger_who_writes_twenty_times_is_sent_twenty_refusals` (in `server/bot_engine/tests/audit.rs`) passes. Twenty events from one stranger in one thread give `polled.refused.len() == 20` and 20 posts. The rate-limit stall is read from the code; I did not run it against GitHub.

### 2. A stopped bot keeps reading its sources, refusing strangers and queueing messages it will answer later

- **Severity:** likely bug, or a decision the owner has not made yet.
- **Evidence:** `bot_engine.rs:1527-1547` (`round`) polls every source of every saved bot (`for bot in bots`, line 1532) and never checks whether the bot is running. `decide` (`bot_engine.rs:229-232`) only checks that a lead session id exists. Schedules do check: `bots/sources/schedules.rs:395` holds their runs while the bot "is not running (stopped, or its state unknown)". DECISIONS 2026-11-22 says a stopped bot is shown "stopped with Start", and CONNECTING-BOTS step 6 offers Start and Stop.
- **Why it matters:** after Stop, Perch still confirms Telegram updates, so Telegram drops them, and it still sends refusal notes. Allowed messages are queued with no age limit and are answered one turn each at the next Start, which may be days later and long after the asker stopped caring. A stopped bot also keeps spending GitHub and Linear rate limits. Messages and schedules now behave differently while a bot is stopped.
- **Smallest fix:** in `round`, skip the polls of a bot whose `bots::lead_state` is not `running`. Cursors do not move, so Slack, GitHub and Linear catch up from the cursor at Start, and Telegram keeps updates for 24 hours. If the owner prefers to keep reading while stopped, add an age limit at Start (see finding 7) and send no refusals while stopped.
- **Proof:** `cargo test -p perch-core audit_a_bot_with_no_lead_still_reads_its_source_and_refuses` passes: a bot with no lead fetches 2 events, refuses 1 and leaves 1 waiting. That `round` does not filter on running was read from the code.

### 3. Slack replies go out unescaped, so an agent reply can ping a whole channel

- **Severity:** likely bug (safety).
- **Evidence:** `bots/sources/slack.rs:1419-1423` (`post_one`) and `slack.rs:1524-1530` (`refuse`) send `text` exactly as written. Slack's formatting guide requires `&`, `<` and `>` to be written as `&amp;`, `&lt;` and `&gt;`, because `<!channel>`, `<!here>`, `<!subteam^…>` and `<@U…>` are control sequences.
- **Why it matters:** the reply is the agent's text, and the agent reads untrusted content (issue bodies, web pages, an allowed person's paste). One `<!channel>` in a reply notifies everyone in the channel under the bot's name. A plain `a < b` in code can also be read as a link. Telegram is safe because Perch sends no `parse_mode`. GitHub has a milder version: an `@team` in a reply notifies that team.
- **Smallest fix:** in `post_one` (text and `initial_comment`), replace `&`, `<` and `>` with their escapes before sending. Agents write Markdown, not Slack's `<url|label>` links, so nothing is lost.
- **Proof:** `cargo test -p perch-core audit_a_reply_is_sent_to_slack_without_escaping_its_control_characters` (in `slack/tests.rs`) passes. The mock records the form text `"<!channel> the build is done & a < b"` unchanged. I did not post to a real workspace.

### 4. Telegram is read by short polling every 2 seconds

- **Severity:** performance risk.
- **Evidence:** `bots/sources/telegram.rs:713` sends `{"timeout": 0, ...}`, and `bot_engine.rs:38` polls every 2 s. The Bot API documents `timeout` as "Defaults to 0, i.e. usual short polling. Should be positive, short polling should be used for testing purposes only."
- **Why it matters:** that is about 43,000 requests a day per bot, and replies wait up to 2 s plus a request. Long polling answers within about 100 ms and makes a few thousand requests a day. Offsets, 409, 429 and `retry_after` are all handled correctly (`telegram.rs:561-629`). Only the timeout is off.
- **Smallest fix:** send `"timeout": 25` and give `getUpdates` a request timeout longer than 25 s (today `CALL_TIMEOUT` is 30 s, which is enough). Each poll already runs on its own task (`start_once`), so a held request blocks nothing else. `close` already lets an in-flight request finish and fences what it returns.
- **Proof:** not run. The finding is read from the code and the Bot API reference.

### 5. Slack re-reads a full day of every conversation after every reconnect

- **Severity:** performance risk.
- **Evidence:** every `hello` opens a new gap (`slack.rs:1123-1130`). Each gap lists every conversation the bot is in (`slack.rs:795-800`). It then reads each conversation's history from 24 hours before its last seen message (`LOOKBACK`, `slack.rs:78`, used at `slack.rs:856`), up to 25 pages (`slack.rs:74`), plus the replies of every thread with a new reply in that window, whether or not the bot is in it (`slack.rs:887-891`). Slack refreshes Socket Mode connections several times a day, and `disconnect` ends the socket at once (`slack.rs:1131`).
- **Why it matters:** a bot in a few busy channels does hundreds of Tier 3 calls on each routine refresh, to fill a gap that usually lasts under a second. Retry-After is honoured, so nothing breaks, but live messages compete with the catch-up for the same limits.
- **Smallest fix:** use the 24-hour lookback only for a gap that follows a real outage. After a greeted socket that ended moments ago, read from the floor itself and only the threads in `cursor.threads`.
- **Proof:** not run.

### 6. The Linear poll is costly in complexity points

- **Severity:** performance risk (not verified).
- **Evidence:** `linear.rs:444-469` asks, every 10 s (`linear.rs:55`), for 50 issues, each with `labels { nodes }` with no `first` (Linear's default page is 50, `linear.rs:452`) and 20 history entries, plus 50 comments. Linear charges complexity per connection times its page size, and it keeps an hourly complexity budget per user as well as a per-query cap. Perch reads only the reset headers (`linear.rs:215-229`). 429 and `RATELIMITED` are handled, and the wait is shared per user across bots (`linear.rs:154-212`).
- **Why it matters:** if Linear prices the query statically, as its documentation describes, one bot may use a large share of the key's hourly budget. A second bot on the same Linear member, or the person's own Linear tools, would then hit `RATELIMITED`.
- **Smallest fix:** `labels(first: 10)`, `history(first: 10)`, and a 30 s interval. Show `x-ratelimit-complexity-remaining` in the problem text once it gets low.
- **Proof:** not run. It needs a real key to read Linear's complexity headers.

### 7. A schedule missed by up to nine days still runs at Start

- **Severity:** harmless divergence (a policy choice to revisit).
- **Evidence:** `schedules.rs:216-217` (`LOOKBACK = 9 days`) and `schedules.rs:395-396`: a stopped bot's due time waits, and Start runs the latest one, however old it is. OpenMausBot runs a missed occurrence only within 12 hours and closes older ones as missed on one row (`server/routine-catch-up.ts:1-4`, `CATCH_UP_MS = 12 * 60 * 60_000` at line 16).
- **Why it matters:** a "Monday 09:00 weekly digest" runs on Sunday evening if the bot was started then, and posts a stale digest to a team channel.
- **Smallest fix:** skip a due time older than a set window (OpenMausBot uses 12 h) and add a "Schedule … missed" row to the bot's chat in its place.
- **Proof:** `cargo test -p perch-core audit_a_weekly_time_missed_by_six_days_still_runs_at_start` (in `schedules.rs`'s tests) passes: the event `s1@2026-11-23T09:00` is emitted at 2026-11-29 20:00 New York time. DST and fall-back handling are otherwise careful and well tested (`schedules.rs:7-15`, `spans`).

### 8. Bot tables grow without limit

- **Severity:** performance or memory risk (low).
- **Evidence:** nothing in `crates/perch-core/src` deletes from `bot_events` or `bot_posts` (`rg "DELETE FROM bot_(events|posts|cursors)"` finds nothing). Each event, a refused stranger's text included, is kept forever (`db/bots.rs:719-759`). `db.bot(id)` reads every bot and every secret flag to find one (`db/bots.rs:460-485`). The GitHub and Linear settings closures call it on every read, and `poll_in` calls it on every poll.
- **Why it matters:** finding 1 makes this worse, because anyone can add rows. Deduplication relies on old rows, so pruning needs care. Pruning only what is older than every source's retention (Telegram 24 h, the Slack 7-day thread horizon, GitHub's comment boundary) keeps deduplication safe.
- **Smallest fix:** at boot, delete decided events and settled posts older than about 30 days, keeping the latest event per schedule (`bot_event_times`). Change `bot(id)` to a `WHERE id = ?` query.
- **Proof:** not run.

### 9. Smaller divergences, harmless

- Telegram commands in groups: `/ask@MyBot …` is a `bot_command` entity, and only `mention` entities count (`telegram.rs:336`), so the message is ignored. Taking `bot_command` entities that end in `@<username>` would fix it.
- Formatting: all four sources post the agent's Markdown as plain text, so `**bold**` and `[x](url)` show their marks in Telegram and Slack. That is safe. Converting to Telegram HTML or Slack mrkdwn is optional polish, and finding 3 has to be done first.
- Length: Telegram splits at 4,096 UTF-16 units and Slack at 39,000 characters, both correct. Slack advises keeping `text` under 4,000 characters for display, so splitting there would read better. GitHub truncates a reply past 65,536 characters with "…" (`github.rs:1426-1429`) where the others split it. Linear sends any length and was not checked.
- Linear hands over an issue once per issue (`issue:<id>`): an issue assigned to the bot again later is not a new job.
- Slack: in a channel thread, each follow-up needs a new mention. Orca delivers a thread's replies until the bot leaves it (`src/main/connector-cloud/connector-thread-mute.ts:1-3`).

## Checks the brief asked for that hold

- **Telegram:** the offset is confirmed only by the call after the commit (`telegram.rs` header, `fetch_updates`). An offset kept more than 24 hours ago is not sent (`telegram.rs:683-707`), which also covers Telegram picking update ids at random after a quiet week. 409 tells a webhook apart from a second poller (`telegram.rs:617-626`). 429 `retry_after` is waited out for reads and posts (`telegram.rs:575-588`, send loop). Replies use `reply_parameters` and `message_thread_id`. The token never appears in errors (`redact`, `without_url`, no redirects).
- **Slack:** each envelope is acknowledged right after its message is held, well within 3 s (`slack.rs:1133-1139`). A held message is let go only after the engine commits (`kept`, `slack.rs:1435-1444`). The socket reconnects on `disconnect`, on a close or after 60 s of silence. `app_mention` plus `message` and Slack's retries collapse into one event id, `<channel>:<ts>`. The bot's own messages and other bots' are skipped, Retry-After is honoured per method, and `thread_ts` is kept.
- **GitHub:** first pages are asked with an ETag, and the ETag counts only after a commit. Secondary limits back off when no time is given. The bot's own comments are skipped by `MARKER` and bot accounts by `type == "Bot"`. People are matched by numeric id. `X-Poll-Interval` belongs to the Events API, which Perch does not use, so it does not apply.
- **Linear:** a full page is drained with its cursor before the time moves. The cursor restarts on another user, team or label. `RATELIMITED` waits are shared per user, and a handoff's sender comes from the issue's history.
- **Delivery:** one transaction holds the events and the cursor (`db/bots.rs:719-759`). A claimed post is sent at most once. A partial multi-part post resumes after its last confirmed part. The outbox holds a post, Retry belongs to the person, and an unread message is "unresolved", never resent.
- **Safety:** the allowlist is checked before any queueing (`bot_engine.rs:204`). Every outside message carries an untrusted-input banner (`agent_mail.rs:351-353`). Tokens are read from the secret store per request and never enter the agent's environment, and writes to a soul or memory that contain a token are refused (`server/bots.rs:646-661`). Jobs follow the bot's Ask or Start approval.

## Where Perch is better

- **No hosted relay:** Perch needs no vendor cloud or inbound port. Orca and OpenMausBot both route Slack through their own servers.
- **Stricter delivery:** "unknown is never resent", resumable multi-part posts, transactional cursors, and a fence that throws away whatever a retired connector fetched (`bot_engine.rs:93-140`). Neither reference does this for direct API posts.
- **Identity:** GitHub ids rather than logins, Linear handoff actors from history rather than the issue's creator, and Telegram threads bound to the bot id so a changed token cannot reach another chat.

## Features worth taking

- **Allow from the refusal row** (Orca's Request access: `src/shared/bots/bot-access-request.ts`, `src/main/bots/bot-access-request-watch.ts:1-4`). Today the owner copies the id from the refusal row into Settings. An "Allow …" action with a confirmation fits Perch's explicit approval and pairs with finding 1.
- **Thread follow-ups and leave thread for Slack** (Orca `connector-thread-mute.ts`): replies in a thread the bot answered reach it without a new mention, until the bot or the person leaves the thread.
- **Missed-run window and receipt for schedules** (OpenMausBot `routine-catch-up.ts`), see finding 7. OpenMausBot also spaces out late starts (`CATCH_UP_STAGGER_MS`) and failing routines (`routine-failure-spacing.ts`). Both are small and fit "saved prompts, no scheduler".
- **A per-check cap with a skip** (Orca Gmail, `src/main/google/google-gmail-changes.ts:1-3,14`: at most 50 new messages a check, "a flood past it is skipped, never queued"). Perch's catch-ups have page limits but no cap on what is queued for the agent.
- **Not a fit:** Orca's work items and board, look-around runs and bot-to-bot groups (DECISIONS: no kanban, bot-to-bot channels are out), OpenMausBot's cloud routines and hosted Slack, and a Gmail source, which would be a fifth source DECISIONS does not list.

## What I could not verify

- Nothing was run against Telegram, Slack, GitHub or Linear: there were no test accounts, and the brief allows no live posting. Rate limits, Slack's refresh rate and Linear's complexity numbers come from each service's documentation and the code.
- Linear's `last` plus `before: endCursor` paging order. An earlier review checked it against Linear's published schema (`code-review-261122-pi-bots-linear.md:65`). I did not confirm it against the live API.
- The Keychain prompts on macOS. CONNECTING-BOTS also says the `perch-bots` clone keeps tokens in `~/.perch-clone/bot-secrets.json` (mode 0600). A same-account agent can read that file, which is the Linux limit DECISIONS accepted, now on macOS too.

## Probes added (in the worktree only, not committed)

- `crates/perch-core/src/server/bot_engine/tests/audit.rs` (plus `mod audit;` in `tests.rs`), one test in `bots/sources/schedules.rs`, and one in `bots/sources/slack/tests.rs`.
- `cargo test -p perch-core audit_` gives `test result: ok. 4 passed; 0 failed`.
- `cargo test -p perch-core bot` gives `test result: ok. 227 passed; 0 failed`.
- To build, I filled `third_party/ghostty` in the worktree from the local checkout (`git submodule update --init` with the main checkout's copy as its source). The shared git config was not changed.
