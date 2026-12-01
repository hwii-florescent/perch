# Review, browser phase 4, round 1

Reviewer: Claude `code-review` skill at high effort on `main...HEAD` (fallback). pi failed first with
"Codex error: The usage limit has been reached" (2026-12-01 07:37 UTC).

The skill reports findings without a verdict line; with seven important findings the verdict is REQUEST_CHANGES.

## Findings and what was done

1. IMPORTANT, `packages/web/src/stock-ui/browser-notes/main.tsx:138`: a pen line could reach 1001 points and
   strokes were uncapped, so the core refused the save after the editor closed. Holds. Fixed: at most 1000 points and
   100 strokes (Box element disabled at the limit); vitest case added.
2. IMPORTANT, `crates/perch-core/src/browser_notes.rs:426`: the comment limit counted bytes, the editor UTF-16 units.
   Holds. Fixed: the core counts characters; a test saves 4096 CJK characters.
3. IMPORTANT, `crates/perch-native/src/workspace/browsing.rs:311`: while one page picked, keys typed into any other
   page were swallowed, and picking keys went to an arbitrary picking page. Holds. Fixed: the key monitor passes the
   middle of the page holding the keyboard; only that page's picker takes keys. The WebKit probe checks the point.
4. IMPORTANT, `crates/perch-native/src/browser/design.rs:223`: two quick presses could pair one element with another's
   picture, and a late `details` answer after Esc still saved. Holds. Fixed: one pick at a time, and only the pick's
   own `details` and `picture` answers count; Esc drops a pick in progress. Unit test added.
5. IMPORTANT, `crates/perch-core/src/browser_notes.rs:727`: all notes' page content sat in one block named by the
   first note's origin. Holds (a page id follows the tab, not the URL). Fixed: one untrusted block per origin; test added.
6. IMPORTANT, `crates/perch-core/src/server/browser_notes.rs:218`: a picture over 4 MiB refused the whole note. Holds.
   Fixed: the note is kept without the picture; tested in the Context Bridge notes test.
7. IMPORTANT, `crates/perch-core/src/server/browser_notes.rs:198`: an edit and a send or share read and wrote the
   whole note separately, so one could undo the other. Holds. Fixed: `HistoryDb::change_browser_notes` reads and
   writes in one transaction under the database lock, and an edit sets only its own fields; db test added.
8. NIT, `crates/perch-core/src/db/projects.rs:445`: removing a project left its notes and pictures. Fixed: both go
   before the project (also for archived projects purged at start); tested.
9. NIT, `crates/perch-core/src/browser_agent_page.js:518`: a note's text stopped at 200 characters. Fixed: 500.

VERDICT: REQUEST_CHANGES
