import { useCallback, useState } from "react";
import type { FileMetadata } from "@perch/shared";
import { getWorkspaceFileUrl } from "../base";
import { isRelayMode, relayDownload, useRelayUrl } from "../relay/transport";
import { useWorkspaceFilesStore } from "../filesystemStore";
import { usePerchStore } from "../store";
import { workspaceRecord } from "../terminalScope";
import { cn } from "../lib/cn";
import { GHOST_BUTTON } from "./ui/icon-button";
import { MAX_IMAGE_BYTES, WorkspaceImage } from "./WorkspaceImage";
import { WorkspacePdf } from "./WorkspacePdf";
import { assetKind } from "./workspaceFileKind";

/** Media stays outside text buffers. Browser viewers handle images/audio/video;
 * PDF.js is lazy-loaded because embedded native PDF plugins are unreliable. */
export function WorkspaceFileAsset({ workspaceId, metadata }: { workspaceId: string; metadata: FileMetadata }) {
  const [failed, setFailed] = useState(false);
  const extraction = useWorkspaceFilesStore((state) => state.extractions[workspaceId]?.[metadata.path]);
  const extract = useWorkspaceFilesStore((state) => state.extractArchive);
  const fileUrl = getWorkspaceFileUrl(workspaceId, metadata.path);
  // On the LAN the URL itself; through the relay, the file fetched into an object URL.
  const url = useRelayUrl(fileUrl, useCallback(() => setFailed(true), []));
  const kind = assetKind(metadata.mediaType);
  // A remote file is read through the hub when its host relays `fs.content.v1`; never as a local path.
  const remoteUnsupported = usePerchStore((state) => {
    const hostId = workspaceRecord(state, workspaceId)?.hostId ?? "local";
    return hostId !== "local" && !state.workspaceCapabilitiesByHost[hostId]?.includes("fs.content.v1");
  });
  const archive = kind === "archive";
  const oversized = kind === "image" && metadata.size > MAX_IMAGE_BYTES;
  const hasPreview = kind !== undefined && !archive && !remoteUnsupported && !oversized;
  let unavailableDescription = "Download this file to open it in another app. Media support depends on your browser and codecs.";
  if (remoteUnsupported) unavailableDescription = "Use your SSH tools to download this file. Perch will not open a remote path on this machine.";
  else if (archive) unavailableDescription = "Extract into a new folder beside this archive. Existing files are never overwritten.";
  let unavailableTitle = "No preview for this file type";
  if (remoteUnsupported) unavailableTitle = "Remote media is not available yet";
  else if (archive) unavailableTitle = "Compressed archive";
  else if (oversized) {
    unavailableTitle = "Image too large to preview";
    unavailableDescription = `This image is ${Math.round(metadata.size / 1048576)} MB. Download it to open it in another app.`;
  } else if (failed) {
    unavailableTitle = "Preview unavailable";
    if (kind === "image") unavailableDescription = "The image may be corrupt or in a format this browser cannot decode. Download it to open it in another app.";
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={`Previewing ${metadata.path}`} data-testid="workspace-file-asset">
      <header className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]">
        <strong className="min-w-0 flex-1 truncate" title={metadata.path}>{metadata.path}</strong>
        {archive && <button type="button" className={cn(GHOST_BUTTON, "min-h-8 px-2")} disabled={extraction?.state === "loading"} onClick={() => extract(workspaceId, metadata.path)}>
          {extraction?.state === "loading" ? "Extracting…" : "Extract"}
        </button>}
        {!remoteUnsupported && <a className={cn(GHOST_BUTTON, "inline-flex min-h-8 items-center px-2")} href={getWorkspaceFileUrl(workspaceId, metadata.path, true)} download={metadata.name} onClick={(event) => {
          if (!isRelayMode()) return;
          event.preventDefault();
          void relayDownload(getWorkspaceFileUrl(workspaceId, metadata.path, true), metadata.name);
        }}>Download</a>}
      </header>
      {extraction?.state === "ready" && <p role="status" className="m-0 px-3 py-2 text-[0.75rem] text-subtext-0">Extracted to {extraction.destination}. Find it in the file tree.</p>}
      {extraction?.state === "error" && <p role="alert" className="m-0 px-3 py-2 text-[0.75rem] text-red">{extraction.error}</p>}
      {!hasPreview || failed ? (
        <div className="grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0">
          <strong className="text-fg">{unavailableTitle}</strong>
          <span>{unavailableDescription}</span>
        </div>
      ) : kind === "image" && url !== null ? (
        <WorkspaceImage url={url} name={metadata.name} onFail={() => setFailed(true)} />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-auto p-3">
          {url === null && <span className="text-[0.8rem] text-subtext-0" role="status">Loading…</span>}
          {url !== null && kind === "video" && <video className="max-h-full max-w-full" src={url} controls preload="metadata" onError={() => setFailed(true)} aria-label={metadata.name} data-testid="workspace-file-video" />}
          {url !== null && kind === "audio" && <audio className="max-w-full" src={url} controls preload="metadata" onError={() => setFailed(true)} aria-label={metadata.name} />}
          {url !== null && kind === "pdf" && <WorkspacePdf url={url} />}
        </div>
      )}
    </section>
  );
}
