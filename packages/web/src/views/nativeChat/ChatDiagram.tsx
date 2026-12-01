import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getDiagramUrl } from "../../base";
import { useRelayUrl } from "../../relay/transport";
import { CodeBlock } from "./CodeBlock";
import type { DiagramLang } from "./displayMath";

/** How long a failed load waits before it is tried once more (the native engine's `RETRY_AFTER`). */
export const RETRY_AFTER_MS = 10_000;

/** The side of the theme where `el` sits: its computed `color-scheme` where the browser computes one, else the nearest
 * set on it or an ancestor. A layout node with its own look sets one on itself (`LayoutRoot`); the app's is on `<html>`. */
function sideOf(el: HTMLElement | null): "light" | "dark" {
  const computed = el ? getComputedStyle(el).colorScheme : "";
  let scheme = computed && computed !== "normal" ? computed : "";
  for (let node: HTMLElement | null = el ?? document.documentElement; !scheme && node; node = node.parentElement) scheme = node.style.getPropertyValue("color-scheme").trim();
  return scheme.split(/\s+/)[0] === "light" ? "light" : "dark";
}

/**
 * A Mermaid diagram or a display formula of an agent's message, drawn by the core as a path-only SVG for the side of
 * the theme it sits in (`{base}diagram?lang=&theme=&source=`, fetched into an object URL through the relay). The `<img>`
 * is the only decoder, so nothing in it runs or loads; the route's headers sandbox it besides. It fills the message's
 * width, never larger than its own size, a formula centred. A source the core cannot draw (or that cannot be fetched)
 * shows as the code it is; a failed load is tried once more after `RETRY_AFTER_MS` (a relay blip, a busy core).
 */
export function ChatDiagram({ lang, source }: { lang: DiagramLang; source: string }) {
  // 0: the first try; 1: it failed, its code waits for the second; 2: the second try; 3: that failed too, code it stays.
  const [phase, setPhase] = useState(0);
  useEffect(() => setPhase(0), [lang, source]);
  useEffect(() => {
    if (phase !== 1) return;
    const retry = setTimeout(() => setPhase(2), RETRY_AFTER_MS);
    return () => clearTimeout(retry);
  }, [phase]);
  const failed = useCallback(() => setPhase((at) => (at === 0 ? 1 : at === 2 ? 3 : at)), []);
  if (phase === 1 || phase === 3) return <CodeBlock lang={lang} text={source} />;
  return <DiagramPicture key={phase} lang={lang} source={source} onError={failed} />;
}

/** One try at the picture, for the side of the theme its element sits in, followed as any look above it changes. */
function DiagramPicture({ lang, source, onError }: { lang: DiagramLang; source: string; onError: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const follow = () => setTheme(sideOf(el));
    follow();
    const observer = new MutationObserver(follow);
    for (let node: HTMLElement | null = el; node; node = node.parentElement) observer.observe(node, { attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, []);
  const url = useRelayUrl(theme && getDiagramUrl(lang, theme, source), onError);
  return <div ref={box} className={lang === "math" ? "my-2 flex justify-center" : "my-2"} data-testid="chat-diagram">
    {url && <img
      src={url}
      alt={source.slice(0, 500)}
      decoding="async"
      draggable={false}
      className="block h-auto max-w-full"
      onError={onError}
      data-testid="chat-diagram-image"
    />}
  </div>;
}
