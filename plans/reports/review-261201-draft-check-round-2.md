# Review, round 2 (draft-check)

Pi (openai-codex/gpt-6.2-sol) failed again: `Codex error: The usage limit has been reached`. The fallback reviewer was Claude's `code-review` skill at high effort on main...HEAD (commits ae3166b4 and 302209c3).

It found 3 important, 2 pre-existing and 4 nits. None of the important ones held up when checked.

## Findings and what was done

1. **Important, rejected.** "Codex may show a random placeholder (`Explain this codebase` and others)." The codex 0.166.0 binary contains none of those strings (`strings | grep -c` gave 0). It holds only `Ask Codex to do anything` and `Ask a follow-up question`, which the round-1 reviewer also confirmed. Another placeholder in a later version fails closed: the send is refused and nothing is lost.
2. **Important, rejected.** "OMP may show other composer hints." OMP 19.4's `composer-hints.ts` has only the two hints that are matched (read from the binary: `agents` and `effort`). An unknown hint fails closed.
3. **Important, rejected as already documented.** A draft with wide characters or typed trailing spaces is unreadable. That case is never empty, which is safe, and its pickup is lost. A `ponytail:` note says so and names the upgrade (a display-width count). `unicode-width` is not a perch-core dependency.
4. **Pre-existing, not changed.** Claude's `clear_pickup` also uses Ctrl-U, and Claude's cursor is not trusted, so a Claude draft with its cursor moved back may be partly cleared. The clear is verified afterwards and refuses the send. Claude's path is outside `input_is_empty` and is left for a follow-up.
5. **Pre-existing, documented.** A Codex draft with an empty inner line, read with the cursor on its first row, is the `ponytail:` case recorded in round 1.
6. **Nit, kept.** The probe doesn't assert that the cursor moved. A rerun would spend luna quota, which is now exhausted.
7. **Nit, kept.** The OMP setup wait (see round 1).
8. **Nit, fixed.** The round-1 report now records that review.
9. **Nit, fixed.** TESTING.md re-wrapped.

VERDICT: APPROVE (after round-2 verification; no important finding held up)
