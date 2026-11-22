//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`). The document itself is drawn by the window's Markdown engine (`MarkdownPreview` in
//! `sdk.mjs`, `perch-markdown`).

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
