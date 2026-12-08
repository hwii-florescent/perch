// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttentionEvent, SessionSummary } from "@perch/shared";

vi.mock("../ws", () => ({ socket: { send: vi.fn(), connect: vi.fn(), onMessage: vi.fn(() => () => {}), onConnectionChange: vi.fn(() => () => {}) } }));
vi.mock("./NewSessionPopover", () => ({ NewSessionPopover: () => null }));
vi.mock("../keybinds", () => ({ useNestShortcutHints: () => [], shortcutLabel: () => null }));
vi.mock("../closeGuard", () => ({ requestCloseSession: vi.fn() }));
const { usePerchStore } = await import("../store");
const { useAttention } = await import("../attention");
const { WorkspaceOverview, SIDEBAR_SETTINGS_EVENT } = await import("../stock-ui/sidebar/overview");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const storage = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
const project = { id: "p", hostId: "local", name: "Project", path: "/tmp/project", favorite: false, createdAt: 1, updatedAt: 1 };
const workspace = { id: "w", projectId: "p", hostId: "local", path: project.path, name: "main", dirty: false, state: "active" as const, createdAt: 1, updatedAt: 1 };
const chat = (id: string, init: Partial<SessionSummary> = {}) => ({ id, title: `${id} chat`, hostId: "local", workspaceId: "w", projectId: "p", cwd: project.path, cliProviderId: "claude", createdAt: 1, status: "idle", ...init }) as SessionSummary;
const question: AttentionEvent = { id: "e", sessionId: "ask", agentId: "claude", kind: "question", requiresAction: true, certainty: "heuristic", summary: "", occurredAt: 1, count: 1, read: false };

beforeEach(() => {
  storage.clear();
  // The tree is the default view; most of these cover the flat By status view.
  storage.set("perch.sidebar.organize", "status");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  usePerchStore.setState({
    connected: true, activeHostId: "local", hostStates: {}, workspaceProjects: [project], workspaces: [workspace], sessionId: null, activeWorkspaceId: "w",
    worktreeJobs: [], workspaceSnapshotByHost: {}, workspaceOrderByHost: {},
    sessions: [chat("idle"), chat("work", { status: "running" }), chat("ask", { status: "running", blocked: true }), chat("fin", { unseen: true })],
  });
  useAttention.setState({ supported: true, events: [question] });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const get = (id: string) => host.querySelector(`[data-testid="${id}"]`);
const rowsIn = (testId: string) => [...get(testId)!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])')].map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""));
const sectionIds = () => [...host.querySelectorAll('[data-testid^="status-section-title-"]')].map((el) => `${el.getAttribute("data-testid")!.replace("status-section-title-", "")}:${el.querySelector("[aria-label]")!.textContent}`);

it("By status has sections in order, counts, and no empty section", () => {
  act(() => root.render(<WorkspaceOverview />));
  expect(get("workspace-status-view")).not.toBeNull();
  expect(sectionIds()).toEqual(["needs:1", "done:1", "working:1", "idle:1"]);
  act(() => usePerchStore.setState({ sessions: [chat("idle"), chat("work", { status: "running" })] }));
  expect(sectionIds()).toEqual(["working:1", "idle:1"]);
});

it("nests a sub-session under its lead within a section, and leaves one alone when its lead is in another", () => {
  usePerchStore.setState({ sessions: [chat("idle"), chat("other"), chat("kid2", { parentSessionId: "idle" }), chat("kid1", { parentSessionId: "idle" }), chat("ask", { status: "running", blocked: true, parentSessionId: "idle" })] });
  act(() => root.render(<WorkspaceOverview />));
  const idleRows = [...get("status-section-idle")!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close"])')];
  expect(idleRows.map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""))).toEqual(["other", "idle", "kid1", "kid2"]);
  const nested = (id: string) => get(`workspace-session-${id}`)!.parentElement!.hasAttribute("data-sub-session");
  expect([nested("idle"), nested("kid1"), nested("kid2")]).toEqual([false, true, true]);
  // Its lead is Idle but it is waiting on a person: it shows in Needs you, not nested there.
  expect(nested("ask")).toBe(false);
  expect(get("status-section-needs")!.querySelector('[data-testid="workspace-session-ask"]')).not.toBeNull();
});

