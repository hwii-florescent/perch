The branch delivers the Phase 4 spike, with a corpus, measurements, and a recommendation. The chat integration, two-client hostile-input tests, and parity state are correctly deferred until owner approval. `protocol.rs` and `protocol.ts` are unchanged. The spike’s safety checks and size estimate need changes before the recommendation can support that decision.

1. **Important — `plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/rust/src/bin/bench.rs:120` and `rust/src/bin/draw.rs:8`.** The comparison tools use usvg’s default image resolver on untrusted SVG. If a candidate preserves a reference to a readable local image, the harness can read it and copy its pixels into a generated PNG before the scan reports anything. Use the proposed pipeline’s deny-all resolver for comparison renders too, and label raw SVG artifacts as unsafe to open directly.

2. **Important — `plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/rust/src/bin/pipeline.rs:324` and `:408`.** The checks can pass when nothing useful is drawn. Replacing the converter’s output with an empty, valid SVG would pass the hostile-diagram assertion and be reported as successful for the plain corpus. Even a fontless draw error is only recorded in JSON. Make the corpus check fail on draw errors and assert visible output for known-good Mermaid and TeX fixtures.

3. **Important — `plans/261130-2054-rich-visuals-in-chat/phase-04-spike-findings.md:12` and `:105`.** The owner is asked to approve about **+16 MB** for the combined converter, but the size table lists **16.3 MB** for limited-feature Mermaid alone and **3.5 MB** for TeX with usvg. The checked-in size probe builds full-feature Mermaid, so it cannot reproduce the proposed configuration. Record a same-build baseline and delta for the combined, limited-feature converter; the two standalone sizes cannot establish that delta.

4. **Important — `plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/qjs/src/main.rs:69` and `:89`.** The QuickJS fallback is timed without the native task deadline, and only warm medians are reported. A call that exceeds 500 ms can be hidden by the median even though native Perch would interrupt that call. Report the slowest call and timeout count under the native budget, or qualify the finding as an unconstrained benchmark.

5. **Important — `plans/261130-2054-rich-visuals-in-chat/spike-diagrams-math/js/build.mjs:26` and `qjs/src/main.rs:89`.** MathJax returning an SVG string is treated as successful rendering. A read-only check of the existing bundle confirmed that the recursive-macro fixture returns an `merror` SVG, which the checked-in results mark `ok: true`. A regression that turns an ordinary formula into an error picture would also pass. Count those separately from rendered formulas.

`git diff --check` and JavaScript syntax checks passed. I did not rebuild or run the Rust tests because the review was read-only.

VERDICT: REQUEST_CHANGES
