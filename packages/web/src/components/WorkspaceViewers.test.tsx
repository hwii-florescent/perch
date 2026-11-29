// @vitest-environment jsdom
import { forwardRef } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FileMetadata } from "@perch/shared";
import { localImagePath } from "./WorkspaceMarkdownPreview";

vi.mock("../ws", () => ({ socket: { connected: true, send: vi.fn(), connect: vi.fn(), onMessage: vi.fn(() => () => {}), onConnectionChange: vi.fn(() => () => {}) } }));
// CodeMirror is covered by e2e; here the editor is a textarea that edits the same draft the real one does.
vi.mock("./CodeEditor", () => ({
  CodeEditor: forwardRef<unknown, { value: string; onChange: (value: string) => void }>(function CodeEditor({ value, onChange }, _ref) {
    return <textarea data-testid="fake-editor" value={value} onChange={(event) => onChange(event.target.value)} />;
  }),
}));
// Relay pages tunnel media into object URLs (relay/transport.ts); `relay.url` is null while it is fetched.
const relay = vi.hoisted(() => ({ on: false, url: null as string | null }));
vi.mock("../relay/transport", () => ({
  isRelayMode: () => relay.on,
  useRelayUrl: (url: string) => (relay.on ? relay.url : url),
  relayDownload: vi.fn(),
}));
// The core's `fs.links`: which workspace paths name an existing file there.
const fileLinks = vi.hoisted(() => ({ resolve: vi.fn(async (_workspace: string, _host: string, _hrefs: string[]) => [] as { href: string; path: string }[]) }));
vi.mock("../views/nativeChat/fileLinks", async (real) => ({ ...(await real<typeof import("../views/nativeChat/fileLinks")>()), requestFileLinks: (workspace: string, hostId: string, hrefs: string[]) => fileLinks.resolve(workspace, hostId, hrefs) }));
const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
const { WorkspaceFilesView } = await import("../stock-ui/files/files");
const { WorkspaceFileAsset } = await import("./WorkspaceFileAsset");
const { MAX_IMAGE_BYTES } = await import("./WorkspaceImage");
const { usePerchStore } = await import("../store");
const { useWorkspaceFilesStore } = await import("../filesystemStore");
const { useFileTabs } = await import("../fileTabs");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base = { projectId: "p", path: "/tmp/w", name: "W", branch: "main", dirty: false, state: "active" as const, createdAt: 1, updatedAt: 1 };
const metadata = (path: string, overrides: Partial<FileMetadata> = {}): FileMetadata => ({ path, name: path.split("/").at(-1)!, size: 10, readonly: false, executable: false, kind: "file", ...overrides });
const initialFiles = useWorkspaceFilesStore.getState();
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  relay.on = false;
  relay.url = null;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  usePerchStore.setState({ connected: true, workspaces: [{ ...base, id: "w", hostId: "local" }, { ...base, id: "r", hostId: "remote-1" }] });
});
afterEach(() => { act(() => root.unmount()); host.remove(); useWorkspaceFilesStore.setState(initialFiles, true); });
const get = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const button = (label: string) => Array.from(host.querySelectorAll("button")).find((el) => el.textContent === label || el.getAttribute("aria-label") === label)!;
const click = (el: Element) => act(() => (el as HTMLElement).click());

async function openMarkdown(workspaceId: string, path: string, content: string, savedContent = content) {
  useWorkspaceFilesStore.setState({
    trees: {}, previews: {}, searches: {},
    openFile: vi.fn(), requestPreview: vi.fn(), requestTree: vi.fn(),
    documents: { [workspaceId]: { [path]: { workspaceId, path, metadata: metadata(path, { mediaType: "text/markdown" }), content, savedContent, state: "ready" } } },
  });
  await act(async () => root.render(<WorkspaceFilesView workspaceId={workspaceId} initialPath={path} layout="editor" />));
}

it("localImagePath resolves beside the Markdown file and never leaves the workspace", () => {
  expect(localImagePath("docs/guide.md", "img/a.png")).toBe("docs/img/a.png");
  expect(localImagePath("docs/guide.md", "../a.png?raw#x")).toBe("a.png");
  expect(localImagePath("README.md", "./a%20b.PNG")).toBe("a b.PNG");
  for (const bad of ["../a.png", "../../a.png", "docs/../../a.png", "/etc/a.png", "//evil.test/a.png", "https://evil.test/a.png", "file:///a.png", "a\\b.png", "%2e%2e/a.png", "a%00.png", "notes.txt", "%zz.png"]) {
    expect(localImagePath("README.md", bad), bad).toBeNull();
  }
  expect(localImagePath("docs/guide.md", "%2e%2e/%2e%2e/a.png")).toBeNull();
});

