---
title: "Tab names under crowding, and Claude's hidden banked resets"
date: 2026-12-01
summary: Tabs keep names to ~4rem; Claude reset grants need the cedar_ember usage read; usage/accounts plan drafted
---

# Tab names under crowding, and Claude's hidden banked resets

## What happened
- Tab strip hid every name with a dozen tabs open (~79pt each). Cause: `REST` in `packages/web/src/stock-ui/tabs/main.tsx` needed 4.5rem (name + resting ×), so any tab under ~6.9rem showed its icon alone.
- Fix: the name sits in its own box (`NAME`, 1.75rem basis). An unfocused tab's `REST` wraps, so its quiet × moves to a clipped line before the name does. Icon-only now starts below ~4.1rem. The focused tab keeps its × room (`REST` 3rem) and its slot stops at 5.375rem. A stack's count keeps 4.75rem.
- Tests: `tab_strip_overflow_window` now expects names at 10 tabs (71 px), the focused tab's name ending before its ×, and only the focused tab named at 30 tabs. `tab_strip_overlap_window`, `tab_rename_window`, `mods_chrome_window` and the web vitest suites pass. The drag budget holds at 3.22 ms per move with 20 tabs (release build).
- Usage research (four Haiku sub-sessions plus live checks): Claude Code 2.1.334 has banked reset grants (`cedar_ember`). `get_usage` returns the key as null; the grants come only from `/api/oauth/usage?cedar_ember=1&skip_spend=1`, and they are claimed with `POST /api/organizations/{org}/reset_rate_limits`. Codex already sends a per-credit `expiresAt` that Perch drops.
- Side finding: Perch's Claude HTTP fallback finds no OAuth token on this Mac. The `Claude Code-credentials` item holds only `mcpOAuth`, and `~/.claude/.credentials.json` does not exist.

## Decision
- Owner direction amends DECISIONS.md "The tab strip behaves like a browser's" (2026-11-21).
- Switch accounts by choosing a config dir at launch (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`). Never copy, refresh or hot-swap credentials, because refresh tokens rotate and copies race.

## Next steps
- Owner answers the four questions in plans/261201-1721-usage-bar-accounts/plan.md.
- Phase 1: find where Claude Code 2.1.33x stores its OAuth token, then show resets with their expiry for Claude and Codex.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
