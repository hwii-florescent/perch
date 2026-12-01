# Phase 2: Setup controls in the native and web clients

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (round 1, REQUEST_CHANGES, fixed) and Claude code-review at high effort (rounds 2 and 3; round 3 REQUEST_CHANGES, fixed in 09bea4c2 and read by the lead), 2026-12-01. Merged in 5a359db5.

The worktree screen (`stock:worktree`) is one stock screen for the native client and the web, so the controls are
written once in React and reach the native client through its host module. Check the native app first, then the web.

## Files to touch

- `packages/web/src/stock-ui/worktree/main.tsx`:
  - In the create form, when the core advertises `project.setup.v1` and the Project has a setup command: a checkbox
    "Run setup in the new worktree", ticked by default, with the command and the new checkout's folder written out.
    Create sends `runSetup` with that text only when it is ticked.
  - A "Setup command…" view, opened from the Project's worktree menu (question 5): a one-line command field and a
    switch "Also for worktrees agents create", off by default, with a sentence saying the command runs in a new
    terminal in each new checkout and is never read from the repository.
  - The finished row names the setup terminal (opens it) or the skip reason.
- `packages/web/src/perch-sdk.d.ts`: `WorktreeScreenProps` gains the Project's `worktreeSetup` and a `saveSetup`
  action.
- `packages/web/src/runs.ts`: `saveProjectSetup`, written like `saveProjectCommands` (capability check, request id,
  timeout, the core's answer).
- `crates/perch-native/src/mods/perch.rs`: the same props and action in the `@perch/sdk` host module.
- `crates/perch-native/src/client.rs`: the `project.setup` frame and the new optional fields.
- Re-export the stock screen with `scripts/export-stock-ui.mjs`; never fork it under `mods/`.
- `e2e/worktree-setup.spec.ts` (new).

## Steps

1. Host plumbing in the native client and the web store, so both screens receive `worktreeSetup` and can save it.
2. The setup view and the create-form checkbox, reusing `components/ui` and `@perch/sdk` primitives (`Switch`,
   `buttonClass`, `ConfirmDialog`), no new styles.
3. Hide every new control when the capability is missing.
4. Run the native app against an isolated core and check the screen renders within its 50 ms budget
   (`crates/perch-native/AGENTS.md`).

## Validation

- A screen test beside `main.tsx`: no capability shows nothing; a saved command shows the checkbox ticked with the
  command and folder; unticking sends no `runSetup`; ticking sends exactly the shown text.
- `cargo test -p perch-native frames_match_the_core_protocol`.
- `cd e2e && npx playwright test worktree-setup.spec.ts` with isolated `PERCH_DB`, `PERCH_HOSTS`, `PERCHD_DIR` and
  `PERCH_SETTINGS`: a fixture repository whose setup command is `touch setup-ran`; a ticked create makes the file
  once and shows a Run tab; an unticked create makes no file. No agent turns.
- `node e2e/native-parity/compare.mjs` for the worktree screen.

## Risks

- The wording and placement are UI decisions; DECISIONS needs the owner's approval before this phase lands
  (questions 1 and 5).
- A preview of the checkout folder already exists in the form (`branchToPathSlug`); the folder shown beside the
  setup command must be that same preview, and the core checks the real folder before running.
