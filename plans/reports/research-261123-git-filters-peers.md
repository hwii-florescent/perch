# Do peers run a repository's Git clean filters (and LFS) on status and diff?

Date: 2026-11-23. Read-only research; no code changed, no repository filter or hook run. Sources checked at: VS Code `main`, Orca `564f135248` (local), openai/codex `main`, zed-industries/zed `main`, desktop/desktop `development`.

## Comparison

| Product | Runs the repo's clean/smudge filters on status or diff? | Neutralizes filters, fsmonitor or textconv? | Trust gate for git | LFS handling |
|---|---|---|---|---|
| VS Code | Yes. Plain `git status`/`git diff`; `show --textconv` for file contents. | No flags at all (only `GIT_OPTIONAL_LOCKS=0`). | Yes, all-or-nothing: the Git extension is disabled in Restricted Mode. | None in code; git runs the user's LFS filter. |
| Orca | Yes. Plain `git status`, `diff`, `show`. | No. No fsmonitor override, no `--no-textconv`; `--no-ext-diff` on one call site only. | None for git. Its "trust" code pre-trusts agent CLIs, not repos. | None in code. |
| Codex | Status: yes in the core status paths (it only skips submodule scans). `/diff`: no, filters blanked first. Per-turn changes: no git at all. | Yes, and the most thorough of the peers: `core.fsmonitor` probed and forced off, `core.hooksPath` nulled, `--no-textconv --no-ext-diff`, `safe.bareRepository=explicit`. | "Trust this folder" gates project config and sandbox, not git. Git hardening is always on. | Not handled; blanked filters mean LFS files show as changed or as raw content in `/diff`. |
| Zed | Yes (plain `git status --porcelain=v1`). | `core.fsmonitor=false`, `--no-optional-locks`; nothing for filters. | Worktree trust gates `.zed/settings.json`, language servers, MCP. Git is not gated. | None in code. |
| GitHub Desktop | Yes. | `--no-ext-diff` on every diff, `--no-textconv` only on request, `--no-optional-locks`. No fsmonitor override found. | None. | First-class: detects LFS via `.gitattributes`, installs LFS filters/hooks. |
| JetBrains | Not in untrusted projects: VCS support is fully disabled in Safe Mode. | n/a | Yes, all-or-nothing (Safe Mode until the project is trusted). | Plugin-level, not checked. |

Nobody except Codex disables filters, and Codex does so only for `/diff`. The common peer position is "trust the repo's config, or gate the whole feature behind a trust prompt".

## Threat-model fact that changes the choice

