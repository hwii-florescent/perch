---
phase: 8
title: "Port the Chat (UI) view and Project home to native"
status: pending
owner: opus sub-session
depends_on: [2, 6, "Git view budget fix (host.js data path)"]
---

# Phase 8: Chat (UI) view and Project home in the native app

Owner decision 2026-11-21: Chat ships in the macOS release. Today the native app shows every agent as
its terminal (`src/workspace/links.rs`: "Chat is the session itself"), `project.home` only shows an
empty start page, and the chat-related "Open in Perch" hand-offs go nowhere (ledger B2, B3, B4).

## Requirements

- The web's `stock-ui/chat` (NativeCliChat: transcript, folded runs, composer with `/`, `$skill`,
  `@file`, attachments, approval and question cards, plan card, last-turn changes, context ring, prompt
  rail, find, family strip, suggestion cards) runs as a native stock screen, identical in behaviour to
  the Tauri app. Same code: fix in `packages/web/src/stock-ui/chat/`, never fork in `mods/`.
- The per-agent Chat/Terminal switch works natively and switches instantly and losslessly, as in the
  Tauri app (same PTY, same input lease).
- `stock-ui/project-home` runs natively from the sidebar Project menu and `project.home`.
- Every "Open in Perch" hand-off that these screens replace is removed; `src/handoff.rs` keeps only
  what still needs the Tauri app, or goes if nothing does.

## Hard constraints

- Script budgets (`crates/perch-native/AGENTS.md`): a render under 50 ms with a long transcript
  (measure 500 turns and a 2,000-line tool output in `tests/screen_engine_measure.rs` before and after).
  The transcript must not be re-described whole per update: window it, keep rows memoised, let Rust
  own scrolling, and send the screen only what changed. Learn from the Git view budget fix.
- Data and commands come from the core through `src/mods/perch.rs`; no domain logic in the window.
- Live agent turns only on `claude-haiku-4-5` or `gpt-5.6-luna`; isolated `PERCH_*` for probes.

## Tests

- A window test per surface: chat open on a live haiku session (send, queue, answer a question card,
  switch to Terminal and back without loss), Project home grouping, and the budget measure above.
- The e2e/jsdom chat tests keep passing for the web.

## Progress (phase 8 session, 2026-11-21)

- [x] Project home natively (8b80841e): `project.home` draws `stock:project-home` where the start page would be;
      window test in `mods_chrome_screens_window.rs`. SSH hosts' Log in opens an ssh terminal tab (B4, part).
- [x] Chat data path (d3d354f3). Design: the agent tab's own terminal connection carries `agent.ui.snapshot`
      (`FromCore::NativeUi` → `TerminalEvent::NativeUi` → `Perch::set_chat`); `mods/chat_feed.rs` keeps each
      snapshot in Rust and gives the screen the head plus `[key, version]` per message and block, so only changed
      entries cross into script (`chatFeed`, `chatParts`). Messages needing the input lease go on that terminal
      connection (`ToCore::Exchange`, generation filled by `with_lease`); the rest on the window's
      (`Command::Exchange`), both answered with the core's whole reply. The web's own `chatSession.ts`
      (`useNativeChat`) is compiled into the native SDK with native shims for `ws`, `store`, `nativeUi`,
      `agentTerminals`, `attachments` and `gitReviewStore`.
- [x] Native DOM (c7cd76f8, d3d354f3): `<details>`/`<summary>` (folded runs), Markdown through the `perch-markdown` engine.
- [x] Pane (d3d354f3; the composer keeps the keyboard and its typing reaches the draft, 4dc20849): `settings.chatMode === "ui"` and a native-UI agent draws `chat#<tab id>` over the kept terminal.
- [x] Budget measure (500 turns, 2,000-line output; `PERCH_MEASURE=chat` in `screen_engine_measure`, release).
      Before: the first draw ran past the engine's limit ("interrupted", nothing drawn, 1.7 to 2.9 s); an update
      took about 166 ms with a 51 ms script render, over budget. After (096e3f1a, the newest 60 blocks, more on
      demand): first draw 309 ms, slowest script render 30.2 ms, 40 messages drawn; an update with one changed
      entry 106 ms median, script render 10.4 ms; every entry new 94 ms, script 10.0 ms. All under the 50 ms render
      budget.
