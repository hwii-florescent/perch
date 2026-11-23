# Native client performance audit

2026-11-16, Mac16,8 (M4 Pro, 3024×1964 at 120 Hz), macOS 27.2, release builds. Branch `nm/perf-audit` from
`feat/native-mods` (`bffe12a3`). Nothing is fixed yet; this is measurement only. Load averages are given with each
number: the machine ran parallel builds at a load of 5 to 30.

## The short answer

At rest the native client is already cheaper than the Tauri app: about 1.3% CPU and 125 wakeups a second. The Tauri
app uses 7.5 to 11.7% CPU and 240 to 280 wakeups a second, counting its WebKit helpers. The lag and the RAM have
three causes:

1. **The mod runtime leaks.** The shared QuickJS heap keeps what scheduled JS tasks allocate. In 14 minutes of use
   it reaches its 256 MB cap. After that Settings and Files fail to load, and the sidebar, tab strip and status
   bar cannot reload. The owner's app grew from 96 to 377 MB of malloc in 9 minutes.
2. **Every view change costs about 190 ms of JavaScript on the main thread.** Switching a tab, opening a session
   or a file, closing a tab, Show terminals and unfolding all block the main thread for 180 to 290 ms. A tab
   switch takes this long even with an empty sidebar, so the cost is the mounted mods re-rendering, not the
   sidebar's rows.
3. **GPUI keeps up to about 145 MB of per-frame GPU buffers**, and while the window is visible it wakes the main
   thread on every vsync (120 a second) with nothing to draw.

## Ranked costs

Owner abbreviations: **SE** is the screen-engine session (decc52eb: describe, CSS, runtime). **Lead** marks a GPUI
(`gpui-pre*`) patch, which needs the lead's decision. **Native** is perch-native host code.

