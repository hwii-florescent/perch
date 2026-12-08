# Browser phase 2 report: consent and action verbs

Branch `browser-phase-2-consent-and-actions`, worktree `/Users/hwiii/.perch/worktrees/perch/browser-phase-2-consent-and-actions`.
Nothing was pushed, merged into main or reinstalled.

## What was built

- **One shared consent family, `agent.consent.*`** (capability `agent.consent.v1`), for computer use phase 3 to reuse.
  Grants belong to one agent run (its incarnation): every loopback page of the Workspace, or one origin. An upload
  asks every time, and the file goes only to the origin the person approved. A card waits 2 minutes, and the first
  answer wins. An answer after that time grants nothing. With no window to ask, the verb answers `no_window_to_ask`
  at once. A waiting card marks the session as blocked. Grants end when the run's token is revoked (a 2 s sweep,
  and a check before each send) and at once on Stop.
- **Action verbs:** `perch browser open|goto|back|forward|reload|click|fill|type|press|select|check|uncheck|hover|scroll|focus|upload|wait`.
  Each checks where the page is (`--expect-url`, `origin_changed`) and waits for 2 s of quiet from the person
  (retried for up to 5 s). Actions run as synthetic DOM events in the isolated world and say `synthetic: true`.
  The core waits at most 1 s for the page to settle, then reports what changed. Navigation also runs in the page
  script, so the address check and the navigation are one step. A ref must come from the run's own last snapshot of
  that document. A failure after the window was handed the script reports `mayHaveStarted: true`.
- **Keyboard safety:** nothing calls `focus()`. `focus` and Tab move an emulated agent focus.
  - If a page's own script grabs the keyboard after an agent's action, the key monitor hands each key to the window
    before AppKit delivers it.
  - The window also takes the keyboard back on its next page event or frame.
  - Both last until the person presses in that page or gives it the keyboard.
  - The WebKit probe proves this with an in-process key in its hidden window.
- **Agent-opened pages** live in their own non-persistent WebKit store, with at most 2 per run (least recently used
  is reused). Only windows that report `acts` are told about them, and a window that reports later is told then. A
  reused page's new address is announced only after its goto succeeded. Older windows get no actions
  (`window_too_old`).
- **Host-owned consent card and agent bar** in the native client, plus matching web components:
  - Stop ends every run with a grant covering the page, whichever agent the bar names.
  - "N earlier" shows past actions.
  - No keyboard shortcut answers a card (DECISIONS 2026-12-01). `agent.consent.stop` is the person's own key, unbound
    by default. A mod's `run` refuses it and the palette does not list it.
- **Agent addresses** with a user name, backslash or escaped host are refused, and the page script checks that the
  destination origin is the one consent was asked for.
- Docs: ARCHITECTURE "Agents acting on pages, and consent", the guide, DECISIONS 2026-11-30, and the phase notes.

## Decision the owner can overrule

D5 (browser consent card and agent bar) is recorded in DECISIONS 2026-11-30 as host-owned. It follows from the owner's
computer use answers: one shared consent system (question 8) and a host-owned card, bar and indicator (CU D2). It is
the same card, not a stock screen a mod can clone.

## Commits

- 6fe73951 feat(browser): shared agent consent and browser action verbs in the core
- 6e081c67 feat(browser): page actions, where, and the consent messages in protocol.ts
- 8d9a662b feat(browser): perch browser action verbs in the CLI and guide
- 8c4a2d2f feat(native): host-owned consent card and agent bar, quiet window and agent pages
- 53224bb5 test(native): consent window test and WebKit probe for actions, focus and agent page store
- 00250291 feat(web): host-owned consent card and agent bar components
- cdc313b4 docs(browser): consent and actions contract, host-owned card and bar decision, phase notes
- dd3b9e9e refactor(browser): build unsettled effects in one initializer
- 2d9ec81a fix(browser): bind uploads to the asked site, stop waiting actions, gate older windows, navigate in the page, keep focus out of pages
- c3425a4b fix(browser): one parse for agent addresses, page-grabbed keys go to the window, Stop ends every agent on the page, replay opened pages, honest outcomes
- abe99a12 fix(browser): keep page-grabbed keys out until the person uses the page, check the run's token before each send, no late grants, stop typing on a moved page
- e271cb4f style(native): drop a doc comment left from the keep-out timeout
- (this report and the status line)

## Checks (after the final fixes, main merged: already up to date)

| Check | Result |
|---|---|
| `cargo fmt --check` | clean |
| `cargo test -p perch-core` | 1349 passed, 0 failed |
| `cargo test -p perchd` | all passed |
| `cargo test -p perch-native --lib` | 371 passed, 0 failed |
| `cargo test -p perch-native --test browser_consent_window` | ok |
| `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit` (hidden window) | ok |
| `cargo clippy --workspace --all-targets` | no warnings in changed files; only pre-existing ones elsewhere |
| `npm run build` | ok |
| `npm test` | 1612 passed, 4 failed: all 4 in `chromeViews.test.tsx`, which fails the same way with main's protocol.ts (pre-existing) |

