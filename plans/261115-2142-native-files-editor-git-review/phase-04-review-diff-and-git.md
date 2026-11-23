---
phase: 4
title: "Review and Git: host Git store, native diff element, stock:review"
status: done (merged into feat/native-mods at 43831f82)
effort: 2.5 weeks
depends_on: [2]
---

# Phase 4: review, diff element and Git

Scouted 2026-11-15 on `feat/native-mods` at `5bfd0a47` (worktree `perch-wt/editor-p4`, branch `nm/editor-p4`).

## Context

- **Measured** (`measurements.md`): `stock:review`'s React rows on the runtime take 1.9 s to open 500 diff lines and
  do not load under the 50 ms render budget; 5,000 lines take 20 s, 1.3 GB and overflow the 256 MB script heap. Every
  wheel step re-lays out every row. A native diff element is required before review ships.
- **The screen.** `packages/web/src/stock-ui/review/main.tsx` (48 lines) calls `useGitReview(workspaceId)` and
  renders `WorkspaceGitReview` from `review.tsx` (928 lines). The rows are `review.tsx:828-874`: per file a header
  that sticks to the top (`sticky top-0 left-0`), per hunk a header that sticks only to the left (`sticky left-0`),
  per line a 4-column grid (old number, new number, marker, code; `0.75rem` mono, `leading-[1.5]`), kind tints
  (`color-mix` of green/red at 9 %, hover accent 15 %, selected accent 12 %), a hover `＋` button and, under every
  line inside a comment's range, its comment thread (`renderCommentThread`, `isCommentOnLine`). The comment
  composer (`review.tsx:875-881`) sits after the last file inside the same scroller. Wrap is `whitespace-pre-wrap`;
  unwrapped, one shared width (the widest line) scrolls sideways.
- **Draft state.** Unsent comment/commit text, selection, anchor, target, editing id and body, packet preview are
  `useResourceState` keys `review:<workspaceId>:*` (DECISIONS 2026-11-09). On native, `useResourceState` is the web
  module compiled into each screen folder's runtime (`mods-runtime/react/sdk.mjs:53`), a module-level `Map`: one
  `ShellRuntime` serves all mods (`src/mods.rs:545`), but `reload_now` (`src/mods.rs:785`) re-evaluates modules, so
  a mod reload loses those drafts today.
- **The store.** `packages/web/src/gitReviewStore.ts` (679 lines), tests `gitReviewStore.test.ts` (11 cases): one
  state per workspace (status, diff, comments, refs, action state and error, batch delivery, agent session, last
  agent turn); requests superseded per `(kind, workspace)`; 30 s timeout; at most 64 pending; a reply for a
  superseded id is consumed; disconnect turns in-flight requests into errors and never replays; action result
  refreshes status and the last diff; `mergeBatchDelivery` never downgrades; `review.batch.delivery` broadcasts are
  scoped to host and packet; `sendCreateComment` refuses without a server `sourceRevision`.
- **Native client today.** No Git code. `workspace.git` (sidebar `overview.js:328`, `folders.js:210`) falls to the
  hand-off (`handoff.open` `Place::Changes`, `src/workspace.rs:2519`). The request path exists: `Perch::ask` ->
  `Workspace::ask` -> `client::Command::Ask` (`src/client.rs:1516`) puts a request id on the frame and resolves on
  the reply (`answer_of`, `client.rs:1120`; an `error` with that id is the refusal; a dropped connection drops the
  sender, so the receiver is cancelled). `ask_frame`'s `ASKS` table (`client.rs:902`) lists what may be asked and
  has no field kind for a JSON object yet. Capabilities per host: `sidebar/navigation.rs:506` (`git.status` already
  read at `:1157`). Context Bridge exists only for terminals (`src/terminal/context.rs`).
- **Core.** `git.status|refs|diff|stage|unstage|discard.preview|discard|commit.preview|commit`,
  `review.list|create|update|resolve|delete|batch.preview|batch.send`, replies `GitStatusResult` ...
  `ReviewBatchSendResult` and the broadcast `ReviewBatchDelivery` (`protocol.rs:3276-3379`). Diff output is capped
  at 4 MB (`source_control.rs:31`), so 20,000 lines of 60 characters fit. No protocol change is needed.
