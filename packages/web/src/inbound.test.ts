// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import type { HeldMessage, ServerMessage } from "@perch/shared";
import { usePerchStore } from "./store";
import { socket } from "./ws";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let tell: (message: ServerMessage) => void = () => {};
vi.spyOn(socket, "onMessage").mockImplementation((handler) => { tell = handler; return () => {}; });
const { inboundMenuItems, useInbound } = await import("./inbound");
const send = vi.spyOn(socket, "send").mockImplementation(() => {});
beforeEach(() => {
  send.mockClear();
  usePerchStore.setState({ serverInfo: { capabilities: ["inbound.v1"] } as never });
});

it("offers the three choices for an agent session on this computer, the current one marked", () => {
  const items = inboundMenuItems({ id: "s1", hostId: "local", cliProviderId: "claude", inboundMode: "hold" });
  expect(items.map((item) => item.label)).toEqual([
    "Accept messages from other sessions",
    "✓ Hold messages for my approval",
    "Refuse messages from other sessions",
  ]);
  expect(items.map((item) => item.testId)).toEqual(["session-inbound-accept-s1", "session-inbound-hold-s1", "session-inbound-refuse-s1"]);
});

it("marks Accept when the session has no mode, and sets a mode without an input lease", () => {
  const items = inboundMenuItems({ id: "s1", cliProviderId: "codex" });
  expect(items[0].label.startsWith("✓ ")).toBe(true);
  items[2].onSelect();
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "inbound.act", sessionId: "s1", action: "set_mode", mode: "refuse" }));
  expect(send.mock.calls[0][0]).not.toHaveProperty("generation");
  // Choosing what is already set sends nothing.
  send.mockClear();
  items[0].onSelect();
  expect(send).not.toHaveBeenCalled();
});

it("offers nothing for a terminal, a remote session or an older core", () => {
  expect(inboundMenuItems({ id: "s1", hostId: "local" })).toEqual([]);
  expect(inboundMenuItems({ id: "s1", hostId: "other", cliProviderId: "claude" })).toEqual([]);
  usePerchStore.setState({ serverInfo: { capabilities: [] } as never });
  expect(inboundMenuItems({ id: "s1", hostId: "local", cliProviderId: "claude" })).toEqual([]);
});

it("never goes back to an answer asked for before the one it shows", async () => {
  usePerchStore.setState({ connected: true, sessions: [] });
  let held = -1;
  const Shown = () => { held = useInbound("s1").state.held.length; return null; };
  const root = createRoot(document.createElement("div"));
  const asked = () => send.mock.calls.flatMap(([message]) => message.type === "inbound.get" ? [message.requestId] : []);
  const answer = (requestId: string, messages: string[]) => act(async () => tell({
    type: "inbound.state", requestId, sessionId: "s1", mode: "hold", held: messages.map((id) => ({ id }) as HeldMessage),
  }));
  await act(async () => root.render(createElement(Shown)));
  await act(async () => tell({ type: "inbound.changed", sessionId: "s1" }));
  const [earlier, later] = asked();
  await answer(later, []);
  await answer(earlier, ["gone"]);
  expect(held).toBe(0);
  // One asked for after is shown.
  await act(async () => tell({ type: "inbound.changed", sessionId: "s1" }));
  await answer(asked()[2], ["new"]);
  expect(held).toBe(1);
  await act(async () => root.unmount());
});

it("an older request that fails while a newer one is out does not end the wait", async () => {
  vi.useFakeTimers();
  usePerchStore.setState({ connected: true, sessions: [] });
  let settled: boolean | undefined;
  const Shown = () => { settled = useInbound("s1").settled; return null; };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Shown)));
  await act(async () => { vi.advanceTimersByTime(2000); });
  await act(async () => tell({ type: "inbound.changed", sessionId: "s1" }));
  const asks = send.mock.calls.flatMap(([message]) => (message.type === "inbound.get" ? [message.requestId] : []));
  expect(asks).toHaveLength(2);
  // The first times out while the second is still out.
  await act(async () => { vi.advanceTimersByTime(4000); });
  expect(settled).toBe(false);
  await act(async () => tell({ type: "inbound.state", requestId: asks[1], sessionId: "s1", mode: "accept", held: [], stopped: true }));
  expect(settled).toBe(true);
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it("is settled only once the core has answered, or failed to, and never for an answer it was not asked", async () => {
  vi.useFakeTimers();
  usePerchStore.setState({ connected: true, sessions: [] });
  let settled: boolean | undefined;
  const Shown = () => { settled = useInbound("s1").settled; return null; };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Shown)));
  expect(settled).toBe(false);
  const requestId = send.mock.calls.flatMap(([message]) => (message.type === "inbound.get" ? [message.requestId] : []))[0];
  await act(async () => tell({ type: "inbound.state", requestId: "someone else's", sessionId: "s1", mode: "accept", held: [] }));
  expect(settled).toBe(false);
  // No answer within the wait: unknown, but no longer pending, and still not stopped.
  await act(async () => { vi.advanceTimersByTime(6000); });
  expect(settled).toBe(true);
  await act(async () => tell({ type: "inbound.state", requestId, sessionId: "s1", mode: "accept", held: [] }));
  expect(settled).toBe(true);
  // A new connection's answer is waited for; the one from before it says nothing of it, nor does a request of the old
  // connection that fails (here: times out) after it.
  usePerchStore.setState({ connected: false });
  await act(async () => root.render(createElement(Shown)));
  expect(settled).toBe(true);
  usePerchStore.setState({ connected: true });
  await act(async () => root.render(createElement(Shown)));
  expect(settled).toBe(false);
  const asks = () => send.mock.calls.flatMap(([message]) => (message.type === "inbound.get" ? [message.requestId] : []));
  const again = asks().at(-1);
  expect(again).not.toBe(requestId);
  await act(async () => tell({ type: "inbound.state", requestId: again, sessionId: "s1", mode: "accept", held: [] }));
  expect(settled).toBe(true);
  // Disconnected while the first request after a reconnect is out: its timeout, after the next reconnect, settles nothing.
  usePerchStore.setState({ connected: false });
  await act(async () => root.render(createElement(Shown)));
  usePerchStore.setState({ connected: true });
  await act(async () => root.render(createElement(Shown)));
  expect(settled).toBe(false);
  await act(async () => { vi.advanceTimersByTime(2000); });
  usePerchStore.setState({ connected: false });
  await act(async () => root.render(createElement(Shown)));
  usePerchStore.setState({ connected: true });
  await act(async () => root.render(createElement(Shown)));
  await act(async () => { vi.advanceTimersByTime(4000); });
  expect(settled).toBe(false);
  await act(async () => { vi.advanceTimersByTime(2000); });
  expect(settled).toBe(true);
  // Where the core is never asked, nothing is pending.
  usePerchStore.setState({ serverInfo: { capabilities: [] } as never });
  await act(async () => root.render(createElement(Shown)));
  expect(settled).toBe(true);
  await act(async () => root.unmount());
  vi.useRealTimers();
});
