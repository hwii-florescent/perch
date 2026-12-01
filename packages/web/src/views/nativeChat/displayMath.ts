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

export const isDiagramLang = (lang: string): lang is DiagramLang => (DIAGRAM_LANGS as readonly string[]).includes(lang);

/** A fence line (CommonMark): up to three spaces, three or more backticks or tildes, and its info string (a backtick
 * fence's has no backtick). */
const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
/** A fence line's marker (`char` and `length`) and info string, or null. */
function fenceOf(line: string): { char: string; length: number; info: string } | null {
  const m = FENCE.exec(line);
  const marker = m?.[2] ?? "";
  return m ? { char: marker.charAt(0), length: marker.length, info: m[3] ?? "" } : null;
}
/** Whether `line`, a fence line, closes `fence`: the same character, at least as long, and no info string. */
const closes = (fence: { char: string; length: number }, line: { char: string; length: number; info: string }) =>
  line.char === fence.char && line.length >= fence.length && !line.info.trim();
/** Whether `line`, a fence line, opens one: a backtick fence's info string has no backtick. */
const opens = (line: { char: string; info: string }) => !(line.char === "`" && line.info.includes("`"));
/** One line `$x$`. */
const ONE_LINE = /^\$\$(.*\S.*)\$\$\s*$/;

/** `text` with each display math block rewritten as a `math` fence; a text with none comes back unchanged. */
export function fenceDisplayMath(text: string): string {
  if (!text.includes("$$")) return text;
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let fence: { char: string; length: number } | null = null;
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = fenceOf(line);
    if (fence) {
      if (m && closes(fence, m)) fence = null;
      out.push(line);
      continue;
    }
    if (m && opens(m)) {
      fence = m;
      out.push(line);
      continue;
    }
    if (!line.startsWith("$$")) {
      out.push(line);
      continue;
    }
    const single = ONE_LINE.exec(line);
    let body: string[] | null = null;
    let end = i;
    if (single?.[1] !== undefined && !single[1].includes("$$")) body = [single[1].trim()];
    else if (!line.slice(2).includes("$$")) {
      // Opened here: closed by the next line that ends with `$$`, before any blank line.
      for (let j = i + 1; j < lines.length && lines[j]?.trim(); j++) {
        const next = lines[j] ?? "";
        if (/\$\$\s*$/.test(next)) {
          const last = next.replace(/\$\$\s*$/, "");
          if (last.includes("$$")) break;
          body = [line.slice(2), ...lines.slice(i + 1, j), last].filter((part, k, all) => part.trim() || (k > 0 && k < all.length - 1));
          end = j;
          break;
        }
      }
    }
    if (!body || !body.join("").trim()) {
      out.push(line);
      continue;
    }
    // A fence longer than any run of backticks in the formula, so none of its lines can close it.
    const longest = Math.max(2, ...body.map((part) => Math.max(0, ...(part.match(/`+/g) ?? []).map((run) => run.length))));
    const marker = "`".repeat(longest + 1);
    out.push(`${marker}math`, ...body, marker);
    i = end;
    changed = true;
  }
  return changed ? out.join("\n") : text;
}

/** Whether `text` ends inside a fence that is still open: while a message streams, its last fence is not drawn yet. */
export function endsInOpenFence(text: string): boolean {
  let fence: { char: string; length: number } | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = fenceOf(line);
    if (!m) continue;
    if (fence) {
      if (closes(fence, m)) fence = null;
    } else if (opens(m)) fence = m;
  }
  return fence !== null;
}
