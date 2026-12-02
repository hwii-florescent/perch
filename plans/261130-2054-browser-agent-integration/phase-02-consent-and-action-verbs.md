---
phase: 2
title: "Consent and action verbs"
status: done
priority: P2
effort: "20h"
dependencies: [1]
---

# Phase 2: Consent and action verbs

Status: done, approved by the lead's round 15 check (one nit, fixed in 7a2593cc), and main merged in f82d3d57. Rounds 11 to 14 were fixed as recorded in the report. Typing in a mod's address field stays a follow-up. 2026-12-01

Changed since by the owner (DECISIONS 2026-12-02), and built in later phases, not here: a third answer on the card that
allows a Project's local pages until Perch quits, an agent's page as a background tab, and up to four pages per run
([10B](phase-10b-background-pages.md)); waits, one failure shape and the check of a ref's role and name before acting
([10A](phase-10a-waits-small-reads-errors.md)); the trusted-input spike this phase planned and did not run
([10C](phase-10c-real-input-and-dialogs.md)).

Agents can navigate and act on pages after the person's grant, without taking the person's keyboard, and every action
reports what it changed.

## Files to touch

- Modify `crates/perch-core/src/browser_agent.rs` (verb classes, the grant rules as a pure function, the effects
  shape) and `crates/perch-core/src/server/browser_agent.rs` (grants per incarnation, consent requests, the quiet
  window, `open`).
- Modify `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`: `browser.consent.request`,
  `browser.consent.answer`, `browser.consent.revoke` (capability `browser.consent.v1`).
- Modify `crates/perch-core/src/browser_agent_page.js`: actions by ref.
- Create `packages/web/src/components/BrowserConsent.tsx` and `packages/web/src/components/BrowserAgentBar.tsx`
  (host-owned, D5) with tests; create `crates/perch-native/src/workspace/browser_consent.rs` (the native host's card
  and bar).
