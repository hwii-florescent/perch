# Audit: Perch's use of libghostty-vt, against OpenCode (Rune) and herdr

Date: 2026-11-30. Perch at `d3ca2dc9` (worktree `ghostty-vt-audit-vs-rune-herdr`), Ghostty pin `291fd05` (2026-10-14).
References: Rune `b4d1f0b` (Ghostty `83fb956`, 2026-10-27), herdr main `f166966` (Ghostty `291fd05`, the same pin as Perch).

## Verdict

Perch uses libghostty-vt soundly. Every handle is freed once and in the right order. Replies to terminal queries come from one view only, and a repaint never re-answers old queries. Perch also does things neither reference does: it clamps the grid size, mutes replies during a replay, and keeps a byte-exact repaint with its own correctness check.

The real problems are small:

- Grapheme clustering is set as the current mode, not as the reset default, so any program's full reset (`ESC c`) turns it off in every Perch emulator. Confirmed by a probe.
- OSC 8 links are lost on every repaint, because of a formatter bug at Perch's pin that upstream fixed the next day. Confirmed by a probe.
- The pin lacks a few upstream fixes for code Perch calls on every attach. One of them is a buffer overrun in the snapshot encoder.

The main costs are three full emulators per terminal (about 30 MiB for a busy one) and a line cap on scrollback that slows parsing by about 25% at narrow widths.

## Findings, most severe first

### 1. A full reset turns grapheme clustering off for the rest of the session

- **Severity:** confirmed bug.
- **Evidence:** Perch sets mode 2027 as the current value only:
  - `crates/perchd/src/screen.rs:992`: `term.set_mode_bit(2027, true)` (`GHOSTTY_TERMINAL_OPT_MODE`, `screen.rs:178-184`).
  - `crates/perch-native/src/terminal/vt.rs:597-604`: `set(g::GHOSTTY_TERMINAL_OPT_MODE, &clustering ...)`.

  The header says `OPT_MODE` "does not change the value restored by a reset (RIS or DECSTR)", and that `OPT_MODE_DEFAULT` "updates both the current value and the value restored by a terminal reset" (`include/ghostty/vt/terminal.h:2308-2330`). Both references use the default:
  - herdr, `src/vt.rs:733-734`: `ghostty_terminal_set(term, GHOSTTY_TERMINAL_OPT_MODE_DEFAULT, &cluster ...)`.
  - Rune, `crates/terminal/src/core.rs:309-322`: sets both `OPT_MODE_DEFAULT` and `OPT_MODE` for 2027 and for cursor blink.
