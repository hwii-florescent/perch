import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { FsLink } from "@perch/shared";
import { closedCode, splitMarkdown } from "../../markdown";
import { clickLinkOnKey, focusableLink, localDocumentLink, openLocalFileLink, openTerminalLink, tauriInvoke, webUrl } from "../../links";
import { usePerchStore } from "../../store";
import { workspaceRecord } from "../../terminalScope";
import { cn } from "../../lib/cn";
import "../../chatFont"; // applies the saved --chat-font-scale as soon as a chat can show
import { CodeBlock } from "./CodeBlock";
import { SafeHtml } from "./SafeHtml";
import { MAX_UI_ELEMENTS, PerchUi, uiShown } from "./UiBlocksView";
import { MAX_UI_FENCES, parseUi } from "./uiBlocks";
import { ChatDiagram } from "./ChatDiagram";
import { DIAGRAMS_CAPABILITY, MAX_DIAGRAMS, diagramFits, fenceDisplayMath, hasDiagramFence, isDiagramLang } from "./displayMath";
import { anchorTarget, couldBeFile, linkTargets, requestFileLinks } from "./fileLinks";
import { openFileLink } from "./openFileLink";

const FILE_LINK = "cursor-pointer rounded-ui bg-surface-1 px-1 font-mono text-[0.9em] text-fg no-underline hover:text-accent";

/**
 * An agent's Markdown, the one way a package draws it (`Markdown` in `@perch/sdk` 1.5). This is a fixed part of
 * Perch, not package source: the HTML comes from `markdown.ts` (marked + DOMPurify) and is sanitized again where it
 * is inserted (`SafeHtml`, nodes, never an HTML string); `perch-ui` blocks are parsed as plain data (`uiBlocks.ts`)
 * and drawn as text; code is highlighted by Perch's own grammar. A click on a link never navigates the app: a web
 * URL opens outside it, a link the core resolved to a file of the workspace (`fileLinks`) opens it as a tab
 * (Cmd/Ctrl: shown in Finder, local desktop only; never its default app), any other local link of a local session takes
 * a terminal's route in the desktop app: the core resolves it as written against the workspace (`~/` is the home folder)
 * and names the one file for the tab and for Finder (a folder or a file in no workspace is shown there, `openLocalFileLink`),
 * and anything else, a middle click and an SVG link included, does nothing. When the core draws them
 * (`chat.diagrams.v1`), a Mermaid fence and display math (`$$…$$` and `math` fences, `displayMath.ts`) are pictures
 * the core made (`ChatDiagram`), each once its fence closes.
 */