- **GPUI.** `gpui::list` + `ListState` (`vendor/gpui-pre/src/elements/list.rs`): variable row heights measured on
  demand and cached in a sum tree, `reset`, `splice`, `remeasure`, `remeasure_items`, `scroll_to`. This is the
  measure-then-cache list the outline's risk asked for; `gpui-base`'s `virtual_list` needs heights up front.

## Requirements

1. **`DiffView` engine** (owner decisions 1 and 2: native, written for Perch). Draws the rows of
   `review.tsx:828-874` at web parity: unified view, both line numbers and the marker, kind tints from theme tokens,
   hover tint and `＋`, selection tint, file header pinned to the top while its file scrolls, hunk header pinned
   left, wrap toggle, one shared horizontal scroll when unwrapped, binary-file note, and comment threads (card
   with range label, status pill, body, Edit/Resolve or Reopen/Delete; in edit mode a multi-line field with Save
   edit/Cancel). Only visible rows are laid out and shaped.
2. **Budgets** (release, headless, 1280 x 800, 60-character lines, as `measurements.md`): open to first drawn frame
   500 lines <= 50 ms, 5,000 <= 150 ms, 20,000 <= 500 ms; wheel step <= 8 ms at every size; +80 MB physical
   footprint for 5,000 lines; one comment thread per 100 lines must not move any number by more than 20 %.
3. **SDK `DiffView`** (one shared screen source): `stock:review` places `<DiffView>` where it now maps rows. The web
   implements it with today's rows (same classes, test ids `git-diff-line`, `git-comment-add`, `git-line-comments`,
   `git-inline-comment`, data attributes), so `e2e/workspace-review.spec.ts` and the web look are unchanged. SDK
   minor bump; old clones that render rows keep working.
4. **Host Git/review store in Rust**: the states, transitions and guarantees of `gitReviewStore.ts` listed above,
   one state per (host, workspace) shared by every copy of the screen, its 11 test cases ported.
5. **Drafts survive a reload**: native `useResourceState` keeps values for the life of the mod engine, not of a
   module, so a mod reload or clone swap keeps unsent comment and commit text (web semantics: in memory).
6. **Lift the `workspace.git` hand-off**: the native client opens the review; stage, unstage, discard and commit go
   only through the core's preview receipts (`git.discard.preview`/`git.commit.preview` then the `previewId`).

## Design

### DiffView props (both platforms)

The diff and comments are not passed as props: on native that would convert up to 20,000 line objects into the
engine on every render. The engine reads them from the store by `workspaceId`; the screen passes view state only.

```ts
export const DiffView: (props: {
  workspaceId: string;
  path?: string;                       // one file, or every file of the diff
  wrap: boolean;
  selection: { path: string; side: ReviewSide; start: number; end: number } | null;
  editingCommentId: string | null; editingBody: string;
  onSelectLine(path: string, side: ReviewSide, line: number, extend: boolean): void;
  onAddComment(path: string, side: ReviewSide, line: number): void;   // the row's ＋
  onAskAgent?(path: string): void;                                    // file header's Ask agent
  onEditComment(comment: ReviewComment): void; onEditBody(text: string): void;
  onSaveEdit(comment: ReviewComment): void; onCancelEdit(): void;
  onResolve(comment: ReviewComment): void; onDelete(comment: ReviewComment): void;
}) => ReactElement;
```

- Web (`packages/web/src/components/GitDiffView.tsx`, exported from `sdk.ts`): today's rows moved out of
  `review.tsx` verbatim, reading `useWorkspaceGitReviewStore` for `diff`/`comments`. The comment-placement helpers
  (`commentMatchesDiff`, `isCommentOnLine`, `lineSide`, `lineNumber`, `filePathForSide`) move to
  `packages/web/src/gitReviewAnchors.ts`, used by the web `DiffView`; `review.tsx` keeps its own copies for the
  "Other review notes" list (a stock screen imports only the SDK and its siblings).