it("shows the core's reason and certainty on a Needs you row, under its project", () => {
  act(() => root.render(<WorkspaceOverview />));
  expect(get("status-section-needs")!.querySelector('[data-testid="status-row-detail"]')!.textContent).toBe("Waiting for you · Guessed from terminal output");
  expect(get("status-section-needs")!.querySelector('[data-testid="status-project-title"]')!.textContent).toBe("Project");
  expect(get("status-section-idle")!.querySelector('[data-testid="status-row-detail"]')).toBeNull();
});

it("By status keeps each section's chats under their project, in the sidebar's project order, Quickchat last", () => {
  const other = { ...project, id: "q", name: "Other", path: "/tmp/other", updatedAt: 0 };
  const quick = { ...project, id: "s", name: "Quickchat", path: "/tmp", quickchat: true, updatedAt: 5 };
  const ow = { ...workspace, id: "ow", projectId: "q", path: other.path };
  const sw = { ...workspace, id: "sw", projectId: "s", path: quick.path };
  usePerchStore.setState({ workspaceProjects: [quick, other, project], workspaces: [workspace, ow, sw], sessions: [
    chat("q1", { workspaceId: "ow", projectId: "q", cwd: other.path, createdAt: 9 }),
    chat("s1", { workspaceId: "sw", projectId: "s", cwd: quick.path, createdAt: 8 }),
    chat("p1", { createdAt: 1 }),
    chat("p2", { createdAt: 2 }),
  ] });
  act(() => root.render(<WorkspaceOverview />));
  const titles = [...get("status-section-idle")!.querySelectorAll('[data-testid="status-project-title"]')].map((el) => el.textContent);
  expect(titles).toEqual(["Project", "Other", "Quickchat"]);
  expect(rowsIn("status-project-idle-p")).toEqual(["p2", "p1"]);
});

it("By status rows are the harness mark and the name, with no state ring (the section says the state)", () => {
  act(() => root.render(<WorkspaceOverview />));
  const row = get("workspace-session-work")!;
  expect(row.querySelector(".agent-mark")).not.toBeNull();
  expect(host.querySelector('[data-testid="workspace-status-view"] .agent-status-dot')).toBeNull();
  expect(row.querySelector(".agent-mark")!.getAttribute("title")).toBe("claude");
});

it("By status ends with the projects that have no agent chat, each with a + and a way in", () => {
  const other = { ...project, id: "q", name: "Other", path: "/tmp/other", updatedAt: 0 };
  const ow = { ...workspace, id: "ow", projectId: "q", path: other.path };
  const focus = vi.fn();
  usePerchStore.setState({ workspaceProjects: [project, other], workspaces: [workspace, ow], focusWorkspace: focus });
  act(() => root.render(<WorkspaceOverview />));
  expect(get("status-no-sessions-title")!.textContent).toBe("No sessions1");
  expect(get("status-empty-project-p")).toBeNull();
  const row = get("status-empty-project-q")!;
  expect(row.textContent).toBe("Other");
  expect(row.querySelector('[data-testid="workspace-project-new-session-q"]')).not.toBeNull();
  act(() => (row.querySelector("button") as HTMLElement).click());
  expect(focus).toHaveBeenCalledWith("ow");
  // A shell does not count as a chat, and once every project has one the section is gone.
  act(() => usePerchStore.setState({ sessions: [...usePerchStore.getState().sessions, chat("o1", { workspaceId: "ow", projectId: "q", cwd: other.path })] }));
  expect(get("status-no-sessions")).toBeNull();
});

it("a project heading in By status carries a + to start work in it", () => {
  act(() => root.render(<WorkspaceOverview />));
  expect(get("status-project-needs-p")!.querySelector('[data-testid="workspace-project-new-session-p"]')).not.toBeNull();
});

