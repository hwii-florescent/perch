import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getVisualPageUrl, getVisualUrl } from "../../base";
import { openTerminalLink } from "../../links";
import { isRelayMode, useRelayUrl } from "../../relay/transport";
import { useVisualSheet, type OpenVisual } from "../../visualTabs";

/**
 * A page an agent showed in the chat (`perch show`, kind `html`), running only here, inside two frames:
 *
 * - The page's own frame: `sandbox="allow-scripts"` and never `allow-same-origin` (an opaque origin: no cookies,
 *   storage, Perch page or login; no forms, popups or top navigation), no referrer, its `src` the page's own address
 *   (`visual/<id>`: a frame policy matches paths, not queries, so `visual?id=` would admit every page), whose
 *   header policy (`visuals::HTML_CSP`) leaves it no network. Through the relay it is a `blob:` copy, and the
 *   core's own `<meta>` policy at the top of the page holds instead.
 * - Around it, a document of Perch's with no script at all, whose frame policy lets the page's frame hold only its own
 *   address: a page that sets `location` or follows a link is refused before any request leaves (a sandbox cannot
 *   stop a frame navigating itself). A frame that loads again anyway is retired, as Orca retires one that reloads.
 *
 * The page may talk to the app in two ways (the core's bootstrap): `{perch: "size", height}`, trusted only from the
 * page's own frame and clamped to [MIN_HEIGHT, MAX_HEIGHT], and `{perch: "link", href}`, opened only for http(s) and
 * only within [PRESS_MS] of a press in the frame, with the pointer over it (`openTerminalLink`).
 */
export const MIN_HEIGHT = 80;
export const MAX_HEIGHT = 2000;
export const PRESS_MS = 5000;

const attribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The document around the page's frame, for the page at `src` (the core's route, or a `blob:` copy). */
export function frameDocument(src: string, title: string, scheme: "light" | "dark"): string {
  const address = new URL(src, window.location.href);
  // Only the page's own address (its path, exactly: a query or fragment of its own is the same page), or the blob
  // copies this app made.
  const allowed = address.protocol === "blob:" ? "blob:" : `${address.origin}${address.pathname}`.replace(/[\s;,']/g, encodeURIComponent);
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src ${allowed}">`
    + `<style>html,body{margin:0;height:100%;overflow:hidden;color-scheme:${scheme}}iframe{display:block;border:0;width:100%;height:100%;color-scheme:${scheme}}</style></head>`
    + `<body><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${attribute(title)}" src="${attribute(address.href)}"></iframe></body></html>`;
}

export type PageMessage = { kind: "size"; height: number } | { kind: "link"; href: string };

/** What a message asks, or null: only from `page` (this frame's page, never another window), only these two shapes. */
export function pageMessage(event: Pick<MessageEvent, "source" | "data">, page: unknown): PageMessage | null {
  if (!page || event.source !== page) return null;
  const data = event.data as { perch?: unknown; height?: unknown; href?: unknown } | null;
  if (!data || typeof data !== "object") return null;
  if (data.perch === "size" && typeof data.height === "number" && Number.isFinite(data.height)) {
    return { kind: "size", height: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(data.height))) };
  }
  if (data.perch === "link" && typeof data.href === "string") {
    try {
      const url = new URL(data.href);
      if (url.protocol === "http:" || url.protocol === "https:") return { kind: "link", href: url.href };
    } catch { /* not an address */ }
  }
  return null;
}

/** The app's colour scheme, which the page's `prefers-color-scheme` (and so its Perch theme variables) follows. */
const appScheme = (): "light" | "dark" => (getComputedStyle(document.documentElement).colorScheme.includes("light") ? "light" : "dark");

/** Page `visual` in a frame. `fit`: the frame fills its box (a tab, the phone's sheet); otherwise it is as tall as
 * the page says, within bounds. */
