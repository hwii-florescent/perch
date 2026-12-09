Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
I'm approving round 3. Both important round-2 findings are fixed. What's left is four nits; none is a blocker or important. I didn't run cargo, as asked. The three changed JS files pass `node --check`. I also ran the XHR hook in memory against a fake XHR that fires events in WebKit's order; no files were written.

## Round-2 findings

| # | State | Evidence |
|---|---|---|
| 1 XHR reused from its own handlers | Fixed | The status is now read when `readystatechange` reaches readyState 4, and each request's `loadend` listener removes itself. In the simulation, chains started from `onload`, `onreadystatechange` and `onloadend` each gave `GET 200 /a` and `GET 201 /b`, with no hook listener left over. Abort then reuse, and plain reuse, are also correct. A new probe check covers the `onload` chain. |
| 2 Popup cap | Mostly fixed | It now counts only pages still open plus those no window has reported yet, and never the page the action was on. The unit test covers both, and its comment is corrected. The third effect round 2 named (the 5 s wait) is not addressed: see nit 2. |
| 3 Address clipping | Fixed | Every fetch and XHR input is cut to 2048 characters. An oversized event is now counted as dropped. There is one `abort` listener per XHR instead of one per send. |
| 4 0×0 frame in `text` | Fixed | `browser_agent_page.js:237` checks the bounding box. |
| 5 Docs drift | Mostly fixed | The guide's wording for `style` is fixed. The popup-closing rule is in the guide and ARCHITECTURE. The cut to same-origin frames is recorded under "As built" in the phase file. `snapshot --within` rows now carry their frame mark (`:417`). The phase status is still pending: see nit 3. |
| 6 "never" | Partly fixed | The guide was reworded, but the code comment still says "never" (nit 3). |
| 7 Test comment and gaps | Partly fixed | The comment is fixed and the probe now has an XHR chain. Other gaps remain (nit 4). |

## Findings, most severe first

1. **Nit: an XHR reopened while a request is still in flight leaves a listener behind and loses that request's row.** `crates/perch-core/src/browser_agent/console_hook.js:304-310`
   - A typeahead that reuses one XHR and calls `open()` and `send()` on every keystroke, without `abort()`, cancels the previous request without any events.
   - That request never gets a status, so its `ended` listener returns early on every later `loadend` and is never removed.
   - In the simulation, three open/send pairs gave one row (`GET 200 /q3`) and left two orphaned listeners. The leak grows with every keystroke for as long as the XHR lives.
   - Fix: in `open`, record or drop the previous request's info if it never finished.

2. **Nit: closing a popup over the cap can still stall the agent or close a tab the person is using.** `crates/perch-core/src/server/browser_agent.rs:1830-1837` with `close_page` at `:2195-2216`
   - While the person types in a popup over the cap, `close_page` waits `QUIET_WAIT` (5 s) and fails at every later agent action, so each action is 5 s slower. Once the person pauses, the tab they were using closes.
   - `everyday.rs:365` gives any popup of an agent's page an agent key, even one the person opened by clicking a link in that page. Such a popup counts toward the cap and can be closed the same way.
   - This needs 4 open agent pages first, so it is rare. Fix: skip a popup that refuses with `person_is_using_page` instead of waiting for it.

3. **Nit: some docs still drift.**
   - `docs/ARCHITECTURE.md:1176` and the phase file (`:49`) say popups over the cap are closed "at the run's next action". When the window reports the popup in time, it is closed at the end of the same action.
   - The phase file still says `status: pending`, and so does `plan.md:188`.
   - `browser_agent_page.js:685` still says real input "never goes into" a closed frame. The guide was reworded to "is not aimed at".

4. **Nit: some paths still have no test.**
   - The probe's chain sends the next request from `onload`, so nothing tests the claim that the hook's capture listener runs before the page's own `onreadystatechange`. I simulated the old registration order: a request chained from `onreadystatechange` is then lost, not mislabelled. I believe current WebKit does run capture listeners first.
   - No test covers `act` actually closing popups over the cap (`popups_closed`), `press` into a closed frame, or a popup of a `--fresh` page getting a fresh key.

The deliberate cut (frames of another origin stay closed, with `evaluateJavaScript:inFrame:` as the upgrade path) and round-1 nits 8 and 11 were left alone, as instructed. I saw no new regressions in the last commit. The untracked `review-…-round-3.md` file holds only a harness warning; I did not touch it.

VERDICT: APPROVE
