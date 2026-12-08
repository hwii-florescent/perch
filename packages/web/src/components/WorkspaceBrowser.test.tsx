// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../browserNative", async (original) => ({
  fitViewport: (await original<typeof import("../browserNative")>()).fitViewport,
  browserViewports: new Map(),
  nativeBrowser: true,
  browserAddressDrafts: new Map(),
  BROWSER_COVERS: '[role="dialog"], [role="menu"], [role="listbox"]',
  browserHasFocus: vi.fn().mockReturnValue(false),
  noteBrowserFocus: vi.fn(),
  browserId: (key: string) => key,
  browserCall: vi.fn().mockResolvedValue(null),
  onPassthrough: () => () => {},
  passthroughActive: () => false,
  browserPageKeys: new Map(),
  browserPageZooms: new Map(),
  PAGE_ZOOM: { levels: [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3], normal: 5 },
}));
vi.mock("../browserHistory", () => ({ searchHistory: vi.fn().mockResolvedValue([]), searchSuggestions: vi.fn().mockResolvedValue([]), recordPage: vi.fn(), removePage: vi.fn() }));
const { browserCall, browserAddressDrafts, browserHasFocus, browserPageKeys, BROWSER_COVERS } = await import("../browserNative");
const { searchHistory, searchSuggestions, removePage } = await import("../browserHistory");
const { WorkspaceBrowser } = await import("./WorkspaceBrowser");
const { usePerchStore } = await import("../store");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  browserAddressDrafts.clear();
  vi.mocked(browserHasFocus).mockReturnValue(false);
  vi.mocked(browserCall).mockImplementation(async (_command, _args, current) => { current?.(); return null; });
  usePerchStore.setState({ settings: null, settingsOpen: false });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 600));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(initialUrl: string) {
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl={initialUrl} active />));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  vi.mocked(browserCall).mockClear();
}

it("a local file kept from before (a tab or its last page) is not loaded: the tab opens on an empty bar", async () => {
  const { useBrowserPages } = await import("../browserPages");
  for (const [initial, kept] of [["file:///tmp/page.html", undefined], ["https://example.com/", "file:///tmp/page.html"]] as const) {
    useBrowserPages.setState({ pages: kept ? { test: { url: kept, title: "", icon: "" } } : {} } as never);
    await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl={initial} active />));
    await act(async () => vi.advanceTimersByTimeAsync(20));
    const asked = vi.mocked(browserCall).mock.calls.map(([, args]) => (args as { url?: string } | undefined)?.url).filter(Boolean);
    expect(asked.some((url) => url!.startsWith("file:")), String(asked)).toBe(false);
    if (!kept) expect(host.querySelector("input")!.value).toBe("");
    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(browserCall).mockClear();
  }
  useBrowserPages.setState({ pages: {} } as never);
});

async function enter(value: string, isComposing = false) {
  const input = host.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing })));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  return input;
}

it.each(["", "https://example.org/"])("Enter navigates addresses and keywords from initial page %j", async (initial) => {
  await show(initial);
  const input = await enter("localhost:3000");
  expect(input.value).toBe("http://localhost:3000/");
  expect(browserCall).toHaveBeenCalledWith(initial ? "go" : "show", expect.objectContaining({ id: "test", url: input.value }));

  // After a page exists, the same Enter path navigates rather than attempting to create it again.
  await enter("hello");
  expect(browserCall).toHaveBeenCalledWith("go", { id: "test", url: "https://www.google.com/search?q=hello" });
  await enter("example.com");
  expect(browserCall).toHaveBeenCalledWith("go", { id: "test", url: "https://example.com/" });
});

it("creates a search page when the very first input is a keyword", async () => {
  await show("");
  await enter("hello world");
  expect(browserCall).toHaveBeenCalledWith("show", expect.objectContaining({ url: "https://www.google.com/search?q=hello+world" }));
  // A native URL query returning null before the first load commits keeps the submitted address.
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(host.querySelector("input")!.value).toBe("https://www.google.com/search?q=hello+world");
});

it("uses the current search setting without remounting an existing browser", async () => {
  await show("");
  act(() => usePerchStore.setState({ settings: { browserSearchEngine: "duckduckgo" } as never }));
  await enter("hello");
  expect(browserCall).toHaveBeenCalledWith("show", expect.objectContaining({ url: "https://duckduckgo.com/?q=hello" }));
  act(() => usePerchStore.setState({ settings: { browserSearchEngine: "brave" } as never }));
  await enter("hello again");
  expect(browserCall).toHaveBeenCalledWith("go", { id: "test", url: "https://search.brave.com/search?q=hello+again" });
});

