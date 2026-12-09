// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import type { SessionSummary } from "@perch/shared";
import type { Navigation, SavedBotInfo } from "@perch/sdk";

// The native window's list of saved bots, and what the screen asks the host to do.
const given = vi.hoisted(() => ({ nav: {} as Partial<Navigation>, ran: [] as unknown[] }));
vi.mock("../../ws", () => ({ socket: { send: vi.fn(), connect: vi.fn(), onMessage: vi.fn(() => () => {}), onConnectionChange: vi.fn(() => () => {}) } }));
vi.mock("../../keybinds", () => ({ useNestShortcutHints: () => [], shortcutLabel: () => null }));
vi.mock("../../navigation", async (original) => {
  const real = await original<typeof import("../../navigation")>();
  return { ...real, useNavigation: (options: object) => ({ ...real.useNavigation(options), ...given.nav }) };
});
vi.mock("../../modApp", async (original) => ({ ...(await original<object>()), runCommand: (...call: unknown[]) => { given.ran.push(call); return true; } }));
vi.mock("../../modCommands", async (original) => ({ ...(await original<object>()), TYPED_COMMANDS: {} }));
const { usePerchStore } = await import("../../store");
const { useAttention } = await import("../../attention");
const { WorkspaceOverview } = await import("./overview");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const storage = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });

const project = (id: string, over = {}) => ({ id, hostId: "local", name: id, path: `/${id}`, favorite: false, createdAt: 1, updatedAt: 1, ...over });
const session = (id: string, over: Partial<SessionSummary> = {}) =>
  ({ id, title: `${id} chat`, hostId: "local", workspaceId: "w", projectId: "work", cwd: "/work", cliProviderId: "claude", createdAt: 1, status: "idle", ...over }) as SessionSummary;
const lead = (id: string, over: Partial<SessionSummary> = {}) => session(id, { projectId: "bots", workspaceId: `home-${id}`, cwd: `/bots/${id}`, botName: id, ...over });
const quick = { projectId: "chats", workspaceId: "cw", cwd: "/chats" };
const bot = (name: string, over: Partial<SavedBotInfo> = {}): SavedBotInfo => ({ id: `b-${name}`, name, state: "running", sessionId: name, subSessions: 0, ...over });

function mount(compact = false) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = () => act(() => root.render(<WorkspaceOverview compact={compact} />));
  render();
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string, keys: MouseEventInit = {}) => act(() => void q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true, ...keys })));
  const menu = (id: string) => {
    click(`session-menu-button-${id}`);
    return [...document.querySelectorAll<HTMLButtonElement>('[data-testid="row-menu"] button')];
  };
  const rows = () => [...host.querySelectorAll('button[data-testid^="workspace-session-"]')].map((el) => el.getAttribute("data-testid")!.replace("workspace-session-", ""));
  return { host, render, q, click, menu, rows, done: () => { act(() => root.unmount()); host.remove(); } };
}

beforeEach(() => {
  storage.clear();
  given.nav = {};
  given.ran = [];
  useAttention.setState({ supported: true, events: [] });
  usePerchStore.setState({
    connected: true, activeHostId: "local", hostStates: {}, sessionId: null, activeWorkspaceId: "w", worktreeJobs: [], workspaceSnapshotByHost: {}, workspaceOrderByHost: {}, workspaceProjectCreate: null,
    workspaceProjects: [project("work"), project("chats", { name: "Quickchat", quickchat: true })],
    workspaces: [["w", "work"], ["cw", "chats"]].map(([id, projectId]) => ({ id: id!, projectId: projectId!, hostId: "local", path: `/${projectId}`, name: "main", dirty: false, state: "active" as const, createdAt: 1, updatedAt: 1 })),
    sessions: [session("own", { unseen: true })],
  });
});

