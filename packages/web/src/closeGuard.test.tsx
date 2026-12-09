// @vitest-environment jsdom
// A lead's close asks what becomes of its sub-sessions, even with the agent warning off; the stock guard's default
// keeps them, its other button stops them.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const stops = vi.hoisted(() => [] as unknown[][]);
vi.mock("./agentTerminals", () => ({ onStopNotConfirmed: () => {}, isWatchingAgent: () => false, stopAgent: (...args: unknown[]) => { stops.push(args); return true; } }));
const { usePerchStore } = await import("./store");
const { socket } = await import("./ws");
const realDeleteSession = usePerchStore.getState().deleteSession;
const { useSplitSets } = await import("./splitSets");
const { useFileTabs } = await import("./fileTabs");
const { activeWorkspaceSessions } = await import("./store");
const { requestCloseSession, requestStopAgent, useCloseGuard } = await import("./closeGuard");
const { default: CloseGuard } = await import("./stock-ui/close-guard/main");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const session = (id: string, parentSessionId?: string) =>
  ({ id, title: id, cwd: "/w", createdAt: 1, status: "idle", cliProviderId: "terminal", parentSessionId }) as never;

it("a lead with sub-sessions asks even with the warning off, and a plain terminal does not", () => {
  const deleted: unknown[][] = [];
  usePerchStore.setState({
    sessions: [session("lead"), session("kid", "lead"), session("plain")],
    settings: { warnCloseAgent: false } as never,
    deleteSession: (...args: unknown[]) => { deleted.push(args); },
  } as never);
  requestCloseSession("plain");
  expect(deleted).toEqual([["plain"]]);
  requestCloseSession("lead");
  expect(useCloseGuard.getState().pending?.id).toBe("lead");
  expect(deleted).toEqual([["plain"]]);
  useCloseGuard.setState({ pending: null });
});

it("a bot's session is never deleted by a close: the view goes, with no question", () => {
  const deleted: unknown[][] = [];
  const bot = { ...(session("bot") as object), botName: "Night", cliProviderId: "claude", workspaceId: "home" };
  useSplitSets.setState({ sets: [{ ids: ["bot", "home\0a.md"], sizes: [0.5, 0.5] }] });
  usePerchStore.setState({
    sessions: [bot, { ...bot, id: "job", parentSessionId: "bot", workspaceId: "w" }, session("plain")],
    sessionId: "bot",
    activeWorkspaceId: "home",
    workspaces: [{ id: "home", projectId: "bots", hostId: "local", path: "/home/.perch/bots/night" }] as never,
    workspaceProjects: [],
    settings: { warnCloseAgent: true } as never,
    deleteSession: (...args: unknown[]) => { deleted.push(args); },
  } as never);
  requestCloseSession("bot");
  expect(deleted).toEqual([]);
  expect(useCloseGuard.getState().pending).toBeNull();
  // Its home is no place to start anything: the app's home screen, not a start picker there.
  expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: null });
  expect(useSplitSets.getState().sets).toEqual([]);
  // One of its jobs is an ordinary agent session.
  requestCloseSession("job");
  expect(useCloseGuard.getState().pending?.id).toBe("job");
  useCloseGuard.setState({ pending: null });
});

it("a bot's closed tab leaves the strip and the files stay on screen, until its row opens it again", () => {
  const bot = { ...(session("bot") as object), botName: "Night", cliProviderId: "claude", workspaceId: "w" };
  const a = { workspaceId: "w", path: "a.md" };
  const b = { workspaceId: "w", path: "b.md" };
  const strip = () => activeWorkspaceSessions(usePerchStore.getState()).map((entry) => entry.id);
  for (const projects of [[], [{ id: "p" }]]) {
    usePerchStore.setState({
      sessions: [bot], sessionId: "bot", activeWorkspaceId: "w", putAway: [],
      workspaces: [{ id: "w", projectId: "p", hostId: "local", path: "/w" }] as never, workspaceProjects: projects as never,
    } as never);
    // The file on screen stays, not the newest one.
    useFileTabs.setState({ tabs: [a, b], active: "w\na.md" });
    requestCloseSession("bot");
    expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: "w" });
    expect(useFileTabs.getState().active).toBe("w\na.md");
    expect(strip()).toEqual([]);
  }
  // A tab that is not on screen goes too.
  usePerchStore.setState({ sessions: [bot, { ...(session("plain") as object), workspaceId: "w" }] as never, sessionId: "plain", putAway: [] });
  requestCloseSession("bot");
  expect([usePerchStore.getState().sessionId, strip()]).toEqual(["plain", ["plain"]]);
  usePerchStore.getState().switchSession("bot");
  expect(strip()).toContain("bot");
  useFileTabs.setState({ tabs: [], active: null });
});