it("Markdown Preview renders the unsaved draft, leaves the editor and draft intact, and Source returns", async () => {
  await openMarkdown("w", "README.md", "# Draft title\n\n![x](pics/a.png) ![y](https://evil.test/y.png)", "# Saved title");
  expect(button("Preview")).toBeDefined();
  expect(get("workspace-markdown-preview")).toBeNull();
  click(button("Preview"));
  const preview = get("workspace-markdown-preview")!;
  expect(preview.querySelector("h1")?.textContent).toBe("Draft title");
  expect(preview.textContent).not.toContain("Saved title");
  expect(preview.querySelector("img")?.getAttribute("src")).toContain("workspace-file?workspaceId=w&path=pics%2Fa.png");
  expect(preview.querySelector(".md-placeholder")?.textContent).toBe("[image: y] https://evil.test/y.png");
  // Still mounted (hidden): caret/undo/draft are untouched, and the store draft is unchanged.
  expect(get("fake-editor")).not.toBeNull();
  expect(useWorkspaceFilesStore.getState().documents.w!["README.md"]!.content).toContain("Draft title");
  expect(button("Preview").getAttribute("aria-pressed")).toBe("true");
  click(button("Source"));
  expect(get("workspace-markdown-preview")).toBeNull();
  expect(button("Source").getAttribute("aria-pressed")).toBe("true");
});

it("Markdown preview follows edits made in Source", async () => {
  await openMarkdown("w", "notes.markdown", "one");
  click(button("Preview"));
  expect(get("workspace-markdown-preview")!.textContent).toContain("one");
  act(() => useWorkspaceFilesStore.setState((state) => ({ documents: { w: { "notes.markdown": { ...state.documents.w!["notes.markdown"]!, content: "two" } } } })));
  expect(get("workspace-markdown-preview")!.textContent).toContain("two");
});

it("a code file has no Preview button and no toggle; an HTML file keeps the server Preview", async () => {
  await openMarkdown("w", "main.ts", "const a = 1;");
  expect(button("Preview")).toBeUndefined();
  expect(host.querySelector('[aria-label="Markdown view"]')).toBeNull();
  await openMarkdown("w", "page.html", "<p>hi</p>");
  expect(button("Preview")).toBeDefined();
  expect(host.querySelector('[aria-label="Markdown view"]')).toBeNull();
});

it("remote-host Markdown renders through the same document store, with local images as placeholders", async () => {
  await openMarkdown("r", "README.md", "# Remote\n\n![x](pics/a.png)");
  click(button("Preview"));
  const preview = get("workspace-markdown-preview")!;
  expect(preview.querySelector("h1")?.textContent).toBe("Remote");
  expect(preview.querySelector("img")).toBeNull();
  expect(preview.querySelector(".md-placeholder")?.textContent).toBe("[image: x] pics/a.png");
});

it("relay pages cannot tunnel <img> fetches, so relative Markdown images stay placeholders", async () => {
  relay.on = true;
  await openMarkdown("w", "README.md", "# Relay\n\n![x](pics/a.png)");
  click(button("Preview"));
  const preview = get("workspace-markdown-preview")!;
  expect(preview.querySelector("img")).toBeNull();
  expect(preview.querySelector(".md-placeholder")?.textContent).toBe("[image: x] pics/a.png");
});

