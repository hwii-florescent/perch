# Review round 8: browser phase 2 (consent and action verbs)

Reviewer: Claude `code-review` skill at high effort, over `c0ac4e6b..HEAD` (f02cd779). This was the fallback, because pi
(`openai-codex/gpt-6.2-sol`, high thinking) failed with: "Codex error: The usage limit has been reached".

Verdict: changes requested (one important finding, seven nits, one pre-existing bug). Nothing was run to confirm the
findings.

## Findings and resolution

1. **Important: the clone app (`install-desktop-native-clone.sh`) could not show or answer any card.** Its window runs
   as `perch-native-bin`, signed with its own default identifier, so it never met the bundle's requirement.
   Fixed: the window is signed with the bundle's identifier, and the script's header says so. An ad hoc clone still
   answers nothing.
2. **Nit: the agent bar counted a `pictures` grant as use of the page.** Fixed: the bar matches only `origin` and
   `local_pages` grants. The bar's Stop test now includes a `pictures` grant that must not be named.
3. **Nit: a click near a card's end could be lost behind the signature check.** Fixed: an answer counts from when
   it came (`heard` takes the time before the check).
4. **Nit: a window is not a viewer for about a second after it connects.** Accepted and documented (module
   `ponytail` note and ARCHITECTURE). A verb needing a card meanwhile gets `no_window_to_ask`, and the agent asks
   again.
5. **Nit: one failed `codesign` read at boot turned consent off for the core's life.** Fixed: `codesign` must exit 0,
   and a failed read is tried again on the next message; only a read that succeeded is kept.
6. **Nit: answer and Stop no longer needed the connection to watch.** Fixed: `answer_card` and `revoke` act only for
   a viewer. `consent_signature` now sends a Stop from the signed app on a connection that never watched; the viewer
   must not hear it. Mutation check: without the guard the viewer hears `2`, not `1`.
7. **Nit: consent messages queued without limit, each running `lsof` twice.** Fixed: at most 8 wait per connection;
   more are dropped.
8. **Pre-existing: a read did not compare the run's Stop count.** Fixed: a read takes the Stop count before its
   consent check and refuses `stopped` if it changed before it finishes, the pictures card included. The pictures
   test now Stops and re-grants the site while a picture is being taken, and expects `stopped`. Mutation check:
   without the comparison that test fails.
9. **Nit: a mod test still named the removed `agent.consent.allow` and `notNow`.** Fixed: it checks that Stop is not
   a mod command and that no `agent.consent.*` command reaches a mod.

## Checks after the fixes

`cargo fmt --check` is clean. `cargo test -p perch-core` passed 1381 tests. `cargo test -p perchd` passed.
`cargo test -p perch-native --lib` passed 382 tests. `browser_consent_window`, `browser_tabs_window` and
`consent_signature` passed. Clippy reports no warnings in changed files. `sh -n` passes on the clone script.