- **Why it matters:** `reset`, `tput reset` and some TUIs send RIS. After one, every Perch emulator (perchd's, the core's and the native view's) goes back to legacy widths. Emoji with VS16 and ZWJ sequences become one cell where they were two before. The terminal then behaves differently from a fresh session, from Ghostty and from both references. The emulators stay in agreement with each other, because the repaint itself starts with `ESC c` and the view's copy resets in the same way. So this is a behaviour regression, not a desync.
- **Smallest fix:** set `GHOSTTY_TERMINAL_OPT_MODE_DEFAULT` in both places. It sets the current value as well. Change perchd and the native view in the same release. Once 2027 is the default, the formatter stops writing `?2027h` into the repaint. A view that still uses `OPT_MODE` would then lose the mode after the repaint's `ESC c`, and its widths would differ from a newer daemon's.
- **Proof:** `probe_ris_and_grapheme_clustering` printed `mode 2027 / emoji width: before RIS (true, 2), after RIS (false, 1)`.

### 2. OSC 8 hyperlinks do not survive a repaint

- **Severity:** confirmed bug.
- **Evidence:** the repaint asks the formatter only for the cursor's hyperlink (`screen.rs:345`, `hyperlink: extra.screen_state`). At `291fd05`, VT output carries no hyperlinks of cells. Upstream `510b253db` (2026-10-15), "formatter: emit the hyperlinks of cells in VT output", says: "VT output only emitted the cursor's hyperlink ... not the hyperlinks of text on the screen, so replaying it lost them."
- **Why it matters:** after a reattach, a reopened view or an app restart, every OSC 8 link on screen and in history turns into plain text. That includes links from `ls --hyperlink`, from agents' file links and from `gh`. The native view's link click (`links.rs:501-506`, `ghostty_grid_ref_hyperlink_uri`) then finds nothing. Live output still works.
- **Smallest fix:** add `510b253db` as a patch in `crates/ghostty-sys/patches/`, or bump the pin (see finding 4).
- **Proof:** `probe_hyperlinks_across_a_repaint` printed `source text "see docs here"; repaint carries the OSC 8 link: false`. `git format-patch -1 510b253db | git apply --check` against the pin succeeds.

### 3. The snapshot encoder at the pin can write past its buffer, and Perch encodes a snapshot on every repaint

- **Severity:** likely bug (memory safety). Not reproduced here.
- **Evidence:** `Term::duplicate` (`screen.rs:204-225`) calls `ghostty_snapshot_encode_alloc` on every repaint. Repaints happen on every perchd attach (`server.rs:1537-1542`) and every time the core's `TerminalReplay::text` runs (`crates/perch-core/src/terminal.rs:117-121`). Upstream `8f78fe4c1` (2026-10-20), "snapshot/grid: fix corrupt metadata panic", says a vector store in `encodeNarrowStep` compiled as a 16-byte `vmovdqu`, "overrunning the writer buffer by up to 12 bytes whenever the last vector step landed at the buffer's end". Rune's pin `83fb956` has the fix. herdr shares Perch's pin, but herdr does not call the snapshot API.
- **Why it matters:** Ghostty's debug allocator caught this as a panic. In Perch's ReleaseFast build there is no such allocator, so an overrun silently corrupts the heap of perchd or the core. The commit names an x86_64 instruction, and Perch ships x86_64 builds. Whether arm64 code generation overruns too was not checked.
- **Smallest fix:** add `8f78fe4c1` as a patch. It applies cleanly to the pin.
- **Proof:** not run. This machine is arm64, and the overrun depends on how the encoder's last vector step lands, which I did not check in the generated code. `git apply --check` of `8f78fe4c1` against the pin succeeds.

### 4. The pin is six weeks old and lacks fixes for code Perch uses

- **Severity:** likely bug (taken together).
- **Evidence:** Perch and herdr both pin `291fd05` (herdr: `git ls-tree HEAD vendor/ghostty` gives `291fd050b`). Rune pins `83fb956` (`crates/terminal/build_support.rs:11`), which is 60 commits to `src/terminal` and `include` later. Besides findings 2 and 3, these fixes touch paths Perch calls:
  - `152bdbc68` and `bd1c9cc8c` (2026-10-15/16): the formatter restores blank cells and erased backgrounds in VT output, and keeps trailing blank rows. This is exactly what `Term::plan_rows` and the part-by-part printing (`screen.rs:33-55` and the plan code) work around.
  - `e07a6f0eb`: continuations must restart at C1 introducers. Perch exports continuations into every repaint (`screen.rs:228-241`, `1211`).
  - `e257bb45e`: keep the cursor style and hyperlink valid after `scrollClear` prunes. The native view sends `ESC[3J` itself (`view.rs:2623`).
  - `a6a1a4664`: mark pins on erased history rows as garbage. Perch tracks a pin per failed command (`vt.rs:352-393`).
  - `84983d060`: cap the rows computed by `Capacity.adjust`.
  - `82df0be2c` and `53fb05c6e`: CHA/VPA/HPR/VPR origin handling, and CUB/BS stopping at the left margin.
  - Kitty fixes: `75a7606c3`, `3079a4396` and `9cac2bd0c`.
  - After Rune's pin, up to the local `origin/main` `cf3a8a659` (2026-11-12): resize fixes (`321a32a42`, `1b8b3f55b`, `5ce2325ec`, `8ad3f607f`) and `d0addb9cd` (see finding 5).
- **Why it matters:** each of these fixes a real terminal behaviour on a path Perch takes. The formatter fixes would also let Perch delete a large part of its own repaint code.
- **Smallest fix:** a full bump is not small. Anything after 2026-10-20 needs Zig 0.17 (`bfbc8951c` and the treewide migration), while Perch's build checks for 0.16. The 1.0 C ABI freeze (2026-11-04 to 06) changes structs and calls Perch uses: `9e0d83cee` drops the `size` field from GridRef and Selection (`screen.rs:251-254`, `268-273`), `49fbdafd1` makes formatter options keyed (`screen.rs:328-352`), and `12206bfb8` removes the selection format functions (`select.rs:357`). The cheap path is to carry patches on `291fd05`. These apply cleanly to the pin, each checked with `git apply --check`: `510b253db`, `8f78fe4c1`, `e07a6f0eb`, `e257bb45e`, `84983d060` and `bd1c9cc8c`. `510b253db`, `152bdbc68` and `bd1c9cc8c` apply together in that order. `152bdbc68` alone and `a6a1a4664` do not apply as they are.
- **Proof:** `git log 291fd050b..83fb95624b -- src/terminal include` and the `git apply --check` runs above, against my worktree's submodule. I did not build or test with the patches applied.

### 5. The scrollback line cap slows parsing by about 25% at narrow widths

- **Severity:** performance risk.
- **Evidence:** all three Perch copies set both caps: `screen.rs:101-102` and `984-985`, and `vt.rs:29-30` and `622-629`. herdr does the same (`src/vt.rs:722-724`, `774-775`). Rune sets the byte cap only (`core.rs:298-307`): "A line cap makes Ghostty free and zero a page each time the oldest one ages out, which was 59% of feeding plain output". Upstream later fixed the cause in `d0addb9cd` (2026-11-09), "keep the pruned page's memory when grow prunes by lines": "When a line limit was hit, we would fully decommit the backing memory".
- **Measured at Perch's pin** (one terminal, scrollback already full, 200 MB of plain lines):
  - At 80 columns, where the 10,000-line cap binds before 10 MiB, both caps parse at 1070–1170 MB/s and the byte cap alone at 1436–1496 MB/s. That is 6 interleaved runs of a C bench linked to Perch's own `libghostty-vt.a`; the Rust probe gave 1125 against 1521 MB/s.
  - At 120 columns the byte cap binds first, and there is no difference (1771 against 1786 MB/s, both keeping 9831 rows).
  - At Rune's pin the same bench was too noisy to read (load average 11), so I cannot confirm the 59%.
- **Why it matters:** each byte a program prints is parsed by up to three Perch emulators (finding 6), so the cost applies three times at 80 columns. The absolute rates are still far above what a PTY produces, so this is CPU and battery, not visible lag.
- **Smallest fix:** keep the line cap where it is a user setting (the native view's `set_scrollback_lines`, `vt.rs:676-685`). Drop it in perchd's and the core's `Screen`, setting only a byte cap there, as Rune does. The trade-off: at 80 columns, history grows from about 9,900 to about 14,600 rows, and memory per copy grows from about 6.6 to 10 MiB. The alternative is a pin that contains `d0addb9cd`.
- **Proof:** `probe_feed_throughput_by_scrollback_cap`, and `bench.c` (command below).

### 6. Three full emulators and a 4 MiB byte tail per terminal

- **Severity:** performance or memory risk.
- **Evidence:** the copies Perch keeps for one terminal:
  - perchd keeps one `Screen` per session (`server.rs:574`, `1162`).
  - The core keeps a `TerminalReplay` per agent runtime and per workspace terminal (`agent_runtime.rs:1303`, `workspace_terminals.rs:248`). Each holds a full `Screen` plus a byte tail of up to `MAX_TERMINAL_REPLAY_BYTES`, which is 4 MiB (`terminal.rs:29`, `40-47`, `88-104`).
  - The core also keeps a `Screen::without_scrollback` for titles (`agent_title.rs:221`).
  - The native view keeps a `Vt` with the same caps and a 128 MiB kitty image store (`graphics.rs:21`, `vt.rs:631-635`).

  Measured RSS per full `Screen` was 6.6 MiB at 80 columns, 9.6 MiB at 120 and 9.8 MiB at 200. A busy 120-column agent terminal shown natively therefore holds about 10 (perchd) + 14 (core) + 10 (view) = 34 MiB, plus images. herdr and Rune each keep one emulator per pane.
- **Why it matters:** when perchd and the core run on the same computer, the core's copy duplicates perchd's. It also parses every byte a second time, under the runtime's replay mutex. Ten busy agents cost about 240 MiB in the core and perchd alone.
- **Smallest fix:** the core's copy exists so views can open without asking perchd (`screen.rs:74-93`). The cheap step is to give the core's `Screen` a smaller byte cap than perchd's: views opened from the core rarely need 10 MiB of history, and the repaint is capped at 4 MiB anyway. The larger step is to have the core ask perchd for the repaint when it opens a view of a perchd-backed terminal, and drop its own `Screen`.
- **Proof:** `probe_memory_per_full_screen`. The total per terminal is computed from the code, not measured in a running app.

### 7. A repaint is built while holding the session lock

- **Severity:** performance risk, small.
- **Evidence:** `attach` builds the repaint under `inner` (`server.rs:1537-1542`), and `pump_output` needs the same lock for every chunk (`server.rs:1360`). A repaint costs:
  - a snapshot encode and decode (`screen.rs:1139`);
  - a read of every cell in history (`plan_rows`);
  - up to 7 history formats (`screen.rs:1216-1227`);
  - a replay into a fresh emulator to check the result (`replays_as`, `1260-1298`);
  - and, when that check fails, the same work again with one line per row (`1128-1130`).

  The core's `TerminalReplay::text` does the same under its replay mutex, which also blocks the runtime's output callback (`agent_runtime.rs:1312`).
- **Why it matters:** the session's output stops while a repaint is built. Measured: 32–36 ms in release (65–72 ms in debug) for a full 120×40 or 200×60 screen with 5,600–9,800 styled history rows. That is under 0.1 s and below `LOCK_WAIT` (5 s). It doubles on the fallback path and grows with the number of clients attaching at once.
- **Smallest fix:** take `duplicate()`, `continuation()` and `held` under the lock, then release it and build the repaint from the copy. All the work after `duplicate()` already reads only the copy, except the continuation and `held` (`screen.rs:1211-1212`).
- **Proof:** `probe_repaint_cost_of_a_full_screen`, debug and `--release`.

### 8. Nobody answers a program's queries while no view is attached

- **Severity:** harmless divergence (by design).
- **Evidence:** perchd's and the core's `Screen` register no effects, so they never write replies. Only the native view sets `WRITE_PTY` (`vt.rs:613-614`). Among views, only the one that holds input and resize answers, or the resize holder when typing is shared (`view.rs:1098-1109`). So two emulators never answer the same query, which is correct. It also means:
  - With no view attached, DA1, DSR, DECRQM, the kitty keyboard query (`CSI ? u`) and the OSC 10/11/12 colour queries go unanswered. This covers a sub-session started in the background and a session whose window is closed. Programs that probe at startup wait for their own timeout before falling back.
  - With `DEVICE_ATTRIBUTES` and `XTVERSION` unset, DA uses Ghostty's built-in attributes and XTVERSION gets no reply (`src/terminal/c/terminal.zig:657-697`).
  - Rune answers from its `VtCore` (`core.rs:24-42`), which exists whenever its pane does.
- **Why it matters:** a sub-session's agent starts a little slower, or falls back to legacy keyboard handling, if it probes the terminal while nobody watches.
- **Smallest fix:** none needed now. If it bites, perchd could answer the few stateless queries (DA1, DSR 5/6) while no client holds input. The daemon's `Screen` already knows the cursor position.
- **Proof:** read from code, not run live. The existing test `queries_are_answered_live_and_not_during_a_replay` (`vt.rs:2325-2339`) shows the view's side.

### 9. Smaller divergences

- **Severity:** harmless divergence.
- **Frame read:** dirty rows are reused (`vt.rs:1106-1145`), as in Rune's row cache. But `read_cell` allocates a `Vec<u32>` for every non-empty cell it reads (`vt.rs:1292-1299`), as herdr does (`src/vt.rs:1918-1920`). A reused per-`Vt` buffer would remove one allocation per changed cell. This is a nit.
- **Render hold:** the native view uses `RENDER_HOLD` with a 1 s cap (`vt.rs:464-474`, `1064-1081`), as herdr does. Unlike herdr (`src/vt.rs:204-209`), it does not record whether the captured frame was the alternate screen. I found nothing in Perch that needs that.
- **Notifications and bell:** OSC 9, 777 and 99 notifications and the bell are not registered anywhere (`DESKTOP_NOTIFICATION` and `BELL` are unset), so they are dropped. Rune registers the bell. Perch's own attention detection covers the use.
- **Paste:** `ghostty_paste_encode` (`vt.rs:976-1019`) neutralises control bytes. Rune also calls `ghostty_paste_is_safe` (`input.rs`) to warn before an unsafe paste.

## Where Perch is better

- **Replay muting:** replies and clipboard writes are dropped while a repaint is fed (`vt.rs:763-766`, `view.rs:1058`), so a reattach never re-answers old queries or re-sets the clipboard. Neither reference does this: `grep replay` finds nothing in herdr's `src/vt.rs` or Rune's `crates/terminal/src`.
- **Size clamp:** grid size is clamped to 1000×1000 for the daemon and the core (`screen.rs:109-118`), so neither a client nor `CSI 8 t` can allocate an unbounded grid. Rune only clamps to at least 1. The 1000 to 1 column narrowing (upstream fix `84983d060`) did not misbehave at the pin: `probe_narrowing_a_wide_screen` printed `15410 scrollback rows, cursor (59, 0)`.
- **Clipboard:** OSC 52 is write-only, with a 1 MiB cap and no read callback (`vt.rs:411-462`, `615-621`), the same as herdr. The title report (`CSI 21 t`) is left at its secure default, off.
- **Repaint:** the repaint verifies itself by replaying the result (`replays_as`), carries both screens' kitty keyboard stacks and an unfinished sequence, and holds back split UTF-8 (`screen.rs:1002-1014`). Neither reference restores a screen across a restart.
- **Freeing:** every handle is freed exactly once and in a safe order:
  - `Term` frees in `Drop` (`screen.rs:123-129`), including snapshot copies and the scratch terminals of `replays_as`.
  - Formatter, snapshot and continuation buffers go back through `ghostty_free` (`screen.rs:221`, `238`, `364-372`).
  - The native `Drop` frees the search, the gesture and the tracked refs before the terminal, and the render state last (`vt.rs:1486-1507`), the same order as herdr (`src/vt.rs:2085-2105`).
  - perchd drops a session's screen if handling output panics (`server.rs:1264`).
- **Build:** the build checks the Zig version with a clear message, applies patches to a copy of the submodule, names the target explicitly (baseline CPU, as Rune's `-Dcpu=baseline`), and builds ReleaseFast like both references (`crates/ghostty-sys/build.rs:57-71`, `75-90`, `167-169`).

## Build flags

All three build `-Demit-lib-vt -Demit-xcframework=false -Doptimize=ReleaseFast` with an explicit `-Dtarget`. Rune also passes `-Dcpu=baseline`, `-Dsimd=true` (false for wasm), `-Dapp-runtime=none`, `-Demit-themes=false` and a version string (`crates/terminal/build.rs:216-228`). Perch and herdr pass no `-Dsimd`. I could not confirm Ghostty's default for it, because a local hook blocks reading `src/build/Config.zig`. Rune passing `true` explicitly suggests the default is the same.

## The reflow patch

`reflow-drops-erase-background.patch` is not upstream as of `cf3a8a659`. It applies cleanly to `83fb956` (`patch --dry-run`). I did not compile it there.

## Probes and commands

My worktree only. Nothing is committed and nothing in the main checkout was changed except this report.

- **Submodule:** initialised in the worktree from the local checkout: `git -c protocol.file.allow=always -c url./Users/hwiii/Github/perch/third_party/ghostty.insteadOf=https://github.com/ghostty-org/ghostty submodule update --init third_party/ghostty`.
- **Probe file:** `/Users/hwiii/.perch/worktrees/perch/ghostty-vt-audit-vs-rune-herdr/crates/perchd/tests/ghostty_audit_probes.rs`. Run it with `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig cargo test -p perchd --test ghostty_audit_probes -- --ignored --nocapture --test-threads=1`, adding `--release` for the repaint timing. Output:
  - `mode 2027 / emoji width: before RIS (true, 2), after RIS (false, 1)`
  - `80 cols, lines 10_000 + bytes 10 MiB (Perch): 1125 MB/s, 9894 scrollback rows kept`, against `80 cols, bytes 10 MiB only (Rune): 1521 MB/s, 14622 scrollback rows kept`. At 120 columns: 1771 against 1786 MB/s, 9831 rows each.
  - `80 columns: ... about 6.6 MiB RSS per full Screen`, `120 columns: ... 9.6 MiB`, `200 columns: ... 9.8 MiB`
  - `120x40, 9813 history rows: repaint 1019 KiB in 35.7ms` and `200x60, 5659 history rows: repaint 815 KiB in 31.7ms` (release)
  - `repaint carries the OSC 8 link: false`
  - `narrowed 1000 -> 1 columns: 15410 scrollback rows, cursor (59, 0)`
- **C bench:** `/private/tmp/claude-501/-Users-hwiii--perch-worktrees-perch-ghostty-vt-audit-vs-rune-herdr/e7ac9cff-7383-4547-a7c5-1a97407225ad/scratchpad/bench/bench.c`, linked to Perch's built `libghostty-vt.a` and to `83fb956` built with Zig 0.17.1 in the same scratchpad. Numbers are in finding 5.

## What I could not verify

- Whether the snapshot overrun (finding 3) happens on arm64, or in Perch's x86_64 build.
- Rune's 59% line-cap cost at its own pin. My runs there were too noisy.
- Ghostty's SIMD default (a local hook blocked reading the build config).
- That the cherry-picked fixes build and pass Perch's suites. I only checked that they apply.
- How long programs actually wait for unanswered queries with no view attached. Not run live, because no real agent turns were allowed.
- Memory per terminal in a running app. It is computed from per-`Screen` measurements.
- herdr's server-side emulator count. I read only its `src/vt.rs` and `crates/ghostty-sys`.