it("closing the former session of a deleted bot leaves its home for the app's home, as closing a live bot's tab does, and keeps a file open there", () => {
  // The bot is gone: the session has no botName, and its Project is still listed to no one.
  const former = { ...(session("former") as object), cliProviderId: "claude", workspaceId: "w" };
  // The store's own deletion: the core is told, and the move away from the session is applied while it is still listed.
  const sent = vi.spyOn(socket, "send").mockImplementation(() => {});
  const deleted = () => sent.mock.calls.filter(([message]) => message.type === "session.delete");
  const state = (workspaceProjects: unknown[], hostId = "local") => usePerchStore.setState({
    sessions: [{ ...former, hostId }], sessionId: "former", activeWorkspaceId: "w", settings: { warnCloseAgent: false } as never,
    workspaces: [{ id: "w", projectId: "bots", hostId, path: "/home/.perch/bots/night" }] as never, workspaceProjects: workspaceProjects as never,
    deleteSession: realDeleteSession,
  } as never);
  state([{ id: "p" }]);
  requestCloseSession("former");
  expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: null });
  // With a file open in the home, the workspace stays on screen.
  state([{ id: "p" }]);
  useFileTabs.setState({ tabs: [{ workspaceId: "w", path: "a.md" }] as never, active: "w\na.md" });
  requestCloseSession("former");
  expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: "w" });
  expect(useFileTabs.getState().active).toBe("w\na.md");
  useFileTabs.setState({ tabs: [], active: null });
  // A snapshot that is ready with no Project listed is known too; a Project that is listed, another computer's, or a list
  // not yet known is no bot's home.
  state([]);
  usePerchStore.setState({ workspaceSnapshotByHost: { local: { state: "ready" } } as never });
  requestCloseSession("former");
  expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: null });
  // Refreshing it does not make it unknown again.
  state([]);
  usePerchStore.setState({ workspaceSnapshotByHost: { local: { state: "loading", revision: 3 } } as never });
  requestCloseSession("former");
  expect(usePerchStore.getState()).toMatchObject({ sessionId: null, activeWorkspaceId: null });
  usePerchStore.setState({ workspaceSnapshotByHost: {} });
  for (const [projects, host] of [[[{ id: "bots" }], "local"], [[{ id: "p" }], "h"], [[], "local"]] as const) {
    state([...projects], host);
    requestCloseSession("former");
    expect(usePerchStore.getState().activeWorkspaceId).toBe("w");
  }
  expect(deleted()).toHaveLength(7);
  sent.mockRestore();
});

it("the guard keeps the sub-sessions by default and closes them on its own button", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const stops: unknown[][] = [];
  act(() => root.render(<CloseGuard sessionId="lead" label="lead" subSessions={2} onStop={(...a) => stops.push(a)} onCancel={() => {}} />));
  const button = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
  expect(button("confirm-accept").textContent).toBe("Keep them as sessions");
  expect(document.activeElement).toBe(button("confirm-accept"));
  act(() => button("confirm-accept").click());
  act(() => button("close-guard-stop-sub-sessions").click());
  expect(stops).toEqual([[false, false], [false, true]]);
  act(() => root.unmount());
  host.remove();
});

it("a person's Stop of a lead asks the same question; another agent stops at once", () => {
  usePerchStore.setState({ sessions: [session("lead"), session("kid", "lead"), session("plain")] } as never);
  requestStopAgent("plain");
  expect(stops).toEqual([["plain"]]);
  requestStopAgent("lead");
  expect(useCloseGuard.getState()).toMatchObject({ pending: { id: "lead" }, stopping: true });
  expect(stops).toEqual([["plain"]]);
  useCloseGuard.setState({ pending: null, stopping: false });
});

it("the Stop guard keeps the sub-sessions by default and closes them on its own button", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const answers: unknown[][] = [];
  act(() => root.render(<CloseGuard sessionId="lead" label="lead" action="stop" subSessions={1} onStop={(...a) => answers.push(a)} onCancel={() => {}} />));
  const button = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
  expect(document.querySelector(".confirm-dialog__message")!.textContent).toMatch(/^Stop "lead"\?/);
  expect(document.querySelector('[data-testid="close-agent-never"]')).toBeNull();
  expect(button("confirm-accept").textContent).toBe("Keep them as sessions");
  act(() => button("confirm-accept").click());
  act(() => button("close-guard-stop-sub-sessions").click());
  expect(answers).toEqual([[false, false], [false, true]]);
  act(() => root.unmount());
  host.remove();
});
