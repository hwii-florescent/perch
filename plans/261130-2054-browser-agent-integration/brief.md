# Brief: plan Perch's browser integration, at least on par with Orca and better where Perch can be

The owner, 2026-11-30: "I would want perch browser integration to be at least on par with orca if not better." Today Perch's browser tab is a viewer that agents cannot see or use.

## What Perch has
- WebKit browser panes and drawer pages: crates/perch-native/src/browser, and the web view's browser tab in packages/web/src.
- **Context Bridge** (docs/CONTEXT-BRIDGE.md) sends an editor selection, a file, a diff or terminal output to an agent:
  - by explicit send only;
  - direct send for Claude only; other agents get Copy context.
  It has no browser source.
- `perch mod dom/shot/do` (crates/perchd/src/agent_cli.rs) lets an agent read and drive Perch's own UI, not web pages. Its shape may be reusable for agent browser verbs.
- docs/BROWSER-INTEGRATION.md is an unstarted plan for passkeys, popups and other browser features. Fold it in or sequence beside it.
- Remote hosts: a workspace can live on an SSH host running perch-core.

## What Orca has (verify each in /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca)
- **Design Mode** (docs/site/content/docs/browser/design-mode.mdx): click an element and its HTML, computed CSS, a cropped screenshot and the source file and line (from a source map) go into the agent chat.
- **Agent-scriptable browser:** `orca snapshot`, `orca click`, `orca fill` and more act on the same tabs the person sees (docs/site/content/docs/browser/overview.mdx, src/cli/specs, src/cli/skills/bundled-skill-guides.ts).
- **Browser identities and profiles:** clean or native, logged-in cookie jars (profiles.mdx, `orca browser identity`).
- **Link routing** between the Orca browser and the system browser; SSH-host browsing; sandboxed local HTML preview with folder grants (editing/viewers.mdx).
- Find anything else, such as console and network capture, downloads, emulation or the recipes in docs/site/content/docs/recipes.

## Outcome to plan
- Parity with each Orca capability that fits Perch's threat model.
- Where Perch can be better, for example:
  - every agent CLI, not just one;
  - remote hosts;
  - several annotations at once, with drawing on the screenshot;
  - an accessibility-tree snapshot with stable element refs;
  - console and network output for agents;
  - phone visibility.
- **Security, which is not optional:**
  - Page content is untrusted (prompt injection), so it must be labelled as such when it reaches an agent.
  - Cookies and credentials must never reach an agent.
  - An agent's browser actions need the person's consent model (decide which actions need a confirm).
  - Context Bridge's explicit-send rule stays.
- **Memory:** each browser pane costs about 100 MB (DECISIONS), and Perch's launch claim is "Light". Keep agent browsing from opening hidden panes the person cannot see, unless the plan justifies it.

Plan folder: /Users/hwiii/Github/perch/plans/261130-2054-browser-agent-integration/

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
