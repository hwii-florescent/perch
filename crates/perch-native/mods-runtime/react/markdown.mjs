//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`), with its Mermaid diagrams and display math when the core draws them.
//! The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
import { MAX_UI_FENCES, parseUi } from "../../../../packages/web/src/views/nativeChat/uiBlocks.ts";
import { MAX_DIAGRAMS, diagramFits, fenceDisplayMath, hasDiagramFence, isDiagramLang } from "../../../../packages/web/src/views/nativeChat/displayMath.ts";

/** The web renders this much of a document; the rest is left to Source. */
export const FILE_PREVIEW_MAX_CHARS = 200_000;

/** `text` cut where the web cuts it, and whether it was cut. */
export function previewSource(text) {
  if (text.length <= FILE_PREVIEW_MAX_CHARS) return { source: text, truncated: false };
  const cut = text.lastIndexOf("\n", FILE_PREVIEW_MAX_CHARS);
  return { source: text.slice(0, cut > 0 ? cut : FILE_PREVIEW_MAX_CHARS), truncated: true };
}

/** The margins, in ems of the text, that a message's first and last blocks let out of its Markdown box (`chat.css`:
 * a list 0.3em above and 0.5em below, a table 0.5em of its 0.92em, a quote 0.4em, a rule 0.75em, a heading 0.6em above
 * and 0.3em below of its own size; a paragraph or code card none). In the message they collapse with the copy button's
 * 0.25rem; the engine slot draws only its text, so the slot carries them, to collapse the same way. */
