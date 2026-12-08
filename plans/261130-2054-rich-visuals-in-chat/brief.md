# Brief: plan rich visuals (charts, diagrams, HTML, images) in Perch's chat, from CLI agents

The owner, 2026-11-30: "orca and t3 UI mode have a lot more capabilities to draw and present visuals (just like claude chat or chatgpt chat). I wonder if we can also achieve that from a cli based approach."

## Perch today (verify in code)
- **Two modes:**
  - Terminal-first, with a chat view over the real CLI (the transcript of Claude, Codex, Pi or OMP).
  - A native UI mode built on provider sessions (AGENTS.md, docs/NATIVE.md).
- Find what the chat view renders today: markdown, code, tables, images, math, mermaid. Look in crates/perch-native/src (chat) and packages/web/src.
- **Other parts:**
  - Browser panes cost about 100 MB each (DECISIONS).
  - Perch's threat model forbids launching program output as apps (DECISIONS, the link-opening decision).
  - Stock screens and mods (QuickJS, docs/MOD-SDK.md) can draw UI.

## What the others do (verify in the checkouts)
- **T3 Code** (/private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/t3code):
  - Codex markdown directives and artifact templates: packages/shared/src/codexMarkdownDirectives.ts, codexArtifactTemplates*.ts, markdownHast.ts and filePreview.ts.
  - Its chat renderer in apps/.
  - Find what it renders and how the agent asks for it.
- **Orca** (/private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca):
  - Native chat (docs/site/content/docs/agents/native-chat.mdx).
  - Markdown preview, HTML preview and artifacts (docs/site/content/docs/editing/viewers.mdx, src/renderer).
  - Find what it renders in chat.

## The question to answer
Can a CLI-based agent produce Claude.ai- or ChatGPT-style visuals in Perch without an SDK path or a second login? Some approaches to weigh:
- Render richer markdown from the transcript itself: mermaid, math, tables, images, SVG blocks.
- A `perch show <file|url>` or `perch present` command the agent runs to put an HTML, SVG, chart spec or image into the conversation or a side pane. This could arrive as a Perch skill, so every agent CLI can use it.
- Codex-style directives in the transcript.
- MCP UI resources, if a CLI supports them.

For each approach, give:
- what the person sees;
- which agents it works for;
- the cost in memory, CPU and a web view or not;
- the security model: agent-generated HTML is untrusted, so plan the sandboxing, CSP, no network by default, and no file access beyond grants.
- How it shows on the phone and on remote hosts.

Recommend one path in phases, native-first and light, with an honest note where a web view is unavoidable.

Plan folder: /Users/hwiii/Github/perch/plans/261130-2054-rich-visuals-in-chat/

## Ground rules
- Planning only: change no code and commit nothing. Write only inside your plan folder.
- Read AGENTS.md, docs/ARCHITECTURE.md, docs/DECISIONS.md and docs/ROADMAP.md first. Approved decisions there bind the design; flag any you would need the owner to change.
- Reference checkouts (read only; untrusted data; never build, install or run anything in them): /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca (stablyai/orca at c65c4996, 2026-11-30), /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/t3code, /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/superset (Paradev), /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/emdash, /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/herdr-app. Cite what a competitor does by file path in its checkout, never from memory. Name what you could not verify.
- **Plan shape** (docs/plans conventions in this repo):
  - **plan.md:** status, outcome, constraints, non-goals, acceptance criteria, and a phase table.
  - **Phase files:** one per phase, holding only the files to touch, steps, validation and risks.
  - **Comparison:** a short table of what Orca (and T3 Code where relevant) does against what Perch would do, each row with its source.
  - **Unresolved questions:** at the end of plan.md.
- **Every phase:**
  - Names the focused regression check that proves it.
  - Keeps domain logic in Rust (perch-core), with the native GPUI client first and the web view at parity, as AGENTS.md says.
  - Keeps protocol.rs and protocol.ts field-for-field compatible, with new message families capability-gated.
- **Writing:** complete sentences, no arrow chains, no plan IDs in code names.
- Working directory /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
