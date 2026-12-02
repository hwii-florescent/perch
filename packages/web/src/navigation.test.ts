// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SessionSummary } from "@perch/shared";
import type { Navigation, SessionInfo } from "@perch/sdk";

vi.mock("./ws", () => ({ socket: { send: vi.fn(), connect: vi.fn(), onMessage: vi.fn(() => () => {}), onConnectionChange: vi.fn(() => () => {}) } }));
vi.mock("./keybinds", () => ({ useNestShortcutHints: () => [], shortcutLabel: () => null }));
const { usePerchStore } = await import("./store");
const { useNavigation } = await import("./navigation");
const { moveChat, workspaceTabs } = await import("./workspaceTabs");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (id: string, updatedAt: number) => ({ id: `p-${id}`, hostId: "local", name: id, path: `/${id}`, favorite: false, createdAt: 0, updatedAt });
const workspace = (id: string) => ({ id, projectId: `p-${id}`, hostId: "local", path: `/${id}`, name: id, dirty: false, state: "active" as const, createdAt: 0, updatedAt: 0 });
const session = (id: string, at: string, init: Partial<SessionSummary> = {}) =>
  ({ id, title: id, hostId: "local", workspaceId: at, projectId: `p-${at}`, cwd: `/${at}`, cliProviderId: "claude", createdAt: 1, status: "idle", ...init }) as SessionSummary;
const ids = (list: SessionInfo[]) => list.map((item) => item.id);

function read(): Navigation {
  let seen: Navigation | undefined;
  const root = createRoot(document.createElement("div"));
  const Reader = () => { seen = useNavigation({ sortByAttention: true }); return null; };
  act(() => root.render(createElement(Reader)));
  act(() => root.unmount());
  return seen!;
}

// The native client's `sidebar/navigation.rs` has the same cases.
it("a bot's job is listed with the bot and in no list or order of its Project, until it is an ordinary session again", () => {
  const job = session("job", "b", { parentSessionId: "lead", blocked: true });
  const others = [session("lead", "home", { botName: "Ann" }), session("own", "a"), session("kid", "a", { parentSessionId: "own" })];
  usePerchStore.setState({ connected: true, activeHostId: "local", sessionId: null, workspaceProjects: [project("a", 2), project("b", 1)], workspaces: [workspace("a"), workspace("b")], sessions: [...others, job] });
  const lists = () => {
    const nav = read();
    return { bots: ids(nav.bots!), projects: nav.projects.map((p) => [p.name, ids(p.sessions), ids(p.workspaces[0].sessions), p.top]), needsYou: nav.needsYou, sessions: nav.sessions.length };
  };
  const own = ["own", "kid"];
  expect(lists()).toEqual({ bots: ["lead", "job"], projects: [["a", own, own, "idle"], ["b", [], [], null]], needsYou: 1, sessions: 4 });
  usePerchStore.setState({ sessions: [...others, { ...job, parentSessionId: undefined }] });
  expect(lists()).toEqual({ bots: ["lead"], projects: [["b", ["job"], ["job"], "needs"], ["a", own, own, "idle"]], needsYou: 1, sessions: 4 });
});

it("a move in the sidebar keeps a job it does not list where the strip has it", () => {
  usePerchStore.setState({
    serverInfo: { protocolVersion: 1, capabilities: ["workspace.order.v1"] } as never,
    activeWorkspaceId: "a", sessionId: "one", workspaceOrderByHost: {}, workspaceProjects: [project("a", 1)], workspaces: [workspace("a")],
    sessions: [session("one", "a", { createdAt: 1 }), session("job", "a", { createdAt: 2, parentSessionId: "lead" }), session("two", "a", { createdAt: 3 })],
  });
  moveChat("two", "one", false, ["one", "two"]);
  expect(workspaceTabs(usePerchStore.getState(), []).map((tab) => tab.id)).toEqual(["two", "one", "job"]);
});