it("does not navigate empty input, non-web schemes, or an IME composition Enter", async () => {
  await show("");
  for (const value of ["  ", "javascript:alert(1)", "file:///etc/passwd"]) await enter(value);
  await enter("hello", true);
  expect(browserCall).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Search or enter an address above");
});

function type(value: string) {
  const input = host.querySelector("input")!;
  act(() => {
    input.dispatchEvent(new FocusEvent("focus"));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}
const press = (input: HTMLInputElement, key: string) => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

it("suggests history while typing, picks with the arrows, and Esc closes the list", async () => {
  vi.mocked(searchHistory).mockResolvedValue([{ url: "https://news.example.org/today", title: "Today's news" }]);
  await show("");
  const input = type("news");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  const options = [...host.querySelectorAll('[role="option"]')].map((o) => o.textContent);
  expect(options[0]).toContain("Search for");
  expect(options[1]).toContain("Today's news");
  press(input, "Escape");
  expect(host.querySelector('[role="listbox"]')).toBeNull();
  type("today");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  press(input, "ArrowDown");
  press(input, "ArrowDown");
  press(input, "Enter");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(input.value).toBe("https://news.example.org/today");
  expect(browserCall).toHaveBeenCalledWith("show", expect.objectContaining({ url: "https://news.example.org/today" }));
  expect(host.querySelector('[role="listbox"]')).toBeNull();
});

it("asks the engine for suggestions only when the setting is on, after a pause, and opens one as a search", async () => {
  vi.mocked(searchSuggestions).mockResolvedValue(["perch fish"]);
  await show("");
  const input = type("perch");
  await act(async () => vi.advanceTimersByTimeAsync(400));
  expect(searchSuggestions).not.toHaveBeenCalled();
  act(() => usePerchStore.setState({ settings: { browserSearchSuggestions: true } as never }));
  type("perc");
  type("perch");
  await act(async () => vi.advanceTimersByTimeAsync(400));
  // The burst of keys sent one request, for the final text.
  expect(searchSuggestions).toHaveBeenCalledTimes(1);
  expect(searchSuggestions).toHaveBeenCalledWith("perch");
  press(input, "ArrowDown");
  press(input, "ArrowDown");
  press(input, "Enter");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(input.value).toBe("https://www.google.com/search?q=perch+fish");
});

it("removes a suggestion from history without navigating", async () => {
  vi.mocked(searchHistory).mockResolvedValue([{ url: "https://gone.example.org/", title: "Gone page" }]);
  await show("");
  type("gone");
  await act(async () => vi.advanceTimersByTimeAsync(20));
  const remove = host.querySelector('[aria-label^="Remove Gone page"]')!;
  act(() => { remove.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); });
  expect(removePage).toHaveBeenCalledWith("https://gone.example.org/");
  expect(host.querySelector('[aria-label^="Remove Gone page"]')).toBeNull();
  expect(browserCall).not.toHaveBeenCalled();
});

const focusCalls = () => vi.mocked(browserCall).mock.calls.filter(([command]) => command === "focus");
const frame = () => act(async () => { await vi.advanceTimersByTimeAsync(25); });

it("focuses only an activated pane, not a visible sibling or a restored background drawer", async () => {
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active={false} />));
  await frame();
  expect(focusCalls()).toHaveLength(0);
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active />));
  await frame();
  expect(focusCalls()).toHaveLength(1);
  // Geometry changes do not refocus the page.
  window.dispatchEvent(new Event("resize"));
  await frame();
  expect(focusCalls()).toHaveLength(1);
  await act(async () => root.render(<WorkspaceBrowser key="drawer" tabId="drawer" initialUrl="https://example.net/" />));
  await frame();
  expect(focusCalls()).toHaveLength(1);
});

it("rejects a queued focus after deselection or unmount", async () => {
  await show("https://example.org/");
  // Capture rather than execute the next request's execution-time guard.
  vi.mocked(browserCall).mockResolvedValue(null);
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active={false} />));
  await frame();
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active />));
  await frame();
  const current = focusCalls().at(-1)![2]!;
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active={false} />));
  expect(current()).toBe(false);
  await act(async () => root.render(null));
  expect(current()).toBe(false);
});

it("rejects a queued focus if Settings opens or the host becomes hidden", async () => {
  await show("https://example.org/");
  vi.mocked(browserCall).mockResolvedValue(null);
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active={false} />));
  await frame();
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active />));
  await frame();
  const current = focusCalls().at(-1)![2]!;
  act(() => usePerchStore.setState({ settingsOpen: true }));
  expect(current()).toBe(false);
  act(() => usePerchStore.setState({ settingsOpen: false }));
  vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 0, 0));
  expect(current()).toBe(false);
});

