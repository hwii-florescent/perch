# Sidebar lane: phases 5 and 6 (sidebar design and behaviours)

Branch: `sidebar-design-behaviours` (worktree ~/.perch/worktrees/perch/sidebar-design-behaviours). Not pushed, not merged.

## Commits
```
47fb2f3f feat(native): peek the hidden sidebar from the window's start edge
65a97885 feat(sidebar): Search sessions row and multi-select with a bulk close
f4f9175f fix(native): pass the keys held during a press or click to stock screens
4e3dbc66 feat(sidebar): quieter 28 px rows, Whisper section headers and hover-only row actions
```

## What changed
**Phase 5, design (4e3dbc66), in packages/web/src/stock-ui/sidebar/{parts,overview,content}.tsx**
- Project, workspace and session rows:
  - 28 px on desktop; phones keep their sizes.
  - 8 px sides and gaps, 6 px radius.
  - Faint titles at rest, full colour when hovered or active. Filled only when hovered or active.
- The "…" button takes the state word's end slot on hover or focus. On the active row, "…" stays shown and the word is hidden.
- Projects, Quickchat and Bots are Whisper headers:
  - Sentence case, faint, aligned with the row icons.
  - The triangle sits in the gutter and shows on hover or while folded.
  - A folded header shows its count and most urgent state.
- Header buttons show on hover or focus, and focus-visible reveals them for the keyboard. By status headings keep their dots.
- New session is a 28 px action row; ⇧⌘T shows only on hover or focus.

**Phase 6, behaviours**
- Held keys, f4f9175f:
  - A native press, click or right-click now carries meta, ctrl, shift and alt (`mods-runtime/react/gpui.mjs`).
  - Test in `test/gpui.test.mjs`: it failed before the fix and passes after.
  - react_host.rs needed no change.
- Search sessions and multi-select, 65a97885:
  - A Search sessions row (magnifier, the Navigator's key on hover) runs `app.palette`.
  - Multi-select: ⌘/Ctrl-click toggles a row, ⇧-click takes the run from the anchor, a plain click or Esc clears. Ids that leave the list drop out.
  - The pure `selectRows` and `keepListed` in parts.tsx have tests.
  - Selected rows get an accent wash.
  - With two or more rows selected:
    - A foot bar shows "N selected", Close and Clear.
    - Right-clicking a selected row offers "Close N sessions".
    - ConfirmDialog says how many of the sessions run agents.
    - `session.close` runs per session; failures are listed per session and the others still close.
  - mods_sidebar.rs presses along the now hover-only organize header and checks two ⌘-presses plus a clearing click.
- Peek, 47fb2f3f, workspace.rs:
  - With the sidebar hidden, a 6 px edge strip times an 80 ms rest and slides the sidebar over the content (0.18 s in, 0.13 s out). Under Reduce Motion it fades instead.
  - Leaving it, Esc or a choice in it closes it.
  - Absolute overlay: the content does not move and the keyboard is not taken.
  - The hover is the window's, so no script runs.
  - Contract added to docs/NATIVE.md; test in `tests/sidebar_peek_window.rs`.

## Checks
| Check | Result |
|---|---|
| `npm test -- sidebar` | 57/57 pass |
| `npm run test:mods-runtime` | 84 pass, 0 fail |
| `npm run build:mods-runtime` | regenerated; mods and runtime.mjs committed |
| `cargo test -p perch-native --lib` | 348 pass |
| `--test sidebar_peek_window` | ok: 0 script renders while moving along the edge and during the rest; opens after 80 ms; content x unchanged; closes on leave and on Esc |
| `--test mods_sidebar` (captures) | ok twice |
| `--test mods_responsive` | ok, but intermittently "mod sidebar did not load: interrupted" under load (see concerns) |
| `cargo fmt --check` | clean |
| `cargo clippy -p perch-native --all-targets` | no warnings in touched files (existing ones in diff/, tests/chat_*, perch-core) |
| Real two-session close | isolated core (common::run scratch: PERCH_DB, PERCH_HOSTS, PERCHD_DIR, PERCH_SETTINGS, HOME), two plain shells, ⌘-click both → Close → confirm-accept; the core lists neither; core, shells and daemon stopped by the harness. The probe file was removed, not committed. |
| Release `screen_engine_measure` | not conclusive: load average 90–120; **base b0689866 fails identically** (0 rows within 20 rounds) |

## Captures looked at
- sidebar.{by-project,by-status,folded-rollup,needs-you,offline-host,family-*} in light and dark (e2e/artifacts-native-parity/native/). The light captures are drawn on a dark backing in the baseline as well.
- The open peek over content: scratch `sidebar-peek.png`.

## Open issues
- The 50 ms render budget is unverified on a quiet machine. Under heavy load the debug build sometimes interrupts the sidebar's load; the base does too. Run `cargo test --release -p perch-native --test screen_engine_measure` on an idle machine before merge.
- By status: the active row's "…" covers the end of its detail text.
- Folded rollups sit mid-row because hidden header buttons stay in the flow (predates this change).
- The Projects header is not foldable (no fold state for it exists).
- The Navigator takes no starting filter, so Search sessions opens it empty.
- No accepted-failures entries: the web and native share the source; parity:web was not run.
- The installed app was not rebuilt (that is the lead's step after review).
