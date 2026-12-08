The profile fix addresses both earlier findings, but the shared rule still changes layout in two other cases.

1. **Important — `crates/perch-native/mods-runtime/react/gpui.mjs:913–919`.** An auto-width row can still have its width set by `min-width`. Put a `min-width: 600px` row in an `items-end` column, with two children that grow equally from a zero-pixel basis and have content widths of 180 px and 20 px. The browser gives each child 300 px. HEAD rewrites both bases to `auto`, which splits the same space 380/220 instead. A read-only probe confirmed that HEAD rewrites the bases and `main` leaves them alone.

2. **Important — `crates/perch-native/mods-runtime/react/gpui.mjs:914–921`.** The wrapping guard also cuts off the pre-existing absolute-box workaround. An absolute popover with only a left inset can be a wrapping flex row containing a non-wrapping search form. On `main`, the form’s growing input gets a content basis; on HEAD, it keeps its zero basis and can collapse to padding. The probe confirmed the lost override, not the rendered width. The new column rule no longer propagates, so it does not need this change to the absolute-box path.

Default stretch, `self-stretch`, `w-full`, nested stretched rows, and absolute rows with both horizontal insets kept their bases. The stock Start picker was unchanged; I found no confirmed regression on another stock screen.

The Node suite passed 18 tests and skipped 26 without web references. Loading `main` in memory failed the profile assertion; loading the round-2 implementation failed the nested assertion. I did not run the native test because it writes capture files. Its 120 px threshold would reject the reported 18–36 px field.

VERDICT: REQUEST_CHANGES
