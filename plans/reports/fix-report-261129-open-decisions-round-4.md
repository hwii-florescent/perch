# Fix report: open-decisions-on-main, review round 4

Blockers 1-3 and the should-fix from `adversarial-review-261129-open-decisions-round-4.md` are fixed on
`open-decisions-on-main`. Each fix has a focused regression test that fails when the fix is reverted. Blocker 4
(the real Tauri child view, WKWebView, Finder and RTL checks) was out of scope: it stays unverified and its gate stays
open. Nothing was pushed.

## Commits

- `4f704640` fix(links): blockers 1, 2 and 3.
  - Root cause of blocker 1: DOMPurify's URI check drops any attribute value that starts with a scheme it does not
    know. That includes `file:` and also `notes:12`. The chat's `href` hit this check, and so did the preview's
    allowlisted `data-file-path`.
  - Chat now moves every non-web `href` to `data-href` before sanitizing (`markdown.ts`). The default `data-*`
    handling keeps it as written, and any `data-href` the message planted itself is dropped first. The preview marks
    `data-file-path` as URI-safe (`ADD_URI_SAFE_ATTR`). Neither one is a navigable `href`.
  - Blockers 2 and 3: the desktop's `file_link_path(href, base)` resolves a link as written against the folder it is
    relative to, using the core's `resolve_link`. That folder is the document's folder or the chat's workspace, and
    `~/` resolves to HOME. `openLocalFileLink` uses that one path for the workspace choice and for Finder, and sends
    it to `fs.links` as a `file:` URL with each name encoded, so the tab names the same file.
  - On the desktop the preview keeps every local link as written. Remote documents and the plain browser keep the
    confined `documentLink` path, and images are still confined. `documentFileHref`, which joined `~/` onto the
    workspace, is replaced by `localDocumentLink`, a filter only.
  - Tests in `WorkspaceViewers.test.tsx`:
    - "a file: link survives each viewer's sanitizer": the preview and the chat each open the exact tab for
      `notes%3A12` and for `notes:12` (beside `notes`), and send the exact Finder request.
    - "workspace root or a folder beside it": `file_link_path` gets `{href, base: "/tmp/w/docs"}`, and Finder gets
      `/tmp/w` and `/tmp/handbook`. The same remote links get no target, no IPC and no `fs.links` call.
    - "`~/` link": Finder gets `$HOME/...`, and `./~/...` opens the workspace's literal `~` folder in its tab.
    - Desktop test `a_relative_link_resolves_against_its_folder_and_home`.
- `4a7b1d8f` fix(run): the should-fix.
  - `abandon` now also releases `Kind::RunAsk`, and `release_late` cancels a late `workspace.run.asked` at the
    remote.
  - A `workspace.run.cancel` for a question still pending from this browser abandons it at the hub.
  - The web's 20 s `askRun` timeout sends that cancel, on hosts that support it.
  - Tests: `hub::runtime::tests::a_remote_run_question_asked_after_its_browser_left_or_gave_up_is_dropped` (paused
    clock). It covers three departures: the browser leaves, the browser cancels, and the hub timer expires. In each
    case the late answer is cancelled at the remote and nothing is held. A fresh set of 16 questions then still goes
    through. Also `runs.test.ts` "cancels a question the core has not answered in time".
- `f93ff820` docs: `docs/evidence/security-gates-2026-11.md` describes the new link and Run behaviour and names the
  new tests. The platform gaps stay listed as unverified.

## Checks

- `cargo test -p perch-core`: 1018 passed.
- `cargo test -p perch-native --lib`: 342 passed. No native code was touched, so no native window tests were run.
- `cargo test -p perch-desktop`: 21 passed.
- `npm test`: 1549 passed in 180 files.
- `npm run build` and `npm run check:stock-ui -w @perch/web` (the stock-ui export check): passed.
- `cargo fmt --check`: clean.
- `cargo clippy --workspace --all-targets`: no warnings in touched crates. The warnings it prints are in perch-native
  test targets that this change did not touch.
- The revert checks were run: each test listed above failed with its fix taken out.

## Unresolved

- Blocker 4 (real platform checks) still needs real windows and the owner's permission to take focus.