it("lists agents only: a plain terminal stays a tab, one running an agent is listed", () => {
  usePerchStore.setState({ sessions: [chat("agent"), chat("shell", { cliProviderId: "terminal" }), chat("hand", { cliProviderId: "terminal", currentProviderId: "pi" }), chat("gone", { cliProviderId: "claude", currentProviderId: "terminal" })] });
  act(() => root.render(<WorkspaceOverview />));
  expect(rowsIn("status-section-idle")).toEqual(["hand", "agent"]);
  storage.set("perch.sidebar.organize", "project");
  act(() => { root.unmount(); root = createRoot(host); });
  act(() => root.render(<WorkspaceOverview />));
  expect(get("workspace-session-shell")).toBeNull();
  expect(get("workspace-session-agent")).not.toBeNull();
  // Asked for, terminals are listed too, and the choice is kept.
  act(() => get("workspace-organize")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  act(() => (document.querySelector('[data-testid="workspace-show-terminals"]') as HTMLElement).click());
  expect(get("workspace-session-shell")).not.toBeNull();
  expect(storage.get("perch.sidebar.showTerminals")).toBe("1");
});

it("reads its settings again when the host says they changed elsewhere", () => {
  storage.set("perch.sidebar.showTerminals", "0");
  usePerchStore.setState({ sessions: [chat("agent"), chat("shell", { cliProviderId: "terminal" })] });
  act(() => root.render(<WorkspaceOverview />));
  expect(get("workspace-session-shell")).toBeNull();
  storage.set("perch.sidebar.showTerminals", "1");
  expect(get("workspace-session-shell")).toBeNull();
  act(() => { window.dispatchEvent(new Event(SIDEBAR_SETTINGS_EVENT)); });
  expect(get("workspace-session-shell")).not.toBeNull();
  storage.set("perch.sidebar.showTerminals", "0");
  act(() => { window.dispatchEvent(new Event(SIDEBAR_SETTINGS_EVENT)); });
  expect(get("workspace-session-shell")).toBeNull();
  expect(get("workspace-session-agent")).not.toBeNull();
});

it.each(["project", "status", "list"])("%s always lists Quickchat terminals, regardless of Show terminals", (mode) => {
  storage.set("perch.sidebar.organize", mode);
  storage.set("perch.sidebar.showTerminals", "0");
  const quick = { ...project, id: "s", name: "Quickchat", path: "/tmp", quickchat: true };
  const sw = { ...workspace, id: "sw", projectId: "s", path: quick.path };
  usePerchStore.setState({ workspaceProjects: [project, quick], workspaces: [workspace, sw], sessions: [
    chat("project-shell", { cliProviderId: "terminal", createdAt: 1 }),
    chat("project-agent", { createdAt: 2 }),
    chat("quick-shell", { workspaceId: "sw", projectId: "s", cwd: "/tmp", cliProviderId: "terminal", createdAt: 3 }),
    chat("quick-agent", { workspaceId: "sw", projectId: "s", cwd: "/home", createdAt: 4, status: "running" }),
  ] });
  act(() => root.render(<WorkspaceOverview />));
  expect(get("workspace-session-project-shell")).toBeNull();
  expect(get("workspace-session-project-agent")).not.toBeNull();
  expect(get("workspace-session-quick-shell")).not.toBeNull();
  expect(get("workspace-session-quick-agent")).not.toBeNull();
  if (mode === "project") expect(rowsIn("workspace-chats")).toEqual(["quick-shell", "quick-agent"]);
  if (mode === "status") {
    expect(rowsIn("status-project-idle-s")).toEqual(["quick-shell"]);
    expect(rowsIn("status-project-working-s")).toEqual(["quick-agent"]);
    expect(get("workspace-chats")).toBeNull();
  }
  if (mode === "list") {
    expect(rowsIn("workspace-session-list")).toEqual(["quick-agent", "quick-shell", "project-agent"]);
    expect(get("workspace-session-quick-shell")!.textContent).toContain("Quickchat");
    expect(get("workspace-chats")).toBeNull();
  }
  for (const enabled of [true, false]) {
    act(() => get("workspace-organize")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    act(() => (document.querySelector('[data-testid="workspace-show-terminals"]') as HTMLElement).click());
    expect(!!get("workspace-session-project-shell")).toBe(enabled);
    expect(get("workspace-session-quick-shell")).not.toBeNull();
  }
});

it("a bot is in no bulk close: not Close all sessions of a Project, not a selection of rows", () => {
  storage.set("perch.sidebar.organize", "project");
  const closed: string[] = [];
  usePerchStore.setState({
    sessions: [chat("plain"), chat("other"), chat("old", { botName: "Old" }), chat("ann", { projectId: "bots", workspaceId: "home-a", cwd: "/home/.perch/bots/ann", botName: "Ann" })],
    deleteSession: ((id: string) => { closed.push(id); }) as never,
    switchSession: () => {},
  });
  act(() => root.render(<WorkspaceOverview />));
  const click = (id: string, init: MouseEventInit = {}) => act(() => get(`workspace-session-${id}`)!.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init })));
  click("plain", { metaKey: true });
  click("other", { metaKey: true });
  expect(get("workspace-selection-count")!.textContent).toBe("2 selected");
  click("other", { metaKey: true });
  click("ann", { metaKey: true });
  expect(get("workspace-selection-count")).toBeNull();
  act(() => (get("workspace-project-menu-p") as HTMLElement).click());
  act(() => (document.querySelector('[data-testid^="workspace-project-close-all-"]') as HTMLElement).click());
  expect(closed.sort()).toEqual(["other", "plain"]);
});

