# Brief: the native fix run (audit list and the owner's reports)

Owner, 2026-11-15. Rules: `agent-rules.md` in this folder. Worktree `/Users/hwiii/Github/perch-wt/fix-run`, branch
`nm/fix-run`, made from `feat/native-mods` (Settings and `main`'s core fixes merged). A responsiveness session works on
the mod engine's hover and update path in `nm/responsive`; do not take that on, and merge on top of it if it lands
first (no rebase).

Read first: `shortcut-audit.md` (its tables, the owner's reports R1-R7, the ranked list in section 5, and "Checked by
the lead" at the end). Verify each item before fixing it; the audit was read-only and some causes are unproven.

## Fix

1. **Quickchat section** shows before the first quickchat exists, as the web (cause in the audit's lead notes).
2. **Terminal, New browser, New file** in the strip's "+" menu, Cmd+T and the launcher, as the web's menus
   (`sidebar.rs` drops `TERMINAL_PROVIDER`; extras need a workspace).
3. **Workspace switch by shortcut** opens a workspace with no sessions, as the web (`actions.rs` `go_to`).
4. **Focus** moves off a terminal whose tab closed (last tab closed too), as the web.
5. **Start heading clips** ("Quickchat" loses its last letter): negative `tracking-*` must not become padding.
6. **Tab press falls through to window drag.** Pressing a tab that is not the focused one drags the whole window (the
   shell's head drag region takes the press). Any press on a tab, the strip's controls or a mod element must reach the
   mod; only empty head space drags the window. Then tab drag from any tab and **drop on a pane's side to split**
   must work as the web's (verify with the owner's steps: press a non-focused tab, drag onto a pane's edge).
7. **Terminal size with two windows.** With the Tauri app and the native client on one core, the terminal keeps the
   Tauri window's size and draws wrong natively. The native window takes the size for the terminals it shows when
   it is the active window (the existing take-back command from the phone work), and hands it back on deactivate
   the way the web does with the phone; follow the core's resize-authority rules, never two owners.
8. **Settings switches** draw as blank pills with no knob in the native client (`settings/` side-by-sides, General).
   Fix the switch rendering (`components/ui/switch.tsx` through the runtime) and add a pixel check for a switch on and
   off, since the box gate passed it.
9. **The rest of section 5**: the 11 missing and 18 different shortcuts and the 27 missing commands, in its ranked
   order. Anything that needs a product decision goes to the report, not the code.

## Done means

- A focused test for each of 1-8; the audit table updated with what is now same.
- `cargo test -p perch-native` (alone), `npm run test:mods-runtime`, `npm test` if web changes, fmt, clippy with no new
  warnings, gate not worse than 324 of 350.
- Side-by-sides for 2, 5, 6 (drop indicator), 8 in `plans/261113-0037-native-terminal-fixes-and-mod-engine/fix-run/`
  in the owner's checkout (that folder only).
- Local conventional commits on `nm/fix-run`, merged into `feat/native-mods` in
  `/Users/hwiii/Github/perch-wt/native-mods`. `perch report` with what is fixed, what is left and why, checks.
