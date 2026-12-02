# Review round 3

pi (`openai-codex/gpt-6.2-sol`) failed: `Codex error: The usage limit has been reached`. The fallback was Claude's `code-review` skill at high effort on
`main...HEAD`.

Verdict: no blocker or important finding (APPROVE).

- pre_existing: a card message sent outside the table's lock (`ensure` sends the new card directly, and `unpin` returns
  cards) can reach a window after that card's close, leaving a card nobody waits on until it expires. This was already
  on main and is unrelated to Project answers, so it is deferred.
- nit, fixed: `Consents::current` had no production caller left; it was deleted and the tests use `snapshot`.
- nit, fixed: `tell` was a pass-through to `publish`; it was deleted and the call sites call `publish`.
- nit, fixed: the test's module doc still said to build `perch` first.
- nit, noted: `resync` drains a lagging link's queue under the table's lock; a `ponytail:` comment names the limit.
