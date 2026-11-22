// @vitest-environment jsdom
// The transcript follows new output only while the reader is at the end. A click that opens something near the end
// (a run, a roster) moves the end away without a scroll event; the output after it must not pull the reader down.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const feed = vi.hoisted(() => ({ listener: null as ((snapshot: unknown) => void) | null }));
vi.mock("../../agentTerminals", async (original) => ({
  ...await original<typeof import("../../agentTerminals")>(),
  agentInputGeneration: () => 1,
  openAgentTerminal: (_session: string, _provider: string, _cols: number, _rows: number,
    onReady: (id: string, status: unknown) => void, _onData: unknown, onStatus: (status: unknown, controlling: boolean) => void) => {
    const status = { inputOwner: { deviceId: "local" } };
    queueMicrotask(() => { onReady("t1", status); onStatus(status, true); });
    return { ready: Promise.resolve(), takeControl: () => Promise.resolve(), release: () => {} };
  },
}));
vi.mock("../../nativeUi", async (original) => ({
  ...await original<typeof import("../../nativeUi")>(),
  subscribeNativeUi: (_session: string, _provider: string, listener: (snapshot: unknown) => void) => { feed.listener = listener; return () => {}; },
  requestNativeUi: () => new Promise(() => {}),
}));
import { NativeCliChat } from "./chat";
import { resetChatComposersForTest } from "../../chatComposer";
import { usePerchStore } from "../../store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;

const snapshot = (revision: number, answer: string) => ({
  version: 1, revision, running: true, blocked: false,
  messages: [{ id: "u", role: "user", text: "Go", thinking: "", tools: [] }, { id: "a", role: "assistant", text: answer, thinking: "", tools: [] }],
  transcript: { blocks: [
    { kind: "message", id: "u", turn: "u" },
    { kind: "run", id: "r", turn: "u", summary: "Ran 1 command", calls: 1, failed: 0, steps: [{ id: "r-1", kind: "tool", label: "Ran ls", body: "", tool: { category: "command", state: "completed", output: "a" } }] },
    { kind: "message", id: "a", turn: "u" },
  ] },
});

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, value: string) => void saved.set(name, value), removeItem: (name: string) => void saved.delete(name) });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  resetChatComposersForTest();
  usePerchStore.setState({ connected: true, activeHostId: "local", sessions: [{ id: "s1", title: "", cwd: "/tmp/p", createdAt: 0, status: "idle", hostId: "local" }] as never });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("stops following output once a click opened something at the end, and never scrolls for the click", async () => {
  await act(async () => root.render(<NativeCliChat sessionId="s1" providerId="claude" />));
  for (let i = 0; i < 20 && !feed.listener; i++) await act(async () => {});
  // A list 500 px tall over `content` px, scrolled as a browser clamps it.
  let content = 1000, top = 0;
  const list = host.querySelector<HTMLDivElement>(".chat__list")!;
  Object.defineProperty(list, "clientHeight", { get: () => 500 });
  Object.defineProperty(list, "scrollHeight", { get: () => content });
  Object.defineProperty(list, "scrollTop", { get: () => top, set: (value: number) => { top = Math.max(0, Math.min(value, content - 500)); } });
  const push = async (revision: number, answer: string, height: number) => {
    content = height;
    await act(async () => feed.listener!(snapshot(revision, answer)));
  };

  await push(1, "Working", 1000);
  expect(top).toBe(500);
  await push(2, "Working on it", 1100);
  expect(top, "at the end, output is followed").toBe(600);

  // The run opens: 40 px more below the reader, who did not move (less than the 64 px a wheel counts as the end).
  const summary = host.querySelector("[data-testid=native-cli-run] > summary")!;
  const click = async (height: number) => act(async () => {
    summary.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    summary.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    content = height;
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  await click(1140);
  expect(top, "a click never scrolls").toBe(600);
  await push(3, "Working on it still", 1240);
  expect(top, "the reader left the end by opening the run: output no longer pulls them down").toBe(600);

  // Folded again, the run gives the end back to the reader, who is followed again.
  await click(1100);
  await push(4, "Done", 1150);
  expect(top, "at the end after folding, output is followed").toBe(650);
});
