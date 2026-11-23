# Phantom "New session" tabs, and a lighter stack look

Own worktree/branch nm/stack-polish from main (b9f70e22 or newer). Read AGENTS.md, crates/perch-native/AGENTS.md,
docs/DECISIONS.md ("One order", stacks, quiet UI rules, 2026-11-16 "no fill at rest"), docs/UI-UX-DIRECTION.md,
task-4b-one-order.md in this folder. Never take focus, never touch the installed app, never push. Commit messages carry no
Co-Authored-By or Claude-Session lines.

## 1. Bug: phantom tabs (assets/phantom-new-session-tabs.png, installed app after the 00:20 rebuild)
The lead workspace's strip shows Leader, then four "New session" tabs with a "?" provider icon, then Terminal. The lead has
four sub-sessions that were spawned with --worktree BEFORE the fix, so their sessions live in their own worktree
workspaces (the sidebar shows them there). Likely: the core's placement put their ids after the lead in the chat order or
the shared strip, and the strip (web followSessions in packages/web/src/sidebarOrder.ts, native Tabs::follow in
crates/perch-native/src/tabs.rs) draws ids it cannot resolve to a session of this workspace as unknown tabs. Prove it, fix it
at the shared rule: a strip only draws sessions that belong to its workspace and that the client knows; an unresolved id keeps
its place silently (it may resolve later) but draws nothing; never invent a "New session" tab. Check both clients.
Test: web unit + native window test with a sub-session whose session is in another workspace.

## 2. Stack look: owner says the current stack "isn't easy to detect, and doesn't feel light/clean enough for Perch"
Keep the behaviour (task-4b: fold/open, moves as one, members reorder inside, fold follows the sidebar). Redesign only the
look, quiet and light like the rest of Perch (no fills at rest, hairlines, muted text, the accent used sparingly). Produce
three distinct variants as real renders of the stock tab strip (web stock-ui in headless Chromium at the desktop size, with a
lead + 3 sub-sessions folded and open, beside ordinary tabs, focused member and unfocused), saved as PNGs in
assets/stack-variant-{a,b,c}-*.png, plus one sentence each on how a person spots a stack at a glance. Ideas to consider:
a thin underline or bracket under the members; the lead's tab carrying a small count; members slightly narrower with a
shared hairline; a tiny stacked-cards glyph instead of the provider icon when folded. Do not ship a variant: report the PNG
paths and wait for the owner's pick (perch report), then implement the chosen one in stock-ui, regenerate native mods,
and add a test that a stack's members are visibly marked.
Report via perch report: phantom-tab cause (file:line) and fix commits, then the variants. Status.
