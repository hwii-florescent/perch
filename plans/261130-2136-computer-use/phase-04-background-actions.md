---
phase: 4
title: "Background actions"
status: pending
priority: P2
effort: "20h"
dependencies: [3]
---

# Phase 4: Background actions

After the person chooses Look and act for an app, agents can press, set, type into, choose, scroll and run advertised
actions on element refs without bringing the app forward, and every action says what it changed and whether that was
read back.

## Files to touch

- Modify `crates/perch-core/src/computer_agent.rs`: action verbs, their argument rules (text at most 64 KiB, no
  control characters except newline and tab), the refusal of secure fields and of background actions that open menus or
  dialogs, and the effects shape.
- Modify `crates/perch-core/src/server/computer_agent.rs`: run an action, then read the window again, diff, and report.
- Modify `crates/perchd/src/computer/ax.rs` and `crates/perchd/src/bin/perch-computer.rs`: the `act` op with
  `AXPerformAction`, `AXUIElementSetAttributeValue` for `AXValue`, `AXSelectedText` and `AXSelectedTextRange` for
  caret insertion, `AXSelected` for rows and tabs, scroll bars for `scroll`, menu bar items, and a read-back of each.
- Create `crates/perchd/src/computer/launch.rs`: `NSWorkspace` launch with `activates = false`, reporting whether
  the app came forward anyway.
- Modify `crates/perchd/src/agent_cli.rs` (`press`, `set`, `type`, `choose`, `scroll`, `action`, `launch`, with
  `--value-stdin` and `--text-stdin`) and `crates/perchd/src/guide.rs`.

## Steps

1. **Before acting**, the helper checks again: the ref is live and belongs to this run's table, the app is not refused,
   the element is not a secure field, the element is enabled (`element_not_enabled` otherwise), and the session is not
   locked. It records the front app, the key window and the pointer.
2. **Actions.**
   - `press`: `AXPress` (or `AXPick` and `AXConfirm` when that is what the element advertises).
   - `set`: set `AXValue`, then read it back.
   - `type`: insert at that field's caret through `AXSelectedText`, replacing its selection, then read the field back.
   - `choose`: for a pop-up button, combo box or menu, set the value or press the matching child without opening the
     menu over the person.
   - `scroll`: move the nearest scroll bar by pages.
   - `action`: only a name the element lists, never `AXRaise` or `AXShowMenu` (refused as foreground).
   - `launch`: start a closed app in the background; a running app is left alone.
3. **Refused in the background:** a press on a pop-up button or menu button, a button whose title ends in "…", and
   `AXShowMenu`; each answers `needs_foreground` and says whether `choose` fits.
4. **Effects.** Within 1 s after an action, report `delivery` (background unless the front app, key window or pointer
   changed), `verification` (`verified`, or `unverified` with Orca's reasons: action unasserted, suspected noop,
   text mismatch), the changed lines of the window's tree, a new window or sheet, and the app's front state. If the app
   brought itself forward, say so.
5. **Unknown is not success.** No answer in 10 s is `unconfirmed`; the core never repeats an action. An agent that
   sees `unverified (suspected noop)` is told by the guide not to repeat the same press, and that a pointer click
   needs the foreground grant (phase 5).
6. **Activity.** Every action posts `computer.activity`, which keeps the indicator shown and the bar's history current.

## Validation

- `cargo test -p perch-core computer_agent::actions`: argument limits, secure fields refused, the menu and dialog
  refusals, the effects shape, `unconfirmed` on a fake helper that never answers, and no retry.
- `cargo test -p perchd computer`: read-back comparisons (exact, reformatted, missing) map to the right verification
  words.
- `PERCH_AX_PROBE=1 cargo test -p perchd --test computer_act` (owner's yes per run): on the hidden fixture app, `set`
  then `press` change the label, `type` inserts at the caret, `choose` sets the pop-up without opening it, and the
  front app, key window and pointer are the same before and after each action.
- Live, once each, banner checked first: a `claude-haiku-4-5` and a `gpt-5.6-luna` session, given Look and act for the
  fixture app, fill its field and press its button, and report `verified`.

## Risks

- Web and Electron views often ignore `AXPress`; the result says `unverified (suspected noop)`, and phase 5's pointer
  click is the way forward.
- Some apps bring themselves forward on any change; `delivery: foreground` reports it, and the guide tells the agent
  to say so to the person.
- Setting `AXValue` can skip an app's own input handling (validation, autocompletion). Read-back catches a value that
  did not stick; a value that stuck but was not "committed" by the app may need a press of its Save or Return under the
  foreground grant.
