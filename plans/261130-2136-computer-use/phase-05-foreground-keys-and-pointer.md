---
phase: 5
title: "Foreground grant, keys and pointer"
status: pending
priority: P2
effort: "16h"
dependencies: [4]
---

# Phase 5: Foreground grant, keys and pointer

When only keys or a pointer click can do the job, the agent asks; the person allows that app to come to the front for
the run, or once; Perch waits until the person is not typing or moving the pointer, acts, and gives the person their
app and pointer back.

## Files to touch

- Modify `crates/perch-core/src/computer_agent.rs`: the foreground class, `key` chords and their refusals (from
  `perchd::computer`: Cmd+Q, Shift+Cmd+Q, Ctrl+Cmd+Q, Option+Cmd+Esc, Shift+Cmd+Delete, as Orca's list in
  `src/main/computer/action-contracts/computer-blocked-key-combos.ts`, lines 38 to 44, with no override), and `click`
  options (left or right button, one or two clicks).
- Modify `crates/perch-core/src/agent_consent.rs` and `server/computer_agent.rs`: the foreground card (Allow for this
  run, Just this once, Not now) and the quiet window.
- Create `crates/perchd/src/computer/input.rs`: activate the target app, post keys and a pointer click at the ref's
  frame centre with public CoreGraphics events, then restore the person's front app and pointer. If D3 approves, add the
  background path behind a run-time check that fails closed when a symbol is missing.
- Modify `crates/perchd/src/agent_cli.rs` (`key`, `click`, `launch --front`) and `crates/perchd/src/guide.rs`.

## Steps

1. **Ask.** A foreground verb without the grant shows the foreground card for that app; "Just this once" covers one
   verb.
2. **Quiet window.** Before acting, read the seconds since the person's last keyboard or pointer input
   (`CGEventSourceSecondsSinceLastEventType`, as phase 1 confirmed). Under 2 s, wait up to 5 s, then answer
   `person_is_using_computer`. Re-check just before posting.
3. **Act and restore.** Record the front app, its key window and the pointer; activate the target; check that the
   target window is in front and the focused element is the one expected (for `key`, the ref given with `--into`, if
   any, else the app's focused element, which is reported); post; wait for the app to settle (up to 1 s); then
   reactivate the person's app and move the pointer back unless the person moved it meanwhile.
4. **Refusals.** A focused secure field refuses `key`; the system chords are refused; a refused app is refused before
   anything is activated.
5. **Report.** `delivery: foreground`, the verification and changed lines as in phase 4, and whether the person's app
   came back.
6. **D3 path (only if approved).** Deliver keys and clicks to the background window through the private calls,
   checked app by app against the phase 1 matrix; report `delivery: background` only when measured so.

## Validation

- `cargo test -p perch-core computer_agent::foreground`: the card, "Just this once" consumed by one verb, the quiet
  window's wait and refusal, the chord refusals including spelling variants (`cmd+q`, `Command+Q`, `⌘Q`).
- `PERCH_AX_PROBE=1 cargo test -p perchd --test computer_foreground` (owner's yes per run; this probe takes focus, so
  run it only when the owner agrees to step away): `key Return` and `click` on the fixture work, and the previous front
  app and pointer position are restored.
- Live, once, banner checked first: a `claude-haiku-4-5` session asks for the foreground, the card appears, and after
  Allow for this run the fixture's field receives the keys.

## Risks

- Taking the front, even briefly, can catch the person mid-word. The quiet window and the re-check before posting
  reduce it; it cannot be removed, which is why it needs a grant.
- An app that opens a window during the action can keep the front after restore; the result says the person's app did
  not come back.
- Private calls (D3) can break with any macOS update; they are checked at run time and fall back to asking.