- Native: the runtime maps `DiffView` to an engine node through phase 2's slot
  (`{ kind: "engine", engine: "diff", key: "diff:<workspaceId>", props }`); callbacks become engine events.

- The composer. On the web it scrolls with the diff, after the last file; a native engine is its own scroller and
  cannot carry React after its rows. Recommended: on both, the diff container becomes a column, `DiffView` takes
  `flex-1 min-h-0` and scrolls itself, the truncation banner sits above and the composer below it (always in view,
  where today a comment on line 10 of 5,000 lines needs a scroll to the end to type). This is a small web UX change
  and needs the owner's approval (asked by the lead). Fallback until told otherwise: the web unchanged, and natively
  the composer drawn by `DiffView` as its last row (an edit field and the three actions, events to the screen).

### Native `DiffView` (`crates/perch-native/src/diff/`)

- `rows.rs` (no GPUI, unit-tested): flattens the store's diff for `path` into `Row::{FileHeader, HunkHeader, Line,
  Thread, Binary}` with, per line, `(file, hunk, line)` indexes, side, number and `selectable`; threads placed with
  the Rust port of `isCommentOnLine` (a thread row after each line its comment covers, as the web does today).
  Also the widest line in characters for the shared horizontal width. Rebuilt only when the diff, the comments,
  `path` or `editingCommentId` change (store revision counters), never on scroll.
- `element.rs`: an entity holding `ListState` (`ListAlignment::Top`, overdraw 400 px). Unwrapped line rows have one
  fixed height (`0.75rem * 1.5` at the window's rem); thread rows and wrapped rows are measured by the list and
  cached. Wrap toggle and width change call `remeasure()`; a comment change `splice`s only the affected range.
  Text is `StyledText` of the line (no syntax colours, as the web review). Horizontal offset: one `f32` shared by
  every line row, clamped to `widest * advance + gutters - width`, changed by horizontal wheel and shift-wheel;
  headers are drawn at x 0 (web `sticky left-0`, `w-[100cqi]`). Pinned file header: from `logical_scroll_top()`
  find the row's file and draw its header over the top unless the next file header is within one header height
  (pushed up, as CSS sticky does).
- `style.rs`: colours from theme tokens (`src/mods/theme.rs`): `green`/`red` 9 % over `panel-bg`, hover accent
  15 % (12 % on context), selection 12 %, numbers `overlay-0`, marker green/red/`subtext-0`, hunk header accent 8 %,
  file header `surface-1` 70 % over `panel-bg`; sizes from the web classes (gutters 2.5rem/2.5rem/0.9rem, 2.1rem/
  2.1rem/0.8rem under 700 px wide, thread inset 6.1rem/5.2rem).
- Input: click selects (shift extends) -> `onSelectLine`; hover shows `＋` -> `onAddComment`; the view takes focus
  on click; Up/Down move a keyboard row cursor over selectable lines (drawn as the web's focus ring), Enter/Space
  select (Shift extends), Tab leaves the view. (The web makes every row a tab stop; 20,000 tab stops natively
  would be worse, so this is the one deliberate input difference.) Thread edit field: `gpui-base`'s multi-line
  input, value from `editingBody`, each edit -> `onEditBody`.
- Memory: rows hold indexes into the store's diff (`Rc`), not copies of text.

### Host Git/review store (`crates/perch-native/src/git/`)

- `store.rs` (no GPUI, like `tabs.rs`): `GitReviewStore { workspaces: HashMap<(HostId, WorkspaceId), State>,
  pending: IndexMap<RequestId, Pending>, latest: HashMap<(Kind, WorkspaceId), RequestId>, superseded }` with
  `begin(kind, frame) -> Option<RequestId>`, `on_answer(id, Result<Value, String>)`, `on_delivery(msg)`,
  `on_disconnect()`, `expire(id)`, the merge rules (`mergeBatchDelivery`, `mergeComment`, the status/`lastAgentTurn`
  rule) and the `createComment` revision guard. Pure functions over `perch_core::protocol` types; the clock and the
  sender are passed in, so every web case is a plain unit test. Each workspace state carries a revision counter.
- `mod.rs`: a GPUI global owning the store, sending frames with `Workspace::ask` (its oneshot cancelled = the
  disconnect case for that request), a 30 s timer per request on the background executor, and a subscription to the
  client's `ReviewBatchDelivery` broadcast. Capability check: `git.status` in that host's capabilities, as
  `gitCapabilityForWorkspace`.
- `client.rs`: `ASKS` gets the 16 git/review kinds with a new `Field::Json(fn(&Value) -> bool)` (target, range)
  checked by deserialising into the protocol type; `answer_of` maps their results (without `type`/`requestId`).
- `mods/perch.rs`: `perch.gitReview(workspaceId)` snapshot (same object until that workspace's revision changes,
  as `useHostSnapshot` requires), `perch.git(action, args)` (promise for previews and batch), and
  `ready`/`workspaceName`/`startSnapshot`/`sessions` from the sidebar's store. `askAgent` is absent (the native
  client has no Context Bridge preview outside a terminal; the web hides Ask agent when it is absent), unless phase 2
  ships the editor's Ask agent first, then it is reused.
- Native SDK (`mods-runtime/react/sdk.mjs`): `useGitReview` over those, `DiffView` as the engine node,
  `useResourceState` re-exported with its `Map` kept on a host-lifetime object (`globalThis.__perchResources`,
  checked to survive `reload_now`) instead of module scope.

### Where the review opens natively

`workspace.git` opens `stock:review` for that workspace as a non-session tab (`review:<workspaceId>`, one per
workspace), using the non-session tab kind phase 3 adds for file tabs. Until that lands, the screen is developed and
tested as an in-flow screen in tests only; the hand-off stays the user-facing behaviour.

## Files

- New: `crates/perch-native/src/diff/{mod.rs,rows.rs,element.rs,style.rs}`, `src/git/{mod.rs,store.rs}`,
  `crates/perch-native/mods/review/{main.js,mod.json}` (hand-written, as other screens), `packages/web/src/
  components/GitDiffView.tsx`, `packages/web/src/gitReviewAnchors.ts`.
- Change: `src/lib.rs`, `src/client.rs` (`ASKS`, `answer_of`, delivery update), `src/mods/perch.rs`,
  `src/workspace.rs` (`workspace.git`), `src/test_mode.rs` (`review` opener), `e2e/native-parity/{named-elements.json,fixtures/}`, `mods-runtime/react/{build.mjs (SCREENS + "review"),sdk.mjs}`,
  `packages/web/src/stock-ui/review/{review.tsx,mod.json (api at the new minor)}`, `packages/web/src/{sdk.ts,
  perch-sdk.d.ts,mod-runtime.ts}` (SDK: the next minor, set at merge time by whichever phase merges later), `crates/perch-native/mods/perch.d.ts`, `Cargo.toml` (tests).
- Tests: `crates/perch-native/tests/{diff_element.rs,git_store.rs,review_window.rs}` (`harness = false`), unit
  tests in `diff/rows.rs` and `git/store.rs`, `packages/web/src/gitReviewAnchors.test.ts`.

## Spike result (2026-11-15, step 1 done)

`crates/perch-native/tests/diff_list_spike.rs` on `nm/editor-p4` (`53d9e99e`): a bare `gpui::list` of diff-shaped
rows (two numbers, marker, mono code, kind tints, hover), a thread row every 100 lines, offscreen, release, after a
warm-up window (the process's very first window costs about 0.5 s cold, once). Three runs plus one wrapped, all
under `PERCH_BUDGET_STRICT=1`: open 5.5-8.8 ms at 500, 5,000 and 20,000 lines (budgets 50/150/500 ms); wheel step mean
0.9-1.2 ms, worst 2.4 ms (budget 8). Threads and wrap change nothing measurable. The list cost does not grow with
size; the real element adds row building from the store, the pinned header and theme lookups, so the budgets keep
their margin. Decision 2 stands: write it. `globalThis` survives a mod reload: `tests/mods_render.rs` already asserts
it (an old version's `close()` writes `globalThis.closed`, the reloaded version draws it; passes on this branch).

## Steps

1. **Spike, 1 day** (done, see above) (local commits on `nm/editor-p4`): a bare `gpui::list` of 20,000 fixed-height mono rows with
   per-row `StyledText`, offscreen, release; time open and 20 wheel steps. Over 2x budget -> report and re-ask
   decision 2 (vendor `gpui-component` `diff`). Also confirm `globalThis` survives `ShellRuntime::reload_now`.
2. `git/store.rs` test-first: port the 11 `gitReviewStore.test.ts` cases as named below, then the rest of the
   store until they pass.
3. `client.rs` asks and answers; `git/mod.rs` global; `git_store.rs` window test against an isolated core.
4. `diff/rows.rs` with unit tests, then `element.rs` and `style.rs`; `diff_element.rs` timing check.
5. Web: move the rows into `GitDiffView.tsx` and the helpers into `gitReviewAnchors.ts`; `review.tsx` places
   `<DiffView>`; SDK minor bump at merge time; `npm test`, `e2e/workspace-review.spec.ts`, `npm run build`.
6. Native SDK (`useGitReview`, `DiffView`, `useResourceState`), `mods/review/`, `build:mods-runtime`;
   `review_window.rs`.
7. Placement (`workspace.git` -> review tab) once phase 3's non-session tabs are merged; gate states; memory.

## Tests (each named) and acceptance

- `git/store.rs` units, one per web case: `correlated_git_error_is_surfaced`,
  `correlated_review_error_resolves_the_action`, `git_error_reaches_the_git_state`,
  `comment_without_source_revision_is_refused`, `status_reply_keeps_action_state`,
  `explicit_null_clears_turn_absent_key_keeps_it`, `refs_keep_an_existing_action_error`,
  `superseded_preview_settles_and_late_reply_is_ignored`, `disconnect_clears_pending_and_never_replays`,
  `delayed_claimed_reply_cannot_undo_delivered`, `delivery_is_scoped_to_host_and_packet`; plus
  `request_times_out_after_30s`, `at_most_64_pending`, `action_result_refreshes_status_and_last_diff`.
- `diff/rows.rs` units: `rows_follow_files_hunks_and_lines`, `binary_file_is_one_note_row`,
  `thread_rows_follow_every_line_in_range`, `stale_or_other_target_comment_is_not_placed`,
  `path_filter_keeps_one_file`, `widest_line_counts_characters`.
- `tests/diff_element.rs`: `opens_within_budget` (500/5,000/20,000), `wheel_step_within_budget`,
  `threads_cost_within_20_percent`, `wrap_toggle_remeasures`, `pinned_header_follows_scroll`,
  `click_and_shift_click_emit_selection`, `keyboard_moves_and_selects`, `plus_emits_add_comment`,
  `edit_field_emits_body_and_save`; budgets fail at 2x (at 1x under `PERCH_BUDGET_STRICT=1`), numbers printed under `PERCH_DIFF_REPORT=1`.
- `tests/git_store.rs` (isolated core, a scratch Git repo): `status_diff_refs_round_trip`,
  `comment_create_update_resolve_delete`, `comment_anchor_survives_refresh_and_stale_is_marked`,
  `discard_needs_its_preview`, `commit_needs_its_preview`, `killed_core_turns_pending_into_errors`.
- `tests/review_window.rs` (offscreen window, isolated core): `opens_review_for_workspace`,
  `select_lines_and_comment`, `resolve_and_reopen`, `stage_and_unstage`, `discard_preview_then_confirm`,
  `commit_preview_then_confirm`, `draft_survives_mod_reload`, `two_copies_share_one_review`.
- Web: `gitReviewAnchors.test.ts`; `npm test`; `e2e/workspace-review.spec.ts` unchanged and passing.
- Gate: native states `review.empty`, `review.diff`, `review.selection`, `review.comment-thread`,
  `review.commit-preview`, dark and light, pass `node e2e/native-parity/compare.mjs` against the web reference.
  This phase owns their fixtures (a scratch repo and comments), web reference and native captures, and their named
  elements in `e2e/native-parity/named-elements.json`: the DiffView engine slot by its box, and DiffView rows with
  ids (`git-diff-line` per row with path/side/line, `git-file-header`, `git-hunk-header`, `git-line-comments`).
  Phase 7 only verifies them.
- `test_mode.rs` opener for phase 7: `review` (`{workspaceId}`: opens the review for a workspace, with its fixture
  diff loaded), and `close tab` for the review tab if phase 3 has not already added a general one.
- Timing tests (`diff_element.rs`) fail at the budgets themselves when `PERCH_BUDGET_STRICT=1`, at 2x otherwise.
- Memory: review of 5,000 lines <= +80 MB physical footprint (isolated, median of 3, as `measurements.md`).
- Numbers appended to `measurements.md`; plan.md validation checks green.

## Risks

- **JS side still sees the whole diff.** `useGitReview` hands `diff` to the screen (file list, Ask agent text,
  placement of other notes), converting every line to script values on each diff change. Measured in step 6;
  if 20,000 lines cost over 100 ms or 64 MB of script heap, the snapshot gives `hunks` lazily (a host getter) so
  the screen only pays for what it reads. The rows themselves never cross.
- **Engine slot from phase 2.** This phase needs the engine node, its events and focus hand-off. If phase 2's slot
  carries only the editor, adding a second engine kind is the first change here.
- **Pinned header and `container` widths** (`w-[100cqi]`, `@container(max-width:700px)` gutters): the native
  element reads its own width for both; the gate states cover 1280 and a narrow pane.
- **Possible web bug kept for parity:** a comment over several lines draws its thread under every line of its
  range (`isCommentOnLine`), so a 5-line comment shows 5 times. Reported; not changed here.
- **Old clones** that render rows themselves keep working but stay slow natively; `perch mod` should say so
  (not in scope).

## Rollback

All additive on native; `workspace.git` goes back to the hand-off. The web change is one component moved behind the
SDK; reverting restores the rows in `review.tsx`.

## Needs from earlier phases

- Phase 2 merged: engine node in the runtime (describe/translate, key, events, focus) and a way to register a second
  engine kind. Phase 1 is not needed (no syntax colours in the review).
- Phase 3's non-session tab kind for step 7 only; steps 1-6 do not wait for it.

## Next steps (checkpoint 2026-11-16, `nm/editor-p4`, nothing merged into `feat/native-mods`)

Done and committed: the Rust Git/review store `src/git/store.rs` (17 unit tests: the 11 web cases plus timeout,
64 pending, refresh after an action, unavailable host, per-source revision); the diff rows `src/diff/rows.rs`
(6 unit tests); the native `DiffView` `src/diff/element.rs` and its test `tests/diff_element.rs` (the timing test
phase 7 runs strict: `cargo test --release -p perch-native --test diff_element` with `PERCH_BUDGET_STRICT=1`;
release numbers: open 6-10 ms at 500/5,000/20,000 lines, wheel step 2.3-2.7 ms mean, threads within noise).

Checkpoint 2026-11-16 (later), also done on `nm/editor-p4` (head `f6fe0af2`, `feat/native-mods` merged in at
`1edb48ec`, phases 2 and 6 included): `"diff"` engine kind and `perch-diff` (`src/diff/host.rs`); the window Git
host `src/git/mod.rs` through `Workspace::ask`; `useGitReview`, `DiffView`, `FileIcon`, `GitMarker` in the native
SDK; web `GitDiffView.tsx`, `gitReviewAnchors.ts`, composer pinned (SDK 1.11, DECISIONS 2026-11-16); stock
`mods/review/` shipped in `STOCK`, screen `review` (floating until a review tab exists). Tests:
`tests/diff_engine_window.rs` and `tests/git_store_window.rs` (real core: status, diff, comment, preview receipt,
the stock review running natively with its diff in the native view); lib 294 pass; web vitest 1418 pass (one
load-dependent flake, different test each full run, passes alone); mods-runtime node tests fail only on "no web
reference" (needs `npm run parity:web`). `e2e/workspace-review.spec.ts`: 2 desktop tests pass; the 2 phone tests
are updated for the Files/Git drawer (6de4fd25), not yet run (ports 7799/7800 are shared, asked in the report).

Next, in order:
1. Owner rule (2026-11-16): no Playwright e2e before merging; unit/window tests and the parity gate gate the merge.
   The 2 updated phone tests run with the rest of e2e on `feat/native-mods` after merges.
2. Phase 7's `test_mode.rs` has not landed: put the opener in its `open_review` (step `review <ws>`) when it does.
3. Phase 3's non-session tab kind has not landed: then place the review as a tab (`workspace.git`) instead of the
   floating screen, and add `tests/review_window.rs` cases on it.
4. Gate states `review.*` (fixtures, web reference, captures, named elements), memory check, `measurements.md`.
5. Merge into `feat/native-mods` once steps 2 and 3 have their dependencies.

## Lead note 2026-11-16 11:35 UTC (message limit reached; read this)

Your diagnosis is right: update the 2 stale `workspace-review.spec.ts` tests for the removal of 'Mobile panes'
(6de4fd25) instead of waiting for a view that no longer exists. Ports 7799/7800 are shared; ask in your report before
using them.

## Status 2026-11-16 (`nm/editor-p4`, feat/native-mods `1a150946` merged in)

Done: the review is a tab (`<workspace>\n\0review`, the web's `fileTabKey`, labelled "Changes", screen
`review#<tab id>`) and the drawer's Git tab draws it (`review#drawer`) instead of the hand-off
(`src/workspace/review.rs`, command `review.open`). `open_review` in `test_mode.rs` opens the tab.
`tests/git_store_window.rs` opens the review tab against a real core. Gate: `review.{empty,diff,selection,
comment-thread}` x light/dark all pass at a tab pane's size (960x720). host.js fix: `refresh()` now sees
`perch.diff` seqs and Git review changes. The diff row ring shows only after a key (web `:focus-visible`).
Memory: idle 108.6 MB, review of 5,000 lines +5.9 MB (budget +80), measured with the console locked and
the display asleep, so no frames were drawn (see `measurements.md`).

