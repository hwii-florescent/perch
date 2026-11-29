// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Navigator } from "./Navigator";
import { usePerchStore } from "../store";
import { useWorkspaceFilesStore } from "../filesystemStore";
import { useFileTabs } from "../fileTabs";
const run = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
/** The core: it answers a Run question with the workspace's folder (as it would resolve it), and a confirmation with
 * what `run` (the test's) resolves or rejects. */
const core = vi.hoisted(() => {
  const handlers = new Set<(m: unknown) => void>();
  const deliver = (message: Record<string, unknown>) => { for (const fn of [...handlers]) fn(message); };
  return { handlers, deliver, socket: {
    connected: true,
    send: (frame: Record<string, unknown>) => {
      const { type, requestId, workspaceId, command } = frame as Record<string, string>;
      void Promise.resolve().then(async () => {
        const { usePerchStore } = await import("../store");
        const workspace = usePerchStore.getState().workspaces.find((w) => w.id === workspaceId);
        if (type === "workspace.run.ask") deliver({ type: "workspace.run.asked", requestId, hostId: workspace?.hostId, workspaceId, folder: workspace?.path, command });
        if (type === "workspace.run") Promise.resolve(run(workspaceId, command)).then((sessionId) => deliver({ type: "workspace.run.started", requestId, sessionId: sessionId ?? "run-x" }), (error: Error) => deliver({ type: "error", requestId, message: error.message }));
      });
    },
    onMessage: (fn: (m: unknown) => void) => { handlers.add(fn); return () => handlers.delete(fn); },
    onConnectionChange: () => () => {},
  } };
});
vi.mock("../ws", () => ({ socket: new Proxy(core.socket as Record<string | symbol, unknown>, { get: (socket, key) => (key in socket ? socket[key] : () => () => {}) }) }));
vi.mock("../runs", async (real) => ({ ...(await real<typeof import("../runs")>()), saveProjectCommands: save }));
import { RunConfirm, personal } from "./RunConfirm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
HTMLElement.prototype.scrollIntoView = vi.fn();
let root: Root, host: HTMLDivElement;
const search = vi.fn();
const close = vi.fn();
const originalSearch = useWorkspaceFilesStore.getState().searchFiles;
function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="navigator-input"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function results(query: string, path = "src/Example.ts") {
  await act(async () => useWorkspaceFilesStore.setState({ searches: { w: { query, state: "ready", truncated: false, entries: [{ name: "Example.ts", path, kind: "file" } as never] } } }));
}
beforeEach(async () => {
  vi.useFakeTimers(); vi.clearAllMocks();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  usePerchStore.setState({ connected: true, sessions: [], activeHostId: "local", activeWorkspaceId: "w", workspaces: [{ id: "w", hostId: "local", path: "/project" }] as never, serverInfo: { capabilities: ["fs.search"] } as never, fetchAgentManifests: vi.fn() });
  useWorkspaceFilesStore.setState({ searches: {}, searchFiles: search });
  useFileTabs.setState({ tabs: [], active: null });
  personal.event = () => true;
  await act(async () => root.render(<><Navigator open onClose={close} /><RunConfirm /></>));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); useWorkspaceFilesStore.setState({ searchFiles: originalSearch }); vi.useRealTimers(); });
