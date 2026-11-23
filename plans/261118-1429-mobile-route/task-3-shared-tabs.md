# Phase 3: shared tabs (decision A)

Base: branch `feat/native-perch-app` (phases 1-2 live there, not on main). Work in your own worktree/branch `nm/shared-tabs`.
Read first: `plan.md` (decisions A/B/C) and `scout.md` section 2 in this folder, `AGENTS.md`, `crates/perch-native/AGENTS.md`,
`docs/DECISIONS.md` (2026-11-03 per-viewer rule and the newer "phone mirrors the desktop's tabs" entry), `docs/ARCHITECTURE.md`,
`docs/TESTING.md`, and `/Users/hwiii/Github/perch/plans/261118-1141-native-tabs-workspaces-ux/implementer-rules.md`
(isolation, no focus stealing, no paid agent turns, commit verified slices, never push).

Outcome (acceptance criterion 3 of plan.md): each workspace's open tabs (order, file tabs, review, browser, splits) live in the
core, written by native and web alike, and every device draws them. A tab opened, moved or closed on either device shows on the
other. Per device stay ONLY: which tab is active (focus, decision B) and the UI/CLI view mode. A phone never changes the desktop's
active tab or mode. The native `.window.json` strips become a cache of the core's state (still restore offline / before the core answers).

Starting points: `packages/web/src/surfaceSync.ts:186-205` and `viewer.ts:34` (per-viewer `viewer.presentation.set` rows),
`surface.open`/`surface.close`, `session.layout.set` (`store/index.ts:1554`, `DockviewShell.tsx:438`),
`crates/perch-native/src/tabs.rs:7-8` (native writes none), `crates/perch-core/src/surfaces.rs`.
Prefer reusing an existing core message family over inventing one; if a new one is needed, keep `protocol.rs` and
`packages/shared/src/protocol.ts` field-for-field compatible, capability-gate it, and keep a legacy viewer's rows readable
(preserve drafts and legacy layouts during the migration).

Steps: 1) write `task-3-design.md` here (data shape, who writes, conflict rule for concurrent edits, migration from per-viewer rows,
what stays per device) and commit it; 2) implement core, then web, then native; 3) focused tests: a core test that two viewers see
one tab list and keep separate active tabs, a web test, a native window test on the terminal_session/workspace_session pattern
(real core child, scratch dirs) that opens a tab in the window and sees it in the core's list and vice versa. Update
`docs/DECISIONS.md`/`docs/ARCHITECTURE.md` only where the contract changed.
Checks: `cargo test -p perch-core`, `cargo test -p perch-native`, `npm test`, `cargo fmt --check`, clippy no new warnings.
Report with `perch report`: commits, commands and results, open issues, Status line.
