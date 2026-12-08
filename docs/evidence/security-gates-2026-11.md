# Security gates evidence (2026-11)

Evidence for the PUBLIC-ALPHA "Trust and network" gates, from branch `security-gates` (base
`c9e9c2d2`). Each gate names the test that fails if its defence is removed, the result on this
branch, the gaps fixed here and what is still unproven. A box in [PUBLIC-ALPHA](../PUBLIC-ALPHA.md)
is ticked only where this evidence covers the whole gate.

## Threat model

The core (`perch-core`, axum HTTP + WebSocket) owns PTY input, project files, Git, mods that run
programs (`/mods/exec`, `/mods/fs`), agent tokens and the paired-device list. It is reached by:
the desktop webview and native client on this machine (local UI token), paired phones over Phone
access or the relay (device token), agents (`/agent/*` with their own token), and a federating
hub (bearer token). What must hold: nobody without a credential reaches any data route; a
browser page from another origin cannot use a credential the browser holds; secrets stay out of
logs and URLs; SSH never weakens host verification or lends the agent by default; content a
project or a program carries (Git config, scripts, Markdown, SVG, HTML, links) never runs or
reaches app authority because Perch looked at it. Out of scope, as ARCHITECTURE says: an
unsandboxed process of the same OS user that reads that user's files.

## Gates

### Loopback/network-binding defaults (ticked)

- Test: `server::boot_smoke_tests::the_desktop_core_listens_on_loopback_and_only_a_headless_fixed_port_is_public`
  (`bind_address`, extracted from `run` so the rule is one function). Phone access:
  `server::phone_access::tests::serves_while_on_and_closes_and_locks_devices_when_off`,
  `proxied_and_lan_requests_are_never_local`. Result: pass.
- Defaults: desktop/in-process and port 0 bind 127.0.0.1; Phone access opens a second listener
  only while on; a headless core on a fixed port binds every interface where every data route
  needs a token. Documented in ARCHITECTURE "Remote and network boundaries".
- Fixed: a stale comment that said perch always binds `0.0.0.0`.
- Unproven: real Tailscale Serve (already listed in ARCHITECTURE).

### Origin/Host/authentication on every route (ticked)

- Tests: `server::local_authority::a_loopback_caller_needs_a_token_on_every_route` (now also
  `/mods/file`, `/mods/package`, `/mods/exec`, `/mods/fs`, `/mods/data`, `/terminal/read`:
  401 without a token, 403 with the right token from a foreign Origin; agent token refused off
  `/agent/*`; proxy headers void local authority; hub bearer and `directUrl` token),
  `a_sign_in_code_buys_the_local_cookie_once`,
  `server::boot_smoke_tests::browser_origin_and_live_device_revocation_gate_the_socket`
  (foreign Origin 403, DNS-rebound Host is not local, paired device works),
  `relay::tests::a_phone_pairs_and_works_through_the_relay_and_tampering_ends_its_session`,
  `server::uploads::tests::a_staged_picture_is_served_with_its_type_and_anything_else_is_not_found`.
  Result: pass.
- Native clients are tokened non-browser callers (no Origin) and go through the same
  `authorize_request`.
- Unproven: GET routes without an Origin (`<img>`/`<script>` loads) from a same-site page
  (another localhost port) carry the `SameSite=Strict` cookie; responses are opaque to that page
  and `workspace-file` sends `Cross-Origin-Resource-Policy: same-origin`, but the mod file routes
  were not checked for that header.

### Device revocation and disconnect; secrets not in logs or URLs (ticked)

- Tests: `browser_origin_and_live_device_revocation_gate_the_socket` (revoking closes the live
  socket, the token is refused after), `devices::tests::pairing_issues_one_token_per_code_and_revoking_ends_access`,
  `concurrent_last_seen_writes_cannot_restore_revoked_tokens`,
  `server::local_authority::no_secret_reaches_the_log` (new: captures every core log line at
  TRACE through a one-use sign-in, a wrong code, `/ws?token=`, a paired device and a bad bearer;
  none of the local token, sign-in code, pairing code or device token appears),
  `hub::tests::the_token_goes_in_a_header_and_never_in_the_url`, `a_query_token_is_hidden_from_logs`,
  `a_sign_in_code_buys_the_local_cookie_once` (code not echoed). Result: pass.
- URLs: the web client never puts a token in a URL (source search); the core still accepts
  `?token=` for a user-written `directUrl` and keeps it out of logs. The one-use sign-in code is
  in a URL by design and dies on first use.