it("a relative link reaches the core as written, encoded once, so its file's name is decoded once", async () => {
  fileLinks.resolve.mockClear();
  fileLinks.resolve.mockImplementation(async () => []);
  await openMarkdown("w", "my docs/README.md", "[a](notes%20v2.md) [b](<notes v2.md>) [c](notes%2520v2.md) [d](a%23b.md#L5) [e](café.md) [f](q%3F.md) [g](../top.md#L12)");
  click(button("Preview"));
  const anchors = Array.from(get("workspace-markdown-preview")!.querySelectorAll("a"));
  const sent = ["my%20docs/notes%20v2.md", "my%20docs/notes%20v2.md", "my%20docs/notes%2520v2.md", "my%20docs/a%23b.md#L5", "my%20docs/caf%C3%A9.md", "my%20docs/q%3F.md", "top.md#L12"];
  expect(anchors.map((anchor) => anchor.getAttribute("data-file-path"))).toEqual(sent);
  for (const anchor of anchors) await act(async () => { anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
  expect(fileLinks.resolve.mock.calls.map(([, , [href]]) => href)).toEqual(sent);
});

it("links act only on click and never navigate the app: http(s) opens outside, a relative file link in Perch's file tab once the core finds it", async () => {
  fileLinks.resolve.mockImplementation(async (_workspace, _host, [path]) => (path === "docs/a.md" ? [{ href: path, path }] : []));
  useFileTabs.setState({ tabs: [], active: null });
  await openMarkdown("w", "docs/README.md", '[web](https://example.com/x) [rel](./a.md) [js](javascript:alert(1)) [folder](./pics/) [up](../../x.md) <a data-file-path="../../etc/passwd">planted</a>');
  click(button("Preview"));
  const anchors = Array.from(get("workspace-markdown-preview")!.querySelectorAll("a"));
  expect(openWindow).not.toHaveBeenCalled();
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
  act(() => { anchors[0]!.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
  expect(openWindow).toHaveBeenCalledWith("https://example.com/x", "_blank", "noopener");
  // Only our resolution of a relative link survives: one the document wrote itself, or one climbing out, names nothing.
  expect(anchors.map((anchor) => anchor.getAttribute("data-file-path"))).toEqual([null, "docs/a.md", null, "docs/pics", null, null]);
  for (const anchor of anchors.slice(1)) {
    expect(anchor.hasAttribute("href")).toBe(false);
    for (const type of ["click", "auxclick"]) {
      const inert = new MouseEvent(type, { bubbles: true, cancelable: true });
      await act(async () => { anchor.dispatchEvent(inert); });
      expect(inert.defaultPrevented).toBe(true);
    }
  }
  expect(fileLinks.resolve.mock.calls).toEqual([["w", "local", ["docs/a.md"]], ["w", "local", ["docs/pics"]]]);
  // The file opens in its tab; the folder, which is no file, opens nothing.
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path: "docs/a.md" }]);
  expect(openWindow).toHaveBeenCalledTimes(1);
});

it("desktop: a Markdown or chat link takes a terminal's route: a file of a workspace in its tab, a folder or a file elsewhere in Finder, a remote one nothing", async () => {
  vi.resetModules();
  // The desktop's `file_link_path` is the core's resolver; this one decodes a `file:` URL's path once, as it does.
  const invoke = vi.fn(async (command: string, args?: { href?: string }) => (command === "file_link_path" ? (args!.href!.startsWith("file:///") ? decodeURIComponent(args!.href!.slice(7).split("#")[0]!) : null) : undefined));
  const finder = () => invoke.mock.calls.filter(([command]) => command !== "file_link_path");
  (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = { invoke };
  // The core's `fs.links`: only a file inside the workspace resolves, a folder does not.
  fileLinks.resolve.mockImplementation(async (_workspace, _host, hrefs) => hrefs.filter((href) => href === "file:///tmp/w/docs/a.md" || href === "docs/a.md").map((href) => ({ href, path: "docs/a.md" })));
  const { WorkspaceMarkdownPreview } = await import("./WorkspaceMarkdownPreview");
  const { ChatMarkdown } = await import("../views/nativeChat/ChatMarkdown");
  const { useFileTabs: tabs } = await import("../fileTabs");
  const { usePerchStore: store } = await import("../store");
  store.setState({ workspaces: [{ ...base, id: "w", hostId: "local" }, { ...base, id: "r", hostId: "remote-1" }] });
  tabs.setState({ tabs: [], active: null });
  const settle = () => act(() => new Promise((done) => setTimeout(done, 10)));
  const clickAll = async () => {
    for (const anchor of Array.from(host.querySelectorAll("a"))) {
      act(() => { anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
      await settle();
    }
  };
  const links = "[rel](./a.md) [abs](/tmp/w/docs/a.md) [url](file:///tmp/w/docs/a.md#L3) [folder](./pics/) [out](/etc/hosts) [web](javascript:alert(1))";
  await act(async () => root.render(<WorkspaceMarkdownPreview workspaceId="w" path="docs/README.md" content={links} local />));
  await clickAll();
  expect(tabs.getState().tabs).toEqual([{ workspaceId: "w", path: "docs/a.md" }]);
  expect(finder()).toEqual([["reveal_in_finder", { path: "/tmp/w/docs/pics" }], ["reveal_in_finder", { path: "/etc/hosts" }]]);
  // A local session's chat: a link the core resolved opens in its tab; a folder or a file elsewhere is shown in Finder.
  invoke.mockClear(); tabs.setState({ tabs: [], active: null });
  await act(async () => root.render(<ChatMarkdown text="[f](docs/a.md) [d](docs/) [o](/etc/hosts)" fileLinks={{ workspaceId: "w", hostId: "local" }} />));
  await settle();
  await clickAll();
  expect(tabs.getState().tabs).toEqual([{ workspaceId: "w", path: "docs/a.md" }]);
  expect(finder()).toEqual([["reveal_in_finder", { path: "/tmp/w/docs/" }], ["reveal_in_finder", { path: "/etc/hosts" }]]);
  // A remote document's links name files on that host: the core may open one there, nothing reaches Finder.
  invoke.mockClear(); tabs.setState({ tabs: [], active: null });
  await act(async () => root.render(<WorkspaceMarkdownPreview workspaceId="r" path="docs/README.md" content={links} local={false} />));
  await clickAll();
  expect(invoke).not.toHaveBeenCalled();
  expect(fileLinks.resolve).toHaveBeenLastCalledWith("r", "remote-1", ["/etc/hosts"]);
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

const renderAsset = (file: FileMetadata, workspaceId = "w") => act(() => root.render(<WorkspaceFileAsset workspaceId={workspaceId} metadata={file} />));
const picture = metadata("pics/a.png", { mediaType: "image/png" });
const loaded = (width: number, height: number) => {
  const img = get("workspace-file-image") as HTMLImageElement;
  Object.defineProperty(img, "naturalWidth", { value: width, configurable: true });
  Object.defineProperty(img, "naturalHeight", { value: height, configurable: true });
  act(() => { img.dispatchEvent(new Event("load")); });
  return img;
};

it("image viewer shows natural dimensions once decoded and has labelled Fit / 100% / zoom controls", () => {
  renderAsset(picture);
  expect(get("workspace-image-info")!.textContent).toBe("");
  const img = loaded(800, 600);
  expect(get("workspace-image-info")!.textContent).toBe("800 × 600 · Fit");
  expect(host.querySelector('[role="toolbar"]')?.getAttribute("aria-label")).toBe("Image view");
  for (const label of ["Zoom in", "Zoom out", "Fit", "100%"]) expect(button(label)).toBeDefined();
  click(button("100%"));
  expect(img.style.width).toBe("800px");
  expect(get("workspace-image-info")!.textContent).toBe("800 × 600 · 100%");
  click(button("Fit"));
  expect(img.style.width).toBe("");
});

it("through the relay the image viewer waits for the tunnelled object URL, then decodes it", () => {
  relay.on = true;
  renderAsset(picture);
  expect(get("workspace-file-image")).toBeNull();
  expect(host.textContent).toContain("Loading…");
  relay.url = "blob:http://relay.test/abc";
  renderAsset(picture);
  expect(get("workspace-file-image")!.getAttribute("src")).toBe("blob:http://relay.test/abc");
  loaded(32, 16);
  expect(get("workspace-image-info")!.textContent).toBe("32 × 16 · Fit");
});

it("image zoom steps are clamped and reachable from the keyboard on the pane", () => {
  renderAsset(picture);
  const img = loaded(20000, 10000);
  const pane = host.querySelector<HTMLElement>("[tabindex='0']")!;
  expect(pane.getAttribute("aria-label")).toContain("Plus and minus zoom");
  // 100% of a 20000px image would exceed the layer cap, so it is clamped; further zoom-in stays at the cap.
  act(() => { pane.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true })); });
  expect(parseFloat(img.style.width)).toBeCloseTo(16384);
  act(() => { pane.dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true })); });
  expect(parseFloat(img.style.width)).toBeCloseTo(16384);
  for (let i = 0; i < 40; i++) act(() => { pane.dispatchEvent(new KeyboardEvent("keydown", { key: "-", bubbles: true })); });
  expect(parseFloat(img.style.width)).toBeCloseTo(1000); // MIN_SCALE 5%
});

it("a zero-size decode (sizeless SVG) offers no dimensions or zoom beyond Fit", () => {
  renderAsset(metadata("logo.svg", { mediaType: "image/svg+xml" }));
  loaded(0, 0);
  expect(get("workspace-image-info")!.textContent).toBe("");
  expect((button("Zoom in") as HTMLButtonElement).disabled).toBe(true);
});

it("corrupt images fall back to a message with the download action, not a broken icon", () => {
  renderAsset(picture);
  act(() => { get("workspace-file-image")!.dispatchEvent(new Event("error")); });
  expect(get("workspace-file-image")).toBeNull();
  expect(host.textContent).toContain("Preview unavailable");
  expect(host.textContent).toContain("corrupt");
  expect(host.querySelector("a[download]")).not.toBeNull();
});

it("oversized images are not decoded and keep the download action", () => {
  renderAsset({ ...picture, size: MAX_IMAGE_BYTES + 1 });
  expect(get("workspace-file-image")).toBeNull();
  expect(host.textContent).toContain("Image too large to preview");
  expect(host.querySelector("a[download]")).not.toBeNull();
});

it("remote-host images still say media is unavailable", () => {
  renderAsset(picture, "r");
  expect(host.textContent).toContain("Remote media is not available yet");
});
