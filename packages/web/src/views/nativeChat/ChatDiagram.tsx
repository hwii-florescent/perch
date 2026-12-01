import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getDiagramUrl } from "../../base";
import { useRelayUrl } from "../../relay/transport";
import { CodeBlock } from "./CodeBlock";
import type { DiagramLang } from "./displayMath";

/** The side of the app's theme (`color-scheme` on `<html>`, set by `applyTheme`), followed as it changes. */
function subscribeScheme(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  return () => observer.disconnect();
}
const scheme = (): "light" | "dark" => (document.documentElement.style.getPropertyValue("color-scheme").trim() === "light" ? "light" : "dark");

/**
 * A Mermaid diagram or a display formula of an agent's message, drawn by the core as a path-only SVG for the theme's
 * side (`{base}diagram?lang=&theme=&source=`, fetched into an object URL through the relay). The `<img>` is the only
 * decoder, so nothing in it runs or loads; the route's headers sandbox it besides. It fills the message's width, never
 * larger than its own size, a formula centred. A source the core cannot draw (or that cannot be fetched) shows as the
 * code it is.
 */
export function ChatDiagram({ lang, source }: { lang: DiagramLang; source: string }) {
  const theme = useSyncExternalStore(subscribeScheme, scheme, () => "dark" as const);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [lang, theme, source]);
  const url = useRelayUrl(getDiagramUrl(lang, theme, source), useCallback(() => setFailed(true), []));
  if (failed) return <CodeBlock lang={lang} text={source} />;
  return <div className={lang === "math" ? "my-2 flex justify-center" : "my-2"} data-testid="chat-diagram">
    {url && <img
      src={url}
      alt={source.slice(0, 500)}
      decoding="async"
      draggable={false}
      className="block h-auto max-w-full"
      onError={() => setFailed(true)}
      data-testid="chat-diagram-image"
    />}
  </div>;
}
