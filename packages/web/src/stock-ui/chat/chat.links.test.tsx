// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FsLink } from "@perch/shared";

const native = vi.hoisted(() => ({ available: true, invoke: vi.fn() }));
vi.mock("../../links", async (original) => ({
  ...await original<typeof import("../../links")>(),
  get tauriInvoke() { return native.available ? native.invoke : undefined; },
}));
vi.mock("../../views/nativeChat/fileLinks", async (original) => ({
  ...await original<typeof import("../../views/nativeChat/fileLinks")>(),
  requestFileLinks: vi.fn(),
}));
import { NativeMessage } from "./chat";
import { requestFileLinks } from "../../views/nativeChat/fileLinks";
import { usePerchStore } from "../../store";
import { useFileTabs } from "../../fileTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
let external: ReturnType<typeof vi.spyOn>;
const scope = { workspaceId: "w", hostId: "local" };

beforeEach(async () => {
  // Reset tabs first: dropping the previous test's browser tab closes its webview (`browser_close`, queued in
  // browserNative.ts), which must not count against this test's invoke expectations.
  useFileTabs.setState({ tabs: [], active: null });
  await new Promise((resolve) => setTimeout(resolve));
  vi.clearAllMocks();
  native.available = true;
  native.invoke.mockReset().mockResolvedValue(undefined);
  vi.mocked(requestFileLinks).mockResolvedValue([]);
  usePerchStore.setState({
    activeWorkspaceId: "w",
    workspaces: [{ id: "w", hostId: "local", path: "/repo with spaces/" }] as never,
    settings: null,
  });
  external = vi.spyOn(window, "open").mockReturnValue(null);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

async function render(href: string, fileScope: typeof scope | null = scope) {
  await act(async () => root.render(<NativeMessage
    message={{ id: "m", role: "assistant", text: `[Open](<${href}>)`, thinking: "", tools: [] }}
    streaming={false} turn="t" fileLinkScope={fileScope ?? undefined}
  />));
}
async function click(modifiers: MouseEventInit = {}) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...modifiers });
  await act(async () => { host.querySelector("a")!.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
}

it("opens a web link inside Perch by default, in the system browser with Cmd, Ctrl or Shift", async () => {
  await render("https://example.com/", null);
  await click();
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path: "https://example.com/", kind: "browser" }]);
  expect(external).not.toHaveBeenCalled();
  for (const held of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) await click(held);
  expect(external).toHaveBeenCalledTimes(3);
  expect(external).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener");
});

it("opens a web link in the system browser when Settings say so, inside Perch with Shift", async () => {
  usePerchStore.setState({ settings: { browserLinks: "system" } as never });
  await render("https://example.com/", null);
  await click();
  expect(external).toHaveBeenCalledExactlyOnceWith("https://example.com/", "_blank", "noopener");
  await click({ shiftKey: true });
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path: "https://example.com/", kind: "browser" }]);
});

it.each(["https://example.com/", "https://example.com/image.png", "https://example.com/report.pdf?download=1"])("opens %s inside Perch when Settings say so, not the system browser", async (href) => {
  usePerchStore.setState({ settings: { browserLinks: "perch" } as never });
  // Web navigation must not depend on the core's file-link capability.
  await render(href, null);
  await click();
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path: href, kind: "browser" }]);
  expect(external).not.toHaveBeenCalled();
  expect(native.invoke).not.toHaveBeenCalled();
});

it.each([{ metaKey: true }, { ctrlKey: true }])("opens web links externally with %j whatever Settings say", async (modifiers) => {
  usePerchStore.setState({ settings: { browserLinks: "perch" } as never });
  await render("https://example.com/report.pdf");
  await click(modifiers);
  expect(external).toHaveBeenCalledExactlyOnceWith("https://example.com/report.pdf", "_blank", "noopener");
  expect(useFileTabs.getState().tabs).toEqual([]);
});