it("a bot's lead is one row of the Bots group, by name, with its jobs, and its home's Project is listed nowhere", () => {
  storage.set("perch.sidebar.organize", "project");
  // The core sends no Project for the bots' homes: their leads name a Project id the client does not have.
  usePerchStore.setState({ sessions: [
    chat("plain"),
    chat("zed", { projectId: "bots", workspaceId: "home-z", cwd: "/home/.perch/bots/zed", botName: "Zed" }),
    chat("ann", { projectId: "bots", workspaceId: "home-a", cwd: "/home/.perch/bots/ann", botName: "Ann", cliProviderId: "terminal" }),
    chat("job", { parentSessionId: "ann", botName: "Ann" }),
  ] });
  act(() => root.render(<WorkspaceOverview />));
  expect(rowsIn("workspace-bots")).toEqual(["ann", "job", "zed"]);
  expect(get("workspace-session-job")!.parentElement!.hasAttribute("data-sub-session")).toBe(true);
  expect(rowsIn("workspace-overview").filter((id) => id === "job")).toHaveLength(1);
  // Their order is by name and age, so no row of the group is dragged.
  act(() => usePerchStore.setState({ serverInfo: { protocolVersion: 1, capabilities: ["workspace.order.v1"] } as never }));
  expect(get("workspace-bots")!.querySelector("[data-reorder-id]")).toBeNull();
  expect(get("workspace-session-plain")!.closest("[data-reorder-id]")).not.toBeNull();
  act(() => usePerchStore.setState({ serverInfo: null }));
  // The job shown is lit under its bot, not also as its Project, which has no other session.
  const filled = () => [...host.querySelectorAll("[class~='group/ph'][class~='bg-surface-1'], [class~='group/ws'][class~='bg-surface-1']")].length;
  const before = usePerchStore.getState();
  act(() => usePerchStore.setState({ sessions: before.sessions.filter((s) => s.id !== "plain"), activeWorkspaceId: before.workspaces[0]!.id, sessionId: null }));
  expect(filled()).toBe(1);
  act(() => usePerchStore.setState({ sessionId: "job" }));
  expect(filled()).toBe(0);
  act(() => usePerchStore.setState({ sessions: before.sessions, activeWorkspaceId: before.activeWorkspaceId, sessionId: before.sessionId }));
  expect(host.textContent).not.toContain("Bots ·");
  act(() => (get("workspace-bots-collapse") as HTMLElement).click());
  expect(rowsIn("workspace-bots")).toEqual([]);
  // By status, a lead outside every listed Project sits under Bots, not Other.
  act(() => root.unmount());
  storage.set("perch.sidebar.organize", "status");
  root = createRoot(host);
  act(() => root.render(<WorkspaceOverview />));
  expect(rowsIn("status-project-idle-bots")).toEqual(["ann", "zed"]);
});

it("In one list uses plain harness marks and the tree's state badges, with no state claims offline", () => {
  storage.set("perch.sidebar.organize", "list");
  act(() => root.render(<WorkspaceOverview />));
  expect(host.querySelectorAll(".agent-mark")).toHaveLength(4);
  expect(host.querySelector(".agent-status-dot")).toBeNull();
  expect(get("session-state-ask")!.textContent).toBe("Needs you");
  expect(get("session-state-fin")!.textContent).toBe("Done");
  expect(get("session-state-work")!.textContent).toBe("Working");
  expect(get("session-state-idle")).toBeNull();
  expect(get("workspace-session-idle")!.textContent).toContain("Project");
  act(() => usePerchStore.setState({ connected: false }));
  expect(host.querySelector('[data-testid^="session-state-"]')).toBeNull();
  expect(rowsIn("workspace-session-list")).toHaveLength(4);
});

