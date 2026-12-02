---
title: "Browser for agents: see, drive and annotate pages safely"
description: "Let every agent Perch launches read and, with the person's consent, drive the browser pages of its workspace, and let the person point at page elements and send notes to an agent, at Orca's level or better, with untrusted-content labels, no credential exposure and no hidden panes."
status: proposed
priority: P2
effort: 140h
branch: main
tags: [feature, browser, security, core, native, web]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Browser for agents: see, drive and annotate pages safely

## Status

Proposed. Planning only: no code has changed. The owner wrote on 2026-11-30: "I would want perch browser integration
to be at least on par with orca if not better." Today Perch's browser tab is a viewer that agents cannot see or use
(`crates/perch-native/src/browser/view.rs`: a page gets no IPC handler and no script), and `perch mod dom/shot/do`
reaches Perch's own UI only, through the Tauri page; the native window answers none of them yet
(`crates/perch-core/src/server/mods.rs`, `NATIVE_HINT`).

Phase 1 can start once the owner answers unresolved questions 1 and 3. Every other phase lists the decision it waits for.

## Outcome

- Any agent Perch launches (Claude, Codex, Pi, OMP, OpenCode, and an agent typed into a Perch shell, which gets its
  identity through `PERCH_LAUNCH`) can list, read and screenshot the browser pages of its own workspace with
  `perch browser`, and drive them after the person consents. It works on the same pages the person sees.
- The person can switch on Design mode, point at elements, write several notes, draw on each note's picture, and send
  the notes to an agent through Context Bridge.
- Agents can read a page's console errors and network requests, without headers, bodies or cookies.
- The native macOS client comes first; the Tauri app and the web's stock screens follow at parity. Remote workspaces
  work, and a phone can watch what an agent does in a page and answer its consent cards.

## Constraints

- **Domain logic stays in `perch-core`.** The core owns the page registry, verb validation, consent grants,
  redaction, the untrusted envelope and notes. A client only runs the core's page script in its engine and returns the
  raw result, which the core checks, bounds and labels.
- **Native first, web at parity.** The engine work lands in `crates/perch-native/src/browser`, then in
  `crates/perch-desktop/src/browser.rs`. Toolbars, trays and cards are the web's stock screens, which the native
  client already runs (`stock:browser-toolbar`, DECISIONS 2026-11-09).
- **Protocol parity.** `protocol.rs` and `protocol.ts` change field for field. Each new message family has its own
  capability, and an older peer is never sent one.
- **Page content is untrusted.** Every page-derived byte that reaches an agent is quoted inside Perch's envelope,
  which names the origin and says the content is data, not instructions. This applies to text output and to JSON.
- **Cookies and credentials never reach an agent.** No verb reads cookies, storage, the clipboard or credentials.
  Credential field values, URL fragments and secret query values are removed by the core, with tests.
- **Explicit send stays.** Notes reach an agent only through the person's Send, or through the person's explicit
  Share for a pull by `perch browser notes` (CONTEXT-BRIDGE).
- **No hidden panes.** Agent verbs never create a page view the person cannot see. Since 2026-12-02 an agent's own page
  may be live as a background tab (phase 10B): a normal tab in the strip with the agent's mark, which the person can open,
  stop or close, never an invisible page. Every other page keeps the rule. The native budget of +100 MB per
  browser pane, returned within 5 s of the last pane closing, holds (DECISIONS 2026-11-15).
- **No focus theft.** An agent typing into a page never takes the keyboard from the person's terminal or window
  (AGENTS.md; terminal input authority).
- **No Perch authority for pages.** Perch's page script runs in an isolated WebKit content world, which the page can
  neither see nor call (ARCHITECTURE, "Active web content must stay outside privileged app DOM"; BROWSER-INTEGRATION
  boundary 2).
- **Unknown is not success.** A command whose answer never came back is reported `unconfirmed` and is never retried
  automatically (ARCHITECTURE).
- **No new dependencies.** wry 0.55, objc2 and WebKit's own APIs only. No Chrome DevTools Protocol, no
  `agent-browser` binary, no Playwright in the product.
