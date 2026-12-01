# Phase 2: `perch show` for pictures and SVG

Status: done, reviewed by Claude code-review skill at high effort after pi hit its usage limit (REQUEST_CHANGES, round 4, all findings fixed and not re-reviewed), 2026-12-01

An agent runs `perch show chart.png --title "Latency by region"`. The core keeps a bounded copy and the chat draws
it after the step that ran the command, on native, the web and a phone. Every agent in a Perch session can do this,
because the `perch` command and the agent's token are already in its shell. Nothing here needs a web view: native
draws pictures and SVG with `files/media.rs` (SVG through usvg, which runs no script), the web as `<img>`.

## Rules (in `perch-core`)

- The agent's token opens `POST /agent/show` for its own session only (`server/agent.rs` rules).
- The source is a regular file inside the session's workspace (resolved, no symlink out, as `perch open` checks) or
  inside the run's notes folder, where throwaway visuals belong.
- The type comes from the bytes, never the name: PNG, JPEG, GIF, WebP, or SVG (an XML document whose root is `<svg`).
  Anything else is refused with a reason the agent can act on.
- Caps: a picture at most 10 MiB (`uploads::MAX_PICTURE_BYTES`), an SVG at most 2 MiB, a title at most 120
  characters of plain text (control and bidi formatting characters written out, as the Run confirmation does), and
  per session at most 100 visuals or 200 MiB (unresolved question 2); past a cap the command is refused.
- The core copies the bytes at show time into `<data dir>/visuals/<session>/<id>` with their SHA-256; what the
  person sees is what the agent showed, even if the file changes later. The record keeps the source path, so a
  workspace file can be opened from the row.
- Deleting the session deletes its visuals.
- `GET /visual?id=` serves the bytes to a UI or device token with the workspace-file headers
  (`server/fs.rs` `content_response`: `content-security-policy: sandbox; default-src 'none'`, `nosniff`,
  same-origin CORP, `private, no-store`). The relay allows the route.
- Placement: the transcript lists `visuals`, each drawn after a block (`after`), as `turnDiffs` and `subagents`
  are. A visual goes after the run block that was live when it was shown; with none live, after the turn's last block.

## Protocol

- `NativeUiTranscript.visuals?: NativeUiVisual[]`, with `NativeUiVisual` `{ id, after, kind: "picture" | "svg",
  title, width?, height?, path? }`, in `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`
  field for field. Optional, so an older client ignores it.
- Capability `chat.visuals.v1`: a client that has it may fetch `/visual`; the core lists `visuals` only to clients
  that advertise it. A client draws only kinds it knows and shows any other as a quiet "This app cannot show this
  visual" row, so phase 3's `html` kind needs no second capability.

## Files to touch

- Core: `crates/perch-core/src/visuals.rs` (new, the rules above), `crates/perch-core/src/db/visuals.rs` (new,
  table `chat_visuals`; back up the database first, as earlier schema changes do with `VACUUM INTO`),
  `crates/perch-core/src/server/visuals.rs` (new routes), `server/mod.rs` (registration), `server/agent.rs`
  (authorization), `native_ui/transcript.rs` (placement), `protocol.rs`, the relay's route list
  (`crates/perch-core/src/relay/`), and the session delete path.
- CLI: `crates/perchd/src/bin/perch.rs` and `crates/perchd/src/agent_cli.rs` (`perch show <path> [--title <text>]`,
  answering `Shown in the chat as "<title>"`), `crates/perchd/src/guide.rs` (commands, and "Showing results": make
  a chart as PNG or SVG with what the machine has, save throwaway files in the notes folder, then `perch show`).
- Native first: `crates/perch-native/mods-runtime/react/sdk.mjs` (`ChatVisual`, an engine slot `chat-visual`),
  `crates/perch-native/src/mods/chat_visuals.rs` (new: fetch from the core as `chat_files.rs` does, decode with
  `files::media::decode` off the UI thread at display size, longest side at most 4096 px, release on unmount),
  `crates/perch-native/src/mods/perch.rs` (registration).
- Web at parity: `packages/web/src/views/nativeChat/ChatVisual.tsx` (new: `<img>` from `/visual?id=`, `alt` the
  title, lazy, bounded; a press opens it full size in a dialog), `packages/web/src/sdk.ts` and `perch-sdk.d.ts`
  (export it as a fixed part), `packages/web/src/stock-ui/chat/chat.tsx` (draw `transcript.visuals` after their
  block, as `TurnDiffRollup` and `SubagentRoster` are).
- If unresolved question 5 is confirmed: `packages/web/src/markdown.ts` makes a reply's remote images placeholders,
  as `renderFilePreview` and native already do.
- `scripts/measure-native-memory.sh`: a state "a chat with 10 visuals".
- Docs: a DECISIONS entry (owner), ARCHITECTURE (route, storage, retention), `docs/MOD-SDK.md` (`ChatVisual`).

## Steps

1. Core rules with their tests, then the table, routes, placement, protocol and capability.
2. The CLI command and the guide text.
3. Native drawing, then the web from the same stock chat source.
4. The phone over the LAN and the relay.
5. A live check with `claude-haiku-4-5` and `gpt-5.6-luna` (banner verified before prompting): the agent makes a
   chart and shows it.

## Validation

- `cargo test -p perch-core visuals`: `refuses_a_path_outside_the_workspace_and_notes`,
  `refuses_a_symlink_that_leaves_the_workspace`, `sniffs_the_type_and_refuses_renamed_html`,
  `refuses_past_the_size_and_session_caps`, `another_sessions_token_cannot_show_or_read`,
  `serves_with_the_sandbox_headers`, `deleting_the_session_deletes_its_visuals`,
  `places_a_visual_after_the_live_run_block`.
- `cargo test -p perchd`: `perch show` arguments, refusal messages, no token printed.
- `cargo test -p perch-native --lib` (`frames_match_the_core_protocol`) and the shared protocol fixture.
- `cargo test -p perch-native --test chat_window`: an SVG holding `<script>` and `<image href="http://...">` draws,
  and the test core records no request but `/visual`.
- `npm test -- ChatVisual`: the row draws one `<img>` with the route and title, no `srcset`; an unknown kind
  draws the quiet row.
- `scripts/measure-native-memory.sh` with the new state, within the budget this phase sets.
- `cd e2e && npx playwright test chat-visuals.spec.ts` (one paid turn on a cheap model).

## Risks

- A visual shown between turns, from a plain shell in the session: placed after the last turn.
- An agent can show a screenshot with secrets on it; the copy stays in the core's data folder and goes only to the
  person's own clients, as the transcript does.
- Remote sessions: the record lives with the session's core, but the chat of a remote session does not seem to be
  relayed (no `agent.ui.*` in `hub.rs` `RELAYED_CAPABILITIES`); remote visuals follow remote chat.