export function VisualFrame({ visual, fit = true }: { visual: OpenVisual; fit?: boolean }) {
  const outer = useRef<HTMLIFrameElement>(null);
  const focusedAt = useRef(0);
  // Whether the pointer is over the frame: focus that moves into it otherwise (Tab from the app) is not a press. A
  // touch screen has no pointer to follow, and a tap is the only way into its frame.
  const over = useRef(false);
  const [height, setHeight] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [retired, setRetired] = useState(false);
  // Through the relay the page becomes a `blob:` copy (framed as `blob:`), fetched by the route the relay carries.
  const src = useRelayUrl(isRelayMode() ? getVisualUrl(visual.id) : getVisualPageUrl(visual.id), useCallback(() => setFailed(true), []));
  // Made once for the frame: a new document would reload the page and lose what the person did in it. It takes the
  // app's colour scheme as it opens.
  const doc = useMemo(() => (src ? frameDocument(src, visual.title, appScheme()) : null), [src, visual.title]);
  useEffect(() => {
    // A press in the frame moves the app's focus into it: the app's window blurs with the frame active, the pointer on it.
    const pointed = () => over.current || window.matchMedia?.("(hover: none)").matches === true;
    const onBlur = () => { if (document.activeElement === outer.current && pointed()) focusedAt.current = Date.now(); };
    const onMessage = (event: MessageEvent) => {
      const frame = outer.current;
      const message = pageMessage(event, frame?.contentWindow?.[0]);
      if (!frame || !message) return;
      if (message.kind === "size") return setHeight(message.height);
      const active = (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive === true;
      const pressed = document.activeElement === frame && pointed() && (active || Date.now() - focusedAt.current < PRESS_MS);
      if (pressed) openTerminalLink({ metaKey: false, ctrlKey: false }, message.href, undefined);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("blur", onBlur); window.removeEventListener("message", onMessage); };
  }, []);
  // The page's frame loads once; a later load means it went somewhere: it is retired.
  const watch = useCallback(() => {
    const page = outer.current?.contentDocument?.querySelector("iframe");
    page?.addEventListener("load", () => setRetired(true), { once: true });
  }, []);
  if (failed) return <p className="m-auto p-4 text-center text-[12px] text-subtext-0" data-testid="chat-visual-missing">This page is no longer available.</p>;
  if (retired) return <p className="m-auto p-4 text-center text-[12px] text-subtext-0" role="status" data-testid="chat-visual-retired">This page tried to open another address, so it was closed.</p>;
  if (!src || !doc) return null;
  return <iframe
    ref={outer}
    key={src}
    srcDoc={doc}
    title={visual.title}
    className="block w-full bg-transparent [border:0]"
    style={fit || height === null ? { height: fit ? "100%" : MIN_HEIGHT * 3 } : { height }}
    onLoad={watch}
    onMouseEnter={() => { over.current = true; }}
    onMouseLeave={() => { over.current = false; }}
    data-testid="chat-visual-frame"
  />;
}

/** The phone's Open: the page over the whole screen, its title and Close above it. */
export function VisualSheet() {
  const visual = useVisualSheet((state) => state.visual);
  const close = useCallback(() => useVisualSheet.setState({ visual: null }), []);
  const sheet = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!visual) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); close(); } };
    document.addEventListener("keydown", onKey, true);
    // A modal: what is behind it is out of reach (focus, a screen reader) while it is open, focus starts on Close,
    // and goes back where it was. Escape is not heard inside the page's frame; Close is always there.
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const behind = [...document.body.children].filter((el) => el !== sheet.current && !el.hasAttribute("inert"));
    behind.forEach((el) => el.setAttribute("inert", ""));
    closeButton.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey, true);
      behind.forEach((el) => el.removeAttribute("inert"));
      before?.focus();
    };
  }, [visual, close]);
  if (!visual) return null;
  return createPortal(
    <div ref={sheet} className="fixed inset-0 z-[2100] flex flex-col bg-panel-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" aria-label={visual.title} data-testid="chat-visual-sheet">
      <div className="flex h-11 shrink-0 items-center gap-2 px-3">
        <span className="min-w-0 flex-1 truncate text-[14px] text-fg">{visual.title}</span>
        <button ref={closeButton} type="button" className="h-8 cursor-pointer rounded-ui bg-surface-1 px-3 text-[13px] text-fg [border:0]" onClick={close}>Close</button>
      </div>
      <div className="min-h-0 flex-1"><VisualFrame key={visual.id} visual={visual} /></div>
    </div>,
    document.body,
  );
}
