# Task 12 study: native terminal rendering against libghostty and its embedders

Branch `nm/term-study` (worktree `~/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-14`).

## Result in one paragraph

On a real Claude Code stream, recorded from a haiku session with eight PTY resizes while the answer streamed, Perch's
native terminal draws exactly what plain libghostty draws for the same bytes and sizes. That holds for the visible
cells (text and colours), the row-cached frame that is actually painted, the scrollback, and attaches part-way through
the stream from perchd's repaint. Plain libghostty, which is what Ghostty's own app runs, already shows every artifact
in `term-render-2a.png` and `-2b.png` when it is fed those resizes: answer lines repeated out of order, a block left
wrapped at an older width, and a line cut mid-way by a later frame. They are Claude Code's own response to SIGWINCH,
faithfully rendered. So the owner's "looks right in Ghostty/iTerm2" means the session was not resized there. The cause
to fix is how often, and by whom, Perch resizes the PTY. That is a sizing-policy decision, not a rendering bug (see
"What to decide").

## How Claude Code 2.1.328 answers a resize (recorded)

Recorded with a Python PTY harness (`TERM=xterm-256color`, `TERM_PROGRAM=perch`, as the core sets,
`crates/perch-core/src/terminal.rs:338-340`), `claude --model claude-haiku-4-5`, resizes 150x40 → 100x40 → 150x40 →
120x30 → … every 2 s while it streamed 60 lines.

- Within the same read tick as the SIGWINCH it writes `ESC[?25l`, a relative move, `ESC[H`, then `ESC[2K ESC[1B` once
  per visible row, then `ESC[H` and its whole frame again from the top of the screen.
- Only the visible rows are cleared. It never sends `ESC[2J`, `ESC[3J` or `ESC c`, so scrollback keeps whatever the
  terminal's reflow pushed up at the old width, and the repaint scrolls the transcript out a second time.
- Its later redraws of the live region are relative (`ESC[nA`, `ESC[2K`), counted for the layout it last drew.
- With `TERM_PROGRAM=perch` it used no synchronised output (DEC 2026) in this recording. It queries `ESC[>0q`
  (XTVERSION), `ESC[c` and `ESC[?u`.

libghostty fed that stream with the resizes at the recorded points ends with this scrollback (excerpt, 150 columns):

```
H024   17. the quick brown fox …            <- 14–17 printed, then printed again
H025   14. the quick brown fox …
H056   44. …
H057   42. …                                <- a later frame's row inside an earlier one
H058   32. …
H076   50. the quick … toward the  19. the quick brown fox jumps over the lazy dog while the   <- cut mid-line
H077 river keeps running toward the
H078       sea.                             <- a block still wrapped for 90 columns
```

These are the screenshots' symptoms: the highlighted report block drawn over earlier tool output, lines from a later
frame inside an earlier one, a block narrower than the terminal, and a stale `(ctrl+o to expand)` tail.

## The five questions: Ghostty, its embedders, and perch-native

