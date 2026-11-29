# Bots home: round-5 counsel fixes

Branch `nm/bots-home`, worktree `bots-home-and-form`. Follows `counsel-261129-bots-home-convergence.md` and `adversarial-review-261129-bots-home-round-5.md`. The lead's decisions are recorded as the 2026-11-29 amendment to the DECISIONS 2026-11-26 entry.

## Commits

- 98620753 refactor(bots): a soul comes from Import... alone. The automatic instructions-file import, its private backup and the pointer migration are gone. The schema stays additive.
- 1b094219 fix(bots): Codex gets its launch text as `-c developer_instructions=` on its app-server. AGENTS.override.md, the `project_doc_max_bytes` flag and the argv scanner are gone. Start refuses a text larger than one argument (128 KiB - 1).
- fe5ea10f fix(bots): `BotInfo.projectId` is always serialized (B3).
- 546fa6b1 fix(bots): a Start that replaces a lead removes the old lead's launch copies for every agent (S5).
- 2e90d90a fix(bots): workspace.focus and workspace.run refuse a bot's home, as session.create does (shared `workspace::in_listed_project`).
- 578483f2 fix(bots): a Start's launch and the exit promotion share `agent_operation_lock` (S2).
- a07f4cb3 docs(decisions): the amendment; ARCHITECTURE's Codex line.

Each fix has one focused test that fails with the fix reverted (checked for codex wrap, the size refusal, B3, S5, S4 focus and run separately, S2).

## Checks

- cargo test -p perch-core: 1190 passed, 1 ignored. -p perchd: all passed. -p perch-native --lib: 344 passed, 1 ignored.
- npm test: 179 files, 1525 tests passed. tsc clean.
- Bots settings parity: web 20 states passed. Native settings/bots dark 0.77%, light 0.75% (PASS).
- clippy: no new warnings. fmt: perch-core and perchd clean (perch-native diffs pre-exist).

## Live probes

Isolated: a private HOME (a copied `.claude.json`, linked `.claude`/`.pi`, Keychains), a private `CODEX_HOME` with copied auth, `fixtureRuntimeEnv` for PERCH_DB/HOSTS/PERCHD_DIR/SETTINGS, its own perchd, no PERCH_* variables, no Perch shims on PATH, no window. The banner was read through /terminal/read before each first message. Messages went through the owner's chat (agent.ui.prompt).

- Claude, claude-haiku-4-5 (banner "Haiku 4.5"): **pass.** Start, then a question at once, answered "Otter" from memory. Stop, memory changed, Start resumed the same lead and conversation and answered "Heron". Git job: the bot ran a sub-session in a new worktree of the nest repo (common git dir is nest/.git).
- Codex, gpt-5.6-luna (banner "GPT-5.6-Luna low"), home untrusted and then trusted: **launch text passes, answer blocked.** Codex's rollout shows the bot's rules and the current memory as developer messages in both runs, and no AGENTS.override.md was written. `agents_md` was empty when untrusted and the home's AGENTS.md when trusted. Every turn ended with "You've hit your usage limit", so no answer could be checked.
- Pi, openai-codex/gpt-5.6-luna (banner "gpt-5.6-luna"): **launch text passes, answer blocked.** The `--append-system-prompt` file holds the bot's rules and memory, and Stop removed it. A direct `pi -p` reports "The usage limit has been reached", so no answer. Pi hides its argv, so the file was matched by the bot's heading.

Deliberately kept: an outside sender on the fake source gets refusals for memory and for jobs. That is the bot rules working, not a fault.

## Corrections and deferrals

- The round-4 fix report says `write_generated` refuses a replaced file. It does not. AGENTS.md and CLAUDE.md follow Orca's contract and the header says so. No code change.
- S3 is logged as pre-existing. The stale `origin/HEAD` start-ref, the missing `--` before a task, and the Pi computer-use bridge outliving fixtures are in `findings-261123-non-bots-run.md`.
- OMP was not probed. Codex and Pi need a re-run of their answer step once the ChatGPT usage limit resets.
