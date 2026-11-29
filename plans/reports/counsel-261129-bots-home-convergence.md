# Counsel: the bots home branch and why review does not converge

Date: 2026-11-29 (America/New_York). Advisory only: no code was edited and nothing was committed.
Reviewed: `nm/bots-home` at `9f8265d7` against `nm/bots-merge` (`f51c5031`), the six review reports, the round-4 fix
report, `docs/DECISIONS.md` on the branch, Orca at `stablyai/orca@12bfa4eb`, OpenMausBot at `milind-soni/OpenMausBot@c92fe04`
and Codex at `openai/codex@rust-v0.166.0`.

## The advice in one paragraph

The branch is converging in severity but will never converge in count under the current process. Normal-path defects
ran out around round 3. Rounds 4 and 5 mostly found edges in code that earlier fixes added, in three classes that exist
only because of scope neither reference needs: a private Codex delivery path, an automatic migration for bots that do
not exist, and same-account filesystem hardening the decisions already put out of scope. Make two cuts (give Codex its
launch text through the Instructions channel Perch already has, which is the field both references use, and replace
the automatic instructions-file import with the explicit Import… that is already built), apply four small fixes, fix
the severity rubric before the next review, and merge into `nm/bots-merge` after one scoped round with no
rubric blocker. That removes five of round 5's ten findings by deletion and leaves about a day of work.

## 1. Is it converging?

