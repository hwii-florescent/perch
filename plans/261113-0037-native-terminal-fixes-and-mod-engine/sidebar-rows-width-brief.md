# Brief: sidebar session rows full width, less left space

Owner feedback 2026-11-15 on the sub-session redesign (`sidebar-nesting-brief.md`, `sidebar-nesting/` images, DECISIONS
2026-11-15). Rules: `agent-rules.md` in this folder. Worktree `/Users/hwiii/Github/perch-wt/sidebar-rows`, branch
`nm/sidebar-rows`, made from `feat/native-mods` (after `f4d78907`). Code: `packages/web/src/stock-ui/sidebar/overview.tsx`
(`sessionRow`, `sessionRows`), `parts.tsx` (`NESTED_ROW`, `SESSION`, paddings).

## What to change

1. **Child rows full width.** Today each sub-session row is a narrower card pushed right by the indent. The owner wants
   every row, parent and child, to span the same full width as a normal session row; only the visual (the elbow
   connector and the child's icon and title) is indented inside the row. The row's fill, hover and active background
   cover the full width.
2. **Less space on the left.** Move both normal sessions and sub-sessions left: reduce the left padding before the
   session icon (today about 1.9rem for tree rows) and the child's extra indent, so titles get more room. Keep the
   elbow connector readable and aligned under the parent's icon. Keep the project and workspace rows aligned with the
   new session icon column so the tree still reads as a tree.
3. Both apps get it from the stock source; rebuild the native mod bundle; update the sidebar web reference states and
   make the native gate pass for all sidebar states.

## Done means

- `npm test`, `npm run test:mods-runtime`, `cargo test -p perch-native` (alone), `cargo fmt --check`, clippy no new
  warnings, sidebar gate states all passing.
- Side-by-sides (native beside web) of a parent with children and of plain sessions in
  `plans/261113-0037-native-terminal-fixes-and-mod-engine/sidebar-rows/` in the owner's checkout (that folder only).
- Local conventional commits on `nm/sidebar-rows`, merged into `feat/native-mods` in
  `/Users/hwiii/Github/perch-wt/native-mods` (fast-forward or merge commit; if `nm/settings` merged first, merge on top
  and rebuild the bundle; no rebase).
- Final `perch report`: what changed, image paths, checks.
