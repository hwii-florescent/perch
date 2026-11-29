// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

/** The core, as far as Run and project.create go: it answers a question with what it will run, and a confirmation with
 * the started session. `project.create`'s frames come from each test. */
const core = vi.hoisted(() => {
  const sent: Record<string, unknown>[] = [];
  const handlers = new Set<(m: unknown) => void>();
  const deliver = (message: Record<string, unknown>) => { for (const fn of [...handlers]) fn(message); };
  const socket = {
    connected: true,
    send: (frame: Record<string, unknown>) => {
      sent.push(frame);
      const { type, requestId, workspaceId, folder, command, argv } = frame as Record<string, string>;
      if (type === "workspace.run.ask") queueMicrotask(() => deliver({ type: "workspace.run.asked", requestId, hostId: "local", workspaceId, folder: folder ?? `/at/${workspaceId}`, command, argv }));
      if (type === "workspace.run") queueMicrotask(() => deliver({ type: "workspace.run.started", requestId, sessionId: `run-${requestId}` }));
    },
    onMessage: (fn: (m: unknown) => void) => { handlers.add(fn); return () => handlers.delete(fn); },
    onConnectionChange: () => () => {},
  };
  return { sent, deliver, socket };
});
// Any other socket call the store makes is a no-op that returns a no-op unsubscribe.
vi.mock("./ws", () => ({ socket: new Proxy(core.socket as Record<string | symbol, unknown>, { get: (socket, key) => (key in socket ? socket[key] : () => () => {}) }) }));
const { useRunAsk } = await import("./runs");
const { usePerchStore } = await import("./store");
const { TYPED_COMMANDS, logInHere } = await import("./modCommands");
const of = (type: string) => core.sent.filter((frame) => frame.type === type);
const waiting = async () => { await vi.waitFor(() => expect(useRunAsk.getState().queue).toHaveLength(1)); return useRunAsk.getState().queue[0]!; };
beforeEach(() => {
  core.sent.length = 0;
  usePerchStore.setState({ connected: true, serverInfo: { capabilities: ["workspace.run.v2"] } as never, activeHostId: "local", toasts: [] });
});

