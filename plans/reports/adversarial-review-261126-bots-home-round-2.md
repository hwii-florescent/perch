# Adversarial re-review: bots home, round 2

**4 blockers, 7 should-fix findings, 1 nit.** Reviewed `nm/bots-merge..nm/bots-home` at `67e67fe6`, including fixes since `8638bb03`. Line numbers are on the reviewed head unless otherwise noted.

## Blockers

### B1. Start releases connector traffic even when the bot never received its bootstrap

- `crates/perch-core/src/server/bots.rs:924–925,972–987,1093–1129`; `crates/perch-core/src/server/agent_mail.rs:377–403,700–734`; `crates/perch-core/src/server/sub_sessions.rs:839–854`.
- A new Claude lead waits for the owner at the folder-trust prompt. Leave it there for 60 seconds, then accept trust. The first-message worker has already given up and Start has removed its only gate. Once Claude becomes idle, a queued connector message can be the first turn, with no memory. The bot can already appear running because listing follows process state, not bootstrap delivery. The same loss occurs after another provider's bridge is slow to report or definitively rejects the prompt. A core restart also drops the in-memory gate while perchd can keep the CLI alive. The code correctly avoids retrying an *uncertain write*, but it also forgets that the lead never became ready.
- **Fix:** Track bootstrap readiness for the concrete lead launch, including across core reconnects. Keep external delivery blocked until it is confirmed; distinguish waiting for trust, definitely not sent, and sent but unconfirmed. Expose an owner recovery action that never silently replays an uncertain write. Check readiness at delivery under the same authority lock, not just at the beginning of a mail pass. Test delayed readiness, timeout, reconnect, and ordering against the delivery path without a model turn.

### B2. Browse accepts memory the Claude bootstrap cannot submit

- `crates/perch-core/src/memory.rs:164–182`; `crates/perch-core/src/server/bots.rs:641–661,1096–1101`; `crates/perch-core/src/native_ui/claude.rs:1015–1025`; `crates/perch-core/src/server/agent_mail.rs:712–719,778–783`.
- A short UTF-8 Markdown document with an internal lone carriage return (for example, old Mac line endings) passes Browse. `check_text` normalizes CRLF but retains lone CR. Claude's real `prepare_input` rejects this on every attempt; Start times out with a running CLI and no bootstrap. A bot's memory API can write the same content. This is separate from the round-1 argv limit, which was removed. The maximum-size test at `server/bots.rs:3100–3124` records a fake launcher argument and never exercises prompt preflight.
- **Fix:** Establish one provider-safe text contract at storage boundaries, and normalize or safely encode on-disk memory before delivery as well. Check that representative accepted inputs, including maximum-sized Unicode and control-character cases, survive production preflight. Report a permanent format rejection immediately instead of retrying it as a short-lived wait.

### B3. Saving a new default can make legacy migration copy the wrong instructions

- `crates/perch-core/src/db/bots.rs:567–571,680–700`; `crates/perch-core/src/server/bots.rs:316–320,343,681–743,1038–1044`; `crates/perch-core/src/server/memory.rs:96–117`.
- A legacy bot points to relative `BOT.md` in Project A. Migration cannot read A on boot, so it keeps the pointer. The owner changes the bot's job default to B. On retry the migration joins the still-pending pointer with the *current* default; if B has its own `BOT.md`, the bot receives unrelated instructions and the legacy pointer is cleared. If B has no such file, the migration records it as gone and forgets the pointer. Conversely, if the owner wrote their SOUL through Edit, Start can still refuse on the unreadable legacy source: the source read and its `Later` return precede the check of the current soul.
- **Fix:** Preserve the original source Project independently of the mutable job default, or settle/snapshot the migration before allowing that default to change. Check the authoritative soul first, using the exact seed revision for the conditional write. Treat a successful owner Edit like Import for superseding pending legacy instructions, without bypassing backup for destructive migration. Test unavailable source, default change, an owner edit, and retry after partial success.

### B4. The generic Resume/Retry path can start a bot without the bot's Start contract

- `crates/perch-native/src/terminal/view.rs:602–620`; `crates/perch-core/src/server/terminal.rs:31–69,103–148,245–288`; `crates/perch-core/src/server/bots.rs:1026–1046,1095–1118`.
- In a bot lead's sleeping terminal, use the ordinary Resume agent button instead of Settings > Bots > Start. The generic terminal endpoint wakes the registered provider directly. It takes neither the bot lock nor the migration/home/first-message path. A resumed lead can therefore receive connector traffic without current memory and rules refresh. This is not a complaint about explicit user resume; it is about maintaining the same bot guarantees at both supported entry points. Generic terminal open also shares no bot lifecycle guard with Delete.
- **Fix:** Make bot terminal open attach-only when a runtime is already live. Route a wake or restart through the bot Start path, or explicitly keep that action out of the generic UI and refuse it at the server. Cover attach, resume and Delete while a launch is in flight; preserve attach-only behavior for uncertain runtime state.

## Should fix

### S1. Home paths are checked but never pinned, and file I/O can block before the regular-file check

