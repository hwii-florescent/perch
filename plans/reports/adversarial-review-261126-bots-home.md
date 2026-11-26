# Adversarial review: bots home and form

**6 blockers, 8 should-fix findings, 1 nit.** The CLI cannot list Projects, valid files can prevent a bot from starting, resumed bots miss fresh memory, and the new home storage and migration do not reliably protect the owner's files. Reviewed `f51c5031..8638bb03` against the 2026-11-26 decision and the earlier bots review. Locations are on `nm/bots-home` unless noted.

## Blockers

### B1. Files that pass Import or Browse can make Start fail

- `crates/perch-core/src/memory.rs:161–178`, `crates/perch-core/src/server/bots.rs:438–459,619–625`, `crates/perch-core/src/server/sub_sessions.rs:647–649`, `crates/perch-core/src/agent_runtime.rs:934–938`, `crates/perch-core/src/agent_fleet.rs:41`.
- A 5,000-byte Markdown memory passes Browse, but a fresh Start embeds it in one argv token and the runtime rejects anything over 4,096 bytes. Separately, an accepted 16,000-character soul is committed to `SOUL.md`, then `ensure_home` tries to save the same text plus Perch's rules through the same 16,000-character limit. Import reports failure *after* replacing the soul, and subsequent Starts fail until the owner shortens it. The prior small-file tests do not reach either failure.
- **Fix:** Keep the memory payload out of argv (see S1). Give generated rules their own bounded writer sized for the complete document. Validate the full update before replacing the soul and report write outcomes accurately. Test accepted maximum sizes, including multibyte text, through the real launch preparation path.

### B2. Bot-home I/O follows directory links and can overwrite another file

- `crates/perch-core/src/memory.rs:189–210,246–256,308–337,409–463`, `crates/perch-core/src/server/bots.rs:412–422,461–476`, `crates/perch-core/src/db/bots.rs:270–285,387–401`.
- A safe slug is not a containment check. `O_NOFOLLOW` protects only the leaf read. If a previously allocated home is replaced by a symlink, Save/Start reads and writes through it and registers the resolved directory as the lead's workspace. A link at the predictable temporary-file name is followed by `.truncate(true)` before the rename, so a home-file write can clobber the linked file. The new-slug allocator skips existing entries, but it does not protect previously assigned homes; the legacy backfill does not even check disk occupancy.
- **Fix:** Anchor bot-home operations to verified directory handles, reject symlink components, use exclusive fresh temp files relative to the verified directory, and verify the registered workspace is the same home. Have legacy slug allocation check disk just like new allocation. Add filesystem tests with disposable files for directory and temp-file links. This is a filesystem-integrity problem, not evidence of a remote sandbox escape.

### B3. A real resume drops the updated memory (and the non-Claude rules pointer)

- `crates/perch-core/src/server/bots.rs:857–881,960–996`, `crates/perch-core/src/server/sub_sessions.rs:700–767`; the test is at `crates/perch-core/src/server/bots.rs:1812–1855`.
- Browse a changed `MEMORY.md` while a bot is stopped. Start computes the new bootstrap message, but `launch_for_real` returns through `resume_agent` without passing it on. The resumed conversation has the old bootstrap, not today's memory. Pi and OMP also get no renewed instruction to read the changed `AGENTS.md`. The test fake records the same conversation and the DB cwd; it never calls the production resume branch.
- **Fix:** Supply current bounded memory as data on both fresh launch and explicit resume, and ensure providers without native rule loading refresh the rules. Order bootstrap ahead of connector delivery. Test the real fresh/resume dispatch boundary with a recording adapter and changed memory, without a live model turn.

### B4. Migration can start a bot on the seed or overwrite a newer soul

