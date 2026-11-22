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

/** The bottom margin, in ems, of a message's last block (`chat.css`: a list or table 0.5em, a quote 0.4em, a rule
 * 0.75em; a paragraph or code card none). A page lets it out of the message's Markdown box, where it collapses with the
 * copy button's 0.25rem; the engine slot draws only its text, so the slot carries it, to collapse the same way. */
export function trailingMargin(text) {
  const blocks = String(text ?? "").trimEnd().split(/\n\s*\n/);
  const last = blocks[blocks.length - 1] ?? "";
  if (/^\s*(```|~~~)/m.test(last)) return 0;
  const first = last.split("\n")[0];
  if (/^\s*([-*+]|\d+[.)])\s/.test(first) || /^\s*\|/.test(first)) return 0.5;
  if (/^\s*>/.test(first)) return 0.4;
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(first)) return 0.75;
  return 0;
}