## Review

The reviewer was pi `openai-codex/gpt-6.2-sol` at high thinking, over 3 rounds. Each round returned REQUEST_CHANGES:

- Round 1: [review-261130-browser-p2-round-1.md](review-261130-browser-p2-round-1.md)
- Round 2: [review-261130-browser-p2-round-2.md](review-261130-browser-p2-round-2.md)
- Round 3: [review-261130-browser-p2-round-3.md](review-261130-browser-p2-round-3.md)

All blocker and important findings from rounds 1 and 2 were fixed, except two:

- Default keys for the consent shortcuts (below).
- `tabs` posting activity: rejected, because `tabs` reads no page and activity belongs to a page.

Round 3's findings 1 to 6 and 8 were fixed and tested after that round, but no reviewer saw those fixes, because
the gate allows 3 rounds:

1. Page-grabbed keys are kept out until the person uses the page, with no time limit.
2. The run's token is checked before each send.
3. A refused reuse leaves the address that later windows are told.
4. `type` stops with `navigated` when the page moves mid-way.
5. The CLI waits 300 s, because a `goto` can ask twice.
6. A late Allow grants nothing.
8. Stop is gated on a core that sent grants or cards.

## Deferred or left to the owner

- **Live agent runs** (`claude-haiku-4-5` and `gpt-5.6-luna`) were not done, because they need a shown window.
  This command is for the owner to run once this branch is installed. It takes focus. Check the model banner before
  prompting. Only the signed app bundle answers a card, so it runs the installed app's executable; a development
  build (`cargo run`) shows no card by design.

  ```sh
  cd /Users/hwiii/.perch/worktrees/perch/browser-phase-2-consent-and-actions
  T=$(mktemp -d) && mkdir -p $T/site && printf "<title>Act</title><form action=/done><label>Query <input name=q></label><button>Send</button></form>" > $T/site/index.html
  (cd $T/site && python3 -m http.server 3000 --bind 127.0.0.1) &
  PERCH_DB=$T/perch.db PERCH_HOSTS=$T/hosts.json PERCHD_DIR=$T/perchd PERCH_SETTINGS=$T/settings.json /Applications/perch.app/Contents/MacOS/perch-native
  ```

  Steps:
  1. In the window, open a browser tab at `http://localhost:3000/`.
  2. Start a Claude session on `claude-haiku-4-5` and ask it to use `perch browser` to fill Query with "hello"
     and send the form.
  3. Answer the card with Allow, and confirm that the form reached `/done?q=hello`, that the agent bar named
     Claude, and that Stop ended the grant.
  4. Repeat with a Codex session on `gpt-5.6-luna`.
  5. Stop the server (`kill %1`) and remove `$T`.
- **Keyboard access to the card:** the owner ruled out consent shortcuts (DECISIONS 2026-12-01). The card's buttons
  are named buttons in the accessibility tree, which VoiceOver and Full Keyboard Access reach, but the native app has
  no Tab traversal of its own.
- **The trusted-input spike** was not done. Actions use DOM events and report `synthetic: true`.
- **A `viewport` verb** is deferred.
- **The memory budget** was not measured.
- **The keyboard gap is not fully closed.** While a page holds the keyboard it grabbed, a menu-bar Edit command (a
  mouse choice, not a key) still goes to the page, until the window's next page event or frame takes the keyboard
  back.
- **`type` stopping on a moved page** is covered by its logic only. The WebKit probe does not exercise it.


## Rounds 4 to 6 (2026-12-01)

The lead's round 4 findings 2 to 11 are fixed (cb21ba24). Rounds 5 and 6 used the code-review fallback because pi was out of usage ("Codex error: The usage limit has been reached"). Their confirmed findings are fixed in 51d6e6d9 and 3334e155, each with a test. The WebKit probe also found that shot and PDF replies dropped the closed shadow root count, which would have refused every picture of a non-local page; that is fixed too.

Open for decisions:

- Who may answer a card. The local UI token in `core.json` lets a same-user agent answer its own card. The options are (A) a consent secret in the login Keychain readable only by the signed app, or (B) the core checking the code signature of the peer process (ARCHITECTURE, "Who may answer a card").
- The closed shadow root rule fails closed, so pictures and PDFs of most non-local sites that use light-DOM custom elements are refused (round 6, finding 2).
- Two nits are deferred: a stale card after a watch race, and `target()` choosing an older window.

## Rounds 7 and 8, and the owner's decisions (2026-12-01)

