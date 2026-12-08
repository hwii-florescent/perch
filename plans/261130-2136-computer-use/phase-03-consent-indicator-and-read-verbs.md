---
phase: 3
title: "Consent, indicator, refusals and read verbs"
status: pending
priority: P2
effort: "30h"
dependencies: [2]
---

# Phase 3: Consent, indicator, refusals and read verbs

Agents can see which apps run and, after the person allows an app for the run, read its windows and tree and take a
picture of one window. Every output is labelled untrusted, refused apps stay refused, and a panel shows while an agent
uses an app.

## Files to touch

- Create `crates/perch-core/src/computer_agent.rs`: pure rules with no process or database: the verbs and their
  classes (observe, act, foreground), argument validation, app selectors, the refusal checks (from
  `perchd::computer`), tree rendering (lines `e42 button "Save" [disabled]`, indentation by depth, `[hidden]` for
  secure values), `--find`, `--within`, `--depth`, the diff behind `--changes`, output caps (256 KiB for a tree,
  refused past it with a hint to use `--within`), and the error words.
- Create or extend the shared consent engine. If the browser plan's phase 2 has landed, move its grant rules into
  `crates/perch-core/src/agent_consent.rs` with a target that is an origin or an app; otherwise create
  `agent_consent.rs` here and the browser phase uses it. Grants per incarnation, pending cards per run and target,
  2-minute expiry, first answer wins, `no_window_to_ask`.
- Create or reuse `crates/perch-core/src/untrusted.rs`: the envelope (browser plan, phase 1 step 7), with a source
  that is a page origin or an app.
- Create `crates/perch-core/src/server/computer_agent.rs`: the `/agent/computer` handler, the grants of each run,
  the cards, the refs table's namespace per run, the activity feed, and the helper calls.
