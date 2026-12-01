import { useCallback, useState } from "react";
import type { NativeUiVisual } from "@perch/shared";
import { getVisualUrl } from "../../base";
import { useRelayUrl } from "../../relay/transport";

/**
 * A picture an agent showed in the chat (`perch show`), filling its box: the core's copy through `{base}visual?id=`
 * (fetched into an object URL through the relay). The `<img>` is the only decoder, so an SVG never runs script and
 * never loads what it names; the route's headers sandbox it besides. `full`: the enlarged view, fitted to its box.
 */
export function ChatVisual({ visual, full = false }: { visual: NativeUiVisual; full?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = useRelayUrl(getVisualUrl(visual.id), useCallback(() => setFailed(true), []));
  if (failed) return <span className="m-auto px-2 text-center text-[0.75rem] text-subtext-0" data-testid="chat-visual-missing">This picture is no longer available.</span>;
  if (!url) return null;
  return <img
    src={url}
    alt={visual.title}
    loading={full ? "eager" : "lazy"}
    decoding="async"
    draggable={false}
    className={full ? "max-h-full max-w-full rounded-ui object-contain shadow-[0_8px_32px_rgba(0,0,0,0.5)]" : "block size-full object-contain"}
    onError={() => setFailed(true)}
    data-testid="chat-visual-image"
  />;
}