it("opens a chat on click and keeps the chat in view in Done while it is read", () => {
  const switchSession = vi.fn();
  usePerchStore.setState({ switchSession });
  act(() => root.render(<WorkspaceOverview />));
  act(() => get("workspace-session-fin")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(switchSession).toHaveBeenCalledWith("fin");
  // Opening it: now viewing and the core marks it seen, which would drop it to Idle.
  act(() => usePerchStore.setState({ sessionId: "fin" }));
  act(() => usePerchStore.setState({ sessions: usePerchStore.getState().sessions.map((s) => (s.id === "fin" ? { ...s, unseen: false } : s)) }));
  expect(get("status-section-done")!.querySelector('[data-testid="workspace-session-fin"]')).not.toBeNull();
  // Leaving it releases the row.
  act(() => usePerchStore.setState({ sessionId: "idle" }));
  expect(get("status-section-done")).toBeNull();
  expect(get("status-section-idle")!.querySelector('[data-testid="workspace-session-fin"]')).not.toBeNull();
});

it("does not state Working, Idle or Done for a host that is not connected: one last-known section", () => {
  usePerchStore.setState({ connected: false });
  act(() => root.render(<WorkspaceOverview />));
  expect(sectionIds()).toEqual(["offline:4"]);
  expect(get("status-section-title-offline")!.textContent).toContain("Offline: last known");
  expect(get("status-section-title-offline")!.textContent).toContain("Reconnecting…");
  expect(host.querySelector(".agent-status-dot")).toBeNull();
  expect(get("status-section-working")).toBeNull();
});

it("opens on the project tree, and By status is one of the choices", () => {
  storage.delete("perch.sidebar.organize");
  act(() => root.render(<WorkspaceOverview />));
  expect(get("workspace-status-view")).toBeNull();
  expect(get(`workspace-project-p`)).not.toBeNull();
  act(() => get("workspace-organize")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  act(() => (document.querySelector('[data-testid="workspace-organize-status"]') as HTMLElement).click());
  expect(get("workspace-status-view")).not.toBeNull();
  expect(storage.get("perch.sidebar.organize")).toBe("status");
});

describe("project tree", () => {
  const click = (el: Element | null) => act(() => el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const two = () => {
    const other = { ...project, id: "q", name: "Other", path: "/tmp/other", updatedAt: 0 };
    const ow = { ...workspace, id: "ow", projectId: "q", path: other.path };
    usePerchStore.setState({ workspaceProjects: [project, other], workspaces: [workspace, ow], activeWorkspaceId: null,
      sessions: [chat("idle"), chat("z", { workspaceId: "ow", projectId: "q", cwd: other.path, status: "running", blocked: true })] });
  };
  const order = () => [...host.querySelectorAll('[data-testid^="workspace-project-"][data-reorder-id], [data-testid^="workspace-project-"].workspace-project')].map((el) => el.getAttribute("data-testid"));
  beforeEach(() => { storage.delete("perch.sidebar.organize"); });

  it("keeps every session visible in a background workspace, including one that becomes idle", () => {
    usePerchStore.setState({ activeWorkspaceId: null });
    act(() => root.render(<WorkspaceOverview />));
    for (const id of ["idle", "work", "ask", "fin"]) expect(get(`workspace-session-${id}`)).not.toBeNull();
    expect(get("workspace-idle-w")).toBeNull();
    act(() => usePerchStore.setState({ sessions: usePerchStore.getState().sessions.map((s) => s.id === "work" ? { ...s, status: "idle" } : s) }));
    expect(get("workspace-session-work")).not.toBeNull();
    expect(get("session-state-work")).toBeNull();
  });

  it("says Needs you, Done and Working in visible words at the end of a row, nothing for Idle, with no state ring", () => {
    act(() => root.render(<WorkspaceOverview />));
    expect(get("session-state-ask")!.textContent).toBe("Needs you");
    expect(get("session-state-ask")!.getAttribute("data-state")).toBe("needs");
    expect(get("session-state-fin")!.textContent).toBe("Done");
    expect(get("session-state-work")!.getAttribute("data-state")).toBe("working");
    expect(get("session-state-work")!.textContent).toBe("Working");
    expect(get("session-state-work")!.className).toContain("text-[11px]");
    expect(get("session-state-idle")).toBeNull();
    expect(host.querySelector(".agent-status-dot")).toBeNull();
    // A host that is not reachable states nothing.
    act(() => usePerchStore.setState({ connected: false }));
    expect(host.querySelector('[data-testid^="session-state-"]')).toBeNull();
  });

  it("the open workspace lists all of its chats", () => {
    act(() => root.render(<WorkspaceOverview />));
    expect(get("workspace-session-idle")).not.toBeNull();
    expect(get("workspace-idle-w")).toBeNull();
  });

  it.each(["needs", "working"])("a folded project says %s in visible words", (section) => {
    storage.set("perch.sidebar.collapsedProjects", JSON.stringify(["p"]));
    usePerchStore.setState({ activeWorkspaceId: null });
    if (section === "working") {
      usePerchStore.setState({ sessions: [chat("work", { status: "running" })] });
      useAttention.setState({ events: [] });
    }
    act(() => root.render(<WorkspaceOverview />));
    expect(get("workspace-session-work")).toBeNull();
    expect(get("project-rollup-p")!.getAttribute("data-section")).toBe(section);
    expect(get("project-rollup-p")!.textContent).toBe(section === "needs" ? "Needs you" : "Working");
  });

  it("the header counts the chats that need you, and is absent when none do", () => {
    act(() => root.render(<WorkspaceOverview />));
    expect(get("workspace-needs-you")!.textContent).toBe("1 needs you");
    act(() => usePerchStore.setState({ sessions: [chat("idle")] }));
    act(() => useAttention.setState({ events: [] }));
    expect(get("workspace-needs-you")).toBeNull();
  });

  it("sorts by attention on request, keeping favourites first, and then has no drag", () => {
    two();
    usePerchStore.setState({ serverInfo: { protocolVersion: 1, capabilities: ["workspace.order.v1"] } as never });
    act(() => root.render(<WorkspaceOverview />));
    expect(order()).toEqual(["workspace-project-p", "workspace-project-q"]);
    expect(host.querySelector("[data-reorder-id]")).not.toBeNull();
    act(() => root.unmount());
    storage.set("perch.sidebar.sort", "attention");
    root = createRoot(host);
    act(() => root.render(<WorkspaceOverview />));
    expect(order()).toEqual(["workspace-project-q", "workspace-project-p"]);
    expect(host.querySelector("[data-reorder-id]")).toBeNull();
  });

  it("ignores the retired active-only preference and offers no idle-hiding control", () => {
    two();
    storage.set("perch.sidebar.activeOnly", "1");
    act(() => root.render(<WorkspaceOverview />));
    expect(get("workspace-project-p")).not.toBeNull();
    expect(get("workspace-session-idle")).not.toBeNull();
    expect(get("workspace-project-q")).not.toBeNull();
    click(get("workspace-organize"));
    expect(document.querySelector('[data-testid="workspace-active-only"]')).toBeNull();
  });
});

describe("reordering", () => {
  const setOrder = vi.fn();
  const rowIds = (section: string) => [...get(section)!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])')].map((el) => el.getAttribute("data-session") ?? el.getAttribute("data-testid")!.replace("workspace-session-", ""));
  const menuOf = (testId: string) => act(() => get(testId)!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  beforeEach(() => {
    setOrder.mockClear();
    usePerchStore.setState({ sessions: [chat("a", { createdAt: 1 }), chat("b", { createdAt: 2 }), chat("c", { createdAt: 3 })], serverInfo: { protocolVersion: 1, capabilities: ["workspace.order.v1"] } as never, setWorkspaceOrder: setOrder });
    useAttention.setState({ supported: true, events: [] });
  });

  it("By status lists chats newest-first but writes strip order, so a first Move changes only the moved chat", () => {
    act(() => root.render(<WorkspaceOverview />));
    expect(rowIds("status-section-idle")).toEqual(["c", "b", "a"]);
    menuOf("workspace-session-c");
    act(() => (document.querySelector('[data-testid="workspace-session-move-down-c"]') as HTMLElement).click());
    expect(setOrder).toHaveBeenCalledWith("local", { sessions: ["a", "c", "b"] });
  });

  it("By status puts a chat the core has not listed yet on top", () => {
    usePerchStore.setState({ sessions: [chat("a", { createdAt: 1 }), chat("b", { createdAt: 2 }), chat("d", { createdAt: 4 })], workspaceOrderByHost: { local: { projects: [], sessions: ["a", "b"] } } });
    act(() => root.render(<WorkspaceOverview />));
    expect(rowIds("status-section-idle")).toEqual(["d", "b", "a"]);
  });

  it("In one list is chronological, ignores the core's order, and has no drag or Move", () => {
    storage.set("perch.sidebar.organize", "list");
    usePerchStore.setState({ workspaceOrderByHost: { local: { projects: [], sessions: ["a", "b", "c"] } } });
    act(() => root.render(<WorkspaceOverview />));
    const ids = [...get("workspace-session-list")!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])')].map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""));
    expect(ids).toEqual(["c", "b", "a"]);
    expect(get("workspace-session-list")!.querySelector('[draggable="true"]')).toBeNull();
    menuOf("workspace-session-b");
    expect(document.querySelector('[data-testid^="workspace-session-move-"]')).toBeNull();
  });

  it("Quickchat lists the strip's order, as a project does: a lead's sub-sessions follow it oldest first", () => {
    const quick = { ...project, id: "s", name: "Quickchat", path: "/tmp", quickchat: true };
    const sw = { ...workspace, id: "sw", projectId: "s", path: quick.path };
    const qc = (id: string, createdAt: number, parentSessionId?: string) => chat(id, { createdAt, workspaceId: "sw", projectId: "s", cwd: quick.path, parentSessionId });
    storage.set("perch.sidebar.organize", "project");
    usePerchStore.setState({ workspaceProjects: [quick], workspaces: [sw], activeWorkspaceId: "sw", sessions: [qc("a", 1), qc("b", 2), qc("c", 3), qc("a1", 4, "a"), qc("a2", 5, "a")] });
    act(() => root.render(<WorkspaceOverview />));
    const ids = () => [...get("workspace-chats")!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])')].map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""));
    // The strip's order (`useWorkspaceTabs`): oldest first, each sub-session right after its lead.
    expect(ids()).toEqual(["a", "a1", "a2", "b", "c"]);
    // Move b down on screen (past c): written as shown, with nothing mirrored.
    menuOf("workspace-session-b");
    act(() => (document.querySelector('[data-testid="workspace-session-move-down-b"]') as HTMLElement).click());
    const written = (setOrder.mock.calls.at(-1)![1] as { sessions: string[] }).sessions;
    expect(written.indexOf("a")).toBeLessThan(written.indexOf("c"));
    expect(written.indexOf("c")).toBeLessThan(written.indexOf("b"));
  });

  it("a project Move keeps the positions of projects this viewer does not list", () => {
    storage.set("perch.sidebar.organize", "project");
    usePerchStore.setState({
      workspaceProjects: [project, { ...project, id: "q", name: "Other", path: "/tmp/other", updatedAt: 0 }],
      workspaceOrderByHost: { local: { projects: ["p", "archived", "q"], sessions: [] } },
    });
    act(() => root.render(<WorkspaceOverview />));
    act(() => (get("workspace-project-menu-p") as HTMLElement).click());
    act(() => (document.querySelector('[data-testid="workspace-project-move-down-p"]') as HTMLElement).click());
    expect(setOrder).toHaveBeenCalledWith("local", { projects: ["q", "archived", "p"] });
  });
});

it("lists chats in the core's order inside a section", () => {
  usePerchStore.setState({ sessions: [chat("a"), chat("b"), chat("c")], workspaceOrderByHost: { local: { projects: [], sessions: ["c", "a", "b"] } } });
  act(() => root.render(<WorkspaceOverview />));
  const ids = [...get("status-section-idle")!.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])')].map((el) => el.getAttribute("data-session"));
  expect(ids).toEqual(["b", "a", "c"]); // the core's order, mirrored: newest first on screen
});

