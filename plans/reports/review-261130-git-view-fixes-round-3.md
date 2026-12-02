# Review round 3

pi (openai-codex/gpt-6.2-sol) failed: `Codex error: The usage limit has been reached`. Fallback reviewer: the code-review skill at high effort on main...HEAD (after commit 8d16b113).

Verdict: REQUEST_CHANGES (2 important, 5 nit). Findings and what was done:

1. important, `crates/perch-core/src/source_control.rs:3262`: inserting the new binary-sides test took the `#[test]` attribute of `unified_parser_preserves_no_hunk_paths_spaces_and_quoted_utf8`, which stopped running (and clippy warned of dead code). **Fixed**: the attribute is back; source_control runs 23 tests.
2. important, `packages/web/src/gitReviewStore.ts:347`, `crates/perch-native/src/git/store.rs:415`: after a switch to another comparison failed, the old listing stays shown and its files were read against the failed comparison and merged in. **Fixed**: a listed file is read only while the diff is ready (the shown listing answers the last comparison asked for). Tests in both stores.
3. nit, `gitReviewStore.ts:354`: a read that could not be sent was still marked asked. **Fixed** on the web (marked only once sent). Native checks `ready` before marking, and a lost read is cleared by `on_lost`; a new snapshot after reconnecting asks again.
4. nit, `server/git.rs:175`: binary files ran `review_source` (which always fails on them) before the listing went out. **Fixed**: binaries are skipped.
5. nit, `review.tsx:680`: a note on a file never scrolled to read "Loading…" for good. **Fixed**: it reads "Shown when its file is read".
6. nit, `gitReviewStore.ts:607`: the missing-ref wording is reached only for malformed names; a well-formed missing ref gets the generic sentence, as on native. **Not changed**: both clients show plain words, never Git's.
7. nit, `GitDiffView.tsx:89`: a picture re-exported at the same byte size in a comparison whose other changes are binary keeps its old picture until the comparison changes (binary sides have no revision). **Not changed**: noted with a ponytail comment; a blob id per side is the upgrade.
