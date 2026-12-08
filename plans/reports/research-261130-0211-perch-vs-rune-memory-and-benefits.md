# Perch against OpenCode (Rune) and the field: memory, open-source components and benefits

Date: 2026-11-30. Perch at local `main` `b0689866` (414 commits ahead of `origin/main`). Read-only investigation: nothing in
Perch was changed.

## Verdict

- **Memory.** About 1 GB of Perch was running at the screenshot: the daemon ~460 MB, the native window ~420-450 MB and the core ~90-100 MB.
  - **The daemon's ~460 MB is a bug.** The "perch-desktop" row is not the Tauri app: it is perchd, run from an old copy of the app. It holds the screens of 313 terminals, 303 of them long exited, because deleting a session never tells perchd to drop its terminal.
  - **The window's ~430 MB is real but not explained yet.** About 240 MB is GPU memory and 140 MB is heap made of a million small allocations, and it grew about 30 MB in 15 minutes.
- **Rune** is OpenCode's new Rust desktop app. It runs OpenCode's own agent, not your Claude Code or Codex. Its terminal uses the same engine as Perch, libghostty-vt, in the same split: a server owns the PTY and the client runs its own emulator.
  - That makes it a useful check on how Perch uses Ghostty. It is not an oracle: Rune has no automated tests, by policy.
- **Perch's features overlap heavily with Orca's.** Perch's real advantages are architectural. They count as benefits only once a person can see them, and "light" cannot be claimed until the memory is fixed.

## 1. Where the memory goes

Measured with `footprint`, `vmmap` and `heap` on the running processes (read-only).

| Process (Activity Monitor name) | What it really is | Footprint | Main parts |
| --- | --- | --- | --- |
| perch-desktop, PID 1130 | perchd: `~/.perch/daemon/host/terminal-host-3fb1…/app.noindex/perch.app/Contents/MacOS/perch-desktop __perchd serve`, running 13 days (since 2026-11-17) | 461 MB | 413 MB "App-Specific Tag 1" in 2,238 regions. That tag is Ghostty's terminal page allocator (`third_party/ghostty/src/terminal/PageList.zig:585`), so this is terminal screens and scrollback. |
| perch (the native window) | `/Applications/perch.app/Contents/MacOS/perch-native` | 417 MB at 8 minutes, 446 MB at 18 minutes | GPU about 243 MB: frame surfaces 111 MB, GPU-owned buffers and textures 118.5 MB, IOAccelerator 13 MB. Heap 140 MB in 1.07 million allocations, mostly 16-96 bytes (357,757 of 80 bytes alone). Ghostty screens 13 MB. |
| perch-core | the core | 85-101 MB | Heap 63 MB; Ghostty screens 19 MB. |

### 1a. The daemon keeps every terminal it ever ran (confirmed in code)

- `perch daemon ps` lists 313 sessions: 10 alive, 215 exited and "retained", and 88 exited with retention "unknown". The oldest is from 2026-11-10. The core's database has 29 sessions.
- **The cause.** `AgentRuntimeAdapter::remove` (`crates/perch-core/src/agent_runtime.rs:2093`) runs when a person deletes a session. It stops the process and forgets the session, but it never sends perchd `Remove`.
  - perchd therefore keeps that session's Ghostty screen in memory, plus its log and meta files on disk. `~/.perch/daemon` is 849 MB.
  - `daemon::discard` (`crates/perch-core/src/daemon.rs:531`) stops and removes, but this path does not use it.
- **Every screen can grow to 10,000 lines or 10 MB** (`crates/perchd/src/screen.rs:101-102`). 313 screens averaging 1.3 MB make up the 413 MB.
- **Done 2026-11-30.** `c1f2131d` (merged as `32079c93`): after a confirmed stop the core calls `daemon::forget`, with a regression test. The 295 existing orphans were removed by hand (none refused): perchd went from 477 MB to 85 MB, and `~/.perch/daemon` from 859 MB to 90 MB. The 12 exited terminals of sessions Perch still lists were kept.
- **The fix, as designed:**
  - After the stop is confirmed, send `Remove`. perchd already refuses a session that is alive, stopping or unconfirmed (`server.rs:872-885`).
  - Run one reconcile for the orphans already there. It must be scoped by cleanup owner, because more than one core can share a daemon (`~/.perch/daemon/cores`).
  - The core can send `Remove` to the running daemon, so this frees the memory without restarting perchd or its live terminals.
- **Upgrades never reach the daemon.** Installing a new Perch never replaces a running perchd (by design), so this one is 13 days old.
  - Any daemon-side memory fix needs the "consent-based compatible-runtime update" that ROADMAP already lists.

