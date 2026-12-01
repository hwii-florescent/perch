Request changes. Phase 4 delivers the renderer comparison, corpus, measurements, and recommendation. Chat integration, two-client hostile-input tests, and parity are correctly deferred until owner approval. `protocol.rs` and `protocol.ts` are unchanged.

1. **Important — [pipeline.rs:320](plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/rust/src/bin/pipeline.rs#L320).** The safety check records a failure but still writes and rasterizes the rejected SVG. If a converter regression leaves a local image reference in the output, the second parse uses usvg’s default resolver and can copy that image into a PNG before the process exits. Reject unsafe output before writing or drawing it, and use the deny-all resolver in the second parse too.

2. **Important — [build.mjs:23](plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/js/build.mjs#L23).** The MathJax fallback shares macro definitions across blocks. A read-only check of the existing bundle confirmed that a later block rendered a numeral defined by an earlier block, while the same block in a fresh runtime rendered an undefined command. That makes a formula depend on render order. Isolate definitions per block and add an order-independence check.

3. **Important — [qjs/src/main.rs:137](plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/qjs/src/main.rs#L137).** The QuickJS benchmark treats a returned string without `merror` as a successful picture. Its existing oversized-rule fixture is marked `ok: true`, and the same bundle emits an SVG over 226,000 ex on each side. A fast conversion can still produce an unusable picture. Check output dimensions and drawability separately from timing before calling the fallback viable.

4. **Important — [pipeline.rs:355](plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/rust/src/bin/pipeline.rs#L355).** The ten-diagram memory measurement starts after the same pipeline has rendered the entire corpus and populated its label cache. Allocations already held by that cache are excluded, so a regression that doubles cache memory could leave the reported peak and retained figures unchanged. Measure a fresh pipeline or label the results as incremental costs for a warmed cache.

5. **Important — [pipeline.rs:450](plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/rust/src/bin/pipeline.rs#L450).** The visual regression test checks total ink and absence of `<text>`, not whether labels survived as paths. Dropping every flowchart label could leave enough boxes and arrows to pass. Add a label-specific assertion so the test catches the regression the pinned-font rewrite is meant to prevent.

`git diff --check` and JavaScript syntax checks passed. I did not rebuild or rerun the Rust suite because the review was read-only.

VERDICT: REQUEST_CHANGES
