# One order: the tab strip follows the sidebar

Owner (2026-11-18, 22:50): "the horizontal bar is supposed to work the same way as the vertical bar. Vertical works
correctly, horizontal doesn't." Today sessions have two orders: the sidebar's (`workspace.order`, nesting by
parentSessionId) and the strip's (`workspace.tabs`, shared tabs). Task 4's design writes both at spawn and never
re-sorts, so they drift as soon as a person drags in either place.

Target:
- One source of truth for session order: the sidebar's. In a workspace, the strip's session and terminal tabs appear in
  exactly the sidebar's order for that workspace, nesting included (a lead, then its sub-sessions, then the next row).
  Folding a lead in the sidebar does not hide its children's tabs.
- Dragging a session or terminal tab in the strip writes the same order the sidebar's drag writes (same command, same
  rules: a lead moves with its sub-sessions; a sub-session moves within its lead's group, or out of it only where the
  sidebar allows). Dragging in the sidebar moves the strip's tabs at once. Web and native alike.
- Tabs the sidebar does not list (files, review, browser, mod tabs) keep the place a person gave them in the strip,
  anchored to the session or terminal tab before them (shared through `workspace.tabs`, which keeps only those anchors
  plus splits); if their anchor goes, they stay at the same index.
- Migration: existing `workspace.tabs` rows keep their non-session tabs and anchors; their session order is dropped in
  favour of the sidebar's. Keep protocol parity; capability-gate anything new.
Tests: core/web unit tests for the merge of sidebar order + anchored tabs; a native window test with mixed tabs (a lead
with two sub-sessions, a terminal, a file, a browser and a review tab) that drags in the strip and in the sidebar several
times back and forth, and after every drop checks both views show the same order and no tab boxes overlap. The separate
"Tab strip overlap" session is fixing stale drag-slide styles in mods/react-runtime/host.js; do not fix that here, but your
test will catch it once that lands.
Record the rule in docs/DECISIONS.md (amends 2026-11-18 shared tabs and decision A for sessions).

## Groups in the strip (owner, 2026-11-18 22:55): Vivaldi-style stacks

- A lead and its sub-sessions form a stack in the strip. Folded: one tab (the lead, or the focused member when a
  sub-session is shown) with a stack edge and a count of the other members; clicking the count opens the stack and its
  members sit side by side, still visibly joined (a shared quiet background or bracket, so an open stack is
  recognisable). Clicking again folds it.
- The stack's fold state is the sidebar's fold state for that lead (one model: folding in either place folds both), per
  device like the sidebar's folded rows.
- Dragging the lead (or a folded stack) moves the whole stack as one. Any tab (session, terminal, file, browser,
  review) dragged in the strip moves around stacks, never into one: drops land before or after a whole stack.
- Sub-sessions reorder only inside their lead's stack (same rule in the sidebar).
- Files, browser and review tabs are never members of a stack, even when a sub-session opened them.
- Tests: add stack fold/unfold, drag of a folded and an open stack, a file tab dropped onto a stack landing beside it, and a
  sub-session drag clamped to its stack, in both web and native.