it.each(["docs/report #1.pdf", "images/screenshot.png", "src/main.rs"])("previews a resolved %s internally, and shows it in Finder on Cmd-click", async (path) => {
  const href = encodeURI(path);
  vi.mocked(requestFileLinks).mockResolvedValue([{ href, path }]);
  await render(href);
  await click();
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path }]);
  expect(native.invoke).not.toHaveBeenCalled();
  useFileTabs.setState({ tabs: [], active: null });
  await click({ metaKey: true });
  expect(native.invoke).toHaveBeenCalledExactlyOnceWith("reveal_in_finder", { path: `/repo with spaces/${path}` });
  expect(useFileTabs.getState().tabs).toEqual([]);
  expect(external).not.toHaveBeenCalled();
});

it("uses the core-resolved path, not the agent's encoded absolute path or line suffix", async () => {
  const href = "/repo%20with%20spaces/docs/report.pdf#L3";
  vi.mocked(requestFileLinks).mockResolvedValue([{ href, path: "docs/report.pdf", line: 3 }]);
  await render(href);
  await click({ ctrlKey: true });
  expect(native.invoke).toHaveBeenCalledExactlyOnceWith("reveal_in_finder", { path: "/repo with spaces/docs/report.pdf" });
});

it.each(["../../outside.pdf", "/etc/passwd", "mailto:a@example.com"])("does not navigate unresolved or unsupported links: %s", async (href) => {
  await render(href);
  await click();
  await click({ metaKey: true });
  expect(useFileTabs.getState().tabs).toEqual([]);
  expect(native.invoke).not.toHaveBeenCalled();
  expect(external).not.toHaveBeenCalled();
});

it("blocks navigation while a file link is still being resolved", async () => {
  let resolve!: (links: FsLink[]) => void;
  vi.mocked(requestFileLinks).mockReturnValue(new Promise((done) => { resolve = done; }));
  await render("image.png");
  await click();
  expect(useFileTabs.getState().tabs).toEqual([]);
  await act(async () => resolve([{ href: "image.png", path: "image.png" }]));
  await click();
  expect(useFileTabs.getState().tabs).toEqual([{ workspaceId: "w", path: "image.png" }]);
});

it.each(["remote", "browser"])("never opens a local default app for a %s file click", async (mode) => {
  const fileScope = { ...scope, hostId: mode === "remote" ? "remote" : "local" };
  if (mode === "remote") usePerchStore.setState({ workspaces: [{ id: "w", hostId: "remote", path: "/repo" }] as never });
  else native.available = false;
  vi.mocked(requestFileLinks).mockResolvedValue([{ href: "image.png", path: "image.png" }]);
  await render("image.png", fileScope);
  await click({ metaKey: true });
  expect(native.invoke).not.toHaveBeenCalled();
  expect(external).not.toHaveBeenCalled();
  expect(useFileTabs.getState().tabs).toEqual([]);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("only available for local files");
});

it("shows a Finder failure without navigating or falling back", async () => {
  vi.mocked(requestFileLinks).mockResolvedValue([{ href: "report.pdf", path: "report.pdf" }]);
  native.invoke.mockRejectedValueOnce(new Error("not an existing absolute path"));
  await render("report.pdf");
  await click({ metaKey: true });
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("not an existing absolute path");
  expect(useFileTabs.getState().tabs).toEqual([]);
  expect(external).not.toHaveBeenCalled();
});

it("shows nothing in Finder when the printing session is another computer's, even in a local workspace", async () => {
  vi.mocked(requestFileLinks).mockResolvedValue([{ href: "image.png", path: "image.png" }]);
  await render("image.png", { workspaceId: "w", hostId: "box" });
  await click({ metaKey: true });
  expect(native.invoke).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("only available for local files");
});

it("a middle click or an SVG link never navigates the app", async () => {
  await act(async () => root.render(<NativeMessage
    message={{ id: "m", role: "assistant", text: '[web](https://example.com/) <svg><a xlink:href="https://evil.example/"><text>x</text></a></svg>', thinking: "", tools: [] }}
    streaming={false} turn="t" fileLinkScope={scope}
  />));
  for (const anchor of Array.from(host.querySelectorAll("a"))) {
    for (const type of ["auxclick", "click"]) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: type === "auxclick" ? 1 : 0 });
      await act(async () => { anchor.dispatchEvent(event); });
      expect(event.defaultPrevented, `${type} on ${anchor.outerHTML}`).toBe(true);
    }
  }
});
