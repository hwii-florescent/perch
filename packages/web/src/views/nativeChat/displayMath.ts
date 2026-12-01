/**
 * Display math and diagrams in an agent's message, as both chats find them (the web's `ChatMarkdown` and the native
 * `uiSegments`), so they agree on what the core draws as a picture (`GET {base}diagram`, capability
 * `chat.diagrams.v1`) and what stays text.
 *
 * - A fenced block whose info word is `mermaid` or `math` (`DIAGRAM_LANGS`).
 * - A display math block: a line that starts with `$$` at its first column, outside a fence, through the next line
 *   that ends with `$$`, with no blank line between (`$$x$$` alone on a line too). `fenceDisplayMath` rewrites each
 *   into a `math` fence, so the rest of the pipeline sees only fences. A `$$` that is never closed stays text, as
 *   does one indented, in a list or a quote, or inline in a line of prose (inline math waits).
 *
 * At most `MAX_DIAGRAMS` blocks of a message are drawn; later ones show as the code they are.
 */
export const DIAGRAM_LANGS = ["mermaid", "math"] as const;
export type DiagramLang = (typeof DIAGRAM_LANGS)[number];
export const DIAGRAMS_CAPABILITY = "chat.diagrams.v1";
/** The most blocks of one message drawn as pictures. */
export const MAX_DIAGRAMS = 20;
/** The longest source the core draws, in UTF-8 bytes (perch-core `diagrams::MAX_SOURCE_BYTES`): a longer block stays
 * code on every client and is never asked for (its request line could not carry it either). */
export const MAX_DIAGRAM_SOURCE_BYTES = 16 * 1024;

/** A fence opener whose info string is `mermaid` or `math` (a `$$` block is one after `fenceDisplayMath`), at a line's
 * start or after a list marker or quote marks. ponytail: the prefix is matched loosely; reading a message twice is all
 * an over-match costs. */
const DIAGRAM_FENCE = /^[ \t>*+\-\d.)]*(?:`{3,}|~{3,})[ \t]*(?:mermaid|math)(?![\w-])/m;
/** Whether `text` (after `fenceDisplayMath`) may hold a diagram: a message that only says "mathematics" is not read
 * a second time for its fences. */
export const hasDiagramFence = (text: string): boolean => (text.includes("math") || text.includes("mermaid")) && DIAGRAM_FENCE.test(text);

/** Whether `source` is short enough for the core to draw: at most `MAX_DIAGRAM_SOURCE_BYTES` in UTF-8. */
export function diagramFits(source: string): boolean {
  if (source.length * 3 <= MAX_DIAGRAM_SOURCE_BYTES) return true;
  let bytes = 0;
  for (const ch of source) {
    const c = ch.codePointAt(0) ?? 0;
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return bytes <= MAX_DIAGRAM_SOURCE_BYTES;
}

export const isDiagramLang = (lang: string): lang is DiagramLang => (DIAGRAM_LANGS as readonly string[]).includes(lang);

/** A fence line (CommonMark): spaces, three or more backticks or tildes, and its info string (a backtick fence's has
 * no backtick). */
const FENCE = /^( *)(`{3,}|~{3,})(.*)$/;
/** A list item's marker and the spaces after it, before a fence opened on the item's own line. */
const ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;
/** A fence line indented at most `indent` spaces (three at the top level): its indent, marker (`char` and `length`)
 * and info string, or null. */
function fenceOf(line: string, indent = 3): { indent: number; char: string; length: number; info: string } | null {
  const m = FENCE.exec(line);
  const marker = m?.[2] ?? "";
  const spaces = (m?.[1] ?? "").length;
  return m && spaces <= indent ? { indent: spaces, char: marker.charAt(0), length: marker.length, info: m[3] ?? "" } : null;
}
/** Whether `line`, a fence line, closes `fence`: the same character, at least as long, and no info string. */
const closes = (fence: { char: string; length: number }, line: { char: string; length: number; info: string }) =>
  line.char === fence.char && line.length >= fence.length && !line.info.trim();
/** Whether `line`, a fence line, opens one: a backtick fence's info string has no backtick. */
const opens = (line: { char: string; info: string }) => !(line.char === "`" && line.info.includes("`"));
/** The block tags that open a raw HTML block ending at a blank line (CommonMark type 6). */
const HTML_BLOCK_TAGS =
  "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|" +
  "fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|" +
  "menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|" +
  "track|ul";
/** How each kind of raw HTML block (CommonMark types 1 to 6) opens, and the text on a line that ends it ("": a blank
 * line). */