it("project.new asks about the folder before it adds anything, then runs in the workspace the core made for it", async () => {
  const create = vi.fn((_folder: string, _name?: string, _host?: string) => `add-${create.mock.calls.length}`);
  usePerchStore.setState({ createWorkspaceProject: create as never, workspaces: [] });
  const run = (args: object) => TYPED_COMMANDS["project.new"]!.run({ folder: "/p", ...args });
  expect(() => run({ argv: [] })).toThrow(/argv is a list of strings/);
  expect(() => run({ argv: ["ok", 3] })).toThrow(/argv is a list of strings/);
  expect(core.sent).toEqual([]);

  // Installing a mod is not intent to run a program: asked first, about the folder as the core resolves it.
  run({ argv: ["claude"], task: "hi" });
  (await waiting()).answer(false);
  await new Promise((wait) => setTimeout(wait, 10));
  expect(of("workspace.run.ask")).toMatchObject([{ folder: "/p", argv: ["claude", "hi"] }]);
  expect(create).not.toHaveBeenCalled();

  // Confirmed: the project is added, and the run goes to the workspace the core's answer to that add names, in
  // whichever order its frames come, never another project added meanwhile or a pinned worktree listed first.
  for (const workspaceFirst of [true, false]) {
    core.sent.length = 0;
    run({ argv: ["claude"], task: "hi" });
    const question = await waiting();
    question.answer(true);
    await vi.waitFor(() => expect(create).toHaveBeenLastCalledWith("/p", undefined, "local"));
    const requestId = create.mock.results.at(-1)!.value as string;
    usePerchStore.setState({ workspaces: [
      { id: "ws-pinned", projectId: "p-new", hostId: "local", path: "/p-worktrees/pinned", state: "active" },
      { id: "ws-new", projectId: "p-new", hostId: "local", path: "/p", state: "active" },
    ] as never });
    core.deliver({ type: "project.updated", project: { id: "p-other", hostId: "local", path: "/q" } });
    core.deliver({ type: "workspace.updated", requestId: "someone-else", workspace: { id: "ws-pinned", projectId: "p-new" } });
    const project = { type: "project.updated", requestId, project: { id: "p-new", hostId: "local", path: "/p" } };
    const workspace = { type: "workspace.updated", requestId, workspace: { id: "ws-new", projectId: "p-new", hostId: "local", path: "/p" } };
    for (const frame of workspaceFirst ? [workspace, project] : [project, workspace]) core.deliver(frame);
    await vi.waitFor(() => expect(of("workspace.run")).toHaveLength(1));
    expect(of("workspace.run")[0]).toMatchObject({ requestId: question.requestId, workspaceId: "ws-new", argv: ["claude", "hi"] });
  }

  // The core's snapshot names what it created: it alone completes the add, as a relayed snapshot may come before the
  // rows (the hub ends the request on it and passes later rows on uncorrelated).
  core.sent.length = 0;
  run({ argv: ["claude"], task: "hi" });
  const relayed = await waiting();
  relayed.answer(true);
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(3));
  core.deliver({ type: "workspace.snapshot", requestId: create.mock.results.at(-1)!.value, hostId: "local",
    projects: [{ id: "p-new", hostId: "local", path: "/p" }], workspaces: [{ id: "ws-new", projectId: "p-new", hostId: "local", path: "/p", state: "active" }],
    createdProjectId: "p-new", createdWorkspaceId: "ws-new" });
  core.deliver({ type: "workspace.updated", workspace: { id: "ws-pinned", projectId: "p-new" } });
  await vi.waitFor(() => expect(of("workspace.run")).toHaveLength(1));
  expect(of("workspace.run")[0]).toMatchObject({ requestId: relayed.requestId, workspaceId: "ws-new" });

  // A failed add runs nothing and says so.
  core.sent.length = 0;
  run({ argv: ["claude"] });
  (await waiting()).answer(true);
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(4));
  core.deliver({ type: "error", requestId: create.mock.results.at(-1)!.value, message: "no such folder" });
  await vi.waitFor(() => expect(usePerchStore.getState().toasts.map((t) => t.title)).toEqual(["no such folder: /p was not added."]));
  expect(of("workspace.run")).toEqual([]);

  // A refused add is an error to the caller, not a silent no-op.
  create.mockReturnValueOnce(null as never);
  usePerchStore.setState({ toasts: [] });
  run({});
  await vi.waitFor(() => expect(usePerchStore.getState().toasts.map((t) => t.title)).toEqual(["Cannot add /p as a project."]));
});

it("tab.new with argv runs its program, as data, only after the person confirms; a newer request waits its turn", async () => {
  usePerchStore.setState({ activeWorkspaceId: "w1", workspaces: [{ id: "w1", hostId: "local", path: "/w1" }] as never });
  TYPED_COMMANDS["tab.new"]!.run({ argv: ["sh", "-c", "touch x"] });
  (await waiting()).answer(false);
  await new Promise((wait) => setTimeout(wait, 10));
  expect(of("workspace.run.ask")).toMatchObject([{ workspaceId: "w1", argv: ["sh", "-c", "touch x"] }]);
  expect(of("workspace.run")).toEqual([]);

  TYPED_COMMANDS["tab.new"]!.run({ argv: ["sh", "-c", "touch x"] });
  const first = await waiting();
  TYPED_COMMANDS["tab.new"]!.run({ argv: ["printf", "two"] });
  await vi.waitFor(() => expect(useRunAsk.getState().queue).toHaveLength(2));
  expect(useRunAsk.getState().queue[0]).toBe(first);
  first.answer(true);
  await vi.waitFor(() => expect(of("workspace.run")).toHaveLength(1));
  expect(of("workspace.run")[0]).toMatchObject({ requestId: first.requestId, argv: ["sh", "-c", "touch x"] });
  useRunAsk.getState().queue[0]!.answer(false);
  await new Promise((wait) => setTimeout(wait, 10));
  expect(of("workspace.run")).toHaveLength(1);
});

