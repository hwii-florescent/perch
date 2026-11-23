# Task 11 report: freeze at 23:08-23:10 and slow sidebar clicks

Branch `nm/responsiveness` (worktree `~/.perch/worktrees/perch/read-and-execute-users-hwiii-github-perch-plans-13`),
rebased on main `b9f70e22`. Not pushed.

## 1. Freeze: system load, not a Perch hang

perch-native pid 60019 never hung, and it was quit normally (not force quit, no crash).

- Its main thread (`60019:4fc7592`) handled events throughout the window: a paste at 23:08:13.474, services at
  23:09:17, state restoration at 23:09:18 and 23:10:15, and text-input cursor activation at 23:10:12 and 23:10:18.
- It ended with an ordinary Quit: `23:10:20.635 [AppKit:Application] terminate:` → `replyToApplicationShouldTerminate:YES`
  → `23:10:20.743 Termination complete. Exiting without sudden termination.` A force quit is a SIGKILL that logs none of this.
- Nothing points to a hang. There are no `.ips`, spindump, hang or ExcUserFault reports for perch-native after 19:55,
  and WindowServer logged no unresponsive-app event between 23:06 and 23:11. The only JetsamEvent is at 22:49:22,
  20 minutes earlier.
- System load from 23:06 to 23:11 (`/usr/bin/log`, distinct pids): 688 clang, 275 ld, 55 cargo and 32 xcodebuild
  processes. The spike was at 23:09-23:10, with 261 and then 423 clang lines a minute. There were also 643 `security`
  processes: `security dump-keychain`, about 2.6 a second and still running now. Their parent is `ccstatusline`, the
  Claude Code status line, which runs under every Claude session. Thermal pressure rose 0 → 1 (Moderate) at 23:10:26.
- Verdict: heavy concurrent builds (Xcode/iOS plus cargo) and the status line's keychain dumps made the machine
  sluggish, and the person quit and relaunched Perch (pid 64211 at 23:10:22). It cannot be ruled out that frames
  lagged while the main thread stayed alive, but there is no evidence for that.
- Suggested, outside Perch: `ccstatusline` spawns `security dump-keychain` about 2.6 times a second. Worth configuring away.

## 2. Sidebar clicks: cause and fix

Measured with `crates/perch-native/tests/sidebar_click_window.rs` (release, headless, real stock screens, 5 sessions,
median of 14 clicks, timed from the press to the switched tab drawn). Before the fix a sidebar click took 58 ms and a
strip click 33 ms. After the fix the sidebar takes 36.4 ms and the strip 36.7 ms.

There were two causes, both from the row's reorder drag (`overview.tsx` `SessionRow` `onPointerDown` → `beginReorderDrag`).
The strip's press has no such drag.

1. `crates/perch-native/mods-runtime/react/renderer.mjs` `settle()` (was line 244): when the source added or removed a
   listener on window or document, the runtime described the whole tree again. `beginSlideDrag` adds five window
   listeners on the press and removes them on the release, so each cost a full sidebar describe (11-12 ms each at
   5 sessions, more with a long list). Only `document_events` reads those listeners, so now only that field is
   updated (`documentEvents` in `describe.mjs`).
2. `crates/perch-native/src/workspace.rs` `pointer.follow` / `forward_pointer`: the window published the pointer at
   the press, and published the release before the click ran. Each publish re-rendered the sidebar (`drag` part).
   Now nothing is forwarded until the press moves 5 px (`FOLLOW_SLOP`, the web's `DRAG_START_PX`, below which the web
   drag ignores the pointer). A press released before that ends with a deferred flush, so the click's selection and
   the end of the drag share one re-render. Drags that do move are unchanged.

There is no double-click wait, hold timer or core round trip on either path. `session.open` and `tab.select` both
end in `Sidebar::open`.

Commits:
- `c2228682` fix(native): a screen's window listeners no longer re-describe its whole tree
- `f6da6b72` fix(native): a click on a sidebar row is as fast as one on the strip

## Checks

- `sidebar_click_window` (new, release): passes. Sidebar median ≤ strip + 8 ms, and the tab is shown without
  advancing the test clock.
- Pass: `mods_sidebar_actions` (one assertion updated: a 2 px move during a press is no longer forwarded),
  `tab_order_window`, `mods_sidebar_window`, `mods_sidebar`, `mods_responsive`, `cargo test -p perch-native --lib`
  (328 passed), `npm run test:mods-runtime` (0 fail), `cargo fmt --check`.
- Clippy: no new warnings. The three it reports are in test files this change does not touch.
- Fail on main and on this branch alike, so not caused by this change: `mods_view_change` ("unfold all" 53-55 ms,
  over the 50 ms budget) and `screen_engine_measure:225` ("every session has a row").
- `tab_order_window` failed its 4 ms per-move timing once during a heavy concurrent build. Two re-runs passed at 1.8 ms.

## Notes and open questions

- The task asked for a real core child. The test runs without a core, as the other window tests do, because neither
  click path waits on the core (`Command::View` is fire-and-forget).
- With 12 open tabs, the strip probe for `tab:s3` reported a centre at x=176, inside the sidebar. A strip tab that
  overflows may be drawn or hit-tested under the sidebar. Not investigated.
- `npm run build:mods-runtime` rewrites the whole minified `runtime.mjs` (a large diff), because the new export renames
  identifiers. Main's bundle rebuilds byte for byte, so the bundle is reproducible.
