# gpui-svg-seal review, round 2

pi (openai-codex/gpt-6.2-sol, --thinking high, read and bash tools) printed nothing in 45 minutes and again in 30 minutes
(the second time with PAGER and GIT_PAGER set to cat). Between the runs a one-line prompt to the same model answered "ok", so
the model is reachable but the review run hangs. Round 1 ended the same way, followed by "Codex error: The usage limit has been
reached". Fallback: Claude's `code-review` skill at high effort on `main...HEAD`.

## Fallback review (code-review skill, high effort, main...HEAD), round 2

No blocker or important finding; six nits.

- Pixel-cap error reads "SVG has an invalid size" (svg_renderer.rs:240). Kept: `usvg::Error` has no closer variant and changing GPUI's error type would widen the patch; the reason is logged at debug level.
- An inline picture whose size cannot be read refuses the whole SVG (svg_renderer.rs:383). Kept on purpose: it is `sealed_svg`'s rule (a few bytes can claim any size), now written in THIRD_PARTY_NOTICES.
- The refusal log ran on every frame for a painted icon (svg_renderer.rs:236). Fixed: `log::debug!`.
- A failing test could leave its PNG in the crate directory (media.rs:737). Fixed: `centre` returns an Option, so both files are removed before any assert.
- The new hunk was not rustfmt-clean for edition 2024. Fixed: rustfmt touched only that hunk.
- `sealed_tree`'s doc said every SVG "handed" is parsed there, but `measure_text_width` builds text-only SVG. Fixed: the doc now says every SVG "this renderer draws".