| # | What | How much | Cause (evidence) | Proposed fix | Owner |
| --- | --- | --- | --- | --- | --- |
| 1 | QuickJS heap leak | Idle with no actions: +149 MB live malloc in 150 s (offscreen). Churn: the 256 MB runtime cap is reached at 14 min, and then `mod settings/files did not load` (127 failures in 12 min). Owner's app: malloc 96 → 377 MB in 9 min, footprint 216 → 507 MB. | Allocation stacks, diffed at idle: 99% of the growth is JS objects, closures and proxies made inside `gpui_shell` scheduler tasks (`scheduler::resume` → `Function::call`), created at fixed rates (62,675 of each kind in 150 s, about 420 a second). QuickJS GC does run (threshold 1.5× the heap), so these objects stay reachable from some root. | Find the retaining root. Candidates: the timer/task path in `host.js` (`setTimeout` → `cx.timer.after`, `TIMERS.all`) and the Rust timer handles; a per-tick cache in describe/`refresh()`. Then add a regression test that idles a mounted window for 60 s and bounds the JS heap growth. | SE |
| 2 | Main-thread blocks on view changes | Main-thread block, quiet machine (load 5 to 10), p50 / worst: tab switch 187 / 213 ms; session open 272 / 329; unfold all projects 269 / 277 (fold 47); Show terminals 247 to 265 / 289 (worst 500 under load); open a file 208 to 230 / 295; close a tab 178 / 260; Settings 101 / 255. A tab switch with an empty sidebar: 196 ms. | Samples while switching tabs: about 100 ms per switch in scheduled JS tasks (React plus describe catch-up), with 24% of that JS inside `Array.prototype.every`; about 12 ms of script `render()`; about 20 ms of GPUI draw. Every mod that reads `view` re-renders when the active tab changes. | Retained description and native CSS, as already planned in `screen-engine/report.md`. Also stop bumping `view` for mods that do not use the active tab, and profile JS per mod: the native sampler cannot see JS frames. | SE |
| 3 | GPU memory, 4 MB regions (see Fixes: not the instance-buffer pool) | 116 to 145 MB (29 buffers of 4 MB) from start-up. Owner's app: the GPU category swings between 41 and 160 MB. | `MetalRenderer::draw` allocates 4 MB instance buffers (allocation stacks). `InstanceBufferPool` keeps every buffer ever in flight at once and only clears them when the buffer size doubles. | Cap the pool's free list at 3 buffers and drop the extras on release. This is a `gpui-pre-apple` patch. It saves about 100 MB. | Lead |
| 4 | QuickJS baseline | 65 of 92 MB live malloc right after start: 17 MB parsed source and bytecode, 35 MB objects and shapes. | One copy of the React runtime bundle per mod (also in `responsive/report.md`). | Share one runtime evaluation between mods, and strip function sources from cached bytecode. | SE |
| 5 | Empty vsync callbacks while visible | 120 callbacks a second with 0 frames drawn. That is 61% of the idle main thread's busy time, about 0.6 to 1% CPU, and most of the 125 wakeups a second. | macOS `CVDisplayLink` runs for as long as the window is visible; GPUI has a demand-driven frame waker (`frame_waker`) but not on macOS. An occluded window already stops it: about 0 CPU and 5 wakeups a second. | Stop the link after a few idle vsyncs and restart it when the window is invalidated. This is a `gpui-pre-macos` patch. | Lead |
| 6 | Mod hot-reload polling on the main thread | Each mod view, 4 times a second, forever, hidden window included: a directory walk, `stat` calls and reading `mod.json`. With 3 to 5 views on screen that is 12 to 20 walks a second, and 14% of the idle main thread's busy time. | `ModView::check` (`mods.rs:817`) and `Screens::has` (`screens.rs:356`) each poll every 250 ms (`POLL`). | An FSEvents watcher (`notify`) off the main thread, or one shared poll of the user mod folder only. | Native |
| 7 | Window drawables | 67 MB of IOSurface (3 × 23 MB at 3024×1898 px) plus a 23 MB path texture. | Standard triple buffering, plus GPUI's full-window path texture. | Optional: 2 drawables (saves 23 MB); create the path texture only when paths are drawn. | Lead |
| 8 | Spinner redraws | Not measured: the fixture has no running agents. A spinner wakes its view every 100 ms for as long as it is shown. | `spin_layer` → `wake_view_after(100 ms)` (`gpui-shell materialize.rs`). This is likely part of the owner's cost with agents running. | Rotate the spinner on its own layer without notifying the script view; measure with a running agent first. | SE |
| 9 | Cursor-blink timers | 2 wakeups a second per terminal view, with 7 tabs about 13 a second, even unfocused or not blinking. | `_blink` loop in `terminal/view.rs:395`. | Run the timer only while that terminal is focused and its cursor blinks. | Native |
| 10 | Malloc fragmentation | 26 to 32% of the default zone (38 to 52 MB). | Comes with the churn from item 1. | Recheck after item 1. | SE |

Things that are already fine:

- **Frames at rest:** 0 drawn a second over 60 s with nothing changing. The GPU does nothing at rest.
- **Resize and scrolling a 20,000-line terminal:** no main-thread block over 11 ms.
- **Streaming in the visible tab** (20 lines a second): 6.8% CPU at 17 frames a second, 2.3 ms mean draw (worst
  7 ms), main thread at most 11 ms late.
- **Streaming in a background tab:** 2.0% CPU and 1 frame a second.
- **Hidden window:** 0.5% CPU, 6.8 wakeups a second, 112 MB. A hidden window never draws its mods, so its memory is
  not the shown window's.

## Fixes, 2026-11-16 (merged into feat/native-mods as `507c6326`)

The lead approved fixing items 3, 5, 6 and 9. Branch `nm/perf-fixes`. Every number below is an A/B on the
same isolated core and fixture (44 sessions, 7 tabs), measuring the branch and `feat/native-mods` without the fixes
in turn.

| Item | Change | Before | After |
| --- | --- | --- | --- |
| 5, vsync | The macOS display link pauses after 8 vsyncs that nothing wanted. The window implements GPUI's `frame_waker`, which delivers the next request and restarts the link (`gpui-pre-macos`, marked `PERCH:`). | 120 frame callbacks a second at rest (audit). | Not yet measured on a visible window: the test window stayed covered by the owner's windows. To be checked read-only on the owner's app after the lead's relaunch. Unit tests cover the pause and resume logic. |
| 6, mod polling | The app's mod host (`ModHost::watched`) reloads on file-system events (`notify`/FSEvents) and does nothing while no file changes. Test hosts (`ModHost::new`) keep the 250 ms poll, because GPUI's test scheduler refuses wakes from another thread. | Hidden window, idle: 3.7 to 4.7 wakeups a second, 0.4 to 0.6% CPU. | 0.3 wakeups a second, 0.0 to 0.2% CPU (items 6 and 9 together, two runs each, load 14 to 25). |
| 9, blink | The cursor-blink timer runs only while a blinking cursor sits in a focused pane on screen. | Two wakeups a second per terminal view. | None when unfocused, hidden or steady. |