- `crates/perch-core/src/server/mod.rs:849–858`, `crates/perch-core/src/server/bots.rs:575–588,637–691,921–934`, `crates/perch-core/src/server/memory.rs:84–103`.
- Migration is detached at boot. A user's Start can win the bot lock, seed the home and launch with the placeholder instead of the legacy instructions. In the opposite ordering, migration checks that the current soul has Perch provenance, then `write_home_file` re-reads and adopts whatever revision is current. A person editing through the Settings memory dialog between those reads can have their saved text silently replaced, since `memory.set` does not take the bot lock. `Path::exists()` also treats some I/O failures as absence, prematurely clearing the legacy pointer; empty/NUL source text passes the migration reader but can never be accepted by the writer and is retried silently apart from the warning.
- **Fix:** Complete per-bot migration before the first Start can use its home, or visibly refuse Start while migration is unresolved. Compare the actual seed content and pass *that exact revision* to the conditional write; never rebase a migration onto a new revision. Distinguish `NotFound` from permission or transient failures, and classify permanent validation failures up front. Test concurrent first Start and owner edit, retry, and failure after a partial write.

### B5. The shipped `perch` binary never dispatches `projects`

- `crates/perchd/src/bin/perch.rs:7–17,42–46`, `crates/perchd/src/agent_cli.rs:2045–2051,2184–2194`.
- A bot with no default follows the generated rules and runs `perch projects`. The binary falls into its generic usage error (exit 2), even though `agent_cli::run` implements the verb. Guide text tests and a direct HTTP test do not exercise the executable's dispatch.
- **Fix:** Add the verb to binary dispatch and usage (prefer one shared source for the supported verbs). Cover binary dispatch with a daemon-free fixture; distinguish reaching the agent-client path from generic usage failure.

### B6. The memory API lets a bot promote its own text into future instructions

- `crates/perch-core/src/server/memory.rs:186–194,283–318`, `crates/perch-core/src/memory.rs:143–158,359–375`, `crates/perch-core/src/server/bots.rs:438–448`.
- An inbound message misleads a bot into saving guidance as its soul rather than as a memory fact. The ordinary agent memory endpoint accepts `SOUL.md` with a valid base revision and imposes no owner-authorization check. On the next Start, Perch copies that agent-authored file into real `AGENTS.md` instructions (and Claude imports them). Hiding generated filenames in the index does not keep the write/delete API from accepting their names either. The Markdown fence itself is not where this boundary fails.
- **Fix:** Give bot memory endpoints an explicit allowlist of writable memory files; treat soul changes as a distinct owner-authorized operation, and reject public mutations to generated files. If owner authority is meant to be stronger than a convention, keep the authoritative soul outside the agent's writable working directory or isolate filesystem access; an unrestricted same-user shell can bypass endpoint policy. Test allowed memory updates versus refused instruction-file updates. Treat imported owner-approved soul as instructions and do not let its contents cause implicit additional file imports if “copy once” is the contract.

## Should fix

### S1. Fenced memory is copied into durable daemon metadata and diagnostics

- `crates/perch-core/src/server/bots.rs:992–996`, `crates/perch-core/src/server/sub_sessions.rs:647–649`, `crates/perch-core/src/agent_runtime.rs:929–957,1172–1206`, `crates/perchd/src/server.rs:495–520,908–914,1201–1232`, `crates/perchd/src/cleanup_cli.rs:75–80`.
- If an owner browses to a note with a private value, or a bot accidentally saves one, a short enough memory becomes plaintext argv, is copied to `history/*.json`, and can appear in JSON daemon diagnostics. Removing the note from `MEMORY.md` does not remove that copy. The connector secret store is not automatically interpolated into these files; the write path simply does not filter secrets already present in free-form memory or soul.
- **Fix:** Use a provider input path that is not retained as launch metadata; keep diagnostic output free of bootstrap text. Consider refusing known secret values and obvious credentials at store/import boundaries; a prose instruction is not redaction. Test with a synthetic sentinel and verify metadata and diagnostics do not contain it.

### S2. Native selection does not pin the selected file, and read failures vanish

