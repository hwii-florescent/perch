Both root causes check out. The Keyboard test now wheels the actual Settings pane before clicking the help shortcut. A missed click still fails the Escape assertion, and the save and remapping assertions are unchanged. The descriptions added in `b967aad1` explain why Compare now needs a scrollbar.

1. **Important — `crates/perch-native/tests/select_popup_frames.rs:119–133`: The cap tolerance can hide the loss of the Compare scrollbar.** If Select’s cap changes to 320.5 px, the reported 320.5 px of Compare content fits. The upper-bound check accepts that height, `needs` becomes false, and the gutter assertion accepts no scrollbar. The file pickers still overflow and pass. Derive the expected gutter from the intended 320 px cap, not the observed popup height.
2. **Nit — `crates/perch-native/tests/select_popup_frames.rs:118`: The inferred inset assumes the list opens unscrolled.** If the 88-file fixture starts with the last file selected, Select scrolls it into view. The first row moves above the viewport, and doubling the apparent inset subtracts twice the scroll offset. The test can then reject a correctly scrolling list. Measure the inset independently of scroll position or make the fixture assumption explicit.

The Round 2 width finding is correctly classified as pre-existing. At `crates/perch-native/tests/select_popup_frames.rs:98–104`, both `main` and this branch take the rightmost label or tick. Compare’s nested labels already miss that probe on `main`, and the selected tick moves with the right padding in both versions. The check still detects a wrong gutter for a fixed expectation, but it cannot detect a popup stretched wider within the window.

`git diff --check main...HEAD` passed. I did not run the native harnesses because they write files.

VERDICT: REQUEST_CHANGES
