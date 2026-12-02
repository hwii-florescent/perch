# AI coding-agent account switching: how open-source tools do it

Researched 2026-12-01 (America/New_York). Read-only: no repo changed, nothing installed, no credit redeemed, no model prompts run.

Sources: primary READMEs, docs and changelogs fetched from GitHub or docs.rs; the local Orca checkout at `~/Github/orca` (MIT, commit `564f135248`); and Perch code. Items marked *(snippet)* come from web-search summaries and were not confirmed in source.

## Summary

- Two storage models. (a) One config dir per account, chosen by env at launch (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). (b) One live credential slot that the tool overwrites with a saved copy (`~/.claude/.credentials.json`, the `Claude Code-credentials` keychain item, `~/.codex/auth.json`).
- Model (a) keeps each refresh token in one place. Model (b) is where the documented Claude refresh-token races come from.
- Only new launches pick up a switch. Running sessions keep their account until restart (Orca, codex-profiles, cc-switch). claude-swap notes that on macOS the keychain cache can delay pickup.
- Auto-switch on limits exists in claude-swap, clauth, ccdaddy and ccswap. Each runs as its own polling loop or daemon, not inside the agent.
- Orca is the closest reference for Perch: it owns refresh, guards switches against live PTYs, and keeps managed accounts in isolated homes.

## Per-tool comparison

| Tool | License | Storage | How a switch reaches sessions | Add-account login | Auto-switch | Per-account usage |
|---|---|---|---|---|---|---|
| **Orca** (local checkout) | MIT (`~/Github/orca/LICENSE`) | Codex: isolated homes under Orca's account data; "System default" is `~/.codex`. Claude: managed copies under `<userData>/claude-accounts/` with a marker file (`managed-auth-path.ts:1-12`), plus keychain service `Orca Claude Code Managed Credentials`; the active slot is `Claude Code-credentials` (`keychain.ts:8-9`). | Codex rewrites the active credential pointer; new launches follow it; running sessions keep their home until restart (`docs/site/.../codex-hot-swap.mdx`). Claude writes the active keychain item. | Log in from a terminal once so auth sits under `~/.codex` (codex-hot-swap.mdx); in-app login sessions exist (`claude-login-session.ts`, `codex-login-session.ts`). | Not found in docs. | Rate-limit service per account; status-bar chip follows the active account. |
| **cc-switch** (farion1231) | MIT (README footer) | Its own files in its config dir: `codex_oauth_auth.json`, `copilot_auth.json`, `xai_oauth_auth.json` (README, Data section). Also rewrites each tool's provider config. | Switching provider or ChatGPT account rewrites the tool's config; README says restart the tool (README:333). | "Sign in with ChatGPT" in-app; "Back to Official Login" runs the tool's own OAuth (README:333, :504). | Not found. | Quota and balance cards and tray (README, "Quotas & balances"). |
| **CodexBar** (steipete) | MIT (LICENSE) | Reads claude-swap's accounts; manual `tokenAccounts` in `~/.codexbar/config.json` *(snippet)*. | Claude Auto usage follows the active claude-swap account (CHANGELOG). "Switch Account…" menu item *(snippet, docs/claude.md)*. | Delegated to claude-swap. | None found; the CHANGELOG describes display following the active account, not switching. | Strongest part: per-account cards in the menu bar. Repeated Keychain prompts were a bug class (CHANGELOG). |
| **claude-swap** (realiti4) | MIT (LICENSE) | Per-slot credential backup; a switch copies the chosen slot into Claude Code's live store (README). | New Claude Code picks it up on Linux/Windows; on macOS after the keychain cache expires, or at once after restart (README). | `cswap add` after logging in inside Claude Code. README: do not `/logout` first, because current Claude Code may revoke the refresh token of the account you leave. | `cswap auto`: polls every 60 s, 90% threshold, `best` / `consume-first` strategies, 5-min cooldown, hysteresis (README; `docs/auto-switch.md`). | Live TUI dashboard (`cswap tui`). Chat history shared by default (`docs/session-mode.md`). |
| **clauth** (uwuclxdy) | MIT (README) | `~/.clauth/`, 0600: a per-profile snapshot of `~/.claude/.credentials.json` and the `env` block of `settings.json`. | A switch swaps those two in place. `clauth start <profile>` runs `claude` in an isolated `CLAUDE_CONFIG_DIR`. Codex profiles get their own `CODEX_HOME`. | Capture or mint a profile. | Fallback chain; switches at 95% of the 5h window. Needs the TUI open or `clauth daemon` running (README). | Live 5h / 7d bars. |
| **ccswap** (vvinhas) | MIT (README) | `~/.ccswap/accounts/<name>`, used as `CLAUDE_CONFIG_DIR`. | `ccswap use <name>` sets the active account; `ccs` launches `claude` with its dir. | Per-account login into its dir. | Auto-switch before a limit *(snippet)*. | Not in README. |
| **codex-profiles** (Ducksss) | not checked | Isolated `CODEX_HOME` per profile; does not copy `auth.json` (OpenAI community post, 2026-05-06). | `codex-profile cli <name> …` and `codex-profile app <name>` launch under that home. | `codex-profile login <name>`. | No. | Not stated. |
| **codex-switch** (crate) | not checked | Writes `~/.codex/auth.json` *(snippet)*. | Requires Codex to be closed before switching *(snippet)*. | — | Switches on exhaustion of the active account *(snippet)*. | — |
| **Antigravity Manager** (Draculabo) | **CC BY-NC-SA 4.0** (non-commercial, share-alike; LICENSE) | Cloud-account OAuth tokens as **plaintext JSON in local SQLite** (README, "Data and account risks"). | Switches the Antigravity client's account. | Google sign-in, paste credentials, or import from device. | Not stated. | Quota in real time. |
| **t3code** (pingdotgg) | MIT (GitHub API) | Multiple Codex accounts via separate `CODEX_HOME` per provider entry (`~/.codex` and `~/.codex_p`) *(snippet; the doc path returned 404 on main, so unverified)*. | Each account is its own provider in settings. | Per-home login. | None found for Claude. | — |
| **Cursor** | — | No native multi-account; no open-source switcher found. Workaround: separate `--user-data-dir` *(snippet, forum)*. | — | — | — | — |
| Others found, not reviewed | — | swapdex, ccdaddy (Go), claude-switch (npm), claude-account (Symbioose and hamzarehman), limitbreak (news item only). | — | — | — | — |

