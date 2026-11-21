---
phase: 1
title: "UX audit sweep and bug ledger"
status: pending
owner: opus sub-session
---

# Phase 1: UX audit sweep and bug ledger

## Goal

One ranked list of every bug, misalignment and odd interaction in the native app's core screens,
each with a reproduction and the likely owning file. No fixes in this phase.

## Scope

Sidebar (by project, by status, nested sub-sessions), tab strip and splits, terminal, Files drawer
and editor, Git/review, browser pane, chat view and composer, Project home, memory and
instructions dialogs, settings pages, command palette and Navigator, toasts and dialogs, phone
pairing. Both themes. Drawer widths 300, 420 and 640 px, and window sizes 1280x800 and 1728x1117.

## Method

1. Read `crates/perch-native/AGENTS.md`, `docs/DECISIONS.md` (latest UI decisions) and
   `docs/UI-UX-DIRECTION.md` (shared conventions) first, so a "bug" means a deviation from them.
2. Run an isolated windowed instance (own `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR`,
   `PERCH_SETTINGS`) with a seeded repo that has many changed files, long names and a dirty tree.
   Use `perch mod shot`, `perch mod dom app` and `perch mod status` to capture state.
3. Read-only screenshots of the owner's running app are allowed. Never click, type or focus it.
4. Check each screen for: overflow and clipping at narrow widths, alignment against siblings,
   controls that do not toggle or dismiss (click again, Escape, click outside), focus loss, keyboard
   reachability, hover-only affordances, scroll position lost on update, inconsistent spacing,
   type sizes and icon weights, empty and error states, copy that names internals.
5. Grep for shared causes before listing duplicates (for example every popover uses
   `components/ui/select.tsx`, `menu.ts`, `submenu.tsx`).

## Output

`plans/261121-1519-macos-release-readiness/ux-ledger.md`, a table with: id, screen, severity
(blocker / visible / polish), reproduction, screenshot path, suspected owner file, shared cause id.
Screenshots under `plans/261121-1519-macos-release-readiness/ux-shots/`. Exclude the three bugs
owned by phase 2 except to note extra places they appear.

## Done when

- Every screen in scope is checked at the listed widths, or the ledger says why it was not.
- Items are grouped by shared cause, so phase 3 can fix a cause once.
- The ledger ends with a proposed batch order (blockers first, then by shared cause).

## Risks

- Seeded data hides problems that real data shows: compare with one screenshot of the owner's app per screen.
- Audits drift into fixing: this phase only records.