it("debounces within the selected workspace, ignores stale results and opens a file with Enter", async () => {
  type("Exam"); type("Example");
  await act(async () => { vi.advanceTimersByTime(180); });
  expect(search).toHaveBeenCalledExactlyOnceWith("w", "Example");
  await results("Exam");
  expect(document.querySelector('[data-testid="navigator-command-file:src/Example.ts"]')).toBeNull();
  await results("Example");
  expect(document.querySelector('[data-testid="navigator-command-file:src/Example.ts"]')).not.toBeNull();
  act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  expect(useFileTabs.getState().active).toBe("w\nsrc/Example.ts");
  expect(close).toHaveBeenCalledOnce();
});
it("asks Perch's Run question about the frozen target; cancelling creates nothing and keeps the Navigator", async () => {
  await act(async () => usePerchStore.setState({ serverInfo: { capabilities: ["fs.search", "workspace.run.v2"] } as never }));
  type("> printf hello");
  act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  await settle();
  expect(text("run-confirm-host")).toBe("This computer");
  expect(text("run-confirm-folder")).toBe("/project");
  expect(text("run-confirm-command")).toBe("printf hello");
  expect(run).not.toHaveBeenCalled();
  await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="run-confirm-cancel"]')!.click());
  expect(run).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(document.querySelector('[data-testid="navigator"]')).not.toBeNull();
  act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  await settle();
  await act(async () => usePerchStore.setState({ activeWorkspaceId: "other", workspaces: [{ id: "w", hostId: "local", path: "/project" }, { id: "other", hostId: "local", path: "/other" }] as never }));
  let fail!: (error: Error) => void;
  run.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
  // The question opens on Cancel; Tab to Run, then one Enter answers it and the Navigator beneath does not hear it,
  // so nothing is asked again.
  act(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })));
  act(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  await settle();
  expect(run).toHaveBeenCalledExactlyOnceWith("w", "printf hello");
  await act(async () => fail(new Error("unknown outcome")));
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("unknown outcome");
});
it("names a remote workspace's host in the Run confirmation and runs there only once accepted", async () => {
  await act(async () => usePerchStore.setState({
    activeHostId: "box", activeWorkspaceId: "r", workspaces: [{ id: "r", hostId: "box", path: "/srv/app" }] as never,
    hosts: [{ id: "box", name: "devbox" }] as never, workspaceCapabilitiesByHost: { box: ["workspace.run.v2"] },
  }));
  await act(async () => root.render(<><Navigator open={false} onClose={close} /><RunConfirm /></>));
  await act(async () => root.render(<><Navigator open onClose={close} /><RunConfirm /></>));
  type("> make");
  act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  await settle();
  expect(text("run-confirm-host")).toBe("devbox");
  expect(text("run-confirm-folder")).toBe("/srv/app");
  expect(text("run-confirm-command")).toBe("make");
  expect(run).not.toHaveBeenCalled();
  run.mockResolvedValue("run-x");
  await act(async () => { const accept = document.querySelector<HTMLButtonElement>('[data-testid="run-confirm-accept"]')!; accept.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); accept.click(); });
  expect(run).toHaveBeenCalledExactlyOnceWith("r", "make");
});
it("cancels pending debounce on close and never searches an older peer", async () => {
  type("Example");
  await act(async () => root.render(<><Navigator open={false} onClose={close} /><RunConfirm /></>));
  await act(async () => { vi.advanceTimersByTime(500); });
  expect(search).not.toHaveBeenCalled();
  await act(async () => { usePerchStore.setState({ serverInfo: { capabilities: [] } as never }); root.render(<><Navigator open onClose={close} /><RunConfirm /></>); });
  type("Example");
  await act(async () => { vi.advanceTimersByTime(500); });
  expect(search).not.toHaveBeenCalled();
});
const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
const reopen = async () => { await act(async () => root.render(<><Navigator open={false} onClose={close} /><RunConfirm /></>)); await act(async () => root.render(<><Navigator open onClose={close} /><RunConfirm /></>)); };
const enter = () => act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
const text = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent;
const session = (id: string, extra = {}) => ({ id, title: id, cwd: "/project", createdAt: 1, status: "idle", hostId: "local", ...extra });

it("lists recent files for an empty query only when the core supports them, and ranks nothing itself", async () => {
  await act(async () => { vi.advanceTimersByTime(500); });
  expect(search).not.toHaveBeenCalled();
  await act(async () => { root.render(<><Navigator open={false} onClose={close} /><RunConfirm /></>); });
  await act(async () => usePerchStore.setState({ serverInfo: { capabilities: ["fs.search", "fs.search.recent.v1"] } as never }));
  await act(async () => { root.render(<><Navigator open onClose={close} /><RunConfirm /></>); });
  await act(async () => { vi.advanceTimersByTime(0); });
  expect(search).toHaveBeenCalledExactlyOnceWith("w", "");
  await act(async () => useWorkspaceFilesStore.setState({ searches: { w: { query: "", state: "ready", truncated: false, entries: [{ name: "Recent.ts", path: "src/Recent.ts", kind: "file" } as never] } } }));
  expect(text("navigator-command-file:src/Recent.ts")).toBe("Recent.tssrc/Recent.ts");
  expect(document.body.textContent).toContain("Recent files in /project");
});

