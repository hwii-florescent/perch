# Lead review, round 9 (Claude Opus fallback; pi out of usage)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
The signed-app gate can be bypassed. An agent holding the `core.json` token can answer consent cards with a short script, so the security goal does not hold yet. I ran no build or test suites. I did run one harmless local socket probe (below); it wrote no files.

### Blocker

**1. The check looks at who holds the socket when it runs, not at who sent the message.**
`crates/perch-core/src/peer_signature.rs:57-80` and `:89-109`, called from `server/agent_consent.rs:105`.

The attack, run by an agent's script:
1. Connect to the core with the token and finish the WebSocket handshake.
2. Start `/Applications/perch.app/Contents/MacOS/perch-native` as a child that inherits the socket. With `PERCH_NATIVE_TEST=1 PERCH_NATIVE_HIDDEN=1` it never shows a window and stays running. The installed app honours both settings in release builds (`test_mode.rs:91`, `main.rs:54`).
3. Send `agent.consent.watch`. Then hide the script's own copy of the socket by sending it to itself over a Unix socket pair, so it is in transit and no process holds it, and close the copy. Wait about two seconds.

During those seconds `lsof` names only the signed child. Both `lsof` runs agree and the child meets the requirement, so the connection becomes a viewer. The script takes the socket back and reads the card's `request_id` from the cards `watch` sends. It then sends `answer: allow` the same way, and the Allow is granted.

I confirmed the key step with the exact `lsof -n -P -b -w -F pn -iTCP@peer` flags. While the parent's copy was in transit, the far end was listed only under the child's pid. The parent then got the socket back and the server received its write.

A simpler variant: send the frames, then exec the signed binary in place. The pid stays the same, so it passes too, as long as the script already knows the `request_id`.

The ponytail note (pids are only rechecked, not pinned) does not cover this. Every process the check sees really is the signed app.

Fix direction: identify the sender when it connects. For example, use a Unix-domain socket, read its `LOCAL_PEERTOKEN`, and check it with `SecCodeCopyGuestWithAttributes(kSecGuestAttributeAudit)`. The audit token changes on exec. Also take test mode out of release builds.

### Important

**2. The requirement depends on a signing key that agents already use on this machine.**
`peer_signature.rs:1-14`, `server/agent_consent.rs:28-36`.

The installed app's designated requirement is `identifier "dev.hwii.perch"` plus the owner's own Apple Development certificate. AGENTS.md tells agents to rebuild and re-sign `/Applications/perch.app` without asking, which implies `codesign` can use that key without a prompt. If so, any agent can run `codesign -s <identity> -i dev.hwii.perch` on its own binary and that binary passes.

This contradicts the module docs and DECISIONS, which say "no agent answers a card with … a command it can run". The planned per-launch Keychain secret would have the same weakness, because its access would rest on the same requirement. The owner should either accept this limit and reword the claim, or stop relying on the signing identity.

**3. Still open from round 7: the closed-shadow-root detector misses closed roots on built-in elements.**
`crates/perch-core/src/browser_agent_page.js:413`.

`emptied` requires `shown.length > 0`. A sized `div` with no children and a closed root holding a cross-site iframe or a typed secret field therefore counts 0 frames, 0 secret fields and 0 closed roots. A site the person granted can then be pictured with no Pictures card, against DECISIONS 2026-12-01's "refused by default". A sound option: show the Pictures card for every non-local picture or PDF.

### Nits

**4. In the Tauri build, a phone over the relay may answer.**
`relay/host.rs:440`, `server/mod.rs:2251`. That build runs the core inside the signed app process. The relay opens loopback connections from the core to its own `/ws`, so their only holder is the signed app and they pass the check. `phone` is whatever the client declares with `?viewer=phone`, so a paired device that leaves it out can watch and answer. Rejecting consent messages on connections marked `x-perch-relay` would close this cheaply.

**5. A clone installed from a worktree can never answer.**
`scripts/install-desktop-native-clone.sh:73-127`. Without the gitignored `tauri.macos.conf.json` (absent in every worktree, this one included), the clone is signed ad hoc. Its requirement is then the cdhash of the launcher shell script, which the window can never meet. The installed `/Applications/perch-bots.app` is such a build. The header documents this.