it("a sub-session running in its own checkout nests under its lead in the tree, with no worktree mark", () => {
  storage.set("perch.sidebar.organize", "tree");
  const checkout = { ...workspace, id: "wt", path: "/tmp/wt/review", name: "review", branch: "review-shared-tabs", parentWorkspaceId: "w", hidden: true };
  const other = { ...workspace, id: "w2", path: "/tmp/other", name: "other", branch: "other" };
  usePerchStore.setState({
    workspaces: [workspace, checkout, other],
    sessions: [chat("lead"), chat("term"), chat("kid", { parentSessionId: "lead", cwd: checkout.path }), chat("plain", { parentSessionId: "lead" })],
  });
  act(() => root.render(<WorkspaceOverview />));
  const rows = [...host.querySelectorAll('[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close"])')].map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""));
  expect(rows.indexOf("kid")).toBe(rows.indexOf("lead") + 1);
  expect(rows.indexOf("plain")).toBe(rows.indexOf("lead") + 2);
  expect(get("workspace-session-kid")!.parentElement!.hasAttribute("data-sub-session")).toBe(true);
  expect(get("workspace-session-kid")!.textContent).not.toContain("review-shared-tabs");
});

it("the status bar shows the focused tab's own folder and follows a tab switch", async () => {
  const { useStatusLine } = await import("../sdk");
  const checkout = { ...workspace, id: "wt", path: "/tmp/wt/review", name: "review", branch: "review-shared-tabs", hidden: true };
  let line: ReturnType<typeof useStatusLine> | undefined;
  const Probe = () => { line = useStatusLine(); return null; };
  usePerchStore.setState({
    workspaces: [{ ...workspace, branch: "main" }, checkout],
    sessions: [chat("lead"), chat("kid", { parentSessionId: "lead", cwd: checkout.path })],
    // The connection's last `status.update` was about the sub-session, opened earlier.
    status: { cwd: checkout.path, branch: "review-shared-tabs" },
    sessionId: "lead",
  });
  act(() => root.render(<Probe />));
  expect([line?.cwd, line?.branch]).toEqual([project.path, "main"]);
  act(() => usePerchStore.setState({ sessionId: "kid" }));
  expect([line?.cwd, line?.branch]).toEqual([checkout.path, "review-shared-tabs"]);
  act(() => usePerchStore.setState({ sessionId: "lead" }));
  expect([line?.cwd, line?.branch]).toEqual([project.path, "main"]);
});