| Round | Findings | Blockers | What the blockers were |
|---|---|---|---|
| 1 | 15 | 6 | Accepted input makes Start fail; resume drops memory; the shipped `perch` never dispatches `projects`; home writes follow links |
| 2 | 12 | 4 | All four in the first-message bootstrap and migration that round 1's fixes added |
| 3 | 11 | 3 | First chat turn can beat the bootstrap; folder Projects advertised for jobs; offline Project loses its pointer |
| 4 | 12 | 5 | Three in code round 3 added (`claude_trust.rs`, the Codex digest, the Codex budget flag); legacy terminal; linked checkouts |
| 5 | 10 | 4 | Two in the Codex path (one added by round 4's fix); an unshipped older client; a file whose header says Perch replaces it |

The count is flat (15, 12, 11, 12, 10) while the content has moved from "the feature does not work" to "it misbehaves
if a prompt is answered No, or a task starts with `-c`, or a client built from this unshipped branch connects". That is
convergence in severity, not in count. The count cannot fall for three reasons:

1. **Each fix adds surface.** The branch is +6,897 / −1,079 over 78 files; `server/bots.rs` alone grew by 2,632 lines.
   The six fix commits for migration, backup and the Codex path add about 640 lines (`5c7baebf`, `10ddd97e`,
   `c0233c9f`, `957623ff`, `e6858f83`, `692ac0a2`). Round 5's B2 is a defect in the argument scanner that round 4's B4
   fix introduced (`native_ui/codex.rs:86-117`).
2. **The reviewer has no stop rule.** Every round is a whole-branch adversarial pass with no threat model, so "a
   same-account process swaps the Project root for a FIFO" (round 5 should-fix 1) ranks beside real defects. The
   decisions already say the person's own account is trusted (2026-11-22 known limit; 2026-11-28 "Not changed, by the
   references").
3. **Three classes recur in every round** and each is scope the references do not carry (section 2).

### Round 5, classified

| Finding | Verdict | Evidence |
|---|---|---|
| B1 Codex runs without rules in an untrusted home | **Real, one click from a normal path, Codex only.** Perch leaves the trust question to the person; answering "No" silently drops the soul, the external-input rules and the memory. | Codex returns before project-doc discovery when `config.active_project.is_untrusted()` (`codex-rs/core/src/agents_md.rs`, `load_project_instructions`, verified at `rust-v0.166.0`). The launch text's only copy is `AGENTS.override.md` (`server/bots.rs:1398-1411`, `insert(…, (agent != "codex").then(…))` at 1433). |
| B2 A task that looks like `-c …` becomes app-server config | **Real but an edge, and self-inflicted.** The TUI already parses the same operand as an option; the new part is the copy to the app-server. | `wrap` scans every argument before `--` (`native_ui/codex.rs:93-107`); the task is appended with no terminator (`server/sub_sessions.rs:720-721`). |
| B3 A bot with no default Project breaks the list on an older native client | **Real, a one-line fix, and the only such client is unshipped.** | `BotInfo.project_id` has `skip_serializing_if = "String::is_empty"` (`protocol.rs:584-585`). `main` has no bots code at all (`git grep BotInfo main` is empty); `nm/bots-merge` is local only and in no tag. The one older build is `/Applications/perch-bots.app`, which bundles its own core. |
| B4 Save and Stop replace the owner's file at a generated name | **Half escalation, half real.** For `AGENTS.md` and `CLAUDE.md` this is Orca's shipped contract, and Perch's file says so in its first line. For `AGENTS.override.md` it is real: Stop blanks it even for a bot that is not Codex. The fix report's claim that `write_generated` "refuses a replaced file" is wrong. | Orca: "Orca owns these and rewrites them whenever they differ" (`bot-home.ts`, `generatedBotHomeFiles`, `writeBotHome`). Perch: `write_generated` compares bytes, then `atomic_write` (`memory.rs:744-748`); header in `bots.rs` `agents_md`; blanking at `server/bots.rs:1569-1573`. |
| S1 Migration follows a swapped Project root | **Escalation** (same-account adversary) in code that protects nothing (section 2b). | `server/bots.rs:657-705` |
| S2 Natural-exit promotion and Start use different locks | **Real, narrow.** Needs a worker paused between its check and its detach while the person presses Start. | `sub_sessions.rs:525-540` holds `agent_operation_lock`; `start_with` holds only the bot lock. |
| S3 Stale `origin/HEAD` fails placement | **Real, but older than the branch**, and the outcome is a visibly refused job, not lost data. | `worktree.rs` start-ref resolution predates `nm/bots-home`. |
| S4 `workspace.focus` and `workspace.run` reach the bot home | **Real, small.** Contradicts "no ordinary session starts in its folders" (2026-11-26). | `server/workspace.rs:191-220,1314-1342` |
| S5 A launch copy survives a provider switch after a natural exit | **Real, narrow.** A private 0600 copy of old soul and memory stays on disk. | `forget_launch_copies` runs only for the current lead on Stop (`server/bots.rs:1555-1573`). |
| S6 An existing backup is chmodded before it is verified | **Escalation** (same-account hard link) in code that protects nothing (section 2b). | `db/bots.rs:268-280` |

Tally: two findings are real on a path a person can reach by ordinary use (B1, S4). Four are real but narrow or
trivial (B2, B3, S2, S5). One is older than the branch (S3). Three are threat-model escalation (S1, S6, and the
`AGENTS.md` half of B4). None of the four "blockers" would stop a feature-branch merge once B1 is closed.

## 2. Simplifications, checked against the references

### 2a. Give Codex its launch text through Instructions, and delete `AGENTS.override.md` (recommended)

Both references deliver a bot's rules to Codex as **developer instructions**, not as a project file:

- Orca: `developerInstructions` on `thread/start` (`src/main/codex/structured/launch/codex-bot-launch-options.ts`;
  `codex-structured-thread-open.ts`: "A resumed thread keeps the instructions it started with; Codex ignores new ones").
- OpenMausBot: "The driver sends bot rules as `developerInstructions` on thread start and resume"
  (`docs/verification/codex-instructions.md`, `server/drivers/codex-instructions.ts`).

Perch already has this channel for every ordinary session: `instructions::launch_args` gives Codex
`-c developer_instructions=…` in the app-server's own arguments (`instructions.rs:289-297`), and the Instructions
resolver already appends a bot's launch text for Claude, Pi and OMP (`server/mod.rs:724-750`). Codex is excluded from it
by one expression. Removing that exclusion deletes:

- `CODEX_FILE` and its writes at Start and Stop, so `GENERATED` is `AGENTS.md` and `CLAUDE.md` only;
- the `project_doc_max_bytes` flag and the argument scanner in `wrap` (round 4 B4's fix);
- the dependence on Codex's folder trust.

This closes round 5 B1, B2 and the real half of B4, and would have prevented round 4 B4. `developer_instructions` is
configuration, not project-doc discovery, so trust does not gate it (`config_toml.rs:254-256`). The resume rule stays
as decided: Codex keeps the instructions a thread began with, so the digest gate from `692ac0a2` is still right.

**The cost, stated plainly:** the launch text then sits on the app-server's command line and in perchd's launch record,
exactly as a session's Instructions do today. Round 1's S1 objected to memory in launch metadata. If the owner does not
accept that for memory, the upgrade is for Perch's launcher script to read the 0600 Instructions file and add the
`-c` itself, which keeps the text out of perchd's record (not out of `ps`). Either way Start must refuse a Codex launch
text larger than one argument can carry (Linux caps one argument at 128 KiB; today's bound is
`GENERATED_MAX_BYTES` = 2 × `MAX_BYTES` + 16 KiB, `memory.rs:32`, with `MAX_BYTES` = `MAX_CHARS as u64 * 4`).

### 2b. Replace the automatic instructions-file import with the explicit Import… (recommended, needs the owner)

This migration and its backup have produced findings in every round: R1 B4 and S7, R2 B3 and S2, R3 B3, S3 and S5,
R4 S1 and S3, R5 S1 and S6. It protects no one:

- `main` and `origin` have no bots code; `nm/bots-merge` was never pushed or tagged.
- The owner's real database has no bot tables (`~/.perch/history.sqlite`, read-only check).
- The one pre-home build, `perch-bots.app`, keeps its own database (`~/.perch-clone/history.sqlite`), and its `bots`
  table has **0 rows**.

Neither reference migrates an instructions-file pointer; Orca seeds `SOUL.md` once and never overwrites it
(`seededBotHomeFiles`, `writeText(…, { exclusive: true })`), and Import… is already built here. The schema changes are
additive (`ALTER TABLE bots ADD COLUMN slug / instructions_project / launched`, `db/bots.rs:462-475`), so if nothing
consumes or clears `instructions_file` automatically there is nothing destructive to back up. The cut removes
`legacy_soul`, `import_instructions_file(s)`, `pending_instructions`, `back_up_before_bot_homes` with this branch's
backup hardening, Start's migration gate and about eleven tests: roughly 900 lines by function span. The base branch's
`.pre-bots.bak` stays as it is.

This reverses a recorded decision (2026-11-26: "an existing instructions file is imported the same way, once, after
the database is copied aside", and the 2026-11-28 bullet on an away Project folder), so it is the owner's call.
The original decision: import automatically. The concern: eleven findings in five rounds for zero bots. The trade-off:
a bot made on the unshipped branch would start on the seed soul until its owner uses Import…. The options: cut it
(recommended), or keep it and fix S1 and S6 as written, accepting that the class stays open.

### 2c. The other proposed cuts

| Proposal | Verdict | Why |
|---|---|---|
| Claude only for this slice | **No.** | It reverses 2026-11-26 ("for Claude, Codex, Pi and OMP the same way") and both references ship Codex. 2a removes the Codex class without removing Codex. |
| Drop Pi and OMP | **No.** | They share Claude's private Instructions file and have no finding in rounds 4 or 5. Orca's code lists both as bot agents (`src/shared/bots/bot-record-schemas.ts` `BOT_AGENTS`: claude, codex, antigravity, grok, opencode, omp, pi, cursor…), whatever its docs say. They are unit-tested only; say so rather than cut them. |
| Drop the legacy terminal path | **No further work.** | `114f6882` already refuses a bot lead there and fails closed on a lookup error; round 5 confirmed it. Removing the API is unrelated to this branch. |
| Generated files in a Perch-only subfolder | **Not possible for the two that remain.** | A CLI discovers `AGENTS.md` and `CLAUDE.md` only at the folder root, which is where Orca writes them. The launch copies for Claude, Pi and OMP are already in Perch's private bridge folder; 2a removes the only one that was in the home. |
| Keep older native clients working by defaulting new fields | **Yes, as a rule, not a test matrix.** | B3 is the one violation: never stop serializing a field `bots.v1` serialized. One decode assertion against the base shape is enough, because no such client has shipped. |

## 3. A merge criterion that is honest for this branch

`nm/bots-merge` is an unshipped integration branch. Merging into it publishes nothing; the gate that protects people is
the later merge to `main`. So the criterion is "the feature works on its normal paths and cannot hurt its owner", not
"an adversarial reviewer finds nothing".

**Rubric, fixed before the next review.** A blocker is a defect that (a) is reached through Perch's own UI or CLI by the
owner's ordinary actions, or by a message from an allowlisted sender, and (b) causes one of: an agent running without
its rules; loss of the owner's soul, memory or another app's config; a job in a Project the owner did not approve; a
token or memory exposed beyond the decided limits. Out of scope for this gate, by decision: a same-account process
racing or planting files (links, FIFOs, hard links); peers and data from builds of this unshipped branch beyond
"new fields default"; behaviour older than the branch. Those go to the findings log for the `main` gate.

**Merge when all four hold:**

1. The fix list below is applied, each item with its regression test, and the branch net-deletes lines.
2. `cargo test -p perch-core`, `cargo test -p perchd`, `cargo test -p perch-native --lib`, `npm test`,
   `cargo fmt --check` and `cargo clippy --workspace --all-targets` (no new warnings) are green on the final commit.
3. Live, in an isolated core (`PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS`, private `HOME`): the round-4
   Claude probe again on `claude-haiku-4-5`, and the same probe for Codex on `gpt-5.6-luna` (banner checked first) in a
   private `CODEX_HOME`, once with the home trusted and once marked untrusted. Each: Start answers from memory; Stop,
   Browse a new memory, Start answers from the new memory; one job with `--project` lands in a new worktree of that
   Project. Pi and OMP are recorded as not run live.
4. One more review round, scoped to the diff since `9f8265d7` and judged by the rubric, returns no blocker. Should-fix
   items are fixed or logged; there is no further whole-branch round before the `main` gate.

### Fix list for round 5 under this design

| # | Change | Closes | Check that fails without it |
|---|---|---|---|
| 1 | Codex bot leads take the launch text through the Instructions resolver (drop the Codex exclusion at `server/bots.rs:1433`); delete `CODEX_FILE`, its Start and Stop writes, the `project_doc_max_bytes` flag and the scanner in `native_ui/codex.rs` `wrap`. Refuse a text too large for one argument. Amend the 2026-11-28 decision bullet. | B1, B2, B4 (override half) | A recording fake `codex`: the app-server's `developer_instructions` ends with the memory block's closing fence; a task `--config=x=1` appears in no app-server argument; no `AGENTS.override.md` is written. |
| 2 | Remove `skip_serializing_if` from `BotInfo.project_id` (keep `default`); TypeScript keeps `projectId: string`. | B3 | A no-default `bots.state` decodes with the base branch's `BotInfo` shape. |
| 3 | No code for `AGENTS.md` and `CLAUDE.md`: the header already states Orca's contract. Correct the fix report's claim about `write_generated`. | B4 (rest) | None needed. |
| 4 | With the owner's approval, cut the automatic import and the bot-homes backup (2b); amend 2026-11-26. | S1, S6 and the class | The removed tests go; `a_bot_kept_before_homes_keeps_working` stays, starting on the seed soul. |
| 5 | In `start_with`, after `group_gone` and before the new launch, forget the outgoing lead's launch copies for every provider, not only the current agent; surface a failure in the Start answer. | S5 | Natural exit, switch provider, Start: no `instructions.*.md` of the old lead remains. |
| 6 | Apply the reserved-Project check (`is_bots_project` / `is_bots_path`) in `workspace.focus` and `workspace.run`; chat attach stays allowed. | S4 | Both wire calls against a bot home's workspace id are refused. |
| 7 | Make the bot's Start and `promote_after_exit` exclude each other (Start's launch registration under `agent_operation_lock`, or promotion under the bot lock with a recheck). If the lock order makes this more than a few lines, log it for the `main` gate. | S2 | Optional: a worker paused after its group check does not detach a new launch's children. |
| 8 | Log the stale `origin/HEAD` start-ref and the missing `--` before a task operand in `findings-261123-non-bots-run.md`; both are older than the branch. | S3, B2 (pre-existing half) | None on this branch. |

## Limits of this counsel

- I read the reports and the code sites they cite and verified round 5's B1, B2, B3 and B4 against source. I did not
  run the suites or a live agent turn, and I did not re-derive S2 through S5 beyond reading the cited functions.
- The Codex change (item 1) rests on `developer_instructions` reaching a thread started by the TUI through the
  app-server's config. Perch's session Instructions already rely on that, but the live Codex probe in criterion 3 is
  what proves it for a bot, including on resume.
- "Roughly 900 lines" for the migration cut is an estimate from function and test spans, not a measured diff.

## Unresolved questions for the owner

1. May the automatic instructions-file import and its backup be replaced by the explicit Import…, given that no bot
   exists to migrate (2b)?
2. Is a Codex bot's launch text acceptable on the app-server's command line, as session Instructions are today, or
   should the launcher read it from the private file first (2a)?
3. Pi and OMP bots stay enabled though not run live (real turns are limited to `claude-haiku-4-5` and
   `gpt-5.6-luna`): keep them as they are, or hide them in the form until one is run?