Ghostty sources are the pinned submodule (`third_party/ghostty` at `291fd050b`). Embedders: cmux, gterm, VVTerm,
Geistty, Glassdeck and Echo ([awesome-libghostty](https://github.com/Uzaaft/awesome-libghostty),
[gterm](https://madeye.github.io/gterm/), [libghostty-spm](https://lakr233.github.io/libghostty-spm/)). Apps that
embed the full libghostty (GhosttyKit surfaces, as cmux does) run Ghostty's own `termio` and renderer, so they inherit
Ghostty's answers below. I did not read the embedders' own sources; what they do differently would be their resize
call sites, which the policy question below covers.

### 1. Synchronised output (DEC 2026)

- Ghostty: the renderer skips any frame while the mode is set (`src/renderer/generic.zig:1414-1419`). The IO thread
  resets it after `sync_reset_ms = 1000` (`src/termio/Thread.zig:38`, `:378-388`). A resize turns the mode off
  (`src/terminal/Terminal.zig:4116`).
- libghostty-vt: the mode is reported as a render hold, only on a real change (`src/terminal/stream_terminal.zig:1974-
  1983`), and the handler's `resize` and full reset end the hold through the same callback (`:511-516`, `:725-729`).
- perch-native: `on_render_hold` captures the finished frame when the hold starts and `frame()` keeps it until the end
  mark or `MAX_HOLD = 1000 ms` (`crates/perch-native/src/terminal/vt.rs:35`, `:464-474`, `:1063-1090`). A wake-up
  timer redraws at the deadline (`view.rs:1040-1049`). Same contract and timeout as Ghostty.
- Checked: I suspected a resize could leave the view's hold set. It does not, because libghostty's handler reports it.
  The guard test `vt::tests::a_resize_ends_a_held_block_at_once_as_in_ghostty` keeps it that way across pin bumps.

### 2. Resize

- Ghostty: resizes are coalesced for 25 ms (`src/termio/Thread.zig:28-34`, `:390-406`). Then `Termio.resize` resizes
  the PTY first (ioctl, so the kernel sends SIGWINCH) and the grid second, under the renderer lock
  (`src/termio/Termio.zig:516-553`). Bytes the program wrote before the ioctl that are still in the kernel buffer are
  parsed at the new size. That window is inherent to every emulator.
- Cell metrics: Ghostty and perch-native both floor `available / cell` (`crates/perch-native/src/terminal/layout.rs:107`,
  `:124`, with an epsilon).
- perch-native: a view never resizes its own grid while attached. It resizes only at the core's in-band size marker
  `ESC[8;rows;colst`, in order with the bytes (`view.rs:903-917`, `:960-972`; `attach.rs:478-528`). Only the
  resize-lease holder sends `Resize`, once per changed fit (`view.rs:2100-2106`). Layout passes coalesce it, like the
  web's per-animation-frame rule (`packages/web/src/xtermSetup.ts:776-787`). There is no 25 ms timer.
- Core: `resized()` sends the marker to every viewer, its own replay screen included, after the PTY accepted the size
  (`crates/perch-core/src/terminal.rs:771-784`, `:1184-1192`, `:1248-1286`). For a daemon PTY that is when perchd's
  reply arrives. perchd resizes the PTY and its own screen under the session lock (`crates/perchd/src/server.rs:823-
  845`).
- Can the PTY, perchd's screen and the view's grid disagree? Only between the ioctl and the marker. I measured that
  gap against a real perchd: a shell printing `stty size` in a loop, resized 20 times. No old-size line arrived after
  the point where the core would send its marker, and no new-size line arrived before it (0/20 both ways). The reply
  travels on the same socket behind the data frames, and `route` delivers in order (`crates/perchd/src/client.rs:480-
  500`). A reorder remains possible in principle if the core's reader thread lags its sink queue. Not proven, not
  changed.
- A program could print `ESC[8;r;ct` itself, and the view would take it as a marker. Claude Code does not. Noted
  only.

### 3. Dirty tracking and partial redraw

- Ghostty's render state keeps row dirty flags until `clean`, and does a full rebuild on any screen or terminal dirty
  flag, a dimension change, a viewport pin move or an overscan change (`src/terminal/render.zig:552-601`, `:765-838`,
  `:948-962`).
- perch-native reuses a row only when the state is not `FULL` dirty, the row is not dirty, there is no selection, and
  nothing invalidated the cache (resize, theme, scroll) (`vt.rs:1096-1140`). Scroll-region moves and erase-in-display
  set page or screen dirty and therefore force a rebuild.
- Checked: on the recorded stream, the drawn (row-cached) frame equals a full reread after every 64- and 1024-byte
  piece. The new window test fails when one clean row is reused wrongly (mutation tried, then reverted).
- Viewport: Ghostty's default `scroll-to-bottom = keystroke` leaves the viewport where it is while output arrives
  (`src/config/Config.zig:934-946`). perch-native does the same: typing scrolls to the bottom (`view.rs:1068`), output
  does not.

### 4. Replay and attach

- The core's repaint starts with the size marker, then perchd's `restore_bytes` (`crates/perch-core/src/terminal.rs:
  104-126`, `agent_runtime.rs:2001-2009`). The view applies the marker before the reset and the repaint
  (`view.rs:800-826`), so the replayed screen is the live grid's size before any live byte.
- Checked: on the recorded stream, the view attached at 19 points in the stream and then fed the rest live ends with
  the same visible cells and the same 182 scrollback rows as the reference.

### 5. Reflow and the scrollback/active boundary

- Both sides run the same pinned Ghostty with the one Perch patch (`crates/ghostty-sys/patches/reflow-drops-erase-
  background.patch`). Reflow is identical by construction. On the recorded stream the scrollback matched row for row,
  across eight width and height changes.

## Reproduction and tests (committed)

- `crates/perch-native/tests/terminal_render.rs` `a_claude_like_stream_draws_as_libghostty_does`: a generated stream
  shaped like the recording. It has a live region redrawn with cursor-up and erase-line, in and out of 2026 blocks, a
  block erased in its background colour, committed lines above, and four resizes, each followed by Claude Code's
  SIGWINCH repaint. The stream goes through the real `TerminalView` (fake core channels, offscreen GPUI), with a frame
  drawn after every piece. The visible cells are compared with plain libghostty. The test runs three times more,
  attaching part-way from perchd's repaint.
- `vt::tests::a_resize_ends_a_held_block_at_once_as_in_ghostty` (above).
- Not committed: the recorded stream itself. It holds the owner's status line (plan, usage, paths). The recorder and
  the stream are in this session's scratchpad. Re-record with `record.py` if needed.
- No real-core window test was added. The core's role is the marker and the repaint, and both were exercised (perchd's
  `Screen` repaint in the window test, marker ordering against a real perchd in the experiment above). A full core
  child would add no other code path that draws.

## What to decide (no rendering fix is warranted)

Every PTY resize makes Claude Code repaint over a reflowed screen, and the repaint leaves duplicates and cut blocks in
scrollback. That happens in Ghostty too. Perch resizes a shared PTY in situations Ghostty never meets:

1. Two Perch windows of different widths. The window that becomes active takes the size (`view.rs:1959-1977`,
   commit 524d76f8), so every focus switch resizes the PTY and Claude Code repaints. The 2/3-width screen in `2b` is
   this view drawing a PTY sized by a narrower pane elsewhere: the grid is narrower than the pane, and the scrollbar
   sits at the pane's edge.
2. Sidebar or drawer width changes, and a phone taking the size, in the same way.

Options for the owner, smallest first:

- (a) Coalesce the view's `Resize` for about 25 ms, as Ghostty does. This only reduces repaints during drags.
- (b) Do not move the size on window activation. Move it when a window is typed into (or on explicit Take control),
  so glancing at another window does not resize the agent.
- (c) tmux-style smallest common size across attached local windows. No ping-pong, at the cost of unused width.

(b) or (c) changes an approved behaviour (`docs/DECISIONS.md`), so it is the owner's call.
