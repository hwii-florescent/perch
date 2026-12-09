# Testing and development

## Normal checks

The terminal engine is built from source: run `git submodule update --init
third_party/ghostty` once, and have **Zig 0.16.x** on `PATH` (or `ZIG=/path/to/zig`).
The pinned Ghostty commit does not build with Zig 0.17; `crates/ghostty-sys`
says so when the version is wrong. Generating the bindings also needs libclang
(Xcode's command line tools on macOS).

```sh
cargo test -p perch-core                 # add a substring for focused tests
cargo test -p perch-core --lib storage::tests::scan_this_home -- --ignored --nocapture  # read-only Storage scan of your real home: totals and per-phase times; deletes nothing
PERCH_DIAGRAM_SHOTS=dir cargo test -p perch-core --lib diagrams  # the chat's diagrams and math: the corpus in tests/fixtures/diagrams drawn path-only, hostile sources safe or refused; with the variable, each picture saved as a PNG to look at
scripts/check-core-size.sh target/release/perch-core  # the release core's size budget (the release workflow runs it on every target)
cargo test -p perchd
npm ci && npm run build                  # shared + web; axum serves web/dist
npm test                                # Vitest
npm run check:stock-ui -w @perch/web    # stock-screen exporter tests, then dist/stock-ui vs sources
cargo fmt --check
cargo clippy --workspace --all-targets   # add no warnings
cargo run -p perch-core -- --port 7788
cargo run -p perch-desktop
```

These are the existing npm scripts/CI commands, not a decision to delete the
pnpm lockfile. Both lockfiles exist; package-manager consolidation remains open.
After a dependency change, refresh the pnpm one too with `npx --yes pnpm@10
install --lockfile-only --ignore-scripts`. `pnpm-workspace.yaml` sets
`linkWorkspacePackages`, so `@perch/shared` links to the workspace instead of
being fetched from the registry.
Do not maintain volatile test counts or an exact clippy-warning count here.

Run checks relevant to the changed behavior, with one focused regression for
nontrivial logic. A docs-only edit needs link/consistency and diff checks, not
paid turns. A build or empty diagnostic cache does not prove runtime correctness.

## E2e

```sh
npm run build
cd e2e
npx playwright test <spec> [-g name]
npx playwright test -c worktree-lifecycle.config.ts
PERCH_E2E_WEBKIT=1 npx playwright test --project=webkit <spec>
```

- Headless by default. Headed runs and visible windows are allowed when a check needs a real
  window, but ask the owner before anything takes focus (`--headed` that activates, `set frontmost`,
  posted keys). Never touch the installed app (a second window named `perch` is the owner's own),
  stop only the processes you started, and screenshot only your own window
  (`screencapture -l <window id>`), not the whole screen.
- Main config boots isolated cores on :7799/:7800; worktree lifecycle uses
  :7796. Other focused configs specify their own ports. Check the config before
  reusing a server: never point tests at the installed user's app.
- Specs may make **real paid agent turns**. Use only `claude-haiku-4-5` or
  `gpt-5.6-luna`; use aliases, not dated snapshot IDs. Set
  `ANTHROPIC_MODEL=claude-haiku-4-5` for probe cores and verify the actual
  CLI banner before the first prompt.
- **Every core needs a token, loopback included** (slice 3a). `e2e/localAuth.ts` makes one
  random `PERCH_LOCAL_TOKEN` per run (the core reads it once and removes it from its own and
  every agent's environment): the configs put it in the browsers' `perch_local` cookie
  (`storageState: localStorageState()`; any `browser.newContext()` that opens a core needs the
  same), spec-spawned cores inherit it, Node `fetch` sends `localHeaders()` and Node WebSockets
  use `withLocalToken(url)`. A federation host's `directUrl` carries `withLocalToken(...)`. A
  context for a *paired phone* gets no cookie. For a hand-run headless core without the env
  variable, read `localToken` from `<PERCHD_DIR>/core.json` (0600, same-user readable) or open
  the one-use `local-login?code=` link it prints to a terminal. `PERCH_REQUIRE_PAIRING` does
  nothing now. iOS-simulator probes against a loopback core need pairing like any phone.
- **Fixture cores run under a private `$HOME`** (`e2e/fixtureHome.ts`). "Chats" sessions start
  in `$HOME`, and a real agent started there walks it; on macOS that reaches Desktop,
  Documents, Downloads, Pictures and Music and the OS asks for access in the name of the test
  `perch-core` (a new identity on every rebuild). `fixtureRuntimeEnv()` therefore sets `HOME` to
  one temp dir per run holding symlinks to what agents and shells need (`.claude`, `.codex`,
  `.pi`, `.omp`, `.local`, toolchains, `.config`, shell startup files, `Library/Keychains` so
  logins keep working) and never to a protected folder or `~/.perch`; it is deleted when the
  runner exits. Test code runs under the real home: use `fixtureHome()` for where the *core's*
  `$HOME` is (the Chats cwd, `.perch/worktrees`, `.perch/uploads`) and `REAL_HOME` for the
  user's. A spec that spawns a core must take its env from `fixtureRuntimeEnv(...)` (a `HOME`
  override goes after it); a config that copies it into `process.env` must drop `HOME`. A new
  spec or config must never start an agent under the real home. To check a change, run a
  real-Claude spec such as `cli-sync.spec.ts` and read the TCC log for the test binary:
  `log show --last 5m --predicate 'subsystem == "com.apple.TCC" AND eventMessage CONTAINS "AUTHREQ_PROMPTING"'`
  should list nothing for your worktree's `target/debug/perch-core`. `workspace-recovery.spec.ts`
  fails with and without it (below).
- Known base failures (not regressions, same on a clean checkout): `federation.spec.ts` E2,
  `settings.spec.ts` D3, `sidebar.spec.ts` 2d, `wave2.spec.ts` X1, `remote-git.spec.ts` RG2 and
  `remote-workspace.spec.ts` RW4, `workspace-recovery.spec.ts` (its core's sidebar opens By status,
  so the project tree it looks for is absent). `device-pairing.spec.ts` (headless
  Chromium; its phone is a touch context, so it counts as a phone): a phone takes the size of the terminal it shows,
  a reload included, and the laptop gets it back when the phone leaves the page (2026-11-19 rule in DECISIONS). Also, on a clean `8a02934` with the
  2026-11-08 working-tree snapshot (Chromium, 2026-11-09): `workspace-tabs.spec.ts` W2 (leader `_`
  splits nothing: W1's sessions are Quickchat chats with no workspace) and `responsive.spec.ts` R9
  (the held row's `row-menu` never opens) fail alone and in the suite; `pane-splitting.spec.ts` P1
  (and P2, the same leader split) fails only after other specs (sidebar, nav, workspace-tabs,
  mixed-tabs, …) and passes alone. R9 is fixed on the cloneable-stock-UI branch: Chromium's touch
  sends a compatibility mousedown and click on release, which closed the menu and then clicked the
  item under the finger; the hold now swallows that one release click and the menu closes on a
  `pointerdown` outside it (`stock-ui/sidebar/parts.test.tsx`).
  On the same clean baseline, each run alone (Chromium, 2026-11-09): `workspace-git.spec.ts` GB1
  (no `.workspace-entry` holds the new terminal's row) and `workspace-terminals.spec.ts` "perchd
  shell recovers … after a core crash" (the alert reads "provider terminal failed: persisted
  terminal process is no longer available", not the expected no-replacement wording).
  Same baseline (Chromium, 2026-11-09): `workspace-visual-qa.spec.ts` fails alone at its phone step
  (the held row's `workspace-menu-git-*` never shows, the same hold-row menu as R9). On the branch it
  passes that step and the drawer-width step (the test now sets `--tools-width` on the element that
  defines it, not on the drawer inside), then fails at the wide-desktop focus check: `git-refresh`
  focused by script after mouse use shows no `:focus-visible` outline; its markup and CSS are those
  of `8a02934`, a point the baseline never reaches. And
  `toasts.spec.ts` TN1/TN2 are flaky real-turn tests: TN1 failed in a three-spec run and passed alone
  and in the full spec, TN2 passed alone and failed in the full spec (the toast never came in 90 s).
  `paired-phone-flows.spec.ts` on that pristine baseline (a temporary worktree of `8a02934` with the
  sha256-verified snapshot files, `npm ci`, build; Chromium, 2026-11-09) fails twice before any paid
  turn: the phone page is blank with React error #300 at its pairing gate. On the branch it passes
  alone (twice, 16 s, Haiku), after three fixes: the held-row release click (R9 above), the review's
  session picker located as a combobox (its open list has the same accessible name), and waiting for
  the review to select the phone's own session instead of racing it with an open list.
  `needs-you.spec.ts` N1 (2026-11-09, stock and untouched clones alike): Claude Code 2.1.319 keeps the
  Enter typed right after the prompt as a newline, so no question is asked and Needs you stays empty.
  `sessions.spec.ts` S1 presses ⌘⇧T expecting "reopen closed tab", but since before `8a02934` that key is
  New session (`sessions.new` in `keybinds.ts`), so it opens the launcher and fails; neither file differs from
  `8a02934`.
- Add new specs to the intended config's `testMatch`. Main config enumerates
  specs; a new filename alone is not enough.
- Runs start with clean test state; create your own project/chat via
  `e2e/projects.ts`. `e2e/artifacts/` is wiped each run: retain release
  evidence elsewhere.
- Prefer deterministic CLI fixtures for faults/performance. Rerun a failed
  real-turn spec alone before calling it a regression; slow turns can overlap.

Useful existing coverage (not a claim of a fresh passing run):
- `mixed-tabs.spec.ts`: mixed order/splits, restoration, drafts, two viewers.
- `workspace-recovery.spec.ts` and `workspace-files-durable.spec.ts`:
  core restart, draft/conflict recovery.
- `workspace-file-browser.spec.ts`: CodeMirror, media, read-only and extraction.
- `agent-terminal-ownership.spec.ts`, `terminal-width.spec.ts`: authority/size.
- `cd e2e && npx playwright test -c provider-config.config.ts agent-file-drop.spec.ts`:
  isolated Chromium/WebKit drops, a real 3 MiB HTTP upload, the 1 GiB declared
  limit, quote-setting persistence, and configured-host SCP success/failure
  cleanup using local SSH/SCP stand-ins (no network hosts or paid turns).
  This is not certification against a real SSH/SFTP server.
- Native chat e2e (`native-composer.config.ts`: `native-composer`, `native-terminal`,
  `native-slash-send`, `instructions` (one real turn per provider and a dialog test)): do not run it from a shell inside a Perch terminal. Its PATH starts with
  that Perch's command shims, the fixture core inherits them, the picker's `claude` becomes a
  shim-launched agent of the *outer* Perch and the UI never connects (`data-native-pid` unset).
  Strip `perch-native-*.shell/bin` from `PATH` and unset `PERCH_SHELL`, `TERM_PROGRAM` and
  `PERCH_SKIP_RELAY` first. A cold OMP or Codex bridge also fails to connect now and then; rerun
  that provider alone.
- `chat-visuals.spec.ts` (same config; `cargo build -p perch-core -p perchd` first): `perch show` of pictures (one
  haiku turn) and of HTML pages (no paid turn: the agent's own shell through Claude Code's `!`). A hostile page tries
  every way out of its frame (WebRTC and connection hints included) and test listeners must receive nothing;
  `-g 'no paid turn'` runs only that and the relay case (a paired phone through a `wrangler dev` relay, so
  `cd relay && npm install` first; an agent opens an SVG with a script as a page and nothing of it runs), and
  `PERCH_E2E_WEBKIT=1 ... --project=webkit` runs them in WebKit, the phone's engine. Its native
  twin is `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test visual_view` (a hidden window, never focused; the
  same tries against the WebKit view, its scheme and its store).
- `stock-ui-chat.spec.ts` (same config, Claude haiku only, one real turn after the model is checked): the native
  chat as `stock:chat` and as an untouched clone chosen with `use` (same draft, a deep edit only in the clone, a
  send carried through a swap dispatched once, the phone's own chat). The clone lives in the fixture's `mods/`.
  `stock-ui-clones.spec.ts` (main config, no turns; WebKit with `PERCH_E2E_WEBKIT=1 --project=webkit`) covers
  the other stock packages, the Settings pages, the stock window layout `stock:main`, keyed and kept mod windows,
  package commands in Settings > Keyboard, and a live terminal moving into a peek and a package `Layout`. Its
  close-guard test starts one Claude CLI (haiku, banner checked) and never prompts it; so does its slash-popover
  test, which switches to the UI view and types only `/` into the composer (a pick rewrites the draft; nothing is
  sent). Its docked pane menu and Split with session tests seed a two-pane dock through `session.layout.set`
  (`saveSessionLayout`). Its phone-size test pairs a phone context over loopback (it passes an empty
  `storageState`: the config's cookie would make it this computer's own window, whose size never gets the notice)
  and revokes that device at the end. Its scripted-agent test
  builds `perch` itself (`cargo build -p perchd --bin perch`) and drives a terminal session's shell with only
  `perch` and `sed`; no model runs. Its frozen-start test is Chromium only (WebKit's driver cannot close a page
  whose main thread never yields) and closes that page itself. Its phone-screens test pairs a phone (as the
  phone-size test) and drives the opt-in, off and revoke paths on the five `stock:mobile-*` copies. Its agent-chip
  test removes `terminal.sharedInput` from each page's `serverInfo` before the terminal shows, so two views of one
  shell trade Take control (shared typing never offers it). Its upgrade and safe-mode tests start a second fixture
  core through `fixtureServer.ts` (private state, `fixtureRuntimeEnv`) on a copy of the person's package: one with
  `PERCH_WEB_DIST` pointing at a temp copy of `packages/web/dist` whose `stock:status` says a newer version (the
  catalog revision is recomputed with the exporter's `packageDigest`), one with `PERCH_MODS=off`; the real dist is
  never edited. Its 100-edit test logs `MODULE-CACHE` with the loader's registry size before and after. Its
  base-path test starts such a core with `PERCH_BASE_PATH=/proxy/e2e/7799/` on a temp web build: every stock file
  and package request stays under the base, the service worker (scope = the base) precaches `stock-ui/` and never
  `mods/package` or `mods/data`, offline the stock files still load (Chromium; WebKit reads the cache instead,
  because Playwright's WebKit fails offline fetches the worker would answer), an edited copy is never served stale,
  and a newer build (sidebar changed, catalog revision recomputed, the worker's entries re-revisioned) replaces the
  open page's stock screen and catalog on the worker's update. Its phone-screens test also checks that the phone
  gets every package `no-store`, that no cache holds one, and that a revoked phone gets 401/403 for it. Its
  regrouping test starts one Claude CLI (haiku, banner checked) and never prompts it.
  Its fault tests inject faults only at the network, on disk or in browser storage; the loader, core and socket are
  the real ones. They read the page's `mods.report` frames off its socket (`watchReports`), count live object URLs
  and intervals by period from an init script (`countLive`), and list the core's revision from a socket of the
  test's own (`coreRevision`, which also makes the core snapshot it). The load-fault test passes the page's `/ws`
  through `page.routeWebSocket`, keeping back only the core's `mods.changed` news while it makes the page fall behind,
  and holds a revision's `mods/package` requests with `page.route` until the core no longer keeps it (four newer
  revisions, `RETAINED_SNAPSHOTS`). The expired-revision test holds a swap with `trackOperation` and imports a lazy
  file of the old revision. The restart test starts its own core (`restartableCore`: `target/debug/perch-core` on
  `fixtureRuntimeEnv` state, stopped with SIGTERM and started again on the same port and state, then
  `cleanupFixtureRuntime`); its shell keeps its PID across the restart, though the restarted core gives it a new
  terminal id. The storage test blocks `Storage.prototype.setItem` from the next load on (an init script gated on a
  flag, so the session can be made first) and writes a corrupt value straight into `mod-data/e2e-esm/`. The
  100-cycle test logs `EDIT-CYCLES` with its counters at cycles 0, 25, 50, 75 and 100 and takes about 3.5 min in Chromium. Its package and the fault package use `place: "layout"`: a package with
  no `place` also opens as a dock panel, and `none` runs a hidden copy, either of which doubles every counter. The load-fault and restart tests block the
  service worker (`serviceWorkers: "block"`): in WebKit `page.route` cannot see requests the worker makes.
  `relay.check.mjs` passes the phone's relay socket through `phone.routeWebSocket` and cuts it 12 frames after a
  package edit (mid-fetch of a 60-file revision), then expects the readable error, the last good revision, the new
  revision after the phone is back, and a readable refusal of `api.exec` over the relay.
- Running existing specs on untouched copies: `PERCH_E2E_STOCK_CLONES=sidebar,tabs,status npx playwright test
  sidebar.spec.ts nav.spec.ts` (main config). `stockClones.setup.ts` clones each `stock:<name>` as
  `e2e-untouched-<name>` on the hub core, puts it in place with `use`, and before any spec checks the copy's files
  are the shipped bytes and (sidebar, status, tabs) that the copy is what the page draws. Leave out
  `stock-ui-clones.spec.ts`, which resets `use` after each test.
- `native-options.spec.ts` (same config): Claude's model, effort and permission-mode pickers with **no model
  turn**. Claude runs under a private `CLAUDE_CONFIG_DIR` (pre-approved onboarding, trust, the dummy
  `ANTHROPIC_API_KEY`, prompt suggestions left on, so the fresh Claude's greyed `Try "…"` placeholder is in the
  prompt for every send), because Claude saves `/model` and `/effort` picks as the user's own defaults;
  the spec also checks that `~/.claude/settings.json` was not touched. Use the same recipe for any probe of
  Claude commands that write settings. Codex has an equivalent: a private `CODEX_HOME` and a dummy
  `OPENAI_API_KEY` reach its TUI and pickers (choose "Use an OpenAI API key" once).
- `sub-sessions.spec.ts` (same config; needs `perch` built beside the core): a Claude lead (haiku) that a
  person has just spoken to runs `perch spawn`, the child (luna Codex; `PERCH_E2E_CHILD=claude` makes it a
  haiku Claude when Codex's quota is spent) is started in the same Workspace with its task as its first
  message, reports with `perch report`, the lead reads it with `perch list`, then `perch stop` ends it
  and the core confirms. One lead turn to start and read, one to stop, one child turn. The assertions read
  the core's SQLite file, not the models' words. Verified once with a haiku child; the Codex child's launch
  and first message were seen but its turn hit a usage limit. What a model will not do on cue (a spawn on
  a message-opened turn, the fifth child) is tested without models in `server/sub_sessions.rs`,
  `db/sub_sessions.rs` and `agent_runtime.rs`.
- `agent-runs.spec.ts` (same config; needs `perch` beside the core; run outside a Perch shell; haiku only, three lead
  turns and one short child turn): a picker-launched Claude lead starts a haiku child; `/clear` begins a fresh run
  (the child stays in the first one, and the new lead's `perch stop` of it is refused); the person `/exit`s Claude and
  types `claude --resume <first conversation>` into the same shell, which is issued its own identity through the
  shell's launcher (`launch_pid`, replacing the picker's) and gets the first run and the child back; `perch whoami`
  from it names the new incarnation. Asserts the SQLite file, and that no `perch_agent_` secret reaches the chat, `ps`
  or the core log. Verified live 2026-11-09 (Claude 2.1.319). Provider semantics seen directly: Claude `/clear`
  gives a new `session_id` (`SessionStart` source `clear`) and `--resume` keeps the id; Pi `/new` gives a new
  session file/id and `--session` keeps it. Codex and OMP resets are not probed.
- `agent-mail.spec.ts` (same config; needs `perch` beside the core; `PERCH_E2E_CHILD=claude` for a haiku
  child, the default is a luna Codex one): a haiku lead starts a child whose task is `perch send` to the
  lead, then `perch report`; the window stays open on the lead (its view holds the input lease; delivery rides it unchanged);
  the child's message and the note of its report reach the lead (delivered, confirmed by Claude's own
  hook, one wake spent; a finished turn alone queues no note) and the chat shows both as `Perch message from` and `Perch status
  from` user rows, then the lead messages the idle child, which acts on it (its `perch report` carries
  the marker). Assertions read the core's SQLite file; nothing may be left `delivering` or `unconfirmed`.
  The same run checks slice 6: the sidebar row of the child is nested under its lead's (`data-sub-session`)
  and the lead's chat draws no sub-session block (they live in the sidebar, DECISIONS 2026-11-21) and labels
  Perch's status of its sub-sessions as their claim. Verified (haiku child, ~30 s each run; re-run
  2026-11-21 after the note step moved to the child's `perch report`); Codex, Pi and OMP receivers
  were not run live, nor a child waiting on a person (jsdom and a booted-core WebSocket test cover it).
- `family-actions.spec.ts` was retired on 2026-11-21: the chat's family strip, whose Message, Steer, Interrupt and
  Stop it drove, left the chat (DECISIONS 2026-11-21). The core's actions keep their unit and HTTP tests
  (`crew_actions.rs`, `server/crew_actions.rs`, `native_ui`).
- `agent-mods.spec.ts` (same config; needs `perch` beside the core): a haiku lead is asked to make Perch show a todo
  list; it reads `perch guide`, `perch mod api` and `perch mod examples`, writes a mod, enables it and opens it. The
  test asserts the mod's `main.js` in the core's folder, then that the page draws the heading, an input and a button
  outside the chat and that adding an item shows it. The same lead is then asked to turn Perch into an IDE: the test
  reads the layout file it wrote (files, panes and git blocks) and expects the page to draw `layout-files`,
  `layout-canvas` and `layout-git`. Two lead turns, about 50 s in the verified run. The screenshot in the run's
  artifacts shows the git block as the explorer, which is stock behavior in a folder that is not a git checkout (`WorkspaceTools`), and one of the agent's
  five commands in the second turn failed before it recovered: the test checks the result, not the path.
  Its second test is the agent-only stock loop, in two turns of a new haiku lead with only `perch mod guide` and the
  CLI: copy `stock:status` as `my-status` and put it in place (checked untouched: `clonedFrom`, the copy drawing
  "Local"), then add a button with a given label that opens Settings through the SDK's command runner; the test
  clicks the button, checks Settings opens, the stock bytes are unchanged and the copy imports only `react`,
  `react-dom`, `@perch/sdk` and its own files. It builds `perch` itself.
  Its third test is the deep edit in four staged turns of one haiku lead (same tools; a shell session in the same
  project is started first so two agents are listed): (1) a `stock:sidebar` copy with a "By agent" organize choice,
  agent then project then session (the window has that choice saved before the turn, so the agent's `perch mod dom`
  shows its groups); (2) group headings that fold on click, Enter and a CDP touch tap, and a touch hold on a row
  that still opens Perch's row menu; (3) a `stock:dialog` copy with a line of text, checked while a second window
  keeps a project's Instructions (opened from the sidebar copy's menu) open, then opened again from the first
  window; (4) a `stock:chat` copy with a line above the composer, through which the next turn ("pong") is sent.
  After each stage the agent's saved `perch mod check`/`dom` output is asserted, Perch's own files of the three
  screens are compared byte for byte with the start, and every copy imports only React, `@perch/sdk` and its own
  files. When the agent's saved output lacks what it was asked to see, the test tells it so in a follow-up turn
  (at most two per stage), logged as `FOLLOW-UP` and kept as an annotation. About 6 minutes.
  Run it outside a Perch shell: strip `PERCH_*` and the Perch wrapper directory from `PATH`.
- `reporter.spec.ts` (same config; needs `perch` beside the core, and a signed-in `claude` on the PATH the core
  runs with): a haiku lead starts a haiku child whose task is one command and one sentence; the child does
  not run `perch report`; the test reads `session_summaries`, `reporter_runs` and the lead's note from SQLite
  (a `summary` by `claude-haiku-4-5` that names the word the command printed, one call, `Summary by claude-haiku-4-5` in the note)
  and the strip. Three short haiku turns; the third is the summary call. Not covered live: the Codex runner
  and Pi/OMP children. The product defaults are the aliases `haiku` and `gpt-6-luna`; every spec that starts
  children writes the fixture's `settings.json` through `pinReporterModels` (`cheapModel.ts`) so the reporter
  also runs `claude-haiku-4-5` and `gpt-5.6-luna`, as the rest of the suite does.
- `suggestions.spec.ts` (same config; needs `perch` beside the core; run outside a Perch shell; haiku only, three
  lead/child turns and the reporter's call): the fixture leaves "Let leads start sub-sessions without asking" at its
  default (off; the other specs turn it on through `pinReporterModels`). A haiku lead runs `perch suggest`; the card
  appears and nothing is started (SQLite); the test presses Start, and `suggestions.state` becomes `started` with one
  sub-session; the haiku child's `perch send` reaches the lead, whose chat draws a sender card (`data-from-session` is the
  child, no envelope text on the page); then the lead runs `perch read <child> --turns 2 > file` and the file holds the
  child's turn (the task wrapper, `Did: perch send …`, its last words, no `────` rule). Passed once in 30 s. Earlier
  runs failed for model reasons only (the lead ran the suggested task itself, and a wrong assertion about how a child's
  first message reads); **found live:** Claude records a delivered banner between `<pasted_content id="N">` lines, which
  the first card parser did not look through. Not covered live: Do it here, Options, Start all, Codex/Pi/OMP receivers
  for sender cards, and inbound control (slice 9d: unit, HTTP/socket and jsdom tests only). `agent-mail.spec.ts` now
  looks for sender cards instead of envelope text; re-run and passing 2026-11-21.
- `memory-live.spec.ts` (same config; needs `perch` beside the core; run outside a Perch shell, e.g. `env -u
  PERCH_SESSION -u PERCH_SHELL -u PERCH_TOKEN -u PERCH_USER_ZDOTDIR npx playwright test -c native-composer.config.ts
  memory-live.spec.ts`; haiku only, two short turns): a lead runs `perch memory write live-check.md`; the file is under
  the Project's folder in the fixture, and `.provenance.json` records the lead's session as an `agent` author; a second
  turn runs `perch memory read` and its reply holds the marker. Passed once in 18 s (2026-11-11, Claude 2.1.322). Not
  covered live: Codex, Pi and OMP writers, a second session reading, concurrent writers.
- `needs-you.spec.ts`: question persistence/resolution and By status navigation.
- `context-bridge.config.ts`: isolated Chromium/WebKit real Claude probe: one Haiku turn for Perch's own dialog and
  one more for an untouched clone of `stock:context-bridge` chosen in its place (each test has its own core). Chromium
  only: one Haiku turn reads a page's browser notes, and one case each for Codex, Pi and OMP (luna, checked on screen
  before anything is sent) shows a half-typed draft surviving a refused send, with its cursor moved to the middle and
  then to the start (the whole line is the draft), then the context submitted as the CLI's turn
  (`--grep 'keeps a half-typed draft'`). The submitted turn needs no model answer, so a spent quota does not fail
  it. Passed 2026-12-01 (Codex 0.166.0, Pi 1.5.0, OMP 19.4.0).
- `native-review.config.ts`: isolated desktop-to-phone review with two paid turns per provider. Use
  `--project=chromium --grep 'claude: phone review'` for the focused Haiku case. Select changed files with
  the Diff file dropdown, which is available even when the narrow review hides the file rail.
- `worktree-setup.spec.ts` (main config, no agent turns) saves a project's setup command from the worktree menu,
  checks that a ticked create runs it once in the new checkout's own Run terminal (the sidebar row opens it, and the
  terminal is a live shell in the checkout afterwards) and
  that an unticked create runs nothing. The core's rules (a changed command, agents' checkouts, a remote workspace,
  the one-shot admission, the shown folder) are `cargo test -p perch-core worktree_setup`,
  `a_retried_create_runs_its_setup_once` (a real create retried, setup once), `spawn_worktree_runs`,
  `a_bots_job_runs_in_the_project_it_names` (the spawn route with setup on: the child launches before setup's
  terminal opens) and `a_remote_is_never_asked_to_run_a_setup_command`; the native mod
  gate is `cargo test -p perch-native --lib only_the_worktree_menu`; the screen is `npm test`
  (`stock-ui/worktree/main.test.tsx`) and the parity states `worktree/create-setup` and `worktree/setup-command`.
  `cargo test -p perch-core launch_keeps_user_and_repo_hooks` pins that Perch's launches leave the person's and the
  repository's own hooks, skills and extensions on.
- `sessions.spec.ts` S4 and `federation.spec.ts` E4 cover automatic tab closure without an exit overlay.
  `agent-hibernation.spec.ts` covers the separate case where the session survives and can resume.
- `federation.spec.ts` E8 (main config) creates a remote Claude session over the protocol (the store's
  `session.create` with the host, not E2's picker path) and peeks it through a package: no prompt is sent. It runs
  before E2, the known base failure, so the serial run reaches it.
- `cd e2e && npx playwright test -c remote-workspace.config.ts`: isolated
  headless metadata/files/drafts/surfaces/reconnect plus `remote-git.spec.ts`
  Git/review/worktree checks and `remote-runtime.spec.ts` (RR1-RR6 remote-owned shells, the
  Terminal provider, leases and Run; RR7 remote worktree jobs), with no paid turns. Ports :7794/:7795 and all
  state live under `/tmp/perch-e2e-remote-workspace`; no existing server reuse.
  Loopback federation is **not** actual Linux-host D3 acceptance. The bounded
  [real Linux resource probe](evidence/remote-workspace-2026-10-23.md) is
  additional evidence, not runtime/D3 certification.

## Notification regression (macOS)

`npm run test -w @perch/web -- src/notifications.test.ts src/store.test.ts src/components/SettingsPage.test.tsx`
checks native permission routing, explicit-only consent, browser fallbacks,
asynchronous delivery failure and independent sound. After `npm run build`,
`cd e2e && npx playwright test -c provider-config.config.ts notifications.spec.ts`
checks desktop/mobile Settings in Chromium and WebKit with a fake IPC seam:
no real permission prompts, System Settings launch, notifications or paid turns.

The read-only native probe needs its own bundle identity (unbundled execution
is deliberately refused). From the repository root:

```sh
cargo build -p perch-desktop --example notification_probe
python3 - <<'PY'
import pathlib, tempfile, shutil, plistlib, subprocess
with tempfile.TemporaryDirectory(prefix="perch-notification-probe-") as root:
    app = pathlib.Path(root) / "Perch Notification Probe.app"
    contents = app / "Contents"
    binary = contents / "MacOS" / "notification_probe"
    binary.parent.mkdir(parents=True)
    shutil.copy2("target/debug/examples/notification_probe", binary)
    with (contents / "Info.plist").open("wb") as out:
        plistlib.dump({"CFBundleIdentifier": "dev.perch.notification-probe",
                      "CFBundleName": "Perch Notification Probe",
                      "CFBundleExecutable": "notification_probe",
                      "CFBundlePackageType": "APPL", "LSUIElement": True}, out)
    subprocess.run(["codesign", "--force", "--sign", "-", str(app)], check=True)
    subprocess.run([str(binary)], check=True, timeout=35)
PY
```

This exercises the production delegate, real native settings callback and
rejection of unauthorized sends, with no window, core, daemon, live consent or
alert. It does **not** prove banner presentation, click navigation or the
installed app’s permission state. For that, rebuild the bundled app, use Settings
→ Notifications → Allow notifications / Send test, then verify a banner and
click-to-open with another session selected. Do not automate changes to the
installed app’s permissions. Focus and notification summaries require manual
inspection; authorization alone does not certify visible banners.

## Native shortcut regression (macOS)

`cargo run -p perch-desktop --example close_shortcut_probe` uses the production
app menu, real hidden main/child WKWebViews and main-only IPC permissions. It
checks every Settings-derived native binding (including leader/resize follow-ups),
focus-once routing for queued tab cycles, unknown-key pass-through, Close Tab rebinding,
disabling, reloads, invalid/stale updates and duplicate menu entries/events,
including whether an old key is still consumed. Uninterrupted sequences use the
production hide/show/focus/close paths without repairing focus before the next
key, including return to a main DOM input that was already focused while the
browser remains visible in a split. Input, textarea, contenteditable and
same-origin nested-frame selections survive native focus round trips; typing
then reaches the original caret, while
main-view typing never reaches hidden pages. Showing/resizing a page and closing
a background page must not steal focus. It starts
only a temporary loopback HTML server on a free port: no core, daemon, shells,
installed app state or external sites. Its windows cannot activate. The web
suite's `keybinds.close.test.tsx` covers the mounted listener, every registered
global command, effective native wire fixtures, tab cycling, all existing close
targets/guards, Settings recording and native/DOM ownership.

Native leader/resize modes are resolved and expire entirely in Rust from
the Settings-derived table (JS only receives resolved actions), so there is no
native active-mode hint. macOS menu keys (Quit, Hide, Minimize, Fullscreen,
standard editing) cannot be claimed and are refused by the recorder.

The native probe invokes the installed event-monitor handler and AppKit menu
matching with native events, not hardware keystrokes. It does not certify global
OS dispatch, monitor delivery by the OS event pump or non-US keyboard layouts.

## Window chrome regression (macOS)

`cargo run -p perch-desktop --example window_chrome_probe` builds the main window with the app's
own options (overlay title bar, hidden title, transparent) but hidden, unfocused and with the
app's activation policy prohibited, then drives it through the production capability file:
it measures the real AppKit close/minimise/zoom buttons (default spot, a layout's
`trafficLights`, reset), toggles maximise and minimise, takes a WKWebView snapshot
(`api.screenshot()` in the app) and checks that `plugin:window|destroy` stays refused before
closing the window. No core, daemon, shells, installed app or external network. It does not
show how the lights look to a person (colours, hover glyphs) or the vibrancy behind them.

For a real key press in a windowed run (isolated `PERCH_DB`/`PERCH_HOSTS`/`PERCHD_DIR`/`PERCH_SETTINGS`, a
mod that writes a file from `api.command`, and a `keys.json` binding to it), post the key to your
own pid with `CGEvent.postToPid` rather than a global keystroke, which lands in whichever app is
frontmost (often the installed Perch). Capture only your window with `screencapture -x -o -l <id>`.

## Settings-resolved command regression

`npm run test -w @perch/web -- src/keybinds.scopes.test.tsx src/keybinds.test.ts src/editorKeymap.test.ts src/keybinds.close.test.tsx`
checks the effective registry on both platforms, recording/conflict scopes,
leader/resize overrides and cancellation, mounted CodeMirror save/find and global
key ownership, Navigator, folder confirmation and dynamic hints. Ordinary editing,
typing, Enter/Tab/arrows, Escape and terminal input remain native interactions.

## Isolated manual probes

Point **all four** at scratch paths: `PERCH_DB`, `PERCH_HOSTS`,
`PERCHD_DIR`, `PERCH_SETTINGS`. Default settings and the default daemon
belong to the installed app. Leaked test PTYs can exhaust its file descriptors.
For a desktop probe, `PERCH_DESKTOP_TEST=1` creates a hidden, unfocused window.
A probe that saves a bot token sets `PERCH_SECRETS=file`: the core then keeps tokens in a 0600 `bot-secrets.json`
beside its database instead of the login Keychain, whose prompt takes focus (core tests always use the file).
`node --experimental-strip-types e2e/bots-fake-source.probe.ts` (after `cargo build -p perch-core`) is the bots probe: an
isolated core, a claude-haiku-4-5 bot on the fake source (`PERCH_BOTS_FAKE_DIR`), one paid turn; it checks the reply is
posted to its thread once and a stranger is refused, then stops what it started.

Restore settings even on failure. Stop the probe core, its
`__perchd serve --dir <scratch>` daemon and its children afterwards. Scope
cleanup to your own paths/processes; do not use broad kill commands. Remote
probes need an explicitly authorized host and confirmed cleanup, never a
placeholder hostname or a private host discovered on this machine.

**Machine add over real ssh.** `scripts/machine-over-real-ssh.sh` starts a user-mode `sshd` on
a free 127.0.0.1 port (key login only; sessions and the test process both run with temp `$HOME`s, so no
control socket reaches your real `~/.ssh`), runs the ignored
`machine_install` test through real OpenSSH (probe, upload, atomic replace, shared control master),
then stops the sshd and the master, including on build/test failure or interruption.
`python3 scripts/check-machine-ssh-failure.py` injects a failed Cargo build and checks that its diagnostic
is visible, no stale executable runs, and the fixture directory/processes are removed.
**Remote runtimes over real ssh.** `scripts/remote-runtime-over-real-ssh.sh` starts the same kind of
`sshd` and runs the ignored `crates/perch-core/tests/remote_runtime_ssh.rs`. The test starts a hub core
(isolated `PERCH_DB`, `PERCH_HOSTS`, `PERCH_SETTINGS`, `PERCHD_DIR`, `HOME`, `PERCH_SSH` = the script's
ssh wrapper) and adds host `box`; the hub tunnels to it and auto-starts the copied `perch-core` there
with tmux, under the remote's temp `$HOME` and its own tmux server (`TMUX_TMPDIR`). Over the hub's
WebSocket it opens a remote shell pane, reads its pid, kills the tunnel's ssh (typed keys and a close
are refused while away), waits for the hub's own reconnect and re-attaches attach-only to the same
pid and incarnation, restarts the hub core and does it again, then pauses the tunnel's ssh, sends a
close and kills the tunnel so the close's outcome is unknown, and settles it by a read. It checks the
remote perchd's records gain none and the hub's own perchd ran nothing, and the script then fails if
any remote command (a dropped tunnel's included) outlived its ssh session. Cleanup (also on failure or
ctrl-C) stops the hub cores, the remote tmux server, both perchd launchd jobs, the tunnels and control
master, a failed run's leftover remote commands and the sshd. About a minute; needs `tmux`. A SIGSTOP of
the remote core does not hold a reply: tmux continues a stopped pane process at once.
These checks prove the ssh plumbing, not a remote host: a loopback substitute is not evidence for the
remote-workspace gates above.

Claude normally bypasses permissions here: use `AskUserQuestion` to exercise
Needs You. Bracketed paste wraps the prompt in `<pasted_content …>`; hook
assertions match with `contains`, not equality.

## Native client (`crates/perch-native`)

```sh
cargo test -p perch-native            # everything below
cargo test -p perch-native --lib      # state reduction, actions, frames, launch correlation and reconnect against a stand-in core, hand-off URL; tab and split model, key resolution, command palette filtering, terminal settings
cargo test -p perch-native --test sidebar_render    # headless GPUI render of the sidebar (project and By status views, nested rows); no window opens
cargo test -p perch-native --test workspace_render  # the window drawn offscreen: tabs, a split with different content in each pane, the palette, attention on a tab, keys.json and chosen keys
cargo test -p perch-native --test workspace_shell   # the window shell: backdrop, rounded cards, 44 px heads, toggles, the drawer and its tabs, column handles; PERCH_NATIVE_SHOT_DIR=dir saves the four states as PNGs (compare with `PARITY_SCREENS=window npm run parity:web` in e2e, which is not in the default list)
cargo test -p perch-native --test mods_chrome_screens_window  # the stock screens in the real window, offscreen; Settings: Cmd+, opens the web's page, a Keyboard binding changed there changes what the window does for that key, Escape clears the search, then closes; Storage: Scan, a locked item has no tick box, Delete asks first and the clean sends ids only
cargo test -p perch-native --test review_placements  # the Git review in every placement (drawer 300/420/600 px, review tab 900/1400/2000 px; `fixtures/review.json`'s `drawer-*` and `tab-*` states, a long agent name, both themes), offscreen: header and toolbar boxes never overlap or leave the screen, the send target's chip is cut at 12rem with nothing drawn past it, the tools sit under the pickers only in a diff column under 660 px
cargo test -p perch-native --test files_toolbar_window  # the file editor's header with Context Bridge at 760 and 300 px, offscreen: "Ask agent…" has its words mid-button on one line with Save, and in the drawer's width the actions wrap under a readable path (natively a container query matches the window, not the pane)
cargo test -p perch-native --test chat_window  # an agent tab's Chat offscreen with no core: the transcript drawn from the window's feed, Terminal and back drawn again at once with nothing asked; a pasted picture and dropped files (right after a key) staged in order, each picture's thumbnail and its enlarged view drawn from the picture; a sent message's picture drawn in its bubble from the core's `upload` route (pixel check, lightbox, the "gone" name, no second fetch or script render on reopening); the composer growing with a wrapped draft up to 30vh and back after Enter, a 16:9 picture's 56 px chip cropped (`object-fit: cover`) with its remove button on the corner, and the `+` menu marking one row at a time in both themes; a `perch-ui` block drawn as text with no code card, an invalid one as code, a 20-column table with readable columns that scrolls sideways in its block, bar fills as wide as their values' shares, and a streaming block drawn only once its fence closes
PERCH_LIVE_AGENT=1 cargo test -p perch-native --test chat_live_window  # real claude-haiku-4-5 turns (opt-in; skipped without the variable) against an isolated core, its HOME linking only ~/.claude, ~/.local and the keychains: send, queue while a Bash turn runs, answer a question card, Terminal and back on the same CLI process, a pasted picture and a dropped file read by the agent in the chat, the sent picture shown in the message's bubble after the answer and after reopening the chat, and a file dropped on CLI mode's terminal read by it too
cargo test -p perch-native --test terminal_drop_window  # files dropped on a shell right after typing, against a real core: uploaded to its staging folder and pasted in order as the copies' paths, single then double quotes, a folder refused with the web's notice (PERCH_NATIVE_SHOT_DIR=dir saves each)
PERCH_MEASURE=chat cargo test --release -p perch-native --test screen_engine_measure  # the chat's budget: 500 turns with a 2,000-line tool output, first draw and a streamed update; the largest `perch-ui` blocks as a new turn; twenty Mermaid diagrams and formulas in one reply
cargo test -p perch-native --test context_bridge_window  # Context Bridge in the real window against an isolated core: the terminal selection's Ask agent menu (not the pane menu), the dialog's preview by the core, one send on the target terminal's own connection (a plain shell, which the core refuses; no agent runs), a second send refused, the Files entry's Ask agent
cargo test -p perch-native --test keyboard_nav_window  # Tab, Return, Space, F6 and Escape in a headless window: the sidebar's ring and folds, Settings (wrap, a switch, the recorder), the close guard; `keyboard_nav_terminal_window` adds a terminal, the editor and a browser page keeping Tab
cargo test --release -p perch-native --test screen_engine_measure  # `tab_press` (the sidebar's 140 stops) and `settings_keyboard_press` (Settings > Keyboard's 261, 180 presses): the 90th percentile of script per press under 16 ms, the worst under 32 ms; `PERCH_MEASURE=tab` runs only them
cargo test --release -p perch-native --test git_many_files_window  # a 300-file Review: the load, then Tab presses with parity names off (as shipped) and on; the 16 ms target for a press is printed, missed, and the ceiling asserted is 100 ms
PERCH_PARITY_SCREENS=settings cargo test -p perch-native --test mods_chrome_capture  # draws the named screens (default: all) in both themes into e2e/artifacts-native-parity/native, with each screen's `tabOrder` from real Tab presses (the gate compares it with the web's Option-Tab walk, `keyboard` results apart from the visual ones; `confirm` is captured by `mods_floating_gate`), for `node e2e/native-parity/compare.mjs`
cargo test -p perch-native --test files_drawer      # the drawer's Files tab in a window of 12 projects and 44 sessions: one explorer commit cut past its script budget, busy sessions, the drawer closed and opened; the rows must come back; then a file's editor commit is cut and must start afresh without a change to its files (the mods are watched as the app's, no poll) (PERCH_DRAWER_SHOTS=dir saves a frame that has none)
cargo test --release -p perch-native --test files_markdown_window  # the owner's steps with docs/ARCHITECTURE.md and the 106 KB docs/UI-UX-DIRECTION.md: open from the drawer, scroll, Preview, scroll, Source, clicks, Preview and Source again, close, drawer closed and opened; no copy of Files may be stopped or fail (PERCH_MD_FILES=a,b picks documents, PERCH_MD_SHOTS=dir saves every step)
cargo test -p perch-native --test files_drawer_core # the same drawer against a real core: a clone of this repository, plain shells printing in it
cargo test -p perch-native --test terminal_session  # a real core as a child process
cargo test -p perch-native --test consent_signature  # only this build of the signed app answers consent cards: the test makes a throwaway signing identity in a keychain of its own (never on the search list, deleted after), copies itself into an app bundle signed with it and runs a real core from it; over the consent socket the bundle's executable is a viewer and its Stop is answered, while this test's own executable, the same program in a second bundle signed the same way, a connection that never watched, and the WebSocket are not; the window's side takes only that core as the listener (not another pid, an executable outside the bundle, or a socket the test planted); an ad hoc binary swapped into the bundle with CodeResources removed is refused before and after a core restart (no window is created)
cargo test -p perch-native --release --bin perch-native test_mode  # a release build without the test-mode feature ignores every test-mode variable, as the shipped app does
cargo test -p perch-native --test bot_session_window # a bot keeps its session through Stop, its agent's exit and a closed tab
cargo test -p perch-native --test workspace_session # two shells in a split against a real core, and the settings round trip
```

The React runtime's own tests (`npm run test:mods-runtime`) compare its descriptions with the web's drawing of the
same screens, so they need the web references first: `(cd e2e && npm ci && npx playwright install webkit && npm run
parity:web)` writes `e2e/artifacts-native-parity/web/` (headless WebKit, about a minute; ignored by git). Without
them the comparing tests are skipped with that reason; `PERCH_REQUIRE_REFERENCES=1` makes them fail instead (a gate
run). The host modules the bundle imports (`perch`, `perch-markdown`, ...) exist only in the window: the tests stub
every one the bundle's files import (`stubHostModules` in `test/support.mjs`), so a new one needs no test change.

A Markdown file's Preview is drawn by the window's Markdown engine (`src/files/markdown.rs`, gpui-base's `TextView`), not by runtime elements: the runtime has no inline formatting, so a sentence with inline code could not wrap, and a long document was more script than a call may take. Its parity state is `files/markdown-preview`; the preview's box is gated, its text is compared by pixels only. Known difference: a table fills the column (the web's is as wide as its content).

Settings (`mods/settings`) is the web's page on the React runtime, saving through the core. Its parity states are
`e2e/native-parity/fixtures/settings.json` (web side: `PARITY_SCREENS=settings npm run parity:web` in `e2e`). Known
differences the gate reports: Keyboard sits 3 px right of the web's (cause not found) and has a last group of the commands only the native app has, and the long Notifications page drifts up to 3 px below the window's edge (the engine
sets line heights in half pixels). Permissions and Mods are a line each on where the app keeps them.

The gate (`node e2e/native-parity/compare.mjs --web-dir e2e/artifacts-native-parity/web --native-dir
e2e/artifacts-native-parity/native`) exits 1 on any failing state that `e2e/native-parity/accepted-failures.json` does not
list (by `screen/state/theme`, each with its reason), and on a listed state that now passes, so the list only shrinks.
A name marked `font` (the file editor's `editor-text`, drawn by the editor engine natively and by CodeMirror on the
web) has its font family, size, weight and line height gated too, and so does every element the web draws in the monospace stack (`ui-monospace`, SF Mono in WebKit): a mod draws it as `.AppleSystemUIFontMonospaced`, and a native element left in Menlo fails. Add a state to the list only with the reason it is accepted; `npm run parity:selftest` in `e2e` tests these rules.
It also fails every state of the state list (`e2e/native-parity/screens.json` and each screen's fixture states, both
themes; `PARITY_SCREENS` for a part) that has no web reference, which cannot be accepted: make the references in the
checkout under test with `npm run parity:web` rather than copying another worktree's set, which misses newer states.

Run `cargo test` for this package on its own: building `perch-core` together with GPUI changes how
`serde_json` orders keys and fails three unrelated core tests. `cargo test --workspace` hits the same
three failures for the same reason.

- `tests/vt_xterm_fixtures.rs` writes `packages/web/src/terminalVtParity.fixtures.json` (seven stress
  streams through the native terminal and through perchd's repaint) and fails when the file is stale
  (`PERCH_UPDATE_FIXTURES=1` regenerates it); `terminalVtParity.test.ts` compares every cell with xterm.js.
  The known differences are listed in that test.
- `node scripts/measure-perf.mjs <startup|terminals|echo|throughput|files|attach|all> [--out file.json]` measures the core and
  daemon over WebSocket against a private core, daemon, database and HOME: cold and warm start to an echoing shell, memory and
  idle CPU for 0/1/5/20 terminals, echo latency idle and under flood, ASCII/ANSI throughput with and without a viewer,
  replay gaps, a slow consumer, project/tree/file/search/Git timings, and attaching to a terminal that is still printing.
  `node scripts/measure-perf-native.mjs <vt|echo|start|all>` adds the native client's side (run `cargo build --release -p
  perch-native --examples --features test-mode` first): the emulator's parse speed, key to drawn frame in a headless view, and start-up to the
  first frame offscreen. Neither opens a window or takes focus; both record commit, hardware and load with every result.
  Run long suites under `caffeinate -s -i`: the Mac's maintenance sleep freezes an unattended run for minutes. The results
  of the last full run are in `docs/evidence/perf-2026-11.md`.
- `scripts/measure-native-memory.sh` measures the footprint of the native client and the Tauri app in
  four states with scratch state. It opens real windows, so it uses `PERCH_NATIVE_TEST=1` (the window is
  ordered in without the keyboard and the app is never activated; `test_mode.rs`; a release build honours it only
  with `--features test-mode`, which its `--build` passes, and the shipped app never does) and
  `PERCH_DESKTOP_TEST=1`. Read its header before running it. `--apps native --states a,t,e,f,g,h,v,w` adds the
  native client's Files tree, open file, review, browser pane, closed pane, a page an agent showed and that page closed
  (fixtures, a loopback page and a Chart.js page kept as `perch show` keeps one, made in the scratch directory);
  `SHOWN=0` measures the hidden window only and exits 1 when a state is over its budget; the budgets are in
  `scripts/native-memory-budgets.py` (`python3 -I scripts/native-memory-budgets.py --self-test` checks them).
  A test-mode step whose feature is not built fails the run rather than skipping the state.
  A window gets no frames while the display sleeps or the console is locked, so its screens never draw; then
  add `--offscreen`, which measures `examples/measure_offscreen` (the same workspace, mods, core connection and
  script, presented every 16 ms by GPUI's headless Metal renderer). Its idle footprint holds GPU targets a
  hidden window does not, so only its growth over idle is judged; browser panes and pages (`g`, `h`, `v`, `w`), the shown window
  and the Tauri app still need the display awake. Each native state also records the core's and perchd's
  footprint and the CPU seconds of all three; `WORKLOAD=peers` gives the shells the peers benchmark's workload.
- `PERCH_WEBKIT_PROBE=1 cargo test -p perch-native --test browser_webkit` drives real WebKit pages in a window that is
  never shown, with the app never active; without the variable it says so and passes. It covers agents' pages nobody
  looks at: one loads, is read, clicked, pictured and made a PDF of with no frame drawn, no view ever takes the window's keyboard (every change is
  counted, not only the end compared), the app is not brought forward, a file panel is refused, and two `--fresh` pages share no cookies. It cannot show that a
  parked page runs at full speed, which needs a window on screen. Measured once, on macOS 27.2 with the display awake
  (2026-12-02), for a page with a 50 ms interval and an animation frame loop over 24 s: hidden, 19 ticks and no frame;
  parked as `Browsers::background` does in a window ordered in and fully covered, 462 ticks and 1,442 frames; parked in a
  window not shown, about 7 ticks a second and no frame. It also covers a local page's own `fetch` and
  `XMLHttpRequest` by method and status against an unwrapped frame's, a frame of the page's own origin read and clicked
  (and one of another origin left closed), `style` on a secret field, a download's file name and an agent page's popup. One simple page cost 45 MB, two 66 MB and four 110 MB over a
  window without pages, WebKit's helpers included.
- `cargo test -p perch-native --test browser_consent_window` clicks the consent card's three answers in an offscreen
  window, and opens and closes an agent's page there without drawing it.
- `cargo test -p perch-native --test project_answer_window` (about a minute and a half, no model; it builds `perch`
  itself): a real core and an offscreen window run from a throwaway signed bundle (as `consent_signature`), so the
  consent link is the app's own. A stand-in `pi` typed into a Project's zsh shell runs `perch browser open`, the
  card's Project answer is clicked, and Settings > General > Browser keeps the Project's Ask again row through the run
  ending, a second run (no card), a page closed and a sub-session stopped with `perch stop`; a run after that stop
  still opens a local page without a card.
- Idle CPU and wakeups: `SETTLE=60 CPU_SECONDS=60 scripts/measure-native-memory.sh --apps native --states a`
  (about five minutes; display awake and console unlocked for the shown window) measures the idle client, core and
  perchd with the window hidden and shown, and exits 1 when the client or the core is over its idle budget in
  `scripts/native-memory-budgets.py`: CPU seconds a minute, counting the children each process reaped (the core's
  `ps`), and interrupt wakeups a second. The measured shells wait without starting processes, as a person's idle
  shell does. A reading that failed, or a shown window that was not on screen with the display awake before and
  after sampling (a full-screen app on the visible Space puts it on another), is unmeasured and fails the check
  too. Idle cost is judged only in a run that sampled 60 s or more: memory runs sample a few seconds and are judged
  on memory. The offscreen harness wakes every 16 ms by design, so `--offscreen` reports idle cost but is not judged.
- `scripts/bench-peers.sh` measures the Electron peers installed in `/Applications` (Orca, T3 Code, Paradev,
  Emdash) in the same states, workload and timing, each on a scratch profile, and `--perch` runs
  `measure-native-memory.sh` with `WORKLOAD=peers` beside them. It launches the real apps with `open -g`, and
  T3 Code, Paradev and Emdash activate themselves, so it first waits until keyboard and mouse have been idle for
  20 s. Read its header before running it; publishable numbers need the console unlocked and the display awake.
- Timing budgets run strict in release: `PERCH_BUDGET_STRICT=1 cargo test --release -p perch-native --test
  editor_engine` (and every other timing test that names the variable in its header) fails at the budgets
  themselves rather than at twice them, the default for noisy machines; each test prints its numbers under its
  report flag (`PERCH_EDITOR_REPORT=1` for the editor).
- Script calls in the debug native tests run under twice the app's render, event and module-load deadlines
  (50 ms, 500 ms and 5 s; release builds keep the app's) unless a test sets its own (`probe::set_budget`) or holds the app's (`probe::set_budget_scale(Some(1))`, as
  `files_drawer` does to cut a commit); `PERCH_BUDGET_STRICT=1` holds them to the app's everywhere. A debug
  build on a loaded machine stopped screens past 50 ms, and a stopped screen starts afresh: `mods_floating_gate`
  ("the keybind-help mod draws: interrupted") and `files_markdown_window` ("files#drawer: interrupted") failed
  that way; a cut then names its test budget. The windowed harness's `settle` (tests/common) also waits until
  100 ms bring nothing from the follower and draw no script (at least 400 ms, at most 3.4 s; the test clock
  moves 400 ms at most), so a step does
  not act on a screen a late reply is still redrawing; it does not see requests still outstanding, or replies
  a test plays itself.
- `press_redescribed_window` holds a press while the screen describes new elements above it and expects the click.
  `drawer_scroll_window` lost its first click on a file that way ("timed out waiting for the clicked file open"):
  the Git status landed between press and release, and the row's unnamed boxes took new GPUI ids with it.
  Load can still fail `drawer_scroll_window` the way described above: with "mod files#drawer was stopped half-way"
  in its output the explorer seems to have restarted at its top (1 of 10 runs on 2026-12-02, "a f row in view below
  the anchor"; read from that one log, not reproduced).
- Nothing opens a window, takes focus or calls `open`. The render tests draw through GPUI's test
  platform into a texture (set `SHOT=<folder>` to save each frame as a PNG); keys go through the window's
  own `dispatch_keystroke`, so the dispatcher that runs before the terminal is what is tested. The
  hand-off test checks the URL and never runs the opener.
- `terminal_session` boots a core in a scratch directory (database, hosts, settings, daemon and
  `HOME` all private) and starts only plain shells: a shell is signed in, then watched appearing, changing
  state and being started from the sidebar's follower. It stops the core, shells and daemon and checks each by
  PID; on failure it keeps the scratch directory and says so. Agent providers are covered by unit tests of the
  frames built, never by a real turn.
- `workspace_session` runs the same way and drives the whole window: a shell in a tab, `cmd-d` starts a second
  shell through the core and splits it in, typing through the window reaches only the pane with the keyboard,
  each pane's `stty size` equals its own fitted size (narrower than the single pane before the split), closing
  the tab ends the session and the other pane refits to the whole area. It also changes the terminal settings
  through the core's settings route and checks the follower learns them and the core saved them. The window is
  2000 px wide so each half is a normal terminal.
- `bot_session_window` runs the same way with a saved bot whose agent is a stand-in script named `claude` first on
  `PATH`, so no turn is paid: Stop with the bot's tab open, the agent's own exit and closing the tab each keep the
  bot's session, and Start resumes the same conversation in it. While the bot is stopped, its waiting job, held reply and
  unsent reply are one Needs you row, answered in Terminal and in Chat, and only a person's press starts it.
- A plain shell never ends an agent turn, so `unseen` (Done) and the core clearing it on viewing cannot be
  produced against the real core without a paid turn. `terminal_session` checks that viewing a session is
  accepted and the follower keeps following; the Done hold, alerts and needs-you order are unit tests of the
  reducer fed the same messages. A launch on another computer is correlated only by a stand-in core, since the
  hub's `session.created` names no request.
- A shell that was used stays Working in the core for good (only an agent's turn ends), so a test cannot wait for
  Idle after typing. GPUI's test clock is simulated: a timer in the window fires as soon as the test runs the
  executor, so anything that must wait for a real process uses real time.
- `perch://open?place=…&session=…` links: `crates/perch-desktop/src/open_url.rs` (link parsing,
  and holding a link that launches the app until the page claims it) and `packages/web/src/openRequest.ts`
  (acting on it, once the session is listed) have their own tests; neither opens the system opener.
  `cargo test -p perch-desktop` needs the web bundle to exist, as every build of that crate does.
  The native app reads the same grammar (`handoff::parse_link`, with its unit tests) and
  `tests/perch_links_window.rs` feeds links to `Workspace::open_link` against a real core child (a link before the
  core answers, files, changes, chat, malformed and unknown-session links); the browser place is in
  `tests/browser_tabs_window.rs`. Neither runs `open perch://…`: that needs the installed bundle and takes focus.
- A plain shell inside a project has no sidebar row (Show terminals off), so `terminal_session` starts shells in
  Chats; the render tests give their sessions an agent provider for the same reason.
- Remote computers go through the core's hub on the same socket, so they are tested as messages in
  `sidebar.rs` and not against a real remote.

## Released-only cleanup and fixture teardown

Build the developer CLI (not an installed app update):

```sh
cargo build -p perchd --bin perch
target/debug/perch ps
target/debug/perch cleanup --dry-run
target/debug/perch cleanup                  # confirms the exact preview
# Noninteractive execution requires explicit --yes.
```

`perch daemon ls|read|send|run|wait|kill` drive terminals from any program (`crates/perchd/tests/terminal_cli.rs`; the
`api.perch` path through a real core is the mods e2e `hc` test). `perch daemon ps` and `perch daemon cleanup` are the same commands under their new home; only
`ps`, `cleanup` and `release` keep a bare alias (`perch list` is the agent's own run, and `perch
daemon list` the daemon's). `perch whoami`, `report`, `guide`, `spawn`, `list` and `stop` are for agents; the e2e that exercises them
(`instructions.spec.ts`) needs `perch` built beside the core (`cargo build --workspace`, or
`-p perchd --bin perch` too): a core with no `perch` beside it gives agents no identity and no
pointer, by design.

**Packaged `perch`** (`e2e/packaged-perch.check.mjs`, zero tokens, no browser): after
`cargo build --release -p perchd --bin perch && cargo build -p perch-core` and a local bundle
(`cd crates/perch-desktop && npx --yes @tauri-apps/cli@2 build --bundles app`), run
`node --experimental-strip-types e2e/packaged-perch.check.mjs [perch.app|dir]`. It requires an
executable `perch` beside the package's own executable, checks `perch whoami` and `guide` outside a
session, then puts that `perch` next to a headless `perch-core` (the lookup the app makes beside
its own executable), starts a terminal session under private state and requires `perch whoami`
in it to name the session without echoing the token. The desktop app embeds its core and has no
headless mode, so the check does not launch the app; open the built app once for a visual pass
(`codesign --verify --deep --strict` on the bundle also passes with `perch` inside it).

These commands connect only; they never start a missing daemon. Older daemons
can be listed, but cleanup refuses without `released-cleanup.v1`. Do not restart
the installed daemon to enable it: upgrade during a planned session shutdown.
Retained and unknown sessions are protected, including unfocused agents and
their subprocesses. This does not discover arbitrary old leftovers by age,
visibility, cwd, process names or memory usage. Production sessions currently
stay retained; explicit release is wired to private test-owner teardown only.
Cleanup preserves history and provider transcripts. Detached/escaped processes
are not swept; original-group confirmation is not whole-tree attribution.

Standalone fixture cores use `fixtureRuntimeEnv()` for private state and owner
metadata captured at core startup (never forwarded into PTY/provider children).
Only after the core exits does `cleanupFixtureRuntime()` explicitly release its
owned sessions, perform verified group cleanup and wait for the private daemon
idle exit (`PERCHD_IDLE_EXIT_SECS=1`). It refuses legacy, differently owned or
unconfirmed runtime state and preserves scratch evidence on failure. Never kill
the daemon first: its PTYs intentionally survive it. Intermediate core restarts
must not release sessions. Main Playwright web servers use the same final
teardown wrapper and fresh hub/remote state, with no existing-server reuse.
Focused configs must likewise isolate all four state paths; a killed test
runner/host cannot guarantee finalizers ran and is never itself a release.

No paid provider turns are needed for the lifecycle regression:

```sh
cargo build -p perch-core
node --experimental-strip-types e2e/fixtureRuntime.check.mjs
node --experimental-strip-types e2e/fixtureRuntime.check.mjs --crash-core
cargo test -p perchd
```

The Node check uses a real core, persistent shell and private daemon; it checks
watcher-disconnect protection, owner capture, refused unknown metadata and
final cleanup, both normally and after forcibly killing its exact private core. Rust regressions cover stale previews/reclaims, sibling scopes,
HUP-resistant children (including leader-first exit), escaped-group refusal,
process-group confirmation, history preservation and connect-only behavior.

## Rendering, performance and packaging

- `node e2e/memory/memory.mjs` after a web build checks footprint and WebGL
  context replacement/release and terminal disposal.
- `node e2e/visual/visual.mjs` checks Chromium/WebKit visual equivalence for
  style-only refactors. Intentional design changes need reviewed expectations,
  not an assertion of unchanged pixels.
- Production uses WebGL; WebDriver uses DOM for `.xterm-rows` assertions.
  Hidden-window measurements are not actual interactive presentation timing.
- Web builds update open clients through the service worker; allow about a
  minute. A core/desktop rebuild is needed for Rust changes.
- Desktop installers: `npm run build`, then
  `(cd crates/perch-desktop && npx --yes @tauri-apps/cli@2 build)`.
  `scripts/reinstall-desktop.sh` installs/reopens the user's macOS app and
  redeploys the user's Cloudflare relay (`PERCH_SKIP_RELAY=1` skips that):
  use only when that is intended, not as a test-isolation shortcut.
- iPhone app (`ios/`, needs Xcode and `brew install xcodegen`): `cd ios &&
  xcodegen`, then `xcodebuild -project Perch.xcodeproj -scheme Perch
  -destination 'platform=iOS Simulator,name=iPhone 17' test`. Unit tests cover
  link parsing; `PerchUITests` is a live pairing probe, skipped unless
  `TEST_RUNNER_PERCH_ADDRESS` and `TEST_RUNNER_PERCH_CODE` are set: a fresh
  code from `device.pair.start` (keep that socket open meanwhile) and either
  the core at a non-loopback address (this Mac's LAN IP and port; loopback
  no longer skips pairing: nothing is tokenless) or a whole relay link (`http://127.0.0.1:<port>/#r=…` from
  a `wrangler dev` relay set up as in `e2e/relay.check.mjs`). Use isolated
  state and uninstall the app first. 2026-11-04: passed on Wi-Fi and through
  a local relay (iOS 27 simulator); Tailscale and the QR camera need a device.
  For a device, set `DEVELOPMENT_TEAM` (and a bundle id of your own,
  `PERCH_BUNDLE_ID`) in the git-ignored `ios/Perch/Local.xcconfig`, open the
  project in Xcode and Run. Editor/pi-lens diagnostics need the iOS SDK:
  `brew install xcode-build-server`, then in `ios/`, `xcode-build-server
  config -project Perch.xcodeproj -scheme Perch` and one build.
- Release workflow builds draft macOS/Linux packages and Linux daemon binaries.
  Build support is not packaged-install evidence. macOS is ad-hoc signed, not
  notarized. Do not publish/tag/push without instruction.

## Known limitations to recheck

- Legacy core `daemon::terminate()` still confirms leader exit, not complete
  group exit. Released-only cleanup does not use that confirmation. Follow-up:
  capability-gated owned Stop reusing the verified group-stop engine; do not
  treat old-daemon leader exit as group-confirmed destructive cleanup.
- Escaped/daemonized descendants cannot be universally attributed. Known
  separate groups are refused; already escaped unknown processes need manual
  review. These checks are macOS evidence, not fresh Linux certification.

Cleanup validation (2026-10-27): the shared-server Chromium settings smoke
passed. The standalone `provider-config` browser spec still timed out at browser
context teardown after the reorder; no core/daemon from that rerun survived.
It is not a passing provider UI acceptance check. The 300 ms synthetic usage
probe failed once under concurrent browser/build load, then passed alone and
in a fresh full core run; do not hide this timing sensitivity.

Relay (`relay/`, `perch-core/src/relay/`, `web/src/relay/`):
`node --experimental-strip-types relay/check.mjs` checks host replacement,
close handshakes and closing-socket routing without network or account access.
`cargo test -p perch-core --lib relay`
(in-process relay stand-in, tamper and stranger cases) and `npx vitest run
src/relay` (shares `wire.fixture.json` with Rust). `node
--experimental-strip-types e2e/relay.check.mjs` runs a real `wrangler dev`
Worker, a core and a browser, all private under the temp dir; needs `npm install`
in `relay/` and a built web app and `perch-core`. Set `PERCH_E2E_WEBKIT=1` to
exercise WebKit instead of Chromium. It chooses its 20-file package for the phone's header
(`stock:mobile-header`), checks the phone keeps Perch's own until "Phone screens from my packages" is turned on in
its Settings > Mods, then that the package's modules, CSS, asset and data cross the tunnel. It also chooses an
edited copy of `stock:select` (a computer's screen) and proves the phone's Settings > Mods, through the tunnel,
never runs it, says so, and puts Perch's own dropdown back. The
check requires the actual phone data
socket to connect, survive reload and recover after host replacement and a
relay off/on cycle; rendering the phone shell alone is not a pass. Set
`PERCH_RELAY_CHECK_URL` to an explicitly authorized deployed relay to exercise
that deployment with a fresh, private room. Never use your real `~/.perch`
for this check. Set `PERCH_RELAY_CHECK_SOAK_MS=100000` to check that the
sealed session stays usable across idle/heartbeat periods before replacing the
host; valid values are 0–600000 ms. Host replacement must close the old guest
sessions so they perform a new encrypted hello, not retain a stale open socket.

Disconnected browser/phone and pairing screens expose **Connection details →
Copy diagnostic report**. The report distinguishes a missing relay link, browser
storage/encryption availability, the relay WebSocket, encrypted hello and Perch
data socket; it preserves the last failure during retries. It contains no URL,
room id, encryption key, pairing code, device token or workspace payload. A
12-hex-character `roomFingerprint` (truncated SHA-256 of the public room id) lets
support compare phone and host identities without sharing the QR link. The
relay check verifies the offline-host close code and report redaction, and saves
phone/desktop diagnostic screenshots under `/tmp/perch-connection-*.png`.
Focused checks: `npm run test -w @perch/web -- src/relay
src/components/ConnectionDetails.test.tsx src/pairing.test.ts`.

2026-11-02: `device-pairing` timed out at its post-reload typing step (the
reply to `after-phone-reload` never arrived), with and without the relay
installed; not caused by it, not diagnosed.

Recorded 2026-10-02, not blanket exemptions for new failures:
- OpenCode is deliberately absent on this dev Mac; do not install it for tests.
- `paired-phone-flows` intermittently reports unconfirmed review delivery (not seen on 2026-11-09: two passes
  alone after the fixes noted above).
- `ssh::tests::mux_control_path_…` can fail in the full run and pass alone.

Alpha evidence must name candidate commit, platform/provider versions, command,
result, retained report and remaining limits; see [PUBLIC-ALPHA](PUBLIC-ALPHA.md).
