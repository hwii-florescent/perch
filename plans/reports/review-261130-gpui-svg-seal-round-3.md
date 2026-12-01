# gpui-svg-seal review, round 3

Reviewer: Claude's `code-review` skill at high effort on `main...HEAD` (pi hung in rounds 1 and 2; see those files).
No blocker or important finding.

- pre_existing, gpui-pre window.rs:5442: a refused SVG is parsed again each frame, since `paint_svg` caches only
  successes. Open: GPUI already re-parsed failing SVGs each frame before this patch; caching failures is a wider change.
- nit, svg_renderer.rs:240: the pixel-cap error still reads "SVG has an invalid size". Open (as in round 2).
- nit, media.rs:737: the test wrote its relative-path PNG into the crate folder. Fixed: it now goes to the ignored
  `target/` (`../../target/perch-gpui-svg-<pid>.png`), and the test still fails when the seal is removed.
- nit, DECISIONS.md:74: "approved 2026-12-01" questioned. Rejected: the owner's entry is docs/DECISIONS.md:33
  ("GPUI's SVG drawing reads no local file"), on main in 109d1164, and the task names it.
- nit, text_view.rs:287: the comment overstated what the text view refuses. Fixed: it now says only file or URL
  references are refused, and inline pictures GPUI does not draw stay blank.