it("hides for a dialog and restores only the page that owned native focus", async () => {
  await show("https://example.org/");
  vi.mocked(browserHasFocus).mockReturnValue(true);
  const dialog = document.createElement("div");
  dialog.role = "dialog";
  document.body.append(dialog);
  await frame();
  expect(browserCall).toHaveBeenCalledWith("hide", { id: "test" });
  dialog.remove();
  await frame();
  expect(focusCalls()).toHaveLength(1);

  vi.mocked(browserCall).mockClear();
  vi.mocked(browserHasFocus).mockReturnValue(false);
  document.body.append(dialog);
  await frame();
  dialog.remove();
  await frame();
  expect(focusCalls()).toHaveLength(0);
});

it("returns from Settings without tearing down and refocusing on every geometry update", async () => {
  await show("https://example.org/");
  vi.mocked(browserHasFocus).mockReturnValue(true);
  act(() => usePerchStore.setState({ settingsOpen: true }));
  await frame();
  expect(browserCall).toHaveBeenCalledWith("hide", { id: "test" });
  act(() => usePerchStore.setState({ settingsOpen: false }));
  await frame();
  expect(focusCalls()).toHaveLength(1);
  expect(BROWSER_COVERS).toContain('[role="dialog"]');
});

it("keeps the address draft and exact selection across a tab unmount/remount", async () => {
  await show("https://example.org/");
  const input = type("unfinished address");
  act(() => { input.focus(); input.setSelectionRange(3, 8, "backward"); });
  await act(async () => root.render(null));
  expect(browserAddressDrafts.get("test")).toMatchObject({ value: "unfinished address", start: 3, end: 8, direction: "backward" });
  await act(async () => root.render(<WorkspaceBrowser tabId="test" initialUrl="https://example.org/" active />));
  await frame();
  const restored = host.querySelector("input")!;
  expect(document.activeElement).toBe(restored);
  expect(restored.value).toBe("unfinished address");
  expect([restored.selectionStart, restored.selectionEnd, restored.selectionDirection]).toEqual([3, 8, "backward"]);
});

it("submitting an address hands focus to the page, not the address bar", async () => {
  await show("https://example.org/");
  const input = type("example.net");
  act(() => input.focus());
  press(input, "Enter");
  await frame();
  expect(document.activeElement).not.toBe(input);
  expect(focusCalls()).toHaveLength(1);
});

it("the desktop page's failed load offers Retry, its own zoom multiplies the app's, and Find asks the page", async () => {
  const failure = { url: "https://a.test/form", reason: "Could not connect to the server." };
  vi.mocked(browserCall).mockImplementation(async (command, args) => {
    if (command === "status") return { failure, downloads: [] } as never;
    if (command === "find") return ((args as { query: string }).query === "here") as never;
    return null;
  });
  await show("https://a.test/");
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  expect(q("browser-failure")!.textContent).toContain(failure.reason);
  expect(vi.mocked(browserCall)).toHaveBeenCalledWith("status", { id: "test", workspace: null });
  vi.mocked(browserCall).mockClear();
  await act(async () => q("browser-retry")!.click());
  expect(vi.mocked(browserCall)).toHaveBeenCalledWith("action", { id: "test", action: "retry" });

  // The app's zoom keys, from the page with the keyboard (`keybinds.ts`), zoom only the page.
  await act(async () => browserPageKeys.get("test")!("in"));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  const shown = vi.mocked(browserCall).mock.calls.filter(([command]) => command === "show").map(([, args]) => (args as { zoom: number }).zoom);
  expect(shown.at(-1)).toBeCloseTo(1.1);
  expect(q("browser-zoom")!.textContent).toBe("110%");
  // Swapped out and back (a drawer page), the page keeps its zoom, as its webview does.
  act(() => root.unmount());
  root = createRoot(host);
  await show("https://a.test/");
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(q("browser-zoom")!.textContent).toBe("110%");

  await act(async () => browserPageKeys.get("test")!("find"));
  const input = q("browser-find-input") as HTMLInputElement;
  for (const [query, status] of [["nowhere", "No matches"], ["here", ""]]) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, query);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(20));
    expect(vi.mocked(browserCall)).toHaveBeenCalledWith("find", { id: "test", query, backwards: false });
    expect(q("browser-find-status")!.textContent).toBe(status);
  }
  await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(q("browser-find")).toBeNull();
});

