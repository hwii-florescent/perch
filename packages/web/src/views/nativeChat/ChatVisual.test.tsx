// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NativeUiVisual } from "@perch/shared";
import { VisualRow, visualBox } from "../../stock-ui/chat/Attachments";
import { ChatVisual, RETRY_MS } from "./ChatVisual";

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
  act(() => root.render(<VisualRow visual={{ ...chart, kind: "html" }} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("[data-testid=chat-visual-unknown]")?.textContent).toBe("This app cannot show this visual.");
});
