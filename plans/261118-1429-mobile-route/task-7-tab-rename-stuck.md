# Native: double-clicking a tab gets it stuck in rename

Own worktree/branch `nm/tab-rename` from `main`. Read `AGENTS.md`, `crates/perch-native/AGENTS.md` (script budgets, stock
screens, tests), `docs/NATIVE.md`, `/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md`
(isolation, never steal focus, no paid agent turns, commit verified slices, never push). Another session (`nm/subsession-layout`)
also edits the tab strip: keep your diff narrow.

Owner report with screenshot `assets/tab-rename-stuck.png` (installed perch.app, native): double-clicking a session tab in the
horizontal strip turns it into a pale box showing the title (icon and close button gone). It never changes back, and typing does
not rename it. Expected (stock tabs contract, packages/web/src/stock-ui/tabs/main.tsx:6 and :77-143): double-click shows an
inline input with the title selected; typing edits it; Enter or blur commits `tab.rename`; Escape cancels; clicking elsewhere ends it.
Native path: crates/perch-native/mods/tabs/tabs/main.js:130 (onDoubleClick sets renaming state), the react runtime
(mods/react-runtime/runtime.mjs: dblclick dispatch ~16416-16427, input handling), shell.rs:318, and how the native runtime gives an
<input> keyboard focus, runs ref.select(), and fires blur. Prove which link is missing (focus never given, keys not routed,
blur never fired, or the state never cleared) before fixing, and fix it in the shared runtime/shell if other stock inputs could hit
it too (check another inline input, e.g. sidebar rename, works or shares the bug).
Test: a native window test (real core child, scratch dirs) that double-clicks a session tab, types a name, presses Enter and sees
the core's session renamed and the tab back to normal; a second case for Escape and one for clicking elsewhere.
Checks: cargo test -p perch-native (lib + the new test + tab window harnesses), any mods-runtime check, fmt, clippy.
Report via perch report: cause (file:line), commits, checks, Status.
