# Review, browser phase 4, round 2

Reviewer: Claude `code-review` skill at high effort on `main...HEAD` (fallback). pi failed first with
"Codex error: The usage limit has been reached" (2026-12-01 07:50 UTC).

The skill reports findings without a verdict line; with five important findings the verdict is REQUEST_CHANGES. It
checked round 1's fixes and found that only fix 8 was incomplete.

## Findings and what was done

1. IMPORTANT, `crates/perch-core/src/server/workspace.rs:1473`: removing a project from the sidebar
   (`handle_project_remove`) still left its notes and pictures; round 1 had patched two other callers. Holds. Fixed in
   the shared function: `delete_project` removes `browser_notes` rows with the other workspace tables and their
   pictures from the folder the core set at boot. The per-caller cleanup is gone.
2. IMPORTANT, `packages/web/src/stock-ui/browser-notes/main.tsx:91`: the editor saved only on Done, so closing the
   tray, a new pick or Design mode off lost the writing. Holds. Fixed: the editor keeps its writing however it goes
   (Delete excepted); vitest case added.
3. IMPORTANT, `crates/perch-native/src/browser/design.rs:88`: Esc or Design mode off while a pick's picture was being
   taken dropped that pick. Holds. Fixed: a picture in flight survives Esc, and Design mode off ends once it comes (the
   toolbar shows off at once); unit test added.
4. IMPORTANT, `crates/perch-core/src/server/browser_notes.rs:213`: an edit drew its file outside the database change,
   so two edits could leave a drawing that does not match the strokes, and a delete meanwhile left a drawing behind.
   Holds. Fixed: edits and deletes of note files run under one lock (marked `ponytail:`), and an edit that finds its
   note gone removes its pictures.
5. IMPORTANT, `crates/perch-native/src/workspace/browser_notes.rs:232`: pictures were dropped from the cache before
   the save ran, so a fetch right after could cache the old drawing for good. Holds (web and native). Fixed: both drop
   and re-fetch a note's pictures when the core answers its save; vitest case changed.
6. NIT, `crates/perch-native/src/workspace/browsing.rs:283`: with the keyboard elsewhere, Esc could not stop picking.
   Fixed: the tray has **Stop picking** while picking (`actions.pick(false)`).
7. NIT, `crates/perch-core/src/browser_notes.rs:599`: hint paths with ':' or non-ASCII names were misread. Fixed:
   `git -c core.quotePath=false grep -z`, parsed on NUL; test covers both.
8. NIT, `crates/perch-native/src/workspace/browser_notes.rs:200`: a tray shown again reopened its last pick. Fixed: a
   pick opens once; tested.
9. NIT, `crates/perch-core/src/server/browser_notes.rs:28`: a doc comment sat on the wrong function. Fixed with 1.
10. NIT, `crates/perch-core/src/server/browser_notes.rs:43`: pictures followed `HOME`, not the database. Fixed:
    `browser-notes/` beside the database (`~/.perch/browser-notes/` by default), as bots and memory are.

VERDICT: REQUEST_CHANGES