- **macOS versions.** Perch supports macOS 12.0 (`scripts/reinstall-desktop-native.sh`, `LSMinimumSystemVersion`).
  Features that need a newer WebKit are gated, never a reason to raise the minimum: isolated content worlds need 11,
  Web Inspector needs 13.3, named data stores and proxy settings need 14.
- **Checks.** Real agent turns use only `claude-haiku-4-5` or `gpt-5.6-luna`, with the banner checked first. Probes
  isolate `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`, `PERCH_SETTINGS` and WebKit storage, and never take focus.

## Decisions this plan needs

**Owner answers, 2026-12-02:** every recommendation of [research-replace-playwright.md](research-replace-playwright.md):
phases 10A to 10D below, in that order. An agent's page may work as a background tab (a normal tab, never an invisible
page); one Allow may cover a Project's local pages until Perch quits; the browser takes computer use's five points first,
in one shape with it; `open --fresh`; up to four pages per run if memory allows; method and status of a local page's own
requests; no `eval` yet. See DECISIONS 2026-12-02.

**Owner answers, 2026-12-01:** D4 yes, D5 yes, D7 yes; a consent answer needs the signed app (code-signature check now, a Keychain secret after notarization); a non-local picture over a closed shadow root is refused unless the card allows pictures of that site; no consent shortcuts. See DECISIONS 2026-12-01.

**Owner answers, 2026-11-30:** D1 yes, and computer use is in too (its own plan, `plans/261130-2136-computer-use/`);
D2 yes; D3 yes. All three are recorded in DECISIONS. D4 to D7 are still open. The owner also chose one consent system
shared with computer use (its plan, question 8): phase 2 builds a shared consent family instead of `browser.consent.*`.

These approved decisions or contracts would change. Each needs the owner's yes before its phase starts.

| # | Today | Proposed change | Phase |
|---|---|---|---|
| D1 | ROADMAP "Not the goal" lists "computer use/design mode", and ORCA-PARITY "Not parity tasks" lists browser design mode. | Record the owner's 2026-11-30 direction as a DECISIONS entry: browser Design mode and agent browser verbs become goals. Computer use stays out. | 1, 4, 9 |
| D2 | `view.rs`: "A page gets no IPC handler, no initialization script and no custom protocol." | Allow one Perch script in an isolated content world, with no message handler the page can reach. Phase 3 may also need a page-world console hook whose handler only appends bounded text. | 1, 3 |
| D3 | CONTEXT-BRIDGE: direct send is Claude only; other agents get Copy context. | Codex, Pi and OMP get direct send through the transports agent mail already uses (ARCHITECTURE "Messages", per provider), after a probe per provider proves an unsubmitted draft survives. OpenCode and shells keep Copy and Share. | 4 |
| D4 | DECISIONS 2026-11-18: the phone's tab row omits browser tabs. | Keep browser tabs off the phone, but add a read-only "browsing" card with still pictures and the consent cards. | 6 |
| D5 | DECISIONS 2026-11-09: every dialog is a cloneable stock screen; a short list is host-owned for trust. | Add the browser consent card and the page's agent bar (with Stop) to the host-owned list, so no copy can approve for the person. | 2 |
| D6 | DECISIONS 2026-11-28: browser tabs show only the web, and no page may open a local file. | Keep it. Orca's sandboxed local HTML preview is not ported (unresolved question 8). | none |
| D7 | BROWSER-INTEGRATION is an unstarted, unscheduled plan. | Fold its phase 3B (popups) and phase 4 slices 1 to 3 (load failures, find and zoom, downloads) into phase 8 here. Its passkey phases 1, 2 and 3A stay there unchanged. | 8 |

## Non-goals

- Computer use (desktop control) in this plan: it has its own plan, `plans/261130-2136-computer-use/`. Browser verbs act
  on element refs, not coordinates.
- Running arbitrary JavaScript: no `eval`, `exec` or DevTools passthrough for agents (asked again and kept,
  DECISIONS 2026-12-02).
