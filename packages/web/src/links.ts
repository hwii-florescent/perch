import { effectiveWorkspace, usePerchStore } from "./store";
import { fileTabKey, isBlankBrowser, useFileTabs } from "./fileTabs";
import { useBrowserPages } from "./browserPages";
import { activateTab, currentTabs, saveTabStrip, tabOrderKey } from "./workspaceTabs";
import { focusedSplit } from "./tiledPanes";
import { useSplitSets } from "./splitSets";
import { dropTab } from "./tabDrag";
import { moveBeside } from "./tabOrder";
import { requestFileLinks } from "./views/nativeChat/fileLinks";
import { openFileAction } from "./workspaceActions";
import { isPhoneDevice } from "./responsive";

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

/** A local `file:` URL (host empty or localhost) as an agent prints it, or null. Only the desktop app names a file of
 * this computer, so callers gate on `tauriInvoke`. */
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

/** A click on a link in a terminal or agent TUI: a web link opens as `openWebLink` says. A local file opens inside Perch, as VS Code opens a terminal's
 * file link: the core resolves it (`fs.links`) to a file of the local workspace holding it, and a plain click opens it
 * in that workspace's file tab, which shows any kind and runs nothing; a folder, a file in no workspace, or Cmd/Ctrl+
 * click is shown in Finder, which launches nothing. A program's link never reaches the OS's default app, nor the
 * browser tab, whose page could run. `hostId` is the host whose program printed the link (the terminal's or chat's
 * session), `undefined` when unknown. */
export function openTerminalLink(event: LinkClick, uri: string, hostId: string | undefined): void {
  // A path a remote host's program printed names a file on that host, never one on this computer: only a
  // link from a known local origin opens a local file, whatever workspace is focused.
  const local = tauriInvoke && hostId === "local" ? fileLinkHref(uri) : null;
  if (local) return void openLocalFileLink(event, local);
  const url = webUrl(uri);
  if (url) openWebLink(event, url);
}

type LinkClick = Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey">;

/** A person's click on web link `url`: Settings > General > Browser says where (`browserLinks`, Perch by
 * default), Shift held says the other place, and Cmd/Ctrl alone the OS browser. In Perch, a page of the workspace on
 * screen already at that address is used; else a new page takes the place of the browser on screen, or opens beside
 * the focused pane when no browser is on screen (as a tab of its own when that split is full). The native window's
 * `open_web_link` is the same rule. */
export function openWebLink(event: LinkClick, url: string): void {
  const state = usePerchStore.getState();
  const workspace = effectiveWorkspace(state);
  const perchFirst = state.settings?.browserLinks !== "system";
  const inPerch = event.shiftKey ? !perchFirst : perchFirst && !event.metaKey && !event.ctrlKey;
  // The phone has no browser pane to show a page in.
  if (!inPerch || !workspace || isPhoneDevice()) return void openExternal(url);
  const href = new URL(url).href;
  const atAddress = (address: string | undefined) => {
    try { return !!address && new URL(address).href === href; } catch { return false; }
  };
  const pages = useBrowserPages.getState().pages;
  const { tabs, activeId } = currentTabs();
  const browsers = tabs.flatMap((entry) => (entry.kind === "resource" && entry.tab.kind === "browser" && entry.tab.workspaceId === workspace.id ? [entry] : []));
  const found = browsers.find((entry) => atAddress(pages[entry.id]?.url ?? (isBlankBrowser(entry.tab) ? undefined : entry.tab.path)));
  const split = focusedSplit();
  const shown = split?.ids ?? (activeId ? [activeId] : []);
  if (found && shown.includes(found.id)) return activateTab(found);
  const onScreen = browsers.find((entry) => shown.includes(entry.id));
  let key = found?.id;
  if (!key) {
    // A tab named by this address that has moved on keeps its page: this one is new.
    const named = fileTabKey({ workspaceId: workspace.id, path: url, kind: "browser" });
    const path = useFileTabs.getState().tabs.some((tab) => fileTabKey(tab) === named) ? `blank:${crypto.randomUUID()}` : url;
    key = fileTabKey({ workspaceId: workspace.id, path, kind: "browser" });
    if (path !== url) useBrowserPages.getState().remember(key, url);
    useFileTabs.getState().open(workspace.id, path, "browser");
  }
  const order = tabOrderKey(usePerchStore.getState());
  if (onScreen) {
    // A page shown alone is simply followed by the new one.
    if (split && order) {
      useSplitSets.getState().replace(onScreen.id, key);
      saveTabStrip(order, moveBeside(currentTabs().tabs.map((entry) => entry.id), key, onScreen.id, false));
    }
  } else if (activeId && activeId !== key) {
    return dropTab(key, activeId, "right");
  }
  const entry = currentTabs().tabs.find((candidate) => candidate.id === key);
  if (entry) activateTab(entry);
}