- `crates/perch-core/src/memory.rs:193–215,275–292,335–359,447–494,530–535`; `crates/perch-core/src/server/bots.rs:419–486`; `crates/perch-core/src/db/bots.rs:281–303`.
- Static home symlinks are rejected and the random exclusive temp fixes the old predictable-temp overwrite. But a home renamed/replaced during Save or Start can redirect a subsequent path-based read or rename. Comparing two fresh canonicalizations does not prove either is the directory previously checked. A nonregular file at a memory leaf can also block in `open()` before the post-open type check. Finally, slug allocation treats every `symlink_metadata` error as absence: if an old-home directory is inaccessible at allocation and becomes accessible before a retry, the newly assigned slug can inherit it. This is local filesystem integrity, not isolation from a malicious same-account agent.
- **Fix:** Use verified directory descriptors for reads, temp creation and rename; verify workspace identity against the pinned directory. Open with nonblocking/no-follow semantics until the descriptor is verified regular. In slug allocation accept only `NotFound` as absence, and propagate other errors.

### S2. A structurally valid but unrelated backup is considered restorable

- `crates/perch-core/src/db/bots.rs:439–490`; `crates/perch-core/src/server/bots.rs:683–705,740–743`; `crates/perch-core/src/server/bots.rs:3233–3253`.
- The backup now runs before the first home schema change and rejects a corrupt copy. An intact backup from a different history DB, or a stale copy left after replacing/restoring the live DB, passes `quick_check` and the `bots` table test even if it lacks the bot's pending pointer. Migration can then clear the live pointer using a copy that cannot restore it. The garbled-file test doesn't cover this.
- **Fix:** Verify that the retained backup belongs to this history and contains the pending legacy records it protects, or publish a separate checked, non-overwriting snapshot for an unmatched source. Test with a valid SQLite copy that has the right table but not the matching records.

### S3. Token refusal is picker-only; memory moved out of argv, not out of provider history

- `crates/perch-core/src/server/bots.rs:605–645,707–735,927–964`; `crates/perch-core/src/server/memory.rs:96–115,305–321`; `crates/perch-core/src/server/agent_mail.rs:799–815`; `crates/perch-core/src/native_ui/claude.rs:1080–1098`.
- A known connector token is refused by Import/Browse, but the owner can paste that same token through Soul → Edit and the bot can save it with `perch memory`. Legacy migration also skips the check. The next Start writes the soul into `AGENTS.md` or sends the memory as a normal provider prompt. No automatic token interpolation was found. The original raw-argv metadata leak is fixed; a secret already in memory is still sent to the provider and can be retained in the transcript and prompt-confirmation records, even after deletion from `MEMORY.md`.
- **Fix:** Apply known-token validation/redaction consistently to supported writes, migration, and outbound bootstrap/rule generation for existing files. Make clear that injected memory enters provider history, and verify with synthetic sentinel values at the actual delivery boundary, not just the picker. Do not promise detection of arbitrary credentials or same-account isolation.

### S4. Native picker identity is verified too late to prevent blocking

- `crates/perch-native/src/mods/perch.rs:303–309,354–395,1090–1125`; `packages/web/src/stock-ui/settings-bots/main.tsx:86–95`.
- The replacement-by-ordinary-file case is caught by `dev`/`ino` checked on the opened descriptor; single-selection and text errors are now wired. If the path ceases to point to a regular file between the panel result and read, however, `File::open` may block (e.g. a FIFO) before `metadata` can refuse it. The JS host text read is synchronous. The check also proves object identity, not unchanged contents; ordinary edits to the same inode before the read are still imported.
- **Fix:** Open and pin a verified regular file when granting it, with nonblocking/appropriate no-follow semantics, or take a bounded snapshot there on a worker. Integrate the existing picker test seam and verify a replaced nonregular file fails promptly without running the real panel.

### S5. A stored Project ID falls back to name matching after approval, and an empty explicit Project falls back to the default

- `crates/perch-core/src/server/bots.rs:518–538`; `crates/perch-core/src/server/suggestions.rs:457–464,595–636`; `crates/perch-core/src/server/sub_sessions.rs:205–213,294–300`; `crates/perchd/src/agent_cli.rs:447,474–486`.
- A card records Project A's ID. A is later removed/archived, and an eligible Project has a name equal to that ID. The card says A is gone (or names the now-archived A), but Start sends the stored ID through the free-text resolver, which can match the other Project by name. Likewise `--project` with an empty or whitespace-only value uses v2 but is normalized to no target: a bot can silently use its default, and an ordinary lead can silently bypass the option refusal. Neither is cross-host execution; both break destination intent.
- **Fix:** Treat a card's destination as an ID-only field and refuse unless that exact ID is still eligible. Reject any explicit empty string at the CLI and core. Leave name lookup for nonempty, newly requested names only. Verify missing-ID/name collision and malformed v2 input.

### S6. The hidden Project still participates in generic mutation and session admission