- `crates/perch-native/src/mods/perch.rs:321–351,1027–1079`, `crates/perch-native/mods/react-runtime/host.js:515`, `packages/web/src/stock-ui/settings-bots/main.tsx:86–106`.
- Native grants are screen-scoped and time-limited but retain only a path. If the chosen file is replaced before `text()` reads it, the read takes the replacement, including following a symlink, rather than the selected object. The panel allows multiple files, while Settings silently takes the first. On an unreadable, oversized or invalid UTF-8 native file, `chosen.text()` rejects and never reaches the form's error state.
- **Fix:** Give these controls a bounded single-file text picker. Pin or read the selected regular file under the picker grant, check identity at use, and display read failures beside the control. Test with picker-returned files rather than only registering artificial path grants.

### S3. The owner can edit or delete memory through Soul → Edit without Browse

- `packages/web/src/stock-ui/settings-bots/main.tsx:179–185,224`, `packages/web/src/stock-ui/memory/main.tsx:122–126,185–201`, `crates/perch-core/src/server/memory.rs:120–129,186–194`.
- Soul → Edit opens the entire generic memory dialog. The user can edit or delete `MEMORY.md` there without an Open panel. It also exposes a memory switch that the bot lead bypasses, beside copy claiming nothing is added to a prompt. This contradicts the stated owner/bot division of control.
- **Fix:** Reuse the editor in a soul-only mode, without generic file controls or an enable switch. Keep the owner memory action as Browse and enforce the same ownership split in the supported APIs.

### S4. Generic Project events can put the hidden Project back in pickers

- `crates/perch-core/src/server/workspace.rs:190–213,1043–1112,1143–1165`, `packages/web/src/store/index.ts:1894–1905`, `packages/web/src/components/NewSessionDialog.tsx:25–36`, `crates/perch-native/src/sidebar.rs:672–675`.
- A second open window receives an ordinary `project.updated` when the owner adds the already registered Bots-root directory as a Project or renames it through the generic API. Both reducers insert it; the web new-session picker then offers it. The correlated snapshot goes only to the caller. Even without upserts, the snapshot computes focus *before* filtering, so a bot-only store can return the hidden Project as the active Project while omitting its row.
- **Fix:** Reject ordinary create/rename/focus of the reserved Project, filter all Project publications centrally, and compute ordinary active selection over visible Projects. Keep bot workspaces available for the bot chat without advertising them as generic Project targets. Test a listener connection, not only a correlated `project.list` snapshot.

### S5. `--project` can silently resolve to the wrong target with older peers

- `crates/perchd/src/agent_cli.rs:449–468,611–633`; base `f51c5031`, `crates/perch-core/src/server/sub_sessions.rs:187–197,253–261,350–353`; new `crates/perch-core/src/server/agent.rs:321–326` and `server/suggestions.rs:212–232`.
- A new CLI sends `project` to the older core's unchanged `/agent/spawn` or `/agent/suggest`. The older core ignores the field and either starts a job or queues one in the lead's Project instead. On the new core an ordinary lead under Ask also silently drops `--project` in `suggest_spawn`, while the direct-start and explicit-suggest paths refuse it.
- **Fix:** Use a versioned path or require a negotiated capability before any request with explicit Project can mutate state. Reject the option for ordinary leads before both branches and reject invalid typed Project parameters instead of treating them as absent. Test against an older peer and under both approval modes. `bots.home.import` itself has matching Rust/TS wire fields and new web/native Settings gate the form on `bots.home.v1`; that gate does not cover these CLI HTTP calls.

### S6. Approval cards omit the Project the owner is approving