it("Settings' Log in runs ssh on this computer, not on a focused remote, and says so when there is no local project", async () => {
  usePerchStore.setState({ activeWorkspaceId: "r1", workspaces: [
    { id: "r1", hostId: "box", path: "/srv", state: "active" },
    { id: "l1", hostId: "local", path: "/Users/me/app", state: "active" },
  ] as never });
  logInHere(["ssh", "box", "exit"]);
  const question = await waiting();
  expect(question).toMatchObject({ host: "This computer", workspaceId: "l1", argv: ["ssh", "box", "exit"] });
  question.answer(true);
  await vi.waitFor(() => expect(of("workspace.run")).toMatchObject([{ workspaceId: "l1", argv: ["ssh", "box", "exit"] }]));

  usePerchStore.setState({ activeWorkspaceId: null, workspaces: [{ id: "r1", hostId: "box", path: "/srv", state: "active" }] as never });
  logInHere(["ssh", "box", "exit"]);
  await vi.waitFor(() => expect(usePerchStore.getState().toasts.map((t) => t.title)).toEqual(["Log in runs ssh in a terminal on this computer: add a project on this computer first."]));
  expect(useRunAsk.getState().queue).toEqual([]);
  expect(of("workspace.run")).toHaveLength(1);
});

it("terminal.show and keep go to the session; peek shows it over the app without going there; park puts the peek away", async () => {
  const { usePerchStore } = await import("./store");
  const { TYPED_COMMANDS } = await import("./modCommands");
  const open = vi.fn();
  usePerchStore.setState({ switchSession: open as never, sessions: [{ id: "s1" }, { id: "s2" }] as never });
  const peek = () => document.querySelectorAll("[data-testid=mod-api-overlay-terminal-peek]");
  const run = (name: string, args: object) => TYPED_COMMANDS[name]!.run(args);

  run("terminal.show", { id: "s1" });
  expect(open.mock.calls).toEqual([["s1"]]);

  // Peek: an overlay of the session's own view; focus and the shown session do not move.
  run("terminal.peek", { terminal: "s2" });
  expect(peek()).toHaveLength(1);
  expect(open).toHaveBeenCalledTimes(1);
  run("terminal.peek", { terminal: "s2" }); // again: closes it
  expect(peek()).toHaveLength(0);

  // Park puts a peek away and nothing else; with no peek it says so instead of pretending.
  run("terminal.peek", { id: "s2" });
  run("terminal.park", { id: "s2" });
  expect(peek()).toHaveLength(0);
  expect(() => run("terminal.unkeep", { id: "s2" })).toThrow(/no peek to put away/);

  // Keep adopts it: the peek closes and its tab is shown.
  run("terminal.peek", { id: "s2" });
  run("terminal.keep", { id: "s2" });
  expect(peek()).toHaveLength(0);
  expect(open.mock.calls).toEqual([["s1"], ["s2"]]);

  // Only sessions this page knows; nothing is started for another id.
  for (const name of ["terminal.peek", "terminal.keep", "terminal.park"]) expect(() => run(name, { id: "nope" })).toThrow(/no session nope/);
  expect(open).toHaveBeenCalledTimes(2);
});

it("terminal.order keeps an order on this device that agents() and the terminal records report", async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  const { usePerchStore } = await import("./store");
  const { TYPED_COMMANDS } = await import("./modCommands");
  const { inAgentOrder, terminalRecords } = await import("./modApp");
  usePerchStore.setState({ sessions: [{ id: "a", cliProviderId: "claude" }, { id: "b", cliProviderId: "claude" }, { id: "c", cliProviderId: "terminal" }] as never });
  expect(() => TYPED_COMMANDS["terminal.order"]!.run({ ids: "b" })).toThrow(/list of session ids/);
  expect(() => TYPED_COMMANDS["terminal.order"]!.run({ ids: ["b", 3] })).toThrow(/list of session ids/);
  TYPED_COMMANDS["terminal.order"]!.run({ ids: ["c", "b", "b"] });
  expect(JSON.parse(kept.get("perch.terminalOrder")!)).toEqual(["c", "b"]);
  expect(inAgentOrder([{ id: "a" }, { id: "b" }, { id: "c" }]).map((s) => s.id)).toEqual(["c", "b", "a"]);
  expect(Object.fromEntries(terminalRecords().map((r) => [r.sessionId, r.order]))).toEqual({ a: null, b: 1, c: 0 });
  TYPED_COMMANDS["terminal.order"]!.run({ ids: [] });
  expect(inAgentOrder([{ id: "a" }, { id: "b" }]).map((s) => s.id)).toEqual(["a", "b"]);
  vi.unstubAllGlobals();
});