- `crates/perch-core/src/server/workspace.rs:168–218,1196–1243`; `crates/perch-core/src/server/session.rs:630–652`; `crates/perch-core/src/db/projects.rs:485–501`; `crates/perch-core/src/server/mod.rs:3076–3082`.
- Ordinary project lists, sidebar rows and visible focus now filter the Bots Project. However, a workspace snapshot still publishes its workspaces and IDs. Generic `project.remove` takes that ID and closes the bot lead sessions even though the reserved Project cannot be renamed or focused via its project endpoint. A normal session explicitly started with the Bots root as cwd also passes `listed_workspace_at` while that root workspace exists. These are server-side holes, not evidence that the ordinary picker currently renders the Bots Project.
- **Fix:** Use the same reserved-Project predicate in generic removal and ordinary session admission. Keep the workspace data required to attach to existing bot chats without treating it as a Project target; test a listening client and generic mutations against the reserved ID.

### S7. Confirmed group exit is not a shared bot close invariant

- `crates/perch-core/src/server/bots.rs:1029–1034,1166–1211`; `crates/perch-core/src/server/session.rs:907–934,961–983`; `crates/perch-core/src/agent_runtime.rs:2022–2035`; `crates/perch-core/src/daemon.rs:384–400,417–430`; `crates/perchd/src/server.rs:924–930`.
- Bot Stop/Delete themselves now check the whole group. But generic session Close uses the lock only, not that check. After a core restart with no attached runtime, `agent_runtime.remove` can use `daemon::terminate`, which polls leader state. With an exited leader and a surviving helper, that path can consider the runtime removed and retire its bookkeeping without the group proof. Start also tests leader state rather than the group, so it can attempt a launch in this state; perchd's occupied check is the backstop against replacement under the same key, not a substitute for an explicit core check.
- **Fix:** Share a confirmed-group precondition across bot Start, Stop/Delete and generic owner Close, holding a consistent lock order. Keep the row and retry controls on unknown or a surviving group. Exercise the generic no-attached-runtime close path with the same disposable helper fixture used for bot-specific Stop.

## Nit

- **N1. Same-named Project cards remain hard to distinguish.** `packages/web/src/stock-ui/chat/SuggestionCards.tsx:32–35` and `packages/web/src/stock-ui/terminal-decisions/main.tsx:38–41` render only the resolved name even though `projectId` is available. Two same-named local repositories selected by ID can yield identical cards. Show a disambiguator in details when names collide.

## Round-1 disposition and verification

- **B1/B3:** Long soul writer and removal of memory from argv are real changes. Both fresh launch and resume now call the first-message hook, and resume includes the rules pointer. B1/B2 above explain why delivery is still not guaranteed. Dispatch-order and large-file tests use fakes at the very boundaries that need coverage.
- **B2/B4/S7:** Static home links, exclusive temporary files, disk-aware backfill, Start's migration gate, revision-preserving conditional writes and corrupt-backup handling are real changes. Remaining home, migration, and backup gaps are S1, B3, and S2. The memory store's revision guard works between supported API writes; it is not a compare-and-swap against external filesystem editors.
- **B5/B6/S1–S3:** `projects` now dispatches through the shipped CLI; agent writes are limited to the bot's `MEMORY.md`, and soul editing is soul-only. A closing-backtick line cannot escape the Markdown fence: `bots.rs:387–409` uses a delimiter longer than any backtick run in the body. That is a formatting boundary, not a provider-enforced privilege boundary. Generated rules quote bot names and neutralize whitespace-delimited `@` imports from soul; provider parsing wasn't run. A same-account process can still edit files directly under the accepted ownership model. Picker and secret limitations are S3/S4.
- **S4–S6/N1:** Project snapshots and upserts filter the reserved Project; the new v2 routes prevent a new CLI's named request from mutating on an older core's legacy routes. Explicit numeric/object fields are rejected, and nonempty named requests from ordinary leads are refused on both Ask and direct paths. I found no explicit remote host admission or local-execution fallback in this path. Rust/TS agree on `bots.home.import` (`requestId`, `botId`, `file`, `text`) and optional card `projectId`/`projectName`; both clients gate the new Settings form on `bots.home.v1`. The placement test now checks the launched checkout and actual remote/Bots IDs, not just the fixture. S5/S6 and N1 are residual gaps.
- **S8:** The bot-specific cleanup guard was added, and generic Close takes the bot lock when the row is already bound. S7 and B4 describe remaining alternate paths. No automatic relaunch was found in bot listing or connector delivery; unknown daemon state still refuses bot Start.
- **Claude folder trust:** The worktree job's first-turn trust prompt is pre-existing and **not independently a merge blocker for this slice**. Keep it owner-confirmed; show where to answer it. Do not seed trust silently. The new lead bootstrap's loss when trust takes longer than its timer *is* a blocker (B1). No live provider turns were run.
- `git diff --check nm/bots-merge..nm/bots-home` passed. Source-only verification of the branch objects from the main checkout; no branch checkout, source edits, staging, commits, suite runs, or installed-daemon use.

**Unresolved question:** Should an owner-only soul resist direct writes by the same-UID agent, or only constrain supported Perch operations? Enforcing the former requires process/file isolation beyond these API checks.

**DO NOT MERGE** — bots can accept connector work without ever loading their bootstrap, supported inputs can prevent Claude from receiving it, and a legacy migration can select the wrong source after a default Project change.
