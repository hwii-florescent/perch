# Review round 1: stopped bot chat

pi (openai-codex/gpt-6.2-sol) failed at start: "Codex error: The usage limit has been reached". Fallback used: Claude's code-review skill, high effort, main...HEAD. Five findings, all nits, no blocker or important:

1. chat.tsx data-state stays "connecting" for a stopped bot (rejected: a contract attribute that e2e and clones read; the task is the words the person sees).
2. BOT_STOPPED wording drops "where that has one" from the core's refusal (rejected: the task fixed the wording; every bot row with a state has Start; comment reworded).
3. sendState.ts imported BOT_STOPPED mid-file (fixed).
4. Test pinned to the core's reason prose (fixed: it waits for a non-empty reason).
5. Stopped is read from the inbound state, so "Connecting to CLI…" shows for one round trip first (accepted: unknown stays shown as unknown until the core answers).

VERDICT: APPROVE
