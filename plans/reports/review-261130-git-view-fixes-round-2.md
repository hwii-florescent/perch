# Review round 2

pi (openai-codex/gpt-6.2-sol) failed: `Codex error: The usage limit has been reached`. Fallback reviewer: the code-review skill at high effort on main...HEAD (after commit 578eb116).

Verdict: REQUEST_CHANGES (4 important, 4 nit). Findings and what was done:

1. important, `packages/web/src/gitReviewStore.ts:348`, `crates/perch-native/src/git/store.rs:420`: file reads begun for an older listing counted toward the six-read cap; dropped on return without a state change, so the visible files of the new listing could stay "Loading…". **Fixed**: a new whole-diff request settles the workspace's pending file reads (web `loadDiff`, native `load_diff`). Tests extended in both stores.
2. important, `gitReviewStore.ts:207`: settling an older read of the same path deleted the newer read's asked-once entry. **Fixed** by 1: no older read of a path is pending once a new listing is asked for.
3. important, `source_control.rs:2365`: an added or deleted binary file kept both paths (a binary diff prints no `---`/`+++`), so a picture asked for a side that does not exist. **Fixed**: the `Binary files /dev/null and …` / `… and /dev/null differ` line clears that side. Test `an_added_or_deleted_binary_file_names_no_side_it_does_not_have`.
4. important, `source_control.rs:794`: `fill_sizes` ran two `git cat-file -s` per binary file in sequence. **Fixed**: one `git cat-file --batch-check=%(objectsize)` per diff; working-tree sides from the file system. Covered by the listed-comparison test's sizes (13 → 15).
5. nit, `crates/perch-native/src/git/store.rs:156`: native shows one plain sentence for every failed comparison, the web a sentence per error code. **Not changed**: the native answer channel carries the message only, not the code; both show plain words and never Git's text, which is the acceptance criterion.
6. nit, `server/git.rs:733`: the 8 MiB picture bound was unreachable past the 4 MiB Git output bound. **Fixed**: `MAX_BLOB_BYTES` and native `PICTURE_BYTES` are 4 MiB.
7. nit, `source_control.rs:824`: a symlinked picture's size was the link's. **Fixed**: `fs::metadata` (follows the link, as `side_bytes` does).
8. nit, `stock-ui/review/review.tsx:681`: a note on a file not read yet read "Source changed since comment". **Fixed**: it reads "Loading…" while its file is deferred. The possible scroll shift when a file above the view loads is not changed (unverified in WebKit; native keeps its anchor).
