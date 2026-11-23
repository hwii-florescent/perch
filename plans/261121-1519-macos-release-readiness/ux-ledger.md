---
phase: 1
title: "UX ledger: native GPUI app"
status: done
created: 2026-11-21
---

# UX ledger: native Perch (GPUI)

Read-only audit of the native client at `main` (`56a0fe69`). Nothing was fixed. Severity is
**blocker** (stops a core task or misleads an outsider), **visible** (wrong and noticeable, has a
workaround) or **polish** (alignment, spacing, wording).

**Counts:** 5 blockers, 17 visible, 10 polish (32 entries, 10 shared causes).

## How the evidence was taken

- **Isolated instance:** a release `perch-core --headless` with its own `PERCH_DB`, `PERCH_HOSTS`,
  `PERCH_DEVICES`, `PERCHD_DIR`, `PERCH_SETTINGS` and `HOME` under the session scratchpad. It was seeded with
  a dirty repository: 33 changed paths, 300-character lines, a long project name, a deep long-named file and an
  untracked file. A second small project and two Quickchat shells were added too.
- **Drawing:** a windowed `PERCH_NATIVE_TEST=1` instance stays at its first frame while other windows
  cover it, because GPUI gets no display frames for an occluded window. It showed "Connecting…" in every
  capture. So the screens were drawn by a scratch copy of `examples/measure_offscreen.rs`: the same
  workspace, mods, core link and test-mode script, rendered headless. The copy only adds a
  `render_to_image` save when a request file appears. Its source was removed right after the build and
  never entered the tree. States were reached with test-mode steps (`files`, `file`, `review`, `command
  app.settings|app.palette|global.navigator|app.help|tab.menu|sessions.new|tab.new|workspace.git`,
  `sidebar {organize}`) and `.window.json` `toolsWidth` 300, 420 and 640.
- **Sizes:** 1280x800 at drawer widths 300, 420 and 640; 1728x1117 at 420. The light theme
  (`catppuccin-latte`) ran at 1280x800 with a 420 drawer. Shots are 1x JPEGs in `ux-shots/`, named
  `<d|l><width>-w<drawer>-<screen>`.
- **Owner's app:** two read-only captures of the running window (`screencapture -l <window id>`: no click, no
  focus, no keys): `owner-01-current.jpg`, `owner-02-later.jpg`. `perch mod status|shot|dom` time out against
  the native app ("the Perch core did not answer in time"), so the native window does not serve them yet. See V14.
- **Not checked, and why:** no input could be posted (owner rule: no focus, no synthetic keys or clicks), so
  toggling, Escape, click-outside, keyboard reachability and focus loss were not exercised. Those need a
  lit pass or window tests. Also not checked: the browser pane, memory and instructions dialogs, toasts,
  phone pairing and Markdown Preview mode (only reachable by click). The Chat view and Project home do not
  exist natively (B2, B3). Splits failed (V13). Nested sub-sessions were checked only in the owner's shots.

## Ledger

Shared cause ids (SC-n) group entries that one fix should close. Phase 2's three bugs (narrow Git header, inline
comments, dropdown toggle) are excluded. Where this sweep saw them elsewhere, that is noted under "Phase 2 overlap".

