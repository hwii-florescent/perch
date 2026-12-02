# Claude and Codex rate-limit resets: what the payloads carry

Research date: 2026-12-01. Read-only: no repo changes, no installs, no live prompts, no credit redeemed. Claude findings come from the installed binary (Claude Code 2.1.334, `~/.local/share/claude/versions/2.1.334`, reached via `~/.local/bin/claude`), not from a live call, so field names are confirmed and shapes are inferred. Codex shapes come from `codex app-server generate-json-schema` on codex-cli 0.166.0 and the openai/codex source at commit `997204b`.

## Summary

- **Codex** banks resets as earned credits. Perch shows only the count.
- **Claude 2.1.334 has the same kind of system, unreleased or gated.** The binary carries a "cedar-ember" reset-grant system with a `/reset_rate_limits` command, per-grant validity, and "use by {date}" text. Perch cannot see it. Nothing in the public changelog announces it.
- Claude also has a claim-able overage-credit grant ("FotW"), a usage-credit offer, and referral and prepaid endpoints. Perch reads none of them.
- Whether any of this is live on this account in December 2026 is **unverified**. Confirming it needs a live `get_usage` or `/api/oauth/usage?cedar_ember=1&skip_spend=1` read with the account's own credentials.

## 1. Claude

### Sources

- Real binary: `~/.local/share/claude/versions/2.1.334` (Mach-O arm64). Strings extracted to `/private/tmp/claude-501/-Users-hwiii-Github-perch/e98e1132-45b8-4d30-88af-4fa39175a596/scratchpad/research/claude-strings.txt`.
- Changelog: `https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md` (fetched via `gh api`). Top section 2.1.334. No entry for reset grants, banked resets or `/reset_rate_limits`. Related public entries: the Fable weekly limit and its reset time (2.1.331 area, lines ~2107–2164 of the file), and `/usage-credits` (2.1.329, line ~1009).
- Perch's own parsers: `crates/perch-core/src/usage/mod.rs:521-612` (`get_usage`), `:614-697` (OAuth fallback), test fixture `:1183-1220`.

### Known to Perch (`get_usage`, `/api/oauth/usage`)

- `get_usage` control response, field `rate_limits`: `limits[]` entries with `kind` (session, weekly_all, weekly_scoped, monthly_credits), `group`, `percent`, `resets_at`, `scope.model.display_name`. Plus `rate_limits_available`. Legacy keys `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`, each with `utilization` and `resets_at`. Doc strings in the binary: strings lines ~329300–329330.
- `/api/oauth/usage` (`mod.rs:645-651`): same legacy keys, no `limits[]`.

### Reset-grant system found in the binary (not in Perch)

Source: the binary's string table, around byte offsets 162309168 and 353716680 (a `python3` window dump; `strings` output lines ~407795–407825 of `claude-strings.txt`). The field names are real. The nesting and the claim request are inferred, not recovered.

- **Status fields** (snake_case on the wire, camelCase in the client): `extra_usage_state`, `resets_total`, `resets_left`, `usable_now`, `use_requires_limit`, `percent_used`, `gives_back_weekly`, `next_grant_id`, `weekly_resets_at`, `cooldown_until`, `tenure_bucket`, `billing_path`, `billing_period`.
- **Grant fields:** `grant_id`, `holds_unused_reset`, `valid_until` (expiry), `only_if_unused_reset`, `note`.
- **Enum-like values:** tenure buckets `under_14`, `14-29`, `30-89`, `90-364`, `365+`; billing paths `claude_max_5x`, `claude_max_20x`, `google_play`, `annual`.
- **Status fetch:** `/api/oauth/usage?cedar_ember=1&skip_spend=1` (strings line 345392). Log lines "[cedar-ember] status fetch failed" and "status fetch returned a fieldless … body".
- **Claim:** log lines "[cedar-ember] claim failed", "no OAuth organization; cannot claim", and `grant_id` in the request. The claim URL is **not** recovered from the strings.
- **Command:** `/reset_rate_limits` (strings line 407825).
- **UI text:** "{resets} left", "use by {date}", "Your Fable reset can't be used right now", "this limit resets", "early use", "Fable limit", "Stop and wait for limit to reset".
- **Menu options** (rate-limit options menu): `cedar-ember-fable`, `cedar-ember-full`, `cedar-ember-session`, `cedar-ember-spent`, `cedar-ember-weekly`. Telemetry: `tengu_cedar_ember_*` (`asked`, `wall`, `shown`, `selected`, `confirmed`, `result`, `give_back`), `resets_left_total`, `kinds_offered`.
- **Expiry:** `valid_until` on grants, and "use by {date}" text. So expiry is per grant, which matches the Codex model.