export function edgeMargins(text) {
  const blocks = String(text ?? "").trim().split(/\n\s*\n/);
  const margin = (block, side) => {
    if (/^\s*(```|~~~)/.test(block)) return 0;
    const line = (side === "top" ? block.split("\n")[0] : block.split("\n").pop()) ?? "";
    const first = block.split("\n")[0];
    const heading = /^\s*(#{1,6})\s/.exec(side === "top" ? first : line);
    if (heading) return Math.round((side === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][heading[1].length - 1] * 1e4) / 1e4;
    if (/^\s*([-*+]|\d+[.)])\s/.test(first)) return side === "top" ? 0.3 : 0.5;
    if (/^\s*\|/.test(first)) return 0.46;
    if (/^\s*>/.test(first)) return 0.4;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return 0.75;
    return 0;
  };
  return { top: margin(blocks[0] ?? "", "top"), bottom: margin(blocks[blocks.length - 1] ?? "", "bottom") };
}

/** A fence line: up to three spaces, then three or more backticks or tildes (CommonMark; a backtick fence's info string
 * has no backtick), its marker and the first word of its info string. */
const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
/** A link reference definition on one line (`[label]: url` and an optional quoted title), which a link anywhere in its
 * document may use; `[Note]: some words` is a paragraph. */
const DEFINITION = /^ {0,3}\[[^\]]+\]:[ \t]*(?:<[^>]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;
/** A line after which a definition may start without a blank line: an ATX heading or a thematic break. */
const NOT_PARAGRAPH = /^ {0,3}(#{1,6}(\s|$)|([-*_])(\s*\3){2,}\s*$)/;
/** A list item's marker line: the marker, and the spaces after it that set where the item's content starts. */
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
/** A marker that may start a list in the middle of a paragraph: a bullet, or 1, with text after it. */
const INTERRUPTS = /^ {0,3}([-*+]|1[.)])[ \t]+\S/;
const indent = (line) => line.length - line.trimStart().length;

/** Whether `text` ends a list item whose content is indented `width`, where `marked` ends it although a paragraph
 * could go on there: as the line itself (`own`, indented less than the content), a fence, a heading, a quote, an HTML
 * start, a marker or a rule; as the line before it (cut at the content's indent), a fence, a heading, a rule or
 * indented code. */
const ITEM_ENDS = new Map(); // the pattern for each width and side, made once
function endsItem(text, width, own) {
  const key = `${width} ${own}`;
  let ends = ITEM_ENDS.get(key);
  if (!ends) {
    const starts = own ? "```|~~~|#|>|<(?:[a-z].*>|!--)|(?:[-*+]|\\d{1,9}[.)])(?:[ \\t]|$)" : "```|~~~|#";
    ITEM_ENDS.set(key, (ends = new RegExp(`^ {0,${Math.min(3, width - 1)}}(?:${starts}|([-*_])(?: *\\1){2,} *$)`, "i")));
  }
  return ends.test(text) || (!own && /^ {4,}\S/.test(text));
}


/** The raw HTML blocks `marked` reads (CommonMark's kinds): `pre`, `script`, `style` or `textarea` to the line with its
 * closing tag, a comment to the line with its `-->`, `<?`, `<!X` and CDATA to their ends, and a block-level tag (which
 * may end a paragraph), or any other tag alone on its line where no paragraph goes on, to a blank line. Their lines are
 * HTML: no fence, item or definition. */
const HTML_RAW = /^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i;
const HTML_BLOCK = /^ {0,3}<\/?(address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(\s|\/?>|$)/i;
/** The two that may end a paragraph, which only lowercase tags do. */
const HTML_RAW_CASED = new RegExp(HTML_RAW.source);
const HTML_BLOCK_CASED = new RegExp(HTML_BLOCK.source);
const HTML_TAG_LINE = /^ {0,3}<\/?(?!script|pre|style|textarea)[a-z][\w-]*(\s[^<>]*)?\/?>\s*$/i;
const BLANK = /^\s*$/;
/** A setext heading's underline, which makes the paragraph line above it a heading. */
const SETEXT = /^ {0,3}(=+|-+) *$/;
/** The line that ends the raw HTML block `line` starts (`follows`: where a paragraph could not go on; `next`: the
 * line after it), or null. */
function htmlEnd(line, follows, next = "") {
  if (follows) {
    if (/^ {0,3}<\?/.test(line)) return /\?>/;
    if (/^ {0,3}<!\[CDATA\[/.test(line)) return /\]\]>/;
    if (/^ {0,3}<![a-z]/i.test(line)) return />/;
  } else if (!line.startsWith("<") || SETEXT.test(next)) return null; // after a paragraph's line: unindented, lowercase
  const raw = (follows ? HTML_RAW : HTML_RAW_CASED).exec(line);
  if (raw) return new RegExp(`</${raw[1]}>`, "i");
  if (/^ {0,3}<!--/.test(line)) return /-->/;
  return (follows ? HTML_BLOCK : HTML_BLOCK_CASED).test(line) || (follows && HTML_TAG_LINE.test(line)) ? BLANK : null;
}



/**
 * An agent's message as the web's `ChatMarkdown` draws it: Markdown runs, with each `perch-ui` block the web's
 * `parseUi` accepts lifted out between them as `{ kind: "ui", blocks }`. With `diagrams` (the core draws them,
 * `chat.diagrams.v1`), its display math is first rewritten as `math` fences (`fenceDisplayMath`, the web's own), and
 * each closed `mermaid` or `math` fence is lifted as `{ kind: "diagram", lang, source }`, up to `MAX_DIAGRAMS` (one longer than the core draws stays code).
 * Everything else stays Markdown, a block that
 * does not parse included (drawn as the code it is, as on the web), as is every fence after `MAX_UI_FENCES` lifted ones.
 * A message with no block is one Markdown segment,
 * its text unchanged. When a block is lifted, each Markdown run, its own document, carries the message's link reference
 * definitions it does not hold itself as `refs`, as the web's one parse shares them across its runs; a run that ends in an
 * open fence gets none, which would be the fence's code.
 *
 * A fence is closed by a line of its own marker at least as long; a fence inside another is the outer one's text. While
 * a message streams only a closed fence is lifted; a finished message's last fence runs to its end, as in CommonMark.
 * ponytail: a line scan, not a parse. Only a fence at the start of a line is lifted (the web lifts only top-level code,
 * and an indented fence may be in a list item); nothing in a raw HTML block is (`htmlEnd`). Only a definition on one
 * line, at the start or after a blank line, another definition, a fence, a heading or a rule, is carried, and a label
 * defined twice resolves to a run's own definition first. A list item starts where `marked` starts one (after a
 * paragraph line only with a bullet or 1 and text), and a fence indented into it (content at 2 or 3 spaces; a deeper one
 * is not seen as a fence at all) ends where `marked` ends the item (`endsItem`, or any less indented line after a blank
 * line in the item). So an unclosed fence in a list does not hold a top-level block after it as its code. ponytail: one
 * list level, and HTML blocks only at the top level, which covers the indents a fence can have here; an empty item with
 * deeper lines under it before an HTML line can still differ (fuzzed against `marked`: about 1 message in 4,000).
 */
export function uiSegments(text, streaming = false, diagrams = false) {
  const source = diagrams ? fenceDisplayMath(String(text ?? "")) : String(text ?? "");
  if (!source.includes("perch-ui") && !(diagrams && hasDiagramFence(source))) return [{ kind: "markdown", text: source }];
  const lines = source.split(/\r?\n/);
  const out = [];
  const spans = new Map(); // each Markdown run's lines, [from, to)
  let start = 0;
  let lifted = 0;
  let drawn = 0; // diagrams lifted
  const markdown = (end) => {
    const run = lines.slice(start, end).join("\n");
    if (!run.trim()) return null;
    const segment = { kind: "markdown", text: run };
    out.push(segment);
    spans.set(segment, [start, end]);
    return segment;
  };
  const lift = (open, close) => {
    const blocks = lifted < MAX_UI_FENCES ? parseUi(lines.slice(open + 1, close).join("\n")) : null;
    if (!blocks) return;
    lifted += 1;
    markdown(open);
    out.push({ kind: "ui", blocks });
    start = close + 1;
  };
  const diagram = (open, close, lang, indent) => {
    if (drawn >= MAX_DIAGRAMS) return;
    // An indented fence's lines lose up to its indent (CommonMark), as `marked` gives the web the code.
    const lead = new RegExp(`^ {0,${indent}}`);
    const source = lines.slice(open + 1, close).map((line) => line.replace(lead, "")).join("\n");
    // One longer than the core draws stays code and is never asked for, as on the web.
    if (!diagramFits(source)) return;
    drawn += 1;
    markdown(open);
    out.push({ kind: "diagram", lang, source });
    start = close + 1;
  };
  const definitions = []; // [line index, line]
  let fence = null;
  let closed = -1; // the line that closed the last fence or raw HTML block
  let code = -1; // the last line of indented code
  let item = null; // the outermost list item open: { width: its content's indent, blank: it has a blank line, empty: it began so, at: its line }
  let html = null; // the line that ends the raw HTML block the scan is in
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const blank = !line.trim();
    const ends = (at) => !blank && indent(line) < at.width && (at.blank || endsItem(line, at.width, true) || endsItem((lines[i - 1] ?? "").slice(at.width), at.width, false));
    let ended = false; // an item ended here, so this line starts a block
    if (fence?.item && ends(fence.item)) {
      fence = item = null; // the item ends here, and its fence with it
      ended = true;
    }
    if (blank && (fence?.item ?? item)) (fence?.item ?? item).blank = true;
    if (blank && !fence && item?.empty && item.at === i - 1) item = null; // an empty item ends at a blank line after it
    if (html) {
      if (html.test(line)) {
        if (html !== BLANK) closed = i; // the next line starts a block
        html = null;
      }
      continue;
    }
    const m = FENCE.exec(line);
    if (!fence) {
      if (item && ends(item)) {
        item = null;
        ended = true;
      }
      const follows = ended || i === 0 || !lines[i - 1].trim() || definitions.at(-1)?.[0] === i - 1 || closed === i - 1 || code === i - 1 || NOT_PARAGRAPH.test(lines[i - 1]);
      if (follows && !item && /^ {4,}\S/.test(line)) code = i; // indented code, which no paragraph goes on from
      const marker = LIST_ITEM.exec(line);
      if (marker && !NOT_PARAGRAPH.test(line) && (follows || item || INTERRUPTS.test(line))) {
        const spaces = marker[3].replace(/\t/g, "   ").length; // `marked` reads a tab after the marker as 3 spaces
        // An empty item's content is one space in, and any less indented line ends it, as after a blank line.
        const empty = !line.slice(marker[0].length).trim();
        const width = marker[1].length + marker[2].length + (spaces >= 1 && spaces <= 4 && !empty ? spaces : 1);
        if (!item || indent(line) < item.width) item = { width, blank: empty, empty, at: i }; // a deeper one is in this item
      }
      const end = item ? null : htmlEnd(line, follows, lines[i + 1]);
      if (end) {
        if (end !== BLANK && end.test(line)) closed = i; // a one-line block
        else html = end;
        continue;
      }
      if (follows && DEFINITION.test(line)) definitions.push([i, line]);
      if (!m || (m[2][0] === "`" && m[3].includes("`"))) continue;
      const word = m[3].trim().split(/\s+/)[0];
      // A diagram fence indented one to three spaces with no list item open is top-level code too, as `marked` reads it.
      fence = { marker: m[2], open: i, indent: m[1].length, ui: m[1] === "" && word === "perch-ui", diagram: diagrams && (m[1] === "" || !item) && isDiagramLang(word) ? word : null, item: item && m[1].length >= item.width ? item : null };
    } else if (m && m[2][0] === fence.marker[0] && m[2].length >= fence.marker.length && !m[3].trim()) {
      if (fence.ui) lift(fence.open, i);
      else if (fence.diagram) diagram(fence.open, i, fence.diagram, fence.indent);
      fence = null;
      closed = i;
    }
  }
  // A diagram is drawn only once its fence closes, even in a finished message (`marked` reads an unclosed one after a
  // paragraph line as text, so the two would not agree on it).
  if (fence?.ui && !streaming) lift(fence.open, lines.length);
  if (!out.length) return [{ kind: "markdown", text: source }];
  const openTail = fence !== null && fence.open >= start;
  const tail = markdown(lines.length);
  for (const [segment, [from, to]] of spans) {
    if (openTail && segment === tail) continue;
    const refs = definitions.filter(([at]) => at < from || at >= to).map(([, line]) => line);
    if (refs.length) segment.refs = `\n\n${refs.join("\n")}`;
  }
  return out;
}
