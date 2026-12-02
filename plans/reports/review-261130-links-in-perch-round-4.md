# Review round 4: links-in-perch (fallback reviewer)

pi failed with "Codex error: The usage limit has been reached", so the review ran with Claude's `code-review` skill at high effort on main...HEAD.

| Finding | Severity | Disposition |
| --- | --- | --- |
| links.ts: `isPhoneDevice()` also true for a narrow desktop window | important | Rejected. `responsive.ts` says nothing else decides the phone layout, and that layout has no browser pane (`MobileTabRow.tsx` drops browser tabs), so a Perch tab would show nothing there. |
| settings.rs: a settings.json saved before holds an explicit "browserLinks":"system", so the new default never reaches existing users | important | Open for the owner. A stored default cannot be told from a choice; a migration would override people who chose "system". |
| workspace.rs: native terminal Cmd-click opens where Settings say | important | Known, waiting for the owner's answer; the Settings help text now says it. |
| markdown.rs: Ctrl-click may be a secondary click on macOS | nit | Rejected. The owner's rule names Cmd or Ctrl, and the web client does the same. |
| renderer.mjs: http links from mod screens reach the Perch browser | nit | Rejected. The lead asked for http (dev servers); only http and https pass, other schemes are refused in tests. |
| Stale "https" comments (perch-sdk.d.ts, handoff.rs header) | nit | Fixed. visuals.rs is about HTML visuals, which still refuse http on purpose. |
| No test for Shift+Cmd together | nit | Fixed in browser_tabs_window.rs (Shift wins, in both settings). |

No blocker.