it("a row says the first that holds: what needs you, a state that is not running, a source's problem, or its session's state", () => {
  usePerchStore.setState({ sessions: [
    session("own"), lead("asks", { blocked: true, title: "Something else" }), lead("broken", { status: "running" }), lead("lost"), lead("off"), lead("quiet"),
    session("job", { parentSessionId: "asks", status: "running" }),
  ] });
  const problem = { label: "Slack has a problem", detail: "Slack did not accept the token." };
  given.nav = { savedBots: [bot("asks", { state: "stopped", problem }), bot("broken", { problem }), bot("lost", { state: "unknown" }), bot("never", { state: "stopped", sessionId: undefined }), bot("off", { state: "stopped", problem }), bot("quiet")] };
  const t = mount();
  expect(t.rows()).toEqual(["asks", "job", "broken", "lost", "bot:b-never", "off", "quiet", "own"]);
  const says = (id: string) => [t.q(`workspace-session-${id}`)!.querySelector('[data-testid="session-row-detail"]')?.textContent, t.q(`session-state-${id}`)?.textContent];
  expect(says("asks")).toEqual(["Waiting for you", "Needs you"]);
  expect(says("broken")).toEqual(["Slack has a problem", "Working"]);
  expect(says("lost")).toEqual([undefined, "Unknown"]);
  expect(says("bot:b-never")).toEqual([undefined, "Stopped"]);
  expect(says("off")).toEqual([undefined, "Stopped"]);
  expect(says("quiet")).toEqual([undefined, undefined]);
  expect(t.q("workspace-session-asks")!.textContent).toMatch(/^asks/);
  expect(t.q("workspace-session-broken")!.title).toBe("broken · Slack did not accept the token.");
  expect(t.q("workspace-session-lost")!.title).toContain("cannot tell whether this bot is running");
  expect(t.q("workspace-session-job")!.querySelector('[data-testid="session-row-project"]')!.textContent).toBe("work");
  // Folded, what its jobs do is not said in place of what it needs itself.
  t.click("session-fold-asks");
  expect([t.q("session-state-asks")?.textContent, t.q("session-rollup-asks")]).toEqual(["Needs you", null]);
  // Nor does what a job does hide that its bot is not known to run.
  given.nav = { savedBots: [bot("asks"), bot("lost", { state: "unknown" })] };
  act(() => usePerchStore.setState((s) => ({ sessions: [...s.sessions, session("busy", { parentSessionId: "lost", status: "running" })] })));
  t.click("session-fold-lost");
  for (const unseen of [false, true]) {
    act(() => usePerchStore.setState((s) => ({ sessions: s.sessions.map((each) => (each.id === "lost" ? { ...each, unseen } : each)) })));
    expect([t.q("session-state-lost")?.textContent, t.q("session-rollup-lost")?.textContent]).toEqual(["Unknown", "Working"]);
  }
  // A plain terminal's row says no state of its own, so folded it says all of its sub-sessions'.
  act(() => usePerchStore.setState((s) => ({ sessions: [...s.sessions, session("shell", { ...quick, cliProviderId: "terminal", unseen: true }), session("kid", { ...quick, parentSessionId: "shell", status: "running" })] })));
  t.click("session-fold-shell");
  expect([t.q("session-state-shell"), t.q("session-rollup-shell")?.textContent]).toEqual([null, "Working"]);
  // Nothing is said of a computer that cannot be reached.
  act(() => usePerchStore.setState({ connected: false }));
  given.nav = { reachable: false, savedBots: [bot("off", { state: undefined })] };
  t.render();
  expect(t.q("workspace-bots")!.querySelector('[data-testid^="session-state-"]')).toBeNull();
  t.done();
});

it("a bot that is not running opens its settings, unless it needs you; its menu starts or stops it, and it has no Close, Move or drag", () => {
  usePerchStore.setState({ serverInfo: { protocolVersion: 1, capabilities: ["workspace.order.v1"] } as never, sessions: [session("own"), lead("asks", { blocked: true }), lead("lost"), lead("off"), lead("on"), session("job", { parentSessionId: "on" })] });
  given.nav = { savedBots: [bot("asks", { state: "stopped" }), bot("lost", { state: "unknown" }), bot("never", { state: "stopped", sessionId: undefined }), bot("off", { state: "stopped" }), bot("on", { subSessions: 1 })] };
  const t = mount();
  for (const id of ["asks", "lost", "bot:b-never", "off", "on"]) t.click(`workspace-session-${id}`);
  const settings = (id: string) => ["app.settings", { page: "bots", bot: id }];
  const open = (id: string) => ["session.open", { id }];
  expect(given.ran).toEqual([open("asks"), open("lost"), settings("b-never"), settings("b-off"), open("on")]);
  given.ran = [];

  const labels = (id: string) => t.menu(id).map((item) => item.textContent);
  expect(labels("on")).toEqual(["Stop…", "Bot settings…"]);
  t.click("bot-stop-b-on");
  expect(labels("off")).toEqual(["Start", "Bot settings…"]);
  t.click("bot-start-b-off");
  expect(labels("bot:b-never")).toEqual(["Start", "Bot settings…"]);
  t.click("bot-settings-b-never");
  expect(t.q("session-menu-button-lost")!.getAttribute("aria-label")).toBe("More for lost");
  const [start] = t.menu("lost");
  expect([start!.disabled, start!.getAttribute("aria-disabled"), start!.title]).toEqual([false, "true", expect.stringContaining("cannot tell whether")]);
  t.click("bot-start-b-lost"); // nothing: not in what ran, below
  t.click("workspace-bots-new");
  expect(given.ran).toEqual([["bots.stop", { id: "b-on" }], ["bots.start", { id: "b-off" }], settings("b-never"), settings("new")]);
  expect(t.q("workspace-bots")!.querySelector("[data-reorder-id]")).toBeNull();
  // A ⌘-click chooses the job and never a bot.
  t.click("workspace-session-job", { metaKey: true });
  t.click("workspace-session-own", { metaKey: true });
  t.click("workspace-session-on", { metaKey: true });
  expect(t.q("workspace-selection-count")).toBeNull();
  // Opening a bot's settings ends a selection, as opening a session does.
  t.click("workspace-session-job", { metaKey: true });
  t.click("workspace-session-own", { metaKey: true });
  expect(t.q("workspace-selection-count")).not.toBeNull();
  t.click("workspace-session-off");
  expect(t.q("workspace-selection-count")).toBeNull();
  t.done();
  usePerchStore.setState({ serverInfo: null });
});