/** The local workspace whose folder holds `path` most closely (a worktree can sit inside its repository's). */
const holdingWorkspace = (path: string) => usePerchStore.getState().workspaces
  .filter((w) => w.hostId === "local" && (path === w.path || path.startsWith(`${w.path.replace(/\/+$/, "")}/`)))
  .sort((a, b) => b.path.length - a.path.length)[0];

/** A terminal's local file link as the one `file:` URL the core decodes, once (`native_ui/file_links.rs`): a `file:` URL as
 * printed, or a bare absolute path, which names its file literally (`%`, `#` and `?` are part of the name), encoded
 * segment by segment; a `:line` suffix stays readable. */
export function fileLinkHref(uri: string): string | null {
  const text = uri.trim();
  if (/^\/(?!\/)/.test(text)) return `file://${text.split("/").map((part) => encodeURIComponent(part).replace(/%3A/gi, ":")).join("/")}`;
  return fileUrl(text) ? text : null;
}

/** A link a document or message wrote that could name a file of this computer (a `file:` URL, an absolute or `~/` path,
 * or one relative to its document), as written, for the core to resolve against the link's folder (`file_link_path`);
 * null for a web link, an anchor, another scheme or another computer's file. Its escapes are kept for the core to decode. */
export function localDocumentLink(href: string): string | null {
  const text = href.trim();
  if (/^file:/i.test(text)) return fileUrl(text) ? text : null;
  // `README.md:5` is a file and its line, not a scheme.
  const scheme = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^\s:/\\?#]+\.[\p{L}\p{N}_+-]+:\d+(?::\d+)?$/u.test(text);
  return !text || text.startsWith("#") || text.startsWith("//") || scheme ? null : text;
}

/** Open a local file link as a terminal's: a file of the local workspace holding it in that workspace's file tab; a
 * folder, a file in no workspace, or Cmd/Ctrl+click in Finder, which launches nothing. Desktop app only. `href` is a
 * terminal's `file:` URL, or a document's or chat's link as written (`localDocumentLink`) with `base`, the absolute
 * folder it is relative to. */
/** A local link a viewer opens on click is an anchor without `href` (its target is inert data), so it would take no focus
 * and no key: it gets a tab stop and the link role, and `clickLinkOnKey` gives Enter and Space its click. */
export function focusableLink(anchor: Element): void {
  anchor.setAttribute("tabindex", "0");
  anchor.setAttribute("role", "link");
}

/** Enter or Space on a focused local link (`focusableLink`) does what its click does, Cmd/Ctrl included. A web link
 * keeps its native Enter. */
export function clickLinkOnKey(event: Pick<KeyboardEvent, "key" | "target" | "metaKey" | "ctrlKey" | "preventDefault">): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  const anchor = event.target as Element;
  if (!anchor.matches?.("a:not([href])")) return;
  event.preventDefault();
  anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: event.metaKey, ctrlKey: event.ctrlKey }));
}

export async function openLocalFileLink(event: Pick<MouseEvent, "metaKey" | "ctrlKey">, href: string, base?: string): Promise<void> {
  // The core names the one file, decoded once, for the workspace choice, Finder and the tab alike.
  const path = await tauriInvoke?.("file_link_path", { href, base }).catch(() => null);
  if (typeof path !== "string") return; // a malformed escape, or another computer's file, names no file here
  const reveal = () => tauriInvoke?.("reveal_in_finder", { path }).catch(() => {});
  const workspace = event.metaKey || event.ctrlKey ? undefined : holdingWorkspace(path);
  if (!workspace) return void reveal();
  // That file as a `file:` URL, each name encoded, so `fs.links` reads back the very path (a `:` in a name included).
  const named = `file://${path.split("/").map(encodeURIComponent).join("/")}`;
  const [link] = await requestFileLinks(workspace.id, "local", [named]).catch(() => []);
  if (link) openFileAction({ workspaceId: workspace.id, path: link.path });
  else void reveal();
}