it("terminal.pin pins a listed session that is not on screen", async () => {
  const { usePerchStore } = await import("./store");
  const { TYPED_COMMANDS } = await import("./modCommands");
  const { isPinned } = await import("./pinnedTerminals");
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  usePerchStore.setState({ sessions: [{ id: "s-off" }] as never });
  // Nothing is on screen, so only the listed id can work.
  expect(() => TYPED_COMMANDS["terminal.pin"]!.run({ terminal: "unknown" })).toThrow(/not on screen/);
  expect(() => TYPED_COMMANDS["terminal.pin"]!.run({ terminal: "s-off", pinned: "yes" })).toThrow(/true or false/);
  expect(isPinned("s-off")).toBe(false);
  TYPED_COMMANDS["terminal.pin"]!.run({ terminal: "s-off" });
  expect(isPinned("s-off")).toBe(true);
  TYPED_COMMANDS["terminal.pin"]!.run({ terminal: "s-off" });
  expect(isPinned("s-off")).toBe(false);
});

it("project.select, next, prev and close follow the sidebar order and ask before ending a project", async () => {
  const { usePerchStore } = await import("./store");
  const { TYPED_COMMANDS } = await import("./modCommands");
  const focus = vi.fn();
  const remove = vi.fn();
  const mine = (id: string) => ({ id, hostId: "local", path: `/${id}`, name: id });
  usePerchStore.setState({
    activeHostId: "local",
    activeProjectId: "b",
    workspaceProjects: [mine("a"), mine("b"), mine("c"), { ...mine("z"), hostId: "other" }] as never,
    workspaceOrderByHost: { local: { projects: ["c", "a", "b"], sessions: [] } },
    focusWorkspaceProject: focus as never,
    removeWorkspaceProject: remove as never,
  });
  const run = (name: string, args: object = {}) => TYPED_COMMANDS[name]!.run(args);
  // Sidebar order is c, a, b; b is shown, so next wraps to c and prev is a.
  run("project.next");
  run("project.prev");
  run("project.select", { index: 1 });
  run("project.select", { id: "b" });
  expect(focus.mock.calls.map(([id]) => id)).toEqual(["c", "a", "c", "b"]);
  expect(() => run("project.select", { index: 9 })).toThrow(/no project 9/);
  expect(() => run("project.select")).toThrow(/needs/);
  expect(() => run("project.close", { id: "a" })).toThrow(/confirmed: true/);
  expect(() => run("project.close", { id: "nope", confirmed: true })).toThrow(/no project nope/);
  expect(remove).not.toHaveBeenCalled();
  run("project.close", { id: "a", confirmed: true });
  expect(remove).toHaveBeenCalledWith("a");
  expect(() => run("terminal.open", { place: "up" })).toThrow(/"tab", "right" or "down"/);
});