### 1b. Each terminal's screen is kept three times

- perchd, the core (`crates/perch-core/src/terminal.rs`) and the native view (`crates/perch-native/src/terminal/vt.rs`) each hold a full Ghostty emulator per terminal. Each allows 10,000 lines or 10 MB.
- **Rune** keeps 2 MiB on its server, and caps scrollback by bytes only (`opencode-rune/crates/terminal/src/core.rs:298-307`, `persistent_pty.rs:174`).
  - Its comment says a line cap makes Ghostty free and zero a page each time the oldest ages out. They measured 69 MB/s with a line cap against 306 MB/s with the byte cap alone.
  - Perch sets both caps (`screen.rs:984-985`), so it likely pays that cost on every busy terminal. The ghostty-vt audit below checks this.
- **Smaller caps:** a smaller daemon cap for exited and hidden terminals, and a byte-only cap.

### 1c. The native window: GPU and heap (to attribute, not yet proven)

- **Frame surfaces.** The window is 1512×949 points on a 2× display, so each frame buffer is 23 MB. GPUI keeps 3 (`gpui-pre-apple-0.3.13/src/metal_renderer.rs:200`), which is 69 MB.
  - The 111 MB measured means more surfaces than that exist; browser-pane snapshots or a second layer are candidates.
- **GPU buffers.** GPUI's instance buffers start at 2 MiB and double whenever one frame needs more, up to 256 MiB, and never shrink (`metal_renderer.rs:43, 1526-1540`). One large frame (a long diff, a big tree, a full-screen terminal) leaves them big for the rest of the session.
  - Perch already patches the vendored GPUI (`PERCH:` patches), so a shrink after a run of small frames is a contained change.
- **Heap.** 140 MB in a million small objects that keep growing points at the stock-screen runtime (QuickJS, the React shim, the CSS cascade) or a cache. It needs one run of an isolated instance with `MallocStackLogging=1` and `malloc_history`; then compare with the 120 MB idle budget in `scripts/measure-native-memory.sh`.
- That budget measures a hidden window. It cannot be compared with a visible one, whose frame surfaces alone are 69 MB at this size.

## 2. OpenCode (Rune) and OpenMausBot in the comparison

| | OpenCode (Rune) | OpenMausBot | Perch |
| --- | --- | --- | --- |
| What | OpenCode Desktop rewritten in Rust on Anomaly's own GPU UI engine (Metal, DX12, Vulkan, WebGPU; also runs in a browser) | A chat app where each bot is a local Claude or Codex agent with a personality, a model, connected apps and its own cloud computer or VM | A terminal-led workspace that runs your real agent CLIs beside files, review and preview |
| Status | Dev builds announced 2026-11-27; repo from 2026-11-04; commit `b4d1f0b` today | v0.1.148 (2026-11-07, secondary source); about 28.9k stars (search snapshot, unverified) | Unreleased, 0.0.1 |
| Licence | MIT | Apache-2.0, except `enterprise/` (source-available) | GPL-3.0-only |
| Agent | OpenCode's own agent through OpenCode servers, several servers in one Home; no Claude Code or Codex CLI support found | Claude or Codex driven through ACP adapters (its tests are named `acp-*`) | The real Claude Code, Codex, Pi and OMP TUIs in PTYs; Chat is a view over the same PTY |
| Terminal | libghostty-vt tabs over OpenCode's PTY WebSockets | Not central | libghostty-vt in perchd, the core and the native view |
| Notable | Lazily-downloaded CEF browser, Office previews, voice dictation, generative UI, Luau plugins that hot-reload, "10-100× faster and lighter" claim, no automated tests | Bots as contacts, approvals, connectors, team sharing, phone relay | Durable daemon, cross-provider sub-sessions, Projects memory, bots, phone without an account, screens as mods |

herdr-app now uses the same stack as Perch's native client: GPUI 0.3.8, gpui-kit, QuickJS and libghostty-vt (`herdr-app/Cargo.toml`). Perch's native client follows herdr.

## 3. Is Perch "another Orca"? The benefits worth claiming

On features, the overlap is large and Orca has more. These are the differences a person can feel; each needs to be shown, not stated.

### Real today
1. **Your own CLI, unmodified, on your own login.**
   - Chat in Perch is a view over the same terminal. Orca's Chat and T3 drive Claude through the Agent SDK, and Rune runs only OpenCode's agent.
   - Every hook, plugin, skill and new CLI feature works on day one, and Perch never touches credentials.
2. **Work survives the app.** perchd owns the processes, and Perch never treats an unknown state as an exit or relaunches anything on a guess. Overnight runs, app crashes and updates lose nothing.
   - The daemon must stop hoarding dead terminals (1a) before this reads as a benefit rather than a cost.