`.gitattributes` only *names* a driver (`filter=X`). The command lives in config (`filter.X.clean`, `filter.X.process`), and git never copies config on clone (https://git-scm.com/docs/gitattributes, "Filter" section). So a freshly cloned repository cannot ship an executable filter. The command must come from system or global config (LFS lives there after `git lfs install`), from the repository's own `.git/config`, or from an include. The realistic attacker is therefore something that can write `.git/config`: an agent turn, or a script the user ran. Codex states this threat directly in `codex-rs/git-utils/src/status.rs:58-59` ("filters selected by task-writable Git configuration").

For Perch this is the same threat as fsmonitor, which was already closed. The `.gitattributes`-only case (the usual LFS setup) is safe.

## Evidence

### 1. VS Code
- Git extension manifest declares `"untrustedWorkspaces": { "supported": false }` at `extensions/git/package.json:71-73`. Docs: extensions that do not support Restricted Mode, or declare `false`, are disabled there ("Disabled in Restricted Mode"), https://code.visualstudio.com/docs/editing/workspaces/workspace-trust. New folders open in Restricted Mode until the user trusts them.
- No filter, fsmonitor or config overrides anywhere in `extensions/git/src/git.ts`. Env is `LC_ALL`/`GIT_PAGER` (700-702) and `GIT_OPTIONAL_LOCKS=0` for status (2853). Status is `['status', '-z', ...]` (2854).
- Diffs are plain `git diff` (1800, 1818, 1835, 1848, 1865, 1885, 1903, 1923): no `--no-ext-diff`, no `--no-textconv`. File content is `git show --textconv` (1635, 1734), which deliberately runs textconv drivers.
- LFS: no `lfs` string in `git.ts`; it relies on git running the user's filters.
- So VS Code's whole defense is the trust gate; once trusted, config-defined commands run.

### 2. Orca (/Users/hwiii/Github/orca)
- Status: `git -c core.quotePath=false status --porcelain=v2 --branch --untracked-files=all` at `src/main/git/source-control/status-read.ts:138-144`, env `GIT_OPTIONAL_LOCKS=0` (line 160, helper in `src/main/git/command-runner/git-process-env.ts:9-17`).
- Diffs: numstat `git -c core.quotePath=false diff -z [--cached] --numstat -M` (`status-line-stats.ts:21-32`); branch/commit/submodule use `-c core.quotePath=false diff --name-status -M -C ...` (`branch-change-entries.ts:41-87`). Only `staged-commit-context.ts:29` passes `--no-ext-diff`. Contents via `git show :path` and `git show --end-of-options oid:path` (`git-blob-read.ts:55,78-79`).
- Env hardening is only credential/locale/ssh: `GIT_TERMINAL_PROMPT`, askpass, `GIT_SSH_COMMAND`, and the `GIT_CONFIG_COUNT/KEY/VALUE` protocol used to inject `credential.*` (`src/shared/git-credential-prompt-env.ts`, `git-process-env.ts`). No `GIT_CONFIG_NOSYSTEM` or `GIT_LFS_SKIP_SMUDGE` in `src` (hits are only in e2e tests and test harnesses).
- No `core.fsmonitor`, `textconv` or `filter` handling in non-test source. Its remote-exec validator allowlists `--no-ext-diff` and denies `--exec-path`, `--git-dir`, `--output` (`src/relay/git-exec-validator.ts:60-91`); that guards the relay, not config.
- Trust: no repo trust prompt for git. `src/preload/api/agent-trust-bridge.ts` is `markTrusted` for cursor/copilot/codex/antigravity, i.e. it pre-accepts the agents' own folder prompts.
- LFS: nothing in main-process code (an `lfs-pointer` string exists only in a mobile schema test, `mobile/src/session/session-reply-schema.test.ts:346`).

### 3. Codex (openai/codex)
- `/diff` (`codex-rs/tui/src/get_git_diff.rs`): every call is `git -c safe.bareRepository=explicit -c <fsmonitor> -c core.hooksPath=/dev/null` (227-244; consts 19-24). Diff args include `--no-textconv --no-ext-diff` (73-75, 105-107).
- Filters: `diff_filter_config_overrides` (163-207) lists `git config --null --name-only --get-regexp '^filter\..*\.(clean|process)$'` and injects, via `GIT_CONFIG_COUNT/KEY_n/VALUE_n` (248-255), `filter.X.clean=""`, `filter.X.process=""`, `filter.X.required=false` for every configured driver. This hits all scopes, so LFS is blanked too.
- fsmonitor (`codex-rs/git-utils/src/fsmonitor.rs`): a probe reads the effective `core.fsmonitor` and keeps only the built-in daemon (boolean true and `feature: fsmonitor--daemon` advertised); anything else, including a helper path, becomes `core.fsmonitor=false` (13-30, 49-123). Module header (1-5): "so repository configuration cannot select an executable helper".
- Status and info (`git-utils/src/info.rs:393-409`, `status.rs:56-72`): `GIT_OPTIONAL_LOCKS=0`, `safe.bareRepository=explicit`, hooks nulled, fsmonitor override. Status uses `--ignore-submodules=dirty` with the comment "Submodule worktree scans can execute filters selected by task-writable Git configuration. Skip those scans" (58-59). Note this status path does not blank filters for the top-level repo, so a configured clean filter can still run there.
- Per-turn "what changed": `codex-rs/core/src/turn_diff_tracker.rs` spawns no git. It hashes content itself (`git_blob_oid`, 398-404) and diffs with the `similar` crate (367). So it is immune to filters by construction.
- Trust: `codex-rs/tui/src/onboarding/directory_trust.rs` and `config/src/project_trust.rs` store a per-project `trust_level` (trusted/untrusted) keyed by cwd or repo root (the lookup is in `project_trust.rs`); the repo-root resolver `git-utils/src/trust.rs` explicitly avoids invoking the `git` executable ("Handles worktrees via filesystem inspection without invoking the git executable"). The git hardening above does not consult trust; it is unconditional. I did not find a user-facing doc page stating what trust gates beyond that code (the developers.openai.com pages were not extractable); treat "trust gates project config and sandbox policy" as inferred from the code, not quoted.
- LFS: no special handling found; blanked filters leave raw content versus pointer.

### 4. Bonus
- Zed: every git command starts `-c core.fsmonitor=false -c log.showSignature=false --no-optional-locks --no-pager` (`crates/git/src/repository.rs:3813-3821`, comment: "Disabled to stop malicious actors from running arbitrary commands via fsmonitor hooks"). Status args `--porcelain=v1 --untracked-files=all --no-renames -z` (3676-3683). Trust model (`crates/project/src/trusted_worktrees.rs:1-40`, https://zed.dev/docs/worktree-trust): Restricted Mode blocks `.zed/settings.json`, project language servers and MCP; git is not mentioned as gated. No filter/LFS handling found.
- GitHub Desktop: `--no-optional-locks status --untracked-files=all` (`app/src/lib/git/status.ts:213-215`); every diff passes `--no-ext-diff`, textconv optional (`diff.ts:348-359`). LFS is a product feature: `lfs.ts` installs global filters and hooks and detects use through `.gitattributes` (`check-attr`), `app/src/lib/git/lfs.ts:10-90`.
- JetBrains: "VCS support is fully disabled" in Safe Mode (untrusted project), https://www.jetbrains.com/help/idea/project-security.html. I did not check LFS.

## Options for Perch

Perch today: `--no-ext-diff`, `--no-textconv`, `-c core.fsmonitor=false` (`crates/perch-core/src/source_control.rs:334-335,530-531,1257`).

| Option | Protects against agent/script-written filter config | LFS | Cost |
|---|---|---|---|
| A. Leave filters on (VS Code/Orca/Zed/GitHub Desktop posture) | No | Works | Zero; a known gap the owner would have to accept. |
| B. Blank all configured filters (Codex `/diff`) | Yes | Broken: LFS files always show modified (status) or raw content | Small, Codex gives the exact recipe. |
| C. Per-project trust gate (VS Code/JetBrains/Codex-trust posture) | Yes, until trusted | Works once trusted | New UI, persistence and an untrusted-state design; Perch must stay "quiet and useful without Git". |
| D. Blank only filters whose command is not a known-safe value, or whose defining scope is local | Yes | Works for the standard LFS install | Small, but a Perch-specific design with no peer precedent; untested. |

Detail on D (my proposal, not verified by running it): `git config --show-scope --get-regexp '^filter\..*\.(clean|process)$'` (git 2.26+) reports each value's scope. Keep `system`/`global` filters and blank any defined at `local`/`worktree`/`command`, plus any whose value is not the stock LFS command (`git-lfs clean -- %f`, `git-lfs filter-process`). That keeps the common LFS setup (`git lfs install` writes global config) and removes exactly the agent-writable vector. A repo that ran `git lfs install --local` writes the stock LFS commands into `.git/config`; the value allowlist keeps those working.

I did not confirm that git treats an empty `filter.X.process=""` the same as unset. Codex ships and tests that override, but a one-time check in a throwaway repo with a harmless marker filter would settle it before Perch copies the recipe.

## Recommendation

Do D, falling back to B when the scope probe fails (unknown state must not run filters). It matches Codex's mechanism, keeps LFS working for the normal global install, and closes the same threat class as the fsmonitor fix without a trust UI. Choose C instead only if Perch wants one prompt that also covers future config-derived execution (textconv is already off; hooks do not run on status). Choose A only as a deliberate, documented acceptance.

Whatever is chosen, apply it in one place: Perch's status and diff share `source_control.rs`, but `git show`/`cat-file` content reads and any other git callers should go through the same helper (Orca's gap: some call sites pass `--no-ext-diff`, most do not).

## Unresolved questions
1. Does empty `filter.X.process` fully disable the process filter on the git versions Perch supports (needs a throwaway-repo check)?
2. Should the choice also cover SSH/remote hosts, where the config that matters is the remote user's, not the local one?
3. Does Codex's per-turn tracker prove to Perch that an in-process hash/diff (no git) is acceptable for the agent-changes view, given it cannot see LFS pointers or autocrlf?
