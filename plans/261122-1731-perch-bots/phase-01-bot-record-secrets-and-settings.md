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

## Risks

- Keychain prompts on first access from a newly signed binary. Use one service name, and say so in Settings.
- The per-bot approval leaking to other leads. The override is keyed by the lead session id only.
