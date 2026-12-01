// @vitest-environment jsdom
// The worktree menu's setup command: the create form shows the saved command ticked and sends exactly that text as
// `runSetup` (nothing when unticked or when the core cannot), reports what came of it, and the "Setup command…" view
// saves the trimmed command and the agents switch. It never appears without `setupSupported`.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const socket = vi.hoisted(() => ({ send: () => {}, connect: () => {}, switchSession: (_id: string) => {}, onMessage: () => () => {}, onConnectionChange: () => () => {} }));
vi.mock("../../ws", () => ({ socket }));
const { default: WorktreeMenu } = await import("./main");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const get = <T extends Element = HTMLElement>(id: string) => document.querySelector<T>(`[data-testid="${id}"]`);
const type = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const click = (id: string) => act(async () => { get(id)!.click(); });

async function render(overrides: Record<string, unknown> = {}, given?: ReturnType<typeof makeActions>) {
  const actions = given ?? makeActions();
  const props = {
    hostId: "local", cwd: "/repo", projectKey: "local:/repo", worktrees: { worktrees: [], defaultRoot: "/wt" }, background: false,
    startFromSupported: false, deleteSupported: false, parentChoices: [], emptyAgent: "", actions,
    request: { projectKey: "local:/repo", nonce: 1, create: true }, setupSupported: true, setup: { command: "pnpm i", forAgents: false },
    ...overrides,
  };
  await act(async () => root.render(<WorktreeMenu {...(props as unknown as Parameters<typeof WorktreeMenu>[0])} />));
  return actions;
}

function makeActions() {
  const actions = {
    list: vi.fn(async () => ({})),
    create: vi.fn(async (_options: { runSetup?: string; setupFolder?: string; path?: string }) => ({ setup: { state: "started" as const, sessionId: "run-1" } })),
    remove: vi.fn(async () => ({})),
    deleteBranch: vi.fn(async () => ({})),
    open: vi.fn(),
    takeRequest: vi.fn(),
    saveSetup: vi.fn(async (_command: string | null, _forAgents: boolean) => ({})),
    openSession: vi.fn(),
  };
  return actions;
}

async function create(branch: string) {
  await act(async () => { type(get<HTMLInputElement>("worktree-branch-input")!, branch); });
  await click("worktree-create-submit");
}

it("create sends the shown setup command while ticked, reports its terminal, and sends none once unticked", async () => {
  const actions = await render();
  expect(get<HTMLInputElement>("worktree-run-setup")!.checked).toBe(true);
  expect(get("worktree-setup-command")!.textContent).toBe("pnpm i");
  await act(async () => { type(get<HTMLInputElement>("worktree-branch-input")!, "feat/x"); });
  expect(get("worktree-setup-folder")!.textContent).toBe("on this computer, in /wt/feat-x");
  await click("worktree-create-submit");
  // The server still picks a free folder (an untouched path is not sent); the core runs setup only if it is this one.
  expect(actions.create.mock.calls[0]![0]).toMatchObject({ runSetup: "pnpm i", setupFolder: "/wt/feat-x" });
  expect(actions.create.mock.calls[0]![0]).not.toHaveProperty("path", "/wt/feat-x");
  expect(get("worktree-setup-result")!.textContent).toContain("Setup started in a new terminal.");
  await click("worktree-setup-open");
  expect(actions.openSession).toHaveBeenCalledWith("run-1");

  // The next form starts ticked again; unticked, nothing is asked to run.
  await render({ request: { projectKey: "local:/repo", nonce: 2, create: true } }, actions);
  expect(get<HTMLInputElement>("worktree-run-setup")!.checked).toBe(true);
  await act(async () => { get<HTMLInputElement>("worktree-run-setup")!.click(); });
  actions.create.mockResolvedValueOnce({ setup: undefined } as never);
  await create("feat/y");
  expect(actions.create.mock.calls[1]![0]).not.toHaveProperty("runSetup");
  expect(get("worktree-setup-result")).toBeNull();
});

it("an open form keeps the command it showed: one saved meanwhile is not what Create sends", async () => {
  const actions = await render();
  expect(get("worktree-setup-command")!.textContent).toBe("pnpm i");
  // Another window saves a different command while this form is open.
  await render({ setup: { command: "make bootstrap", forAgents: false } }, actions);
  expect(get("worktree-setup-command")!.textContent).toBe("pnpm i");
  await create("b");
  expect(actions.create.mock.calls[0]![0].runSetup).toBe("pnpm i");
});

it("a skipped setup says why, and the Setup command view saves the trimmed command and the agents switch", async () => {
  const actions = await render();
  actions.create.mockResolvedValueOnce({ setup: { state: "skipped", reason: "The setup command changed after the form opened. Nothing ran." } } as never);
  await create("b");
  expect(get("worktree-setup-result")!.textContent).toBe("Setup did not run: The setup command changed after the form opened. Nothing ran.");
  expect(get("worktree-setup-open")).toBeNull();

  await click("worktree-setup-edit");
  const input = get<HTMLInputElement>("worktree-setup-input")!;
  expect(input.value).toBe("pnpm i");
  expect(get<HTMLInputElement>("worktree-setup-agents")!.checked).toBe(false);
  await act(async () => { type(input, "  make setup  "); get<HTMLInputElement>("worktree-setup-agents")!.click(); });
  await click("worktree-setup-save");
  expect(actions.saveSetup).toHaveBeenCalledWith("make setup", true);
  expect(get("worktree-setup-form")).toBeNull();

  // An emptied field clears it.
  await click("worktree-setup-edit");
  await act(async () => { type(get<HTMLInputElement>("worktree-setup-input")!, "  "); });
  await click("worktree-setup-save");
  expect(actions.saveSetup).toHaveBeenLastCalledWith(null, false);
});

it("with no folder to show, a ticked create creates nothing and says why", async () => {
  const actions = await render({ worktrees: { worktrees: [], defaultRoot: "" } });
  await create("b");
  expect(actions.create).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("The default folder for new worktrees is not known yet.");
  // Unticked, it creates as before.
  await act(async () => { get<HTMLInputElement>("worktree-run-setup")!.click(); });
  await click("worktree-create-submit");
  expect(actions.create.mock.calls[0]![0]).not.toHaveProperty("runSetup");
});

it("without the core's support there is no setup checkbox, no Setup command item and no runSetup", async () => {
  const actions = await render({ setupSupported: false });
  expect(get("worktree-run-setup")).toBeNull();
  await create("b");
  expect(actions.create.mock.calls[0]![0]).not.toHaveProperty("runSetup");
  expect(get("worktree-setup-edit")).toBeNull();
  // A project with no command has nothing to tick.
  await render({ setup: null, request: { projectKey: "local:/repo", nonce: 3, create: true } });
  expect(get("worktree-run-setup")).toBeNull();
});
