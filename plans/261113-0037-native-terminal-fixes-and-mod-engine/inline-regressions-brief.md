# Brief: the Settings-port runtime regressions and the drawer shortcut

Owner, 2026-11-15. Rules: `agent-rules.md` in this folder (no AI references or Co-Authored-By/Claude-Session
trailers, never push, headless and isolated, no focus stealing, clean up your processes). Worktree: create
`/Users/hwiii/Github/perch-wt/inline-fix` on a new branch `nm/inline-fix` from `feat/native-mods`, then
`git submodule update --init third_party/ghostty`. Build with `ZIG=/opt/homebrew/opt/zig@0.16/bin/zig`. Other
sessions are working on the editor phases (`nm/editor-p*`); phase 2 will change the runtime's describe path, so
keep your change small and merge early.

## 1. 30 parity states regressed with the Settings port

The parity gate's `e2e/native-parity/accepted-failures.json` lists them as "regression, to fix":

- **instructions.* (16) and memory.conflict/new-file/open-file (6):** the nested `<span data-testid="instructions-count">`
  (`packages/web/src/stock-ui/instructions/main.tsx:63`, same in memory) has no box natively. Captures before the
  Settings branch had it. Likely cause: Settings commit `71c95e75` "inline text elements joined to their line"
  merges the span into the parent's text run and drops its element. Confirm, then keep Settings' layout while
  inline elements with a test id (or any element the gate names) still report their own box.
- **sidebar family-folded, family-open-child, family-unfolded, folded-rollup (8):** `project-name` is 61 px natively
  against the web's 56.3 (58 before Settings), pushing the rollup badge right. Find the cause (same commit
  suspected), fix it.

Remove the fixed states from `accepted-failures.json`; the gate must pass with no unaccepted failures.

## 2. Cmd+Shift+B toggles the drawer

`global.drawer` (Cmd+Shift+B, Alt+Shift+B on Linux) toggles the right drawer on the web. Native has a drawer
(`crates/perch-native/src/shell.rs` `toggle_drawer`) but the binding is missing (`shortcut-audit.md` row
`global.drawer`; `keymap.rs` skips it in the defaults test). Bind it with the same Settings > Keyboard override rules
as other globals, add a test, and update the audit row to same.

## Done means

Focused regression tests, `cargo test -p perch-native` (alone), `npm run test:mods-runtime`, `npm test` if web code
changes, fmt, clippy no new warnings, full gate run passing with the shortened accepted list (rerun a flaky state
before trusting it; the machine may be loaded). Local conventional commits on `nm/inline-fix`, merged into
`feat/native-mods` in `/Users/hwiii/Github/perch-wt/native-mods` (merge commit, no rebase). `perch report`, remove
your worktree (keep the branch), stop.

## Next steps (checkpoint, 2026-11-16)

- Done: `nm/inline-fix` (0240d310 inline fix, a8c3440c drawer key) merged into `feat/native-mods` as a907d922. Before the
  merge the branch passed `cargo test -p perch-native`, `npm run test:mods-runtime` (87 after merge), fmt and clippy, and
  the gate (316/338, 0 unaccepted). 30 states are off the accepted list. The shortcut audit row `global.drawer` is now same.
- The merged result a907d922 was verified: `cargo test -p perch-native` passed, and so did the gate (316/338, 0
  unaccepted). The worktree is removed (target cleaned), and the branch `nm/inline-fix` is kept.
- The lead asked about rows that look always hovered. This is not a hover bug: the owner's 2026-11-15 decision ("filled
  cards", d6d11453) gives lead and sub-session rows a resting `bg-surface-0`. The branch's web reference draws it too
  (#262626). The Tauri app is built from main, which lacks that change. No code was changed. The owner should decide
  whether to keep that fill.