const HTML_BLOCKS: Array<[RegExp, RegExp | ""]> = [
  [/^ {0,3}<(?:script|pre|style|textarea)(?=[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![A-Za-z]/, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [new RegExp(`^ {0,3}</?(?:${HTML_BLOCK_TAGS})(?=[\\s/>]|$)`, "i"), ""],
];
/** A complete open or closing tag alone on its line (type 7), which opens a block ending at a blank line, but cannot
 * interrupt a paragraph. ponytail: its attributes are matched loosely, not by CommonMark's grammar. */
const HTML_TAG = /^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>\s*$/;
/** The raw HTML block `line` opens (`afterBlank`: no paragraph line comes before it), if any: what ends it and the
 * rest of `line` after its opening, which may end it already. ponytail: top-level blocks only. */
function htmlOpens(line: string, afterBlank: boolean): { end: RegExp | ""; rest: string } | null {
  if (!/^ {0,3}</.test(line)) return null;
  for (const [open, end] of HTML_BLOCKS) {
    const m = open.exec(line);
    if (m) return { end, rest: line.slice(m[0].length) };
  }
  return afterBlank && HTML_TAG.test(line) ? { end: "", rest: "" } : null;
}
/** Whether `line`, trailing spaces aside, ends with `$$` (no regex: a long unclosed line costs one pass). */
const endsWithDollars = (line: string) => line.trimEnd().endsWith("$$");

/** `text` with each display math block rewritten as a `math` fence; a text with none comes back unchanged. */
export function fenceDisplayMath(text: string): string {
  if (!text.includes("$$")) return text;
  const lines = text.split(/\r?\n/);
  // Where a block opened above each line would end: the first line from it on that is blank, a fence or ends with `$$`
  // (only the last closes it). Found in one pass, so a message of unclosed openers costs no rescans.
  const stop: number[] = new Array<number>(lines.length + 1).fill(lines.length);
  for (let j = lines.length - 1; j >= 0; j--) {
    const line = lines[j] ?? "";
    stop[j] = !line.trim() || fenceOf(line) || endsWithDollars(line) ? j : (stop[j + 1] ?? lines.length);
  }
  const out: string[] = [];
  // The open fence, and how far its list item's text is indented (0 at the top level).
  let fence: { char: string; length: number; within: number } | null = null;
  // The open raw HTML block: what ends it ("": a blank line). Its lines are left as written, as `marked` reads them.
  let html: RegExp | "" | null = null;
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    // A fence opened on a list item's line ends with the item: at a line less indented than the item's text.
    if (fence?.within && line.trim() && line.length - line.trimStart().length < fence.within) fence = null;
    if (fence) {
      const m = fenceOf(line, fence.within + 3);
      if (m && closes(fence, m)) fence = null;
      out.push(line);
      continue;
    }
    if (html !== null) {
      if (html === "" ? !line.trim() : html.test(line)) html = null;
      out.push(line);
      continue;
    }
    // ponytail: one list level; a fence opened on a nested item's line, or in a quote, is not seen.
    const item = ITEM.exec(line);
    const m = fenceOf(line) ?? (item ? fenceOf(line.slice(item[0].length), 0) : null);
    if (m && opens(m)) {
      fence = { ...m, within: item ? item[0].length : 0 };
      out.push(line);
      continue;
    }
    const opened = htmlOpens(line, !(lines[i - 1] ?? "").trim());
    if (opened) {
      html = opened.end === "" || !opened.end.test(opened.rest) ? opened.end : null;
      out.push(line);
      continue;
    }
    if (!line.startsWith("$$")) {
      out.push(line);
      continue;
    }
    const trimmed = line.trimEnd();
    let body: string[] | null = null;
    let end = i;
    if (trimmed.length >= 4 && trimmed.endsWith("$$") && !trimmed.slice(2, -2).includes("$$")) body = [trimmed.slice(2, -2).trim()];
    else if (!line.slice(2).includes("$$")) {
      // Opened here: closed by the next line that ends with `$$`, before any blank line or fence.
      const j = stop[i + 1] ?? lines.length;
      const closing = lines[j] ?? "";
      const last = closing.trimEnd().slice(0, -2);
      if (closing.trim() && !fenceOf(closing) && !last.includes("$$")) {
        body = [line.slice(2), ...lines.slice(i + 1, j), last].filter((part, k, all) => part.trim() || (k > 0 && k < all.length - 1));
        end = j;
      }
    }
    if (!body || !body.join("").trim()) {
      out.push(line);
      continue;
    }
    // A fence longer than any run of backticks in the formula, so none of its lines can close it.
    // Loops, not spread arguments: a formula of a hundred thousand lines would overflow the call.
    let longest = 2;
    for (const part of body) for (const run of part.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
    const marker = "`".repeat(longest + 1);
    out.push(`${marker}math`);
    for (const part of body) out.push(part);
    out.push(marker);
    i = end;
    changed = true;
  }
  return changed ? out.join("\n") : text;
}

/**
 * Whether a code block's source as `marked` read it (a token's `raw`, from its opening line) ends with the line that
 * closes its fence; indented code, which has no fence, counts as closed. The web draws a code segment as a diagram
 * only when its fence closed in the message as written, as the native chat does: one left open, or shut by
 * `repairMarkdown` for display while the message streams, stays code.
 */
export function fenceClosed(raw: string): boolean {
  const lines = raw.trimEnd().split(/\r?\n/);
  const open = fenceOf(lines[0] ?? "");
  if (!open) return true;
  const last = lines.length > 1 ? fenceOf(lines[lines.length - 1] ?? "") : null;
  return last !== null && closes(open, last);
}