it("the web client, with no list of saved bots, draws the group only for bots' sessions, and the header is above the list otherwise", () => {
  const t = mount();
  expect(t.q("workspace-bots")).toBeNull();
  expect(t.q("project-list")!.contains(t.q("workspace-overview-header"))).toBe(false);
  // A bot the list does not name yet is shown all the same.
  act(() => usePerchStore.setState({ sessions: [session("own"), lead("new")] }));
  const order = [...t.q("project-list")!.children].map((el) => el.getAttribute("data-testid"));
  expect(order).toEqual(["workspace-bots", "workspace-overview-header", "workspace-project-work", "workspace-chats"]);
  t.done();
});

it("the desktop app, with no saved bots, draws the Bots heading and + above Projects and nothing else; it folds, and + makes the first bot", () => {
  given.nav = { savedBots: [] };
  const t = mount();
  const group = t.q("workspace-bots")!;
  expect(group.textContent).toBe("Bots");
  expect(group.querySelector('[data-testid^="workspace-session-"]')).toBeNull();
  expect(group.children).toHaveLength(1);
  expect(t.q("workspace-bots-new")!.getAttribute("aria-label")).toBe("New bot");
  // With no bots the + shows at rest; with a bot it is a hover + like every heading's.
  const at = (id: string) => t.q(id)!.className.includes("opacity-0");
  expect(at("workspace-bots-new")).toBe(false);
  given.nav = { savedBots: [bot("one")] };
  usePerchStore.setState({ sessions: [session("own"), lead("one")] });
  t.render();
  expect(at("workspace-bots-new")).toBe(true);
  given.nav = { savedBots: [] };
  usePerchStore.setState({ sessions: [session("own")] });
  t.render();
  // The Projects header follows it as a row of the list, as it follows a list of bots.
  const order = [...t.q("project-list")!.children].map((el) => el.getAttribute("data-testid"));
  expect(order).toEqual(["workspace-bots", "workspace-overview-header", "workspace-project-work", "workspace-chats"]);
  t.click("workspace-bots-new");
  expect(given.ran).toEqual([["app.settings", { page: "bots", bot: "new" }]]);
  // Folded it still says nothing about bots, and unfolds again.
  t.click("workspace-bots-collapse");
  expect([t.q("workspace-bots-collapse")!.getAttribute("aria-expanded"), t.q("workspace-bots-rollup")]).toEqual(["false", null]);
  t.click("workspace-bots-collapse");
  expect(t.q("workspace-bots-collapse")!.getAttribute("aria-expanded")).toBe("true");
  // The other ways to see the work have no Bots group while there are no bots, even while the workspace keys' hints show.
  t.done();
  given.nav = { savedBots: [], shortcuts: true };
  for (const organize of ["list", "status"]) {
    storage.set("perch.sidebar.organize", organize);
    const other = mount();
    expect(other.q("workspace-bots")).toBeNull();
    other.done();
  }
});

it("the desktop app draws the Bots heading before its list of saved bots arrives, so Projects does not move; the web client never does", () => {
  const order = (t: ReturnType<typeof mount>) => [...t.q("project-list")!.children].map((el) => el.getAttribute("data-testid"));
  given.nav = { savedBotsPending: true };
  const pending = mount();
  expect(pending.q("workspace-bots")!.textContent).toBe("Bots");
  expect(pending.q("workspace-bots-new")).not.toBeNull();
  const first = order(pending);
  pending.done();
  given.nav = { savedBots: [] };
  const listed = mount();
  expect(order(listed)).toEqual(first);
  listed.done();
  given.nav = {};
  const web = mount();
  expect(web.q("workspace-bots")).toBeNull();
  web.done();
});

