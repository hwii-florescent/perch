# Phase 2 report: the focus ring

Phase 2 is built on branch build-keyboard-navigation-for-native-screens (main merged first) and reviewed: PASS in rounds 2 and 3 by claude opus (claude -p), after a round 1 FAIL by pi (gpt-6.2-sol), whose usage limit then ran out.

## What was built
- describe.mjs: outlineOf puts extra.outline = { w, offset, color } on a node (theme colour kept as a token, dashed, dotted and double drawn solid and reported as approximated, transparent and unreadable colours draw nothing; only styles with no look stay unsupported). The sidebar's report no longer lists outline.
- gpui.mjs: withRing appends one absolute, listener-free child box over the node, inset by the outline's offset and width minus the node's (snapped) borders, with the node's radii plus the distance out. retainKey includes the outline. While tests probe it is named ~focus-ring:<testid or id>; the ~ keeps it out of the parity gate's named elements.
- host.js: files.probing. A press on an input now sets the pointer input before focusing, and HostDocument.focus hides the ring of a control the keyboard had focused when a press lands on it.

## Commits (oldest first, after main)
fb844f74 feat, 20ef17ce, then three fixes for round 1 and 2 findings and for two defects the checks found, and two docs commits (phase status; notes for phase 4).

## Checks, final state
- test:mods-runtime 191 pass (new outline.test.mjs; ring, kept-frame and press tests in gpui.test.mjs, each shown to fail without its fix); npm test 1722 pass; build.mjs --check current; fmt clean; no Rust changed.
- cargo test -p perch-native (whole crate): exit 0 on the final commit.
- Visual parity gate, fresh web and native outputs: 406 of 462 states pass, 54 failing accepted. Two not accepted: settings/general dark and light. They fail identically with phase 2 removed (same numbers on the same web reference), so they are not caused by this phase; a settings row's description wraps differently. Two accepted states, review/empty dark and light, now pass and could come off the accepted list. A first gate run had 76 not accepted failures: the ring's name counted as an extra element (fixed by the ~ prefix), and later the whole-crate run caught a ring on a settings switch after a mouse click (fixed, with tests).

## Review
Round 1 (pi): FAIL, 6 findings. Fixed: border box placement, invisible rings, weak tests. Not fixed, documented in a ponytail comment above withRing: a ring is clipped by its own node's overflow, no ring on raster images or inline elements merged into text, and a ring ignores hover restyling. Round 2 (claude opus) found no stock screen that hits any of those. Rounds 2 and 3: PASS; their minor findings (snapped borders, test strength, a press after a key) are fixed.

## For the lead
- Plan correction: the plan said at rest nothing has the focus so the gate is unchanged; in fact confirm, dialog, select, worktree and other screens autofocus a control, so their ring shows in the native capture, as the web's does.
- I added to the phase 4 file your decision (Tab stays inside an in-screen confirmation, recorded as an accepted difference with the reason) and a note that the ring must be matched to the focused element, since the chat's own permanent outlines share the name form.
- pi's codex model is out of usage, so phase 3 and later reviews will use claude opus unless that changes.

## Unresolved questions
1. Should review/empty be taken off the accepted failures list (it now passes)?
2. settings/general fails the gate on main too; is it known?
