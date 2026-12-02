# Usage bar: resets with expiry, accounts and more providers

Status: proposed (2026-12-01), waiting on the owner's answers to the questions at the end. Nothing here is built yet.

Evidence (read these before building a phase):
[Claude and Codex resets](../reports/research-261201-1721-claude-codex-resets.md),
[provider usage sources](../reports/research-261201-1721-provider-usage-sources.md),
[account switching](../reports/research-261201-1721-account-switching.md),
[everything-macos](../reports/research-261201-1721-everything-macos-usage.md).
Current code: `crates/perch-core/src/usage/{mod,redeem}.rs`, `packages/web/src/stock-ui/status/usage.tsx`.

## Outcome

The status bar and its popover say, for every signed-in account of every supported provider, how much of each
window is used, when it resets, how many banked resets the account holds and when each expires. A new session
can be started on a chosen account, and accounts can be added, named and forgotten from Settings, without Perch
ever copying, refreshing or printing a token.

## What we found (2026-12-01)

- **Codex resets.** `account/rateLimits/read` already lists each banked reset with `expiresAt`, `grantedAt`,
  `title` and `status`. Perch reduces the list to a count (`codex_reset_credits`), so the expiry is lost.
- **Claude has banked resets too, and Perch cannot see them.** Claude Code 2.1.334 calls them "cedar ember"
  grants. A live `get_usage` on this Mac returns `cedar_ember: null` and `juniper_tide: null`, because the CLI
  reads grants only through `GET /api/oauth/usage?cedar_ember=1&skip_spend=1`. Field names recovered from the
  binary: `resets_total`, `resets_left`, `usable_now`, `use_requires_limit`, `weekly_resets_at`,
  `cooldown_until`, and per grant `grant_id`, `valid_until` (the expiry), `holds_unused_reset`. Claiming one is
  `POST /api/organizations/{org}/reset_rate_limits` with `{program, grant_id, request_id}` (the CLI's
  `/reset_rate_limits`). The nesting of the status object is inferred, not seen live.
- **Perch's Claude HTTP fallback cannot find a token on this Mac.** The `Claude Code-credentials` keychain item now
  holds only `mcpOAuth`, there is no scoped item for `~/.claude`, and `~/.claude/.credentials.json` does not exist.
  The CLI path still works, which is why the bar shows Claude at all. Reading grants needs the token, so phase 1
  starts by finding where Claude Code 2.1.33x keeps it.
- **`get_usage` carries more than Perch shows:** `extra_usage`, `spend` (usage credits), `seven_day_breakdown`
  (Claude Code vs chat vs Cowork), `model_scoped`, `percent_precise`, `severity`, `locked_reason`.
- **No tool switches a live session's account safely.** Claude refresh tokens rotate, so two copies of one login
  race and one gets signed out. The tools that work (Orca, ccswap, codex-profiles, clauth) give each account its
  own config dir and choose it at launch with `CLAUDE_CONFIG_DIR` or `CODEX_HOME`. Claude Code 2.1+ scopes its
  keychain item by config dir, so this isolates Claude logins too.
- **Provider coverage.** Perch reads Claude, Codex, Kimi and Grok, the same core set as Orca. CodexBar (MIT) adds
  Gemini, Copilot, z.ai, OpenRouter, Factory and Amp. Cursor and Antigravity carry real account risk: Cursor's
  staff call its private endpoints a Terms violation, and Google disabled accounts for third-party Antigravity OAuth.
- **everything-macos** reads Claude and Codex through their own CLIs (as Perch does), shows the next Codex reset
  expiry, validates extra `CODEX_HOME` folders (owner, mode, no hard links) and does no account switching.

## Phases

### 1. Resets with their expiry (core + popover)

- Codex: keep the credit list. `AccountUsage.reset_credits` stays (older clients read it); add optional
  `resets: [{id, expiresAt, grantedAt?, title?, usableNow?}]` in `protocol.rs` and `protocol.ts` together.
- Claude: find the token store first (above). Then add a `cedar_ember=1` read beside the CLI read, at most once per
  cache period, filling the same `resets` list from `valid_until`, with `resets_left` and `usable_now`.
- Popover: "3 resets banked, next expires Dec 3, 2:56 AM", a list when there are several, and expired ones
  never counted. Reset times as "in 3 h 21 min (8:40 PM)" instead of the wrapping full date.
- Redeeming a Claude reset waits for the owner's answer (question 1). If yes, it follows `redeem.rs`: computer
  clients only, one attempt per account, a stable `request_id` reused for 10 minutes so it never spends twice.
- Done when: a fixture test per provider parses resets and drops expired ones; the popover shows each expiry; a
  live read shows this account's Claude grants (or confirms it has none).

### 2. Account names and management (Settings > Accounts)

- Name each account by its email (Codex `account/read`, Claude `.claude.json` `oauthAccount`) or its label.
- List what `usage::accounts()` already finds: default dirs, `~/.claude-*`, `~/.codex-*`, `usage-accounts.json`.
- Add account: make a new dir and open a terminal tab running `CLAUDE_CONFIG_DIR=<dir> claude` (or
  `CODEX_HOME=<dir> codex login`), so the person signs in inside the CLI and Perch never touches the token.
  Rename the label; Forget removes the entry; deleting the folder needs its own confirm.
- Check a dir before reading it (owned by the user, not group or world writable, credential file not hard-linked).
- Done when: two Claude and two Codex accounts appear with their own names, windows and resets.

### 3. Choose the account for a new session (switching)

- The new-session launcher gets an account choice per provider; the default is the provider's chosen account
  (Settings > Accounts > Use for new sessions). perchd sets the env on the PTY it starts.
- A switch reaches new sessions only. Running sessions keep theirs, and their tab tooltip says which account.
- Never copy, swap or refresh credentials, and never hot-swap a live session.
- When the chosen account is past 90% of a window, the launcher suggests one with room (question 4).
- Done when: two sessions run side by side on two Claude accounts and the bar shows both.

### 4. More providers (read-only), lowest risk first

1. z.ai GLM and OpenRouter: API keys and simple or documented endpoints.
2. GitHub Copilot: `api.github.com/copilot_internal/user`, undocumented, needs a GitHub token.
3. Gemini CLI: `~/.gemini/oauth_creds.json` to `cloudcode-pa` `retrieveUserQuota`. Read while the CLI's token is
   fresh; never refresh it (that would need the CLI's OAuth client secret).
4. Antigravity: only through `agy /usage` (as Orca does), and stop if it ever prompts. Cursor: none until the owner
   accepts the Terms risk (question 3).
- Each provider is one `fetch_*` with a fixture test, per the module's own recipe.

### 5. A quieter status bar with many accounts

- Show one block per provider, for the account new sessions use (or the most constrained); the rest go in the
  popover. Keep the current look with a single account.

## Non-goals

Refreshing tokens, copying credentials between accounts, changing the account of a running session, moving
history between accounts, and automatic switching to get around a provider's limits.

## Questions for the owner

1. Should Perch spend a Claude reset from the popover ("Use one"), as it does for Codex, or only show them?
2. Is "choose the account for a new session" the switching you want, or do you expect a global switch that also
   changes what a plain `claude` typed in any terminal uses?
3. Which providers first? Are Cursor and Antigravity worth their account-ban risk?
4. Near a limit: suggest another account (proposed), or switch new sessions on its own?
