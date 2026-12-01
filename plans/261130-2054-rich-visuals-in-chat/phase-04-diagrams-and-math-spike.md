# Phase 4: diagrams and math (spike first)

Status: done, reviewed by pi openai-codex/gpt-6.2-sol (REQUEST_CHANGES, round 3), 2026-11-30. The round-3 findings were fixed in fd6fdc7c and not reviewed again (the gate allows three rounds).

Agents write Mermaid and TeX in replies. Drawing them needs a layout engine and a typesetter, and neither exists in
GPUI. The web could add libraries (T3: `pele` and KaTeX in `apps/web/src/components/chat/MermaidDiagram.tsx`; Orca:
mermaid in `src/renderer/src/components/editor/diagrams/` and `comment-markdown/chat-markdown-math-rendering.ts`),
but a web-only renderer breaks native-first parity. So this phase starts with a spike and may end with "do not build".

Until it lands, the guide tells agents to render a diagram to SVG with tools on the machine (`dot -Tsvg`, `mmdc`)
and `perch show` it (phase 2), and to write math as plain text or a picture.

## Spike

1. List renderers that turn Mermaid text into SVG without a DOM, and TeX into SVG or MathML: licence, size, speed, and
   what each does with Mermaid's `click`, links and HTML labels. Start from T3's `pele` (lazy per diagram type).
2. Try the best candidate where it would run in Perch: in the core (no JS engine there today), or in the native
   client's QuickJS as a job off the render path (no JIT; the 500 ms task budget applies). Measure milliseconds per
   diagram and memory for ten diagrams.
3. Write the result into this plan folder with a recommendation.

**Result (2026-11-30):** native can draw both with no web view. Recommendation: build, with merman (Mermaid) and
latex-rust (TeX) in perch-core and usvg rewriting their SVG to paths only; the owner decides on about +19 MB on
perch-core first. Numbers, pictures and the alternative (pele in both clients): [phase-04-spike-findings.md](phase-04-spike-findings.md).

## If the spike says build

- One place turns a closed ```mermaid` fence or a `$$...$$` block into SVG, and both clients draw that SVG as a
  picture (phase 2's drawing), so they match and no script ever runs.
- Files to touch then: the converter (core or `crates/perch-native/src/mods/`), the segment split from phase 1
  (`markdown.mjs` `uiSegments` grows a `mermaid` segment), the web's `ChatMarkdown.tsx` for the same segment, and the
  guide.

## Validation

- The spike's numbers, written down.
- If built: a test that a hostile diagram (`click` callbacks, `javascript:` links, HTML labels with `<img onerror>`)
  yields an SVG with no script, link or external reference, on both clients; a parity state with one diagram.

## Risks

- Mermaid's grammar is large and moves; a partial renderer draws some diagrams wrong. Show the source with a "Could
  not draw this diagram" note rather than a wrong picture.
- Bundle and memory growth on the web for a feature most messages never use: load lazily, as T3 does.