The normal install is correct. `perch-native` is the bundle's main executable signed with the bundle id, so it meets the requirement both with the identity and ad hoc. `perch-core` and `perch` keep their own identifiers, which I confirmed on the installed app.

**6. Allow is clickable the instant a card appears.**
`workspace/browser_consent.rs:342`. An agent chooses when a card appears at the foot of the main area and can ask again after Not now. A click aimed at content that just moved can land on Allow. Browsers ignore clicks on permission prompts for a short moment after they appear.

**7. `lsof` has no timeout.**
`peer_signature.rs:112-118`. If `lsof` hangs, that connection's consent messages stall until the card expires, and a blocking-pool thread stays busy. This fails closed.

### What held up
- Every consent answer and Stop goes through `heard`. No other message family or HTTP route grants, stops or edits consent, and the hub drops `AgentConsent*` messages from remote hosts.
- Failures are treated as no.
- All `lsof`, `codesign` and SecCode work runs off the async runtime.
- The race between Watch and closing the connection is fixed.
- Reads compare the run's Stop count and check that the run is still live, including after a Pictures card.
- Mods and test-mode commands cannot reach `agent.consent.*`.

VERDICT: REQUEST_CHANGES
[stderr]

Shell cwd was reset to /Users/hwiii/Github/perch

## Resolution (implementer)

The lead's fix list, in order:

1. **Fixed: the sender is identified when it connects.** Consent now goes only over a Unix socket,
   `consent.sock` in the core's daemon directory beside `core.json` (the directory 0700, the socket 0600). When the
   core accepts a connection it reads `LOCAL_PEERTOKEN` and checks that audit token with
   `SecCodeCopyGuestWithAttributes` (`kSecGuestAttributeAudit`), and closes the connection unless it passes. `lsof`
   is gone, and nothing is checked again by who holds the descriptor. The WebSocket carries no consent message at all.
   The window opens its `ConsentLink` when the core says it takes consent. Tests: `peer_signature` checks this
   process, Apple's `nc`, and a process that connects and then execs `/bin/sleep` (its token passes neither
   requirement).
2. **Fixed: the check is pinned to the exact build.** The requirement read at boot is the bundle's designated
   requirement and the cdhash of its main executable (from `codesign -d -r- -vvv`). `consent_signature` signs a second
   bundle the same way (same identifier, same explicit requirement, another `Info.plist`), and that bundle is
   refused. Mutation check: without the cdhash the copy is heard (`2` vs `0`).
3. **Fixed: release builds ignore test mode.** `test_mode::ENABLED` is `cfg!(any(debug_assertions, feature = "test-mode"))`.
   It gates `TestMode::from_vars` and the Option-key shortcut in `terminal/keys.rs`. The measurement scripts
   (`measure-native-memory.sh`, `measure-perf-native.mjs`, `perf-audit/audit.sh`) and the docs name
   `--features test-mode`. `cargo test -p perch-native --release --bin perch-native test_mode` checks that a release
   build given every test-mode variable is a normal launch. A real launch was not tried, because it would take focus.
4. **Fixed: every picture or PDF of a page that is not local goes through the Pictures card** for that site, once
   per run, before anything is pictured. The closed-root count (`closedShadows`, the `closed` fields and their
   recount) is removed. `finish` refuses `needs_consent` for a picture whose page moved to a site without a
   pictures grant.
5. **Covered: the relay cannot answer.** Relay connections are WebSockets, and no WebSocket carries consent any more.
   The phase notes say the phone's path waits for phase 6. The e2e checks that the signed app's own WebSocket, with
   the token, is told nothing.
6. **Fixed: the card's buttons ignore clicks for 1 s after the card appears or moves** (`SETTLE`, kept per drawn
   origin). There is a unit test for the rule, and the window test checks that an early click is ignored and a
   later one answers.
7. **Fixed: the claims are honest.** The first bullet of DECISIONS 2026-12-01, ARCHITECTURE "Who may answer a card"
   and the `peer_signature.rs` header now say what the gate stops and what it cannot. The Keychain step is worded
   as defence in depth.

Nits 5 and 7 from the review: the clone answers no card, as its header says, because its main executable is the
launcher (round 8's signing change is reverted). `lsof` is gone.
