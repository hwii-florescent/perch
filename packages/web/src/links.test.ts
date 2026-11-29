// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePerchStore } from "./store";
import { useFileTabs } from "./fileTabs";
import { BROWSER_SEARCH_ENGINES, browserAddress, documentFileHref, openExternal, openTerminalLink, webUrl } from "./links";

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

  it("click opens a browser tab, Cmd+click the OS browser", () => {
    usePerchStore.setState({
      activeWorkspaceId: "w1",
      workspaces: [{ id: "w1", hostId: "local", path: "/p" }] as never,
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);

    openTerminalLink({ metaKey: false, ctrlKey: false }, "http://localhost:3000/", "local");
    expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w1", path: "http://localhost:3000/", kind: "browser" }]);
    expect(open).not.toHaveBeenCalled();

    openTerminalLink({ metaKey: true, ctrlKey: false }, "https://example.com/", "local");
    expect(open).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener");
    expect(useFileTabs.getState().tabs).toHaveLength(1);

    openTerminalLink({ metaKey: false, ctrlKey: true }, "https://example.org/", "local");
    expect(open).toHaveBeenCalledTimes(2);
    expect(useFileTabs.getState().tabs).toHaveLength(1);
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

  it("a document's local link is the one file: URL the core resolves, its escapes kept", () => {
    expect(documentFileHref("a%20b.md#L3", "/w/my docs")).toBe("file:///w/my%20docs/a%20b.md#L3");
    expect(documentFileHref("README.md:5", "/w")).toBe("file:///w/README.md:5");
    expect(documentFileHref("/etc/hosts", "/w")).toBe("file:///etc/hosts");
    expect(documentFileHref("file:///tmp/x", "/w")).toBe("file:///tmp/x");
    expect(documentFileHref("notes", "/w/a:b")).toBe("file:///w/a%3Ab/notes");
    for (const href of ["https://x.test/", "javascript:alert(1)", "file://elsewhere/x", "//host/x", "#top", ""]) expect(documentFileHref(href, "/w")).toBeNull();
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
