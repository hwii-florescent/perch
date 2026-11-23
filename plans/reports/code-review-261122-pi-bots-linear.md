# Code review: Perch bots — Linear connector

Reviewed `842db92c..f5b5e430` (`nm/bots-linear`) against the Perch bots decision and phase 7. **0 critical, 1 high, 6 medium, 1 low.** Fix the sender attribution before enabling this connector on a real team: it can put an issue handed over by an unallowlisted member into the bot’s lead as a different, allowlisted person.

## Critical

None found.

## High

### H1. A missing handoff actor can admit an unallowlisted sender’s issue

[`linear.rs:208–215`](../../crates/perch-core/src/bots/sources/linear.rs#L208-L215) requests only the ten newest history entries. [`linear.rs:545–553`](../../crates/perch-core/src/bots/sources/linear.rs#L545-L553) also skips a matching entry when its `actor` is null, then uses an older matching actor or the issue’s creator. The engine authorizes that substituted ID ([`bot_engine.rs:107–126`](../../crates/perch-core/src/server/bot_engine.rs#L107-L126)). An issue created by an allowlisted member, then handed to the bot by someone else, is admitted as the creator if ten newer history rows hide the handoff before the issue is first read. Similarly, a matching automated/deleted-actor handoff can be skipped in favor of an older allowlisted actor. The published schema says `IssueHistory.actor` can be null while `actorId` may still be present. This is not just a display-name error: it changes who can start work and whose text reaches the agent.

**Fix:** Resolve the most recent relevant handoff without conflating “not on this page” or “actor unavailable” with “created in this state.” Use the stable `actorId` when present, paginate as needed, and fail closed when attribution is unknown. Use the creator only when the original creation is verified as the handoff (or an explicit owner-approved policy allows it). Add a connector-to-engine regression in which an allowlisted creator cannot stand in for a missing or unallowlisted handoff actor.

## Medium

### M1. Ambiguous comment mutations are presented as definitely failed

[`linear.rs:352–375`](../../crates/perch-core/src/bots/sources/linear.rs#L352-L375) treats the first GraphQL error as a definite refusal unless it has one of two internal-error codes. It also treats a parseable HTTP 200 body with missing or non-object `data` as a refusal. [`linear.rs:505–516`](../../crates/perch-core/src/bots/sources/linear.rs#L505-L516) turns both into `Failed`; the UI gets `failed` instead of `unconfirmed` ([`bot_engine.rs:181–184`](../../crates/perch-core/src/server/bot_engine.rs#L181-L184)). For example, a GraphQL execution error with `path: ["commentCreate", "comment", "id"]` can occur when resolving the returned payload after the mutation has run, and need not carry either recognized code. A person can retry believing no comment exists and create a duplicate. The tests exercise a transport drop and two explicit outcomes, but miss malformed JSON envelopes and field-execution errors. The `success: false` fixture also supplies `comment: null` even though the selected `CommentPayload.comment` is non-null in the published schema.

**Fix:** Give mutation results their own classification: only a definite pre-execution rejection or an explicit valid failure is `Failed`; execution errors and missing, conflicting, or malformed evidence are `Unknown`. Select only the fields needed to confirm a post and test an unclassified execution-path error, HTTP 200 `{}`, and valid refusal and success responses.

### M2. Profile links for another user can trigger jobs, while real mentions can be missed

[`linear.rs:168–183`](../../crates/perch-core/src/bots/sources/linear.rs#L168-L183) checks for the substring `/profiles/{displayName}`, not a link to the viewer. A link to `/profiles/perchbotter` or the same path on an unrelated host matches `perchbot`. The query never reads `viewer.url` ([`linear.rs:205–207`](../../crates/perch-core/src/bots/sources/linear.rs#L205-L207)); treating the display name as the exact profile URL slug can miss a legitimate link. The plain-text branch also rejects `@PerchBot.` at sentence end and lacks a leading boundary, so it matches `someone@perchbot` at end of input. Linear documents mentions as links to the [actual resource URL](https://linear.app/developers/graphql); profile URLs are available on `User.url`.

**Fix:** Match the actual viewer profile URL on a URL boundary (host, workspace and full path), separately from bounded `@displayName` text. Test the distinct profile URL, other workspace/host, longer user slug, email-like token, and sentence punctuation.

### M3. A full page at one timestamp can permanently starve the stream

[`linear.rs:208–217`](../../crates/perch-core/src/bots/sources/linear.rs#L208-L217), [`linear.rs:418–427`](../../crates/perch-core/src/bots/sources/linear.rs#L418-L427), and [`linear.rs:463–474`](../../crates/perch-core/src/bots/sources/linear.rs#L463-L474) fetch the oldest 50 with `gte` and persist only their maximum `updatedAt`. As noted in phase 7, a full page at the boundary cannot advance. This can block **all later** issues or comments in that stream, not just one batch: every poll returns the same earliest page, and dedup only discards those repeats. Linear exposes `issueBatchUpdate` for up to 50 issues in one transaction, so a same-timestamp full issue page need not require 50 separately timed edits. [`linear/tests.rs:263–269`](../../crates/perch-core/src/bots/sources/linear/tests.rs#L263-L269) serves an identical response twice regardless of the cursor; it verifies stable IDs, not progress or catch-up.

**Fix:** Persist or drain Linear’s `pageInfo.endCursor` with `before` under unchanged filter and ordering until the tied boundary is exhausted, then advance the timestamp while preserving inclusive dedup. Test a full same-timestamp page, an additional tied record and a newer record, including interruption between pages.

### M4. Changing teams keeps the previous team’s polling position

[`linear.rs:136–142`](../../crates/perch-core/src/bots/sources/linear.rs#L136-L142) and [`linear.rs:396–448`](../../crates/perch-core/src/bots/sources/linear.rs#L396-L448) scope the watermarks only to the viewer ID even though the same key can see multiple teams. For example, if team ENG advanced the issue cursor just now, selecting OPS skips an OPS issue handed over a minute before the switch even though it belongs in a fresh source’s five-minute lookback. A label change can similarly suppress recent issues that become eligible under the new filter. The new team is queried immediately, but with an unrelated position.

**Fix:** Scope both cursors to Linear’s returned team ID and the issues cursor to its configured label filter. On scope change, reset the affected streams to the fresh lookback; keep ID dedup to avoid reposting on a switch back. Test a same-viewer team switch and a label-only change with eligible items older than the old scope’s watermark.

### M5. Rate-limited bots keep calling Linear during the cooldown

[`linear.rs:338–369`](../../crates/perch-core/src/bots/sources/linear.rs#L338-L369) discards response headers, [`linear.rs:388–390`](../../crates/perch-core/src/bots/sources/linear.rs#L388-L390) only changes the error text, and [`linear.rs:607–616`](../../crates/perch-core/src/bots/sources/linear.rs#L607-L616) always resumes the fixed per-bot interval. [Linear’s rate-limit contract](https://linear.app/developers/rate-limiting) provides HTTP 429 and `Retry-After`; the standard personal-key quota is 2,500/hour **per authenticated user**, shared even across different keys. A ten-second interval is at most 360 reads/hour for one bot, but does not handle shared usage, complexity limits, or a server-directed cooldown. Multiple bots can keep polling and attempting replies while the same account is throttled. The test at [`linear/tests.rs:324–354`](../../crates/perch-core/src/bots/sources/linear/tests.rs#L324-L354) tests spacing and the message separately; its rate-limit fixture uses HTTP 400 with no `Retry-After`.

**Fix:** Keep the ten-second floor and add HTTP 429/`RATELIMITED` cooldown with the provided delay or reset time (bounded backoff when absent). Share known-user cooldowns where multiple bots use the same identity; apply them to outgoing requests without auto-resending uncertain mutations. Test a realistic 429 header and no calls before the deadline.

### M6. The issue link reaches the lead but is not guaranteed in its job’s task

The phase requires the issue link **in the sub-session’s task** ([`phase-07-linear-connector.md:18–21`](../261122-1731-perch-bots/phase-07-linear-connector.md#L18-L21)). [`linear.rs:559–564,597–602`](../../crates/perch-core/src/bots/sources/linear.rs#L559-L564) formats it into the external message, and [`bot_engine.rs:140–150`](../../crates/perch-core/src/server/bot_engine.rs#L140-L150) queues that message to the lead. But [`sub_sessions.rs:274–284`](../../crates/perch-core/src/server/sub_sessions.rs#L274-L284) persists the lead’s supplied `request.task` unchanged; remembering the event is for reply/report routing, not for adding context. A lead that summarizes without the link starts a job with no direct reference to the issue. The existing test at [`linear/tests.rs:196–217`](../../crates/perch-core/src/bots/sources/linear/tests.rs#L196-L217) checks only the lead’s message.

**Fix:** Carry a validated issue URL as event context and include it when the associated job’s task is handed off, for both direct starts and approved suggestions. Test a job requested without a URL and inspect the delivered task and report thread.

## Low

### L1. Settings’ recommended way to discover a Linear user ID does not show the ID

[`linear.tsx:14–15`](../../packages/web/src/stock-ui/settings-bots/sources/linear.tsx#L14-L15) says to ask the person to mention the bot and find their ID in the refusal row. [`bot_engine.rs:462–475`](../../crates/perch-core/src/server/bot_engine.rs#L462-L475) exposes `sender_name` but not `sender_id` in the post sent to chat, and [`linear.rs:186–195`](../../crates/perch-core/src/bots/sources/linear.rs#L186-L195) uses the name instead of the ID for normal Linear users. Following the help therefore leaves the owner without the value required by the allowlist.

**Fix:** Give a working ID lookup in setup help, or expose an optional sender ID in the refusal row and cover it in a UI test (with matching Rust/TypeScript fields if the wire changes).

## Verification

- Validated both committed GraphQL documents and representative nested variables with `graphql-core` against [Linear’s published schema at `2ca00918`](https://github.com/linear/linear/blob/2ca00918e3ae699a0aa1a6b07330b433397cd201/packages/sdk/src/schema.graphql). The schema explicitly confirms `last` + `orderBy: updatedAt` returns the oldest first; `Comment.parent` is the root and `CommentCreateInput.parentId` expects that root. Reviewed regular issue posts, replies, refusals and the existing job-report thread routing.
- Traced cursor and event storage through the same SQLite transaction with unique `(bot_id, source, event_id)`, and reviewed the generic `BotSource.config` in both protocol files. Neither protocol file changed. Traced the key from the secret store into bare `Authorization` and inspected error redaction and fixtures; no actual key exposure found in the paths reviewed. No owner key was used and no live Linear request or agent turn ran.
- `npm ci && npm test`: 175 files / 1,510 tests passed in the detached checkout. Focused Rust Linear suite: 13 passed with `live_check` explicitly excluded. `git diff --check 842db92c f5b5e430` passed.
- Full `cargo test -p perch-core`: 1,018 passed, 1 ignored and one failure in `native_ui::codex::tests::closing_the_terminal_stops_both_native_children`, outside the connector. The same test passed in isolation but failed again in the full rerun with `--test-threads=4`; neither full run was green. Removed the detached checkout after testing.