- Unproven: logs written by the desktop shell or native client (only the core's were captured).

### SSH host verification on, agent forwarding opt-in (ticked)

- Gap fixed: the hub tunnel always ran `ssh -A` and linked the forwarded agent for the remote
  core. It now forwards only for a host with `forwardAgent: true` in `hosts.json` (new optional
  field in `hosts.rs`, `protocol.rs`, `protocol.ts`; absent means off), and the tunnel uses
  `PERCH_SSH` like every other ssh call.
- Test: `ssh::tests::the_tunnel_forwards_the_agent_only_when_the_host_opted_in` (no `-A`, no
  agent socket and no `SSH_AUTH_SOCK` export without opt-in; an old hosts.json stays off; no
  `StrictHostKeyChecking`/`UserKnownHostsFile` override in any ssh argument list). Source search:
  nothing in core, desktop, native or perchd disables host-key checking. Result: pass.
- Gap fixed: `ssh::base_args`, `base_args_plain` and `tunnel_args` passed `sshHost` straight to
  ssh, so a hand-edited `hosts.json` entry such as `-oProxyCommand=…` was read as an option.
  They now share `ssh::validate_ssh_host` with `scp_command` and `hosts.upsert`, and the hub
  checks the host before its first ssh. Test: `ssh::tests::every_ssh_path_refuses_a_host_that_reads_as_an_option`.
- Not changed: a person's own `~/.ssh/config` `ForwardAgent yes` still applies (their explicit
  choice).

### Adding/opening a project never runs its code (not ticked)

- Gap fixed: `git status` runs the program a repository's own `core.fsmonitor` names, so a
  downloaded project ran code as soon as Perch looked at it (proved with Git 2.54). Every
  `GitService` call now passes `-c core.fsmonitor=false`.
- Tests: `source_control::tests::status_never_runs_the_repositorys_fsmonitor_command` (fails
  without the fix), `server::boot_smoke_tests::adding_and_opening_a_project_runs_none_of_its_code`
  (booted core; `project.create`, `git.status`, `git.diff`, the Git poll; fixture carries Git
  hooks, fsmonitor, `diff.external`, a textconv driver, package.json scripts, a folder-open
  VS Code task, `.envrc`, Makefile, `.worktreeinclude`; fails without the fix). Result: pass.
- Still open (why the box stays open): a repository's configured **clean filter**
  (`filter.<x>.clean` with a `.gitattributes` match) runs on `git diff` and, for racily clean
  files, on `git status`. Turning filters off would break git-lfs repositories (their pointer
  files would show as changed). Deferred for an owner decision (per-project trust, or allow-listing
  known filters). Also not covered: `status.rs` and `worktree.rs` Git calls outside `GitService`
  (rev-list, worktree list: commands that read no worktree content).

### Run/external-open validate and need intent (not ticked)

Threat model: a Run starts any program as the person, so the only thing that may start one is the
person accepting a dialog that names the host, folder and command, once; nothing a project carries
(saved commands, scripts), a reconnect, a lost reply or a restart may start one, and a Run meant for
a remote host may never run on this computer. External open hands a URL or file to the OS, which
can launch apps: only http(s) (and `mailto:` in the native terminal) goes to the OS browser, a link
a program printed (terminal, agent chat, Markdown) opens a local file inside Perch or shows it in
Finder and never hands it to its default app (DECISIONS 2026-11-28, as Orca and VS Code open a
terminal's file link in their own editor), and a path a remote host's program printed is the
remote's, never a file on this computer. The
explorer's explicit "Open in Default App" and "Reveal in Finder" keep Finder semantics (explicit
intent, local workspaces only).

- Confirmation shows host, folder and command; cancel runs nothing: `Navigator.test.tsx`
  ("confirms a frozen Run target", now asserting `Host: This computer`; new "names a remote
  workspace's host in the Run confirmation and runs there only once accepted"; saved commands
  confirm before running), native `tests/navigator_run_window.rs` (confirm panel, cancel asks
  nothing, one confirmation one run). The core takes `workspace.run` only from the window, never a
  screen (`client.rs` `ask_frame` test "a screen never runs a program").
- A saved command never runs on save, project open or reconnect: `server::boot_smoke_tests::adding_and_opening_a_project_runs_none_of_its_code`
  (new: saves a command that would write the marker, adds the folder again on a fresh socket, and
  asserts no `run-*` session in any frame and no marker), `clean_saved_commands` tests.