Left:
- Commit-preview gate state: needs a canned core answer for `git.commit.preview` in the native parity host
  (the preview lives in the screen's state after a promise). Not small.
- Review tabs are not restored after a restart (file-tab persistence skips `\0` ids); the web keeps them.
- Mod engine gaps seen in the review captures (within the gate's tolerance): an unchecked checkbox draws
  filled, and `@container` queries are not applied (the narrow-layout chevron shows at 960 px).
- E2e (`workspace-review.spec.ts`, incl. the 2 updated phone tests) runs on `feat/native-mods` after merges.

## Merged 2026-11-16 (feat/native-mods `43831f82`)

Checked before the merge, on `nm/editor-p4` with feat/native-mods `88fd2294` merged in: the gate exits 0 with web
references regenerated in this checkout; the full `cargo test -p perch-native` passes (`files_drawer_core` only with
the probe environment sanitized: run with this session's `PERCH_*` and shell shims, its cleanup halts on "owned runtime
has a detached process group"); vitest 1,426; mods-runtime node 106. Also in this round: the diff view draws SF Mono
(the gate now fails Menlo); `workspace.git` shows that workspace's review in the drawer's Git tab; the tab strip's
capture host gets `Perch::register`'s modules through `register_with` (its missing `perch-markdown` failed the
select and tab-drag captures).

Left: as listed above, plus the review's Ask agent through the native Context Bridge (now on feat/native-mods).