Main was merged (34ffdfc8), keeping both DECISIONS entries. The owner's three decisions are built:

- **Only the signed Perch app answers a card** (409909d5). The core finds the process at the other end of a loopback
  connection with `lsof` and checks its running code against the designated requirement of the app bundle the core
  runs from. It checks again for every consent message, confirms the same processes still hold the connection, and
  fails closed. `consent_signature` proves both sides with a real core in an ad hoc signed bundle: the bundle's
  executable watches and stops, while a process outside it, and a signed connection that never watched, are ignored.
  Option A, a Keychain secret, comes after notarization (`ponytail` note in `peer_signature.rs`).
- **Closed shadow roots** (514f5a87): a picture or PDF of a non-local page that may show one waits on a card for that
  site. An Allow covers that site's pictures for the run (grant `pictures`). Local pages are unchanged.
- **No keyboard shortcuts for consent cards** (dd267684): only the card's buttons answer, and Stop keeps the person's
  own key.

Round 7 (pi `gpt-6.2-sol`, REQUEST_CHANGES) findings 2 to 6 and 8 are fixed in f02cd779. Round 8 (the code-review
fallback, because pi was out of usage) is fixed in the commit after it, with tests; no reviewer saw those fixes.
Details are in [round 7](review-261201-browser-p2-round-7.md) and [round 8](review-261201-browser-p2-round-8.md).

Checks after round 8: `cargo fmt --check` clean; perch-core 1381 passed; perchd passed; perch-native lib 382 passed;
`browser_consent_window`, `browser_tabs_window`, `consent_signature` and the WebKit probe ok (the probe ran after
round 7; round 8 did not touch the page or view code). Clippy has no warnings in changed files. `npm test` still has the
4 pre-existing `chromeViews.test.tsx` failures that main has.

Open for the owner:

- The closed shadow root count is a heuristic. It does not see a closed root on a built-in element with no children,
  or one that slots its children (round 7, finding 1). Flagging every empty box would ask on nearly every site, and a
  sound count needs WebKit's own trees.
- In-app Tab traversal to the card (round 7, finding 7), weighed against anything that posts real keys answering.
- Only the signed app answers, so the web UI, the Tauri app, remote cores reached through the hub, development builds
  and an ad hoc clone cannot answer a card. The phone answering cards is future work.

## Rounds 9 and 10 (2026-12-01)

