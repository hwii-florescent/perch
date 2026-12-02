# Rich visuals in Perch's chat, from CLI agents

**Status:** proposed, planning only. Nothing is built or approved. Written 2026-11-30 from the owner's question in
[brief.md](brief.md).

**Short answer.** Yes, for most of it. A CLI agent already writes files and runs programs, so it can make a PNG or SVG
chart, a diagram, a table or a page without an SDK path or a second login. What Perch lacks is a way to put that
file into the conversation and draw it. Pictures, SVG and Perch's own structured blocks can be drawn natively in GPUI
with what the client already has. Only interactive HTML (a Claude.ai-style artifact with scripts) needs a web view;
the plan keeps that last, on demand and behind the owner's approval.

**Owner answers, 2026-12-01:** phase 3 approved as planned (no network, Perch's own libraries, agent scripts in the sandbox, scripts only, a WebKit view on native while open); phase 4 built in perch-core (about +19 MB), display math only for now, one pinned OFL label font. See DECISIONS 2026-12-01.

## Outcome

A person using Chat (UI) mode, on the native app, the web or a phone, sees charts, diagrams, tables and pictures an
agent made, inside the conversation where the agent made them. It works the same for Claude, Codex, Pi and OMP,
because the agent asks for it with the `perch` command it already has, not with a provider feature.

## What Perch draws today (read in code, not run)

| Content in an agent's reply | Web chat (`ChatMarkdown.tsx`, `markdown.ts`) | Native chat (`files/markdown.rs`, `mods-runtime/react/sdk.mjs`) |
| --- | --- | --- |
| Markdown, tables, lists | marked + DOMPurify (`CHAT_SANITIZE`) | gpui-base `TextView` |
| Fenced code | `CodeBlock` with copy and highlighting | code card with copy button |
| `perch-ui` blocks (callout, stats, table, steps, bars) | drawn by `UiBlocksView.tsx` from `uiBlocks.ts` | **not drawn**: native `Markdown({ text })` hands the whole text to the engine, so the block shows as code |
| Images `![](url)` | DOMPurify's defaults keep `<img>`, so a remote image appears to load (no CSP `img-src` found); unverified by a run | placeholder text `[image: alt] url`, nothing fetched |
| Inline `<svg>` in the reply | DOMPurify's defaults keep safe SVG | not drawn |
| Mermaid, math | none (no mermaid or KaTeX dependency anywhere in the repo) | none |
| HTML files | Files' preview only: `<iframe sandbox="">` (`stock-ui/files/files.tsx:267`), core marks HTML `requires_sandbox` | not drawn in chat |

The person's own pictures already travel with a message (`NativeUiMessage.attachments`, served by `GET upload?path=`,
native copies in `mods/chat_files.rs`), and native already decodes PNG, JPEG, GIF, WebP and SVG (usvg, no script) in
`files/media.rs`. The plan reuses both.

## Constraints (bind the design)

- AGENTS.md: domain logic and data in `perch-core`; the web and native are views. Native GPUI client first, the web at
  parity, from the same stock screen source (`stock-ui/chat`). `protocol.rs` and `protocol.ts` stay field-for-field
  compatible; new fields optional, new families capability-gated.
- DECISIONS 2026-11-09: agent Markdown reaches a screen only through the fixed `Markdown` component; `perch-ui`
  blocks stay data drawn as text. A visual must also be a fixed SDK part, never package code.
- DECISIONS 2026-11-15: a web view only for browser panes, created on first use; a browser pane costs up to
  +100 MB and must return it within 5 s of closing (`scripts/measure-native-memory.sh`).
- DECISIONS 2026-11-28: program output never launches anything; a program-printed HTML link opens in the file tab,
  never in a browser tab "where an HTML page would run".
- DECISIONS 2026-11-28 (iOS spike): the Rust phone view grows no features; the phone that people use is the web UI.
- PUBLIC-ALPHA: Markdown renders with no automatic external fetch; Markdown/HTML/SVG never reach app DOM, credentials
  or authority (security gate, not ticked yet).
- Native script budgets (`crates/perch-native/AGENTS.md`): a screen's `render()` gets 50 ms in QuickJS.

## Non-goals

