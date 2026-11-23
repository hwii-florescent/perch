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

- Gap fixed: in the desktop app a Cmd-click on a terminal `file:` link or an agent chat file link
  called `open_in_default_app`, which opens with Finder semantics, so a printed link to a
  `.command`, `.app` or executable ran it. The native client already refused these. The rule
  (`shows_when_opened`) moved from the native client to `perch_core::filesystem` and both use it;
  the desktop command refuses a runnable target when the web marks the call `link: true` (the
  explorer's explicit "Open in Default App" keeps Finder semantics).
- Tests: `filesystem::tests::only_a_file_that_shows_may_be_opened_from_a_link`,
  `packages/web/src/links.test.ts` and `stock-ui/chat/chat.links.test.tsx` (link opens send
  `link: true`, non-web schemes ignored), native `terminal::links` tests and
  `handoff::tests::only_a_plain_https_link_opens_in_the_browser`. Result: pass.
- Desktop: `perch-desktop` `a_link_never_opens_a_runnable_file` (the command refuses a
  `.command` file and an executable before launching anything) and
  `default_app_refuses_relative_paths_urls_and_missing_files_without_launching`.
- Unproven: the explicit Run action (ROADMAP "Explicit Run") was not reviewed beyond the
  navigator's confirm dialog.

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

## Owner decisions

- **Git clean filters stay on (accepted risk, owner 2026-11-23).** Perch's Git views run a
  repository's configured clean/process filters, as VS Code (once trusted), Orca, Zed and GitHub
  Desktop do; turning them off would break git-lfs. A clone cannot ship a filter command (Git never
  copies config), so the risk is a command that something on this computer wrote into the
  repository's own `.git/config`. Comparison: `plans/reports/research-261123-git-filters-peers.md`.
  The project-open gate stays unticked with this risk named.
- `forwardAgent` gets a switch in Settings > Hosts with the Settings cleanup.

## Not in this run

Remote installer/update verification, and the untrusted web content / child-webview browser
gate.