| id | screen | sev | reproduction | screenshot | suspected owner | cause |
|---|---|---|---|---|---|---|
| B1 | Review, drawer Git | blocker, fixed efc25d4c | Open a review of any change whose added line is wider than the pane. Each file's sideways scrollbar is drawn over its last diff row. With one-hunk files, the changed line itself is half covered and unreadable, at every width and in both themes. | `d1280-w300-review.jpg`, `d1280-w640-review.jpg`, `l1280-w420-review.jpg`, `d1728-w420-review.jpg` | native `DiffView` (`crates/perch-native/src/diff/`): the file block's height does not reserve the horizontal scrollbar | SC1 |
| B2 | Settings > General, every agent tab | blocker, fixed d3d354f3, 4dc20849 | Settings > General offers "UI / CLI" and "Agent on the chat tab", but the native app has no Chat view, so UI mode cannot show anything. (Lead, from the cleanup session.) | `d1280-w420-settings.jpg` | `stock-ui/settings-general`; chat port is plan phase 8 | SC6 |
| B3 | Project home | blocker, fixed 8b80841e | Project home is Tauri-only: the native app has no `project-home` screen (no `crates/perch-native/mods/project-home`, only `sidebar/overview.js` mentions it). (Lead.) | none | `stock-ui/project-home` not exported; phase 8 | SC6 |
| B4 | Settings > Mods, Settings > Permissions, Settings > SSH hosts "Log in" | blocker, fixed 8b80841e (Log in), 2eb29b1d (the rest) | Press "Open in Perch". It sends `perch://open?place=settings`, which since `63b3a638` the native app receives itself, so nothing happens. (Lead.) | none | `Workspace::hand_off` / `handoff.open` (`crates/perch-native/src/workspace.rs:3498`) and the stock settings pages that offer the hand-off | SC6 |
| B5 | Review (wide) | blocker, fixed 0e4e7a07 | At 1728x1117, the review's changed-paths rail stops after `module_22.ts` (16 rows). Further down is blank to the commit box, so 17 of 33 paths (including the untracked file and `wide.ts`) cannot be selected from the rail. | `d1728-w420-review.jpg` | `ChangesTree` windowing (`packages/web/src/stock-ui/review/review.tsx:245`): first draw is `shown: 24`, and nothing re-measures natively until a scroll | SC5 |
| B6 | Review, drawer Git | blocker, fixed cd263249 | On a working tree with 241 changed files the Git view shows "a render call ran past its 50 ms budget", then "This view could not be rendered: interrupted" at `share()`; its header tooltip shows a raw id ("perch · 1dfaaee1-…"). (Owner, 2026-11-21.) | owner screenshots; `tests/git_many_files_window.rs` (300 files, 30,000 changed lines): before, a status refresh took 562 ms of script over 9 renders, slowest 105 ms, cut off at `share`; after, 10 ms over 17 renders, slowest render 12 ms through load, refresh and a new diff | `useGitReview` got the whole diff per review or store change and `share()` walked every line; now Rust keeps the diff and sends file summaries per diff revision, hunks per file on demand (`gitReviewDiff`, `gitReviewHunks`, `LazyDiffFile`); the tooltip is `headerTitle` | none |
| V1 | Files drawer | visible, fixed abbd062f | Open Files on a Git repository. The explorer header says "Git unavailable", and no row shows Git decorations (the untracked file is unmarked). Meanwhile the Git tab and review on the same folder work (`main 630ed129`, Dirty, 32 files). Seen at every width and in both themes. | `d1280-w300-files.jpg`, `d1280-w640-files.jpg`, `l1280-w420-files.jpg` | `packages/web/src/stock-ui/files/files.tsx:578` reads `git.ready`; the native `@perch/sdk` host (`crates/perch-native/src/mods/perch.rs`) does not feed the Files screen's Git status | SC4 |
| V2 | Sidebar, by project | visible, fixed 77e23f96 | A long project name is cut to "repo-with-a-rathe…" while about a third of the row stays empty, and its branch ("main") is dropped. In "By status" the same row shows "repo-with-a-rather-long-p…". | `d1280-w420-files.jpg`, `m1280-sidebar-by-status.jpg` | `packages/web/src/stock-ui/sidebar/` row: the name's max width is fixed rather than flexing up to the trailing marks | SC2 |
| V3 | Sidebar, sub-sessions (owner) | visible, fixed b069b449 (owner decision 2026-11-21: a sub-session's state is a dot with the word as tooltip and label; name 60 px to 100+ px at 240 px) | Sub-session names are cut to about ten characters ("macOS relea…", "Macos relea…", "macOS relea…"), with free room past the status pill. Three siblings cannot be told apart. | `owner-01-current.jpg`, `owner-02-later.jpg` | same row layout in `stock-ui/sidebar/` | SC2 |
| V4 | Tab strip | visible, fixed; strip height 44 px as the web (parity `tabs/overflow`) a6c179b8 (owner decision 2026-11-21, a browser-like strip): tabs shrink evenly, go icon-only below about 7rem, scroll only at 3.5rem each, with an edge fade and a chevron from the kit scroll area (`edge_fades`, a `PERCH:` patch); tooltip has title, folder, host and agent state | With four tabs and a 640 drawer (or a narrow centre), the strip scrolls so the first tab shows as "erminal" and the last tab is off screen. There is no fade, chevron or count to say that more tabs exist. | `d1280-w640-review.jpg`, `d1280-w640-editor-wide.jpg` | `packages/web/src/stock-ui/tabs/` overflow; compare `tests/tab_strip_overflow_window.rs` expectations | SC9 |
| V5 | Start page | visible, fixed 62cd0841 | The Start page's shortcut keycaps wrap "Space" onto two lines ("Spac" / "e"), and the second line overlaps the next row. Seen at every size and theme. | `d1280-w420-files.jpg`, `l1280-w420-files.jpg`, `m1280-tab-new.jpg` | `packages/web/src/stock-ui/start/main.tsx` keycap: fixed width or no `white-space: nowrap` | SC7 |
| V6 | Navigator / palette | visible, fixed d1c788f7 | Open the Navigator (⌘K or ⌘P). Session rows show "Termi…" while a raw absolute path takes the rest of the row. Some rows have a terminal icon and others none. | `d1280-w420-palette.jpg`, `l1280-w420-palette.jpg` | `packages/web/src/stock-ui/navigator/`: the name should win the width; the path should be shortened | SC3 |
| V7 | Status bar | visible, fixed d1c788f7 | The status bar shows the full absolute path (`/private/tmp/…/repo-with-a-rather-long-project-name-for-sidebar-truncation`), with no `~` and no middle truncation. At 1280 it already reaches the usage labels. | every shot | `packages/web/src/stock-ui/status/` | SC3 |
| V8 | New session picker | visible, fixed d1c788f7 | `sessions.new` lists projects with their full `/private/tmp/…` paths cut at the end, so the distinguishing tail is lost. The "No project" row says "Quickchat in ~", so paths are abbreviated inconsistently. | `m1280-new-session.jpg` | `packages/web/src/stock-ui/new-session/` | SC3 |
| V9 | Review | visible, fixed 0e4e7a07 | The wide review says "33 changed paths" in the rail but "All files · 32" in the filter, for the same working tree. | `d1728-w420-review.jpg` | `packages/web/src/stock-ui/review/review.tsx:938` versus the file filter's count (untracked or deleted path counted in only one) | none |
| V10 | Review, drawer Git | visible, kept by owner decision (2026-11-21; Open as tab added in 8880ef4d) | Focus the Changes tab with the drawer on Git: the same review is drawn twice side by side, with the same header, filters and diff. | `d1280-w420-review.jpg`, `d1728-w420-review.jpg` | drawer `Tools::Git` choice in `crates/perch-native/src/workspace.rs` (no rule for a review tab already on screen) | none |
| V11 | Light theme, focused card | visible, fixed 3898e96f | In the light theme, the focused tab's card (editor, review) gets a hard black 1 px outline that no dark-theme state shows and that matches no other light-theme border. | `l1280-w420-review.jpg`, `l1280-w420-editor-wide.jpg` | pane focus outline colour in the native shell (`crates/perch-native/src/shell.rs` / workspace pane drawing) for light palettes | SC10 |
| V12 | Sidebar (owner) | visible, deferred: not reproduced at b5b01e0f | The owner's sidebar shows a branch-icon row "read-and-execute-users-hwii…" under `perch`, with no sessions and a truncated name. The 2026-11-18 decision says a checkout that only hosted sub-sessions is not a separate row. Confirmed stale: in a copy of the owner's database the row (`…-plans-6`, branch `nm/ios-spike`) is active, `hidden = 0`, holds no session and no sub-session record, and was registered 2026-11-18 19:31, ten minutes before `8e6708cd` began hiding spawned checkouts and naming them from `--name`. Every spawned checkout registered since is hidden or archived. Current spawns hide the checkout (`spawn_worktree_runs_the_child_in_a_checkout_but_keeps_it_with_its_lead`, perch-core). No migration: a session-less linked worktree cannot be told apart from one a person made or showed. The owner can hide or remove the row from its menu. | `owner-01-current.jpg` | `crates/perch-core/src/server/sub_sessions.rs` `place_in_worktree` (hides since `8e6708cd`); the row predates it | none |
| V13 | Splits | visible, fixed 583c76a5 | Test-mode `open <Quickchat terminal>; split right` never produced a split within 30 s, on five runs (`perch-native-test: step … (Split(Right)) did not happen`). The terminal itself opened fine. Reproduced offscreen by `tests/split_quickchat_window.rs` (a Quickchat tab plus one project: "timed out waiting for the split"); it passes after the fix. | `t1280-terminal.jpg` | A split launched where a New session would go, and `new_session_target` skips a Quickchat, so the terminal started in another project and never joined the Quickchat strip. A split now uses `split_target` (`crates/perch-native/src/actions.rs`): Quickchat when the session on screen is one, as the web's split uses the workspace on screen | none |
| V14 | `perch mod` CLI against native | documented, not fixed | Cause found 2026-11-21: `perch mod dom|status|shot|check|do` broadcast `mods.snapshot.request` and wait for the page's `mods.snapshot` / `mods.report`. Only the Tauri app's web page sends them; the native window (GPUI, no page) handles neither message (`grep ModsSnapshot crates/perch-native/src` finds nothing), so nothing ever answers. `dom` already ended after 5 s with "no Perch window answered"; `status` and `shot` (`mod do`) waited 10 s, the same as the CLI's own read timeout, so the CLI gave its generic "did not answer in time" first. Fixed: the CLI now waits past the core's 10 s so the core's own answer shows; every refusal says how long it waited and that the native window does not answer these yet; the guide's Mods topic says so. Answering natively is a feature (a window description for `status`, a GPUI render for `shot`, no DOM for `dom`), left for a later slice. | none | `crates/perch-core/src/server/mods.rs` (`unanswered`), `crates/perchd/src/agent_cli.rs` (`mod/do` read timeout); native answer: a `mods.snapshot.request` handler in `crates/perch-native/src/mods/perch.rs` | `server::mods::unanswered_tests` |
| V15 | e2e Settings | visible, fixed 23b776d3 | `e2e/settings.spec.ts:86` ("numeric settings stay inside their rows at desktop and phone widths") times out at 700 px and below: the phone layout has no `[data-testid=settings-gear]`, so the test must open Settings the phone way. (Lead.) | none | `e2e/settings.spec.ts` | none |
| V16 | e2e / unit suites | visible, fixed e4836e3f | Flaky under a full `npm test`, passing alone: the chat composer "two copies" draft test and a blank-browser close test. (Lead.) | none | `packages/web` tests (shared state between files) | none |
| V17 | Review, drawer Git | visible, fixed 0e4e7a07 | In the review header, the agent picker reads "To Terminal · terminal": the title and the kind repeat, and a plain shell is offered as a comment target. | every review shot | `packages/web/src/stock-ui/review/` target label | none |
| V18 | Sub-session messages (seen live 2026-11-21) | blocker, fixed ab0b6294 | The lead sent message 4de47b30 to its idle child a2537499 (Claude idle at its prompt). `perch inbox` kept it "queued; waiting because The active terminal pane is not this Claude process" until the lead cancelled it. Cause: Claude 2.1.330 can run as the child of a first `claude` process with the same argv (seen on three live sessions: pane `sh` 19641, `claude` 19644, `claude` 53062), and its hooks record the inner PID, while `claude::prepare_input` accepted only the pane's process or its direct child. Every send, steer, Context Bridge paste and native-UI interrupt to such a session waited for ever. Now the hook's PID may be the pane's process or under it within four levels; a dead PID or one under another parent still refuses, and the empty-prompt and quiet-PTY checks are unchanged. Not reproduced end to end on an isolated core: a wrapper `claude` on PATH is not what the picker launches (the Perch shim re-resolves through the login shell), and `agent-mail.spec.ts` failed twice before the lead-to-child step, waiting on the child's status note (`kind = 'note'`), a separate failure not investigated. | none | `crates/perch-core/src/native_ui/claude.rs` (`prepare_input`, `descends_from`) | `a_claude_below_a_wrapper_still_belongs_to_the_pane` |
| V19 | Native window tests | visible, fixed ea891d3f | `tests/mods_chrome_screens_window.rs` panicked "worktree-menu-local-/work is drawn" at every HEAD. The test was stale, not the menu: the project row's + is transparent until hover (`rowAction` reveal `project`, as on the web), and `gpui.mjs` never names a node built transparent (`unprobed`; hover changes only how GPUI paints it). The test now hovers the row, checks the + lights under the pointer and presses its laid-out box. | none | `crates/perch-native/tests/mods_chrome_screens_window.rs` (`click_worktree_plus`) | none |
| V20 | Terminal view, suggestion bar (owner) | fixed 392dd8f3 | A lead's suggested tasks sat in a bar at the top of its pane, above the terminal; the web shows its cards above the composer, at the bottom. Now the bar sits under the terminal with its reserved height (the last row stays visible above it), only in the lead's own pane: never on another tab, in a split pane of another session, or in the drawer. | `mods_terminal_suggestions_window` | `crates/perch-native/src/workspace.rs` `pane()` | SC9 |
| V21 | Agent mail, child status note | fixed (spec) | `agent-mail.spec.ts` waited for a "finished its turn" note that the core no longer queues by design (a lead is woken only by a child's `perch report` or a quiet child, ARCHITECTURE); the child's task had no report, so no kind=note row was ever made. The spec's child now ends with `perch report <marker>` and the note must quote it; the family line accepts the newest message from either side. Passes live (haiku lead and child, 28 s). | `e2e/agent-mail.spec.ts` | `server/agent_mail.rs` `note_report` | SC9 |
| P1 | Editor toolbar | polish, fixed b92cd205 | In the file editor toolbar, "Ask agent…" sits about 6 px higher than Source, Preview, Wrap and Reload. The path label is cut to "README…" although the toolbar has room. | `d1280-w420-md.jpg`, `l1280-w420-editor-wide.jpg` | `packages/web/src/stock-ui/files/` editor toolbar | SC8 |
| P2 | Editor | polish, deferred: a horizontal scrollbar or an edge fade is a product call that DECISIONS does not settle for the editor (2026-11-18 asks a visible scrollbar for the review diff only); owner to choose | Lines wider than the pane are clipped with no horizontal scrollbar or edge cue until scrolled. Discovery is hover- or gesture-only. | `d1280-w300-editor-wide.jpg`, `d1728-w420-editor-wide.jpg` | `crates/perch-native/src/editor/` | none |
| P3 | Review rail | polish, fixed 079be936 | Changed paths sort lexically: `module_1`, `module_10` … `module_19`, `module_2`. A natural sort reads better. | `d1728-w420-review.jpg` | `review.tsx:200` tree sort | none |
| P4 | Review toolbar | polish, fixed 079be936 (the whitespace glyph is now an open box with a text line above it; the buttons keep their tooltips and pressed state, and no label text was added, so the toolbar width is unchanged) | The icon-only buttons (open file, wrap, whitespace "⎵", ±3) carry their meaning only in tooltips, and the whitespace glyph reads as an underscore. | `d1280-w420-review.jpg` | `stock-ui/review` toolbar | none |
| P5 | Launcher (tab +) | polish, fixed 1cf9da47 (the "+" picker is `stock-ui/new-session`: its rows carried the menu hover fill and the selection fill) | In the "+" picker, both "Pi" (pointer row) and "Terminal" (selected row) are filled, so it is unclear which Enter picks. | `m1280-tab-new.jpg` | `packages/web/src/stock-ui/launcher/` hover versus selection fill | none |
| P6 | Sidebar headers | polish, fixed 3a911b17 (the project list insets its rows 3 px, so the Quickchat button now takes that off its own padding) | The "QUICKCHAT" header starts about 6 px right of "PROJECTS", in the isolated instance and in the owner's app. | `d1280-w420-files.jpg`, `owner-01-current.jpg` | `stock-ui/sidebar/` section header padding | none |
| P7 | Sidebar dirty marker | polish, fixed 77e23f96 | Project rows put the dirty dot right after the branch ("vietnativekey main ●"), but the workspace row pins it far right ("perch main … ●"). | `owner-01-current.jpg` | `stock-ui/sidebar/` row anatomy | SC2 |
| P8 | Tab stack count | polish | On the lead's tab, the stack's open count "−" sits next to "×" and reads as a minimize button. | `owner-01-current.jpg` | `stock-ui/tabs/` stack count | none |
| P9 | Settings nav / icons | polish; the terminal glyph is fixed eb0d9380 (an outline in the text colour, no longer a black tile); "Back to app" deferred: it is not centred but pushed 84 px right on purpose, to clear the macOS traffic lights that sit in that header (web `SettingsPage.tsx` and native `mods/settings`), and it cannot be left-aligned without moving it off the lights' row | "‹ Back to app" is centred over a left-aligned nav list. In the light theme, Quickchat's terminal glyph is a filled black square beside outline icons. | `d1280-w420-settings.jpg`, `l1280-w420-files.jpg` | `stock-ui/settings*` nav header; sidebar terminal icon | none |
| P10 | Keybind help | polish; deferred: the two rows are already told apart (⌘K reads "Open Navigator (outside terminals)" since 8b4bf895) and are two real bindings in `keybinds.ts` and `keymap.rs`; one row would need a shared registry change in both and the Keyboard settings page | The help sheet lists ⌘P and ⌘K as both "Open Navigator", and the palette and Navigator draw the same screen. The duplicates are worth one line ("⌘K outside terminals"), not two rows. | `d1280-w420-help.jpg` | `stock-ui/keybind-help` | none |

### Phase 2 overlap (not counted above)

- The **dropdown toggle** bug's trigger appears in more places than the review: the review's "To", "Working
  tree", "All files" and "±3"; Settings' "Empty workspace opens" and "Default search engine". All of them go
  through `components/ui/select.tsx`, so one fix there covers them.
- **Narrow Git view:** at a 300 px drawer the Git header wrapped cleanly in this seeded state (`d1280-w300-git-drawer.jpg`).
  The owner's clipping depends on longer branch names; B1 (scrollbar over the last row) and the pinned gutter the owner
  asked for in phase 2 both live in the native `DiffView`, so phase 2 and the B1 fix should not run at once.

## Shared causes

| cause | entries | one fix |
|---|---|---|
| SC1 | B1 | `DiffView` reserves its horizontal scrollbar's height (or overlays it on padding, not text) |
| SC2 | V2, V3, P7 | Sidebar row: name flexes to the trailing marks; branch and dirty mark keep one place |
| SC3 | V6, V7, V8 | One path formatter (`~` for home, middle ellipsis) used by status, Navigator and the new-session picker; names win width over paths |
| SC4 | V1 | Feed Git status to the native Files screen, or hide the label where it does not apply |
| SC5 | B5 | `ChangesTree` measures on first layout natively, not only on scroll |
| SC6 | B2, B3, B4 | Phase 8 (chat and Project home port); until then hide UI mode, "Agent on the chat tab" and dead hand-offs natively |
| SC7 | V5 | Keycap `nowrap` or width from content |
| SC8 | P1 | Editor toolbar items share one baseline; the path label takes free width |
| SC9 | V4 | Tab strip overflow affordance |
| SC10 | V11 | Light-theme pane focus colour from the palette |

## Proposed batch order

1. **Blockers that are not phase 8:** B1 (SC1, after phase 2's `DiffView` work lands, same files) and B5 (SC5,
   `review.tsx`, one window test at 1728x1117 counting drawn rows).
2. **Phase 8 scope or a stopgap:** B2, B3 and B4 (SC6). If phase 8 is later than the release, hide UI mode and
   "Agent on the chat tab" natively and remove the dead "Open in Perch" buttons as a stopgap.
3. **Files Git status:** V1 (SC4), one native test that the explorer shows "Git snapshot" on a repository.
4. **Truncation and paths:** SC2 (V2, V3, P7) and SC3 (V6, V7, V8). These are separate files, so they can run in
   parallel, each with one jsdom or window test at a narrow width.
5. **Strip and start page:** V4 (SC9) and V5 (SC7).
6. **Review correctness:** V9 (count mismatch), V17 (target label) and V10 (duplicate drawer review: a decision for
   the owner first).
7. **Confirm before fixing:** V12 (stale worktree row) and V13 (split from Quickchat) need a lit check. V14 (`perch
   mod` against native) goes to the CLI phase 6 owner.
8. **Tests:** V15 and V16.
9. **Polish:** P1 to P10, grouped by file (editor toolbar, review toolbar, sidebar, launcher, settings, keybind help).

## Unresolved questions

- Should the drawer's Git tab hide (or show something else) while a review tab of the same folder is focused (V10)?
- V12's "read-and-execute-users-hwii…" row is a stale checkout spawned before spawned checkouts were hidden. Hide or
  remove it from its menu, or say whether a one-time cleanup is wanted.
