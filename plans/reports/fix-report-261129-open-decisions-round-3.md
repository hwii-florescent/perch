# Fix report: open-decisions-on-main, review round 3

All 5 blockers and 4 should-fix items from `adversarial-review-261129-open-decisions-round-3.md` are fixed on
`open-decisions-on-main`. Each has a focused regression test that fails with the fix reverted. Nothing was pushed.

## Commits

- `5a177438` fix(run): B3, should-fix 1, 2, 3. A typed argv runs through `/usr/bin/env --` (`execvp` lookup), or
  directly when it names a path, so a `printf` on PATH runs instead of the builtin and gets exactly its arguments. A
  bare program name containing `=` is refused, because `env` would read it as a variable. The wrapper compares
  `stat`'s device and inode (`dev:ino`). A new `workspace.run.cancel` message (capability
  `workspace.run.cancel.v1`) drops the core's approval. The web and native send it on cancel, and the hub forwards it
  and drops a leaving browser's questions. A full queue (16 per connection, also per browser at the hub) refuses a
  new question instead of evicting one. A hub reply timer expires only the exact request it was armed for (a
  sequence number), so a question's timer can no longer expire its confirmation. Tests: `run_launch_tests`,
  `run_refuses_a_command_that_hides_characters`, `one_approval_runs_once_for_the_request_it_was_asked_as`,
  `hub::runtime::tests::a_run_question_timer_never_expires_its_confirmation` (paused clock; tokio `test-util` added as
  a dev feature), `a_cancelled_or_abandoned_remote_run_question_is_dropped_at_the_remote`, `runs.test.ts`, native
  `navigator_run_window`.
- `19a4b7a4` fix(projects): B1. `project.create`'s correlated snapshot carries `createdProjectId` and
  `createdWorkspaceId`. They are optional fields that older peers ignore, and the hub qualifies them. The web
  finishes the add from the snapshot. Tests: `hub::workspace::tests::project_create_completes_from_its_snapshot_when_the_rows_come_after`,
  the core's `adding_and_opening_a_project_runs_none_of_its_code`, and `modCommands.test.ts` (snapshot first,
  real store reducer). An older core still completes from its rows as before.
- `42d0b679` fix(links): B5. The `:line:column` suffix is read from the still-encoded path, and only then is the
  path decoded. So `notes%3A12` names `notes:12`, and a plain `:12` is still a line. Tests: `native_ui::file_links`
  and `server::fs::link_tests`, with the real neighbouring files `notes` and `notes:12`.
- `18661c80` fix(links): B4. `documentFileHref` and `openLocalFileLink` in `links.ts` are the terminal's route,
  now shared. A Markdown preview's absolute, `file:` or folder link and a chat link that names no workspace file
  use it in the desktop app: a workspace file opens in its tab, and a folder or a file elsewhere is shown in Finder.
  Remote documents stay on `fs.links`. The native terminal resolves a local `file:` URL with the core's resolver,
  then opens it in its tab or with `open -R`. Tests: `WorkspaceViewers.test.tsx` "desktop: a Markdown or chat link
  takes a terminal's route", `links.test.ts`, native `terminal::links::tests`.
- `5e310070` fix(native): B2. A waiting Run question counts as a page cover. The page hides, `Page::hide` hands the
  keyboard back to the window, and the page returns and takes focus once the question is answered. Test:
  `browser_tabs_window` "a run question covers the page and takes its keys".
- docs commit, should-fix 4: `docs/evidence/security-gates-2026-11.md` lists the new tests. It also says plainly what
  stays unverified: the real Tauri and WKWebView responder hand-off, native rendering of mixed right-to-left or long
  fields, real webview navigation callbacks, and Finder reveal with bundles and symlinks. The gates stay open.

## Checks

`cargo test -p perch-core` (1017 passed), `-p perch-native --lib` (342), the native harnesses `navigator_run_window`,
`browser_tabs_window`, `workspace_keys_window` and `mods_screens`, `-p perch-desktop` (20), `npm test` (1545),
`npm run build`, `check:stock-ui` ("stock-ui matches its sources"), and `cargo fmt --check` all pass. `cargo clippy
--workspace --all-targets` reports no new warnings; every remaining warning was already there before these commits.
`npm run test:mods-runtime` fails 48 tests here because this worktree has no parity web references and no built
runtime. That is an environment prerequisite, unrelated to these changes.

## Open questions

- A `file:` URL whose path holds a plain `:12` is still read as a line, as Orca reads it. Only an escaped colon is
  literal. If such URLs should name their path verbatim, that is a product decision.
- Native `project.new` still finds its new workspace by path. It is local-only, so the relay race does not reach it.