export function ChatMarkdown({ text, streaming = false, fileLinks }: { text: string; streaming?: boolean; fileLinks?: { workspaceId: string; hostId: string } }) {
  const diagrams = usePerchStore((state) => !!state.serverInfo?.capabilities?.includes(DIAGRAMS_CAPABILITY));
  const source = useMemo(() => (diagrams ? fenceDisplayMath(text) : text), [diagrams, text]);
  const segments = useMemo(() => splitMarkdown(source, streaming), [source, streaming]);
  // Only a closed fence is drawn, and only as written: one still open (streaming, or left so) stays code until it
  // closes, as natively. While a message streams `splitMarkdown` reads it repaired for display (`repairMarkdown` shuts
  // the last backtick fence, and knows no tilde one), so a block it reads otherwise than as written waits as code.
  const closed = useMemo(() => (diagrams && hasDiagramFence(source) ? closedCode(source) : []), [diagrams, source]);
  const html = useMemo(() => segments.map((segment) => (segment.kind === "html" ? segment.html : "")).join(""), [segments]);
  const body = useRef<HTMLDivElement>(null);
  const { workspaceId, hostId } = fileLinks ?? {};
  // Links that name a file in the workspace become pills that open it; the core decides which do.
  const [files, setFiles] = useState<ReadonlyMap<string, FsLink>>(new Map());
  const [linkError, setLinkError] = useState<string | null>(null);
  useEffect(() => {
    if (!workspaceId || !hostId || streaming) return;
    const targets = linkTargets(html);
    if (!targets.length) return;
    let current = true;
    requestFileLinks(workspaceId, hostId, targets).then((links) => { if (current) setFiles(new Map(links.map((link) => [link.href, link]))); }, () => {});
    return () => { current = false; };
  }, [html, workspaceId, hostId, streaming]);
  /** The workspace folder a local link that is no file of it is resolved against on this computer (the desktop app's
   * terminal route), or null where it opens nothing. */
  const localBase = (href: string) => {
    const workspace = workspaceId ? workspaceRecord(usePerchStore.getState(), workspaceId) : undefined;
    return tauriInvoke && hostId === "local" && workspace?.hostId === "local" && couldBeFile(href) && localDocumentLink(href) ? workspace.path : null;
  };
  useEffect(() => {
    for (const anchor of Array.from(body.current?.querySelectorAll("a[href], a[data-href]") ?? [])) {
      const href = anchorTarget(anchor);
      const link = files.get(href);
      // Every local link a click opens takes focus and keys too.
      if (!anchor.hasAttribute("href") && (link || localBase(href) !== null)) focusableLink(anchor);
      if (!link) continue;
      anchor.classList.add(...FILE_LINK.split(" "));
      anchor.setAttribute("data-file-path", link.path);
      anchor.setAttribute("title", link.line ? `${link.path}:${link.line}` : link.path);
    }
  }, [html, files]);
  const open = (event: MouseEvent<HTMLDivElement>) => {
    // Any anchor, an SVG one (`xlink:href`) included: the app itself never navigates.
    const anchor = (event.target as Element).closest?.("a");
    if (!anchor) return;
    event.preventDefault();
    setLinkError(null);
    const href = anchorTarget(anchor);
    if (webUrl(href)) { openTerminalLink(event.nativeEvent, href, hostId); return; }
    if (!workspaceId || !couldBeFile(href)) return;
    const link = files.get(href);
    if (link) return void openFileLink(event, workspaceId, hostId, link).then(setLinkError);
    // Not a file of the workspace (a folder, a file elsewhere): on this computer, the terminal's route.
    const base = localBase(href);
    if (base !== null) void openLocalFileLink(event, href, base);
  };
  // A middle click or other auxiliary press on a link opens nothing either.
  const aux = (event: MouseEvent<HTMLDivElement>) => { if ((event.target as Element).closest?.("a")) event.preventDefault(); };
  // The message's perch-ui blocks share one element budget, each part passing what it leaves to the next, and at most
  // `MAX_UI_FENCES` fences are drawn as blocks.
  let budget = MAX_UI_ELEMENTS;
  let fences = 0;
  let drawn = 0;
  let code = -1; // the code segment's place among the message's code blocks
  return <>
    <div ref={body} onClick={open} onAuxClick={aux} onKeyDown={clickLinkOnKey} className="message__markdown whitespace-normal" data-testid="chat-markdown">
      {segments.map((segment, index) => {
        if (segment.kind === "html") return <SafeHtml key={index} html={segment.html} />;
        code += 1;
        if (isDiagramLang(segment.lang) && closed[code] === segment.text && diagramFits(segment.text) && drawn < MAX_DIAGRAMS) {
          drawn += 1;
          return <ChatDiagram key={index} lang={segment.lang} source={segment.text} />;
        }
        const ui = segment.lang === "perch-ui" && fences < MAX_UI_FENCES ? parseUi(segment.text) : null;
        if (!ui) return <CodeBlock key={index} lang={segment.lang} text={segment.text} />;
        fences += 1;
        const start = budget;
        budget = uiShown(ui, start).left;
        return <PerchUi key={index} blocks={ui} budget={start} />;
      })}
    </div>
    {linkError && <div className={cn("message__error", "mt-[0.35rem] text-red")} role="alert">{linkError}</div>}
  </>;
}
