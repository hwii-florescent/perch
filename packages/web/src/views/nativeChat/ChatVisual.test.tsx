// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NativeUiVisual } from "@perch/shared";
import { VisualRow, visualBox } from "../../stock-ui/chat/Attachments";
import { ChatVisual, RETRY_MS } from "./ChatVisual";
import { frameDocument, MAX_HEIGHT, MIN_HEIGHT, PAGE_START, pageMessage, PRESS_MS, VisualFrame, VisualSheet, VisualTab } from "./VisualFrame";
import { openVisual, useVisualSheet } from "../../visualTabs";
import { showOnPhone } from "../../components/MobileTabRow";
import { useFileTabs } from "../../fileTabs";

const opened = vi.hoisted(() => [] as string[]);
vi.mock(import("../../links"), async (original) => ({ ...(await original()), openTerminalLink: (_: unknown, href: string) => void opened.push(href) }));
const phone = vi.hoisted(() => ({ value: false }));
vi.mock(import("../../responsive"), async (original) => ({ ...(await original()), isPhoneDevice: () => phone.value }));
// The relay: a page comes as a blob: copy of what the relay was asked for.
const relay = vi.hoisted(() => ({ value: false }));
vi.mock(import("../../relay/transport"), async (original) => ({
  ...(await original()),
  isRelayMode: () => relay.value,
  useRelayUrl: (url: string | null) => (url && relay.value ? `blob:http://perch.test/${encodeURIComponent(url)}` : url),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const chart: NativeUiVisual = { id: "v 1", after: "a2:tool:0", kind: "svg", title: "Latency <by> region", width: 1200, height: 600 };

it("draws one lazy <img> of the core's copy, with the title as its text and no srcset", () => {
  act(() => root.render(<ChatVisual visual={chart} />));
  expect(host.querySelectorAll("img")).toHaveLength(1);
  const image = host.querySelector("img")!;
  expect(image.getAttribute("src")).toBe(`${window.location.origin}/visual?id=v%201`);
  expect(image.getAttribute("alt")).toBe("Latency <by> region");
  expect(image.getAttribute("loading")).toBe("lazy");
  expect(image.hasAttribute("srcset")).toBe(false);
  expect(host.querySelector("by")).toBeNull();
});

it("says a picture that failed to load is unavailable, then asks for it again", () => {
  vi.useFakeTimers();
  try {
    act(() => root.render(<ChatVisual visual={chart} />));
    act(() => { host.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(host.querySelector("[data-testid=chat-visual-missing]")).not.toBeNull();
    act(() => { vi.advanceTimersByTime(RETRY_MS); });
    expect(host.querySelector("[data-testid=chat-visual-missing]")).toBeNull();
    expect(host.querySelector("img")?.getAttribute("src")).toBe(`${window.location.origin}/visual?id=v%201&attempt=1`);
  } finally {
    vi.useRealTimers();
  }
});

it("bounds the row, opens the picture full size on a press, and Escape closes it", () => {
  expect(visualBox(chart)).toEqual({ width: 480, height: 240 });
  expect(visualBox({ width: 40, height: 30 })).toEqual({ width: 40, height: 30 });
  expect(visualBox({})).toEqual({ width: 320, height: 240 });
  act(() => root.render(<VisualRow visual={chart} />));
  const open = host.querySelector<HTMLButtonElement>("[data-testid=chat-visual-open]")!;
  expect([open.style.width, open.style.height]).toEqual(["480px", "240px"]);
  expect(host.querySelector("[data-testid=chat-visual]")?.textContent).toBe("Latency <by> region");
  act(() => open.click());
  const dialog = document.body.querySelector("[role=dialog]");
  expect(dialog?.getAttribute("aria-label")).toBe("Preview of Latency <by> region");
  expect(dialog?.querySelector("img")?.getAttribute("loading")).toBe("eager");
  act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.body.querySelector("[role=dialog]")).toBeNull();
  expect(host.querySelector("[data-testid=chat-visual-source]")).toBeNull();
});

it("opens the Workspace file a picture was shown from, and offers nothing for one from the notes folder", () => {
  const opened: string[] = [];
  act(() => root.render(<VisualRow visual={{ ...chart, path: "out/chart.svg" }} openSource={(path) => opened.push(path)} />));
  act(() => host.querySelector<HTMLButtonElement>("[data-testid=chat-visual-source]")!.click());
  expect(opened).toEqual(["out/chart.svg"]);
  act(() => root.render(<VisualRow visual={chart} openSource={(path) => opened.push(path)} />));
  expect(host.querySelector("[data-testid=chat-visual-source]")).toBeNull();
});

it("draws a kind it does not know as a quiet row, with nothing fetched", () => {
  act(() => root.render(<VisualRow visual={{ ...chart, kind: "video" }} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("[data-testid=chat-visual-unknown]")?.textContent).toBe("This app cannot show this visual.");
});

const page: NativeUiVisual = { id: "p 1", after: "", kind: "html", title: "Report <b>", path: "out/report.html" };

it("draws a page as a card, title, Page and Open, with nothing of it loaded in the chat", () => {
  const asked: NativeUiVisual[] = [];
  act(() => root.render(<VisualRow visual={page} openPage={(visual) => asked.push(visual)} />));
  const card = host.querySelector("[data-testid=chat-visual]")!;
  expect(card.getAttribute("data-kind")).toBe("html");
  expect(card.textContent).toBe("Report <b>PageOpen");
  expect(host.querySelectorAll("iframe, img, object, embed")).toHaveLength(0);
  act(() => host.querySelector<HTMLButtonElement>("[data-testid=chat-visual-page-open]")!.click());
  expect(asked).toEqual([page]);
});

/** The page's frame inside the document around it, as a browser would read that document. */
function framed(src: string) {
  const doc = new DOMParser().parseFromString(frameDocument(src, "Report <b>", "dark"), "text/html");
  return { frame: doc.querySelector("iframe")!, policy: doc.querySelector("meta[http-equiv=Content-Security-Policy]")!.getAttribute("content")!, doc };
}

it("frames the page with sandbox exactly allow-scripts, no referrer and its own address, in a document that runs nothing and lets the frame go nowhere else", () => {
  const route = `${window.location.origin}/visual/p%201`;
  const { frame, policy, doc } = framed(route);
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame.getAttribute("src")).toBe(route);
  expect(frame.getAttribute("title")).toBe("Report <b>");
  expect(doc.querySelectorAll("iframe")).toHaveLength(1);
  expect(doc.querySelectorAll("script")).toHaveLength(0);
  // Its path exactly: a policy ignores queries, so the route of every page (`visual?id=`) is not in it.
  expect(policy).toBe(`default-src 'none'; style-src 'unsafe-inline'; frame-src ${window.location.origin}/visual/p%201`);
  // Through the relay the page is a blob: copy this app made.
  expect(framed("blob:http://perch.test/0b4e").policy).toMatch(/frame-src blob:$/);
  // ...which the frame does not name: the app takes it there, so the copy is not under this document's policy.
  expect(framed("blob:http://perch.test/0b4e").frame.hasAttribute("src")).toBe(false);
  // An address cannot add to the policy.
  expect(framed(`${window.location.origin}/a;b,c visual?id=1`).policy).toMatch(/frame-src [^ ;,]+$/);
  // The view renders that document, and only it.
  act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "Report <b>" }} />));
  const outer = host.querySelector<HTMLIFrameElement>("[data-testid=chat-visual-frame]")!;
  expect(outer.getAttribute("srcdoc")).toBe(frameDocument(route, "Report <b>", "dark"));
  expect(outer.hasAttribute("src")).toBe(false);
});

