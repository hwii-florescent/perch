# Phase 4: diagrams and math (spike first)

Status: done, reviewed by Claude code-review skill at high effort, the fallback while pi was out of usage (REQUEST_CHANGES, round 5), 2026-11-30. Rounds 1 to 3 were pi, round 4 the lead; the lead's six round-4 findings were fixed (1d47abce to 2db26824), and round 5's findings are open (`review-261201-visuals-p4-build-round-5.md`). The spike's own review is in `review-261130-visuals-p4-round-{1,2,3}.md`.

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

## Build (owner approved 2026-12-01)

DECISIONS 2026-12-01: build in perch-core with merman (no ELK), latex-rust and the usvg rewrite, about +19 MB; Mermaid
fences and display math only (`$$…$$` and fenced `math`); inline `$…$` waits; one pinned OFL label font. The app
bundles no OFL sans (only Symbols Nerd Font), so the font is **Inter Regular** (OFL 1.1).

### Contract

- **Route:** `GET {base}diagram?lang=mermaid|math&theme=light|dark&source=<text>`, for a person's UI or device token
  only (`authorize_request`, as `visual?id=`; an agent token is refused). It answers a path-only SVG with the
  workspace-file headers (`fs::content_response`: CSP sandbox, nosniff, same-origin, no-store), or `422` with
  `{error}` when the source cannot be drawn (the client then shows it as code). Capability `chat.diagrams.v1`;
  relayed for the phone (`relay/host.rs` `ROUTES`). No WebSocket message changes, so `protocol.rs` and
  `protocol.ts` stay as they are.
- **Converter** (`crates/perch-core/src/diagrams.rs`), one lazily built instance per process:
  - merman 0.11 (11 common types, cytoscape layout, no ELK, `operation-deadlines`) measures every label with Inter
    (rustybuzz) and names Inter; latex-rust 2.1.1 typesets display math (STIX Two Math, built in).
  - usvg 0.46 parses the result with only Inter loaded and every image reference refused, and writes it back with
    text as paths (three decimals). This rewrite is the sanitizer: the output holds groups, paths, clip paths and
    gradients only.
  - Limits: source at most 16 KiB; merman's deadline 2 s; a side over 16,384 or an output over 2 MiB
    (`visuals::MAX_SVG_BYTES`) is refused; conversions run one at a time off the async runtime.
  - Theme: `light` uses Mermaid's `default` theme and dark glyphs for math; `dark` uses Mermaid's `dark` theme and
    light glyphs. Answers, refusals included, are cached by a hash of language, theme and source (at most 64 entries or
    8 MiB), so a block that failed is not converted again while it is cached; one refused for running out of time is kept
    10 minutes only (`TIMED_OUT_FOR`). A label with a character Inter lacks (CJK, emoji) is refused, so the block stays
    code rather than drawing boxes (no fallback font yet).
- **Which blocks:** a closed fence whose info word is `mermaid` or `math`, at the start of a line or, outside a list
  item, indented up to three spaces (its lines de-indented, as `marked` reads it), and a display math block: a line
  starting `$$` at column 0 outside a fence (one opened on a list item's line included, which ends with its item), through the next line ending `$$`, with no blank line between (`$$x$$`
  alone on a line too; a blank line ends a paragraph, so an unclosed `$$` cannot swallow the rest). One shared
  function, `fenceDisplayMath` (`packages/web/src/views/nativeChat/displayMath.ts`), rewrites each `$$` block into a
  `math` fence for both clients, so they agree on what is math. Only a closed fence is drawn, streaming or not: one
  left open stays code on both clients. The web reads each block's closure from `marked` itself (`closedCode`) and
  draws a block only when the text it shows is that closed block as written, so the streaming repair (which knows
  only backtick fences) never changes what is sent. At most 20 drawn per message; later ones stay code. Without the capability nothing is
  lifted or rewritten, so an older core shows the message as before.
- **Clients:** both draw the core's SVG as a picture, fitted to the message's width and never larger than its own
  size, and show the source as a code block when the core refuses it.
  - Native: `uiSegments` (`markdown.mjs`) lifts `{ kind: "diagram", lang, source }`; `Markdown` (`sdk.mjs`)
    places a `chat-diagram` engine slot keyed by the block itself (`lang:source`), which the engine reads, so
    nothing is handed over before a draw. The engine fetches the route for the window theme's light or dark side
    and decodes through `files::media::sealed_svg` (`chat_visuals::decode`), one at a time, at display size; it
    frees the picture when the slot is released. A refused source (any final 4xx), or one longer than the core draws, which no client asks for (`diagramFits`,
    16 KiB in UTF-8), draws as the message's code card. One that could not be fetched (a queue past the reply
    timeout included) shows its code and asks again by itself after `RETRY_AFTER` (10 s).
  - Web and phone: `ChatMarkdown` draws a `mermaid` or `math` code segment as `ChatDiagram`: an `<img>` of the
    route (an object URL through the relay), so no script runs and nothing it names loads; on error, `CodeBlock`,
    tried once more after 10 s. It is drawn for the side of the theme its own element sits in (a layout node's
    look included), followed as that look changes.

