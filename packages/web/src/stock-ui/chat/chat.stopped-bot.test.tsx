// @vitest-environment jsdom
// A stopped bot's chat has no CLI to connect to: the core refuses the attach, so the first snapshot never comes. The chat
// says that the bot is stopped and how to start it, in its now line and on its send button, not "Connecting to CLI…".
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const bot = vi.hoisted(() => ({ stopped: true, settled: true, snapshot: false }));
vi.mock("../../agentTerminals", async (original) => ({
  ...await original<typeof import("../../agentTerminals")>(),
  agentInputGeneration: () => undefined,
  openAgentTerminal: () => ({ ready: new Promise(() => {}), takeControl: () => Promise.resolve(), release: () => {} }),
}));
vi.mock("../../nativeUi", async (original) => ({
  ...await original<typeof import("../../nativeUi")>(),
  // A transcript the window kept from before the bot was stopped: the bot was working.
  subscribeNativeUi: (_session: string, _provider: string, listener: (snapshot: unknown) => void) => {
    if (bot.snapshot) queueMicrotask(() => listener({ messages: [], running: true, blocked: false, revision: 1 }));
    return () => {};
  },
  requestNativeUi: () => new Promise(() => {}),
}));
vi.mock("../../inbound", async (original) => ({
  ...await original<typeof import("../../inbound")>(),
  useInbound: () => ({ state: { mode: "accept", held: [], posts: [], ...(bot.stopped ? { stopped: true } : {}) }, settled: bot.settled, refresh: () => {} }),
}));
import { NativeCliChat } from "./chat";
import { usePerchStore } from "../../store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function shown(stopped: boolean, lead = false, settled = true, snapshot = false) {
  bot.stopped = stopped;
  bot.snapshot = snapshot;
  bot.settled = settled;
  usePerchStore.setState({ connected: true, activeHostId: "local", sessions: [{ id: "s1", title: "", cwd: "/tmp/p", createdAt: 0, status: "idle", hostId: "local", ...(lead ? { botName: "Night" } : {}) }] as never });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<NativeCliChat sessionId="s1" providerId="claude" />));
  const now = host.querySelector("[data-testid=native-cli-now]")?.textContent;
  const state = host.querySelector("[data-testid=native-cli-chat]")?.getAttribute("data-state");
  await act(async () => root.unmount());
  host.remove();
  return { now, state };
}

it("says a stopped bot is stopped and how to start it, never that it is connecting", async () => {
  const chat = await shown(true, true);
  expect(chat.now).toBe("This bot is stopped. Start it from its menu in the sidebar or in Settings > Bots.");
  expect(chat.state).toBe("stopped");
});

it("still says it is connecting for a session that is not a stopped bot's", async () => {
  expect((await shown(false)).now).toBe("Connecting to CLI…");
  expect((await shown(false, true)).now).toBe("Connecting to CLI…");
});

it("says nothing for a bot's lead until the core has answered whether it is stopped", async () => {
  const chat = await shown(false, true, false);
  expect(chat.now).toBeUndefined();
  expect(chat.state).toBe("checking");
});

it("says a stopped bot is stopped even over a transcript kept from while it worked", async () => {
  const chat = await shown(true, true, true, true);
  expect(chat.now).toMatch(/^This bot is stopped/);
  expect(chat.state).toBe("stopped");
  // Without the stop, the same transcript says the bot works.
  const working = await shown(false, true, true, true);
  expect([working.now, working.state]).toEqual(["Working", "working"]);
});
