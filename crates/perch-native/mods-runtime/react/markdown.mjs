//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`), and where an agent's message lifts its `perch-ui` blocks out of the Markdown, as
//! the web's `ChatMarkdown` does (`uiSegments`). The documents themselves are drawn by the window's Markdown engine
//! (`MarkdownPreview` and `Markdown` in `sdk.mjs`, `perch-markdown`).
import { MAX_UI_FENCES, parseUi } from "../../../../packages/web/src/views/nativeChat/uiBlocks.ts";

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
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)/;
/** A line that ends a list item it is not indented into even where it could continue a paragraph there (`marked`'s
 * list rule): a fence, a heading, HTML, another item's marker or a thematic break. */
const ENDS_ITEM = /^ {0,3}(```|~~~|#{1,6}(\s|$)|<|([-*+]|\d{1,9}[.)])(\s|$)|([-*_])(\s*\5){2,}\s*$)/;
const indent = (line) => line.length - line.trimStart().length;

/**
 * An agent's message as the web's `ChatMarkdown` draws it: Markdown runs, with each `perch-ui` block the web's
 * `parseUi` accepts lifted out between them as `{ kind: "ui", blocks }`. Everything else stays Markdown, a block that
 * does not parse included (drawn as the code it is, as on the web), as is every fence after `MAX_UI_FENCES` lifted ones.
 * A message with no block is one Markdown segment,
 * its text unchanged. When a block is lifted, each Markdown run, its own document, carries the message's link reference
 * definitions it does not hold itself as `refs`, as the web's one parse shares them across its runs; a run that ends in an
 * open fence gets none, which would be the fence's code.
 *
 * A fence is closed by a line of its own marker at least as long; a fence inside another is the outer one's text. While
 * a message streams only a closed fence is lifted; a finished message's last fence runs to its end, as in CommonMark.
 * ponytail: a line scan, not a parse. Only a fence at the start of a line is lifted (the web lifts only top-level code,
 * and an indented fence may be in a list item); one inside a raw HTML block, which the web leaves as HTML, is lifted too.
 * Only a definition on one line, at the start or after a blank line, another definition, a fence, a heading or a rule,
 * is carried; one in a raw HTML block is carried too, and a label defined twice resolves to a run's own definition first.
 * A fence indented into a list item (content at 2 or 3 spaces; a deeper one is not seen as a fence at all) ends where
 * `marked` ends the item: at a line indented less, after a blank line in the item, or when that line is a fence,
 * heading, HTML, marker or rule, or follows the opening line. So an unclosed fence in a list does not hold a top-level
 * block after it as its code. ponytail: one list level and spaces only, which covers the indents a fence can have here.
 */
export function uiSegments(text, streaming = false) {
  const source = String(text ?? "");
  if (!source.includes("perch-ui")) return [{ kind: "markdown", text: source }];
  const lines = source.split(/\r?\n/);
  const out = [];
  const spans = new Map(); // each Markdown run's lines, [from, to)
  let start = 0;
  let lifted = 0;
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
  const definitions = []; // [line index, line]
  let fence = null;
  let closed = -1; // the line that closed the last fence
  let item = null; // the list item a fence indented 2 or 3 spaces is in: { width: its content's indent, blank: it has a blank line }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const blank = !line.trim();
    const ends = (at) => !blank && indent(line) < at.width && (at.blank || ENDS_ITEM.test(line) || FENCE.test(lines[i - 1]));
    if (fence?.item && ends(fence.item)) fence = item = null; // the item ends here, and its fence with it
    if (blank && (fence?.item ?? item)) (fence?.item ?? item).blank = true;
    const m = FENCE.exec(line);
    if (!fence) {
      const marker = LIST_ITEM.exec(line);
      if (marker && !NOT_PARAGRAPH.test(line)) {
        const spaces = marker[3].length;
        const width = marker[1].length + marker[2].length + (spaces >= 1 && spaces <= 4 ? spaces : 1);
        if (width <= 3) item = { width, blank: false };
        else if (item && indent(line) < item.width) item = null;
      } else if (item && ends(item)) item = null;
      const follows = i === 0 || !lines[i - 1].trim() || definitions.at(-1)?.[0] === i - 1 || closed === i - 1 || NOT_PARAGRAPH.test(lines[i - 1]);
      if (follows && DEFINITION.test(line)) definitions.push([i, line]);
      if (!m || (m[2][0] === "`" && m[3].includes("`"))) continue;
      fence = { marker: m[2], open: i, ui: m[1] === "" && m[3].trim().split(/\s+/)[0] === "perch-ui", item: item && m[1].length >= item.width ? item : null };
    } else if (m && m[2][0] === fence.marker[0] && m[2].length >= fence.marker.length && !m[3].trim()) {
      if (fence.ui) lift(fence.open, i);
      fence = null;
      closed = i;
    }
  }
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
