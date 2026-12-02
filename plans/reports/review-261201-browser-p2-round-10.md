# Review, round 10 (code-review fallback at high; pi out of usage)

pi (openai-codex/gpt-6.2-sol, thinking high) could not run:

```
Codex error: The usage limit has been reached
```

The fallback reviewed `7e163ffe..731c3b47` (round 9's fixes) by reading the code; it ran nothing. It found 2 important
problems and 5 nits.

### Important

1. **A Stop no longer reliably holds a command already on its way** (`workspace/browser_consent.rs`). The window let
   a stopped session's commands run again once grants without it arrived. Grants now come over the consent socket and
   commands over the WebSocket, so a click queued behind terminal output could arrive after the grants and run.
2. **Consent breaks after an app update while the core keeps running** (`peer_signature.rs`, `Consent::requirement`).
   The core pinned the build at boot, so a new window meeting an old core was closed at once, and every card answered
   `no_window_to_ask` with only a log line to say why.

### Nits

3. If the consent link closes while the WebSocket stays, the window keeps stale cards and grants, its Stop goes nowhere
   while reporting success, and the link never reopens.
4. The one-second click delay does not restart when a card that was covered (by a menu, say) is uncovered in place.
5. A second core with the same daemon directory deletes the first core's live socket, and nothing removes the socket
   on exit.
6. A `PERCHD_DIR` longer than a socket path allows (103 bytes) turns consent off with only a log line.
7. Each refused connection logs a line, so a process connecting in a loop floods the core's log.

## Resolution (implementer)

1. **Fixed.** When the core takes a Stop, it sends `browser.stopped` (new, optional message in `protocol.rs` and
   `protocol.ts`) to every window that acts. It goes through the same outbox the commands use, under the registry
   lock. Each command's last check (token, Stop count, grants) and its send now happen under that same lock
   (`Registry::ask_if`). So every command sent before the Stop arrives before the marker, and none is sent after.
   The window releases a stopped session only on that marker. Grants release nothing.
   - Test (core): `a_stop_is_told_behind_every_command_sent_before_and_none_goes_after`.
   - Test (native): `a_stop_holds_commands_here_until_the_core_answers_it_on_their_channel`.
2. **Fixed.** The core keeps the requirement together with the identity of the bundle's signature on disk (the inode
   and modification time of `CodeResources`). When that changes, it reads the requirement again. It takes the new
   build only if its designated requirement is the same as before, meaning the same signer and identifier with
   another cdhash. A bundle signed ad hoc or by another identity leaves the old build as the only one accepted.
   Test: `the_requirement_is_read_again_only_once_the_bundles_signature_changed`.
3. **Fixed.** When the link closes, the window drops its cards and grants (`Update::ConsentLost`). Commands held since
   a Stop stay held. With no grants, Stop now reports that there is nothing to stop. The window reopens the link after
   1 s. Each time the core closes it at once (as for a development build), the wait doubles, up to 60 s.
   Test: `a_link_the_core_closes_at_once_is_tried_ever_more_slowly_and_one_it_took_soon_again`.
4. **Fixed.** The card inserts a hitbox. When something is drawn over the card where the pointer is, the card's wait
   starts again. Covered by the unit test for the click delay.
5. **Fixed.** `bind` keeps a socket that a core still accepts on. Each core removes its own socket when it stops, only
   if the file at that path is still the one it bound.
6. **Fixed.** A path that is too long is refused with an error that names `PERCHD_DIR`.
7. **Fixed.** A refused connection is logged at most once a minute.

Checks run after the fixes:

- `cargo test -p perch-core`: 1384 passed.
- `cargo test -p perchd`: passed.
- `perch-native`: the lib tests (384) and the binary tests (11) passed.
- The window tests `browser_consent_window`, `browser_tabs_window` and `consent_signature` passed.
- The WebKit probe passed.
- clippy reported no new warnings, and `cargo fmt --check` was clean.
- `npm run build` passed.
- `npm test` showed only the 4 known `chromeViews` failures.