it("a ⇧-click chooses the rows between the two on screen, and folding their section lets them go", () => {
  usePerchStore.setState((s) => ({
    workspaceProjects: [...s.workspaceProjects, project("play")],
    workspaces: [...s.workspaces, { ...s.workspaces[0]!, id: "pw", projectId: "play", path: "/play" }],
    sessions: [session("a1", { createdAt: 1 }), session("a2", { createdAt: 3 }), session("b1", { createdAt: 2, projectId: "play", workspaceId: "pw", cwd: "/play" })],
  }));
  const t = mount();
  t.click("workspace-session-a1", { metaKey: true });
  t.click("workspace-session-a2", { shiftKey: true });
  expect(t.q("workspace-selection-count")!.textContent).toBe("2 selected");
  t.click("workspace-projects-collapse");
  expect(t.q("workspace-selection-count")).toBeNull();
  t.done();
});

it("a folded Bots says nothing for a bot that is stopped, whatever its session last did", () => {
  usePerchStore.setState({ sessions: [lead("off", { unseen: true }), lead("lost", { status: "running" })] });
  given.nav = { savedBots: [bot("lost", { state: "unknown" }), bot("off", { state: "stopped" })] };
  const t = mount();
  t.click("workspace-bots-collapse");
  expect(t.q("workspace-bots-rollup")!.textContent).toBe("2");
  t.done();
});

it.each([false, true])("Bots, Projects and Quickchat each fold, stay folded and say the most urgent state inside (phone: %s)", (compact) => {
  usePerchStore.setState({ sessions: [session("own", { unseen: true }), lead("asks", { blocked: true }), session("job", { parentSessionId: "asks" }), session("quick", { ...quick, status: "running" })] });
  given.nav = { savedBots: [bot("asks"), bot("never", { state: "stopped", sessionId: undefined })] };
  const first = mount(compact);
  for (const section of ["bots", "projects", "chats"]) first.click(`workspace-${section}-collapse`);
  first.done();
  const t = mount(compact);
  expect(t.rows()).toEqual([]);
  const folded = (section: string) => [t.q(`workspace-${section}-collapse`)!.getAttribute("aria-expanded"), t.q(`workspace-${section}-rollup`)!.textContent];
  expect([folded("bots"), folded("projects"), folded("chats")]).toEqual([["false", "2Needs you"], ["false", "1Done"], ["false", "1Working"]]);
  // A project's own need is said once, by the header's "N need you".
  act(() => usePerchStore.setState((s) => ({ sessions: s.sessions.map((each) => (each.id === "own" ? { ...each, blocked: true } : each)) })));
  expect([folded("projects"), t.q("workspace-needs-you")!.textContent]).toEqual([["false", "1"], "2 need you"]);
  expect(t.q("workspace-add-project")).not.toBeNull();
  // A worktree that could not be made is still said.
  act(() => usePerchStore.setState({ worktreeJobs: [{ id: "j", projectId: "work", hostId: "local", branch: "fix", path: "/fix", phase: "create", status: "failed", error: "No space left" }] as never }));
  expect(t.q("worktree-job-fix")!.textContent).toContain("Create failed");
  // The workspace keys' hints need the projects, for as long as they show.
  given.nav = { ...given.nav, shortcuts: true };
  t.render();
  expect(t.q("workspace-project-work")).not.toBeNull();
  given.nav = { ...given.nav, shortcuts: false };
  t.render();
  expect(t.q("workspace-project-work")).toBeNull();
  // A project that was added is shown.
  act(() => usePerchStore.setState({ workspaceProjectCreate: { status: "success", hostId: "local" } as never }));
  expect(t.q("workspace-project-work")).not.toBeNull();
  t.done();
  // The other ways to see the work have no Projects section to fold.
  storage.set("perch.sidebar.collapsedProjects", JSON.stringify(["projects:local"]));
  storage.set("perch.sidebar.organize", "list");
  const list = mount(compact);
  expect([list.q("workspace-projects-collapse"), list.rows().length]).toEqual([null, 4]);
  list.done();
});

it("By status gives a bot's line to its reason, not to its home's name", () => {
  storage.set("perch.sidebar.organize", "status");
  const homes = ["ann", "zed"].map((id) => ({ id: `home-${id}`, projectId: "bots", hostId: "local", path: `/bots/${id}`, name: id, dirty: false, state: "active" as const, createdAt: 1, updatedAt: 1 }));
  usePerchStore.setState({ workspaces: [...usePerchStore.getState().workspaces, ...homes], sessions: [lead("ann", { blocked: true, currentProviderId: "terminal" }), lead("zed")] });
  const t = mount();
  expect([...document.querySelectorAll('[data-testid="status-row-detail"]')].map((el) => el.textContent)).toEqual(["Waiting for you"]);
  // What the line cuts off is in the tooltip.
  expect(t.q("workspace-session-ann")!.title).toBe("Waiting for you · /bots/ann");
  // Counted even while its agent cannot be told from a plain terminal.
  expect(t.q("workspace-needs-you")!.textContent).toBe("1 needs you");
  t.done();
});