it("the desktop page's viewport is drawn at its CSS size, centred and scaled to fit, light or dark, until Done", async () => {
  const { browserPageZooms } = await import("../browserNative");
  browserPageZooms.clear();
  await show("https://a.test/");
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const pick = async (group: string, value: string) => {
    await act(async () => q(`${group}-${value}`)!.click());
    await act(async () => vi.advanceTimersByTimeAsync(20));
  };
  const lastShow = () => vi.mocked(browserCall).mock.calls.filter(([command]) => command === "show").at(-1)?.[1] as { x: number; y: number; width: number; height: number; zoom: number };
  expect(q("browser-viewport-row")).toBeNull();
  await act(async () => q("browser-viewport")!.click());
  expect(q("browser-viewport-row")).not.toBeNull();
  await pick("browser-viewport-size", "390x844");
  // The pane is 800 by 600: the phone is scaled to 600/844 and centred; its CSS size stays 390 by 844.
  const shown = lastShow();
  const scale = 600 / 844;
  expect(shown.zoom).toBeCloseTo(scale);
  expect(shown.width / shown.zoom).toBeCloseTo(390);
  expect(shown.height / shown.zoom).toBeCloseTo(844);
  expect(shown.x).toBeCloseTo((800 - 390 * scale) / 2);
  expect(q("browser-viewport-scale")!.textContent).toBe("Scaled to 71% to fit");
  await pick("browser-viewport-appearance", "dark");
  expect(browserCall).toHaveBeenCalledWith("appearance", { id: "test", appearance: "dark" });
  vi.mocked(browserCall).mockClear();
  await act(async () => q("browser-viewport-done")!.click());
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(lastShow()).toMatchObject({ x: 0, y: 0, width: 800, height: 600, zoom: 1 });
  expect(browserCall).toHaveBeenCalledWith("appearance", { id: "test", appearance: "system" });
  expect(q("browser-viewport-row")).toBeNull();
});

it("the desktop page's profile is kept with the page and goes with each show; clearing asks first; a removed one goes", async () => {
  const { useBrowserPages } = await import("../browserPages");
  const work = { id: "0123456789abcdef0123456789abcdef", name: "Work" };
  usePerchStore.setState({ serverInfo: { capabilities: ["browser.profiles.v1"] } as never, settings: { browserProfiles: [work] } as never });
  vi.mocked(browserCall).mockImplementation(async (command) => (command === "status" ? { failure: null, downloads: [], named: true } : null) as never);
  await show("https://a.test/");
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const lastShow = () => vi.mocked(browserCall).mock.calls.filter(([command]) => command === "show").at(-1)?.[1] as { profile?: string } | undefined;
  // Drawn dark, then moved: the view made again in the other store is told dark again, after it is shown.
  await act(async () => q("browser-viewport")!.click());
  await act(async () => q("browser-viewport-appearance-dark")!.click());
  await act(async () => vi.advanceTimersByTimeAsync(20));
  await act(async () => q("browser-profile")!.click());
  expect(q("browser-profile-clear")).toBeNull();
  expect(q("browser-profile-agent")).toBeNull();
  await act(async () => q(`browser-profile-${work.id}`)!.click());
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(lastShow()?.profile).toBe(work.id);
  const calls = vi.mocked(browserCall).mock.calls.map(([command, args]) => [command, (args as { appearance?: string }).appearance]);
  expect(calls.slice(calls.findLastIndex(([command]) => command === "show"))).toContainEqual(["appearance", "dark"]);
  expect(useBrowserPages.getState().pages.test?.profile).toBe(work.id);
  expect(q("browser-profile")!.textContent).toBe("Work");
  await act(async () => q("browser-profile-clear")!.click());
  expect(browserCall).not.toHaveBeenCalledWith("clear_data", expect.anything());
  await act(async () => q("browser-profile-clear-confirm")!.click());
  expect(browserCall).toHaveBeenCalledWith("clear_data", { id: "test" });
  // Removed in Settings: the app removes its store, and the page shows again in Default.
  await act(async () => usePerchStore.setState({ settings: { browserProfiles: [] } as never }));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(browserCall).toHaveBeenCalledWith("remove_profile", { profile: work.id });
  expect(lastShow()?.profile).toBeUndefined();
  useBrowserPages.getState().setProfile("test", "");
  usePerchStore.setState({ serverInfo: null as never });
});

it("a drawer page's downloads join its workspace's shelf, and its zoom goes when it closes", async () => {
  const { useDrawerBrowsers } = await import("../drawerBrowsers");
  const { browserPageZooms } = await import("../browserNative");
  useDrawerBrowsers.setState({ pages: [{ id: "d1", workspaceId: "w9", url: "https://a.test/" }] } as never);
  vi.mocked(browserCall).mockImplementation(async (command) => (command === "status" ? { failure: null, downloads: [] } : null) as never);
  await act(async () => root.render(<WorkspaceBrowser tabId={"drawer\nd1"} initialUrl="https://a.test/" active />));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(vi.mocked(browserCall)).toHaveBeenCalledWith("status", { id: "drawer\nd1", workspace: "w9" });
  browserPageZooms.set("drawer\nd1", 7);
  act(() => useDrawerBrowsers.getState().close("d1"));
  expect(browserPageZooms.has("drawer\nd1")).toBe(false);
});
