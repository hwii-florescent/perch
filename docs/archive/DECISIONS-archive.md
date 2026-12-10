# Decisions archive

Entries moved out of [DECISIONS](../DECISIONS.md) on 2026-12-10 because a later entry replaced them, the owner
withdrew them, or they were proposals the owner never approved. The text of each entry is unchanged; newest first.
Nothing here is current: where an entry and DECISIONS disagree, DECISIONS wins.

| Entry | Why it is here |
|---|---|
| 2026-11-08 — Sidebar: Projects above Sessions, like Herdr's Spaces and Agents | Superseded by the one-tree sidebar entry of the same day (the entry itself says so). |
| 2026-11-08 — Answering a suggested task from the terminal | A proposal the owner never approved. |
| 2026-11-05 — Real desktop apps as a switchable view: withdrawn | Withdrawn by the owner. |
| 2026-10-28 — Perch Relay: reach a phone without Tailscale | Superseded by 2026-11-02, "Three ways to reach a phone; the relay is one you deploy". |
| 2026-10-27 — Browser continuity, tab identity and address suggestions | Proposed, never approved; the everyday-browser entries of 2026-12-01 settled the browser instead. |

## 2026-11-08 — Sidebar: Projects above Sessions, like Herdr's Spaces and Agents (owner) — superseded above

Amends 2026-11-03 "By status replaces Needs You" and the Organize menu (D6/D6a). Learned from Herdr
(Spaces + Agents lists in one sidebar) and Orca (grouping and sorting kept apart); not a port.

- **Desktop shows two sections at once:** *Projects* (the project/workspace tree, stable order, favourites
  first) above *Sessions*, each scrolling alone. The Sessions header folds the section and, folded,
  says how many chats need you. Session rows stay session-level: a workspace is never moved into a
  status bucket, because a workspace can hold a blocked, a working and a finished chat at once.
- **Sessions arrangements** (Organize menu): **By status** (default; Needs you, Done, Working, Idle),
  **By workspace** (a header per workspace in the sidebar's project order, with count, fold, and the most
  urgent state when folded) and **In one list** (newest first, no drag). **Projects only** hides the
  section; it is the old saved value `project`, so existing choices keep meaning what they did.
- **Context where grouping drops it:** a By status row names its project, plus the workspace when the
  project has several; By workspace rows leave it to the header. A Needs you row keeps the core's
  reason and certainty.
- **Phone unchanged:** no room for both, so it shows the projects or the sessions, as before.
- **Not done:** an aggregate state on a workspace row beyond the session dots already there, a pin or
  priority sort of sessions, and workflow stages (Todo/In review) for workspaces.
- Not verified: WebKit, the desktop app window, a real phone. Verified: unit tests, and headless
  Chromium for sidebar.spec 2b/2c/2e/2f (the Needs you spec was not re-run: it drives real agent turns).

## 2026-11-08 — Answering a suggested task from the terminal (proposal, not approved)

A lead shown as its terminal has no chat, so its cards were invisible. Two additions, both to be
approved by the owner:

- **A quiet count** over a lead's terminal ("2 suggested tasks") that opens the same cards. Nothing
  appears when none waits.
- **`perch suggestions`, `perch start <id|all>`, `perch dismiss <id>`.** Only a person may start a
  task, but these run with the agent's token. Chosen: the core acts only if a client typed that exact
  line into the lead's own terminal in the last 2 minutes (in Claude or Pi as `!perch start <id>`), and
  the line is spent by use. An agent cannot type into its own PTY as a client. Rejected: a Y/N prompt on
  a TTY (an agent can allocate a PTY and answer it) and refusing agent tokens outright (then nothing
  could answer from the terminal). Residual: a person who types the line into the agent as an ordinary
  prompt lets the agent run it once; the person asked for exactly that.

## 2026-11-05 — Real desktop apps as a switchable view: withdrawn (owner)

The 2026-11-04 plan to move the ChatGPT/Codex and Claude desktop apps' windows over
Perch's (and the later glued-window variant) is dropped. The native UI mode above
covers the need inside Perch; the never-committed code was deleted. Do not rebuild
window-overlay or window-gluing features.

## 2026-10-28 — Perch Relay: reach a phone without Tailscale (superseded 2026-11-02)

**Problem.** A paired phone reaches the desktop directly: the same Wi-Fi or
Tailscale (`server/phone_access.rs`). Many campus, office and apartment networks
keep Wi-Fi clients apart, and Tailscale needs an install and sign-in on both
devices. T3 Code (T3 Connect) and Orca (Orca Relay) solve this with a hosted
service both sides dial out to, plus accounts and native apps.

**Proposal.** An optional relay, off by default, that only carries ciphertext.

- **Pairing.** Settings → Devices → "Reach from anywhere". The QR carries the
  relay URL, a random 128-bit rendezvous id, the desktop's X25519 public key and
  the existing one-time pairing code. Nothing about the pairing reaches the
  relay except the rendezvous id.
- **Transport.** Desktop and phone each open an outbound WSS to the relay; it
  joins the two sockets by rendezvous id and splices frames. Neither side
  accepts inbound connections, so client isolation and NAT stop mattering.
