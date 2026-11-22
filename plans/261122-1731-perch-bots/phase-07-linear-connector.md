---
phase: 7
title: "Linear"
status: pending
priority: P2
effort: "2-3d"
dependencies: [2]
---

# Phase 7: Linear

## Goal

A bot takes jobs from Linear: an issue assigned to it, labelled for it, or a mention in a comment; replies as a comment.

## Requirements

- A personal API key in the secret store (an OAuth app is a later option); GraphQL polling by `updatedAt` for the
  chosen team, deduplicated by comment and issue ids.
- Allowlist by Linear user id; the refusal note is a comment.
- The job's sub-session report is posted as a comment and the issue link is in its task.

## Tests

Recorded-response unit tests; a live check on the owner's test team.