- Modify `crates/perch-native/src/browser/view.rs` (native events without focus, page input stamp, a separate data
  store for agent-opened pages), `crates/perch-native/src/browser/keys.rs` (stamp the person's input to a page).
- Use the existing calls of `crates/perch-core/src/shared_tabs.rs` to add a browser tab for `open`; no change to its format.
- Modify `crates/perchd/src/agent_cli.rs` and `crates/perchd/src/guide.rs`.

## Steps

1. **Grant rules.** One pure function takes the verb class, the origin, whether it is loopback, the run's grants and
   the field kind, and returns allow, ask (with the card's words) or refuse (with the reason), as the table in
   `plan.md` says. A table-driven test covers every row.
2. **Cards.** The core holds a pending consent per run and origin and broadcasts it; any connected viewer with the
   capability may answer once; the first answer wins. With no viewer able to show it, the verb answers
   `no_window_to_ask`. A card never waits forever: 2 minutes, then `not_answered`. Answers: Allow for this run, Not
   now. The card names the agent, the workspace, the origin and the verb class.
3. **Grants end** when the incarnation's token is revoked (exit or relaunch, `agent_identity.rs`), and at once on the
   agent bar's Stop.
4. **Quiet window.** The native view stamps the time of the person's last input to the page. An action within 2 s of
   it waits up to 5 s, then answers `person_is_using_page`, like agent mail's quiet window (ARCHITECTURE "Messages").
5. **Actions** by ref in the isolated world: `click`, `fill` (native value setter, then `input` and `change`),
   `type` and `press` (insert text and keyboard events), `select`, `check`, `uncheck`, `hover`, `scroll`,
   `focus` inside the page only. Navigation verbs use the existing `PageView::navigate` and `act` and accept only
   `navigable` addresses.
6. **Trusted input spike, one day.** Try native mouse and key events delivered to the page view in-process (as
   `tests/browser_webkit.rs` already builds events without posting them to the screen) without making it first
   responder. Use them where the window's first responder never changes; otherwise use DOM events and report
   `synthetic: true`. The person's terminal must keep the keyboard in every case.
7. **`--expect-url`.** Compare the top-level address just before acting and before each later step; a mismatch
   answers `expected_url_mismatch` with `mayHaveStarted` (Orca, `src/cli/specs/browser-page-target.ts`).
8. **Effects.** After an action, wait up to 1 s for the page to settle and report: address or title changed, a
   download started, a file chooser refused, new console errors (after phase 3), and the snapshot lines that changed.
9. **`open <url>`.** Add a browser tab to the agent's workspace through the shared tabs. If the agent's tab is on
   screen in a window, show the page beside it as a split, never replacing what the person looks at; otherwise answer
   `page_not_shown` and let `wait --shown` wait for the person. At most 2 live agent-opened pages per run; a further
   `open` navigates the least recently used one. Agent-opened pages use a non-persistent WebKit data store
   (available on macOS 12), so they do not carry the person's logins; the tab shows that.
10. **Upload.** `upload --element <ref> <file>` asks every time, naming the file and the origin. The file must be
    inside the agent's workspace (FileService confinement, as Context Bridge reads files).
11. **Activity.** Every verb posts `browser.activity`; the agent bar shows the latest and a short history.
12. **Accessibility.** Cards and the bar are keyboard reachable, have VoiceOver labels and never steal focus from a
    terminal; a waiting card counts as the agent waiting on the person in the sidebar's By status view.

## Validation

- `cargo test -p perch-core agent_consent`: the grant matrix, refusals, revoke, end of run, the 2 minute
  expiry, first answer wins, `no_window_to_ask`.
- `cargo test -p perch-core browser_agent`: quiet window, `--expect-url` mismatch with `mayHaveStarted: false`,
  `open` reuse after the cap.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit`: `fill` and `click` submit the fixture
  form; the window's first responder is the same object before and after; the agent page's store holds none of the
  default store's cookies.
- `npm test -- BrowserConsent BrowserAgentBar`; a native window test `crates/perch-native/tests/browser_consent_window.rs`.
- `cargo test -p perch-native --lib frames_match_the_core_protocol`.
- Live, once each: `claude-haiku-4-5` and `gpt-5.6-luna` sessions open the fixture, get the card, and submit the form.
  Only the signed app bundle answers a card, so this runs the installed app's executable, never `cargo run`.


## Implementation notes

- **One consent family, `agent.consent.*`** (capability `agent.consent.v1`), not `browser.consent.*`: the owner chose
  one consent system shared with computer use, whose phase 3 reuses it. Messages: `agent.consent.watch`, `answer`,
  `revoke` from a window; `agent.consent.request`, `closed`, `grants` from the core, only over the consent socket. No
  WebSocket carries them, a relay connection (`x-perch-relay`) included, so the phone neither watches nor answers until
  phase 6 designs its path.
- **D5 is host-owned**, following from the owner's computer use answers (DECISIONS 2026-11-30).
- **No card** for `tabs` (it lists titles only of pages the run may read) or `wait`. `goto` asks for the destination's
  origin, and for the current one unless the page is blank. Effects of an action that moved to an origin the run may
  not read name the origin only.
- **Trusted input: not done.** The spike was not run; actions use DOM events and answer `synthetic: true`. The
  WebKit probe measured that a script's `focus()` makes the page the window's first responder, so nothing calls it:
  `focus` and Tab move an agent focus kept in the isolated world (with focus events), which `type` and `press` use.
  A page's own script that focuses something in answer to an action is undone by the window
  (`Browsers::keep_keyboard_out` on the next page event or frame, and the key monitor before any key reaches it),
  unless the person gave that page the keyboard since it last went without (a press, picking it; a scroll does not).
- **Navigations run in the page script**, so the `--expect-url` and origin checks and going elsewhere are one step.
- **Older windows** (`browser.pages` without `acts`) are sent no action and no agent page (`window_too_old`, `no_window`).
- **No keyboard shortcut answers a card** (DECISIONS 2026-12-01): only its own buttons. Stop is also the person's own
  key, `agent.consent.stop`, unbound by default; a mod's `run` refuses it, and the palette does not list it (it is a
  screen a mod can clone). The native app has no Tab traversal; the buttons are named buttons in the accessibility
  tree, which VoiceOver and Full Keyboard Access reach. **Open for the owner:** in-app Tab traversal to the card
  (round 7 asked for it); anything that posts real keys could then answer, as with a shortcut.
- **`tabs` posts no activity:** it reads no page (titles only), and activity belongs to a page.
- **A page that focuses something itself** after an agent's action gets the keyboard from WebKit; the key monitor
  sends the next key to the window instead (`keys::may_hold`; the WebKit probe proves it with in-process keys, also
  for a focus the page takes later, after the person went back to the window). The probe cannot place a scroll (AppKit
  gives one made in-process the real cursor's position), so a unit test holds that a scroll gives no keyboard.
- **Stop on a page's bar** ends every run with a grant covering that page, not only the one the bar names.
- **Agent addresses** with a user name, backslash or escaped host are refused, and the page script checks the
  destination origin, so the site asked about is the site WebKit goes to.
- **A run whose token ended** sends nothing more: each send checks the identity table, ahead of the 2 s sweep.
- **A late Allow** (after the card's 2 minutes, before its timer closed it) grants nothing.
- **Stop against queued work:** the core counts each run's Stops and checks token, Stops and grants right before each
  send and after `open`'s card; a window refuses (`stopped`) a command for a session it saw stopped.
- **`back` and `forward`** ask about the history entry they go to, which the window reads from WebKit (`no_history`).
- **Pictures of sites that are not local:** every picture or PDF waits on a card for that site, once per run (grant
  `pictures`, which reaches no page by itself), because no page script can find a closed shadow root reliably; nothing
  is pictured before the Allow. A run that ended or was stopped meanwhile, or a page that moved to another site, is
  given nothing. Local pages are pictured as before.
- **Agent pages are not saved** in the window's state file, which an older client restores.
- **A window's Stop holds commands** of those sessions only until the core answers it with `browser.stopped` on the
  WebSocket the commands come on, under the lock each send's last check holds: every command sent before comes first,
  none goes after, and a session allowed again runs its first command. Grants come over the consent socket, in no
  order with commands, so they release nothing.
- **Origins are written as WebKit writes them** (no default port); an international host is given in its `xn--` form.
- **A key to a secret field** through the agent's focus is refused on a page that is not local, except Tab.
- **Stop comes from the person's key or the bar's button** (`Workspace::run_key`); `run_command`, which mods' screens,
  notifications and the signed app's test mode reach, refuses `agent.consent.*`.
- **A click inside a label for a file field** is refused (`file_chooser`), and an upload path spelled through a
  symlinked directory is still inside its workspace.
- **`open`'s limit** counts pages no window has made yet.
- **The window enforces consent for its own pages**, since `core.json` and the bundle are the user's: it checks that the
  consent socket's listener is the bundle's own core (pid from `core.json`, same signer, cdhash at launch), runs only
  the page scripts it ships (`browser.own-scripts.v1`: the core sends the call, never code), and refuses
  `no_window_grant` any action, non-local read or picture, or upload without an Allow given in that window. Stop clears
  those first; with the link down the bar says Stop can't reach the core. Cards and grants come only over the checked
  link; an agent-opened page loads only on such an Allow; a new WebSocket connection clears them; a read is pinned to
  the site the window shows. On `no_window_grant` the core forgets the run's grants for that page, so the next try
  asks again. `browser_consent_window` sends an action and
  code from a fake core for a run with no Allow there: nothing runs.
- **Agents' browser channel rides the checked consent link only** (round 13): the window reports its pages and
  answers over it, and takes commands, Stop's marker, opens and activity only from it, never its WebSocket. Its own
  disconnect clears its Allows before the next connection says anything; while the link is down nothing acts and an
  Allow records nothing. A card about a page shows only in the window holding it. `no_window_grant_destination` makes
  the core forget the destination's grant (goto, back, forward); each window answers an `open`, and when none makes
  it nothing opens and the site's grant is forgotten. The window opens only agent-form keys and takes no picture or
  PDF of a page showing another site's frame or a secret field. A mod's `run` loads no address in the person's pages
  (`browser.open` with an address, `browser.addressKey`, `browser.choose`) outside the person's own click or key
  it is handling.
- **Follow-up: typing in a mod's address field.** `browser.addressChange` comes from the text input's change event,
  which gpui-kit dispatches without a gesture, so a mod can still set an address field's draft on its own (Enter,
  which loads it, is gated). Closing it means gpui-kit holding the key gesture through the input's change; that is a
  change to the vendored engine, so it waits for the owner.
- **Only this build of the signed Perch app answers a card**, over the consent socket (`peer_signature.rs`,
  `agent_consent::listen`): as it accepts, the core checks the audit token of the process that connected against its
  bundle's designated requirement, the core's own signer and the main executable's cdhash, read once at start and never
  loosened because something is missing; the WebSocket carries no consent. A
  development build, a remote core, the web or Tauri app and the clone app answer nothing. A release build ignores
  test mode (the `test-mode` feature is for measurements), and the card's buttons ignore clicks for a second after it
  appears, moves or was covered where the pointer is, counted while its window is active. `consent_signature` proves it with a real core in a bundle signed by a throwaway identity: the bundle's executable
  answers; this test's executable, the same program in a second bundle signed the same way, a connection that never
  watched and the WebSocket do not. It stops an agent that has the token and runs ordinary commands, not one that
  re-signs or reinstalls Perch or clicks through Accessibility; the Keychain secret after notarization is defence in
  depth.
- **`type` stops** (`navigated`, `mayHaveStarted: true`) when a key it typed moved the page or removed the field.
- **A reused agent page** is announced at its new address to later windows only once the `goto` succeeded.
- **The CLI waits 5 minutes** for a browser verb: a `goto` can ask twice.
- **Web** has `BrowserConsent.tsx` and `BrowserAgentBar.tsx` with tests; the core shows cards only over the consent
  socket, so what the web and the Tauri app show is phase 5's.
- **The phone answering cards** (DECISIONS 2026-12-01) is the phone's own phase; today a phone neither watches nor answers.
- **Deferred:** a `viewport` verb; the live haiku and luna runs need a shown window, so they go back to the owner.

## Risks

- Synthetic events fail on pages that check `isTrusted`; results say so instead of claiming success.
- Card fatigue: grants last the run and cover a whole origin; loopback needs only the first grant.
- A split beside the agent changes the person's layout; unresolved question 3 may switch this to a background tab.