- `crates/perch-core/src/server/suggestions.rs:157–185,448–463,590–624`, `crates/perch-core/src/protocol.rs:487–503`.
- A bot with approval Ask submits the same task text for two different local repositories. The server stores two resolved destinations, but the wire card presents the same task, provider and worktree flag with no Project. The owner cannot tell which repository each Start will touch. This is an approval UX gap, not a claim that the bot is forbidden from naming an otherwise eligible local Project.
- **Fix:** Add optional resolved Project metadata to both protocol definitions and render the destination before Start. Preserve the stored Project ID on approval and refuse if it is no longer eligible.

### S7. The home migration trusts an unchecked backup and runs schema changes before it

- `crates/perch-core/src/db/mod.rs:93–107,145–155,669–680`, `crates/perch-core/src/db/bots.rs:387–400,417–466`, `crates/perch-core/src/server/bots.rs:635–641`.
- On a bots-enabled database, the old pre-bots backup gate is a no-op; the slug and suggestion schema mutate before `.pre-bot-homes.bak` is attempted. That later helper trusts any existing filename. An interrupted copy that leaves a file at that location can therefore be treated as a valid backup on retry, after which the importer clears the only live legacy pointer. The migration test checks existence, not restorability.
- **Fix:** Back up before the first schema/data change, reusing the temp-file, validation and publication pattern of `back_up_before_bots`. Verify backup contents and that a bad or partial copy prevents destructive migration.

### S8. The bot cleanup guard can treat leader exit as confirmed stop

- `crates/perch-core/src/server/bots.rs:37–54,1046–1057,1103–1131`, `crates/perch-core/src/daemon.rs:384–388,399–412`, `crates/perchd/src/server.rs:901–906,1307–1318`.
- This behavior is inherited from the base branch: if a bot's CLI exits but an in-group helper survives, perchd records `alive=false` separately from `group_stopped=false`. The core reduces that to `Exited`; bot Delete can skip the stop call and clear connector state despite the surviving group. No daemon-response timeout is needed. Separately, generic `session.delete` uses `agent_operation_lock` (`server/session.rs:902–927`), not the bot lock; the bot-lock tests are not evidence that every close surface serializes with Start.
- **Fix:** Consult confirmed process-group state before destructive cleanup, keep unknown/still-live state retryable, and make bot and generic owning-session close share the Start/stop guard. Test a stopped leader with a surviving group and overlapping Start/Close using isolated runtime fixtures. I did not find a local execution fallback or automatic relaunch in the bot-specific Start/list paths; those correctly refuse an explicit `Unknown` result.

## Nit

- **N1. The named-Project launch test asserts the fixture, not placement.** `crates/perch-core/src/server/bots.rs:2571–2622` calls the resolver but never places a job; `bots.is_some()` checks the lead the test just created. The hidden-project assertion only tests one listing function. Remove the redundant assertion and test the admitted child workspace and cwd from an actual checkout placement with a fake launcher. Also assert rejection of an existing remote Project ID and the actual Bots Project ID.

## Verification and limits

- `git diff --check nm/bots-merge..nm/bots-home` passed. No checkout, source edit, stage, commit, installed-daemon access, or live agent turn. A narrow offline Rust test invocation was blocked by the harness's filesystem rule before Cargo ran; no suite result is claimed.
- The memory block's fence is longer than every backtick run in the body (`crates/perch-core/src/bots.rs:291–292,354–365`); a closing-fence line in the data cannot terminate it as Markdown. That is not a model-level authority guard. Slugs and file names reject traversal syntax. The `--project` resolver searches non-archived local Projects and excludes Bots and Quickchat (`server/bots.rs:483–539`); I found no direct cross-host selection path in the new core. Native file picking and each provider's startup behavior were inspected in source only.
- **Unresolved question:** Is owner-only soul authority meant to resist a same-UID agent with arbitrary filesystem access, or only accidental changes through supported Perch commands? B6's API guard is useful in either case; isolation is needed for the stronger guarantee.

**DO NOT MERGE** — accepted inputs can prevent Start or lose current memory on resume, the supported CLI cannot enumerate Projects, and home I/O and migration can damage or replace owner data.