- [x] Chat scrolling (review finding 5, 2026-11-22; `PERCH_MEASURE=chat`, release, 500 turns, 2,000-line output,
      a wheel at the transcript). Before: the stock `onScroll` was a wheel handler that called script on every
      step: a burst of 40 steps of 30 px from the end took 124 script calls and 40 script renders; each crossing of the
      top added 60 more blocks and none were ever let go, so after 11 pages 560 messages were mounted, a render with
      that many passed the 50 ms budget (51 to 54 ms, "stopped half-way and starts afresh", the transcript reset) and
      a burst on the expanded history took 142 to 184 calls, 235 ms to 1.3 s of script. After: the host reads the
      transcript's position each frame and calls script only when the reader crosses within 200 px of the top or 64 px of
      the end, or when the drawn window moved (`data-scroll-edges`, `data-keep-place`; `on_scroll_edges`,
      `keep_place` in gpui-kit); the chat draws a window of at most 120 blocks that slides a page of 30 blocks at a
      time (`transcript.ts`), and the host keeps the lines in view where they were. The same burst from the end: 5 script
      calls, 1 render (the one report that the reader left the end); 150 steps of 150 px up through 1,500 blocks: at most
      80 messages drawn at once, 0 calls once the top is reached, slowest script render 34.9 ms; first draw 302 ms, 40
      messages, an update 107 ms (script render 10.5 ms), unchanged. `tests/chat_scroll_window.rs`: 0 script calls over
      50 wheel steps away from the edges (150 without the host path), 10 (one request and its renders) for the step
      that reaches the page above, the row in view stays within 4 px, 0 for 120 steps against the top.
- [x] A press in a long, rich window (2026-11-22; `chat_press` in `screen_engine_measure`, `PERCH_MEASURE=chat` or
      `chat-press`, release): 80 turns with a run, a code block and a table per answer and a subagent roster every other
      turn, scrolled until 120 blocks are drawn, then a run's summary opened and folded 6 times. Before: the first press
      took one script render of 27.3 ms and 249 ms of script (the event and its two full re-describes, 100 ms each);
      later presses 8 ms. A slower Mac or a debug build put that render past 50 ms, so the chat was stopped and started
      again at its newest messages (`chat_click_place` failed in a debug build). Profiled cause, two parts. (1) The press
      moved the focus into the chat root (`pressFocus`), and a focus change bumped every ancestor's `attrStamp`, so all
      613 elements whose rules read any ancestor (mostly ancestor classes, `[&_pre]:`) were described again as new
      nodes and none could be kept; now a state change restyles what lies below only when a rule may read that state on
      that element (`StyleSheet.readsStateAbove`, `HostElement.touchState`). (2) A frame that kept the whole transcript
      column (one `kit.reuse`) left its 559 descendants out of the next build's map, since a copied subtree's new ids
      are not returned to script, so the next change inside rebuilt all of them; now a subtree over 64 nodes is built
      shallowly around its kept children (`KEPT_WHOLE` in `gpui.mjs`). The suspected scroll areas were ruled out: 3
      areas in use of 8, 8 nodes left unkept. After: slowest press render 7.5 to 8.1 ms, the first press 21 to 22 ms of
      script; first draw, updates and wheel bursts unchanged (first draw 310 ms, 40 messages; burst from the end 5
      calls; at most 80 messages drawn). `chat_click_place` passes in release and debug; `chat_scroll_window`: 0 calls
      over 50 wheel steps away from the edges.
- [x] Window tests: `chat_window` (no core) and `chat_live_window` (haiku, `PERCH_LIVE_AGENT=1`: send, queue,
      question card, Terminal and back), 4dc20849. Live passed 4 of the last 4 runs, about 35 s each.
- [x] B4 rest: the hand-offs are gone (2eb29b1d); those pages say they are in the web app.
- [x] Chat attachments natively (2026-11-22): Cmd+V of a picture or of files copied in Finder, and files dropped
      on the chat, are uploaded to the core and their paths sent with the message, as the web does
      (`tests/chat_window.rs`, live `tests/chat_live_window.rs`).
- [ ] Remaining, Tauri-only: the attach menu's file picker, the Mods and Permissions pages themselves.

## Done when

Ledger B2, B3 and B4 are fixed, the budget numbers are recorded, ROADMAP's "Still Tauri-only" list
loses Chat and Project home, and the lead has reviewed and reinstalled the app.
