# Browser phase 2, review round 6

pi is still out of usage. At 10:00 UTC it answered "Codex error: The usage limit has been reached", and the lead reported it still out at 10:41 UTC. The reviewer was the fallback, Claude's `code-review` skill at high effort on main...HEAD (common.md step 4).

Verdict: REQUEST_CHANGES (6 important, 4 nits). What happened to each finding follows; the fixes are in the commit after this report and were not re-reviewed.

1. Important, fixed. A mod could answer an agent's card through `run_command`: a Navigator screen's result or a notification's action reached `consent_command`. Consent commands now run only from the person's key (`Workspace::run_key`, from a key hit) or the card's own buttons, and `run_command` refuses `agent.consent.*`. The consent window test checks that `run_command` answers nothing.
2. Important, open for the lead. `closedShadows` counts every visible custom element without an open shadow root, so pictures and PDFs of most non-local sites (light-DOM custom elements) are refused with `hidden_content`. This is the fail-closed rule round 4 asked for, so it is kept. A narrower rule would count a custom element only when none of its light-DOM content draws; it would miss a closed root that slots its children and adds a secret field.
3. Important, fixed. A click on an element inside a label for a file field is refused (`file_chooser`), and the WebKit probe checks it. A button whose handler calls `input.click()` was not measured: synthetic events carry no user activation, which WebKit's file panel needs.
4. Important, fixed. An upload path spelled through a symlinked directory (macOS `/tmp`) is compared resolved (`workspace_relative`, tested with a symlink).
5. Important, fixed. The card reads the clock once, and its count of the other waiting cards cannot underflow.
6. Nit, deferred. A window that starts watching while a card closes may show that card until it expires; answering it does nothing.
7. Important, fixed. Pages an agent opened count toward the limit of 2 until the person closes them, even if no window has made them yet (tested).
8. Nit, deferred. `target()` can pick an older window that does not act when a newer one shows the same page too.
9. Nit, fixed. `press Shift+a` inserts "A".
10. Nit, fixed. Comments no longer cite plan labels.
