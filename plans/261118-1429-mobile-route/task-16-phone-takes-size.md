# The phone takes a terminal's size while it shows that tab; the desktop gets it back after

Own worktree/branch nm/phone-size from main. Read AGENTS.md, crates/perch-native/AGENTS.md, docs/DECISIONS.md (2026-11-19
"A terminal's size follows typing, not window focus" and the earlier phone resize entries), docs/ARCHITECTURE.md (resize
lease), task-3b-terminal-resize.md in this folder. Never take focus, never touch the installed app, never push.

Owner decision (2026-11-19), amending the typing rule for phones only:
- The size is per tab (per session's PTY), as now: a phone showing tab A never changes tab B on the desktop. Prove this
  in a test.
- A phone takes tab A's size as soon as it shows tab A (opens it, switches to it, comes back to the foreground on it),
  with no Take control and no typing needed, even if a desktop window holds it.
- When the phone stops showing tab A (switches tab, goes to the background, locks, disconnects), it gives the size back,
  and a desktop window that is showing tab A takes it again at once (its own size), so the laptop does not stay narrow.
  Use the existing lease release; on an unclean phone drop, the core's lease expiry / watcher detach gives it back.
- Desktop windows keep the typing rule between themselves (focus switching between two desktop windows never resizes),
  and resizes stay coalesced (25 ms).
- Applies to the phone as it is today (the web build in a phone-size view, the "phone" viewer kind the core already knows)
  and to the native phone client (phone-size layout) when it runs.
Find how a view is marked as a phone (the core's viewer kind / client hello) and implement it there, not by window width
alone. Tests: core unit (phone shows A while desktop holds A: phone gets it; phone leaves: desktop's grant restored with its
size; desktop tab B untouched throughout), web test (phone tab switch takes once, release on hide/visibilitychange), and a
native window test where a fake phone viewer connects to the same core. Update DECISIONS (amend the 2026-11-19 entry) and
ARCHITECTURE's resize lease paragraph. Checks: perch-core, perchd, perch-native lib + terminal tests, npm test, fmt,
clippy. Commit without Co-Authored-By or Claude-Session lines. perch report: what changed, checks, Status.
