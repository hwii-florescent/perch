// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePerchStore } from "./store";
import { useFileTabs } from "./fileTabs";
import { BROWSER_SEARCH_ENGINES, browserAddress, openExternal, openTerminalLink, webUrl } from "./links";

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

  it("desktop: file: links open in Perch's browser, Cmd+click in the default app", () => {
    vi.resetModules();
    const invoke = vi.fn().mockResolvedValue(undefined);
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = { invoke };
    return import("./links").then(async (links) => {
      const { useFileTabs: tabs } = await import("./fileTabs");
      const { usePerchStore: store } = await import("./store");
      tabs.setState({ tabs: [], active: null });
      store.setState({ activeWorkspaceId: "w1", workspaces: [{ id: "w1", hostId: "local", path: "/p" }] as never });
      const href = "file:///private/tmp/perch-separator-study/index.html";
      links.openTerminalLink({ metaKey: false, ctrlKey: false }, href, "local");
      expect(tabs.getState().tabs).toEqual([{ workspaceId: "w1", path: href, kind: "browser" }]);
      expect(invoke).not.toHaveBeenCalled();
      links.openTerminalLink({ metaKey: false, ctrlKey: false }, "/tmp/perch-separator-study/tray.png", "local");
      expect(tabs.getState().tabs.at(-1)?.path).toBe("file:///tmp/perch-separator-study/tray.png");
      links.openTerminalLink({ metaKey: false, ctrlKey: false }, "//evil.example/x", "local");
      links.openTerminalLink({ metaKey: true, ctrlKey: false }, "file:///tmp/a%20b.png", "local");
      // A link a program printed never reaches the file's default app: Cmd/Ctrl+click shows it in Finder.
      expect(invoke).toHaveBeenCalledExactlyOnceWith("reveal_in_finder", { path: "/tmp/a b.png" });
      links.openTerminalLink({ metaKey: false, ctrlKey: false }, "file://evil.example/x", "local");
      expect(tabs.getState().tabs).toHaveLength(2);
      // A path a remote host printed is the remote's, and so is one from an unknown origin: nothing on
      // this computer opens, even with a local workspace focused.
      invoke.mockClear();
      for (const origin of ["box", undefined]) {
        links.openTerminalLink({ metaKey: true, ctrlKey: false }, "file:///tmp/a.png", origin);
        links.openTerminalLink({ metaKey: false, ctrlKey: false }, "/tmp/a.png", origin);
      }
      expect(invoke).not.toHaveBeenCalled();
      expect(tabs.getState().tabs).toHaveLength(2);
      // The OS browser gets only http(s), whoever asks.
      for (const url of ["javascript:alert(1)", "file:///tmp/a.png", "vscode://x", "x-apple.systempreferences:"]) links.openExternal(url);
      expect(invoke).not.toHaveBeenCalled();
      links.openExternal("https://example.com/");
      expect(invoke).toHaveBeenCalledExactlyOnceWith("open_external", { url: "https://example.com/" });
      delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    });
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
