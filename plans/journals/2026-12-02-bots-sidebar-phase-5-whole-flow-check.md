---
title: "Bots sidebar: phase 5 whole-flow check"
date: 2026-12-02
summary: "Phase 5 done with concerns: three late-signal fixes after an agent's exit, one retry fix, native keyboard folding still open."
---

# Bots sidebar: phase 5 whole-flow check

## What happened
The whole-flow walk of the bots sidebar found that a bot's tab opened while the bot was stopped did not attach once it ran, and that a flaky bot_session_window came from output arriving after ProcessExited and flipping Exited back to Working.

## Decision
An exited agent changes only through a Started signal: signal() ignores late output and turn starts, and the title-idle path uses transition_while_running. A started bot's tab is retried until the core is found. The tooltip of a By status row gives its reason.

## Next steps
Native sidebar folding has no keyboard path (the stock screens have no Tab traversal); the owner decides. The walk used a fake source and no schedule, and Retry in native Chat is untested end to end.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
