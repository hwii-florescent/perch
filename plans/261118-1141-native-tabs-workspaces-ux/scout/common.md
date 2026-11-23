# Scout brief (shared)

Read-only investigation. Do NOT edit source. Working tree: /Users/hwiii/Github/perch-wt/native-mods (branch feat/native-mods).
It has 2 uncommitted files (shell.rs, workspace.rs: removing the drawer's "opens in the Perch app" handoff) that are someone's WIP: do not touch.
Read AGENTS.md there, then the `//!` header of each module you read. Native client = crates/perch-native (GPUI). Its stock screens
(tabs strip, sidebar, tab-drag, review ...) are the web app's React stock UI (packages/web/src/stock-ui/*) exported into
crates/perch-native/mods/* and run on a native React runtime (mods-runtime/react). The Tauri app = packages/web + crates/perch-core.
Timezone America/New_York, date 2026-11-18.

Goal: prove ROOT CAUSES with file:line evidence (no guessing), compare with how the Tauri/web app does it, and propose the
smallest cause-aligned fix (which files, what change, which test proves it). Do not run any app, core or daemon. Unit tests via
`ZIG=/opt/homebrew/opt/zig@0.16/bin/zig cargo test -p perch-native <filter>` are fine if useful (never together with -p perch-core).

Write your findings to the report path in your task (markdown, <= 250 lines), then `perch report` its path and a 5-line summary.
End the report with: Status: DONE | DONE_WITH_CONCERNS | BLOCKED, Summary, Unresolved questions.
