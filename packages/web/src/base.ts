/**
 * perch is served under an arbitrary base path: "/" when run locally, or
 * "/proxy/<name>/<port>/" when opened through the devpod gateway from a
 * phone or another machine. Everything here derives that base path (and the
 * matching WS URL) purely from `window.location` at runtime, so a single
 * build (with Vite's relative `base: "./"`) works unmodified everywhere.
 */

/** The base path the app is served from, always with a trailing slash. */
export function getBasePath(): string {
  let path = window.location.pathname;
  if (path.endsWith("index.html")) {
    path = path.slice(0, -"index.html".length);
  }
  if (!path.endsWith("/")) {
    path += "/";
  }
  return path;
}

/** The `{base}ws` WebSocket URL the Rust core listens on (see server.rs). */
export function getWsUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${getBasePath()}ws`;
}

/** Descriptor-confined raw file content. Cookies carry paired-device auth. */
export function getWorkspaceFileUrl(workspaceId: string, path: string, download = false): string {
  const query = new URLSearchParams({ workspaceId, path });
  if (download) query.set("download", "1");
  return `${window.location.origin}${getBasePath()}workspace-file?${query}`;
}

/** The `{base}clipboard-image` HTTP upload URL (see server.rs's
 * `clipboard_image_upload` handler) — Wave 2 item 9's clipboard image paste.
 * Local host only: this always targets *this* perch instance's own HTTP
 * server, never a federated remote's (there is no HTTP route to a remote
 * perch — only its WS traffic is tunneled through the hub). */
export function getClipboardImageUploadUrl(ext: string): string {
  return `${window.location.origin}${getBasePath()}clipboard-image?ext=${encodeURIComponent(ext)}`;
}

/** `GET {base}git-blob?workspaceId=&target=&path=&side=`: one side of a changed picture in a comparison, served with the
 * workspace-file sandbox headers (local workspaces only). */
export function getGitBlobUrl(workspaceId: string, target: unknown, path: string, side: "old" | "new"): string {
  const query = new URLSearchParams({ workspaceId, target: JSON.stringify(target), path, side });
  return `${window.location.origin}${getBasePath()}git-blob?${query}`;
}

/** `GET {base}visual?id=`: the core's copy of a picture an agent showed in the chat (`perch show`). */
export function getVisualUrl(id: string): string {
  return `${window.location.origin}${getBasePath()}visual?id=${encodeURIComponent(id)}`;
}

/** `GET {base}visual/<id>`: a page an agent showed, at an address of its own (a frame policy can name it exactly). */
export function getVisualPageUrl(id: string): string {
  return `${window.location.origin}${getBasePath()}visual/${encodeURIComponent(id)}`;
}

/** `GET {base}diagram?lang=&theme=&source=`: a Mermaid diagram or a display formula, drawn by the core as a path-only SVG
 * for the light or dark side of the theme (capability `chat.diagrams.v1`). */
export function getDiagramUrl(lang: string, theme: "light" | "dark", source: string): string {
  return `${window.location.origin}${getBasePath()}diagram?lang=${encodeURIComponent(lang)}&theme=${theme}&source=${encodeURIComponent(source)}`;
}

/** `GET {base}upload?path=`: a picture the core staged, by the absolute path it gave back (a sent message's attachment). */
export function getAttachmentPreviewUrl(path: string): string {
  return `${window.location.origin}${getBasePath()}upload?path=${encodeURIComponent(path)}`;
}

/** The `{base}upload` HTTP endpoint (see server.rs's `attachment_upload`) —
 * one composer attachment per request, raw file bytes as the body, answering
 * `{"path": "/abs/path", "name": "sanitized.ext"}`. Without hostId, staging
 * stays local. An explicit hostId + scp intent asks this core to validate the
 * owning remote session and transfer via the configured SSH connection. */
export function getAttachmentUploadUrl(sessionId: string, name: string, hostId?: string): string {
  const query = `sessionId=${encodeURIComponent(sessionId)}&name=${encodeURIComponent(name)}`
    + (hostId ? `&hostId=${encodeURIComponent(hostId)}&scp=1` : "");
  return `${window.location.origin}${getBasePath()}upload?${query}`;
}
