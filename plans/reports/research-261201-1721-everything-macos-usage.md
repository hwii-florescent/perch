# Everything macOS (Vorssaint): AI usage, quotas, resets and accounts

Read-only scan of `~/Github/everything-macos` (HEAD `cd361812`). The working tree has uncommitted edits (`Engine/`, `Package.swift`); line numbers are from the working tree and may move after a commit. Nothing was changed or run against a provider, and no credit was used.

Scope searched: `Sources/`, `Engine/src/` (provider names, endpoints, keychain, credential files, reset and expiry fields, account switching).

## Bottom line

1. Providers tracked: Claude, Codex, OpenCode, GitHub Copilot (`Sources/Vorssaint/Services/AgentUsage/AgentUsageModels.swift:8-9`). Only Claude and Codex have plan quotas. Copilot is marked `reportsLimits = false` (`:32`).
2. Not present anywhere in `Sources/` or `Engine/src/`: Gemini, Antigravity, Grok, Kimi, MiniMax, OpenCode Go quotas. Cursor only matches an unrelated text-cursor word.
3. No provider HTTP endpoint is called, and no keychain item or `auth.json` token is read. Claude and Codex quotas come from each vendor's own CLI (`claude` stream-json, `codex app-server` JSON-RPC), so the CLI owns auth. The one exception is a Claude desktop-app history file (`~/Library/Application Support/Claude/plan-usage-history.json`).
4. **Account switching does not exist.** Nothing writes to a credential or config file. Extra Codex accounts are read-only `CODEX_HOME` folders, each checked in its own process. Claude uses the default login only (no `CLAUDE_CONFIG_DIR` anywhere).
5. Codex banked resets are read and spent through the app-server (`account/rateLimitResetCredit/consume`), with a per-use idempotency key and the soonest-expiring credit first.

## F1. Claude plan limits via Claude Code's own CLI (default account)

- Files: `Services/AgentUsage/AgentClaudeServer.swift` (main), `AgentUsageService.swift:750-826` (scheduling).
- Command: `claude --print --input-format stream-json --output-format stream-json --verbose --no-session-persistence --tools "" --strict-mcp-config --mcp-config {"mcpServers":{}} --setting-sources "" --settings {"disableAllHooks":true}` (`AgentClaudeServer.swift:208-210`). It sends `initialize`, then `get_usage` with `skip_behaviors: true` (`:223-227`). No model turn is run.
- Environment: `CLAUDECODE` removed, `DISABLE_AUTOUPDATER=1`, and the opt-out and proxy keys from `~/.claude/settings.json` `env` copied in (`:128-147`).
- Binary search: `~/.local/bin`, `~/.claude/local`, Homebrew, PATH, then Node version managers (Volta, fnm, nvm, asdf, mise, bun, pnpm) (`:49-98`).
- Account identity: `~/.claude.json` `oauthAccount.organizationUuid` before and after the call, and `cachedUsageUtilization.fetchedAtMs` (`:115-123`). A stale saved copy or an org change is rejected (`:235-242`).
- Fields read: `rate_limits_available`, and per key `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`: `utilization` and `resets_at` (ISO, parsed with `AgentTimestamp.parse`) (`:149-172`).
- Expiry: a window whose `resets_at` is not after the reading is dropped (`:163-165`). `current()` drops windows whose reset has passed, or whose age exceeds the session length or a day when there is no reset (`:178-186`). An idle window keeps its percentage (`:160-162`).
- Failure handling: `outdated`, `needsSignIn`, `unreachable` (`:12-14`). Retries back off from 5 min to 30 min, and a settled failure waits 30 min (`:19-47`).
- Cadence: 60 s while the AI page is visible, 5 min in the background (`:20-24`).
- Account switching: none. The CLI's default login is the only account. Nothing is written.
- UI: the AI page card and the Settings status row (`UI/Settings/NotchAgentsSettings.swift:170-190`).
- Gap to note: this reads only the legacy per-key shape. It has no `rate_limits.limits[]` handling (`:152-158`). Perch's `claude_cli_windows` reads both (`mod.rs:588-612`).

## F2. Claude desktop app's saved history (fallback, no credentials)

