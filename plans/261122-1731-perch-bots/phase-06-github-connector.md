---
phase: 6
title: "GitHub"
status: pending
priority: P2
effort: "3d"
dependencies: [2]
---

# Phase 6: GitHub

## Goal

A bot takes jobs from GitHub: a mention on an issue or PR, a label, a failed check, and replies as a comment.

## Requirements

- Credentials: a token the owner gives in Settings (fine-grained, the repositories chosen), kept in the secret store.
  Using the `gh` login instead is an option to check in the scout pass: it would be the person's whole account.
- Polling by `since` (notifications or issue and PR comment search per repository, check runs for failures), with
  ETags to stay inside the rate limit; catch-up after sleep is the same query.
- Allowlist by GitHub login; the refusal note is a public comment, as Orca's, so its text is kept short and neutral.
- A job started from GitHub gets a worktree on a branch named for the issue; its report is posted as a comment.

## Tests

Recorded-response unit tests; a live check on the owner's test repository.