it("keeps the target it opened with when the focused workspace changes", async () => {
  type("Exam");
  await act(async () => usePerchStore.setState({ activeWorkspaceId: "other", workspaces: [{ id: "w", hostId: "local", path: "/project" }, { id: "other", hostId: "local", path: "/other" }] as never }));
  await act(async () => { vi.advanceTimersByTime(180); });
  expect(search).toHaveBeenCalledExactlyOnceWith("w", "Exam");
  await results("Exam");
  enter();
  expect(useFileTabs.getState().active).toBe("w\nsrc/Example.ts");
});

it("offers the project's saved commands after >, confirms before running one, and saves or forgets the typed one", async () => {
  await act(async () => usePerchStore.setState({
    serverInfo: { capabilities: ["fs.search", "workspace.run.v2", "project.commands.v1"] } as never,
    workspaces: [{ id: "w", projectId: "p", hostId: "local", path: "/project" }] as never,
    workspaceProjects: [{ id: "p", settings: { commands: ["npm test", "cargo build"] } }] as never,
  }));
  await reopen();
  save.mockResolvedValue(undefined);
  type(">");
  expect(text("navigator-command-saved:npm test")).toContain("Run npm test");
  expect(text("navigator-command-saved:cargo build")).toContain("Run cargo build");
  enter();
  await settle();
  expect(text("run-confirm-command")).toBe("npm test");
  expect(run).not.toHaveBeenCalled();
  await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="run-confirm-cancel"]')!.click());
  type("> make");
  expect(text("navigator-command-save")).toContain("Save command make");
  act(() => document.querySelector<HTMLButtonElement>('[data-testid="navigator-command-save"]')!.click());
  expect(save).toHaveBeenCalledExactlyOnceWith("p", ["npm test", "cargo build", "make"]);
  type("> npm test");
  expect(text("navigator-command-unsave")).toContain("Forget saved command npm test");
  expect(document.querySelector('[data-testid="navigator-command-saved:npm test"]')).toBeNull();
  act(() => document.querySelector<HTMLButtonElement>('[data-testid="navigator-command-unsave"]')!.click());
  expect(save).toHaveBeenLastCalledWith("p", ["cargo build"]);
  save.mockRejectedValue(new Error("a project saves at most 20 commands"));
  act(() => document.querySelector<HTMLButtonElement>('[data-testid="navigator-command-unsave"]')!.click());
  await act(async () => { await Promise.resolve(); });
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("a project saves at most 20 commands");
});

it("shows each Run terminal as running, exited or unknown only as the core confirms", async () => {
  await act(async () => usePerchStore.setState({
    serverInfo: { capabilities: ["fs.search", "workspace.run.v2"] } as never,
    sessions: [session("run-live", { runState: "running" }), session("run-done", { runState: "exited" }), session("run-lost", { runState: "unknown" }), session("shell")] as never,
  }));
  expect(document.querySelector('[data-testid="navigator-run-state-shell"]')).toBeNull();
  type(">");
  expect(text("navigator-run-state-run-live")).toBe("Running");
  expect(text("navigator-run-state-run-done")).toBe("Exited");
  expect(text("navigator-run-state-run-lost")).toBe("Unknown");
  expect(document.querySelector('[data-testid="navigator-row-shell"]')).toBeNull();
  type("");
  expect(text("navigator-run-state-run-done")).toBe("Exited");
  expect(document.querySelector('[data-testid="navigator-row-shell"]')).not.toBeNull();
});
