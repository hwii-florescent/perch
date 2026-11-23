# Session titles: where Perch sets them and what providers already write

Researched 2026-11-18 from local files (Claude Code 2.1.327, codex-cli 0.166.0, omp 18.22.2, pi 1.5.0).

## Perch today

- The title is computed in SQL, `SESSION_LIST_ROW_SELECT` in `crates/perch-core/src/db/sessions.rs`:
  `title_override` (a rename) > first hosted `messages` row `SUBSTR(content, 1, 40)` > `cli_title` > `''`.
- `cli_title` is write-once (`HistoryDb::set_cli_title`). Writers:
  - `server/terminal.rs::maybe_capture_cli_title`: the first line typed into a CLI PTY, rebuilt by
    `cli_title.rs::CliTitleBuffer` (collapse whitespace, cut at 40 chars). Tab is dropped, so a Tab-completed
    `/ak-debu<Tab> '/Users/…'` becomes `/ak-debu'/Users/hwiii/.pe…`, the owner's report.
  - `server/native_ui.rs` (native UI prompt send): the raw prompt text, uncut and uncleaned.
  - `server/terminal.rs` names terminal tabs `Terminal` / `Run: <cmd>`; `server/sub_sessions.rs::name_child`
    names sub-sessions after `--name` or the task.
- Nothing reads a title the provider generated.

## What each provider writes (no extra model calls needed)

| Provider | Where | Record | When |
|---|---|---|---|
| Claude Code | `~/.claude/projects/<cwd-slug>/<session-id>.jsonl` (session id = Perch's `claude_session_id`) | `{"type":"ai-title","aiTitle":"Mobile route subsession layout","sessionId":"…"}`; a `/rename` writes `{"type":"custom-title","customTitle":"…","sessionId":"…"}` | `ai-title` about 2 s into the first turn (line 37 of a fresh file, before the first assistant reply), then re-appended with the session metadata on every flush, so the tail of the file always holds the current one. Claude itself prefers `customTitle` over `aiTitle`. |
| Codex | `$CODEX_HOME/session_index.jsonl` (default `~/.codex`), one append-only line per naming; id = Perch's `codex_thread_id` | `{"id":"01a1bf5c-…","thread_name":"Inspect sentinel.txt","updated_at":"2026-11-09T08:11:06Z"}`; last line for an id wins | After the first turn. Mirrored in `state_5.sqlite` `threads.name` (168 of 216 threads named locally); the JSONL index is the simpler, schema-free read. |
| OMP | `~/.omp/agent/sessions/<cwd-slug>/<timestamp>_<session-id>.jsonl` (id = the managed runtime's `provider_session_id`) | First line is a fixed-width, rewritten-in-place header `{"type":"title","v":1,"title":"🚨 SENT: Read sentinel.txt contents","source":"auto","updatedAt":"…","pad":"   …"}`; each change also appends `{"type":"title_change","title":"…","source":"auto"}` | After the first turn; empty `title` until then. |
| Pi | `~/.pi/agent/sessions/…` | No title record in 150 recent local sessions. Pi only has a user-set display name (`--name`, `/name`); it never names a session itself. | Not adopted. |
| OpenCode | not installed here (AGENTS.md: do not install it) | — | Not adopted. |

Other Claude records seen and ignored: `agent-name` (`agentName`, shared by many sessions of one team, not a
per-session title), `last-prompt`, `summary` (none in current files; older Claude versions only).

## Rule implemented

Rename (`title_override`) > provider title (`provider_title`, updated whenever the provider's changes) >
cleaned first prompt (`cli_title`) > legacy hosted first message. The cleaned first prompt drops a leading
`/command`, file paths (bare or quoted) and pasted-image placeholders, collapses whitespace, and falls back
to the command name (`ak-debug`) when nothing else is left.