3. **Several providers on one task.** A Claude lead can start Codex or Pi sub-sessions through the `perch` CLI, with receipts. Projects carry instructions, memory and search across providers.
   - Vendor apps do this only for their own agent.
4. **Bots are ordinary sessions.** A Telegram, Slack, GitHub or Linear message becomes a job you can watch and take over in a terminal, with approvals and an outbox.
   - OpenMausBot's bots are chat contacts (the bots audit compares Orca's).
5. **A phone with no account.** An end-to-end sealed relay you deploy, or LAN or Tailscale, and the phone shows the desktop's tabs.
6. **The UI is editable by agents.** Every screen is a hot-swappable mod, from the same source on the web, native and phone.

### Worth building, because only Perch's architecture makes them cheap
1. **Make "light" true and publish it.** Fix 1a-1c, then publish a measured benchmark (10 agents for an hour: footprint, CPU, battery) against Orca, Rune and herdr, as Rune does with its launch bench. Today the claim would be false.
2. **Prove terminal fidelity.** perchd repaints a TUI exactly after a restart. A conformance suite that replays real sessions (Claude, Codex, vim, htop) and compares perchd's screen with Ghostty's makes "your TUI looks the same after a crash" a checked claim.
   - xterm.js apps cannot make that claim.
3. **Rewind for any provider.** perchd has every byte, and the core keeps each turn's changed files (`agent_change_snapshots`). "Restore the files to before this turn" and a replayable timeline would work for Codex, Pi and OMP, not only Claude.
4. **Quota-aware suggestions.** Perch already reads Claude and Codex plan usage, so `perch suggest` could name the provider with room left. That is a suggestion, not a scheduler, so it fits the decisions.
5. **Move a live session to another device or computer.** Hand over the same process, not a new conversation. The input and size leases already do this for the phone.

## 4. Open-source components: verification status

Two audits run as Perch sub-sessions:
- libghostty-vt against Rune and herdr: `audit-261130-0211-ghostty-vt-vs-rune-herdr.md`
- bots against Orca and OpenMausBot: `audit-261130-0211-bots-vs-orca-openmausbot.md`

Both audits ran as Perch sub-sessions and left probes uncommitted in their own worktrees.

**libghostty-vt** ([audit](audit-261130-0211-ghostty-vt-vs-rune-herdr.md)).
- **Overall:** sound. Every handle is freed once, replies to terminal queries come from one view only, and a replay never re-answers old queries. Perch is better than both references there.
- **Confirmed bug:** grapheme clustering (mode 2027) is set with `OPT_MODE` instead of `OPT_MODE_DEFAULT`, so a full reset (`ESC c`, `reset`) turns it off. herdr and Rune use the default. Fixed on 2026-11-30 in `38d3c5b1`.
- **Confirmed bug:** OSC 8 links are lost on every repaint, because of a formatter bug at the `291fd05` pin that upstream fixed in `510b253db`.
- **Risk:** the snapshot encoder at the pin can write past its buffer (fixed upstream in `8f78fe4c1`). It was not reproduced on arm64.
- **Pin:** the other missing fixes cherry-pick cleanly. A full bump needs Zig 0.17.
- **Costs:**
  - The line cap slows parsing by about 25% at 80 columns.
  - Three full emulators per terminal take about 34 MiB when busy.
  - A repaint holds the session lock for 32-36 ms.

**Bots** ([audit](audit-261130-0211-bots-vs-orca-openmausbot.md)).
- **Overall:** delivery and safety hold. All 227 bot tests pass, and no message is lost or repeated.
- Neither reference talks to the services directly: Orca and OpenMausBot relay through their own clouds.
- **Bugs (1, 2, 3 and 7 are proven by tests):**
  1. Every stranger gets a refusal. On GitHub these are public comments, and they can spend the rate limit the bot's reads need.
  2. A stopped bot keeps polling and queueing.
  3. Slack replies are not escaped, so `<!channel>` in a reply pings a whole channel. Fixed on 2026-11-30 in `3198d0ef`.
  4. Telegram short-polls every 2 s.
  5. Slack re-reads 24 hours after every reconnect.
  6. The Linear poll may be costly (not verified).
  7. A missed schedule runs up to 9 days late.
  8. The bot tables are never pruned.
- **Worth taking:** an Allow action on the refusal row, Slack thread follow-ups, and a missed-run window.

## Unresolved questions

- No reconcile runs at startup, so an orphan left by a crash between the stop and the remove stays until it is removed by hand. Is that rare enough to leave?
- Which memory target counts: footprint with a visible window (what Activity Monitor shows), or the hidden-window budget the scripts measure?