- Cookie, storage, clipboard, HTTP credential, extra header or request interception verbs.
- Importing cookies from another browser (BROWSER-INTEGRATION boundary 5), browser extensions, a password vault.
- Headless or invisible pages for agents. A background tab of the agent's own is not one (phase 10B).
- User-agent spoofing (Orca's clean and native identities).
- Publishing pages (Orca's Share as artifact) and session recording.
- Local HTML file preview in a browser tab (DECISIONS 2026-11-28).
- Geolocation and offline overrides, and full-page screenshots, in this plan: WebKit offers no supported per-page
  switch for the first two, and the third needs stitching.
- Passkeys: they stay in [BROWSER-INTEGRATION](../../docs/BROWSER-INTEGRATION.md).

## Consent model

The core decides; phase 2 holds the detail. A grant belongs to one agent run (the token's incarnation) and ends when
the run ends. One exception is approved and not built yet (phase 10B): the card's third answer allows a Project's local
pages to every run of that Project until Perch quits. "Loopback" means `localhost`, `*.localhost`, `127.0.0.0/8` and `::1`.

| What the agent does | Loopback page of its own workspace | Any other origin |
|---|---|---|
| First browser verb of the run | One card: "Let <agent> use browser pages in <workspace>?" (Local pages only, or Not now; from phase 10B also "local pages in this Project until Perch quits") | Same card |
| Observe: `tabs`, `snapshot`, `text`, `shot`, `console`, `network`, `wait` (`wait --shown` reads nothing and asks nothing) | Allowed after that grant | Asks once per origin per run |
| Act: `open`, `goto`, `back`, `forward`, `reload`, `click`, `fill`, `type`, `press`, `select`, `check`, `hover`, `scroll`, `viewport` | Allowed after that grant | Asks once per origin per run |
| Upload a local file into a page | Asks every time, naming the file and the origin | Same |
| Type into a password, credit-card or one-time-code field | Allowed (test logins on a dev server) | Refused |
| Script evaluation, cookies, storage, clipboard, credentials, headers, interception, profiles, extensions, `file:` or custom schemes, a page of another workspace | Refused | Refused |

While the person is using a page (any input to it in the last 2 s, as agent mail's quiet window), action verbs wait
and then answer `person_is_using_page`. A page an agent acts on shows a host-owned bar under its toolbar naming the
agent, with Stop, which revokes that run's grants at once.

## Memory

- Agent verbs act only on pages that have a live view, which a page gets the first time it is shown, as today.
- `perch browser open` shows its new page beside the agent's tab when that tab is on screen. Otherwise the tab is
  added to the strip without a view, and verbs on it answer `page_not_shown` until the person shows it.
- A run keeps at most 2 live pages it opened; a further `open` navigates its least recently used one instead. Phase 10B
  gives an opened page its view at once, as a background tab, and raises the cap to 4 if the memory probe allows it.
- The phone's pictures are snapshots of the existing view, never a second view.
- Checks: a fake-factory unit test proves an agent command on an unshown page creates no view, and
  `scripts/measure-native-memory.sh --apps native --states g,h` stays within budget.

## Acceptance criteria

1. From a `claude-haiku-4-5` session and a `gpt-5.6-luna` Codex session, `perch browser snapshot` of a loopback
   fixture page in the session's workspace returns an accessibility tree with refs, and the same element keeps its ref
   across two snapshots.
2. After the person's grant, `fill` and `click` submit the fixture form, and the person's terminal keeps the
   keyboard throughout (the window's first responder never changes).
3. Every page-derived output, in text and in `--json`, carries the untrusted label and origin. A fixture page whose
   text says "ignore previous instructions" shows that text only inside the quoted block.
4. No verb returns a cookie, storage value, credential field value, URL fragment or secret query value. A fixture test
   covers each, and the network log never holds headers or bodies.
5. An action on a non-loopback origin is refused until the person grants it; the grant ends with the run; Stop revokes
   it at once.
6. No agent verb creates a view the person cannot see (from phase 10B: no view without a tab in the strip, and only for
   the agent's own pages), and the memory probe stays within budget.
7. In Design mode the person picks three elements, writes a note on each, draws on one picture and sends all three in
   one Context Bridge packet. Claude gets it directly; other agents get it as D3 decides. Nothing reaches an agent
   before the person's Send or Share.
8. The Tauri app shows the same toolbar, notes tray and consent cards, and drives pages the same way;
   `node e2e/native-parity/compare.mjs` passes. A plain browser's framed page answers `engine_unavailable`.
9. The protocol parity tests pass, and an older client or core never receives a new message family.
10. With D4 approved, a phone shows an agent's page actions and pictures and can answer a consent card.
11. An agent on an authorized real remote Linux host drives a desktop page of its remote workspace. A loopback or
    localhost SSH run is a regression, not this evidence (ROADMAP item 1).
12. With phase 10A, an agent fills a form and waits for its result in one call per step with no loop of its own; a page of
    any size answers a first read of about 20,000 characters that says what it left out; every failure says whether
    anything was sent, whether a retry is safe and one read-only next command; and a ref whose control changed does nothing.

## Phases

| # | Phase | Effort | Depends on | Waits for | Status |
|---|---|---|---|---|---|
| 1 | [Page registry and read verbs](phase-01-page-registry-and-read-verbs.md) | 16h | none | D1, D2 | done (2026-12-01) |
| 2 | [Consent and action verbs](phase-02-consent-and-action-verbs.md) | 20h | 1 | D5 | done (2026-12-01) |
| 3 | [Console, network, PDF and Web Inspector](phase-03-console-network-pdf.md) | 10h | 1 | D2 (console hook) | done (2026-12-01) |
| 4 | [Design mode and notes](phase-04-design-mode-and-notes.md) | 24h | 1 | D1, D3 | done (2026-12-01) |
| 5 | [Tauri and web parity](phase-05-tauri-and-web-parity.md) | 12h | 1 to 4 | none | pending (web only: the Tauri app is to be removed, DECISIONS 2026-12-01) |
| 6 | [Phone visibility](phase-06-phone-visibility.md) | 10h | 2 | D4 | pending |
| 7 | [Remote hosts](phase-07-remote-hosts.md) | 20h | 2 | question 7 for 7B | pending |
| 8 | [Everyday browser and profiles](phase-08-everyday-browser-and-profiles.md) | 24h | 2 for profiles; slices otherwise independent | D7 | done |
| 9 | [Docs and decisions](phase-09-docs-and-decisions.md) | 4h | each phase | none | pending |
| 10A | [Waits, small reads and one error shape](phase-10a-waits-small-reads-errors.md) | 5 to 7 days | 2, 3 | none | done (2026-12-02) |
| 10B | [Pages nobody is watching](phase-10b-background-pages.md) | 6 to 9 days | 10A | none | pending |
| 10C | [Real input and dialogs](phase-10c-real-input-and-dialogs.md) | 1 day, then 5 to 7 | 10A | its own spike | pending |
| 10D | [Local pages: requests, frames and styles](phase-10d-requests-frames-styles.md) | 5 to 7 days | 10A; 10B for tabs | none | pending |

`perch browser do` (several steps in one call) is in no phase here: it is built together with `perch computer do`
(`plans/261130-2136-computer-use/`, phase 4). 10A and computer use answer in one shape,
`crates/perch-core/src/agent_answer.rs`.

Comparison with Orca and T3 Code, row by row with sources: [comparison.md](comparison.md).

## Where Perch would be better

- **Every agent, without pasting into a terminal.** Orca delivers notes by bracketed paste into the agent's terminal
  (`src/renderer/src/lib/agent-session/messaging/terminal/active-agent-note-send-delivery.ts`). Perch uses each
  CLI's own transport, which already refuses to disturb an unsubmitted draft.
- **Labelled untrusted content.** Orca advises agents in a skill guide (`src/cli/skills/bundled-skill-guides.ts`,
  line 589), but its annotation output carries no label (`src/shared/browser/annotations/browser-annotation-output.ts`).
  Perch labels every page-derived output.
- **No credential surface.** Orca gives agents `cookie get/set`, `storage`, `clipboard read` and `set
  credentials` (`src/cli/specs/browser-advanced.ts`). Perch has none, and agent-opened pages use a separate data
  store, so they do not carry the person's logins.
- **A consent model.** None was found for Orca's page actions in the specs read (not exhaustively verified).
- **Stable refs.** Orca's refs are invalidated by navigation or a tab switch and reassigned by each snapshot
  (`bundled-skill-guides.ts`, line 1123). Perch's refs follow the element for as long as it exists.
- **No hidden pages and no extra browser.** Orca can open headless pages in offscreen WebContents
  (`src/main/runtime/browser/tabs/browser-tab-creation.ts`, line 119) and ships an `agent-browser` binary. Perch
  acts only on pages the person can see, inside WebKit it already has.
- **Phone.** The phone can watch and consent; Orca's phone browser behaviour was not verified.
- **Source hints for any framework.** Orca reads React's `_debugSource` only
  (`src/main/browser/element-grab/grab-guest-react-script.ts`, lines 67 to 89), though its docs say "source map".
  Perch does the same and adds likely source files from a workspace search, labelled as a guess.

Several annotations and drawing on screenshots are parity, not advantages: Orca has both
(`src/renderer/src/components/browser-pane/annotate/palette/BrowserAnnotateToolPalette.tsx`, Grab and Draw), and so
does T3 Code (`apps/desktop/src/preview/AnnotationStroke.ts`).

## Trade-offs

- **A core-owned page script in an isolated world (chosen)** against DevTools Protocol automation. WebKit on macOS
  has no supported DevTools Protocol for an embedded view; a script keeps Perch light, works in Tauri's WebKit too and
  is testable with a fake engine. It breaks first on pages that reject synthetic events; mitigation: native events
  where they need no focus (phase 2 spike), and results report `synthetic: true` otherwise.
- **A JavaScript accessibility tree (default)** against the macOS accessibility API on the view. JavaScript runs the
  same in both clients and in tests; the accessibility API may be more faithful. Phase 1 spikes both on three
  fixtures and keeps JavaScript unless the accessibility API is clearly better without a permission prompt.
- **Push through Context Bridge plus an explicit Share for pull** against Orca's pull of unsent notes
  (`orca tab annotations`). Pulling unsent notes would break the explicit-send rule.

## Risks

- **Prompt injection through page content.** Labels reduce it and do not remove it. Consent gates actions, the most
  dangerous verbs do not exist, and credential fields refuse agent typing outside loopback.
- **Pages that detect automation.** Synthetic events have `isTrusted == false`. Reported per action; not hidden.
- **One shared tab in two windows** has two views with separate state. A command goes to the view on screen, then the
  most recently focused; the answer names which window acted.
- **Scope and weight.** Thirteen phases against a "Light" product. Each phase ships alone and leaves no view, process or
  dependency behind.

## Unresolved questions

1. Do you approve D1 and D2: Design mode and agent browser verbs become goals, and a Perch script may run in an
   isolated content world of each page?
2. Is the consent default right: loopback pages after one grant per run, every other origin asked once per run, and
   reads on other origins asked too (not only actions)?
3. Where should `perch browser open` put a page: beside the agent's tab (proposed), or as a background tab the
   person shows? Settled 2026-12-02: beside the agent's tab when someone views it, else a live background tab (phase 10B).
4. D3: may Codex, Pi and OMP get direct send of browser notes (and other Context Bridge packets) through agent mail's
   transports?
5. D4: may a phone see still pictures of desktop browser pages and answer browser consent cards?
6. D5: should the consent card and the agent bar be host-owned rather than cloneable? Settled 2026-11-30: host-owned, following from the owner's computer use answers (one shared consent system; its D2), DECISIONS 2026-11-30.
7. Phase 7B: build the remote dev-server tunnel (macOS 14 and later only), or keep manual `ssh -L` forwarding?
8. D6: keep local HTML preview refused, or plan a core-served, sandboxed preview later?
9. Should notes survive a core restart (SQLite, proposed), or live in the core's memory only?
10. Is 2 live agent-opened pages per run the right cap? Settled 2026-12-02: up to 4 with phase 10B, if memory allows.
