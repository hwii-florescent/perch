# Fix report: open-decisions-on-main, review round 2

Branch `open-decisions-on-main`, commits `1ff2f97b`, `c2569bf8`, `ee7a5658`, `991a89c4` on top of `b79b069a`.
Review: `plans/reports/adversarial-review-261129-open-decisions-round-2.md` (main checkout). Orca and VS Code stay
the behavioural reference (DECISIONS 2026-11-28). Not pushed.

## Classes behind the findings, and the audit of `main..open-decisions-on-main`

### 1. Every caller of the Run confirmation

Callers found in the diff (and on main): web Navigator `> command` and saved commands (`workspaceActions.runAction`),
web mod `tab.new {argv}` and `project.new {argv}` (`modCommands.ts`, also reached by keys, `perch mod do` and
Settings' Log in), native Navigator `run` (`workspace.rs` command handler), native `project.new {argv}`
(`confirm_project_run`), the e2e probes (`workspace-run.check.mjs`, `remote-runtime.spec.ts` RR6) and the hub relay.

Closed at one place, the core: `workspace.run.ask` resolves host, the folder's real path with device and inode,
and the program (shell command, or `argv` as data), holds that as one approval for this connection and request id
(`server/terminal.rs` `RunAsks`, at most 16 waiting), and answers `workspace.run.asked` with exactly that. Every UI
shows only the asked answer. `workspace.run` under the same id takes the approval once (a replacement request id
cannot inherit it; an older client's unasked `workspace.run` is refused), refuses another program, workspace or
folder identity, and launches through `RUN_WRAPPER`, the PTY's first process, which refuses to run anything unless
`pwd -P` and the inode are the approved folder's (exit 126, "nothing ran"). The hub forwards ask and run only to
`workspace.run.v2` hosts and binds a remote approval to the browser connection that asked.

Every caller above now asks first; no caller sends `workspace.run` without an asked request id (grep of
`"workspace.run"` in web, native and e2e sources).

### 2. Every way a file or URL link can be opened

Paths audited: web terminal link (`links.openTerminalLink` → `openLocalFile`), web Markdown preview link
(`WorkspaceMarkdownPreview`), web chat Markdown (`ChatMarkdown`, raw hrefs), chat reveal (`openFileLink`, uses the
core's answer), web browser tab address/restore (`WorkspaceBrowser`), desktop child browser (`browser.rs` policy),
native terminal links (literal paths, `file:` declined), native child browser (`browser/mod.rs`, `view.rs`),
`openExternal`/`open_external`/native `open_link` (http(s) only, unchanged).

- Decoding: the core's `native_ui::file_links` is the one decoder. The web sends a terminal link as one `file:` URL
  (a bare path is encoded once, so `%`, `#`, `?` are part of its name) and a Markdown link as written after its
  encoded folder; the desktop's new `file_link_path` command runs the same resolver for the workspace choice and for
  Finder, so the click and the reveal name the same file. Chat already sent raw hrefs; native has no decoder of its
  own.
- Browser tabs: no entry point asks a browser tab for a local file any more (a program's file link opens in a file
  tab), so both browsers now show only the web. The web never loads a kept `file:` tab or page (empty bar); the native
  child browser refuses `file:` for typed, kept, page-, frame- and popup-initiated loads, and its file-loading code is
  removed. The desktop policy still lets a tab load the one file the UI asked for: the stock UI asks for none, and a
  mod is trusted code (DECISIONS 2026-11-08).

### 3. Local vs remote hosts

- Run: the core's ask handler runs only for local workspaces/folders on the core that runs it; a remote Run is asked
  of the remote core through the hub (qualified `workspaceId` or a non-local `hostId` with `folder`), the reply's
  `hostId`/`workspaceId` are rewritten to the browser's view, and only the asking connection can confirm. A v1 remote
  is refused (`qualified_or_unknown_runtime_requests_never_reach_local_handlers`), never served locally. Native Run
  stays local only.
- Links: unchanged rule, still enforced: a path a remote program printed opens nothing here (origin must be
  `local`); `file_link_path` returns nothing for a `file://host/` URL.

## Findings

Each: cause proved by reading the code, fixed at the shared place, one focused regression, revert check (the fix
undone alone, its test run).

| Finding | Cause | Fix | Regression | Revert check |
|---|---|---|---|---|
| B1 a press approves a request not picked | web `confirmRun` replaced the shown request and focused Run; Enter from any focus approved; native used constant button ids on whatever was current | queue (web `useRunAsk.queue`, native `run_asks: VecDeque`), each opens on Cancel, Tab trapped, Enter answers the focused button only, held/untrusted ignored, answers bound to the request id; native buttons carry the request id | `RunConfirm.test.tsx` (arrival mid-question, focus, held Enter), `runs.confirm.test.ts`, native `navigator_run_window` (arrival mid-question, Cancel default, held Enter, press begun on an earlier question) | queue → replacement: 2 web tests fail; no Cancel focus: 3 fail; native queue → replacement and native Run default: `navigator_run_window` panics. **Native per-question element id alone: revert fails no test** (GPUI already drops a press across the redraw); kept as defence, not proven |
| B2 cwd not enforced at spawn | core compared DB strings + `is_dir`; perchd (`server.rs:1184`) falls back to its inherited cwd | approval holds canonical path + dev + inode; `check_run_approval` compares identity; `RUN_WRAPPER` checks `pwd -P` and inode at exec | `run_refuses_anything_but_the_confirmed_program_workspace_and_folder` (real dirs: moved+replaced, symlink, gone), `run_launch_tests::a_run_starts_only_in_the_very_folder_confirmed` (the real wrapper) | identity → path compare: core test fails; inode check removed from wrapper: launch test fails |
| B3 web `project.new {argv}` skips the question / wrong folder | relied on frame order of project/workspace updates and the snapshot | ask by folder first (a cancel adds nothing), then wait for the create request's own `project.updated` and `workspace.updated` in either order | `modCommands.test.ts` (both orders, an unrelated add, existing project with a pinned sibling) | request-id filter removed: test fails |
| B4 links decoded twice | `links.ts`/`WorkspaceMarkdownPreview` decoded before `fs.links`, `file_links::route_href` decoded again; reveal used the JS path | raw href to `fs.links`; `file_link_path` for workspace choice and Finder | `server::fs::link_tests::a_link_is_decoded_once_to_the_file_it_names` (real files: `notes v2.md`, `notes%20v2.md`, `a#b.md`, `q?.md`, `café.md`, `file://`, `file://localhost`, `#L`, `:line`, `~`), desktop `a_file_link_names_its_file_decoded_once`, `links.test.ts`, `WorkspaceViewers.test.tsx` | Markdown callback back to decoded path: test fails; terminal back to `fileUrl`: test fails |
| S1 old cores ignore the folder check | optional field under the same v1 capability | `workspace.run.v2` advertised and required (UI, native, hub); v1 `expectedPath` removed | `hub::runtime::tests` (v1 remote refused), `runs.test.ts` (v1 host not capable) | hub requires v1: 2 hub tests fail |
| S2 Run is no browser cover | `BROWSER_COVERS` lacked `alertdialog` | added; Cancel/Run focus also calls `focusMainResponder` | `RunConfirm.test.tsx` "covers a browser tab's page" | selector removed: test fails |
| S3 active local HTML lacks provenance | web loaded kept `file:` tabs/pages; native allowed any existing local file for pages, frames, popups | browsers show only the web (no explicit-open entry point exists, DECISIONS 2026-11-28) | `WorkspaceBrowser.test.tsx` "a local file kept from before", native `only_web_and_blank_pages_navigate`, `frames_may_load_the_web_and_inline_content_only` | web shownUrl allows `file:`: test fails; native navigable allows files: test fails; frame policy allows `file`: test fails |
| S4 literal display gaps | RTL reorder in a field; native no scroll; argv POSIX-quoted into the user's shell | `direction: ltr; unicode-bidi: isolate-override`; native fields in a bounded `overflow_y_scroll`; argv carried as data and run as `"$@"` (no shell); each argument its own field | `RunConfirm.test.tsx` (style, each argument), `modCommands.test.ts` (argv sent as data), native `a_program_is_its_arguments_as_they_are`, launch test (argv passed as-is) | web argv → command: 3 tests fail |
| Nit blank line at EOF | — | removed | `git diff --check` clean | — |

Also fixed (found while doing B1, true on main too): native Run sent `native-N` request ids, which the core refuses
(it requires a UUID), so native Run never ran against a real core. `Command::Ask` now keeps a frame's own id, and
native Run uses a UUID (`agent_runtime::new_run_request_id`).

Why perchd is unchanged: the wrapper is the first process in the PTY, so it checks the folder at exec time whatever
perchd did with the cwd (including its fallback), and it works with any perchd version a host runs.

## Checks run (all on this worktree)

- `cargo test -p perch-core`: 1014 passed, 1 ignored.
- `cargo test -p perch-native --lib`: 342 passed, 1 ignored. Window tests: `navigator_run_window`,
  `workspace_keys_window`, `browser_tabs_window`, `mods_screens`: ok.
- `cargo test -p perch-desktop`: 20 passed.
- `npm run build`: ok. `npm test`: 180 files, 1542 tests passed. `npm run check:stock-ui -w @perch/web`: ok (212 files).
  After the build `git status` is clean, so the native mods export is unchanged.
- `node --experimental-strip-types e2e/workspace-run.check.mjs`: passed (asks first; resend refused).
- `cargo fmt --check`, `git diff --check`: clean. `cargo clippy --workspace --all-targets`: no new warnings
  (the 13 left are all in files or lines this round did not touch).
- Native/web parity gate: not run; no stock screen changed (Run's question is app-owned).
- Not run: `e2e/remote-runtime.spec.ts` RR6 (updated to ask first and to expect `alertdialog`); no real WKWebView,
  Finder or installed app. No live agent turn, no installed daemon, nothing took focus.

## Deferred / not proven

- The native per-question button id has no failing revert (see B1).
- The desktop child browser still loads a local file the UI asks for; the stock UI asks for none, a mod could.
- A web mod's own `api.socket`/`api.exec` stays ungated (DECISIONS 2026-11-08).
