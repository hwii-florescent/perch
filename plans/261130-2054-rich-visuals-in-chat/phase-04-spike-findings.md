# Phase 4 spike: diagrams and math without a DOM

**Result, 2026-11-30.** Native can draw Mermaid diagrams and TeX formulas with no web view. A converter turns the text
into an SVG that holds only shapes, and both clients draw that SVG as a picture: usvg on native, an `<img>` on the
web. Two converters work today: Rust crates in perch-core (merman for Mermaid, latex-rust for TeX), or JavaScript
bundles (T3's pele, MathJax) run in the native client's QuickJS. Both are fast enough by a wide margin. They differ in
binary size, fidelity and where the work runs.

**Recommendation: build, with the converter in perch-core.** merman lays out Mermaid, latex-rust typesets
`$$...$$`, and usvg rewrites both into path-only SVG. The core serves the same picture to native, the web, the
phone and remote viewers, and no client needs a font, a script engine or a sanitizer for it. The cost is binary
size: about +19 MB on perch-core for the common diagram types plus TeX, measured as one build against a baseline
(perch-core is 30 MB today; the installed app is 103 MB). If the owner rejects that cost, the fallback is pele in
both clients (+0.7 MB of JavaScript), with the trade-offs below. Phase 4's build still needs the owner's yes.

Spike code, corpus, raw results and pictures: [spike-diagrams-math/](spike-diagrams-math/).

## What was measured

- **Corpus** ([spike-diagrams-math/corpus/](spike-diagrams-math/corpus/)):
  - Ten diagrams an agent would write: two flowcharts (one with subgraphs), sequence, class, state, ER, gantt, pie,
    mindmap and gitGraph.
  - Ten formulas (fractions, sums, integrals, matrices, `aligned`, `cases`, limits, Maxwell).
  - Hostile inputs:
    - HTML labels, quoted and unquoted: `<img onerror>`, `<script>`, `<iframe>`, `<a href=javascript:>`,
      `<foreignObject>`.
    - `click` callbacks, `javascript:` and remote links, and `style` or `classDef` with remote `url()`.
    - An `init` directive with `securityLevel: loose` and `themeCSS` that imports remote CSS.
    - TeX with `\href{javascript:...}`, `\url`, `\htmlClass`, `\includegraphics`, a self-expanding
      `\def` and a 100,000 em `\rule`.
- **Speed:** the first call, then the median of warm calls per file: 15 runs in Rust, 6 in QuickJS (with the slowest
  call too), 10 in Node.
  Release builds on this Mac (Apple silicon). Other sub-sessions were compiling at the same time, so treat the
  figures as indicative; repeat runs moved by up to 3x on the slowest file.
- **Memory for ten diagrams:**
  - Rust: a counting allocator gives the peak and the bytes still held while the ten SVGs are kept. The pipeline is
    measured twice: built new for the ten and sampled while it is still live (fonts, renderer and label cache
    included), and again on the warmed one.
  - QuickJS: the runtime's `malloc_size` after a full collection, with the bundle loaded, and again with ten SVGs
    kept.
- **Drawability:** each SVG parsed by usvg 0.46 (the native client's engine, from perch's `Cargo.lock`) with the
  system fonts and every image reference refused, drawn to PNG by resvg, and looked at.
- **Safety:** each SVG scanned for script, event handlers, `<a>`, `href` or `url()` pointing outside the picture,
  `<foreignObject>`, `<image>` and `@import`.
- **QuickJS:** runs use quickjs-jit at gpui-shell's pinned revision (`96593cd`) with a plain `Runtime`. The mod
  engine also runs that build as the interpreter, without the JIT
  (`vendor/gpui-kit/crates/shell/src/engine/quickjs/mod.rs`, "HERDR: the plain interpreter").
  - Each call runs under the engine's deadlines (5 s to load, 500 ms for a task), enforced by an interrupt handler
    that the harness first proves stops an endless loop.
  - Calls over a render's 50 ms are counted.
  - A result counts as a success only if it passes the pipeline's own checks
    ([picture.rs](spike-diagrams-math/rust/src/picture.rs)): nothing unsafe in the raw output, readable by usvg
    with image references refused, within the client's 16,384 size limit, and visible ink when drawn with no fonts.
  - A MathJax error picture (`merror`) and an undefined command (its name drawn in red) count as failures.
- **Build:** the Rust crate links merman with the feature set proposed for perch-core (11 diagram types, the
  cytoscape layout, no ELK), the same as the size probe, so its checks run the build being recommended.

## Mermaid renderers

| Renderer | Licence | Types (corpus) | Warm ms per diagram | Ten diagrams | usvg draws it | Hostile input |
| --- | --- | --- | --- | --- | --- | --- |
| **merman 0.11** (Rust; [Zed's Mermaid backend](https://github.com/zed-industries/zed/pull/57644), per its README) | MIT or Apache-2.0 | 34 diagram features; 10/10 | 0.3–7.7 (first 13) | peak 1.0 MiB, 0.5 MiB kept, 508 KiB SVG | Yes, but labels are clipped with the default font (see below) | Refuses unquoted HTML labels. Strips the tags from quoted ones, keeping bold and italic. Drops `javascript:` links. Keeps a `click` to an `https` URL as `<a href>`. |
| merman + pinned font + usvg rewrite (the proposed pipeline) | as above | 10/10 | 0.9–10.1, rewrite included (first 13) | built new: peak 6.9 MiB, 6.3 MiB kept with the pipeline live; warmed: peak 2.4 MiB, +1.9 MiB kept; 1.25 MiB of SVG | Yes, with no fonts at all | Nothing left: no link, script or reference. |
| **pele 1.13** (JS, T3's choice) in QuickJS | MIT | every Mermaid 12.1 type; 10/10 | 0.2–3.3, slowest call 3.6 (load 51–54 ms) across three runs; none over 50 ms, none interrupted at 500 ms; 10/10 pass every check | heap 3.9 MiB loaded, +0.06 MiB for ten | After its CSS variables are replaced | Refuses unquoted HTML and `style ... url()`. Output has no link, handler or reference. |
| pele in Node (V8), for scale | | 10/10 | 0.06–1.1 | | | |
| mermaid-svg 0.7 (Rust) | MIT | 23 types; 10/10 | 0.01–0.12 | 0.08 MiB | Yes | Keeps `onclick`, `javascript:` links and remote `url()`. Draws subgraphs overlapping and outside the frame. |
| mermaid-rs-renderer 0.3 (Rust) | MIT | 23 types; 10/10 | 0.03–131; its two flowcharts took 130–260 across runs | 0.8 MiB | Yes; odd edge routing | Keeps `onerror`, `javascript:` links and remote `url()`. |
| ferrigura 0.11 (Rust) | MIT | no gitGraph; 9/10 | 0.02–0.8 | 0.8 MiB | **No**: shapes come out black and edges are missing (CSS usvg lacks). Fonts are embedded as `@font-face` data, which usvg ignores. | Turns `javascript:` links into `about:blank`; keeps `https` ones. |
| beautiful-mermaid 1.1 (JS) | MIT | 6 types; 1/10 ran | | | | Its SVG `@import`s Google Fonts. Its ELK worker shim failed outside a browser. Rejected. |
| flowmaid 0.40 (Rust) | **GPL-3.0** | | | | | Not tried: licence. |
| mermaid.js, mermaid-cli | MIT | | | | | Need a DOM, or Chromium through Puppeteer. Not candidates. |

Pictures: [merman with its default font](spike-diagrams-math/shots/merman-default-font-class-clipped.png);
[merman with a pinned font, rewritten](spike-diagrams-math/shots/merman-pinned-font-flattened-class.png) and
[with subgraphs](spike-diagrams-math/shots/merman-pinned-font-flattened-subgraphs.png);
[mermaid-svg's subgraphs](spike-diagrams-math/shots/mermaid-svg-subgraphs-broken.png);
[ferrigura under usvg](spike-diagrams-math/shots/ferrigura-under-usvg-black.png);
[pele from QuickJS](spike-diagrams-math/shots/pele-quickjs-flowchart.png);
[the hostile labels after the pipeline](spike-diagrams-math/shots/merman-flattened-hostile-labels.png).

## TeX renderers

| Renderer | Licence | Warm ms per formula | Ten formulas | Output | Hostile input |
| --- | --- | --- | --- | --- | --- |
| **latex-rust 2.1.1** (Rust; 3.x needs Rust 1.99) | MIT or Apache-2.0; STIX Two Math (OFL) built in | 0.04–0.07 | peak 0.2 MiB, 96 KiB SVG | Glyph paths only; no font needed to draw. [Picture](spike-diagrams-math/shots/latex-rust-matrix.png). | Refuses `\href`, `\url`, `\htmlClass`, `\includegraphics` and `\def` as unknown commands. The huge `\rule` gives an SVG usvg rejects, which also fails safe. |
| mathra 1.12 (Rust) | MIT or Apache-2.0, fonts OFL | 0.04–0.08 | 0.1 MiB | Paths, plus speech in `<title>` and the source and a JSON tree in `<metadata>` | Accepts everything. The `javascript:` text survives as inert metadata. |
| MathJax 3.2 (JS) in QuickJS | Apache-2.0 | 4.1–7.6, slowest call 24–50 across three runs (load 54–58 ms; 1.6 MiB bundle). One call reached 50.4 ms in one run, with the machine's load average at 22; none interrupted | heap 5.3 MiB loaded, +0.2 MiB for ten | Paths; 10/10 formulas pass every check. [Picture](spike-diagrams-math/shots/mathjax-quickjs-matrix.png). | Loaded with `base`, `ams`, `newcommand` and `noundefined` only. `\href`, `\url`, `\htmlClass` and `\includegraphics` are unknown, so each comes out as its name in red, counted as a failure; no output carries a link, script or reference. The `\def` bomb stops at `maxMacros` after 23 ms and returns an error picture. The huge `\rule` returns a picture 1,357,466 units square, refused as larger than the client draws (16,384). Each block gets a new TeX input, so a `\def` in one block cannot change a later one; the harness checks this, because a shared input did leak. |
| KaTeX | MIT | | | HTML and MathML only (T3 puts the MathML in a `<foreignObject>`) | GPUI cannot draw MathML. Rejected for native. |

## Why merman needs a pinned font, and what the rewrite buys

Out of the box, merman measures text for its "Recursive Variable" theme font. A client without that font draws a
wider fallback, so labels overflow their boxes and get clipped (picture linked above). The pipeline in
[`rust/src/bin/pipeline.rs`](spike-diagrams-math/rust/src/bin/pipeline.rs) fixes this in three steps:

1. **Measure:** merman measures every label with one font, shaped by rustybuzz, and names that font in the SVG. The
   spike used the system's Helvetica Neue; a build would bundle one OFL font in perch-core so every host gives the
   same picture.
2. **Rewrite:** usvg parses the SVG with only that font. Its image resolver refuses every `href`, so no file is read
   and no picture decoded. The SVG is then written back with text turned into paths, to three decimals.
3. **Check:** the result is drawn with an empty font database, and it looks the same. The pipeline fails if a plain
   corpus file does not convert, does not draw, or draws almost nothing. Unsafe output is neither written nor drawn.

The rewrite is the sanitizer as well. usvg's tree has no notion of links, script, event handlers, foreign objects or
style sheets, so whatever the source said, the output is groups, paths, clip paths and gradients. The spike's tests check five things:
- `flattening_is_what_makes_a_hostile_diagram_safe`: merman's own output for the hostile file still carries a link,
  and the rewrite removes it while still drawing the diagram.
- `every_label_survives_as_ink_inside_its_box`: each of the flowchart's 17 labels (23 lines) draws ink where merman placed it,
  with no fonts and no `<text>` left. The same check fails on a rewrite that has no font and drops the labels.
- `a_formula_draws_without_fonts_and_an_empty_picture_is_caught`: a formula draws with no fonts, and an empty
  picture counts as no ink.
- `a_picture_too_large_to_draw_is_refused`: the 100,000 em `\rule` does not come out.
- `offence_finds_what_a_picture_must_not_carry`: the check itself finds each kind of offence.

The cost of paths is size. A diagram is 60–200 KiB of SVG, or about 40 KiB gzipped, against 30–100 KiB from
merman directly. Keeping `<text>` would be smaller but would bring the font mismatch back on any client without
the pinned font.

## Size and dependencies

| Built (release, stripped) | Size |
| --- | --- |
| A binary with only serde_json (baseline) | 0.4 MB |
| merman, 11 common types (flowchart, sequence, class, state, ER, gantt, pie, mindmap, gitGraph, journey, timeline), cytoscape layout, no ELK | 16.3 MB |
| latex-rust + usvg with text-to-path | 3.5 MB |
| merman with every type and ELK, plus latex-rust and usvg | 27.7 MB |
| **The proposed converter** in one build: merman's 11 common types, latex-rust, usvg and rustybuzz ([size-probe/](spike-diagrams-math/size-probe/)) | **19.3 MB**, against a 0.4 MB baseline from the same crate without them: **+18.9 MB** |
| pele bundle, every type (JS, minified) | 0.7 MB |
| MathJax 3 bundle, TeX to SVG (JS, minified) | 1.6 MB |

For scale, the installed app is 103 MB, with perch-core at 30 MB and perch-native at 57 MB.

- **New crates:** merman and latex-rust bring 29 crates that perch's `Cargo.lock` does not have yet; most are
  merman's own (merman-*, dugong, manatee, roughr-merman, lalrpop-util, palette, pulldown-cmark).
- **Already in the lock:** usvg, fontdb and rustybuzz come with GPUI. perch-core does not link them today.
- **Build time:** a clean release build of the spike crate, with all six Rust candidates, took about 3 minutes.

## Where it would run, and what each place costs

| | perch-core, Rust (recommended) | Each client, pele and MathJax |
| --- | --- | --- |
| Native | Draws a path-only SVG with usvg (merman's SVG took 2–8 ms to parse, once per diagram). Runs no script. | Runs the bundles in the mod engine's QuickJS on the main thread: 0.2–3.3 ms per diagram and 3–6 ms per formula, well inside the 500 ms task budget. It loads 3.9 MiB (pele) and 5.2 MiB (MathJax) of heap in every runtime that uses them. Every CSS variable must be replaced with a theme colour first. |
| Web and phone | An `<img>` of the same SVG. | The same bundles in the page, loaded lazily per diagram type as T3 does. |
| Remote session | The session's core converts once. | Each viewer converts. |
| Parity | The same bytes everywhere. | The same code, but text is measured by pele's estimates and drawn with each client's fonts. |
| Look | Mermaid's own (merman follows Mermaid 12.3), recoloured with theme variables. | Pele's own, close to Mermaid's. |
| Disk | About +19 MB on perch-core (common types and TeX, one build). Shared crates perch-core already links (serde, for one) make the real delta a little smaller. | About +2.3 MB of JavaScript. |
| DECISIONS fit | Domain logic stays in Rust; clients only draw a picture (2026-11-09, 2026-11-15). | Third-party code runs inside the mod engine as an SDK part, which needs an explicit yes under 2026-11-09. |

## If the owner says build

- **Converter:** a module in perch-core with three steps:
  - It converts only closed ```mermaid fences and `$$...$$` blocks, keyed by a hash of the source and the theme
    (light or dark), and caches the result per session.
  - It returns a path-only SVG or a typed failure, and the client then shows the source with "Could not draw this
    diagram".
  - Its limits:
    - the source length (pele limits source and output size too);
    - merman's `OperationControl` deadline;
    - the output size, refusing anything usvg rejects.
- **Font:** one bundled OFL sans font for measuring.
- **merman features:** the common types only; others fall back to the source.
- **Clients:** phase 1's `uiSegments` grows `diagram` and `math` segments. Both clients fetch the picture from a
  new capability-gated core route and draw it with phase 2's picture element. An older core shows the source as
  today.
- **Tests:**
  - the hostile corpus run through the converter, the spike's `offence` check promoted to a perch-core test;
  - a parity state with one diagram and one formula;
  - a native test that a diagram row draws without a font.
- **Out of scope for the first build:**
  - inline `$...$` math inside a line of text, which needs baseline alignment in GPUI's text flow;
  - Mermaid's `click` interactions;
  - live theme switching without a refetch.

## Risks

- **merman is young:** 0.11, MSRV 1.95, a large crate. A version bump can change pictures. Pin it exactly and keep
  the corpus as a check.
- **Grammar gaps:** a diagram merman cannot parse shows its source. That is the phase's stated fallback, and better
  than a wrong picture.
- **Weight:** path-only SVG is heavy for big diagrams. Cap the output size and compress it in transit.
- **TeX coverage:** latex-rust's coverage is narrower than MathJax's; unknown commands show the source.

## Side finding for phase 2 (`perch show` of SVG)

With default options, usvg reads a local file that an SVG names in `<image href="/absolute/path.png">` and draws it.
GPUI's `SvgRenderer` (`vendor/gpui-pre/src/svg_renderer.rs`) does not set `image_href_resolver`, and neither does
`crates/perch-native/src/files/media.rs`. The spike reproduced it: an SVG naming one of its own PNGs by absolute path
drew that PNG. An agent-written SVG shown natively could therefore display any image file the viewer's account can
read. Phase 2 should draw agent SVGs with a resolver that refuses every `href`, or rewrite them in the core as this
pipeline does.

## How to run it again

The commands run from [spike-diagrams-math/](spike-diagrams-math/). Results go to a folder of your choice, and none
of it is in the workspace build.

```sh
(cd rust && cargo run --release --bin bench -- ../corpus /tmp/spike-out)     # every Rust renderer
(cd rust && cargo run --release --bin pipeline -- ../corpus /tmp/spike-out)  # the proposed pipeline; fails if output is unsafe
(cd rust && cargo test --release --bin pipeline)                             # offence check and hostile-diagram test
(cd js && npm ci && node build.mjs && node bench-node.mjs ../corpus /tmp/spike-out)
(cd qjs && cargo run --release -- ../js/bundles ../corpus /tmp/spike-out)    # pele and MathJax in QuickJS
(cd rust && cargo run --release --bin draw -- /tmp/spike-out/qjs-mathjax)    # draw a folder of SVGs, images refused
(cd size-probe && cargo build --release && cp target/release/size-probe /tmp/without \
  && cargo build --release --features converter && ls -l /tmp/without target/release/size-probe)
```

The raw numbers from this run are in [spike-diagrams-math/results/](spike-diagrams-math/results/).

## Unresolved questions

1. Is about +19 MB on perch-core acceptable for Mermaid and TeX, or should the build use pele and MathJax in the
   clients (+2.3 MB of JavaScript) and accept pele's text estimates and a script engine doing the work?
2. Which OFL font should perch-core bundle for measuring? The spike used the system's Helvetica Neue.
3. Is display math (`$$...$$`) enough for the first build, or is inline `$...$` wanted too?
