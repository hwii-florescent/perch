**Verdict: FAIL.** Seven of the eight round 2 findings are fixed in the code. Two Medium bugs remain, each about a one-line fix:
- **New regression:** pressing Cancel in a confirmation no longer gives the keyboard back. HEAD's dismissal-only restore caused this.
- **Older bug:** an empty browser page is a part that never takes the keyboard. It has been in `regions.rs` since round 1.

I ran the node suite and all 193 tests pass. I didn't run cargo and changed no files. A mutation check of the Escape test in a temp copy was blocked by a hook (it needs `node_modules`), so for that test I rely on round 2's check. `plans/reports/review-261130-tab-navigation-p3-round-3.md` is empty and I left it alone.

## Round 2 findings

| # | Status | Evidence |
|---|---|---|
| 1. A result that opens its session later | Fixed in the code, not pinned by a test (finding 3 below). The narrower rule also causes finding 1 below. | `workspace.rs:1521-1534`: the holder is given back only when `result.is_null()`. |
| 2. Second F6 test passes without its fix | Fixed | From the terminal, two `prev`s go to agent-control and then tabs. Without counting the pending request, the second `prev` starts from nothing and lands on `status`, so the test fails. |
| 3. `no_stops_end_the_walk` tests nothing | Fixed | With the `hops` limit deleted, `on_its_way` is true and the first assert fails. With `leave_region` emptied, the holder stays `tabs`. |
| 4. A page about to take the keyboard counts as nowhere | Fixed for pages on screen | `keyboard_page_soon` is used in `current_region` and `let_go_for_move`. Not for an empty page (finding 2 below). |
| 5. `place_of` falls back only to the active pane | Half fixed | Screens now fall back to `active_content`. The `Pane`/`Page` half is still open (finding 4 below). |
| 6. Deadline only checked on a draw or a key | Fixed | `key()` calls `notify`, and a spawned 5 s timer runs `watch_transfer`. Untested (finding 5 below). |
| 7. The `else` branch clears the holder under a second modal | Fixed | The `else` now runs only when no modal is up. With the dismissal-only rule, a result never restores anyway. |
| 8. Variable rename | Fixed | The minified `runtime.mjs` already has the same check, so no rebuild is needed. |

The deferred restore is gone, so a second modal or a quick F6 can no longer race it. A quick F6 after a dismissal starts from the pending request, which is correct.

## Findings

**1. Medium (new regression): Cancel in a confirmation does not give the keyboard back**
- **Where:** `workspace.rs:1521`, with `screen.js:110`. The confirmation's Cancel button and its backdrop call `onCancel`, which closes with `{confirmed: false}`, not `null`.
- **What happens:** the strip or the sidebar holds the keyboard. The person closes or stops a running agent (`close` at `workspace.rs:4460`, `close_untabbed`, `stop_terminal`), the close guard opens, and they Tab to Cancel and press Enter. No restore runs, and the keyboard goes to the terminal, so the next keys reach the PTY. Round 2's code restored the holder here, because the tab was unchanged. Only Escape (which closes with `null`) restores now.
- **Fix:** `let dismissed = result.is_null() || result == json!({"confirmed": false});`. Add a `restore_after_modal` case: open `confirm` while the sidebar holds, close it with `{confirmed: false}`, and expect the sidebar to hold again.

**2. Medium (in `regions.rs` since round 1): an empty browser page is a part nothing can take**
- **Where:** `regions.rs:45-47` and `:74-77`.
- **Which pages:** a browser tab opened with an empty bar (`open_page_tab(.., "")`), and the drawer's first page, which `drawer_open_as` makes with url `""`.
- **Cause:** both are pushed as `Region::Page`, but a page with no URL never becomes visible (`browser/mod.rs:753` needs `started()`). So `go_region(Page)` only sets `focus_pending`, and `keyboard_page_soon` ignores the page because it needs `visible`.
- **What happens:**
  - The keyboard sits on the root focus with nothing focused.
  - The next F6 starts over at the sidebar, so the drawer and the status bar can't be reached going forward.
  - Shift-F6 jumps to `status` instead of the toolbar.
  - Tab past the toolbar's last control, or Escape on a toolbar button, leaves the keyboard nowhere until F6 or a click.
