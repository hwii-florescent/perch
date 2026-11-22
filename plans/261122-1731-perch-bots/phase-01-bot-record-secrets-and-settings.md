---
phase: 1
title: "Bot record, secrets and settings"
status: done
priority: P1
effort: "4-5d"
dependencies: []
---

# Phase 1: Bot record, secrets and settings

## Goal

A bot exists as a core record bound to one always-running lead session, its tokens live only in the core's secret
store, and Settings > Bots creates, edits, starts and stops one. No source is connected yet.

## Key insights (scouted at 32b25478)

- The approval switch already exists globally: `settings.rs:148` `leads_start_without_asking`, read in
  `server/agent.rs:268` and `server/sub_sessions.rs:1175`. A bot's Ask/Start must override it for that lead only.
- There is no secret store. `usage/mod.rs` only reads another app's Keychain item. A Linux remote core has no Keychain.
- `MailKind` (`agent_mail.rs:43`) is Message, Note, Steer. External messages need their own kind (phase 2).
- Sessions, leads, sub-sessions and their limits are core facts; the bot record only points at its session.

## Requirements

- Record: id, name, project, agent, model, effort, instructions file, approval (ask|start), posting (now|outbox),
  allowlist entries per source (stable user ids, not display names), sources with their non-secret config, lead
  session id. SQLite table and migration in `crates/perch-core/src/db/` (back up the db before migrating, as for any
  schema change).
- Secret store: macOS Keychain (service `dev.hwii.perch.bots`, account per bot and source) through the
  `security-framework` crate or the `security` tool; on Linux a 0600 file under the core's data folder. Secrets are
  write-only over the protocol: a client can set or clear one and learn whether it is set, never read it back.
  Nothing logs a token.
- Lifecycle: Start launches the lead session with the bot's agent and instructions; a bot whose process ended or whose
  state is unknown shows stopped with Start; Perch never relaunches it alone. Delete asks what becomes of its
  sub-sessions (the existing close guard).
- Protocol: `bots.v1` capability; `bots.list`, `bots.save`, `bots.secret.set` (value in, `{set: bool}` out),
  `bots.start`, `bots.stop`, `bots.delete`; `BotsChanged` event. Same fields in `protocol.rs` and `protocol.ts`.
- UI: `packages/web/src/stock-ui/settings-bots/` (list, editor, token fields that show "set" only), exported for the
  native app; the sidebar marks a bot's lead with a small bot mark. Check `docs/DECISIONS.md` and `components/ui/`.

## Files

| File | Action | Test impact |
|---|---|---|
| `crates/perch-core/src/bots.rs` | create: record rules, validation | unit tests |
| `crates/perch-core/src/db/bots.rs` + migration | create | db tests |
| `crates/perch-core/src/secrets.rs` | create: Keychain / 0600 file | unit test with a temp file backend |
| `crates/perch-core/src/server/bots.rs` | create: handlers, lifecycle | server tests |
| `crates/perch-core/src/protocol.rs`, `packages/shared/src/protocol.ts` | modify | protocol round-trip tests |
| `crates/perch-core/src/server/agent.rs`, `server/sub_sessions.rs` | modify: per-bot approval overrides the global switch | `spawn_is_a_card_unless...` extended |
| `packages/web/src/stock-ui/settings-bots/` | create | jsdom |
| `crates/perch-native/mods/settings*` export | regenerate with `npm run build` | parity state `settings/bots` |

## Test matrix

| Path | Priority |
|---|---|
| A secret set over the protocol is never returned, logged or put in an agent's environment | critical |
| A bot set to Ask turns its `perch spawn` into a card even when leads may start without asking, and Start the reverse | critical |
| A bot whose lead exited is shown stopped and not relaunched | critical |
| Migration on a copy of a real db; older clients without `bots.v1` see nothing new | high |
| Settings > Bots in both themes, native parity | medium |

## Success criteria

`cargo test -p perch-core`, `npm test`, the settings parity state and clippy pass; a bot can be created, started,
stopped and deleted in the native app against an isolated core.

## Outcome