it("trusts a size message only from its own frame's page, clamped, and nothing else from it", () => {
  const own = {} as Window, other = {} as Window;
  expect(pageMessage({ source: other, data: { perch: "size", height: 500 } }, own)).toBeNull();
  expect(pageMessage({ source: own, data: { perch: "size", height: 500 } }, undefined)).toBeNull();
  expect(pageMessage({ source: own, data: { perch: "size", height: 500.4 } }, own)).toEqual({ kind: "size", height: 500 });
  expect(pageMessage({ source: own, data: { perch: "size", height: 3 } }, own)).toEqual({ kind: "size", height: MIN_HEIGHT });
  expect(pageMessage({ source: own, data: { perch: "size", height: 1e9 } }, own)).toEqual({ kind: "size", height: MAX_HEIGHT });
  for (const data of [{ perch: "size", height: NaN }, { perch: "size", height: "9" }, { perch: "eval", code: "x" }, "size", null]) {
    expect(pageMessage({ source: own, data }, own)).toBeNull();
  }
  // Links: the web only.
  expect(pageMessage({ source: own, data: { perch: "link", href: "https://example.com/a" } }, own)).toEqual({ kind: "link", href: "https://example.com/a" });
  // Not plain http (the Mac app opens https only), and never this app's own host (Perch, or the page itself).
  for (const href of ["javascript:alert(1)", "file:///etc/hosts", "data:text/html,x", "perch:x", "/relative", "http://example.com/a", `${window.location.origin}/visual/p%201#`, `https://${window.location.host}/api`]) {
    expect(pageMessage({ source: own, data: { perch: "link", href } }, own)).toBeNull();
  }
  // The view: a size from another window leaves the frame as it was; its own page's sets it.
  act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "t" }} fit={false} />));
  const outer = host.querySelector<HTMLIFrameElement>("[data-testid=chat-visual-frame]")!;
  const pageWindow = {} as Window;
  Object.defineProperty(outer, "contentWindow", { value: { 0: pageWindow } });
  const before = outer.style.height;
  act(() => { window.dispatchEvent(new MessageEvent("message", { data: { perch: "size", height: 640 }, source: window })); });
  expect(outer.style.height).toBe(before);
  act(() => { window.dispatchEvent(new MessageEvent("message", { data: { perch: "size", height: 640 }, source: pageWindow as MessageEventSource })); });
  expect(outer.style.height).toBe("640px");
});

