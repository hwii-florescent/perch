import { effectiveWorkspace, usePerchStore } from "./store";
import { useFileTabs } from "./fileTabs";

export const BROWSER_SEARCH_ENGINES = [
  { id: "google", label: "Google", url: "https://www.google.com/search" },
  { id: "duckduckgo", label: "DuckDuckGo", url: "https://duckduckgo.com/" },
  { id: "bing", label: "Bing", url: "https://www.bing.com/search" },
  { id: "brave", label: "Brave", url: "https://search.brave.com/search" },
] as const;

/** `uri` as a URL, or null when it isn't one (stored tab URLs and terminal text are untrusted). */
export function parseUrl(uri: string): URL | null {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

/** The http(s) URL `uri` names, or null: a terminal link is untrusted output, so nothing else is opened. */
export function webUrl(uri: string): string | null {
  const url = parseUrl(uri);
  return url && (url.protocol === "http:" || url.protocol === "https:") ? url.href : null;
}

/** A local `file:` URL (host empty or localhost) as an agent prints it, or null. Only the desktop
 * app's native browser can show one, so callers gate on `tauriInvoke`. */
export function fileUrl(uri: string): string | null {
  // Agents also link a bare absolute path (`/tmp/index.html`) as written in their markdown.
  const url = parseUrl(/^\/(?!\/)/.test(uri) ? `file://${uri}` : uri);
  return url?.protocol === "file:" && (url.hostname === "" || url.hostname === "localhost") ? url.href : null;
}

/** Address-bar input, not terminal output: infer a web address or search for words. */
export function browserAddress(input: string, searchEngine = "google"): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^https?:/i.test(value)) return webUrl(value);
  // A port is not a scheme: localhost:3000 and example.com:8443 are addresses.
  const hostPort = /^(?:[^\s/:?#]+|\[[^\]]+\]):\d+(?:[/?#]|$)/.test(value);
  if (/^[a-z][a-z\d+.-]*:/i.test(value) && !hostPort) return null;
  const url = parseUrl(`https://${value}`);
  if (!/\s/.test(value) && url && (hostPort || url.hostname.includes(".") || url.hostname.startsWith("[") || url.hostname === "localhost")) {
    const host = url.hostname;
    // Dev servers and IP literals commonly have no TLS; explicit HTTPS above is preserved.
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || !host.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return webUrl(`http://${value}`);
    return url.href;
  }
  const engine = BROWSER_SEARCH_ENGINES.find(({ id }) => id === searchEngine) ?? BROWSER_SEARCH_ENGINES[0];
  return `${engine.url}?${new URLSearchParams({ q: value })}`;
}

/** The desktop app's IPC, absent in a plain browser (the headless web server). */
export const tauriInvoke = (window as { __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__?.invoke;

/** Open `url` in the OS default browser. The desktop app has no `window.open`, so it asks the shell.
 * Only http(s) goes out, as the desktop's `open_external` and the native client's `open_link` allow:
 * a `javascript:`, `file:` or custom-scheme URL from a screen or a stored tab is dropped here. */
export function openExternal(raw: string): void {
  const url = webUrl(raw);
  if (!url) return;
  if (tauriInvoke) void tauriInvoke("open_external", { url }).catch(() => {});
  // `noopener` denies the new tab a `window.opener` back-reference to this app.
  // pi-lens-ignore: no-open-redirect
  else window.open(url, "_blank", "noopener");
}

/** A click on a link in a terminal or agent TUI: Cmd/Ctrl+click opens the OS browser,
 * a plain click opens perch's own browser tab in the workspace on screen. A local file opens inside Perch
 * (its browser tab shows it), as Orca and VS Code open a terminal's file link; Cmd/Ctrl+click shows it in
 * Finder, which launches nothing, so a program's link never reaches the OS's default app. `hostId` is the
 * host whose program printed the link (the terminal's or chat's session), `undefined` when unknown. */
export function openTerminalLink(event: Pick<MouseEvent, "metaKey" | "ctrlKey">, uri: string, hostId: string | undefined): void {
  const workspace = effectiveWorkspace(usePerchStore.getState());
  // A path a remote host's program printed names a file on that host, never one on this computer: only a
  // link from a known local origin opens a local file, whatever workspace is focused.
  const local = tauriInvoke && hostId === "local" ? fileUrl(uri) : null;
  const url = local ?? webUrl(uri);
  if (!url) return;
  if (local && tauriInvoke && (event.metaKey || event.ctrlKey || !workspace)) {
    try {
      void tauriInvoke("reveal_in_finder", { path: decodeURIComponent(new URL(local).pathname) }).catch(() => {});
    } catch { /* a malformed escape names no file */ }
    return;
  }
  if (event.metaKey || event.ctrlKey || !workspace) openExternal(url);
  else useFileTabs.getState().open(workspace.id, url, "browser");
}