Done on `nm/bots`. Core: `bots.rs`, `db/bots.rs` (backup `<db>.pre-bots.bak` before the first migration),
`secrets.rs`, `server/bots.rs`, with `asks_first` in `server/agent.rs` keyed by the lead id. UI:
`stock-ui/settings-bots/` (jsdom `main.test.tsx`) exported to `mods/settings/settings-bots/`. The sidebar bot mark
comes from `SessionSummary.botName`. Parity: `settings/bots` passes in both themes. The settings nav rows are now a
whole 28 px (`py-1.5 leading-4`), because native rows were 0.22 px taller and the tenth row went past the gate. Not
done: a live create/start/stop/delete in the native app window, which would take focus. The WS tests cover the core
lifecycle, and a live Start would run a real agent.

## Review fixes

Each finding of the phase-1 review, with the commit on `nm/bots` that fixes it and the test that fails without it.

- **H1 + M5: per-bot lock, lead write, unknown outcome.** `dc9db644`. One lock per bot covers Start, Stop, Delete,
  Save and token writes. `set_bot_lead` must change exactly one row. An unknown launch keeps the reservation, and
  cleanup clears every known slot. Tests: `overlapping_starts_launch_one_lead`,
  `a_delete_during_a_start_stops_the_lead_it_launched` and `a_token_write_racing_delete_leaves_no_secret_behind`.
- **H2: lead state follows its agent.** `e7e47137`. A bot lead runs its agent bare, without the fallback shell, so
  the PTY ends when the agent quits. Test: `a_bare_agent_that_quits_ends_its_pty_and_a_wrapped_one_leaves_its_shell`,
  with a real subprocess. Leads launched before this fix keep their shell until restarted.
- **H3: Close all sub-sessions follows the close guard.** `5e6e4c46`. Tests:
  `closing_sub_sessions_waits_for_a_child_still_starting` and
  `an_unconfirmed_child_stop_fails_the_close_and_keeps_every_record`.
- **H4: file secret backend.** Not changed, as the owner decided.
- **M6: typed source config.** `9b76f871`. Save refuses any config key the source does not take, and the refusal
  never echoes the rejected key or value.
- **M7: a bot's jobs run in their own worktree.** `2fa48312`. Ask cards default to a worktree, and the common
  child-start path enforces it. An unreadable bot record counts as a bot. Ordinary leads are unchanged. Test:
  `a_bot_leads_jobs_always_get_their_own_worktree`.
- **M8: bots.changed only to opted-in sockets.** `2c725dc4`. A connection opts in by sending `bots.list`. Test:
  `bots_changed_reaches_only_connections_that_listed_bots`.
- **M9: lifecycle refresh and a stale child count.** `1b69c399`. Both clients ask again when a bot's lead or its
  sub-sessions change in the session list. Stop and Delete carry the count the choice was made against (optional
  `subSessions` in protocol.rs and protocol.ts), and the core refuses a different count. Tests:
  `a_choice_made_against_a_stale_child_count_is_refused`, `settingsRoutes.bots.test.ts` and the settings-bots
  question test.
- **M10: provider and model checked.** `e017c89d`. Save checks the agent and model, and Start checks them again.
  Test: `save_and_start_refuse_an_agent_or_model_the_launch_cannot_use`.
- **L11: checked backup.** `5a5d6ff3`. The backup is written to `<db>.pre-bots.bak.partial`, checked
  (`quick_check` and the sessions table), then renamed. An unusable existing backup refuses the migration. Test:
  `an_interrupted_backup_is_never_taken_for_one`.
- **Start resumes.** `851d2658`. Start keeps `lead_session_id` and resumes the provider conversation. It makes a new
  session only when the old one is gone or the bot's agent changed, and it is still refused while the state is
  unknown. Tests: `start_after_a_stop_resumes_the_same_lead_and_conversation` and
  `an_exited_agent_resumes_its_own_conversation`.
- **`perch reply` in the guide.** `971b0e18`. `whoami` reports `bot`, and `perch guide` (and `--short`) drops
  the entry for every other session. Tests: `whoami_says_which_sessions_are_a_bots` and
  `the_reply_entry_goes_for_a_session_that_is_not_a_bot`.

Checks: `cargo test -p perch-core` (1004), `cargo test -p perchd`, `npm test` (1509) and
`e2e/bots-fake-source.probe.ts` (claude-haiku-4-5) pass. Clippy adds no warnings, and rustfmt is clean on the
changed files.

## Risks

- Keychain prompts on first access from a newly signed binary. Use one service name, and say so in Settings.
- The per-bot approval leaking to other leads. The override is keyed by the lead session id only.
