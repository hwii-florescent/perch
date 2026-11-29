import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { getWorkspaceFileUrl } from "../base";
import { clickLinkOnKey, focusableLink, localDocumentLink, openLocalFileLink, openTerminalLink, tauriInvoke } from "../links";
import { isRelayMode } from "../relay/transport";
import { FILE_PREVIEW_MAX_CHARS, renderFilePreview } from "../markdown";
import { usePerchStore } from "../store";
import { workspaceRecord } from "../terminalScope";
import { requestFileLinks } from "../views/nativeChat/fileLinks";
import { openFileLink } from "../views/nativeChat/openFileLink";

const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;

/** The workspace path a relative Markdown link or `src` names beside `markdownPath`, or null for anything else
 * (a scheme, `//host`, an absolute path, or `..` climbing out of the workspace). The core re-checks confinement
 * (`workspace-file`, `fs.links`). */
export function localFilePath(markdownPath: string, src: string): string | null {
  if (/^[a-z][a-z\d+.-]*:/i.test(src) || src.startsWith("/") || src.includes("\\")) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(src.split(/[?#]/, 1)[0] ?? "");
  } catch {
    return null;
  }
  if (!relative || relative.includes("\0")) return null;
  const parts = markdownPath.split("/").slice(0, -1);
  for (const part of relative.split("/")) {
    if (part === "..") {
      if (parts.pop() === undefined) return null;
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.length ? parts.join("/") : null;
}

/** A relative Markdown link as the href the core resolves against the workspace (`fs.links`), decoded there once
 * (`native_ui/file_links.rs`): the link as written, still encoded, after the document's folder with each name
 * encoded, and its `#L12` kept. Null for anything `localFilePath` refuses. */
export function localLinkHref(markdownPath: string, href: string): string | null {
  if (localFilePath(markdownPath, href) === null) return null;
  const at = href.search(/[?#]/);
  const [relative, suffix] = at < 0 ? [href, ""] : [href.slice(0, at), href.slice(at)];
  const parts = markdownPath.split("/").slice(0, -1).map(encodeURIComponent);
  for (const part of relative.split("/")) {
    if (part === "..") {
      if (parts.pop() === undefined) return null;
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.length ? parts.join("/") + suffix : null;
}

/** `localFilePath` for an image. */
export function localImagePath(markdownPath: string, src: string): string | null {
  const path = localFilePath(markdownPath, src);
  return path && IMAGE_FILE.test(path) ? path : null;
}

/** A local link of the document: a relative one beside it (`localLinkHref`), or an absolute path or `file:` URL as
 * written, for the core to resolve. Null for anything else. */
const documentLink = (markdownPath: string, href: string) => localLinkHref(markdownPath, href) ?? (/^(?:file:|\/(?!\/))/i.test(href.trim()) ? href.trim() : null);

/** Rendered view of the live draft (`content`), not the saved file. Relative images load through the
 * confined local file route; remote hosts, which have no such route, and everything else show placeholders. A local
 * link of a document on this computer in the desktop app (relative beside it, the workspace root or a folder beside it
 * included, an absolute or `~/` path, a `file:` URL) takes a terminal's route (`openLocalFileLink`): the core resolves
 * it as written against the document's folder, and a file of a workspace opens in its file tab, a folder or a file in
 * no workspace is shown in Finder, as is any one on Cmd/Ctrl+click. Elsewhere the core finds the file in the document's
 * workspace (`fs.links`, confined: `documentLink`) and it opens in its tab; anything else opens nothing. Never a default
 * app, and a remote document's link never reaches this computer. */
export function WorkspaceMarkdownPreview({ workspaceId, path, content, local }: { workspaceId: string; path: string; content: string; local: boolean }) {
  const desktop = local && Boolean(tauriInvoke);
  const { html, truncated } = useMemo(() => renderFilePreview(content, (src) => {
    // A relay page's <img> fetches cannot go through the tunnel, so relative images stay placeholders there.
    const image = local && !isRelayMode() ? localImagePath(path, src) : null;
    return image ? getWorkspaceFileUrl(workspaceId, image) : null;
  }, (href) => (desktop ? localDocumentLink(href) : documentLink(path, href))), [content, local, desktop, path, workspaceId]);
  const [linkError, setLinkError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  // The same object while the document is: React writes `innerHTML` again for a new one, dropping the anchors set up below.
  const markup = useMemo(() => ({ __html: html }), [html]);
  // A local link the click opens takes focus and keys too.
  useEffect(() => { for (const anchor of Array.from(body.current?.querySelectorAll("a[data-file-path]") ?? [])) focusableLink(anchor); }, [html]);
  // Links act only on an explicit click and never navigate the app itself.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest("a");
    if (!link) return;
    event.preventDefault();
    setLinkError(null);
    const href = link.getAttribute("href");
    if (href) return openTerminalLink(event.nativeEvent, href, local ? "local" : undefined);
    const target = link.getAttribute("data-file-path");
    const workspace = workspaceRecord(usePerchStore.getState(), workspaceId);
    const hostId = workspace?.hostId;
    if (!target || !hostId) return;
    const modifiers = { metaKey: event.metaKey, ctrlKey: event.ctrlKey };
    if (desktop) {
      if (hostId === "local") void openLocalFileLink(modifiers, target, [workspace.path.replace(/\/+$/, ""), ...path.split("/").slice(0, -1)].join("/") || "/");
      return;
    }
    void requestFileLinks(workspaceId, hostId, [target]).then(([found]) => (found ? openFileLink(modifiers, workspaceId, hostId, found) : null), () => null).then(setLinkError);
  };
  const onAuxClick = (event: MouseEvent<HTMLDivElement>) => { if ((event.target as Element).closest("a")) event.preventDefault(); };
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]" tabIndex={0} role="region" aria-label={`Rendered preview of ${path}`} data-testid="workspace-markdown-preview">
      {truncated && <p role="status" className="mt-0 text-[0.7rem] text-yellow" data-testid="workspace-markdown-truncated">This document is large: only the first {FILE_PREVIEW_MAX_CHARS.toLocaleString()} characters are rendered. Switch to Source to see all of it.</p>}
      {/* The html is DOMPurify-sanitized by renderFilePreview with no implicit fetches. */}
      <div ref={body} className="message__markdown file-markdown" onClick={onClick} onAuxClick={onAuxClick} onKeyDown={clickLinkOnKey} dangerouslySetInnerHTML={markup} />
      {linkError && <p role="alert" className="mb-0 text-[0.75rem] text-red">{linkError}</p>}
    </div>
  );
}
