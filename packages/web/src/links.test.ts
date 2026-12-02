// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePerchStore } from "./store";
import { fileTabKey, useFileTabs } from "./fileTabs";
import { useSplitSets } from "./splitSets";
import { useBrowserPages } from "./browserPages";
import { currentTabs } from "./workspaceTabs";
import { focusedSplit } from "./tiledPanes";
import { BROWSER_SEARCH_ENGINES, browserAddress, localDocumentLink, openExternal, openTerminalLink, webUrl } from "./links";

describe("browser addresses", () => {
  it.each([
    ["example.com", "https://example.com/"],
    ["  example.com/path?q=1  ", "https://example.com/path?q=1"],
    ["example.com:8443/path", "https://example.com:8443/path"],
    ["https://localhost:3000", "https://localhost:3000/"],
    ["http://example.com", "http://example.com/"],
    ["localhost", "http://localhost/"],
    ["localhost:3000", "http://localhost:3000/"],
    ["localhost:443", "http://localhost:443/"],
    ["localhost:3000/path?q=1#x", "http://localhost:3000/path?q=1#x"],
    ["app.localhost:5173", "http://app.localhost:5173/"],
    ["server.local", "http://server.local/"],
    ["127.0.0.1:8080", "http://127.0.0.1:8080/"],
    ["0.0.0.0:5173", "http://0.0.0.0:5173/"],
    ["192.168.1.2:3000", "http://192.168.1.2:3000/"],
    ["[::1]:3000", "http://[::1]:3000/"],
    ["devbox:3000", "http://devbox:3000/"],
  ])("resolves %s to %s", (input, expected) => {
    expect(browserAddress(input)).toBe(expected);
    expect(webUrl(expected)).toBe(expected);
  });

  it.each(["hello", "hello world", "what is x?", "C++ & Rust", "你好", "  hello  "])("searches for %s", (input) => {
    const url = browserAddress(input)!;
    expect(new URL(url).origin).toBe("https://www.google.com");
    expect(new URL(url).searchParams.get("q")).toBe(input.trim());
    expect(webUrl(url)).toBe(url);
  });

  it.each(BROWSER_SEARCH_ENGINES)("uses $label and encodes the query without changing addresses", ({ id, url }) => {
    const result = new URL(browserAddress("C++ & 你好", id)!);
    expect(result.origin + result.pathname).toBe(url);
    expect(result.searchParams.get("q")).toBe("C++ & 你好");
    expect(browserAddress("localhost:3000", id)).toBe("http://localhost:3000/");
    expect(browserAddress("example.com", id)).toBe("https://example.com/");
  });

  it("falls back safely for an unknown engine and malformed Unicode", () => {
    expect(browserAddress("hello", "unknown")).toBe("https://www.google.com/search?q=hello");
    expect(() => browserAddress("\ud800")).not.toThrow();
  });

  it.each(["", "  ", "javascript:alert(1)", "file:///etc/passwd", "mailto:x", "about:blank", "https://", "http://[bad"])("does not navigate to %s", (input) => {
    expect(browserAddress(input)).toBeNull();
  });
});