### Files

- Core: `crates/perch-core/Cargo.toml`, `src/diagrams.rs` (new), `src/lib.rs`, `src/server/diagrams.rs` (new),
  `src/server/mod.rs` (route, capability), `src/relay/host.rs`, `assets/fonts/Inter-Regular.ttf` and its
  `OFL.txt` (new).
- Native: `mods-runtime/react/markdown.mjs`, `mods-runtime/react/sdk.mjs`, `src/mods/chat_visuals.rs` (the
  `chat-diagram` engine), `src/client.rs` (`fetch_diagram`), `src/files/media.rs` (`Fetch`),
  `tests/screen_engine_measure.rs`, `mods-runtime/react/test/`.
- Web: `views/nativeChat/displayMath.ts` (new), `views/nativeChat/ChatDiagram.tsx` (new), `ChatMarkdown.tsx`,
  `base.ts` (`getDiagramUrl`), their tests.
- Guide (`crates/perchd/src/guide.rs` `showing`), docs (ARCHITECTURE, TESTING, THIRD_PARTY_NOTICES), and the size
  budget: `scripts/check-core-size.sh` (new), run by the release workflow after it builds perch-core.

### Steps

1. Converter and its tests in perch-core, with the spike's hostile corpus and `offence` check promoted to tests.
2. Route, capability and relay entry, with route tests (headers, an agent token refused, 422 on a bad source).
3. The shared `fenceDisplayMath`; native `uiSegments` and `Markdown`; the `chat-diagram` engine and `fetch_diagram`.
4. Web `ChatDiagram` and `ChatMarkdown`.
5. Budgets: the chat measure gains a turn of diagrams and formulas (`PERCH_MEASURE=chat`); a native test that ten
   decoded diagrams stay within their pixel caps (2 MP each, at most twice their size); the core size budget script.
6. Guide and docs.

### Validation (focused checks)

- `cargo test -p perch-core diagrams`: every plain corpus diagram (ten types) and formula converts, draws with no
  fonts and has ink; each label of the flowchart survives as ink in its box; the hostile corpus (HTML labels,
  `click`, `javascript:` and remote links, `style` and `classDef` `url()`, an `init` directive with
  `securityLevel: loose` and `themeCSS`; TeX `\href`, `\url`, `\htmlClass`, `\includegraphics`, `\def`,
  a 100,000 em `\rule`) yields no SVG with script, link, image, foreign object, style or outside reference, or is
  refused; an over-long source and a too-large picture are refused; the cache stays bounded.
- `cargo test -p perch-core server::diagrams`: the route's headers, tokens and refusals.
- `npm run test:mods-runtime` (`ui-segments`): the lifted blocks, streaming, the cap, no capability, and agreement
  with `marked` on which fences are top-level code.
- `npm test` (web): `fenceDisplayMath`, `ChatMarkdown` drawing a diagram and falling back to code.
- `cargo test -p perch-native --lib chat_visuals`: a core diagram draws without a font through `sealed_svg`, and a
  refused one draws as code.
- `PERCH_MEASURE=chat cargo test --release -p perch-native --test screen_engine_measure`: a turn with 20 diagrams and
  formulas stays within the 50 ms script render.
- `scripts/check-core-size.sh target/release/perch-core`: within the budget set here.

### Built (2026-12-01)

- Measured: the release perch-core is 47.7 MiB (49,978,336 bytes, aarch64-apple-darwin; about 30 MB before), so the
  budget in `scripts/check-core-size.sh` is 56 MiB, one for every target (the Linux and Intel builds were not
  measured here). A reply with ten Mermaid diagrams and ten formulas renders in script in 18 ms (first draw) and
  12 ms (a line streamed after it) in the chat measure, at most 50 ms. A decoded diagram holds at most 2 MP (8 MiB).
- Found: merman-core needs serde_json's `preserve_order`, and Cargo features are additive, so every JSON object in
  the core, the native client and the desktop app now keeps its keys in insertion order instead of sorted order.
  JSON readers do not care; two tests that listed keys did (a mod's wire shape now compares the key set; a tool
  input in the chat now lists its keys in the order the agent wrote them). No hash or stored value is computed from
  a JSON object built in the core (structs serialize in field order either way).
- The web suite's four `chromeViews.test.tsx` failures (session rows) fail on main too (109d1164).

### Not built here

Inline `$…$`, Mermaid `click` interactions, live theme switching without a refetch, a parity screenshot state (the
parity harnesses run without a core to convert; the fallback is covered by unit tests), and remote sessions' chat
(not relayed through the hub yet; a client converts through its own core).

## Validation (spike)

- The spike's numbers, written down.
- If built: a test that a hostile diagram (`click` callbacks, `javascript:` links, HTML labels with `<img onerror>`)
  yields an SVG with no script, link or external reference, on both clients; a parity state with one diagram.

## Risks

- Mermaid's grammar is large and moves; a partial renderer draws some diagrams wrong. Show the source with a "Could
  not draw this diagram" note rather than a wrong picture.
- Bundle and memory growth on the web for a feature most messages never use: load lazily, as T3 does.