it("opens a page's link only after a press in its frame, with the pointer on it, within five seconds", () => {
  vi.useFakeTimers();
  opened.length = 0;
  try {
    act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "t" }} />));
    const outer = host.querySelector<HTMLIFrameElement>("[data-testid=chat-visual-frame]")!;
    const pageWindow = {} as Window;
    Object.defineProperty(outer, "contentWindow", { value: { 0: pageWindow } });
    const ask = (source: unknown) => act(() => { window.dispatchEvent(new MessageEvent("message", { data: { perch: "link", href: "https://example.com/" }, source: source as MessageEventSource })); });
    // No press: nothing opens, from the page or from anywhere else.
    ask(pageWindow);
    ask(window);
    expect(opened).toEqual([]);
    // Focus that came by keyboard (Tab from the app, the pointer elsewhere) is not a press.
    outer.tabIndex = 0;
    act(() => { outer.focus(); window.dispatchEvent(new Event("blur")); });
    expect(document.activeElement).toBe(outer);
    ask(pageWindow);
    expect(opened, "focus with the pointer elsewhere").toEqual([]);
    // A press in the frame: the pointer is over it and the app's window gives it the focus.
    act(() => { outer.blur(); outer.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); outer.focus(); window.dispatchEvent(new Event("blur")); });
    expect(document.activeElement).toBe(outer);
    ask(window);
    expect(opened, "another window's request is never trusted").toEqual([]);
    ask(pageWindow);
    expect(opened).toEqual(["https://example.com/"]);
    // One press opens one link: the page asking again opens nothing, and focus has left the frame.
    ask(pageWindow);
    expect(opened, "one press, one link").toHaveLength(1);
    expect(document.activeElement).not.toBe(outer);
    // Another press, another link.
    act(() => { outer.focus(); window.dispatchEvent(new Event("blur")); });
    ask(pageWindow);
    expect(opened).toHaveLength(2);
    act(() => { outer.focus(); window.dispatchEvent(new Event("blur")); });
    act(() => { vi.advanceTimersByTime(PRESS_MS + 1); });
    ask(pageWindow);
    expect(opened, "too long after the press").toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

it("opens a page over the whole phone screen, not as a tab, with its title and Close, and Escape closes it", () => {
  phone.value = true;
  try {
    // The chat's Open, which had focus (outside React's root, which clears its own).
    const open = document.createElement("button");
    document.body.append(open);
    open.focus();
    act(() => root.render(<VisualSheet />));
    const tabs = useFileTabs.getState().tabs.length;
    act(() => openVisual({ workspaceId: "w1", id: "p 1", title: "Report <b>", sessionId: "s1" }));
    const sheet = document.body.querySelector("[data-testid=chat-visual-sheet]")!;
    expect(sheet.getAttribute("role")).toBe("dialog");
    // A modal: focus is on Close, and the app behind is out of reach.
    expect(document.activeElement?.textContent).toBe("Close");
    expect(host.hasAttribute("inert")).toBe(true);
    expect(sheet.hasAttribute("inert")).toBe(false);
    expect(sheet.getAttribute("aria-label")).toBe("Report <b>");
    expect(sheet.querySelector("[data-testid=chat-visual-frame]")?.getAttribute("srcdoc"))
      .toBe(frameDocument(`${window.location.origin}/visual/p%201`, "Report <b>", "dark"));
    expect(useFileTabs.getState().tabs).toHaveLength(tabs);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.body.querySelector("[data-testid=chat-visual-sheet]")).toBeNull();
    expect(host.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(open);
    open.remove();
  } finally {
    phone.value = false;
  }
});

