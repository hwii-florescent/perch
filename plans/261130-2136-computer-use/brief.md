# Brief: plan computer use for Perch agents, at least on par with Orca

The owner, 2026-11-30: computer use is a goal. See docs/DECISIONS.md, the 2026-11-30 entry "Agents use the browser and the desktop". Agents should be able to operate desktop apps on the person's Mac for the person.

## What Perch has
- **Permissions:** crates/perchd/src/permissions.rs already checks and requests Accessibility and Screen Recording (`AXIsProcessTrusted`, `CGPreflightScreenCaptureAccess`).
- **Agent CLI:** `perch` with a per-session token (crates/perchd/src/agent_cli.rs, `perch guide`). `perch mod dom/shot/do` drives Perch's own UI.
- **Sibling plan:** the browser plan at plans/261130-2054-browser-agent-integration/ (verbs on element refs, a consent model, untrusted labelling, a host-owned consent card). Computer use must share its consent and labelling model, not invent a second one.
- **AGENTS.md:** ask the owner before anything takes focus on their computer (activating a window, posting keys, a foreground app). Computer use must make that a consent the person gives in the product, per run and per app, never a silent default.

## What Orca has (verify each in /private/tmp/claude-501/-Users-hwiii-Github-perch/7cd07f48-bb06-42fc-8a2a-4c2aa129c100/scratchpad/refs/orca; read only, never run)
- **orca-computer-use skill:** "desktop apps via accessibility trees and safe UI actions" (docs/site/content/docs/cli/computer-use.mdx, docs/site/content/docs/cli/skills.mdx, src/cli/computer/).
  - Find its verbs, how it targets apps and elements, what it refuses, how it handles focus and consent, and its permissions flow.
- Its iOS Simulator and Android emulator skills (orca-emulator, orca-emulator-android). Say whether they belong in this plan or a later one.

## Outcome to plan
- **`perch computer` verbs for every agent Perch launches.** For example:
  - list apps and windows;
  - read an app's accessibility tree as a snapshot with stable refs;
  - a window screenshot;
  - press, set value and type on element refs;
  - wait for a condition.
  Element refs come first. Coordinate clicks only if the plan justifies them.
- **Consent:**
  - Per run and per app, through the host-owned card the browser plan proposes.
  - A visible "agent is using <app>" indicator with Stop.
  - Hard refusals: password fields, Keychain, System Settings security panes, and Perch itself, unless the plan argues otherwise.
- **Focus:** find what macOS allows without stealing focus. AX actions often work on background apps; key events usually need focus. Spike before promising.
- **Untrusted content:** text read from other apps is untrusted, so label it as the browser plan does.
- **Memory and CPU:** no idle cost when no agent uses it.

## Ground rules
- Planning only: change no code and commit nothing. Write only inside /Users/hwiii/Github/perch/plans/261130-2136-computer-use/.
- Read AGENTS.md, docs/ARCHITECTURE.md, docs/DECISIONS.md, docs/ROADMAP.md and the browser plan first.
- Cite competitors by file path; name what you could not verify.
- **Plan shape:**
  - plan.md: status, outcome, constraints, non-goals, acceptance criteria, a phase table, and unresolved questions at the end.
  - Phase files: the files to touch, steps, validation and risks, each phase with a focused regression check.
  - comparison.md: Orca's rows against Perch's, each with its source.
- **Code ownership:** domain logic in Rust (perch-core / perchd), the native client first, protocol.rs and protocol.ts compatible, and new message families capability-gated.
- Write complete sentences.
- Working directory /Users/hwiii/Github/perch. Timezone America/New_York, language en-US.

End with:
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
