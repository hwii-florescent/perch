**Verdict: FAIL.** Round 1's finding 3 is fixed only when the modal's result changes the shown tab right away. "New session → pick an agent" was round 1's own example, and the keyboard still goes back to the sidebar there. Two of the new tests would also pass with their fixes taken out. I ran the node suite (193 pass) but not cargo, and I changed no files. `plans/reports/review-261130-tab-navigation-p3-round-2.md` exists but is empty; I left it alone.

## Findings

**1. Important: a closing modal whose result opens a session later still hands the keyboard back to the sidebar**
- **Where:** `workspace.rs:1521-1539`.
- **Cause:** the deferred restore only checks whether the active tab changed. Three results start a session that arrives later, when the core answers:
  - the launcher's `start`: `start_session` sends `Command::Launch` (`workspace.rs:2437`);
  - the Navigator's `startAgent`: `sidebar.launch`;
  - the Navigator's `newTerminal`: `split` calls `launch_beside` and sets `pending_split` (`:4443`).
- **What happens:** when the deferred runs, the tab is unchanged, so `same` is true and the sidebar asks for the keyboard back. When the session arrives, `on_open` (`:2570-2598`) changes the tab but moves no focus. The draw-time hand-off (`:6035-6038`) is blocked because the sidebar holds. So the keyboard stays on the sidebar's New session button, and Enter typed for the agent opens the launcher again. Before this phase, the new terminal got the keyboard.
- **Also unfixed:** round 1 asked for "the active tab *and focus* did not change". Only the tab is checked, so a result that moves the keyboard within the same tab is overridden too.
- **Test gap:** in `restore_after_modal`, the `on_result` calls `sidebar.open` for a session that already exists, so the tab changes at once. Nothing tests a result that opens its session later.
- **Fix:** restore only on a dismissal (`result.is_null()`). Or also require that the result started no launch (compare `sidebar.launched()` and `pending_split` before and after `then`) and left the window focus and transfer serial unchanged. Another option: `on_open` for a launch the person started ends any hold or request, so the terminal hand-off runs. Add a rig case where `on_result` opens the session from a later task, and assert the new tab's terminal has the keyboard and `holder` is None.

**2. Medium: the "second F6 before the first is answered" test passes without its fix**
- **Where:** `workspace_keys_window.rs:300-308`.
- **Cause:** the parts are sidebar, strip, pane, status. F6 from the pending status wraps to index 0. Without the fix, F6 from nothing also goes to index 0. Both give the sidebar.
- **Fix:** from the terminal, send `focus.region.prev` twice and expect `sidebar`. Without the fix, the second one lands on the last part, `status`.

**3. Medium: `no_stops_end_the_walk` tests nothing**
- **Where:** `workspace_keys_window.rs:473-501`.
- **Cause:** after `window.blur` and `rig.draw()`, the draw-time hand-off (`workspace.rs:6040-6052`) focuses alpha's terminal again. `leave_region` then stops at its `focused_terminal().is_none()` check (`regions.rs:164-176`), so both commands do nothing.
- **Why it still passes:** the first half asserts only `!on_its_way` and `holder == None`. The second half asserts `terminal_focused`, which was already true. The test passes with the `hops` limit deleted, or with `leave_region` emptied.
- **Fix:** make the strip hold first (F6 three times from the terminal). Send the leave with `hops: 99` and, before any draw, assert `!terminal_focused()` and `!on_its_way`. Then make the strip hold again, send `hops: 0`, and assert the terminal got the keyboard.

**4. Low: a page waiting to take the keyboard counts as nowhere and is never let go**
- **Where:** `regions.rs:95-101` and `271-277`; `browser/mod.rs:1063-1066` and `778-781`.
- **Cause:** `go_region(Page)` only sets `focus_pending`, while `keyboard_page()` needs `has_focus()`.
- **What happens:** a second F6 or Shift-F6 before the next frame starts from nothing and jumps to the first or last part. `let_go_for_move` also leaves `focus_pending` set, so on the next frame the page becomes first responder while the requested screen holds too. The focus ring shows on the status bar, and the keys go to the page. This is the same race as round-1 finding 4, which was fixed for screens only.
- **Fix:** have a helper used by `current_region` and `let_go_for_move` count a visible page with `focus_pending`. `release_keyboard` already clears that flag.

