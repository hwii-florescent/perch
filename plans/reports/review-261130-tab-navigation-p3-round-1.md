**Verdict: FAIL.** Three bugs block this phase. F6 can loop inside the drawer. Escape that closes a menu also throws the keyboard out of the screen. Closing a modal gives the keyboard back to the screen that held it even after the modal opened a session. I ran the node suite (192 tests pass) and two throwaway probes in `/tmp`, since deleted. I did not run cargo, and I changed no files.

## Findings

**1. Important: F6 from a drawer page goes round in a loop**
- **Where:** `regions.rs:84-93`, with the draw-time hand-off at `workspace.rs:6020-6039`.
- **Cause:** `current_region` asks whether a terminal is focused before it asks whether a page has the keyboard. Focusing in GPUI (`gpui-pre` `window.rs:2723`) changes only GPUI's own state, never AppKit's first responder.
- **What happens:** after `go_region(Page(drawer))`, the next draw has nothing holding and nothing on its way, so it focuses the active terminal in GPUI. The WKWebView still gets the keys. On the next F6, `current_region` returns `Pane(active)` and the keyboard goes to the drawer's `browser` screen, then its toolbar, then the page, then `browser` again. Status and the sidebar are never reached. Shift-F6 from the page jumps back to before the pane.
- **Fix:** check `keyboard_page()` before `focused_terminal` in `current_region`, and add a drawer-page case to `browser_notes_window.rs`. The existing test only covers a browser tab, where no terminal is focused.

**2. Important: Escape that closes a menu also moves the keyboard to the pane**
- **Where:** `renderer.mjs:458`, acted on at `screen.js:364-368`.
- **Cause:** the code treats "Escape had nothing to cancel" as "nobody called `preventDefault`". The web's own handlers often close things without calling it:
  - sidebar row menu, `parts.tsx:64`
  - hosts popover, `hosts.tsx:86`
  - clearing a selection, `overview.tsx:148`
  - chat picture viewer, `Attachments.tsx:21` (calls `stopPropagation` only)
- **Evidence:** a probe with a document keydown listener that closes a menu, focus on its trigger, returned `"escape"`. So one Escape closes the menu, blurs the trigger and moves the keyboard to the terminal. The web closes the menu and keeps the focus.
- **Fix:** count Escape as taken when the keydown caused a React commit or a new description (compare counters before and after `dispatch`). Add that case to `tabbing.test.mjs`.

**3. Important: closing a modal gives the keyboard back before the modal's result runs**
- **Where:** `workspace.rs:1509-1511` runs before `then(...)` at `1525`.
- **What happens:** say the sidebar holds the keyboard and the person opens the Navigator (Search sessions button, or ⌘K) or New session, then picks a session. `give_back_to_holder` starts a request for the sidebar first. That request blocks the draw-time hand-off, and the sidebar then holds again. The terminal the person just picked never gets the keyboard. Before this commit, it did.
- **Fix:** restore only after `on_result`, and only when the result was a dismissal (`null`) or the active tab and focus did not change.
- **Test gap:** `restore_after_modal` only covers dismissing with Escape.

**4. Medium: F6 while a request is still pending starts over from the first or last part**
- **Where:** `regions.rs:84-93`.
- **Cause:** `go_region` clears `keyboard_held` and the target has not answered yet, so `current_region` returns `None`.
- **What happens:** a quick double F6, or holding F6 down, bounces between the sidebar and the strip.
- **Fix:** return `Screen(t.to)` while a request is pending.
- **Related:** `FRAMES_TO_ANSWER` counts Workspace renders, not time (`regions.rs:293-296`). A request whose screen never renders (a screen that failed to load) stays alive while the window is idle. Meanwhile the keyboard sits on the window's root focus. A time-based deadline would fix this.

**5. Low: Tab out of a screen that is not one of the parts leaves the keyboard nowhere**
- **Where:** `regions.rs:179-184`.
- **Which screens:** `browser-notes#<key>`, `terminal-search#<id>`, and the `chat`, `files` or `review` screen of a split pane that is not the active one.
- **What happens:** `screen.js` has already blurred and let go, then `leave_region` returns without moving anything. In a browser tab nothing takes the keyboard; in a terminal the draw-time hand-off picks it up. Before this commit, Tab at the end kept the focus on the last control.
- **Fix:** map `from` to its pane's part, as `move_region` already does (`regions.rs:108-113`).

**6. Low: Escape in a chat, file or review tab drops the keyboard to the root**
- **Where:** `regions.rs:163-176`.
- **What happens:** these tabs have no `Pane` or `Page` part, so Escape on one of their buttons focuses the root. That is worse than doing nothing.
- **Fix:** when the active tab's content is a screen, send the keyboard back to it with `"restore"`.

**7. Low: a modal opening just before the target answers can lose the keyboard**
- **Where:** the `focusRequest` reader in `perch.rs`.
- **What happens:** if a modal opens between the target's render and its timer, the request still stands, because `watch_transfer` drops it only on the next Workspace render. The screen then calls `keys.focus()` over the modal.
- **Fix:** the reader returns null while `data.top_modal` is set.

**8. Low (report item): the status bar now takes the keyboard on a click**
- **Where:** `usage.tsx:68`.
- **What happens:** opening the usage popover focuses its first button, so a pointer click on the usage meter now moves the keyboard off the terminal. This contradicts step 9's "a click still leaves typing in the terminal". It matches the web, so list it in the phase report rather than change it.

**9. Test gaps**
- `f6_walk`'s "the terminal does not take the keyboard from {key}" checks only the settled state. `press` runs until parked and draws three frames, so the test would likely still pass without `keyboard_on_its_way`. The plan's "no key typed reaches the PTY" check is missing.
- The "copy loads again" case probably passes without the load check in `watch_transfer`, because the stale-hold drop hides it.
- No test covers:
  - a screen with no stops (`leaveKeyboard` answering a request, and the `hops` limit);
  - a drawer page;
  - the hover-mode opacity of a focused pane header;
  - Escape on a menu.
- The keymap and `tabbing.test.mjs` tests would fail without their code.

**10. Nit:** the final newline was removed from `screen.js` and from the `main.js` of start, status, pane-header, project-home and browser.

## Checked and fine
- The `hops` limit stops a chain of screens with no stops after one round. A `Pane` or `Page` ends the chain at once.
- Tab-edge leaves and Escape keep their order: `holdKeyboard(false)` and `focus.region.leave` are both deferred effects, run in order before the next draw.
- A request is answered at most once, and stale ones are ignored: `this.asked`, the serial re-check in the timer, and `end_transfer(Some(serial))`.
- Another screen holding the keyboard, a click on a pane, a modal on the next draw, and a reload of the target all drop the request.
- F6 reaches the window from a page (`keys.rs:180` maps key code 97, without the function flag), from a terminal and from an engine. A modal keeps F6, so the Keyboard settings page can record it.
- Terminals, engines and pages keep Tab.
- The region order matches `StockWindow.tsx`: sidebar, strip, panes, drawer, status. Within a pane the web draws agent-control above and below the terminal; native puts it before, which is close enough.
- `focus-within:` is supported by `css.mjs`.

Verdict: FAIL