Regression tests: `mods_render`, where an idle watched mod looks at its files 1 time against 21 times when polling,
and an edit still reloads; `terminal_render` `blink_timer_only_while_blinking`; `display_link` unit tests. Gates:
`cargo test -p perch-native` passed (66 test binaries, no fail-fast), and `fmt` is clean. The three clippy warnings
are in tests this branch does not touch. Release `cargo build --release -p perch-native` passes.

**Item 3: the ~116 MB was the measuring harness, now fixed (`aae13887`).** It is 29 regions of 4 MB that the GPU
driver holds while the GPU is kept busy; they are not Metal resources the app allocates (an xctrace Game Memory
trace shows 43 MB of live Metal resources, mostly the two window-size textures). `HeadlessAppContext::present`
forced a GPU present every 16 ms, so the harness never let the GPU rest. The real app presents only after a draw:
an isolated shown window had 15 to 28 regions while drawing and none 10 s later, and the owner's relaunched app
(`507c6326`, 12 minutes up) has none, with a 98 MB footprint. `present` now presents only after a draw, as a
display tick does: the harness drops to 0 regions about 15 s after drawing stops, footprint 229 to 102 MB. The
earlier instance-buffer pool attribution was wrong. Owner's app at rest: 0.01 to 0.13% CPU, 0.3 to 0.4
wakeups a second, was 125 a second.

**Item 2's numbers were inflated by the harness.** `measure_offscreen` is an example, so it gets perch-native's
dev-dependencies, and with them gpui-shell's `render-test-support`: every script element is named, which costs a
selector pass per frame. The app's release build does not do this (gpui-shell features `[default, quickjs]`). On
current `feat/native-mods`, a tab switch blocks the main thread for 148 to 155 ms with naming and 67 to 76 ms
without (two runs, load 20 to 40). The harness now matches the app unless `PERCH_MEASURE_NAMES=1`. Read the item-2
latencies above as about half for the app; the screen-engine session should re-measure with the corrected harness.

**Spinner (item 8): no measurable cost.** One Haiku 4.5 turn (banner checked, no tools, 34 s) ran while the offscreen
client showed the sidebar. Main-thread work beyond the loop was 1.50% before the turn, 1.54% during and 1.52%
after. It was not confirmed that the spinner was drawn in that sidebar, so this is a weak negative.

## Measurements

### Idle cost

| State (load) | CPU | Wakeups/s | Frames drawn/s | Footprint |
| --- | --- | --- | --- | --- |
| Native, shown, 7 tabs, 44 sessions, no output (12 to 21) | 1.42% | 127 | 0 (120 vsync callbacks) | 227 MB |
| Same, one visible tab streaming (23) | 6.83% | 143 | 16.8 | 353 MB |
| Same, one background tab streaming | 2.00% | 129 | 1.0 | 354 MB |
| Same, 4 streaming (visible, tab, 2 not open) | 5.18% | 147 | 17.5 | 356 MB |
| Native, hidden window (12) | 0.50% | 6.8 | 0 | 112 MB |
| Native, occluded window (17 to 30) | 0.37% | 5.0 | 0 (no vsync) | 113 MB |
| Owner's native, release, about 44 sessions (20 to 37) | 1.29% | 125 | not measured | 292 MB |
| Owner's Tauri app plus 3 WebKit helpers (20 to 37) | 7.54% | 240 | not measured | 549 MB |
| Owner's Tauri app plus helpers, later (5) | 10.16% | 256 | not measured | 748 MB (WebContent 330 MB) |

The Tauri app's process alone is 3.9% CPU and 163 MB. The earlier comparison (Tauri at 97 to 165 MB) left out
WebContent, GPU and Networking, which Activity Monitor lists as separate processes. `billed_energy` read 0 for every
process, so energy is given as CPU and wakeups. `powermetrics` needs sudo and was not run.