/** The left padding the classes in play give an element on a desktop width, summed up to the root: `min-[701px]:`
 * classes win over the phone's. jsdom has no layout, so the stock screen's own padding classes are what it can read. */
function leftInset(el: Element | null, root: Element): number {
  let total = 0;
  for (; el && el !== root; el = el.parentElement) {
    const classes = (el.getAttribute("class") ?? "").split(/\s+/);
    const find = (desktop: boolean) => classes.find((c) => (desktop ? c.startsWith(DESKTOP) : !c.includes(":")) && /(^|:)p[lx]-/.test(c))?.replace(DESKTOP, "");
    const amount = (find(true) ?? find(false))?.match(/^p[lx]-(?:\[([\d.]+)(px|rem)\]|(\d+))$/);
    if (amount) total += amount[3] ? Number(amount[3]) * 4 : Number(amount[1]) * (amount[2] === "rem" ? 16 : 1);
  }
  return total;
}
const DESKTOP = "min-[701px]:";

it("the Quickchat header starts exactly where the Projects header does", () => {
  storage.set("perch.sidebar.organize", "project");
  const quick = { ...project, id: "s", name: "Quickchat", path: "/tmp", quickchat: true };
  const sw = { ...workspace, id: "sw", projectId: "s", path: quick.path };
  usePerchStore.setState({ workspaceProjects: [project, quick], workspaces: [workspace, sw], sessions: [chat("quick-agent", { workspaceId: "sw", projectId: "s", cwd: "/tmp" })] });
  act(() => root.render(<WorkspaceOverview />));
  const overview = get("workspace-overview")!;
  const projects = [...overview.querySelectorAll("span")].find((el) => el.textContent === "Projects")!;
  expect(leftInset(get("workspace-chats-collapse"), overview)).toBe(leftInset(projects, overview));
});
