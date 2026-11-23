# Phase 3: tooltips with shortcuts

Worktree `/Users/hwiii/Github/perch-wt/nm-tooltips`, branch `nm/tooltips`. Scout: `scout/tooltips-review.md` section 1
(the spec). Do not touch the DiffView part of `sdk.mjs` (phase 4).

Do:
1. `mods-runtime/react/gpui.mjs`: tooltip text = `meta.attrs.title`, else `aria-label` for an icon-only button; call
   `el.tooltip(text)`; `engineId` gives such nodes an id; `retainKey` includes the text.
2. SDK helper `tip(label, command)` -> `"Label (⌘K)"` when `shortcutLabel(command)` has a key, in
   `packages/web/src/sdk.ts`, `perch-sdk.d.ts` and `mods-runtime/react/sdk.mjs`. Replace the three hand-written forms and
   apply to every stock button that runs a keymapped command (tabs close/new, pane header split/close, sidebar new
   session/Git/drawer toggles, review refresh, files save, status zoom...). Every icon-only button in stock-ui must
   have a `title` (audit and add missing ones).
3. Tests: a describe->gpui test in `mods-runtime/react/test/` (title and icon-only aria-label both produce tooltip+id;
   changed title changes the retain key) and a unit test for `tip()`.