### Interaction latency

The offscreen harness (`examples/measure_offscreen`) uses the same workspace, mods, core and script and presents
every 16 ms. A real window behind the owner's windows gets no vsync, so its draws could not be timed. "Block" is the
longest main-thread stall during the action. Full tables are in `scripts/perf-audit` runs: 5 repeats at load 10 to
17 and 3 repeats at load 5 to 10. The numbers agree within about 10%.

Not measured:

- **Typing:** needs real key events. Its proxy, output to frame, is in the idle table above.
- **Review:** the native client has no review screen yet.
- **The Tauri app's latency:** its window cannot be driven without input.

### RAM over time

| Run | Start | Later | Note |
| --- | --- | --- | --- |
| Offscreen, 30 min of churn (tabs, files, drawer, Settings, sidebar toggles) | 141 MB malloc | 758 MB at 15 min, then flat | Flat because the JS heap hit its cap; mods failed from then on. |
| Offscreen, idle | 186 MB live | 335 MB 150 s later | No actions at all. |
| Owner's native, read-only, relaunched at 12:21 | 96 MB malloc (12:26) | 377 MB (12:35) | GPU category 41 ↔ 160 MB throughout. |

Where a 270 MB shown window's memory goes, from allocation stacks:

| Part | Size |
| --- | --- |
| QuickJS | 65 MB |
| GPUI frame/element arenas | 7 MB |
| Terminal views | 6 MB |
| Ghostty pages | 5 MB |
| Fonts | 2 MB |
| Drawables (IOSurface) | 48 to 67 MB |
| GPU buffers and textures | 23 to 145 MB |
| Thread stacks and code | the rest |

## How it was measured

- **Harness:** an isolated core and daemon, made by `scripts/perf-audit/audit.sh`. It used scratch `HOME`,
  `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and `PERCH_SETTINGS`, and was stopped and unloaded at the end.
  - 44 plain shells. Shell 1 holds 20,000 lines of scrollback.
  - Agent-like streaming: 20 lines a second.
  - 7 tabs open, Show terminals on.
  - The test-mode window never took focus; the frontmost app was checked before and after every launch.
  - No paid agent turns.
- **Instrumentation** (commit `de14f184`):
  - `PERCH_NATIVE_PERF=1` logs each frame request (draw ms, main-thread lag behind vsync) and each test-mode step.
  - New test-mode steps: `command <name> [json]`, `sidebar <json>`, `resize WxH`.
  - The offscreen harness now drains an autorelease pool each turn. Without that, it leaks Cocoa objects of its own.
- **Tools:**
  - `proc_pid_rusage` sampler (`rusage.py`): CPU, wakeups and footprint.
  - `sample` for main-thread attribution.
  - `footprint`, `vmmap` and `heap` (read-only on the owner's PID).
  - `MallocStackLogging=lite` with `malloc_history` (isolated runs only).
  - `analyze-gaps.py` turns frame-tick gaps into main-thread blocks.

## Unrelated findings

- `Command::ShowTerminals` is never sent (`client.rs:852`). The Rust sidebar model therefore never lists plain
  terminals, and the test-mode `open` step fails for a terminal session; I used `command session.open` instead.
  The JS sidebar filters on its own, so the screen is unaffected.
- Closing a terminal's tab ends its session. The first churn run deleted 34 sessions that way. If that is intended,
  ignore this.
- About 800 short-lived URL objects a second are created on the main thread during the churn (`NSURLComponents`,
  Swift `URL`). In the real app the run loop's autorelease pool frees them, so it is a small CPU cost; I did not
  find the source.

## Unresolved questions

1. Item 1 is confirmed in the offscreen harness and is consistent with the owner's app. A visible real window could
   not be kept visible without stealing focus, because the owner's windows covered it. Should the fix's test run
   offscreen, which I recommend?
2. Items 3, 5 and 7 need `gpui-pre-apple` and `gpui-pre-macos` patches beyond herdr's set. Is that allowed?
3. Spinner cost (item 8) needs one running agent, which is a paid turn on Haiku 4.5. May I run it?
