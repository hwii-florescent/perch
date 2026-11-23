// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ ready: (_: { api: unknown }) => {} }));
const shells = vi.hoisted(() => ({
  list: vi.fn(async (_sessionId: string, _hostId?: string) => [] as { id: string; paneId: string; runtimeIncarnation?: string }[]),
  close: vi.fn(async (_sessionId: string, _terminalId: string, _target?: unknown) => {}),
}));
vi.mock("../workspaceTerminals", () => ({
  listWorkspaceTerminals: shells.list, closeWorkspaceTerminal: shells.close,
  terminalErrorCode: (error: unknown) => (error as { code?: string } | null)?.code,
}));
vi.mock("dockview-react", () => ({
  themeAbyss: {},
  DockviewReact: (props: { onReady: typeof mock.ready }) => { mock.ready = props.onReady; return null; },
}));
class FakeWebSocket {
  static OPEN = 1;
  readyState = 1;
  addEventListener() {}
  send() {}
  close() {}
}
(globalThis as { WebSocket?: unknown }).WebSocket = FakeWebSocket;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { usePerchStore } = await import("../store");
const { DockviewShell } = await import("./DockviewShell");
const browserNative = await import("../browserNative");
const { getDockviewController } = await import("./dockviewController");

it("explicitly hands off native focus even when its terminal textarea is already DOM-focused", async () => {
  vi.useFakeTimers();
  const handoff = vi.spyOn(browserNative, "focusMainResponder").mockImplementation(() => {});
  const sessionId = "split-focus-session";
  usePerchStore.setState({ sessionId, sessionLayouts: {}, sessions: [], settingsOpen: false });
  const mount = document.createElement("div"), panel = document.createElement("div"), input = document.createElement("textarea");
  panel.append(input);
  document.body.append(mount, panel);
  input.focus();
  const focused = vi.fn();
  input.addEventListener("focusin", focused);
  const root = createRoot(mount);
  const api = {
    addPanel: vi.fn(), fromJSON: vi.fn(), panels: [], groups: [],
    activePanel: { view: { content: { element: panel } } },
    toJSON: vi.fn(() => ({ panels: {} })),
    onDidLayoutChange: vi.fn(), onUnhandledDragOver: vi.fn(), onDidDrop: vi.fn(),
    onDidActivePanelChange: vi.fn(() => ({ dispose: vi.fn() })),
  };
  try {
    await act(async () => root.render(<DockviewShell />));
    await act(async () => usePerchStore.setState({ sessionLayouts: { [sessionId]: { panels: {} } } }));
    await act(async () => mock.ready({ api }));
    await act(async () => vi.advanceTimersByTimeAsync(30));
    expect(document.activeElement).toBe(input);
    expect(focused).not.toHaveBeenCalled();
    expect(handoff).toHaveBeenCalledExactlyOnceWith(input);
  } finally {
    await act(async () => root.unmount());
    mount.remove();
    panel.remove();
    handoff.mockRestore();
    vi.useRealTimers();
  }
});

it("applies a saved layout that arrives before Dockview is ready", async () => {
  const sessionId = "early-layout-session";
  const saved = { grid: { root: { type: "branch", data: [] } }, panels: { restored: { id: "restored", contentComponent: "terminal" } } };
  usePerchStore.setState({ sessionId, sessionLayouts: {}, sessions: [], workspaceFilesWorkspaceId: null, workspaceGitReviewWorkspaceId: null });
  const mount = document.createElement("div");
  document.body.appendChild(mount);
  const root = createRoot(mount);
  const api = {
    addPanel: vi.fn(), fromJSON: vi.fn(), panels: [], groups: [],
    toJSON: vi.fn(() => ({ panels: {} })),
    onDidLayoutChange: vi.fn(), onUnhandledDragOver: vi.fn(), onDidDrop: vi.fn(),
    onDidActivePanelChange: vi.fn(() => ({ dispose: vi.fn() })),
  };
  try {
    await act(async () => { root.render(<DockviewShell />); });
    await act(async () => { usePerchStore.setState({ sessionLayouts: { [sessionId]: saved } }); });
    expect(api.fromJSON).not.toHaveBeenCalled();
    await act(async () => { mock.ready({ api }); });
    expect(api.fromJSON).toHaveBeenCalledExactlyOnceWith(saved);
  } finally {
    await act(async () => root.unmount());
    mount.remove();
  }
});

it("closes a remote shell pane's shell on its host and keeps the pane, saying so, until the close is confirmed", async () => {
  const sessionId = "remote-pane-session";
  usePerchStore.setState({ sessionId, sessionLayouts: {}, settingsOpen: false, toasts: [],
    sessions: [{ id: sessionId, hostId: "box" } as never] });
  shells.list.mockResolvedValue([{ id: "remote:box:t1", paneId: "pane-1", runtimeIncarnation: "i1" }]);
  const panel = { id: "panel-1", view: { contentComponent: "terminal" }, params: { shellPaneId: "pane-1" } };
  const removePanel = vi.fn();
  const api = {
    addPanel: vi.fn(), fromJSON: vi.fn(), panels: [], groups: [], activePanel: undefined,
    getPanel: vi.fn(() => panel), removePanel,
    toJSON: vi.fn(() => ({ panels: {} })),
    onDidLayoutChange: vi.fn(), onUnhandledDragOver: vi.fn(), onDidDrop: vi.fn(),
    onDidActivePanelChange: vi.fn(() => ({ dispose: vi.fn() })),
  };
  const mount = document.createElement("div");
  document.body.append(mount);
  const root = createRoot(mount);
  try {
    await act(async () => root.render(<DockviewShell />));
    await act(async () => mock.ready({ api }));
    const unknown = Object.assign(new Error("not confirmed"), { code: "remote_outcome_unknown" });
    shells.close.mockRejectedValueOnce(unknown);
    await act(async () => getDockviewController()!.closePanel("panel-1"));
    expect(shells.list).toHaveBeenLastCalledWith(sessionId, "box");
    expect(shells.close).toHaveBeenLastCalledWith(sessionId, "remote:box:t1", { hostId: "box", expectedIncarnation: "i1" });
    expect(removePanel).not.toHaveBeenCalled();
    expect(usePerchStore.getState().toasts).toEqual([expect.objectContaining({
      level: "warning", title: "Closing the shell was not confirmed",
    })]);
    shells.close.mockRejectedValueOnce(new Error("Remote workspace is disconnected"));
    await act(async () => getDockviewController()!.closePanel("panel-1"));
    expect(removePanel).not.toHaveBeenCalled();
    expect(usePerchStore.getState().toasts).toEqual([expect.objectContaining({
      level: "error", body: "Remote workspace is disconnected. Its pane stays open.",
    })]);
    await act(async () => getDockviewController()!.closePanel("panel-1"));
    expect(removePanel).toHaveBeenCalledExactlyOnceWith(panel);
  } finally {
    await act(async () => root.unmount());
    mount.remove();
  }
});