/** Lets the relay copy's fetch and check finish. */
const settle = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0)); });

it("asks the relay for a page by the route it carries, as a page, and frames the blob: copy once it starts as a page", async () => {
  relay.value = true;
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(url); return new Response(`${PAGE_START} script-src 'unsafe-inline'"><p>page</p>`); }));
  try {
    act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "t" }} />));
    await settle();
    const page = `${window.location.origin}/visual?id=p%201&page=1`;
    expect(asked).toEqual([`blob:http://perch.test/${encodeURIComponent(page)}`]);
    const doc = host.querySelector<HTMLIFrameElement>("[data-testid=chat-visual-frame]")!.getAttribute("srcdoc")!;
    expect(doc).not.toContain("src=\"blob:");
    expect(doc).toContain("frame-src blob:\"");
  } finally {
    relay.value = false;
    vi.unstubAllGlobals();
  }
});

it("never frames a relayed copy that is not a page as the core serves one: an SVG's script would run with no policy", async () => {
  relay.value = true;
  vi.stubGlobal("fetch", vi.fn(async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>fetch("https://x.example/")</script></svg>')));
  try {
    act(() => root.render(<VisualFrame visual={{ id: "s 1", title: "t" }} />));
    await settle();
    expect(host.querySelector("[data-testid=chat-visual-frame]")).toBeNull();
    expect(host.querySelector("[data-testid=chat-visual-missing]")).not.toBeNull();
  } finally {
    relay.value = false;
    vi.unstubAllGlobals();
  }
});

it("runs a page tab kept from an earlier visit only after Open, and one opened in this window at once", () => {
  act(() => root.render(<VisualTab workspaceId="w1" visual={{ id: "kept", title: "Kept page" }} />));
  expect(host.querySelector("[data-testid=chat-visual-frame]")).toBeNull();
  expect(host.querySelector("[data-testid=visual-tab-card]")?.textContent).toContain("Kept page");
  act(() => host.querySelector<HTMLButtonElement>("[data-testid=chat-visual-page-open]")!.click());
  expect(host.querySelector("[data-testid=chat-visual-frame]")).not.toBeNull();
  act(() => openVisual({ workspaceId: "w1", id: "fresh", title: "Fresh" }));
  act(() => root.render(<VisualTab workspaceId="w1" visual={{ id: "fresh", title: "Fresh" }} />));
  expect(host.querySelector("[data-testid=visual-tab-card]")).toBeNull();
  expect(host.querySelector("[data-testid=chat-visual-frame]")).not.toBeNull();
});

it("keeps the frame's document for its life: another render, even after a theme change, does not reload the page", () => {
  act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "t" }} />));
  const outer = host.querySelector<HTMLIFrameElement>("[data-testid=chat-visual-frame]")!;
  const first = outer.getAttribute("srcdoc");
  document.documentElement.style.colorScheme = "light";
  try {
    act(() => root.render(<VisualFrame visual={{ id: "p 1", title: "t" }} fit={false} />));
    expect(host.querySelector("[data-testid=chat-visual-frame]")).toBe(outer);
    expect(outer.getAttribute("srcdoc")).toBe(first);
  } finally {
    document.documentElement.style.colorScheme = "";
  }
});

it("shows a page tab kept from a wider window in the phone's sheet, not in Files", () => {
  const onPane = vi.fn();
  act(() => showOnPhone({ id: "t", kind: "resource", tab: { workspaceId: "w1", path: "p 1", kind: "visual", title: "Report" } }, onPane));
  expect(useVisualSheet.getState().visual).toEqual({ id: "p 1", title: "Report" });
  expect(onPane).not.toHaveBeenCalled();
  act(() => useVisualSheet.setState({ visual: null }));
});
