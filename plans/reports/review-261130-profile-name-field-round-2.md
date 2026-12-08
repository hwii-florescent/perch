Round 2 fixes the direct `w-full` case and stops the override at wrapping rows, but it still rewrites flex bases in nested rows whose width is already determined.

1. **Important — `crates/perch-native/mods-runtime/react/gpui.mjs:914`.** An inherited `wraps` flag bypasses the width and alignment checks. Put an auto-width column inside an `items-end` column, give it a 400 px-wide sibling to the row, and let the row fill the inner column with `w-full` or default stretch. Two `flex-1 min-w-0` children with content widths of 180 px and 20 px should each get 200 px. HEAD rewrites both bases to `auto`, yielding 280 px and 120 px instead. A read-only probe confirmed the override on HEAD but not on `main`, including with explicit `self-stretch`.

2. **Nit — `crates/perch-native/mods-runtime/react/test/gpui.test.mjs:302`.** The nested-wrap test never sets the inherited flag: the inner column is itself stretched by its parent. I reintroduced the inherited-wrap bug in memory and the suite still passed. Put the inner column under `items-end` and leave its wrapping child stretched so the test actually exercises propagation.

The Node suite had 18 passes and 26 skips. The profile regression assertion failed with `main`’s implementation loaded in memory. The Start folder picker retains its original basis, and I found no confirmed change on the other stock screens I could probe. Direct `self-stretch` and an absolute row with both horizontal insets also retained their bases. I did not run the native test because it writes capture files; its 120 px threshold would reject the reported 18–36 px field.

VERDICT: REQUEST_CHANGES