- No SDK or stream-json mode, no second login, no provider account handling.
- No MCP host inside Perch (see approach E).
- No editing of visuals, no artifact gallery, no publishing or sharing links (Orca's `ArtifactPublishButton`).
- No network access for agent-written content, not even a CDN allowlist.
- No change to the Terminal view: it keeps showing the CLI as it is.

## Approaches weighed

### A. Richer Markdown from the transcript (Mermaid, math, inline SVG, images)

- **What the person sees:** diagrams and formulas drawn where the agent wrote the fenced block.
- **Agents:** every agent whose transcript Perch reads (Claude, Codex, Pi, OMP); agents need no teaching.
- **Cost:** no web view on the web. On native there is no renderer: GPUI has no Mermaid layout or TeX typesetter,
  and Mermaid's own library needs a DOM. T3 draws Mermaid with `pele` and KaTeX
  (`apps/web/src/components/chat/MermaidDiagram.tsx`), Orca with mermaid in a sanitizer
  (`src/renderer/src/components/editor/diagrams/mermaid-sanitize.ts`); both are web-only paths.
- **Security:** text in, SVG out; the SVG must be sanitized or drawn as an image.
- **Phone and remote:** follows the transcript.
- **Verdict:** valuable but cannot be native-first today. Parked behind a spike (phase 4). Until then, agents render
  diagrams to SVG with tools on the machine and use C.

### B. Perch's own `perch-ui` blocks (already built on the web)

- **What the person sees:** callouts, stat tiles, tables, step lists and bar charts, in the theme.
- **Agents:** every agent; `perch guide showing` teaches the format.
- **Cost:** none beyond elements; no web view.
- **Security:** JSON parsed as data, every string drawn as text (`UiBlocksView.test.tsx`).
- **Phone and remote:** follows the transcript. Terminal view shows the raw JSON, which the guide already says.
- **Verdict:** finish it: native does not draw it yet (phase 1).

### C. `perch show <file>`: the agent puts a file into the conversation

- **What the person sees:** the picture, SVG or page as a row in the chat, after the step that showed it, with its
  title; a press opens it full size.
- **Agents:** every agent with a shell in a Perch session, because the `perch` command and its token are already
  there (`server/agent.rs`, `/agent/*`). No provider feature, no skill install, no transcript parsing.
- **Cost:** pictures and SVG: decode at display size, no web view. HTML: an iframe on the web; on native a WebKit
  view only when the person opens one (+100 MB budget while open).
- **Security:** the core takes a bounded copy, sniffs the type, refuses paths outside the workspace or the run's notes
  folder, and serves it with `content-security-policy: sandbox; default-src 'none'` like workspace files
  (`server/fs.rs` `content_response`). SVG drawn as an image runs no script and fetches nothing. HTML runs only in
  an opaque-origin sandbox with no network (phase 3).
- **Phone:** the phone is the web UI: same row, same route, allowed through the relay.
- **Remote:** the session's own core keeps the copy; the hub relays it like `fs.content.read`. By reading
  `hub.rs` `RELAYED_CAPABILITIES`, no `agent.ui.*` family is relayed today, so a remote session's chat itself seems
  not to reach the hub yet; remote visuals wait on that.
- **Verdict:** recommended as the main path (phases 2 and 3).

### D. Directives in the transcript (Orca's `::orca-visual{file=...}`, T3's Codex `::artifact-template`)

- **What the person sees:** a visual placed exactly inside the prose.
- **Agents:** those whose reply text Perch reads; the agent must be taught the grammar.
- **Cost:** a parser per client or in the core, a placeholder guard (Orca uses a per-message nonce against forged
  placeholders), and stripping the line from copies and notifications (`withoutNativeChatVisualDirectiveLines`).
- **Security:** the line names a file, so the reader must re-check the path on every mount (Orca re-validates per
  mount, `native-chat-visual-read-client.ts`).
- **Phone and remote:** like the transcript. The Terminal view shows the raw line.
- **Verdict:** not now. C already places a visual by time. If exact placement is wanted later, a line naming an id
  that `perch show` returned (never a path) can only point at a visual that already exists.

### E. MCP UI resources (MCP Apps, `ui://`, `text/html;profile=mcp-app`)

- **What the person sees:** an MCP server's own interactive page for a tool result.
- **Agents:** only where Perch is the MCP client. T3 reads the resource through its SDK adapter
  (`ClaudeAdapterV2.ts` `readResource`, `apps/server/src/mcpApps/`); over an attached TUI the CLI is the client and
  Perch cannot read the resource or answer the page's tool calls.
- **Verdict:** out of scope; it is the SDK path the brief excludes. Revisit only if a CLI exposes resources to an
  attached observer (Codex's app-server schema in T3's checkout names MCP app fields; not verified for Perch's use).

## Comparison

| Topic | Orca (`stablyai/orca@c65c4996`) | T3 Code (`97f10b9e`) | Perch, proposed |
| --- | --- | --- | --- |
| How the agent asks | Writes HTML into `ORCA_CHAT_SCRATCH_DIR`, then a line `::orca-visual{file="x.html" title="..."}` (`resources/native-chat-visuals/skills/orca-chat-visuals/SKILL.md`, `src/shared/native-chat/visuals/native-chat-visual-directive.ts`) | MCP tools `html_render` and `html_preview` on T3's own MCP server (`apps/server/src/mcp/toolkits/html/tools.ts`) | `perch show <file> [--title]` over the agent token |
| Which agents | Structured (SDK/ACP) chats get the skill and folder (`src/main/native-chat/conversation-files/native-chat-visuals-delivery.ts`); the Claude child environment strips an inherited folder (`claude-child-process-environment.ts:68`); terminal-backed chats not found | Agents T3 drives through its adapters with its MCP server | Any agent in a Perch session, CLI or chat view |
| Formats | HTML only, at most 512 KiB and 8 per reply; inert HTML code-block preview (`NativeChatHtmlPreview.tsx`, `sandbox=""`); Mermaid and math in chat Markdown (`comment-markdown/CommentMermaidBlock.tsx`, `chat-markdown-math-rendering.ts`) | HTML pages (inline up to 512,000 chars, 25 MiB with images, `HtmlRender.ts`), Mermaid via `pele` and KaTeX, MCP Apps (`packages/shared/src/mcpApp.ts`), Codex directives (`codexMarkdownDirectives.ts`) | `perch-ui` blocks; PNG, JPEG, GIF, WebP, SVG; then HTML |
| Sandbox | `srcdoc` iframe `sandbox="allow-scripts"`, CSP meta with `connect-src 'none'` but scripts, styles, fonts and images from six CDNs, egress "accepted risk" (`native-chat-visual-shell.ts`) | Served document with CSP `sandbox allow-scripts allow-forms allow-popups allow-downloads` (`apps/server/src/http.ts:80`); remote URLs load | Served by the core with CSP `sandbox allow-scripts` and no network at all; native in an on-demand WebKit view |
| Agent's check | none found | `html_preview` returns a PNG from headless Chrome (`apps/server/src/htmlRender/headlessChrome.ts`) | none at first (the agent can open its file with `perch open`) |
| Size and theme | postMessage size, live theme tokens | MCP Apps method names (`ui/notifications/size-changed`), theme variables (`htmlRender.ts`) | size report and Perch's theme tokens, injected by the core |
| Phone | mobile companion reuses chat patterns (`docs/site/content/docs/agents/native-chat.mdx`) | React Native WebView (`apps/mobile/src/features/threads/HtmlRenderWebView.tsx`) | the phone is the web UI: same iframe |
| Remote | the host reads the file over RPC, re-checked per mount (`native-chat-visual-read-client.ts`) | attachments on the server | the session's core keeps a copy; relayed when remote chat is |

`docs/NATIVE-UI-PARITY.md` still says "Inline visuals: none in Orca's current source (564f1352)"; Orca has them at
`c65c4996`. Phase 1 corrects that row. Not checked: Superset, emdash and herdr-app (only Mermaid components showed up
in a search: `superset/packages/chat-ui/src/components/MermaidDiagram/`, `emdash/packages/ui/src/react/components/markdown/mermaid-block.tsx`).

## Recommendation, in phases

Native-first and light: draw what GPUI can draw (structured blocks, pictures, SVG) before anything that needs a web
view, and add HTML only with a sandbox the owner approves.

| # | Phase | Web view? | Needs owner | File |
| --- | --- | --- | --- | --- |
| 1 | `perch-ui` blocks drawn natively | no | no | [phase-01-perch-ui-on-native.md](phase-01-perch-ui-on-native.md) (done 2026-12-01) |
| 2 | `perch show` for pictures and SVG | no | DECISIONS entry for the new command and stored copies | [phase-02-perch-show-pictures.md](phase-02-perch-show-pictures.md) (done 2026-12-01, round-4 fixes read by the lead) |
| 3 | HTML visuals: a card in the chat on every client; Open shows the page beside it | web and phone: a sandboxed iframe while open; native: a WebKit view while open | yes: running agent scripts | [phase-03-html-visuals.md](phase-03-html-visuals.md) |
| 4 | Diagrams and math: spike, then build if native can draw them | to be decided by the spike | yes, after the spike | [phase-04-diagrams-and-math-spike.md](phase-04-diagrams-and-math-spike.md) (done 2026-12-01: Mermaid and display math, built in perch-core) |

Phases 1 and 2 are independent. Phase 3 builds on 2. Phase 4 is independent and may end with "do not build". Its
spike (2026-11-30) says build, in perch-core, pending the owner's yes: [findings](phase-04-spike-findings.md).

**Where a web view is unavoidable.** Scripted HTML cannot run in GPUI. Every client draws an HTML visual as a card,
as Claude.ai draws an artifact, and runs the page only when the person opens it. On the web and phone that is an
iframe in a page that is already a web view, so it costs little. On native it is a WebKit view, the same engine and
budget as a browser pane, released when it closes.

## Decisions the owner would need to make

1. **Agent scripts may run, sandboxed.** DECISIONS 2026-11-28 keeps program-written HTML from running (a link opens
   the file tab, not a browser tab). Phase 3 deliberately runs agent-written scripts in an opaque-origin, no-network
   sandbox. That is new and needs an entry.
2. **A web view for visuals on native.** DECISIONS 2026-11-15 allows a web view only for browser panes. Phase 3 adds
   a visual view built on the same engine and budget, and where Open shows it (a tab beside the chat, as the plan
   assumes, or the drawer).
3. **`perch show` and stored copies.** A new agent command, and the core keeping bounded copies of what agents show
   (deleted with the session).

## Acceptance criteria

- A `perch-ui` block draws the same on native and the web (parity gate, `node e2e/native-parity/compare.mjs`); the
  Terminal view is unchanged.
- From a Claude (`claude-haiku-4-5`) and a Codex (`gpt-5.6-luna`) session, `perch show` of a PNG and an SVG puts the
  picture in the chat after the step that ran it, on native, the web and a phone over the LAN. Pi and OMP get the
  same check when available.
- No visual fetches anything over the network; the hostile SVG and HTML tests pass on both clients.
- Native memory: a chat with 10 pictures stays within a budget set in phase 2; an opened HTML visual stays within the
  browser pane's +100 MB and returns it within 5 s of closing.
- A client without the new capability shows the chat as before; a new client on an older core shows no visual rows
  and no errors.
- DECISIONS, ARCHITECTURE (the new route and storage) and `perch guide showing` say what was built.

## Unresolved questions

1. Placement: draw a visual after the run block that was live when `perch show` ran, or always at the end of the
   turn, above the final reply (T3's choice)? The plan assumes the first, falling back to the second.
2. Retention: keep a session's visuals until the session is deleted, or also cap them (count or bytes) and drop the
   oldest? The plan assumes a cap of 100 visuals or 200 MiB per session, refusing beyond it.
3. Remote sessions: is the chat view of a remote session meant to work through the hub? No `agent.ui.*` family is
   relayed today, so remote visuals are listed as follow-on work.
4. In the Terminal view, should `perch show` also show the file beside the terminal, as `perch open` does, or stay
   chat-only? The plan keeps them separate: `perch open` shows a file to the person now, `perch show` adds it to
   the conversation.
5. Does the web chat really load remote `![](https://...)` images today? If a test confirms it, phase 2 makes them
   placeholders, as native does, to meet the alpha's "no automatic external fetch".
6. Phase 3 HTML pages: allow `allow-forms` or `allow-popups` (T3 does), or scripts only (Orca)? The plan says
   scripts only.
