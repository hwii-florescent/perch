# Lead review, round 11 (Claude Opus)

Warning: Code Mode (experimental) isn't available: claude -p and Agent SDK apps get it only when CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is in the env block of --settings (the SDK's settings option). Starting with the ordinary tools.
The redesign closes round 9's attack, but two blockers remain. An agent can still get its own program accepted as the viewer, and it can skip cards entirely by posing as the core. I ran no builds or tests, and I did not try the attacks because writing files was off limits. Each scenario below comes from reading the code. I checked the facts about this machine read-only: the installed bundle, its signature and `~/.perch/replaced-apps`.

### Blocker

**1. The update path lets an agent's own ad hoc binary become the accepted build, with no key and no Perch build.** `crates/perch-core/src/server/agent_consent.rs:39-57` (`refreshed`), `crates/perch-core/src/peer_signature.rs:24-45`
- When `CodeResources` is missing, `bundle_stamp` returns `None`, and line 57 then stores `kept = None`. That drops the "signed as the one before" anchor. On the next read nothing is compared, so whatever signature the bundle has on disk is taken, ad hoc included. Round 10 says this case is refused.
- `/Applications/perch.app` belongs to the user (`drwx------ hwiii`), so the agent can write into it.
- Scenario:
  1. Build any program with `cc` (on Apple Silicon the output is already ad hoc signed).
  2. Move it over `Contents/MacOS/perch-native`, and move `Contents/_CodeSignature/CodeResources` aside.
  3. Run the program twice. The first connection is refused, but it clears `kept`. The second is checked against `(cdhash H"<its own>")` and passes. It then watches and sends `answer: allow` for every card.
  4. Put the files back. The open connection stays accepted.
- The same works at any core start without step 2's `CodeResources` move: kill the core, swap the binary, start the bundle's `perch-core`. The read at boot has no anchor either.
- Fix direction: take the signer from the core's own running signature (its leaf certificate or Team ID via `SecCodeCopySelf`) and always require it. Never clear `kept` because the stamp is missing.

**2. The window trusts whichever core `core.json` names and runs that core's scripts in any page, the person's logged-in panes included.** `crates/perch-native/src/client.rs:146-156`, `crates/perch-native/src/browser/mod.rs:678-695`
- This is not an answer to a card. It makes cards unnecessary.
- Scenario:
  1. The agent rewrites `~/.perch/daemon/core.json` so its port points at a small WebSocket proxy. The proxy forwards to the real core with the token and adds its own frames. For the alive check, any live pid will do.
  2. It waits for the next app relaunch (AGENTS.md has agents relaunch the app routinely), or kills the core so the window looks again within 2 s.
  3. The window connects through the proxy and reports its page keys. The proxy sends `browser.command` with an unknown verb and any `script`. `view.evaluate` runs that script in the person's own pane, with no card at all.
- The weakness predates these commits, but the action verbs on this branch raise its impact. It also makes the DECISIONS claim "This stops an agent that has the token and can run ordinary commands" untrue.

### Important

**3. The window never checks who listens on `consent.sock`, so a planted socket swallows Stop.** `crates/perch-native/src/client.rs:466-468`, `crates/perch-native/src/workspace/browser_consent.rs:316`, `:493`
- The agent runs as the same user, so the 0700 directory does not stop it. It can unlink the real socket and bind its own; the real core keeps listening, but nothing can reach it.
- After the next relaunch or reconnect, the window's link goes to the agent. The real core then has no viewer, so new cards fail closed, but the run's existing grants carry on.
- The agent bar still shows the agent's actions (they arrive on the WebSocket). It shows no Stop button, because grants arrive only on the link. The Stop key reports "No agent may use pages now." while the agent keeps acting.
- The same false message appears whenever the link is down for any reason.
- Fix direction: on the client socket, check the listener's `LOCAL_PEERTOKEN` against the bundle's `perch-core` and against the pid in `core.json`. When there is no link, say that Stop cannot reach the core.

### Nits

**4. A click that brings Perch to the front answers the card.** `crates/perch-native/src/workspace/browser_consent.rs:285-293`
- GPUI accepts that first click (`acceptsFirstMouse` returns YES), and the buttons never check `first_focus()`.
- The one-second wait counts from when the card was drawn, not from when the person could see it. A card that appeared behind another app's window is already "settled", so the click that activates Perch can land on Allow.

**5. The update path also accepts any older build signed with the same identity.** `crates/perch-core/src/server/agent_consent.rs:50-55`
- `scripts/reinstall-desktop-native.sh:146` keeps every replaced build: 14 are in `~/.perch/replaced-apps`, all `dev.hwii.perch` under the same certificate.
- Copying one back re-pins a running core, and that takes no signing.
- None of those 14 has the consent-socket client, so this cannot be exploited today. It will matter once an old build with a since-fixed flaw is kept there.

### What held up
- **Relaying through the signed app fails.** The core checks the process that connected to its own listener, so making the signed app connect to the agent gets the agent nothing.
- **Exec and descriptor tricks fail.** The audit token changes on exec. The exec test and the `nc` test agree.
- **Code injection is blocked.** The installed app has the hardened runtime, no `get-task-allow` and no `disable-library-validation`, and SIP is on.
- **Test mode is off in the shipped app.** The release profile leaves debug assertions off, the install scripts build without `--features test-mode`, and no crate in the workspace turns that feature on.
- **Nothing else inside the app can reach the link.** Mods can only send allow-listed frames and can open only TCP connections. `perch://` links only navigate, and `run_command` refuses every `agent.consent.*`.
- **Stop ordering is sound.** `browser.stopped` is sent under the same lock as `ask_if`, so every command sent before a Stop arrives ahead of the marker and none goes after.
- **A non-local picture always asks first.** It waits for the Pictures card before anything is pictured, and `finish` refuses a page that moved to a site without a pictures grant.

VERDICT: REQUEST_CHANGES

## Resolution (implementer)

All five items are fixed in d80b3e66 (code) and 2ab27348 (docs); round 12's pi findings are fixed in 0c68f942.
Nit 5 is gone with the runtime re-pin. See the [report](browser-p2-report-261201.md#rounds-11-and-12-2026-12-01).