**5. Low: `place_of` falls back only to `Pane(active)`**
- **Where:** `regions.rs:115`.
- **Which case:** the active tab is a browser, chat, file or review tab, and the screen is in a split pane that is not the active one (`pane-header#B`, `chat#B`, `terminal-search#B`).
- **What happens:** the screen has no place. `leave_region` returns after `screen.js` has already let go, so the keyboard ends up nowhere; that is round-1 finding 5 again for this layout. `current_region` also matches `Page` and `Pane` exactly, so F6 from a page in such a pane starts from the first part.
- **Fix:** fall back to the active tab's content part, using the same lookup as the `"pane"` branch (`:185-192`). Move that lookup into one helper and call it from both places.

**6. Low: the 2-second deadline is only checked on a draw or a key**
- **Where:** `regions.rs:317-321`, `workspace.rs:3065-3066`.
- **(a) An idle window:** a stuck request ends only on the next key press. That key reaches the root focus, not the terminal, and nothing calls `notify`. The terminal takes the keyboard only at some later draw, and keys typed until then are lost.
- **(b) A slow screen:** when a screen's render blocks the main thread for more than 2 s (a large review loading for the first time), the window drops the request before the screen's timer answers it. The F6 lands on the terminal. With frame counting alone, this case worked.
- **No test:** the deadline uses `Instant::now()`, which `advance_clock` cannot move.
- **Fix:** call `cx.notify()` when `key()`'s `watch_transfer` ends a request, or start a 2 s timer in `go_region` that runs `watch_transfer` and notifies. Consider starting the deadline only until the screen first reads the request.

**7. Nit: the restore can be lost after a second modal**
- **Where:** `workspace.rs:1533-1537`.
- **Cause:** the `else` branch clears `holder_before_modal` even when another modal is up.
- **What happens:** if a result opens a second modal through a deferred effect, dismissing that modal gives nothing back. With no modal up, clearing it does nothing anyway, because `watch_transfer` overwrites it on the next frame.
- **Fix:** drop the `else`, or clear only when `!same`.

**8. Nit: a variable name shadows another**
- **Where:** `renderer.mjs:446`.
- **Cause:** `const described = describes` hides the mount-level `described` (`:226/251`), which holds something else (the listener snapshot).
- **Fix:** rename it to `before`.

**Report items, accepted:**
- The usage popover taking the keyboard on a click (round-1 finding 8) matches the web.
- The drawer-page loop fix has no headless test; it is left to the owner's check.

## Checked and fine
- **Pending request counts as current (finding 4):** a pending request is the current part, and `key()` drops stale requests before F6 runs.
- **Page before terminal (finding 1):** the page is checked before the focused terminal in `current_region`.
- **Escape is spent (finding 2):** `discrete()` flushes sync work, so a commit that closes a menu bumps `describes`. The new node test fails without the check, because the first Escape would return `"escape"`. The sidebar's Escape handlers (`parts.tsx:64`, `hosts.tsx:86`, `overview.tsx:148`) commit only when something is open, and the modifier-hint listener (`keybinds.ts:303`) redraws only when the hints change.
- **Restore after a result that shows another tab (finding 3):** this part works. The `OpenSession` event is queued before `window.defer`, so `on_open` runs first. `restore_after_modal`'s second half fails without the fix. The deferred step runs before the next key or draw, so a quick F6 cannot race it. A second modal that the result opens directly skips the deferred step and keeps the holder.
- **Find bar and notes tray (finding 5):** they map to their pane or page, and `tab_out_of_the_find_bar` fails without the fix.
- **Escape in a chat, file or review tab (finding 6):** it restores that screen at its last control.
- **Reader null under a modal (finding 7):** `set_top_modal` is published when the modal opens (`screens.rs:518`), so the reader sees it at once.
- **Escape with no content part:** the `"pane"` branch leaves the keyboard on the root, as before.
- **Frame-by-frame `f6_walk` part:** it would fail without `keyboard_on_its_way`.
- **Final newlines (finding 10):** restored in every file the phase changed.

Verdict: FAIL
