/**
 * Markdown rendering for chat content, shared by the transcript bubbles
 * (`views/Chat.tsx`) and plan cards (`components/PlanCard.tsx`).
 *
 * It lives in its own module rather than in `Chat.tsx` because PlanCard is
 * imported *by* Chat.tsx — having it reach back for the renderer would make
 * the two files circular. Bundlers tolerate that (both bindings are hoisted
 * function declarations), but it's a trap for whoever next adds module-level
 * initialization to either file.
 */
import { marked } from "marked";
import DOMPurify from "dompurify";
import { repairMarkdown } from "./markdownRepair";
import { fenceClosed } from "./views/nativeChat/displayMath";

/** The chat sanitizer's config, also applied again where the HTML is inserted (`SafeHtml`): DOMPurify's defaults (no
 * scripts, handlers or unsafe URLs) plus no forms or controls, whose submit would navigate the app away, and nothing that
 * loads on its own: no styles at all (CSS escapes can spell any fetching function, so none is read), no SVG animation
 * (it can set an `href`), and no attribute that names a picture or a request. */
export const CHAT_SANITIZE = {
  FORBID_TAGS: ["form", "button", "textarea", "select", "option", "style", "animate", "set"],
  FORBID_ATTR: ["style", "srcset", "background", "poster", "ping"],
};

// SVG presentation attributes that take a CSS `url()`: only a reference into the same document (`url(#id)`) is kept.
const CSS_URL_ATTRS = new Set(["fill", "stroke", "filter", "mask", "clip-path", "marker-start", "marker-mid", "marker-end", "cursor"]);

// A private DOMPurify instance with the chat's hook: its config and hooks never touch another sanitizer's.
let chatPurify: ReturnType<typeof DOMPurify> | undefined;