- **End-to-end encryption.** Noise `XX` (X25519, ChaCha20-Poly1305) inside the
  WSS. The phone pins the desktop key from the QR; the desktop records the
  phone's key with its device entry. The relay sees IPs, timing and sizes, never
  terminal bytes, files or tokens. Revoking a device (existing `device.revoke`)
  also forgets its key and drops its relay session.
- **No accounts in v1.** The desktop proves it owns a rendezvous id with a
  signature from its key; the relay stores only ids, public keys and limits.
- **Same semantics as a direct connection.** A relay drop is a disconnect:
  unknown runtime state, never exit; no queued keystrokes, no blind retries.
  Direct LAN/Tailscale is preferred whenever it answers.

**Where the phone's code comes from (the hard part).** A web page served by
the relay could be replaced with one that reads everything, which defeats the
encryption. That is why Orca and T3 ship native apps. Proposed instead: a tiny,
auditable bootstrap page on a static origin separate from the relay (a pinned
release on the project's site). Its service worker does the Noise handshake and
fetches the real UI bundle *from the desktop* through the tunnel, so the UI is
always the paired desktop's own version. The trusted surface is the bootstrap
(a few hundred lines), not the relay or the whole app. `ws.ts` gets a transport
shim, because a service worker cannot proxy WebSockets. A native app stays a
later option, not a prerequisite.

**Running it.**

- One open-source Rust binary, `perch-relay` (axum, in-memory state), that
  anyone can self-host; the desktop takes a relay URL setting.
- A project-run default instance (Cloudflare Workers + Durable Objects or one
  small VM). Limits: frame size, per-rendezvous bandwidth, idle timeout,
  connection rate per IP. Needs a privacy note (what metadata exists, retention:
  none beyond live sessions) and an owner for cost and abuse.

**Phases.** (1) `perch-relay` + Noise tunnel, tested with a self-hosted relay and
a phone that first loaded the UI over LAN/Tailscale; (2) bootstrap origin, so a
first pairing needs no direct path; (3) project-hosted default instance;
(4) Web Push for Needs You (iOS 16.4+ home-screen PWAs), if wanted.

**Alternatives considered.** Embedding Tailscale: `tailscale-rs` is official
Rust but an experimental preview with auth-key-only sign-in and no
Serve/Funnel/HTTPS; `libtailscale` (Go tsnet) adds a Go runtime to every build;
either way the phone still needs the Tailscale app. Tailscale Funnel / Cloudflare
Quick Tunnels: TLS ends at the provider and Perch's shells sit on a public URL
behind pairing alone. Native mobile app: largest scope, second codebase, store
review. Accounts (T3/Orca style): unnecessary when the QR already exchanges keys.

**Open questions.** Who runs and pays for the default instance; whether a relay
is compatible with "Hosted is frozen" (it is transport, not hosted chat);
whether phones on both direct and relay paths should switch automatically
(proposed: prefer direct, fall back to relay, show which in the header).

## 2026-10-27 — Browser continuity, tab identity and address suggestions (proposed, awaiting approval)

A browser tab or drawer page remembers the address it last showed, so a restart
reopens that page (fresh load: back/forward history, scroll and form state are
not kept). Its tab shows the page's own title and favicon (globe until known or
when the icon fails to load); the tab strip, not the webview, owns that text.
The favicon address is read from the page (`<link rel=icon>`, else
`/favicon.ico`) and loaded by the UI directly, so no third party sees the sites.

The address bar behaves like other browsers: focus selects the address; typing
or ↓ opens a list: the typed action first (go / search, exactly what Enter
did before) then history matches by prefix, frequency and recency (empty bar: recent pages); ↑/↓ choose,
Enter opens, Esc closes the list then restores the address; × removes an entry;
Settings → General → Browser clears history.

History is owned by the core (`browser_history` in its SQLite database, capability
`browser.history.v1`), like other browsers keep theirs: shared by every window and
phone of this core, kept across webview-storage resets, capped at 5000 pages. The
core validates and ranks it; the UI only asks. Only plain http(s) addresses are
stored, never fragments (they can carry tokens) or perch's own addresses (pairing
links). Query strings are kept, as other browsers do, so a token passed in one is
remembered too; every paired phone of this core can read the history. It stays on the local core: it is the user's, not a remote workspace's.
Without the capability (an older core) the bar simply has no suggestions. The
per-tab last address/title/icon stays in per-window storage, like open file tabs.

Search suggestions follow Firefox's composition and Vivaldi's consent. The list is
the typed action first (Firefox's "heuristic" row), up to 4 engine suggestions, then
3 history rows (all the room for history when suggestions are off or empty). Like
Vivaldi (and Brave) they are **off by default**, because everything typed, even if
it never becomes a search, is sent to the engine; Settings \u2192 Browser \u2192 Search
suggestions turns them on. The core asks the selected engine's OpenSearch suggestion
endpoint (capability `browser.suggest.v1`, via `curl` like `usage.rs`): no cookies,
referrer or account, 3 s, size-bounded, at most 4 lookups in flight, after a 150 ms
typing pause. Address-shaped input (a scheme, or one dotted word) is never sent.
Not done: Firefox's "previous searches" (clock) rows, tail suggestions and
per-engine suggest-URL editing. The dropdown hides the native page while open,
like menus and dialogs. Title/favicon reading is verified by the native probe
(`close_shortcut_probe`); the dropdown's look is unverified in a real window.