## Details that matter for Perch

### Claude keychain scoping
- Claude Code 2.1+ scopes the keychain item by config dir: `Claude Code-credentials-<first 8 hex of sha256(dir)>`; the default dir uses the unscoped name (`crates/perch-core/src/usage/mod.rs:386-404`). claude-account *(snippet)* says 2.1.144+ supports scoped entries.
- claude-switch *(snippet)* says that on macOS OAuth tokens live in the keychain, not in `CLAUDE_CONFIG_DIR`, so OAuth isolation fails on older versions. Check the installed `claude` version before relying on scoping. Test existence only; never print the item.

### Refresh-token rotation races
- Claude OAuth refresh tokens rotate. Several processes sharing one credential store (`.credentials.json` or one keychain item) race on expiry; the losers get rejected and must re-login. Reports: claudeissues #24317, #25609, #80585, #88947, #91009; anthropics/claude-code#54443 asks whether refresh tokens are single-use and serialized across processes. I found no answer and no official fix.
- Mitigations in the tools:
  - One config dir per account, so each refresh token has one home (model a).
  - claude-swap: do not `/logout` when leaving an account; switches take Claude Code's own locks (README; lock claim *(snippet)*).
  - clauth: one rotation even when two instances race at startup, using a lock with the HTTP round trip kept outside it *(snippet, `docs.rs/crate/clauth/*/source/src/oauth.rs`)*.
  - Orca: owns the refresh itself and persists the rotated token atomically (`oauth-refresh.ts:8-14`). It calls the public token endpoint directly, which is undocumented. It also skips refresh while a live Claude PTY holds the credentials (`runtime-auth/runtime-auth-sync.ts:244-246`) and reads back refreshes made by live sessions (`runtime-auth-sync.ts:54, 211-230`).
- Perch's usage module avoids the race by never refreshing: a 401 re-reads the token once, and Perch never refreshes it itself (`usage/mod.rs:643-650`).

### Auto-switch
- Only claude-swap has a documented, tested policy. The rest are either display-only or manual.
- Auto-switch works best as a separate poller that changes which account new launches use. Hot-swapping a live Claude session is not safe because of the refresh race.

## Recommendations for Perch

1. **Switch by env at spawn, never by copying credentials.** perchd already applies per-PTY env (`crates/perchd/src/server.rs:1185-1188`). Launch `CLAUDE_CONFIG_DIR=<dir> claude` or `CODEX_HOME=<dir> codex`. This matches Orca's semantics: new launches follow the selected account, running sessions keep theirs.
2. **Reuse `usage::accounts()`** (`usage/mod.rs:213-240`) as the account list. It already covers the default dirs, sibling `~/.claude-*` and `~/.codex-*` dirs, and `~/.perch/usage-accounts.json`.
3. **Add account = launch the CLI in a fresh dir and let the user log in inside the PTY** (codex-profiles and clauth do this). Perch then never handles tokens.
4. **Keep Perch refresh-free.** If a refresh path is ever needed, copy Orca's rules: one owner per account, refresh under lock, persist atomically, and skip refresh while a Perch-owned PTY holds that account's credentials.
5. **Switch means "next launch".** Show "running sessions keep account X" in the picker. Do not hot-swap live PTYs.
6. **Auto-switch = suggestion at spawn time** from the cached usage windows (180 s TTL, `usage/mod.rs:64`). Do not poll faster; the endpoints rate-limit (`usage/mod.rs` header). Do not build a "hop accounts to get around limits" feature: Antigravity Manager's README warns that this can breach provider terms and get accounts restricted. Check Anthropic's and OpenAI's terms before shipping any of it. I did not review those terms here.
7. **Chat history is per config dir.** Resuming a session on another account needs shared history (claude-swap's `shareHistory`). Defer it unless asked (YAGNI).
8. **Licensing.** MIT sources (Orca, cc-switch, CodexBar, claude-swap, clauth, ccswap, t3code) can be referenced with attribution. Do not copy code from Antigravity Manager (CC BY-NC-SA 4.0). Codex-profiles and codex-switch licenses are unchecked.
9. **Keychain prompts.** Perch's `security find-generic-password` calls (`usage/mod.rs:406-420`) can prompt on macOS. CodexBar's changelog shows this was a recurring problem. Test on a clean login before shipping account switching.

## Unverified / open
- t3code's Codex doc: the path from the search snippet returned 404 on main; the multi-home claim is unconfirmed.
- Limitbreak, swapdex, ccdaddy, claude-switch and the claude-account repos were not reviewed.
- The Claude refresh-race behavior in #54443 is unanswered upstream.