Inferred, not confirmed: the grant state is probably served by the `cedar_ember=1` usage read, and `weekly_resets_at` and `cooldown_until` describe when a grant can next be used.

### Other Claude credit and overage surfaces (strings only)

- **Overage credit grant (FotW):** `/api/oauth/organizations/:orgUUID/overage_credit_grant?campaign=` (strings lines 240070, 417130). Fields: `amount_minor_units`, `currency`, `redeemBy`, `needs_payment_setup`, `enable_overages`, `grant_failed`.
- **Usage-credit offer:** `usage-credit-offer` telemetry: `offer_active`, `offer_redeemed`, `headline_pct`, `days_left`, `default_bundle_id`, `first_offered_at`, `offer_arm`.
- **Other endpoints:** `overage_spend_limit`, `prepaid/credits`, `prepaid/bundles`, `prepaid/commits`, `referral/eligibility`, `referral/redemptions`, `setup_overage_billing`, `contracts/auto_reload_settings`.
- **Extra usage fields** (names only): `extra_usage`, `has_extra_usage_enabled`, `org_spend_cap_reached`, `org_level_disabled_until`, `monthly_credit_limit`.
- **Windows seen in the binary but not read by Perch:** `seven_day_oauth_apps`, `seven_day_cowork`, `seven_day_omelette` (purpose unverified), `blocked_five_hour`, `blocked_seven_day`, `blocked_opus`, `seven_day_overage_included`.

### Not confirmed

- Whether any grant is live for a given account. Needs a live read.
- The claim endpoint and its request body.
- What `seven_day_omelette` is.

## 2. Codex

### Sources

- `codex app-server generate-json-schema` (0.166.0), output in `/private/tmp/claude-501/-Users-hwiii-Github-perch/e98e1132-45b8-4d30-88af-4fa39175a596/scratchpad/research/codex-schema/v2/`. Files used: `GetAccountRateLimitsResponse.json`, `GetAccountResponse.json`, `ConsumeAccountRateLimitResetCreditParams.json`, `ConsumeAccountRateLimitResetCreditResponse.json`, `AccountRateLimitsUpdatedNotification.json`.
- Source at `997204b`: `codex-rs/app-server-protocol/src/protocol/v2/account.rs` (structs and params) and `codex-rs/app-server/src/request_processors/account_processor/rate_limit_resets.rs` (backend lookup and consume).
- Perch: `crates/perch-core/src/usage/mod.rs:700-922`, `redeem.rs`, `packages/web/src/stock-ui/status/usage.tsx:41-44, 209-259`.

### `account/rateLimits/read` (`GetAccountRateLimitsResponse`)

- `rateLimits` (required): one `RateLimitSnapshot`. Its fields: `limitId`, `limitName`, `normalModelSlug`, `planType`, `primary` and `secondary` (`usedPercent`, `windowDurationMins`, `resetsAt`), `credits` (`hasCredits`, `unlimited`, `balance`), `individualLimit` (`limit`, `used`, `remainingPercent`, `resetsAt`), `rateLimitReachedType`, `spendControlReached`.
- `rateLimitsByLimitId`: map keyed by metered `limit_id`, e.g. `codex`.
- `rateLimitResetCredits`: `availableCount` (required) and `credits` (nullable list; `null` means only the count is known).
- Each reset credit: `id`, `grantedAt`, `expiresAt` (nullable, unix seconds), `status` (`available`, `redeeming`, `redeemed`, `unknown`), `resetType` (`codexRateLimits`, `unknown`), `title`, `description`.
- `ordinaryUsageAllowed`: backend permission. Null means unavailable.
- `rateLimitUpsell`: opaque backend banner, snake_case inside.
- `accountId`.
- Request params (`GetAccountRateLimitsParams`): `supportsLunaReserve`, `excludeResetCreditDetails`. Perch sends no params, so the detailed credit list is requested.

