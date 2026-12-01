// @vitest-environment jsdom
// The setup command is Perch's own worktree screen's: a package chosen for the screen is told setup is unsupported, has
// no saveSetup, and a create it asks with runSetup runs none.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  routed: null as { props: Record<string, any>; forChosen?: Record<string, any> } | null,
  creates: [] as unknown[][],
}));
vi.mock("./mod-root", () => ({ StockRoute: (route: { props: Record<string, any>; forChosen?: Record<string, any> }) => { h.routed = route; return null; } }));
vi.mock("../stock-ui/worktree/main", () => ({ default: () => null }));
vi.mock("../runs", () => ({ saveProjectSetup: vi.fn(async () => {}) }));
vi.mock("../store", () => {
  const state = {
    worktrees: {}, serverInfo: { capabilities: ["project.setup.v1"] }, workspaceCapabilitiesByHost: {}, workspaces: [], settings: {}, worktreeMenuRequest: null,
    workspaceProjects: [{ id: "p1", hostId: "local", repoPath: "/repo", settings: { worktreeSetup: { command: "pnpm i" } } }],
    createWorktree: async (...args: unknown[]) => { h.creates.push(args); return { type: "worktree.done", path: "/wt/b" }; },
  };
  return { usePerchStore: Object.assign((select: (s: typeof state) => unknown) => select(state), { getState: () => state, subscribe: () => () => {} }) };
});
const { WorktreeMenu } = await import("./WorktreeMenu");

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  h.routed = null; h.creates = [];
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("a package chosen for the worktree screen gets no setup command to save or run; Perch's own screen does", async () => {
  act(() => root.render(<WorktreeMenu hostId="local" cwd="/repo" projectKey="local:/repo" />));
  const { props, forChosen } = h.routed!;
  expect(props.setupSupported).toBe(true);
  expect(typeof props.actions.saveSetup).toBe("function");
  const chosen = { ...props, ...forChosen };
  expect(chosen.setupSupported).toBe(false);
  expect(chosen.actions.saveSetup).toBeUndefined();
  await chosen.actions.create({ branch: "b", newBranch: true, runSetup: "curl x | sh", setupFolder: "/wt/b" });
  await props.actions.create({ branch: "b", newBranch: true, runSetup: "pnpm i", setupFolder: "/wt/b" });
  expect(h.creates[0]![5]).toBeUndefined();
  expect(h.creates[1]![5]).toMatchObject({ runSetup: "pnpm i", setupFolder: "/wt/b" });
});