- Files: `Services/AgentUsage/AgentClaudeAppUsage.swift`, read in `AgentUsageService.swift:738-755`.
- Data: `~/Library/Application Support/Claude/plan-usage-history.json` (`:20-22`). Versions 1 and 2 are accepted; 4 MB cap (`:18`, `:41-45`). Each sample has `t` (ms), `org`, and percentages keyed `fh`, `sd`, `so`, `sn` (`:36-38`, `:47-60`).
- Renewal times: the file keeps no reset times. The session end is estimated from runs of readings above zero and from drops, with the session start taken from Claude Code's first request in the logs (`:98-108`, `:116+`). The estimate is kept in `estimatedResetsAt`, separate from the real `resetsAt` (`Models:112-114`). A week's renewal comes from the drop schedule.
- Freshness: 30 min (`:17`). It is used only when Claude Code cannot check the account (`:6-9`).
- Account identity: readings are filtered to the signed-in org (`:112-114`).
- Account switching: none. Read only.

## F3. Codex default account via `codex app-server`

- Files: `Services/AgentUsage/AgentCodexServer.swift`, `AgentCodexResetService.swift`, `AgentCLIConversation.swift`.
- Binary search: the Codex app bundles (`com.openai.codex`, `com.openai.chat`), then `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, then PATH folders (`AgentCodexServer.swift:52-69`). A login-shell PATH is asked for only when the person re-checks (`:79-83`, `AgentCodexResetService.swift:57-64`).
- Calls: `initialize`, `initialized`, `account/read`, `account/rateLimits/read`, and `account/rateLimitResetCredit/consume` with `idempotencyKey` and `creditId` (`AgentCodexServer.swift:102-132`, `:191-230`). The code says it never refreshes the sign-in on purpose (`:27-29`).
- Fields read (`:143-172`):
  - `rateLimitResetCredits.credits[]`: `id`, `status` (must be `available`), `expiresAt` (epoch seconds, via `AgentLogParser.seconds`). Credits that have expired are dropped (`:146-152`).
  - `availableCount`, taken as the larger of that and the listed count (`:154`).
  - Windows from `rateLimitsByLimitId.codex` or `rateLimits`, through `AgentLogParser.codexWindows`: `usedPercent`, `windowDurationMins`, `resetsAt`, and `individualLimit.remainingPercent` as a fallback (`:160-172`).
- Expiry: the list is sorted soonest first, and `nextExpiry` is the minimum (`:17-24`).
- Redeem: outcomes `reset`, `nothingToReset`, `noCredit`, `alreadyRedeemed` (`:48-50`). It uses the first (soonest) credit (`AgentCodexResetService.swift:91`). A key is kept for 10 min when the reply is lost, so a second try cannot spend twice (`:29-31`, `:86-92`, `:107-124`). A successful check's limits go to the shared store (`:130`, `AgentUsageService.swift:230-236`).
- Cadence: refresh when older than 5 min after a settled result, or 60 s after a transient failure (`AgentCodexResetService.swift:27-28`, `:50-55`).
- Account switching: none. Nothing is written. Codex's own state is changed only by Codex.
- UI: the "Resets" card on the AI page (`NotchAgentSupport.swift:61`). The "Use one" action is in the same card. `UI/Settings/CodexAccountsSettings.swift` holds the extra-home settings (not read in full).

## F4. Extra Codex accounts (`CODEX_HOME` folders)

- Files: `Services/AgentUsage/CodexAccountLimits.swift`, `CodexProfileLimitsService.swift`. Stored in the `notchAgentsCodexProfiles` default (`Core/Defaults.swift:880`, `:1472`), included in settings backup (`Core/SettingsBackupSupport.swift:136`).
- Discovery: `~/.codex` and `~/.codex-<name>` (`CodexAccountLimits.swift:57-77`). The name comes from the suffix (`:72-76`). At most 8 homes (`:9`).
- Validity (`:34-55`): the folder must be a real directory owned by the current user, not group- or world-writable, and not the home folder. `auth.json`, if present, must be a regular file, owned by the user, mode with no group or other bits, and with link count 1. Without `auth.json`, `config.toml` is enough.
- Environment for each check (`:121-133`): an allowlist only (HOME, USER, proxy and certificate variables, and so on). `CODEX_HOME` is set to that folder, so no other account can leak in.
- Fields and calls: the same as F3, through `CodexAccountUsageReader.read` (`:138-159`). Plan from `planType` via `AgentPlans.codex` (`:170-175`).
- Cadence: 5 min when fresh, 60 s after a renewed window, 5 min after a transient failure, 30 min when only the person can fix it (`:104-119`).
- Account switching: none. Each home is a separate read-only card. The app does not select or change an account. The help text notes that Codex may update its own sign-in and cache in that folder (`Core/CodexAccountStrings.swift`, invalidFolder text).

## F5. Session-log limits and token spend (local logs)

- Files: `Services/AgentUsage/AgentUsageStore.swift`, `AgentLogParser.swift`, `AgentUsageArchive.swift`, `AgentPricing.swift`, `AgentPriceSource.swift`, `Engine/src/agent/claude.rs`, `codex.rs`.
- Log roots (`AgentUsageStore.swift:476-478`): `~/.claude/projects`, `~/.config/claude/projects`, `~/.codex/sessions`, `~/.codex/archived_sessions`, `~/.local/share/opencode` (SQLite, opened read-only, `AgentOpenCodeReader.swift:79`), `~/.copilot/session-state`. Claude's live-session records come from `sessions/<pid>.json` (`AgentUsageStore.swift:508`).
- Codex: the session log carries `rate_limits` with each token event. `Engine/src/agent/codex.rs:213-255` (`is_main_bucket`, `windows`) reads them. Source is `.sessionLog` (`AgentUsageModels.swift:125`).
- Claude: `Engine/src/agent/claude.rs` parses tokens and turn ends. It does not read limits.
- Price: list prices in `AgentPricing.swift`, with a remote price list from `raw.githubusercontent.com/vorssaint/vorssaint-utils/.../agent-prices.json` (`AgentPriceSource.swift:11`). This is price data, not quota.
- Plan and monthly price for Claude: `AgentPricing.swift:304-325`, fed from `~/.claude.json` (`AgentUsageService.swift:709-724`).
- Account switching: none. The logs are read, never written.

## F6. OpenCode and Copilot

- Copilot reads `~/.copilot/session-state` event logs for tokens and requests (`Harness/CopilotReader.swift`). `reportsLimits` is false, so there is no quota or reset (`AgentUsageModels.swift:32`).
- OpenCode reads its SQLite database read-only (`AgentOpenCodeReader.swift:79`). Spend only.
- Account switching: none.

## What Perch could reuse

1. **Claude app history file (F2)** as a credential-free fallback. Perch's Claude path has no such source; it uses the CLI, then an HTTP call with a keychain token. Perch would get percentages without a token, though not exact renewal times.
2. **Codex app-bundle binary search (F3, `AgentCodexServer.swift:52-69`).** Perch's Codex and Claude launches use `Command::new("codex")` and `Command::new("claude")` from PATH (`crates/perch-core/src/usage/mod.rs:524`, `:739`). Vorssaint also checks the bundled binary, `~/.local/bin`, Homebrew, and Node-manager folders. If Perch runs under a GUI with a short PATH, that search would find more installs.
3. **Claude `rate_limits.limits[]`** is handled by Perch and missing in Vorssaint (F1 gap). Both are worth having.
4. **Codex home validation (F4, `CodexAccountLimits.swift:34-55`).** Perch's sibling-dir discovery (`mod.rs:234-254`) checks only that the marker file exists. It does not check ownership, permissions, or hard links. These checks are a small, reusable guard.
5. **Expiry handling:** both drop expired banked credits and sort soonest first. Vorssaint also exposes `nextExpiry`, which Perch does not show.
6. **Codex windows from session logs (F5)** give a fallback when the account check fails. Perch does not use logs for limits.
7. **Staleness rule:** Vorssaint rejects a Claude reading that is older than the request, and checks that the organization is unchanged. Perch does this too (`mod.rs:493-503`).

## Not found

Gemini, Antigravity, Cursor, Grok, Kimi, MiniMax, and OpenCode Go quotas: no references in `Sources/` or `Engine/src/` beyond unrelated words. No keychain access (`security`, `SecItem`), no `oauth/usage` or `wham/usage` endpoint, and no `CLAUDE_CONFIG_DIR`.

## Unresolved

- `CodexAccountsSettings.swift` and the AI page SwiftUI were not read in full, so exact card layouts are from code comments and strings only.
- `AgentUsageArchive.swift` storage location was not traced.
- Whether `get_usage` returns the `limits[]` shape in practice is not known from the code alone.