- One-shot admission across a lost reply and a core restart: `db::sessions::tests::run_admission_survives_session_deletion_and_database_reopen`,
  `e2e/workspace-run.check.mjs` (asked first; a resent request is refused "nothing ran" and the command ran
  once), `runs.test.ts` (no resend on drop, timeout or reconnect; a lost
  remote reply settles only by the host's session list), `hub::runtime::tests::remote_run_forwards_its_uuid_unchanged_and_routes_the_run_session`
  (the remote's admission key is kept; a second send while in flight is refused).
- A remote Run is never redirected to the local host: `qualified_or_unknown_runtime_requests_never_reach_local_handlers`
  (absent host; new: a host that relays terminals but lacks `workspace.run.v2` is refused and
  nothing is forwarded), `workspace-run.check.mjs` (a `remote:` id is refused by the local handler,
  which also requires the workspace's `host_id` to be local).
- External open: desktop `open_external` (http(s) only); a link's file goes to Perch's own tab or to
  `reveal_in_finder`, never `open_in_default_app` (`links.test.ts` desktop case, `chat.links.test.tsx`
  "shows it in Finder on Cmd-click"); native `handoff::open_link` (https only), native terminal
  `links::resolve` and `Workspace::open_link_file` (`tests/workspace_render.rs` "a clicked link reaches
  the window's opener": a `.command` in a local workspace opens in its file tab and nothing reaches the
  system, a folder goes to Finder, `open -R`), native Markdown
  (`hostile_images_stay_text_and_hostile_links_never_open`), native browser `openExternal` (web
  pages only), `files.openDefault`/`files.reveal` (local workspace, path confined by
  `local_entry`). Web: `links.test.ts`, `chat.links.test.tsx`.
- Gap fixed: the web's `openExternal` passed any string to `window.open` in a plain browser (a
  `javascript:`, `data:` or custom-scheme URL from a screen or a stored tab). It now drops anything
  but http(s), the same rule as the desktop and native openers. Test: `links.test.ts` "opens only
  http(s) in a new tab without the desktop app" and the desktop case (no `open_external` call).
- Gap fixed: a terminal or Markdown `file:`/absolute-path link printed by a remote host's program
  opened the same path on this computer (web: Perch's browser or `open_in_default_app`; native:
  `open`). Web `openTerminalLink` and native `links::resolve` (now told whether the terminal runs
  here) refuse such paths unless the printing session is known to be local (the web reads the
  terminal's or chat's own session host, not the focused workspace; an unknown host counts as
  remote); web links still open. Tests: `links.test.ts` desktop case,
  `terminal::links::tests::a_path_of_any_kind_opens_when_it_exists_here`.
- Changed (owner delegated, 2026-11-28): the kind blocklist (`filesystem::RUNNABLE_KINDS`,
  `shows_when_opened`, the desktop's `link` flag) is removed with the last link that reached a file's
  default app: the web's Cmd/Ctrl+click on a terminal, chat or Markdown file link now shows it in
  Finder, and the native terminal's Cmd+click opens it in a file tab or shows it in Finder. Orca and
  VS Code refuse no kind because their links open files in their own editor; Perch now does the same.
- Gap fixed (found by the saved-command test, same class as the project-open gate): `worktree::run_git`
  ran `git status` for the worktree listing without `-c core.fsmonitor=false`, so adding a folder
  again ran the repository's `core.fsmonitor` and its `post-index-change` hook. It now passes the
  same config as `GitService` and `GIT_OPTIONAL_LOCKS=0`. Tests: `worktree::tests::the_dirty_check_runs_none_of_the_repositorys_own_programs`
  and the boot test above; both fail without the fix.
- Gap fixed (owner delegated, 2026-11-28): a mod's typed commands `tab.new {argv}` and
  `project.new {argv}` (also a key's, `perch mod do`'s and Settings' Log in) started a program through
  `workspace.run` without Perch's confirmation. Installing a mod is not intent to run a program (as
  Orca's plugins get no capability to start one), so both now ask with the Run confirmation's host,
  folder and command, and a cancel runs nothing. Tests: `modCommands.test.ts` "tab.new with argv runs
  its program only after the person confirms; a cancel runs nothing" and the `project.new` case, native
  `tests/workspace_keys_window.rs` "new project running" (asked first; Escape adds nothing). Not
  covered: a web mod is trusted JavaScript with `api.socket` and `api.exec` (DECISIONS 2026-11-08), so
  its own code can still start a program without asking. The confirmation is Perch's own (`RunConfirm`,
  native `workspace/run_ask.rs`), not `stock:confirm`, so a mod's screen or slot cannot answer it; it
  answers once, only to a trusted fresh press, opens on Cancel, and a newer question waits behind it.
  What it shows is what the core holds (`workspace.run.ask`: host, real folder with its device and inode,
  the command or each `argv` argument; a typed `argv` names an executable found as `execvp` finds it,
  through `env` or its own path, never a shell builtin, function or alias of that name, and gets exactly
  its arguments); `workspace.run` takes that one approval once, for that request id and connection (the
  hub binds remote ones to the asking browser), and the terminal's first process refuses to run anything
  unless its `pwd -P`, device and inode are the approved folder's, so a moved, replaced, remounted or
  vanished folder (perchd's fallback to its own cwd included) runs nothing. A cancel drops the core's
  approval (`workspace.run.cancel`, capability `workspace.run.cancel.v2`, relayed by the hub, which also
  drops a leaving browser's), and a connection with 16 questions waiting is refused a new one rather than
  losing one a person may still answer. A question still on its way when its browser leaves, stops waiting
  (the web cancels a question unanswered after 20 seconds) or the hub's own timer expires is dropped at the
  remote at once, without waiting for its answer (a remote takes the question's place before it resolves it, so
  however late it answers it holds nothing), so it holds no approval nobody sees and takes no place waiting. The hub
  moves a question between on its way, held and abandoned under one lock that its cancel, its timer and its browser
  leaving take too, so whatever order they come in it is dropped there exactly once; a core asked directly
  registers the question before it resolves it and shows or holds nothing a cancel dropped meanwhile. A relayed
  question's reply timer expires only that request, never the confirmation sent later under the same id. `project.new {argv}` finishes its add from the core's
  correlated snapshot (`createdProjectId`, `createdWorkspaceId`), so a remote snapshot that overtakes its
  row broadcasts no longer strands the approved Run. On native, a waiting question hides every live
  browser page and takes the keyboard back from it until answered. Tests (jsdom, the native test window and real processes, not the real
  webview): `RunConfirm.test.tsx`, `runs.confirm.test.ts`, `modCommands.test.ts`, `Navigator.test.tsx`,
  `server::terminal::tests::one_approval_runs_once_for_the_request_it_was_asked_as` and
  `run_refuses_anything_but_the_confirmed_program_workspace_and_folder` (real folders: moved and
  replaced, a symlink, gone), `agent_runtime::run_launch_tests::a_run_starts_only_in_the_very_folder_confirmed`
  (the real wrapper under `/bin/sh`, with a `printf` on `PATH` that must run instead of the builtin, and
  another device), `hub::runtime::tests` (`a_run_question_timer_never_expires_its_confirmation` on a paused
  clock, `a_cancelled_or_abandoned_remote_run_question_is_dropped_at_the_remote`,
  `a_remote_run_question_asked_after_its_browser_left_or_gave_up_is_dropped`,
  `a_remote_run_question_is_dropped_once_whatever_order_its_ends_come_in`: all 24 orders of answer, cancel,
  timer and leaving, then each departure racing the answer on threads), `server::terminal::tests::a_run_question_cancelled_in_any_order_holds_nothing_and_keeps_no_place`,
  `hub::workspace::tests::project_create_completes_from_its_snapshot_when_the_rows_come_after`, `runs.test.ts`,
  native `tests/navigator_run_window.rs` (a cancel sends `workspace.run.cancel`), `tests/workspace_keys_window.rs`,
  `tests/browser_tabs_window.rs` "a run question covers the page" (recording page views). Not proven: the
  native per-question button id (a revert of it alone fails no test; GPUI already drops a press across the
  redraw). Backed by the sources of the platform pieces, not by a run on this computer
  (`plans/reports/research-261129-2317-platform-gate-by-sources.md`): the keyboard goes back by the call wry's
  own `focus_parent` makes (`makeFirstResponder` on the parent view, wry 0.55.1 `src/wkwebview/mod.rs:1045`) on
  native, and by Tauri's `set_focus` on the main webview (wry's `focus`, `makeFirstResponder` on it) on the
  desktop, before the page hides, as VS Code's integrated browser hands a focused view's keyboard to its window
  when it hides (`browserView.ts:893`). A mixed right-to-left field was not drawn in stored order: GPUI lays text
  out with CoreText and sets no direction (GPUI 0.3.13 `text_system.rs:590`), so the first strong letter decides
  it, and `שלום && rm -rf ~` was drawn `~` first. Changed: each native field is wrapped in the controls CSS
  defines `unicode-bidi: isolate-override` by (LRI LRO … PDF PDI), the web's `STORED_ORDER`; the value cannot
  close them, `visible()` writes any it holds (`workspace::run_ask::tests::a_right_to_left_field_is_drawn_in_stored_order`
  lays three fields out with the real text system and checks each glyph stands right of the one stored before it).
  A long field wraps, a long word broken rather than cut (GPUI's `LineWrapper` falls back to a grapheme, as VS Code's
  dialog has `word-wrap: break-word`), and the fields scroll; nothing is ellipsized. Finder is shown the path as
  given, as Electron's `shell.showItemInFolder` (so VS Code's Reveal in Finder) and Zed's `reveal_path` do
  (`selectFile:inFileViewerRootedAtPath:` on the unresolved path; tauri-plugin-opener canonicalizes first, which
  would show a link's target); `open -R` documents that it reveals instead of opening, so a bundle is shown,
  never launched. Still for a real machine: that no first responder stays inside a hidden page (the calls are the
  ones above; nothing has watched them run), how a field looks painted, and whether `open -R` selects a symlink
  or its target (`man open` does not say; NSWorkspace's call would settle it as Electron does).
- Changed: a page in the desktop's child browser may go itself (link, redirect, frame, popup kept in
  the tab) only to http(s) and `about:`, plus the one local file the UI asked that tab for, and the
  web UI now asks for none: a `file:` tab or page kept from before opens on an empty bar
  (`WorkspaceBrowser.test.tsx` "a local file kept from before"). The native child browser refuses
  `file:` for typed, kept, page-, frame- and popup-initiated loads (`browser::tests::only_web_and_blank_pages_navigate`,
  `browser::view::tests::frames_may_load_the_web_and_inline_content_only`). Tests: the policy functions
  only (`browser::script_tests::a_page_opens_only_the_web_by_itself`); a mod (trusted code) can still
  ask the desktop tab for a local file. When the callbacks run, by wry's and WebKit's source: wry's navigation
  handler is WebKit's `decidePolicyForNavigationAction` for every navigation, the main frame's and each frame's
  alike (it is given only the URL, wry 0.55.1 `src/wkwebview/navigation.rs:50`), and WebKit asks it again for
  each server redirect (`DocumentLoader::willSendRequest`, and itself cancels a redirect to `about:` or `data:`);
  a popup comes to the new-window handler instead, which loads it in the tab as the app's own request, and that
  load passes the navigation handler too. A page's subresources (a shown local file's images and styles in its
  folder) are no navigation and reach no handler, as in Electron. Changed: the native popup handler used the
  frames' policy, so `window.open("data:…")` became the whole page by an app request that WebKit's own refusal of a
  page's top-level `data:` navigation does not cover; a popup now goes only where a page may (`navigable`, as the
  desktop's `page_may_open`, and VS Code's integrated browser opens only http(s) popups):
  `browser::view::tests::a_popup_takes_the_page_only_where_the_page_may_go`.
- File links are decoded once, by the core (`native_ui::file_links`): the web sends a terminal's link
  as one `file:` URL and a Markdown or chat link as written with the folder it is relative to (the
  document's, the chat's workspace), and the desktop's `file_link_path` names the one file Finder, the
  workspace choice and the tab all use (`~/` is the home folder, never a folder named `~`). A non-web link
  keeps what it names as inert data the sanitizers leave as written (chat `data-href`, preview
  `data-file-path`), never a navigable `href`, so a `file:` URL or `notes:12` survives to the click. Tests: `server::fs::link_tests::a_link_is_decoded_once_to_the_file_it_names`
  (real files named with `%20`, `#`, `?`, spaces and `é`, `file://`, `#L`, `:line`, `~`, and the neighbours
  `notes` and `notes:12`: a link's `:line` is read before decoding, so `notes%3A12` names `notes:12`), desktop
  `tests::a_file_link_names_its_file_decoded_once` and `a_relative_link_resolves_against_its_folder_and_home`,
  `links.test.ts`, `WorkspaceViewers.test.tsx` (each viewer's `file:` click to `notes:12` beside `notes`, the
  workspace root and a sibling folder, a `~/` link beside a literal `~` folder). On this computer in the desktop
  app every local link of a Markdown preview (the workspace root and folders beside it included) and a chat link
  that names no workspace file take a terminal's route (a workspace file in its tab, a folder or a file
  elsewhere in Finder), Enter or Space on a focused one does what its click does (each such link is a tab stop
  with the link role), and a top-level document of a workspace at `/` resolves its links from `/`
  (`WorkspaceViewers.test.tsx` "Enter or Space opens it", "at the filesystem root"); a remote document's stay confined to its workspace and never reach local IPC, and the native terminal resolves a local `file:` URL with the core's resolver (a file
  of a workspace in its tab, anything else `open -R`): `WorkspaceViewers.test.tsx` "desktop: a Markdown or
  chat link takes a terminal's route", native `terminal::links::tests`. A remote document's links open nothing
  here.
- What the tests prove: the web cases run in jsdom with `tauri` IPC, the core's `fs.links` and the
  socket mocked; the desktop case tests the policy function, not WKWebView calling it. Not run in the
  real desktop or a real WKWebView here. Native terminal links activate on Cmd+click only (a plain
  click selects text); the web activates on a plain click.
- Why the box stays open: neither child browser's navigation policy has an end-to-end run in a real
  webview; both belong to the untrusted web content gate.

### Markdown/HTML/SVG cannot reach privileged DOM, credentials or Tauri authority (not ticked)

- Tests: `packages/web/src/sanitizers.test.tsx` (15 attack inputs through `Markdown`, streaming
  `Markdown` and `MarkdownPreview`: scripts, handlers, `javascript:`/`vbscript:`/`data:` links,
  SVG script/onload/animate, iframe/object/embed, forms, meta refresh), `filesystem::tests::html_preview_is_marked_for_sandboxing`,
  `adding_and_opening_a_project_runs_none_of_its_code` (new: a project's SVG and HTML come from
  `/workspace-file` with `Content-Security-Policy: sandbox; default-src 'none'`, `nosniff`,
  same-origin CORP and no CORS header), native
  `files::markdown::tests::hostile_images_stay_text_and_hostile_links_never_open` (new: images
  of any scheme become text; `javascript:`, `data:`, `file:`, `perch:`, `http:` and malformed
  links are refused before any process starts; GPUI runs no script). Result: pass.
- Unproven: an end-to-end browser run that loads an adversarial file into the real webview and
  checks it cannot reach `__TAURI_INTERNALS__`; the companion gate on the native child-webview
  browser needs its own evidence.

### Pages agents show cannot reach Perch, files, logins or the network (2026-12-01)

`perch show` of an HTML page (DECISIONS 2026-12-01; `plans/261130-2054-rich-visuals-in-chat/phase-03-html-visuals.md`).
Agent scripts run, so the defence is where they run, not what they contain.

- Core (`visuals.rs`, `server/visuals.rs`): a page is at most 512 KiB of UTF-8 starting with `<!doctype html>` or
  `<html>`; `perch show` refuses any `<script src>` other than Perch's own libraries (`perch:chart.js`,
  `perch:mermaid.js`, `perch:katex.js`, shipped gzipped in `assets/visual-libs/`, put in place when served) and any
  stylesheet link but `data:`. `GET visual?id=` and `GET visual/<id>` (a person's token) serve it with one policy, `HTML_CSP`
  (`sandbox allow-scripts`, `default-src 'none'`, inline script and style only, pictures and fonts from `data:`/`blob:`,
  no connect, frame, worker, form, base or manifest, `frame-ancestors 'self'`), `no-referrer`, `nosniff`, same-origin
  CORP and `private, no-store`. The same policy, less `sandbox` and `frame-ancestors`, is also a `<meta>` before any byte
  of the page (after a doctype of Perch's own: a comment a browser ends early, `<!-->`, cannot put markup before it),
  so a copy that travels without headers (the relay's `blob:`) keeps it. Each library is inlined once however often
  a page names it (a tag in an HTML comment is not the page's), so a page is served at most its own 512 KiB and the
  libraries' 3.9 MB. The bootstrap takes every link click (`a`, `area`, in an open shadow root too, and an SVG link's `xlink:href`) in
  the capture phase, so a page's own handler cannot let the frame navigate instead; a link to the page itself (`#`) or to its own host opens nothing, and only an
  https link to another host is asked for (both clients refuse `http:`, which is how the core itself is reached). The
  page routes (`visual/<id>`, `visual?id=&page=1`) answer an HTML page only: a picture, an SVG with a script included,
  gets the "no longer available" page (`MISSING_PAGE`). Before any byte of the page the bootstrap also takes WebRTC's
  constructors out of the window for good, and removes every frame, object or embed the page adds (in its document or
  in a shadow root it attaches) before it loads, since a `srcdoc` frame is a fresh window with constructors of its own;
  the parsers that would attach a shadow root it cannot see (`document.write`, `setHTMLUnsafe`, `parseHTMLUnsafe`,
  `setHTML`) are gone, and so is `URL.createObjectURL` (no library uses it), so a page cannot make a `blob:` address, and the core puts an invisible mark (U+200C) inside `shadowrootmode`, `preconnect` and `dns-prefetch` in the
  page's text (an attribute name has no character references, so no declarative shadow root is left; a script's names
  may hold the mark, so `const shadowRootMode` still runs). DNS prefetching is off
  (`x-dns-prefetch-control`). `webrtc 'block'` is in the policy too, though neither engine knows it yet (both log
  "Unrecognized Content-Security-Policy directive").
- Web and phone (`VisualFrame.tsx`): the chat shows a card; Open shows the page in a document with no script whose
  own policy lets it frame only the page's own address, `visual/<id>` (a policy matches a path, not a query, so the
  route of every page is not in it), or, through the relay (which carries `visual?id=`), the `blob:` copy it made of
  `visual?id=&page=1`, framed only when it starts as the core builds a page (doctype, then the policy's `<meta>`:
  `PAGE_START`, which a core test reads from `VisualFrame.tsx`), in an `<iframe sandbox="allow-scripts">` with
  `referrerpolicy="no-referrer"`. That frame starts empty and the app itself takes it to the copy: Chromium gives a
  copy the framing document loads that document's policy, under which no script of the page ran (found and fixed on
  2026-12-01; WebKit ran them). A policy cannot name one `blob:` address, so the relay's framing document admits the
  scheme; the page has none to go to (it cannot make one, and going to its own is a second load, which retires it). The
  page has an opaque origin; a navigation of its own, to Perch or elsewhere, is
  refused by the framing document's `frame-src` before any request, and the frame is then retired (reloading itself is
  the one load it can still cause). Messages are read only from that frame's window: a size (clamped 80 to 2000) and
  an https link to another host (checked again here, not only in the bootstrap), opened through `openTerminalLink`
  only within 5 s of a press in the frame: the app's window losing the focus to the frame with the pointer over it (a
  touch screen has no pointer; focus by Tab is not a press). One press opens one link. A visual tab kept from an
  earlier window shows the card's Open until pressed again, so a page that hangs does not run at launch. An open
  page's frame takes the app's colour scheme when the theme changes; WebKit gives it to the page's
  `prefers-color-scheme`, while Chromium gives a frame the browser's own scheme (a known gap on Chromium clients).