- **Fix:** in `regions()`, push `Page(key)` only when `!pages.meta(&key).url.is_empty()`.

**3. Low (test gap): `restore_after_modal`'s second half does not pin the HEAD change**
- **Where:** `workspace_keys_window.rs:403-415`.
- **Cause:** `on_result` shows `bravo`, so round 2's deferred same-tab check also skipped the restore. The test passes on both versions. Nothing checks a result that leaves the tab unchanged (a session that starts later), which was round 2's finding 1.
- **Fix:** add a case whose `on_result` changes nothing. Assert `holder == None`, `!on_its_way`, and that the terminal is focused.

**4. Low (round 2 finding 5, second half, open): F6 from a page in a split pane that is not the active one starts over**
- **Where:** `regions.rs:146`.
- **Cause:** `Pane` and `Page` are matched exactly. A press on a page makes it first responder (`browser/keys.rs:349-357`) without making its pane active.
- **What happens:** `current_region` returns `Page(B)`, which is not among the parts, so F6 goes to the sidebar and Shift-F6 to `status`.
- **Fix:** `Some(other) => regions.iter().position(|r| *r == other).or_else(|| regions.iter().position(|r| Some(r) == self.active_content(&regions).as_ref()))`.

**5. Low (test gap and nit): the deadline cannot be tested**
- **Where:** `regions.rs:258-266`, `:338`; `perch.rs:864`.
- **Cause:** `Transfer.at` uses `std::time::Instant::now()`. Under the test dispatcher, the spawned timer fires on `advance_clock`, but `elapsed()` reads real time, so the timer path can never end a request in a test.
- **Fix:** take `at` from `cx.background_executor().now()` (gpui's fake-able clock, `executor.rs:192`). Then add a case: a request to a screen that never answers, then `advance_clock(6 s)`, then assert `!on_its_way` and that the terminal has the keyboard.
- **Also:**
  - `watch_transfer` called from `key()` and from the timer also counts as a frame through `age_transfer`. This is harmless but contradicts the "frames drawn" doc.
  - The module header (`:8`) still says only "30 frames passed".

## Checked and fine
- **Escape spent when the keydown changed the tree:** the check is in the shipped bundle (`runtime.mjs:10644`), and the node tests cover it.
- **Reader under a modal:** `focusRequest` answers null while `top_modal` is set (`perch.rs:2397-2400`).
- **`place_of` for a screen of a split pane that is not the active one:**
  - It now resolves to the active content, so Tab and F6 go on from there.
  - The find bar maps to its own `Pane(id)`. `tab_out_of_the_find_bar` fails without the fallback.
- **The `"pane"` branch with no content part** gives the keyboard to the root focus, as before. When the content is a chat, file or review screen, it restores that screen. If the screen has no stops, the keyboard goes to the next part instead.
- **The 5 s timer:**
  - A timer from an older request only re-checks the current request against its own `at`, so it never ends a younger one early.
  - A late answer finds the request gone and does nothing.
  - A screen that renders slowly loses its request only after 5 s.
- **Restore on dismissal:** it runs after `on_result(null)` and after `focus_back`, and `go_region` moves the focus to the root first. A second modal opened directly by the result keeps the holder. A non-modal floating screen that closes while a screen holds does nothing, because `keyboard_held` is set.
- **Accepted report items:** the usage popover taking the keyboard on a click matches the web. The drawer-page loop has no headless test and is left to the owner's check.

**Open question:** should a tab-menu or pane-menu action that moves nothing (a copy, say) also give the keyboard back to the strip, as the web's menus return focus to their trigger? The current rule sends it to the terminal. That's a product call, not a bug.

Verdict: FAIL