### `account/read` (`GetAccountResponse`)

- `requiresOpenaiAuth`, and `account` (nullable) with `type`:
  - `chatgpt`: `email`, `planType`, `workspaceName`.
  - `apiKey`, `amazonBedrock` (`usesCodexManagedCredentials`), `gcp`.

### Consume

- Method `account/rateLimitResetCredit/consume`. Params: `idempotencyKey` (required), `creditId` (optional; backend picks next if absent).
- Outcomes: `reset`, `nothingToReset`, `noCredit`, `alreadyRedeemed`.

### Perch's use vs. the payload

- `codex_reset_credits` (`mod.rs:829-846`): counts credits with status `available` and not expired, takes the max with `availableCount`. Expiry is used for the filter but not shown.
- `redeem.rs`: picks the soonest-expiring available credit.

## 3. Fields in the payloads that Perch does not show

### Codex

| Field | Where | Note |
|---|---|---|
| Per-credit `expiresAt` | `rateLimitResetCredits.credits[]` | Used for filtering only. Not displayed. This is the expiry gap. |
| Per-credit `grantedAt`, `title`, `description`, `resetType`, `status` | same | Only the count is shown. |
| `status` `redeeming` | same | Counted as not available. Shown nowhere. |
| `credits` null vs list | `rateLimitResetCredits` | Perch uses the max of the two. |
| `credits.balance`, `hasCredits`, `unlimited` | `rateLimits` | Codex credit balance. Not shown. |
| `individualLimit` | `rateLimits` | Used only when there are no windows. |
| `rateLimitReachedType`, `spendControlReached` | `rateLimits` | Why the account is blocked. Not shown. |
| `limitId`, `limitName`, `normalModelSlug`, `planType` on the snapshot | `rateLimits` | Bucket name not shown. |
| `rateLimitsByLimitId` other buckets | top level | Only `codex` is read. |
| `ordinaryUsageAllowed` | top level | Backend permission. Not read. |
| `rateLimitUpsell` | top level | Backend banner. Not read. |
| `accountId` | top level | Not read. |
| `email`, `workspaceName`, `requiresOpenaiAuth` | `account/read` | Perch shows label from the config dir, not the email. |
| `AccountRateLimitsUpdatedNotification` | push | Perch polls with a 180 s cache. |

### Claude

| Field | Where | Note |
|---|---|---|
| Reset-grant state: `resets_total`, `resets_left`, `usable_now`, `use_requires_limit`, `gives_back_weekly`, `next_grant_id`, `weekly_resets_at`, `cooldown_until`, `tenure_bucket`, `billing_path`, `billing_period` | `cedar_ember=1` usage read (inferred) | Not read. |
| Grant `grant_id`, `valid_until`, `holds_unused_reset`, `only_if_unused_reset`, `note` | same | Expiry is `valid_until`. Not read. |
| `monthly_credits` group | `get_usage` `limits[]` | Dropped by `claude_cli_windows` (`mod.rs:588-612`). |
| `scope.surface`, `scope.model.id` | `get_usage` `limits[]` | Only `display_name` used. |
| `seven_day_oauth_apps`, `seven_day_cowork`, `seven_day_omelette`, `blocked_*`, `seven_day_overage_included` | `/api/oauth/usage` | Not read by `claude_legacy_windows` (`mod.rs:671-686`). |
| `extra_usage` family, `has_extra_usage_enabled`, `monthly_credit_limit` | `/api/oauth/usage` (inferred) | Not read. |
| FotW overage grant, usage-credit offer, prepaid, referral | separate endpoints | Not read. |

## Open questions

1. Is the cedar-ember grant live for any account in December 2026? Only a live read settles this.
2. What is the claim endpoint and body?
3. Does `seven_day_omelette` correspond to the Fable weekly window?
4. Does Codex's `credits` balance matter for the status bar?

## Method notes

- Binary strings by `strings -n 6`, then `python3 -I` windows around exact byte patterns (`grep` on this machine is ugrep and rejects the wide regex).
- Codex schema generated read-only into a scratch directory. The source was read through `gh api` at the pinned commit.