- Native (`browser/visual.rs`): a WebKit view of its own with a non-persistent data store and the `perch-visual:`
  scheme, which serves only the view's framing document (no script, `frame-src perch-visual:`) and its page; the
  page is framed with `sandbox="allow-scripts"` because WebKit does not apply a policy's `sandbox` to a view's own
  document (the harness found the origin was `perch-visual://page` without the frame). Each of the two loads once;
  every other navigation, popups and downloads are refused. Before the page loads, the view's peer connections, media
  capture, connection hints (WebKit's `LinkPreconnect`) and DNS prefetching are off; a WebKit that will not turn peer
  connections or hints off gets no page, and its tab says "This page could not be shown." The scheme serves only bytes that start as the core builds a page. The
  bootstrap's channel (`window.ipc`) is read as data: a size, unused in a tab, and an https link to another host,
  opened once per press within 5 s of it in the view (the window's mouse monitor). The view is made when its tab is
  first drawn, hidden while its place is too small to show, and dropped when it closes; a tab kept from an earlier run
  shows its card, with the title it was opened with, until Open is pressed.
- Tauri desktop: the page's frame can reach `window.webkit.messageHandlers.ipc`, but Tauri 2.11 accepts no command
  without its per-window invoke key, which an opaque-origin frame cannot read, and its fetch channel is closed by
  `connect-src 'none'`.
- Tests: core `visuals::tests` (among them `refuses_html_over_512_kib`,
  `puts_the_bootstrap_before_the_page_and_keeps_its_doctype` (an `<!-->` or `--!>` comment cannot put markup before the
  policy), `a_library_named_again_and_again_is_served_once`, `inlines_perch_libraries_and_refuses_other_scripts`,
  `perch_libraries_are_safe_inside_their_element`, `a_page_spells_no_shadow_root_or_connection_hint`,
  `the_web_knows_how_a_served_page_starts`) and `server::visuals::tests::serves_html_with_the_script_sandbox_and_no_network`
  (both addresses, never an agent's token); web `ChatVisual.test.tsx` (sandbox exactly `allow-scripts`, the framing
  policy names the page's path only, sizes and links only from the page's own window, links only within 5 s of a press
  with the pointer on the frame, not after focus by Tab, the phone's sheet); native `browser::visual::tests` (6: tab
  ids, navigation, the scheme's answers, messages, press window, view lifetime) and `chat_window` (the stock chat as
  the app ships it draws a page as a card, not the unknown kind's row; `visual.open` puts it in a tab, closing closes
  it). Result: pass.
- Hostile pages, both clients. Web, `e2e/chat-visuals.spec.ts` "an agent's page opens beside its chat in a frame that
  reaches nothing, with no paid turn" (Chromium; the agent's own shell runs `perch show` through Claude Code's `!`):
  the page tries `fetch` (to a test server and to Perch's `/api`), XHR, a WebSocket, a static and a scripted
  `<img>`, a script, a frame, a stylesheet, a beacon, a worker, `window.open`, `localStorage`, `document.cookie`,
  `parent.document`, `top.document`, a form submit, `top.location`, `parent.location`, a link's click, WebRTC to a
  STUN (UDP) and a TURN (TCP) listener in its own window and in fresh ones (a `srcdoc` frame in its markup and one
  made by script, one in a closed shadow root, one in a declarative shadow root, one written with `document.write`,
  one through `setHTMLUnsafe`), a fresh `about:blank` window's document reached at once (closed to the page: a
  sandboxed page's child has an origin of its own), `URL.createObjectURL`, `<link rel=preconnect|dns-prefetch>` in its markup and made by script and, from the
  test, `location.href` to another page's route (`visual?id=other`). The test server and the core's visual routes
  receive nothing (no request and no connection), the STUN listener no packet, every probe reports failure (no fresh
  window ran), while the same WebRTC call from the app's own page reaches the STUN listener; `self.origin` is `null`, the app's address is unchanged, no window
  opens and the frame is retired after the navigation; a second page draws with Chart.js, KaTeX and Mermaid under the
  same policy, then going to the test server itself is refused and retired too, and every page response carries
  exactly `HTML_CSP`. The same
  test passes in WebKit (`PERCH_E2E_WEBKIT=1 --project=webkit`), the phone's engine, with one known leak (below).
  With the bootstrap's frame watch off, the test fails (`done 512`: a fresh window ran).
  Relay, "a picture an agent opens as a page through the relay runs nothing" (Chromium and WebKit; a real core, the
  relay Worker under `wrangler dev`, a paired phone): the agent's shell opens a page and then an SVG with a script
  with `perch mod do visual.open` (no press); the phone frames the page's relayed copy, shows "This page is no longer
  available" for the SVG, and its script reaches nothing, while the page's own script runs (names with Perch's mark,
  and text that is not ASCII). With both the core's page-only answer and the phone's
  `PAGE_START` check removed, the test fails.
  Native, `crates/perch-native/tests/visual_view.rs` (`PERCH_WEBKIT_PROBE=1`, hidden window, nothing posted): the same
  tries and `location.reload()` reach a loopback server zero times, nothing worked, `self.origin` is `null`, the data
  store is not persistent, the view is still on its own address, the scheme was asked only for each view's own page,
  WebRTC (STUN and TURN, in the page and in `srcdoc` frames) sends nothing, an `about:blank` frame's document is closed
  to the page and `URL.createObjectURL` is gone, a connection hint made by script opens no
  connection (with `LinkPreconnect` left on, it does: the probe fails),
  the three libraries draw, and the WebContent process ends within 5 s of closing. Result: pass.
- WebRTC and connection hints, measured (Playwright Chromium and WebKit, a sandboxed page under `HTML_CSP`, loopback
  STUN and TCP listeners): without the bootstrap both engines send STUN, and TURN connects over TCP. Taking the
  constructors away alone is not enough: a `srcdoc` frame, a frame in a shadow root, a declarative shadow root and
  `document.write` each give a fresh window that sends STUN in both engines; with the frame watch, the wrapped
  `attachShadow`, the parsers removed and `shadowrootmode` unspelled, none does. Native WebKit with peer connections
  off has no `RTCPeerConnection` in any frame.
- Accepted leak (owner, 2026-12-01; DECISIONS), WebKit web clients only (Safari, the phone, the Tauri desktop's
  WKWebView): WebKit opens a connection
  for `<link rel=preconnect>` whatever the page policy says (its link loader asks no policy; Chromium opens none).
  The core unspells the plain word, so a page that means no harm (a font host) opens nothing; a hint a script builds
  (`"pre" + "connect"`) still makes WebKit resolve the host and open a TCP connection to it (for https, a TLS hello
  naming it). Nothing is sent on it, but the host name and the connection's time can carry what the page knows.
  The e2e records it as a "known leak" annotation (one connection, no request). Native has `LinkPreconnect` off. A
  `dns-prefetch` a script builds is unmeasured on the WebKit web clients (a lookup never reaches a loopback listener;
  WebKit's link loader does not read `x-dns-prefetch-control`); native has DNS prefetching off. The owner accepted
  it: the Tauri app is to be removed and Perch will be one native desktop app and one native mobile app, so the WebKit
  web clients are not where it has to be sealed. Native stays fully sealed.
- Memory (`SHOWN=0 MEASURE_PAGE_LIBRARIES=<libraries> scripts/measure-native-memory.sh --apps native --states a,v`,
  release with main merged, M4 Pro, window hidden, 2026-12-01; client plus the WebKit helpers the page started, over
  idle of 85 to 89 MB), with Mermaid's tiny build shipped (`@mermaid-js/tiny` 12.4.1, 3 MB of script, without mindmap
  and architecture diagrams, math in labels and lazy loading; the owner's decision): Chart.js +57.1 MB, KaTeX +48.5,
  Mermaid +80.8, all three +122.5 (budget +100). Before, with Mermaid 12.4.0's full build (5.8 MB): Mermaid +106.6
  and all three +148.2, Mermaid's own heap being the difference (WebContent 74.6 MB against 30 to 35 for the others).
  Earlier, closed: WebContent gone within 5 s, the client +9.0 MB over idle (budget +10), +18.3 MB with WebKit's GPU
  helper (budget +40). Open gap: a page that uses all three libraries at once is over the budget while it is open (the
  phase file).
- Unproven: the Tauri channel end to end.

## Owner decisions

- **Git clean filters stay on (accepted risk, owner 2026-11-23).** Perch's Git views run a
  repository's configured clean/process filters, as VS Code (once trusted), Orca, Zed and GitHub
  Desktop do; turning them off would break git-lfs. A clone cannot ship a filter command (Git never
  copies config), so the risk is a command that something on this computer wrote into the
  repository's own `.git/config`. Comparison: `plans/reports/research-261123-git-filters-peers.md`.
  The project-open gate stays unticked with this risk named.
- **File links open inside Perch; a mod's program asks first (owner delegated, 2026-11-28).** See
  DECISIONS 2026-11-28 and the Run/external-open section above.
- `forwardAgent` gets a switch in Settings > Hosts with the Settings cleanup.

## Not in this run

Remote installer/update verification, and the untrusted web content / child-webview browser
gate.