function chatSanitizer(): ReturnType<typeof DOMPurify> {
  if (chatPurify) return chatPurify;
  const purify = DOMPurify(window);
  // What the placeholders before sanitizing left, and anything a parse could still bring: no source a browser would fetch.
  purify.addHook("afterSanitizeAttributes", (node) => {
    for (const { name, value } of Array.from(node.attributes ?? [])) {
      const lower = name.toLowerCase();
      const fetches = CSS_URL_ATTRS.has(lower) ? /\\/.test(value) || /url\s*\((?!\s*["']?\s*#)/i.test(value)
        : lower === "src" ? node.tagName !== "IMG" || !PASSIVE_DATA_IMAGE.test(value.trim())
        : (lower === "href" || lower === "xlink:href") && node.tagName !== "A" && node.tagName !== "a" ? !value.trim().startsWith("#")
        : false;
      if (fetches) node.removeAttribute(name);
    }
  });
  return (chatPurify = purify);
}

/** `html` sanitized for the chat (`CHAT_SANITIZE` and its hook). */
export function sanitizeChat(html: string): string {
  return chatSanitizer().sanitize(html, CHAT_SANITIZE);
}

/** `html` sanitized for the chat, as nodes to attach (`SafeHtml`). */
export function sanitizeChatFragment(html: string): DocumentFragment {
  return chatSanitizer().sanitize(html, { ...CHAT_SANITIZE, RETURN_DOM_FRAGMENT: true });
}

/** Render markdown text to sanitized HTML. Guard: only runs in browser.
 * While a message is still streaming, run it through `repairMarkdown` first
 * so a growing, incomplete string (open code fence, dangling `**`, etc.)
 * doesn't render visibly broken for a frame or two — see markdownRepair.ts. */
export function renderMarkdown(text: string, streaming: boolean): string {
  if (typeof window === "undefined") return text;
  const source = streaming ? repairMarkdown(text) : text;
  return sanitizeChat(inertLocalLinks(marked.parse(source, { async: false }) as string));
}

/** A chat link that is not on the web keeps what it names as `data-href`, inert data the sanitizer leaves as written,
 * never a navigable `href`: DOMPurify would drop a `file:` URL or a `notes:12` there. ChatMarkdown's click decides how it
 * opens (`anchorTarget`). A `data-href` the message wrote itself is dropped.
 * Nothing in a reply loads on its own: an image, medium or frame is a text placeholder, as in the file preview (an inline
 * raster `data:` image stays); styles go in the sanitizer (`CHAT_SANITIZE`). A picture an agent means to show goes
 * through `perch show`. */
function inertLocalLinks(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const element of Array.from(doc.body.querySelectorAll(`${FETCHING}, picture, image, feImage, use`))) {
    if (!element.isConnected) continue;
    const source = element.querySelector("source[src], source[srcset], img[src]") ?? element;
    const src = (["src", "href", "xlink:href", "data"].map((name) => element.getAttribute(name)).find((value) => value !== null)
      ?? source.getAttribute("src") ?? source.getAttribute("srcset")?.trim().split(/\s+/)[0] ?? "").trim();
    if (element.tagName === "IMG" && !element.hasAttribute("srcset") && PASSIVE_DATA_IMAGE.test(src)) continue;
    if (element.tagName === "use" && src.startsWith("#")) continue;
    element.replaceWith(placeholder(doc, element, src));
  }
  for (const element of Array.from(doc.body.querySelectorAll("[data-href]"))) element.removeAttribute("data-href");
  for (const link of Array.from(doc.body.querySelectorAll("a[href]"))) {
    // An SVG link's `xlink:href` matches `a[href]` but is no `href`.
    const href = link.getAttribute("href");
    if (href === null || /^https?:/i.test(href.trim())) continue;
    link.setAttribute("data-href", href);
    link.removeAttribute("href");
  }
  return doc.body.innerHTML;
}

export type Segment = { kind: "html"; html: string } | { kind: "code"; lang: string; text: string };

/** A chat message as html runs with its fenced code blocks lifted out, so React can draw them
 * (copy button, highlighting, `perch-ui` blocks). Same repair and sanitizing as `renderMarkdown`. */
export function splitMarkdown(text: string, streaming: boolean): Segment[] {
  if (typeof window === "undefined") return [{ kind: "html", html: text }];
  const tokens = marked.lexer(streaming ? repairMarkdown(text) : text);
  const out: Segment[] = [];
  const fresh = (): typeof tokens => Object.assign([], { links: tokens.links });
  let run = fresh();
  const flush = () => {
    if (run.length) out.push({ kind: "html", html: sanitizeChat(inertLocalLinks(marked.parser(run))) });
    run = fresh();
  };
  for (const token of tokens) {
    if (token.type === "code") {
      flush();
      out.push({ kind: "code", lang: (token.lang ?? "").trim().split(/\s+/)[0], text: token.text });
    } else run.push(token);
  }
  flush();
  return out;
}

/** The text of each top-level code block of `text`, in order (the code segments `splitMarkdown(text, false)` gives),
 * or null for one whose fence was left open (`fenceClosed`): a chat draws a diagram only from a closed fence. */
export function closedCode(text: string): (string | null)[] {
  return marked.lexer(text).flatMap((token) => (token.type === "code" ? [fenceClosed(token.raw) ? token.text : null] : []));
}

/** The rendered preview of a file stays bounded: past this many characters only the head is rendered. */
export const FILE_PREVIEW_MAX_CHARS = 200_000;

const FILE_PREVIEW_TAGS = "a abbr b blockquote br code dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr i img input ins kbd li mark ol p pre q s samp small span strong sub summary sup table tbody td tfoot th thead tr u ul".split(" ");
const FILE_PREVIEW_ATTRS = ["href", "rel", "src", "alt", "title", "class", "type", "checked", "disabled", "start", "colspan", "rowspan", "align", "data-file-path"];
// Elements that would fetch or embed something. Each becomes a text placeholder before sanitizing.
const FETCHING = "img, video, audio, iframe, embed, object";
const PASSIVE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);/i;

// A private DOMPurify instance: its config never touches the chat renderer's.
let filePurify: ReturnType<typeof DOMPurify> | undefined;

function placeholder(doc: Document, element: Element, url: string): HTMLElement {
  const span = doc.createElement("span");
  span.className = "md-placeholder";
  const tag = element.tagName.toLowerCase();
  const alt = tag === "img" ? element.getAttribute("alt") : element.getAttribute("title");
  const shown = url.startsWith("data:") ? "data URL" : url.length > 200 ? `${url.slice(0, 200)}…` : url;
  // textContent only: the URL is displayed, never loaded or linked.
  span.textContent = `[${tag === "img" ? "image" : tag}${alt ? `: ${alt}` : ""}]${shown ? ` ${shown}` : ""}`;
  return span;
}

/**
 * Markdown for the file viewer: the chat parser with a stricter, separate sanitizer.
 * Nothing in the output loads on its own. Images, media and frames become text
 * placeholders (alt text and the URL as text) unless `resolveImage` maps a relative
 * `src` to a confined same-origin URL, or it is an inline raster `data:` image.
 * Scripts, handlers, styles, SVG, srcset and unsafe URLs are dropped by the allowlist.
 * A link that is not http(s) loses its `href`; when `resolveLink` maps it to a confined workspace path, that path is
 * kept as `data-file-path` for the viewer's click to open (only ours: one the document wrote itself is dropped). It is inert
 * data, kept as written: DOMPurify's URL check, which would drop a `file:` URL or a `notes:12`, does not apply to it.
 */
export function renderFilePreview(text: string, resolveImage: (src: string) => string | null = () => null, resolveLink: (href: string) => string | null = () => null): { html: string; truncated: boolean } {
  if (typeof window === "undefined") return { html: "", truncated: false };
  let source = text;
  const truncated = text.length > FILE_PREVIEW_MAX_CHARS;
  if (truncated) {
    const cut = text.lastIndexOf("\n", FILE_PREVIEW_MAX_CHARS);
    source = text.slice(0, cut > 0 ? cut : FILE_PREVIEW_MAX_CHARS);
  }
  // DOMParser documents are inert: parsing here fetches nothing.
  const doc = new DOMParser().parseFromString(marked.parse(source, { async: false }) as string, "text/html");
  // Untrusted `class` could borrow the app's own utility classes (fixed, inset-0, z-50…) to cover and spoof
  // Perch's UI. Only marked's `language-*` on <code> survives; our own placeholder class is added below.
  for (const element of Array.from(doc.body.querySelectorAll("[class]"))) {
    const language = element.tagName === "CODE" && /^language-[\w#+.-]+$/.test(element.getAttribute("class") ?? "") ? element.getAttribute("class")! : null;
    element.removeAttribute("class");
    if (language) element.setAttribute("class", language);
  }
  for (const element of Array.from(doc.body.querySelectorAll(FETCHING))) {
    const src = (element.getAttribute("src") ?? element.getAttribute("data") ?? element.querySelector("source[src]")?.getAttribute("src") ?? element.getAttribute("srcset")?.trim().split(/\s+/)[0] ?? "").trim();
    if (element.tagName === "IMG" && !element.hasAttribute("srcset") && src) {
      const local = PASSIVE_DATA_IMAGE.test(src) ? src : resolveImage(src);
      if (local) {
        element.setAttribute("src", local);
        continue;
      }
    }
    element.replaceWith(placeholder(doc, element, src));
  }
  for (const input of Array.from(doc.body.querySelectorAll("input"))) {
    if (input.getAttribute("type") === "checkbox") input.setAttribute("disabled", "");
    else input.remove();
  }
  for (const element of Array.from(doc.body.querySelectorAll("[data-file-path]"))) element.removeAttribute("data-file-path");
  for (const link of Array.from(doc.body.querySelectorAll("a"))) {
    const href = link.getAttribute("href") ?? "";
    // Only absolute http(s) links stay; the viewer's click handler decides how they open.
    if (/^https?:\/\//i.test(href)) link.setAttribute("rel", "noopener noreferrer");
    else {
      if (href) link.setAttribute("title", href);
      link.removeAttribute("href");
      const path = href ? resolveLink(href) : null;
      if (path) link.setAttribute("data-file-path", path);
    }
  }
  filePurify ??= DOMPurify(window);
  const html = filePurify.sanitize(doc.body.innerHTML, { ALLOWED_TAGS: FILE_PREVIEW_TAGS, ALLOWED_ATTR: FILE_PREVIEW_ATTRS, ADD_URI_SAFE_ATTR: ["data-file-path"], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false });
  return { html, truncated };
}
