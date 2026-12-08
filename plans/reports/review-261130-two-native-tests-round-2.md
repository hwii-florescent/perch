Both root causes check out. The Keyboard fix scrolls the real settings pane before clicking and preserves the Escape, save, and shortcut-remapping assertions. `b967aad1` added a second line to each Compare option, making the old no-scroll expectation stale.

1. **Important — `crates/perch-native/tests/select_popup_frames.rs:98`: The plain-label cases don’t backstop the deferred Compare width check.** Compare’s nested labels don’t match the probe, but both plain-label demo states also have a selected tick. Since `justify-between` pins that tick to the right padding and the test takes the rightmost probe, stretching the open demo popup to its field width can still pass. Deferring a Compare-specific probe is reasonable once a plain-label case actually checks intrinsic width. A test-only fixture with no selected tick can do that without regenerating parity references.
2. **Important — `crates/perch-native/tests/select_popup_frames.rs:119`: The new assertion catches a cap that is too high, but not one that is too low.** If Select capped Compare at 240 px instead of 320 px, the limit check would pass, the rows would still overflow, and the scrollbar gutter would still match. Assert the expected settled height from the content and the intended cap, accounting for available window space, rather than using the measured popup height to decide what should fit.

`git diff --check main...HEAD` passed. I did not run the native harnesses because they write files.

VERDICT: REQUEST_CHANGES