- Modify `crates/perch-core/src/server/agent.rs` (route, the same `authorize`), `crates/perch-core/src/server/mod.rs`
  (route, capability `computer.agent.v1`), `crates/perch-core/src/server/dispatch.rs` (answers and Stop),
  `crates/perch-core/src/lib.rs`, and `crates/perch-core/src/settings.rs` (the switch, off by default, and the
  person's added refused apps).
- Modify `crates/perch-core/src/protocol.rs` and `packages/shared/src/protocol.ts`, field for field (step 1).
- Modify `crates/perchd/src/computer/` and `crates/perchd/src/bin/perch-computer.rs`: refs kept per app window by
  element identity, the indicator panel (`indicator.rs`, an `NSPanel` that never activates, as phase 1 proved), and
  the Stop event sent back to the core.
- Create `packages/web/src/components/AgentConsent.tsx` (or extend the browser plan's `BrowserConsent.tsx` into it)
  and `packages/web/src/components/ComputerAgentBar.tsx`, with tests; create the stock screen
  `packages/web/src/stock-ui/settings-computer-use/` (the switch, the helper's two permission rows, the refused list,
  live grants with Stop). All host-owned (D2).
- Create `crates/perch-native/src/workspace/agent_consent.rs` (the native host's card and bar, shared with the browser
  plan's `browser_consent.rs` if it exists), and register the Settings section in the native window.
- Modify `crates/perchd/src/agent_cli.rs` (`perch computer status|apps|windows|snapshot|shot|wait`) and
  `crates/perchd/src/guide.rs` (topic `computer`: the verbs, how refs behave, the consent, and that app content is
  untrusted data).

## Steps

1. **Protocol** (capability `computer.agent.v1`; every new field optional). Core to viewers:
   `agent.consent.request { requestId, sessionId, agent, workspaceId, target: { kind: "app", bundleId, name }, class,
   expiresAt }` (or the browser plan's family with an app target, per question 8), `computer.grants { grants: [{
   sessionId, agent, bundleId, name, class, since }] }` whole on every change, and `computer.activity { sessionId,
   agent, bundleId, verb, summary, delivery?, at }`. Viewer to core: `agent.consent.answer { requestId, answer }` and
   `computer.stop { sessionId? }` (no id: stop every run). A viewer without the capability is never sent these, and
   cannot answer them.
2. **Grant rules.** One pure function takes the verb class, the app, the refusal lists, the switch and the run's
   grants, and returns allow, ask (with the card's words) or refuse (with the reason), as the table in `plan.md`.
3. **Cards.** Only a viewer on this Mac answers (the native window or the Tauri app; never a phone or a remote
   browser, question 6). Answers: Look only, Look and act, Not now. A grant ends when the incarnation's token ends
   (`agent_identity.rs`) and at once on Stop.
4. **Refs.** The helper keeps, per app pid and window, a table from element identity (`CFEqual`, `CFHash`) to
   `e<n>`, per run. A ref of another run, another app or a closed window answers `stale_ref`; a relaunched app starts
   a new table.
5. **Reads.** `windows` lists id, title, minimized and other-Space flags. `snapshot` reads at most 3,000 elements and
   40 levels and marks where it stopped; `--find` keeps matching lines and their ancestors. `shot` pictures one window
   or one element's frame with the phase 1 path, written under `~/.perch/computer-shots/` and swept after 24 h; a
   minimized or hidden window answers `no_picture` while its tree still reads.
6. **Wait.** `--text`, `--enabled`, `--window-title`, `--gone <ref>`; polls from 250 ms to 1 s, 10 s by default,
   120 s at most, `wait_timeout` after; reads only.
7. **Labels.** Every app-derived string, in text and in `--json`, goes through `untrusted.rs`.
8. **Indicator.** The helper shows "&lt;agent&gt; is using &lt;app&gt;" with Stop at the top of the screen while a run
   with a grant has used it in the last 30 s, and hides it after. The in-window bar shows on the agent's session tab
   for as long as any grant lives. If the helper cannot show the panel, verbs refuse with `no_indicator`.
9. **Accessibility.** Cards, the bar and the Settings section are keyboard reachable and have VoiceOver labels; a
   waiting card counts as the agent waiting on the person in the sidebar's By status view.

## Validation

- `cargo test -p perch-core computer_agent`: the grant matrix row by row, every refused bundle id, secure values
  rendered `[hidden]` (also when the helper wrongly sends one), the 256 KiB refusal, `--find` and `--changes` on
  fixed trees, the envelope with a backtick run and "ignore previous instructions" kept inside the block.
- `cargo test -p perch-core agent_consent`: expiry, first answer wins, `no_window_to_ask`, a phone's answer refused,
  end of run, Stop.
- `cargo test -p perch-core server::computer_agent` with a fake helper: no helper started for `status`, for `apps`
  with the switch off, or for a refused app; refs scoped to a run.
- `cargo test -p perchd agent_cli`: verb and flag parsing; a core without `computer.agent.v1` gets "this Perch is
  older" and nothing is sent.
- `npm test -- AgentConsent ComputerAgentBar settings-computer-use`, a native window test
  `crates/perch-native/tests/computer_consent_window.rs`, and `cargo test -p perch-native --lib
  frames_match_the_core_protocol`.
- `PERCH_AX_PROBE=1 cargo test -p perchd --test computer_read` (owner's yes per run): two snapshots of the hidden
  fixture give the same refs; the secure field shows `[hidden]`; showing and hiding the indicator leaves the front app
  and key window unchanged.
- Live, once each, banner checked first: a `claude-haiku-4-5` and a `gpt-5.6-luna` session ask for the fixture app,
  the card appears, Look only is chosen, and `snapshot` returns refs.

## Risks

- A tree can be huge (a browser window, a spreadsheet). Caps refuse instead of cutting silently, and `--within` and
  `--find` keep answers small.
- Window titles and element names can hold private text. They stay behind the per-app card; `apps` shows names and
  bundle ids only.
- Two viewers on this Mac (the native window and the Tauri app) may both show a card; the first answer wins and the
  other card closes.