Round 9 (the [lead's review](review-261201-browser-p2-round-9-lead.md), REQUEST_CHANGES) showed that the consent gate
could be bypassed: `lsof` named who held the socket, not who sent on it, and the release app honoured test mode. Its
seven fixes are in 8952fa9d..731c3b47:

- Consent now goes only over `consent.sock` in the core's daemon directory. Each connection is checked once, as it
  connects, by the audit token of the process that connected. The check is pinned to the cdhash of the bundle's main
  executable.
- No WebSocket, and so no relay, carries consent.
- Release builds ignore test mode, unless built with the `test-mode` feature.
- Every picture or PDF of a page that is not local asks the Pictures card first.
- A card's buttons ignore clicks for a second.
- The claims in DECISIONS, ARCHITECTURE and `peer_signature.rs` now say honestly what the gate stops.

Round 10 ([record](review-261201-browser-p2-round-10.md)) was code-review at high effort, the fallback after pi hit
its usage limit. Its 2 important findings and 5 nits are fixed in the commit after 731c3b47:

- A Stop is answered with `browser.stopped` on the channel the commands use, under the lock each send's last check
  holds.
- The core takes a new build signed the same way after an update.
- The window reopens a closed consent link and drops its stale cards.
- A card that was covered settles again.
- The core leaves a live socket alone, refuses a socket path that is too long, and rate-limits its log line.

Checks after round 10:

- perch-core: 1384 passed. perchd passed.
- perch-native: the lib tests (384) and the binary tests (11) passed.
- The consent, tabs and signature window tests and the WebKit probe passed.
- The release check `cargo test -p perch-native --release --bin perch-native test_mode` passed after round 9's fixes.
- clippy reported no new warnings, and fmt was clean.
- `npm run build` passed, and `npm test` showed only the 4 known `chromeViews` failures.

## Rounds 11 and 12 (2026-12-01)

Round 11 (the [lead's review](review-261201-browser-p2-round-11-lead.md), REQUEST_CHANGES) showed that a core that is
not the real one could act in the person's pages: `core.json`, `~/.perch` and the bundle belong to the user, and the
window ran any script a core sent. Fixed in d80b3e66 and 2ab27348:

- The core's requirement is its own signer (leaf certificate; an ad hoc core binds only the cdhash), the app's
  identifier and the main executable's cdhash, read once at start. Nothing missing loosens it, and the runtime re-pin
  is gone, since both install scripts restart the core. `consent_signature` now signs with a throwaway identity in a
  keychain of its own, and an ad hoc binary swapped into the bundle with `CodeResources` removed is refused before and
  after a core restart. That also closes the round's nit about older builds kept in `~/.perch/replaced-apps`.
- The window runs only the page scripts it ships (`browser.own-scripts.v1`): the core sends the call, never code, and
  the window sets the action's site, destination and secret-field rule from the page it shows. It keeps the grants
  the person gave in it by Allow and refuses `no_window_grant` without one. Stop clears them first.
  `browser_consent_window` sends an action and code from a fake core for a run with no Allow there: nothing runs.
- The window checks the consent socket's listener: the pid in `core.json`, the bundle's `perch-core`, the same
  signer and the cdhash found at launch. Until the checked link is up, the bar says Stop can't reach the core and
  nothing acts on the window's pages.
- A card's wait counts only while its window is active.

Round 12 ([record](review-261201-browser-p2-round-12.md)) was pi (`gpt-6.2-sol`, high): REQUEST_CHANGES, 3 blockers
and 5 important findings. Fixed in 0c68f942:

- An agent-opened page loads only on an Allow given in that window, and a new WebSocket connection clears the
  window's Allows.
- Cards and grants come only over the checked link, never the WebSocket.
- A read is pinned to the site the window shows, so a redirect the window has not seen yet answers
  `origin_changed`. The WebKit probe checks this.
- On `no_window_grant` the core forgets the run's grants for that page, so the next try asks the person again,
  instead of leaving the run stuck when the Allow was given in another window or before a reconnect.
- The requirement is read once as the core starts listening; a failed read passes nobody until it restarts. An ad
  hoc core still binds only the cdhash, as the lead specified.
- The click that activates the window answers no card, and any activation change starts the wait again. A mutation
  check confirmed the window test catches it.
- The live-run instructions now use the installed app's executable, because `cargo run` answers no card by design.
  The live runs, the memory budget and the trusted-input spike stay with the owner.

Checks after round 12:

- perch-core: 1387 passed. perch-native lib: 386 passed.
- The consent, tabs, terminal and signature window tests passed. The WebKit probe passed in 4 of its last 6 runs. The
  2 failures were its console-flood check ("the hook reads nothing of a logged object"), which waits up to 10 s for a
  page title; that code was not touched.
- clippy reported no warnings in touched files, and fmt was clean.
- `npm run build` passed, and `npm test` showed only the 4 known `chromeViews` failures.

## Rounds 13 and 14 (2026-12-01)

Round 13 (the [lead's review](review-261201-browser-p2-round-13-lead.md), REQUEST_CHANGES) found 1 blocker, 2 important
findings and 2 nits, and asked whether a relaying proxy on the WebSocket port was accepted. Fixed in d8705f0e,
0c89b8c9 and 38d45c61:

- Agents' browser channel now rides only the checked consent link. The window reports its pages and answers over
  it, and takes commands, Stop's marker, opens and activity only from it, never its WebSocket. The core serves the
  link in `agent_consent::link`. The client's own disconnect clears the window's Allows, cards and grants before
  the next connection says anything. While the link is down, an Allow records nothing and nothing acts. A client
  test drops a real connection and reconnects to a fake core that never sends `server.info`: nothing reaches the
  window, and it sends that core no pages or answers.
- A card about a page shows only in the window holding it. A refused destination
  (`no_window_grant_destination`) makes the core forget that site's grant. Each window answers an `open`, and when
  none makes it, nothing opens and the site's grant is forgotten. Both have core tests.
- The window opens only agent-form keys, and it takes no picture or PDF of a page showing another site's frame or a
  secret field. The WebKit probe checks both refusals.
- A mod's `run` loads no address in the person's pages outside their own click or key in that mod. Typing in the
  address field (`browser.addressChange`) carries no gesture in gpui-kit, so it is a follow-up in the phase file.

Round 14 ([record](review-261201-browser-p2-round-14.md)): pi stopped at its usage limit, so the `code-review` skill at
high effort ran instead. It found 2 important issues (a card stranded when its window's link reopens, and a ghost
page slot after a refused open), 4 nits and 1 pre-existing loop (Back to a blank history entry). All are fixed in
23d5fdb5.

Checks after round 14:

- perch-core: 1391 passed. perch-native lib: 388 passed.
- The consent, tabs, notes, terminal, signature and mods window tests passed.
- The WebKit probe passed 3 of its last 4 runs. The failed run's check was "Shift+Tab with no focus of the
  agent's goes to the last element". It passed on both reruns, with no view or probe code changed in between.
- clippy reported no warnings in touched files, and fmt was clean.
- `npm run build` passed, and `npm test` showed only the 4 known `chromeViews` failures.
