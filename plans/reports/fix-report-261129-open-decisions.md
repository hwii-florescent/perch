# Fixes for the open-decisions review (2026-11-29)

Branch `open-decisions-on-main`; review: `plans/reports/adversarial-review-261129-open-decisions.md`.
Commits: a1194352 (core), 09897583 (web Run), 17df86f3 (native Run), 4d836de4 (web links), 46bb813a (desktop
browser), 4d1da4cd (docs).

## Classes audited across the whole main..branch diff

### Every caller of the Run confirmation

| Caller | Before | Now | Test |
| --- | --- | --- | --- |
| Web Navigator `>` row | Navigator's own `ConfirmDialog` (mod-replaceable `stock:confirm`, own document Enter handler) | `actions.run` → `confirmRun` (app-owned `RunConfirm`) → `runTarget` | `Navigator.test.tsx`, `RunConfirm.test.tsx` |
| Web `tab.new {argv}` (mod `api.run`, key, `perch mod do`) | `stock:confirm` then live store data | `confirmRun` → `runTarget` | `modCommands.test.ts` |
| Web `project.new {argv}` | ran in `activeWorkspaceId` | the workspace with the created project's host **and** path | `modCommands.test.ts` (pinned worktree listed first) |
| Web Settings' Log in | `tab.new` in the focused workspace (could be remote) | `logInHere`: focused local, else first active local, else a toast | `modCommands.test.ts`, `MachineCheck.test.tsx` |
| Native Navigator Run | confirm screen's result trusted | Rust `run_ask`, then `run_confirmed` (path re-checked, `expectedPath`) | `tests/navigator_run_window.rs` |
| Native `project.new {argv}` | confirm screen; ran in `landing_workspace` (pinned first) | Rust `run_ask` on the canonical folder; workspace by project+host+path; `expectedPath` | `tests/workspace_keys_window.rs` |
| Core `workspace.run` (all of the above) | controls refused only | hidden chars refused; `expectedPath` checked | `server::terminal::tests` |

Every path shows host, folder and command, runs only that (folder snapshot + core check), only on a trusted/non-held
press, once (`answered` guard; one pending question; a newer one cancels the older).

### Every way a file or URL link is opened

| Route | Now | Test |
| --- | --- | --- |
| Web terminal link (`openTerminalLink`) | http(s): browser tab / Cmd OS browser. Local file (desktop, local origin only): `fs.links` in the innermost local workspace → file tab; folder / no workspace / Cmd → Finder. Never the browser tab or default app | `links.test.ts` |
| Web chat (`ChatMarkdown`) | resolved file → file tab; Cmd → Finder only if workspace **and** printing session are local; any `<a>` (SVG too) and middle click prevented | `chat.links.test.tsx` |
| Web Markdown preview | relative link → `localFilePath` (confined) → `fs.links` → file tab / Cmd Finder; a planted `data-file-path` is dropped | `WorkspaceViewers.test.tsx` |
| Web `openExternal` | http(s) only (unchanged) | `links.test.ts` |
| Desktop child browser | popups and page navigations: http(s), `about:`, and only the file the UI asked that tab for | `browser::script_tests::a_page_opens_only_the_web_by_itself` |
| Native terminal | unchanged on this branch (Cmd+click: file tab or Finder) | `tests/workspace_render.rs` |
| Native Markdown preview | unchanged: file links open nothing (documented as not built) | — |

### Local vs remote hosts

- Run: native runs only on `LOCAL`; web snapshots `hostId` and refuses a changed host; the remote path keeps the
  existing `workspace.run.v1` gate. Log in never lands on a remote workspace.
- Links: a local file opens only for a known local origin (terminal/chat session host, not the focused workspace);
  chat reveal now checks both workspace and origin. Markdown preview asks `fs.links` on the workspace's own host, so
  a remote document resolves on its host and opens in its file tab; reveal is local only.

## Findings

| Finding | Cause (proved by reading + revert) | Fix |
| --- | --- | --- |
| B1 | approval went through `stock:confirm`/slots, native trusted the screen's result | app-owned `RunConfirm` / Rust `run_ask` |
| B2 | Navigator and stock confirm each had a document Enter handler | `RunConfirm` capture handler with `stopImmediatePropagation`; stock confirm answers only when opened last |
| B3 | live store data / `activeWorkspaceId`; native `landing_workspace` and raw folder | snapshot `RunTarget`, project+host+path pick, canonical folder, `expectedPath` in the core |
| B4 | `char::is_control` misses bidi/zero-width | `visible_text::is_hidden` (core) and `visibleText.ts`; fields `<bdi>` isolated |
| B5 | preview stripped relative hrefs; terminal file: went to the browser tab (macOS regular files only) | `fs.links` → file tab, Finder fallback |
| S1 | native results routed by screen id only | per-opening serial, `screen_closed_by` drops a stale result |
| S2 | Log in used `tab.new` in the active workspace | `logInHere` |
| S3 | `on_new_window` navigated anything; no `on_navigation` | `page_may_open` / `may_navigate` |
| S4 | evidence overstated; chat reveal checked workspace host only | docs narrowed (mocks, policy fn, not real webview); origin check |
| Nit | comment and fixture said "default app" | reworded; fixture is a Finder failure |

## Revert checks (each fix undone alone; its test failed)

RunConfirm repeat/trusted key, stopImmediatePropagation, fresh-press requirement; stock confirm stack; web moved
folder; web hidden chars; project.new path; Log in local; terminal file link → file tab; chat origin check; SVG
anchor handling (both `!.trim()` sites); Markdown relative link; planted `data-file-path`; core hidden chars; core
moved folder; child browser `file:`; native held Enter; native project.new path; native stale screen result; native
moved folder (test added for it). Not revert-provable in jsdom: `closest("a")` vs `closest("a[href]")` for an SVG
`xlink:href` (jsdom matches both).

## Checks

cargo test -p perch-core (1011 + others, ok); cargo test -p perch-native --lib (343 ok); native window tests
navigator_run_window, workspace_keys_window, mods_screens (ok); cargo test -p perch-desktop (19 ok); npm test (180
files, 1539 tests); npm run build; check:stock-ui (212 files); mods export --check (97 files current); parity gate
navigator + confirm, both themes (24 states PASS); clippy --workspace --all-targets: no warnings in changed code
(all reported are in untouched files); cargo fmt --check clean.

## Deferred / open

- Native Navigator Run closes the palette before the question (native navigator actions close it); on the web a
  cancel returns to it. Recorded in DECISIONS.
- The Rust question's mouse path (backdrop, buttons) has no window test; keys are tested.
- Unresolved for the owner: native Cmd-only link activation vs the web's plain click; whether a local HTML file
  the UI explicitly opens in the desktop child browser (main's existing `load_file`) should run at all. Program
  links no longer reach it.
- No end-to-end run of the child browser's navigation policy in a real WKWebView.
