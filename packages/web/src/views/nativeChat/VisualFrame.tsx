import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getVisualPageUrl, getVisualUrl } from "../../base";
import { openTerminalLink } from "../../links";
import { isRelayMode, useRelayUrl } from "../../relay/transport";
import { fileTabKey } from "../../fileTabs";
import { PageCard } from "../../stock-ui/chat/Attachments";
import { markVisualOpened, useOpenedVisuals, useVisualSheet, type OpenVisual } from "../../visualTabs";

/**
 * A page an agent showed in the chat (`perch show`, kind `html`), running only here, inside two frames:
 *
 * - The page's own frame: `sandbox="allow-scripts"` and never `allow-same-origin` (an opaque origin: no cookies,
 *   storage, Perch page or login; no forms, popups or top navigation), no referrer, its `src` the page's own address
 *   (`visual/<id>`: a frame policy matches paths, not queries, so `visual?id=` would admit every page), whose
 *   header policy (`visuals::HTML_CSP`) leaves it no network. Through the relay it is a `blob:` copy of what the
 *   core answers a page's frame (`&page`: only a page), framed only if it starts as the core serves a page
 *   ([PAGE_START]: the core's own `<meta>` policy first, which holds instead of the header). The frame starts empty and
 *   the app itself takes it to the copy: Chromium gives a copy the framing document loads that document's policy.
 * - Around it, a document of Perch's with no script at all, whose frame policy lets the page's frame hold only its own
 *   address: a page that sets `location` or follows a link is refused before any request leaves (a sandbox cannot
 *   stop a frame navigating itself). A frame that loads again anyway is retired, as Orca retires one that reloads.
 *
 * The page may talk to the app in two ways (the core's bootstrap): `{perch: "size", height}`, trusted only from the
 * page's own frame and clamped to [MIN_HEIGHT, MAX_HEIGHT], and `{perch: "link", href}`, opened only for https to
 * another host than this app's, only within [PRESS_MS] of a press in the frame with the pointer over it, and once per
 * press (`openTerminalLink`).
 */
export const MIN_HEIGHT = 80;
export const MAX_HEIGHT = 2000;
export const PRESS_MS = 5000;
/** How every page the core serves starts (`perch_core::visuals::served_page`: the doctype, then its policy). */
export const PAGE_START = "<!DOCTYPE html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none';";

const attribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The document around the page's frame, for the page at `src` (the core's route, or a `blob:` copy). */
export function frameDocument(src: string, title: string, scheme: "light" | "dark"): string {
  const address = new URL(src, window.location.href);
  // Only the page's own address (its path, exactly: a query or fragment of its own is the same page), or the blob
  // copies this app made. A copy is not named in the frame: the app takes the empty frame to it (`VisualFrame`), since
  // Chromium gives a copy this document loads this document's policy, under which no script runs.
  const copy = address.protocol === "blob:";
  const allowed = copy ? "blob:" : `${address.origin}${address.pathname}`.replace(/[\s;,']/g, encodeURIComponent);
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src ${allowed}">`
    + `<style>html,body{margin:0;height:100%;overflow:hidden;color-scheme:${scheme}}iframe{display:block;border:0;width:100%;height:100%;color-scheme:${scheme}}</style></head>`
    + `<body><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${attribute(title)}"${copy ? "" : ` src="${attribute(address.href)}"`}></iframe></body></html>`;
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
      // https only (as the Mac app's `handoff::open_link`), and never this app's own host: not Perch, nor the page.
      const url = new URL(data.href);
      if (url.protocol === "https:" && url.host !== window.location.host) return { kind: "link", href: url.href };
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
  // A press opens one link: used, the next one needs another press.
  const used = useRef(false);
  const [height, setHeight] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [retired, setRetired] = useState(false);
  // Through the relay the page becomes a `blob:` copy (framed as `blob:`), fetched by the route the relay carries, as
  // a page's frame asks (`&page`). No header comes with it: it is framed only if it starts as a page the core serves.
  const relayed = isRelayMode();
  const fetched = useRelayUrl(relayed ? `${getVisualUrl(visual.id)}&page=1` : getVisualPageUrl(visual.id), useCallback(() => setFailed(true), []));
  const [checked, setChecked] = useState<string | null>(null);
  useEffect(() => {
    if (!relayed || !fetched) return;
    let live = true;
    fetch(fetched).then((answer) => answer.blob()).then((copy) => copy.slice(0, PAGE_START.length).text()).then(
      (start) => { if (live) { if (start === PAGE_START) setChecked(fetched); else setFailed(true); } },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [relayed, fetched]);
  const src = relayed ? (checked === fetched ? fetched : null) : fetched;
  // Made once for the frame: a new document would reload the page and lose what the person did in it. It takes the
  // app's colour scheme as it opens.
  const doc = useMemo(() => (src ? frameDocument(src, visual.title, appScheme()) : null), [src, visual.title]);
  useEffect(() => {
    // A press in the frame moves the app's focus into it: the app's window blurs with the frame active, the pointer on it.
    const pointed = () => over.current || window.matchMedia?.("(hover: none)").matches === true;
    const onBlur = () => { if (document.activeElement === outer.current && pointed()) { focusedAt.current = Date.now(); used.current = false; } };
    const onMessage = (event: MessageEvent) => {
      const frame = outer.current;
      const message = pageMessage(event, frame?.contentWindow?.[0]);
      if (!frame || !message) return;
      if (message.kind === "size") return setHeight(message.height);
      const active = (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive === true;
      const pressed = document.activeElement === frame && pointed() && !used.current && (active || Date.now() - focusedAt.current < PRESS_MS);
      if (!pressed) return;
      // The press is used up; focus leaves the frame, so the next press into it is seen.
      used.current = true;
      focusedAt.current = 0;
      frame.blur();
      openTerminalLink({ metaKey: false, ctrlKey: false, shiftKey: false }, message.href, undefined);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("blur", onBlur); window.removeEventListener("message", onMessage); };
  }, []);
  // The app's theme changes (`themes.ts` sets the root's `color-scheme`): the open page follows it, as the Mac app's
  // does, without a reload. The framing document is the app's own (scriptless, same origin), so its styles can be set.
  useEffect(() => {
    const follow = () => {
      const around = outer.current?.contentDocument;
      if (!around) return;
      const scheme = appScheme();
      around.documentElement.style.colorScheme = scheme;
      around.querySelector("iframe")?.style.setProperty("color-scheme", scheme);
    };
    const watch = new MutationObserver(follow);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    return () => watch.disconnect();
  }, []);
  // The page's frame loads once; a later load means it went somewhere: it is retired.
  // Through the relay the frame starts empty and is taken to the checked copy first; that load is not a second one.
  const watch = useCallback(() => {
    const frame = outer.current;
    const page = frame?.contentDocument?.querySelector("iframe");
    if (!frame || !page || !src) return;
    const retire = () => page.addEventListener("load", () => setRetired(true), { once: true });
    if (!src.startsWith("blob:")) return retire();
    page.addEventListener("load", retire, { once: true });
    frame.contentWindow?.[0]?.location.replace(src);
  }, [src]);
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

/** A page's tab. One restored from an earlier visit (the tabs are kept) shows the page's card until the person presses
 * Open: a page runs only when the person opens it, never at launch (a page that hangs would hang the app again on
 * every launch, where frames share its thread). */
export function VisualTab({ workspaceId, visual }: { workspaceId: string; visual: OpenVisual }) {
  const key = fileTabKey({ workspaceId, path: visual.id, kind: "visual" });
  const opened = useOpenedVisuals((state) => state.keys.includes(key));
  if (opened) return <VisualFrame key={visual.id} visual={visual} />;
  return <div className="flex h-full items-center justify-center p-4" data-testid="visual-tab-card">
    <PageCard title={visual.title} onOpen={() => markVisualOpened(key)} />
  </div>;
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
