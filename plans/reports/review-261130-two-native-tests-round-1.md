The Keyboard fix addresses the missed click without weakening the recording assertions. The Select failure is consistent with the taller Compare rows added in `b967aad1`, but the new test can pass with a wrongly sized popup.

1. **Important — `crates/perch-native/tests/select_popup_frames.rs:96` — The Compare width check no longer measures its text.** Described options nest their labels, so none match the direct-child `select-option-label` probe. Only the selected tick remains, and `justify-between` keeps it at the row’s right padding regardless of popup width. A Compare popup stretched to a wider size that still fits inside the window would pass. Measure the intrinsic width of each row’s label and description, including the tick and gap where applicable, rather than using the tick’s laid-out position.
2. **Important — `crates/perch-native/tests/select_popup_frames.rs:117` — The actual popup height determines whether the test expects overflow.** If the 320 px cap regressed to 321 px, Compare’s 320.5 px of content would fit, `needs` would become false, and `target-tab` would accept the missing scrollbar. The 88-file cases would still overflow. Derive the expectation from the intended height limit, or assert that limit independently.

`git diff --check main...HEAD` passed. I did not run the native harnesses because they write files.

VERDICT: REQUEST_CHANGES
