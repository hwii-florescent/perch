// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePerchStore } from "../../store";
import { ChatMarkdown } from "./ChatMarkdown";
import { RETRY_AFTER_MS } from "./ChatDiagram";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
const capabilities = (list: string[]) =>
  usePerchStore.setState({ serverInfo: { hostname: "h", isSsh: false, platform: "darwin", capabilities: list } });
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  document.documentElement.style.setProperty("color-scheme", "dark");
  capabilities(["chat.diagrams.v1"]);
});
afterEach(() => { act(() => root.unmount()); host.remove(); usePerchStore.setState({ serverInfo: null }); });

const flowchart = "flowchart LR\n  A --> B";
const message = "Intro.\n\n```mermaid\n" + flowchart + "\n```\n\nThe formula:\n$$\nx^2\n$$\nDone.";
const sources = () => Array.from(host.querySelectorAll("img")).map((img) => new URL(img.getAttribute("src")!).searchParams);

it("draws a Mermaid fence and display math as the core's pictures, for the theme's side", () => {
  act(() => root.render(<ChatMarkdown text={message} />));
  const asked = sources();
  expect(asked.map((q) => [q.get("lang"), q.get("theme"), q.get("source")])).toEqual([
    ["mermaid", "dark", flowchart],
    ["math", "dark", "x^2"],
  ]);
  expect(new URL(host.querySelector("img")!.getAttribute("src")!).pathname).toBe("/diagram");
  // The text around them stays Markdown; no fence is left as code.
  expect(host.textContent).toContain("Intro.");
  expect(host.textContent).toContain("Done.");
  expect(host.querySelector("pre")).toBeNull();
  // The picture's text alternative is its source.
  expect(host.querySelector("img")!.getAttribute("alt")).toBe(flowchart);
});

it("shows the source as code when the core cannot draw it", () => {
  act(() => root.render(<ChatMarkdown text={message} />));
  act(() => { host.querySelector("img")!.dispatchEvent(new Event("error")); });
  expect(host.querySelectorAll("img")).toHaveLength(1);
  expect(host.querySelector("pre")?.textContent).toContain("A --> B");
});

it("follows the theme's side", async () => {
  act(() => root.render(<ChatMarkdown text={message} />));
  // The theme is followed through a MutationObserver, whose callback runs after the change.
  await act(async () => { document.documentElement.style.setProperty("color-scheme", "light"); });
  expect(sources().map((q) => q.get("theme"))).toEqual(["light", "light"]);
});

it("draws for the side of the look it sits in, not the app's", async () => {
  // The app is dark; a layout node with its own look sets the light side on itself.
  host.style.setProperty("color-scheme", "light");
  act(() => root.render(<ChatMarkdown text={message} />));
  expect(sources().map((q) => q.get("theme"))).toEqual(["light", "light"]);
  await act(async () => { host.style.setProperty("color-scheme", "dark"); });
  expect(sources().map((q) => q.get("theme"))).toEqual(["dark", "dark"]);
});

it("tries a failed load once more after the delay, then stays code", () => {
  vi.useFakeTimers();
  try {
    act(() => root.render(<ChatMarkdown text="$$x^2$$" />));
    const fail = () => act(() => { host.querySelector("img")!.dispatchEvent(new Event("error")); });
    fail();
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("pre")?.textContent).toContain("x^2");
    act(() => { vi.advanceTimersByTime(RETRY_AFTER_MS); });
    expect(sources().map((q) => q.get("source"))).toEqual(["x^2"]);
    fail();
    act(() => { vi.advanceTimersByTime(RETRY_AFTER_MS * 3); });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("pre")?.textContent).toContain("x^2");
  } finally {
    vi.useRealTimers();
  }
});

it("draws a fence still open while the message streams as code, and an older core's messages as before", () => {
  act(() => root.render(<ChatMarkdown text={"Drawing:\n```mermaid\nflowchart LR\n  A --> "} streaming />));
  expect(host.querySelector("img")).toBeNull();
  act(() => root.render(<ChatMarkdown text={message} streaming />));
  expect(host.querySelectorAll("img")).toHaveLength(2);
  act(() => capabilities([]));
  act(() => root.render(<ChatMarkdown text={message} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("pre")?.textContent).toContain("A --> B");
  expect(host.textContent).toContain("$$");
});

it("draws only a closed fence: one left open in a finished message is code, and does not hide one before it", () => {
  act(() => root.render(<ChatMarkdown text={"Drawing:\n```mermaid\nflowchart LR\n  A --> B"} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("pre")?.textContent).toContain("A --> B");
  // The open fence after a paragraph line is text to marked, so the closed diagram before it is the last code.
  act(() => root.render(<ChatMarkdown text={message + "\nThen\n```mermaid\nflowchart TD"} />));
  expect(sources().map((q) => q.get("lang"))).toEqual(["mermaid", "math"]);
  // The same diagram again, left open: the closed copy draws, the open one stays code.
  act(() => root.render(<ChatMarkdown text={"```mermaid\n" + flowchart + "\n```\n\n```mermaid\n" + flowchart} />));
  expect(host.querySelectorAll("img")).toHaveLength(1);
  expect(host.querySelector("pre")?.textContent).toContain("A --> B");
});

it("sends a streaming diagram's source as written, not as the streaming repair reads it", () => {
  // The repair balances the odd `__` after the closing tilde fence, which then no longer closes it.
  const tilde = "~~~mermaid\nflowchart LR\n  A__x --> B\n~~~";
  act(() => root.render(<ChatMarkdown text={tilde} streaming />));
  expect(sources()).toEqual([]);
  act(() => root.render(<ChatMarkdown text={tilde} />));
  expect(sources().map((q) => q.get("source"))).toEqual(["flowchart LR\n  A__x --> B"]);
});

it("shows a block longer than the core draws as code, without asking", () => {
  act(() => root.render(<ChatMarkdown text={"```mermaid\nflowchart LR\n" + "  A --> B\n".repeat(2000) + "```"} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("pre")?.textContent).toContain("A --> B");
});

it("draws at most twenty blocks of one message", () => {
  const many = Array.from({ length: 22 }, (_, i) => `$$x_{${i}}$$`).join("\n\n");
  act(() => root.render(<ChatMarkdown text={many} />));
  expect(host.querySelectorAll("img")).toHaveLength(20);
  expect(host.querySelectorAll("pre")).toHaveLength(2);
});