it("navigation commands act on the row they name and refuse a missing or wrong target", async () => {
  const { usePerchStore } = await import("./store");
  const { TYPED_COMMANDS } = await import("./modCommands");
  const setOrder = vi.fn();
  const upsert = vi.fn();
  const pin = vi.fn();
  const dismiss = vi.fn();
  const worktreeMenu = vi.fn();
  const mine = (id: string) => ({ id, hostId: "local", path: `/${id}`, name: id, favorite: false, updatedAt: 1 });
  usePerchStore.setState({
    activeHostId: "local",
    workspaceProjects: [mine("a"), mine("b"), { ...mine("c"), repoPath: "/c" }] as never,
    workspaceOrderByHost: { local: { projects: ["c", "a", "b"], sessions: [] } },
    workspaces: [{ id: "main", projectId: "c", path: "/c", state: "active" }, { id: "wt", projectId: "c", path: "/c-wt", branch: "feature", parentWorkspaceId: "main", state: "active" }] as never,
    worktreeJobs: [{ jobId: "job-1" }] as never,
    hosts: [{ id: "box", name: "box", enabled: true }] as never,
    sessions: [],
    setWorkspaceOrder: setOrder as never,
    upsertHost: upsert as never,
    pinWorkspace: pin as never,
    dismissWorktreeJob: dismiss as never,
    requestWorktreeMenu: worktreeMenu as never,
  });
  const run = (name: string, args: object = {}) => TYPED_COMMANDS[name]!.run(args);
  // b moves before c in the core's order c, a, b.
  run("project.move", { id: "b", target: "c", after: false });
  expect(setOrder).toHaveBeenCalledWith("local", { projects: ["b", "c", "a"] });
  expect(() => run("project.move", { id: "b", target: "nope" })).toThrow(/no project nope/);
  run("workspace.pin", { id: "wt", pinned: true });
  expect(pin).toHaveBeenCalledWith("wt", true);
  expect(() => run("workspace.pin", { id: "gone", pinned: true })).toThrow(/no workspace gone/);
  // Only a linked worktree of a git project goes through its worktree menu's guarded delete.
  expect(() => run("worktree.remove", { id: "main" })).toThrow(/linked worktree/);
  run("worktree.remove", { id: "wt" });
  expect(worktreeMenu).toHaveBeenCalledWith("local:/c", { path: "/c-wt", branch: "feature" });
  expect(() => run("worktree.dismiss", { id: "job-9" })).toThrow(/no worktree job job-9/);
  run("worktree.dismiss", { id: "job-1" });
  expect(dismiss).toHaveBeenCalledWith("job-1");
  run("host.enable", { id: "box", enabled: false });
  expect(upsert).toHaveBeenCalledWith({ id: "box", name: "box", enabled: false });
  expect(() => run("host.enable", { id: "local", enabled: false })).toThrow(/cannot be turned off/);
  expect(() => run("host.select", { id: "elsewhere" })).toThrow(/no host elsewhere/);
  expect(() => run("session.open", {})).toThrow(/needs/);
  expect(() => run("session.request_close", { id: "ghost" })).toThrow(/no session ghost/);
  expect(() => run("session.move", { id: "ghost", target: "x", siblings: [] })).toThrow(/no session ghost/);
  expect(() => run("folder.select", {})).toThrow(/cwd/);
});

it("tab and pane commands act on the tab they name, shown or not, through the owners' own paths", async () => {
  const closeSession = vi.fn();
  vi.doMock("./closeGuard", () => ({ requestCloseSession: closeSession }));
  const file = { workspaceId: "w", path: "a.ts", preview: true };
  vi.doMock("./workspaceTabs", async (actual) => ({
    ...(await actual<typeof import("./workspaceTabs")>()),
    currentTabs: () => ({ activeId: "shown", tabs: [{ id: "shown", kind: "session", session: { id: "shown" } }, { id: "bg", kind: "session", session: { id: "bg" } }, { id: "w\na.ts", kind: "resource", tab: file }] }),
  }));
  vi.resetModules();
  const { usePerchStore } = await import("./store");
  const { useFileTabs } = await import("./fileTabs");
  const { useSplitSets } = await import("./splitSets");
  const { TYPED_COMMANDS } = await import("./modCommands");
  usePerchStore.setState({ sessions: [{ id: "shown" }, { id: "bg" }] as never });
  useFileTabs.setState({ tabs: [file], active: null });
  const run = (id: string, args: object) => TYPED_COMMANDS[id]!.run(args);

  // A background session closes through the close guard (its owner decides), the shown one is untouched.
  run("tab.close", { id: "bg" });
  expect(closeSession).toHaveBeenCalledWith("bg");
  expect(closeSession).toHaveBeenCalledTimes(1);
  run("pane.close", { id: "bg" });
  expect(closeSession).toHaveBeenCalledTimes(2);
  // A previewed file is kept, then closed by its id.
  run("tab.pin", { id: "w\na.ts" });
  expect(useFileTabs.getState().tabs[0]?.preview).toBeFalsy();
  run("tab.menu", { id: "bg", x: 10, y: 20 });
  expect(useSplitSets.getState().menu).toEqual({ id: "bg", x: 10, y: 20 });
  expect(() => run("tab.menu", { id: "bg" })).toThrow(/needs \{id, x, y\}/);
  run("tab.close", { id: "w\na.ts" });
  expect(useFileTabs.getState().tabs).toEqual([]);
  // A tab that is not in the strip is an error, never another tab.
  expect(() => run("tab.close", { id: "gone" })).toThrow(/No tab gone/);
  expect(() => run("pane.unsplit", { id: "gone" })).toThrow(/No tab gone/);
  expect(closeSession).toHaveBeenCalledTimes(2);
  vi.doUnmock("./closeGuard");
  vi.doUnmock("./workspaceTabs");
});