describe("terminal links", () => {
  beforeEach(() => {
    useFileTabs.setState({ tabs: [], active: null });
    vi.restoreAllMocks();
  });

  it("only accepts http(s)", () => {
    expect(webUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(webUrl("file:///etc/passwd")).toBeNull();
    expect(webUrl("javascript:alert(1)")).toBeNull();
    expect(webUrl("not a url")).toBeNull();
  });

  const click = { metaKey: false, ctrlKey: false, shiftKey: false };

  it("a click opens in Perch by default, Cmd/Ctrl the OS browser, Shift the other place", () => {
    usePerchStore.setState({
      activeWorkspaceId: "w1",
      workspaces: [{ id: "w1", hostId: "local", path: "/p" }] as never,
      settings: null,
    });
    useSplitSets.setState({ sets: [], zoomedId: null });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const tabs = () => useFileTabs.getState().tabs;
    const reset = () => { useFileTabs.setState({ tabs: [], active: null }); open.mockClear(); };
    const inPerch = (url: string) => [{ workspaceId: "w1", path: url, kind: "browser" }];

    // No setting yet is the default: Perch's browser; Cmd, Ctrl or Shift, the OS browser.
    openTerminalLink(click, "http://localhost:3000/", "local");
    expect(tabs()).toEqual(inPerch("http://localhost:3000/"));
    expect(open).not.toHaveBeenCalled();
    reset();
    for (const held of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) openTerminalLink({ ...click, ...held }, "https://example.com/", "local");
    expect(open).toHaveBeenCalledTimes(3);
    expect(open).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener");
    expect(tabs()).toEqual([]);

    // With the OS browser picked, a click goes there and Shift to Perch; Cmd/Ctrl still the OS browser.
    usePerchStore.setState({ settings: { browserLinks: "system" } as never });
    reset();
    openTerminalLink(click, "http://localhost:3000/", "local");
    expect(open).toHaveBeenCalledExactlyOnceWith("http://localhost:3000/", "_blank", "noopener");
    expect(tabs()).toEqual([]);
    openTerminalLink({ ...click, shiftKey: true }, "http://localhost:3000/", "local");
    expect(tabs()).toEqual(inPerch("http://localhost:3000/"));
    open.mockClear();
    openTerminalLink({ ...click, metaKey: true }, "https://example.org/", "local");
    expect(open).toHaveBeenCalledExactlyOnceWith("https://example.org/", "_blank", "noopener");
  });

  it("on the phone, which has no browser pane, a click opens the OS browser", () => {
    usePerchStore.setState({ activeWorkspaceId: "w1", workspaces: [{ id: "w1", hostId: "local", path: "/p" }] as never, settings: null });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    // jsdom has no matchMedia: the phone layout's query matches.
    window.matchMedia = (() => ({ matches: true })) as never;
    try { openTerminalLink(click, "https://example.com/", "local"); } finally { delete (window as { matchMedia?: unknown }).matchMedia; }
    expect(open).toHaveBeenCalledExactlyOnceWith("https://example.com/", "_blank", "noopener");
    expect(useFileTabs.getState().tabs).toEqual([]);
  });

  it("in Perch: the page at the address, else beside the focused pane, else in the place of the page on screen", () => {
    usePerchStore.setState({
      activeWorkspaceId: "w1",
      workspaces: [{ id: "w1", hostId: "local", path: "/p" }] as never,
      settings: { browserLinks: "perch" } as never,
      sessionId: null,
    });
    useSplitSets.setState({ sets: [], zoomedId: null });
    useBrowserPages.setState({ pages: {} });
    const page = (path: string) => fileTabKey({ workspaceId: "w1", path, kind: "browser" });
    const notes = fileTabKey({ workspaceId: "w1", path: "notes.md" });
    const shown = () => focusedSplit()?.ids ?? [currentTabs().activeId];
    useFileTabs.getState().open("w1", "notes.md");

    openTerminalLink(click, "https://example.com/a", "local");
    expect(shown()).toEqual([notes, page("https://example.com/a")]);
    openTerminalLink(click, "http://example.com/b", "local");
    expect(shown()).toEqual([notes, page("http://example.com/b")]);
    expect(currentTabs().tabs.map((entry) => entry.id)).toContain(page("https://example.com/a"));
    // The page already at an address, written another way, takes the place of the one on screen.
    openTerminalLink(click, "https://EXAMPLE.com:443/a", "local");
    expect(shown()).toEqual([notes, page("https://example.com/a")]);
    expect(useFileTabs.getState().tabs.filter((tab) => tab.kind === "browser")).toHaveLength(2);
    // On screen already: just focused.
    openTerminalLink(click, "https://example.com/a", "local");
    expect(currentTabs().activeId).toBe(page("https://example.com/a"));
    // A page that moved on from the address its tab is named by keeps its page; the link gets a new one there.
    useBrowserPages.getState().remember(page("https://example.com/a"), "https://example.com/moved");
    openTerminalLink(click, "https://example.com/a", "local");
    const fresh = shown()[1]!;
    expect(fresh).toMatch(/blank:/);
    expect(useBrowserPages.getState().pages[fresh]?.url).toBe("https://example.com/a");
  });

  it("desktop: a local file link opens in its workspace's file tab; a folder, a file in no workspace or Cmd+click in Finder; never its default app or a browser tab", async () => {
    vi.resetModules();
    // The desktop's `file_link_path` is the core's resolver; this one decodes a `file:` URL's path once, as it does.
    const invoke = vi.fn(async (command: string, args?: { href?: string }) => (command === "file_link_path" ? (args!.href!.startsWith("file:///") ? decodeURIComponent(args!.href!.slice(7).split("#")[0]!) : null) : undefined));
    const finder = () => invoke.mock.calls.filter(([command]) => command !== "file_link_path");
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = { invoke };
    // The core's resolver (`fs.links`): only a file inside the workspace resolves; a folder does not.
    const resolve = vi.fn(async (_workspace: string, _host: string, [href]: string[]) => (href === "file:///p/src/index.html" ? [{ href, path: "src/index.html" }] : []));
    vi.doMock("./views/nativeChat/fileLinks", async (real) => ({ ...(await real<typeof import("./views/nativeChat/fileLinks")>()), requestFileLinks: resolve }));
    const links = await import("./links");
    const { useFileTabs: tabs } = await import("./fileTabs");
    const { usePerchStore: store } = await import("./store");
    tabs.setState({ tabs: [], active: null });
    store.setState({ activeWorkspaceId: "r", workspaces: [{ id: "w1", hostId: "local", path: "/p" }, { id: "w2", hostId: "local", path: "/p/wt/" }, { id: "r", hostId: "box", path: "/p" }] as never });
    const settle = () => new Promise((done) => setTimeout(done));
    const plain = { metaKey: false, ctrlKey: false }, cmd = { metaKey: true, ctrlKey: false };

    // An HTML page in a workspace opens in its file tab, whatever workspace is focused: shown, never run.
    links.openTerminalLink(plain, "file:///p/src/index.html", "local");
    await settle();
    expect(resolve).toHaveBeenCalledExactlyOnceWith("w1", "local", ["file:///p/src/index.html"]);
    expect(tabs.getState().tabs).toEqual([{ workspaceId: "w1", path: "src/index.html" }]);
    expect(finder()).toEqual([]);
    // The innermost workspace is asked; what does not resolve to a file there (a folder) is shown in Finder.
    links.openTerminalLink(plain, "/p/wt/docs", "local");
    await settle();
    expect(resolve).toHaveBeenLastCalledWith("w2", "local", ["file:///p/wt/docs"]);
    expect(finder()).toEqual([["reveal_in_finder", { path: "/p/wt/docs" }]]);
    // A file in no workspace, and Cmd/Ctrl+click, go to Finder without asking.
    resolve.mockClear(); invoke.mockClear();
    links.openTerminalLink(plain, "/tmp/perch-separator-study/tray.png", "local");
    links.openTerminalLink(cmd, "file:///p/src/a%20b.png", "local");
    await settle();
    expect(resolve).not.toHaveBeenCalled();
    expect(finder()).toEqual([["reveal_in_finder", { path: "/tmp/perch-separator-study/tray.png" }], ["reveal_in_finder", { path: "/p/src/a b.png" }]]);
    expect(tabs.getState().tabs).toHaveLength(1);
    // A bare path names its file literally: `%`, `#` and spaces are its name. The core decodes the one href once, and
    // the click and Finder name the same file.
    resolve.mockClear(); invoke.mockClear();
    links.openTerminalLink(plain, "/p/notes%20v2 #1.md", "local");
    await settle();
    expect(resolve).toHaveBeenCalledExactlyOnceWith("w1", "local", ["file:///p/notes%2520v2%20%231.md"]);
    expect(finder()).toEqual([["reveal_in_finder", { path: "/p/notes%20v2 #1.md" }]]);
    // Another computer's link names no file here; a protocol-relative or foreign-host one is no local file.
    invoke.mockClear();
    for (const origin of ["box", undefined]) {
      links.openTerminalLink(cmd, "file:///tmp/a.png", origin);
      links.openTerminalLink(plain, "/tmp/a.png", origin);
    }
    links.openTerminalLink(plain, "//evil.example/x", "local");
    links.openTerminalLink(plain, "file://evil.example/x", "local");
    await settle();
    expect(finder()).toEqual([]);
    expect(tabs.getState().tabs).toHaveLength(1);
    // The OS browser gets only http(s), whoever asks.
    for (const url of ["javascript:alert(1)", "file:///tmp/a.png", "vscode://x", "x-apple.systempreferences:"]) links.openExternal(url);
    expect(finder()).toEqual([]);
    links.openExternal("https://example.com/");
    expect(finder()).toEqual([["open_external", { url: "https://example.com/" }]]);
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    vi.doUnmock("./views/nativeChat/fileLinks");
  });

  it("a document's local link goes to the core as written, its escapes kept", () => {
    for (const href of ["a%20b.md#L3", "README.md:5", "/etc/hosts", "file:///tmp/x", "../", "~/notes.md"]) expect(localDocumentLink(` ${href} `)).toBe(href);
    for (const href of ["https://x.test/", "javascript:alert(1)", "file://elsewhere/x", "//host/x", "#top", ""]) expect(localDocumentLink(href)).toBeNull();
  });

  it("opens only http(s) in a new tab without the desktop app", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    for (const url of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "vscode://x", "  "]) openExternal(url);
    expect(open).not.toHaveBeenCalled();
    openExternal("https://example.com/a");
    expect(open).toHaveBeenCalledExactlyOnceWith("https://example.com/a", "_blank", "noopener");
  });

  it("ignores non-web links", () => {
    usePerchStore.setState({
      activeWorkspaceId: "w2",
      workspaces: [{ id: "w2", hostId: "dev", path: "/p" }] as never,
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openTerminalLink({ metaKey: true, ctrlKey: false }, "file:///etc/passwd", "local");
    expect(useFileTabs.getState().tabs).toEqual([]);
    expect(open).not.toHaveBeenCalled();
  });
});

// The shared table the native client's address port (crates/perch-native/src/browser/address.rs) also reads.
import addressCases from "./addressCases.json";
describe("shared address cases", () => {
  it.each(addressCases.addresses.map((c) => [c.input, (c as { engine?: string }).engine, c.expected] as const))("%j (%s) gives %s", (input, engine, expected) => {
    expect(browserAddress(input, engine)).toBe(expected);
  });
});
