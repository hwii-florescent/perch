// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const agent = vi.hoisted(() => ({ opens: 0, targets: [] as ({ expectedIncarnation?: string } | undefined)[], exits: new Set<(message: unknown) => void>() }));
vi.mock("../agentTerminals", async (original) => ({
  ...(await original<object>()),
  openAgentTerminal: vi.fn((sessionId: string, agentId: string, _cols: number, _rows: number, onReady: (id: string, status: unknown, replay: string) => void, _onData: unknown, onStatus: (status: unknown, controlling: boolean, resizing: boolean) => void, _size?: unknown, _shared?: boolean, target?: { expectedIncarnation?: string }) => {
    agent.targets.push(target);
    const terminalId = `t${(agent.opens += 1)}`;
    const status = (state: string) => ({ key: { sessionId, agentId, workspaceId: "w" }, state, revision: 1, inputOwner: {}, runtimeIncarnation: "run-1" });
    queueMicrotask(() => onReady(terminalId, status("working"), ""));
    agent.exits.add((message) => onStatus(message, false, false));
    return { ready: Promise.resolve(), release: () => {}, takeControl: async () => {}, takeResize: async () => {}, typed: async () => {} };
  }),
}));
vi.mock("../xtermSetup", async (original) => ({
  ...(await original<object>()),
  onTerminalInput: () => ({ dispose() {}, tracksUserInput: false }),
  createPerchTerminal: () => ({
    term: { cols: 80, rows: 24, options: {}, parser: { registerOscHandler: () => ({ dispose() {} }) }, write: (_data: string, done?: () => void) => done?.(), focus() {}, paste() {} },
    fit() {}, follow() {}, dispose() {},
  }),
}));
vi.mock("../terminalSearch", () => ({ useTerminalSearch: () => null }));
vi.mock("../components/TerminalSearchBar", () => ({ TerminalSearchBar: () => null }));
vi.mock("./nativeChat/TerminalSuggestions", () => ({ TerminalSuggestions: () => null }));

const { socket } = await import("../ws");
const { usePerchStore } = await import("../store");
const { forgetSessionTerminals } = await import("../terminalKeeper");
const { PersistentAgentTerminal } = await import("./PersistentAgentTerminal");
const { AgentPane } = await import("./AgentPane");
const { useWorkspaceTabs } = await import("../sdk");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listeners = new Set<(message: never) => void>();
beforeEach(() => {
  agent.opens = 0;
  agent.targets = [];
  agent.exits.clear();
  vi.spyOn(socket, "onMessage").mockImplementation((listener) => { listeners.add(listener as never); return () => { listeners.delete(listener as never); }; });
  usePerchStore.setState({ connected: true, sessions: [{ id: "bot", botName: "Night", cliProviderId: "claude" }, { id: "plain", cliProviderId: "claude" }] as never });
});
afterEach(() => { for (const id of ["bot", "plain"]) forgetSessionTerminals(id); vi.restoreAllMocks(); listeners.clear(); document.body.innerHTML = ""; });

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
/** The agent of the newest terminal ends: its process exits and the core records it. */
const exit = async (ending = "bot") => {
  const terminalId = `t${agent.opens}`;
  await act(async () => {
    for (const listener of [...listeners]) listener({ type: "terminal.exit", terminalId, code: 0 } as never);
    for (const listener of [...listeners]) listener({ type: "agent.lifecycle.changed", hostId: "local", status: { key: { sessionId: ending, agentId: "claude", workspaceId: "w" }, state: "exited", revision: 2 } } as never);
    for (const status of agent.exits) status({ key: { sessionId: "s", agentId: "claude", workspaceId: "w" }, state: "exited", revision: 2, runtimeIncarnation: "run-1" });
  });
  await settle();
};
async function show(sessionId: string, onClose = vi.fn()) {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  // A new `onClose` with every render, as `AgentPane` gives it.
  await act(async () => root.render(<PersistentAgentTerminal sessionId={sessionId} agent="claude" onClose={() => onClose()} />));
  await settle();
  return { onClose, close: () => act(async () => root.unmount()) };
}

it("a pane a bot's exit leaves on screen asks once for the ended process alone, so it starts nothing", async () => {
  const pane = await show("bot");
  expect(agent.opens).toBe(1);
  await exit();
  expect(pane.onClose).toHaveBeenCalledTimes(1);
  expect(agent.targets.map((target) => target?.expectedIncarnation)).toEqual([undefined, "run-1"]);
  await pane.close();
});

/** The session tabs the strip draws. */
let strip: string[] = [];
function Strip() { strip = useWorkspaceTabs().tabs.map((tab) => tab.id); return null; }

it("a bot's tab leaves the strip when its agent ends, in the chat and off screen too, and opening it brings it back", async () => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const workspace = { id: "w", projectId: "p", hostId: "local", path: "/w" };
  const sessions = [{ id: "bot", title: "Night", botName: "Night", cliProviderId: "claude", workspaceId: "w", createdAt: 1 }, { id: "plain", title: "plain", cliProviderId: "claude", workspaceId: "w", createdAt: 2 }];
  for (const where of ["chat", "off screen"]) {
    usePerchStore.setState({ sessions, workspaces: [workspace], workspaceProjects: [{ id: "p" }], activeWorkspaceId: "w", sessionId: "bot", putAway: [],
      settings: { chatMode: "ui" }, cliStartedSessions: { bot: true }, serverInfo: { capabilities: ["agent.ui.get"] },
      agentManifestsByHost: { local: { state: "ready", manifests: [{ id: "claude", nativeUi: true }] } } } as never);
    await act(async () => root.render(<><Strip />{where === "chat" ? <AgentPane sessionId="bot" phone /> : <PersistentAgentTerminal sessionId="bot" agent="claude" />}</>));
    await settle();
    expect(strip).toEqual(["bot", "plain"]);
    expect(document.querySelector('[data-testid="persistent-agent-terminal"]') === null).toBe(where === "chat");
    if (where === "off screen") await act(async () => { usePerchStore.setState({ sessionId: "plain" }); root.render(<Strip />); });
    await exit();
    expect([where, strip]).toEqual([where, ["plain"]]);
    await act(async () => usePerchStore.getState().switchSession("bot"));
    expect(strip).toEqual(["bot", "plain"]);
  }
  await act(async () => root.unmount());
});

it("a bot's terminal that ended off screen is not shown again; an ordinary one still closes its session", async () => {
  for (const [id, opens] of [["bot", 2], ["plain", 1]] as const) {
    agent.opens = 0;
    const first = await show(id);
    await first.close();
    await exit();
    const again = await show(id);
    expect([id, agent.opens]).toEqual([id, opens]);
    expect(again.onClose.mock.calls.length > 0).toBe(id === "plain");
    await again.close();
  }
});
