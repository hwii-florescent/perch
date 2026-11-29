# Overnight run recap (2026-11-29)

All work is local. Nothing was pushed, and no PRs or issues were opened.

## On main (088fedca..2e760e5f)

- **Links and Run permissions (open decisions).** A file link opens in a Perch tab and never in the OS default app; Cmd/Ctrl+click reveals it in Finder. Installing a mod is not consent: `tab.new`/`project.new {argv}` show the app's Run confirmation. The core holds one single-use approval per question (`workspace.run.ask`, `workspace.run.v2`, `workspace.run.cancel.v2`). The hub relays Run only to a host that has both capabilities and advertises Run only with both. Chat and Markdown-preview file links open with Enter or Space.
- Eight Pi (gpt-6.2-sol) adversarial rounds. Round 8 returned MERGE with one should-fix, which I fixed (5b927e33). Reports: `adversarial-review-261129-open-decisions*.md`.
- **Native mods runtime.** QuickJS had no `Event` or `window.dispatchEvent`, so a stack fold click threw into the script log. Both now exist (1f03f259). A stale test was also updated (2e760e5f).
- **Checks on main:** core 1020, perchd, desktop 21, native lib 342 and window tests, web 1551, mods-runtime 128/128, build, stock-ui and bundle checks, fmt. Clippy shows no new warnings. Parity: PASS, 394/430 with 36 accepted.
- `/Applications/perch.app` was rebuilt and relaunched. The old bundle is kept in `~/.perch/replaced-apps/20261129-113213`.

## Bots: nm/bots-merge (c55a12e1), not merged to main

- This follows OpenMausBot and Orca, per `research-261126-bots-model.md`. The bot belongs to the person and has a home at `~/.perch/bots/<slug>/` containing SOUL.md and MEMORY.md. Memory loads every session, fenced as data, and the bot itself decides what to update. You can preload memory only through Browse… with an .md file, and Import… brings in a soul.
- Sources are now Connectors (the inbound half), and Chat in Perch is always on. Bots have their own sidebar group, and the hidden Bots project stays out of all project lists. The form uses the shared components, and Model is a dropdown from `agent.models.list`.
- Perch no longer writes `~/.claude.json`. Codex gets its launch text through `developer_instructions`.
- Eight Pi rounds; round 8 returned MERGE. Both of its should-fixes are fixed: Start is refused for a retry when the earlier run's sub-sessions cannot be freed, and the same-lead resume test now runs in the bot's home.
- Checks on the branch: core 1197, perchd, web 1525, native lib 344.

## Not verified (needs you)

- Real-platform checks for the links work: Tauri/WKWebView keyboard hand-off, Finder reveal, and RTL rendering. They need windows that take focus, so that gate stays open in `docs/evidence/security-gates-2026-11.md`.

## Left as found

- Two uncommitted sidebar edits in the main checkout were not from this run (`overview.tsx` and `overview.js`, a `relative` wrapper). I stashed them during the merge and restored them afterwards.
- `settings-shots/` and `vendor/gpui-kit/Cargo.lock` remain untracked.
- Other `nm/bots-*` worktrees, `nm/ios-spike` and `release-build` were not touched.

## Open items (see findings-261123-non-bots-run.md)

- Outside a bot's Start, a failed sub-session detach is only logged.
- Full `parity:web` times out on the same six states every run, and compare then silently uses the stale references. Rerunning with `--last-failed` passes.
- The worktree-cancel test is flaky. Native Settings Log in sends a `tab.new {argv}` that native ignores. OMP was never probed live, and the Pi lead refuses prompts for a few seconds after a resume.

## Questions for you

1. Should `nm/bots-merge` go to main now, or after you try the bot home and form?
2. Can I take focus for the platform checks (Tauri keyboard, Finder, RTL) at a time that suits you?
