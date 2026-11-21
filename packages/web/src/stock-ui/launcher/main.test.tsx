// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { usePerchStore } from "../../store";
import Launcher from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NAME = "repo-with-a-rather-long-project-name";
const quickchat = (hostId: string, path: string) => ({ id: `q-${hostId}`, hostId, name: "Quickchat", path, quickchat: true, favorite: false, createdAt: 0, updatedAt: 0 });
afterEach(() => usePerchStore.setState({ workspaceProjects: [], activeHostId: "local" }));

/** The row the launcher draws for a project at `path` on `hostId`, with the host's Quickchat folders in the store. */
function row(hostId: string, path: string, homes: ReturnType<typeof quickchat>[]) {
  usePerchStore.setState({ workspaceProjects: homes as never, activeHostId: "local" });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { start: vi.fn(), openBrowser: vi.fn(), focusWorkspace: vi.fn(), openFile: vi.fn(), addProject: vi.fn() };
  act(() => root.render(<Launcher hostId={hostId} projects={[{ id: "p", name: NAME, path, workspace: null }]} activeProjectId="p" onClose={vi.fn()} actions={actions} />));
  const el = document.querySelector<HTMLElement>('[data-testid="new-session-row-p"]')!;
  const [label, detail] = Array.from(el.querySelectorAll("span")) as [HTMLElement, HTMLElement];
  return { el, label, detail, done: () => { act(() => root.unmount()); host.remove(); } };
}

it("a project in the host's home reads as ~ with its middle cut, the full path is the tooltip, and the name is capped", () => {
  const deep = `/Users/someone/code/clients/acme/services/billing/${NAME}`;
  const t = row("local", deep, [quickchat("local", "/Users/someone")]);
  expect(t.el.title).toBe(deep);
  expect(t.detail.textContent!.startsWith("~/…/")).toBe(true);
  expect(t.detail.textContent!.length).toBeLessThanOrEqual(28);
  // The name keeps its width up to 55% of the row, and the folder is budgeted to what the name leaves.
  expect(t.label.className).toMatch(/shrink-0/);
  expect(t.label.className).toMatch(/max-w-\[55%\]/);
  t.done();
});

it("another user's home, a remote host's path and an unknown home are not shown as ~", () => {
  const other = `/Users/other/code/${NAME}`;
  // Another user's folder on a host whose home is someone else's.
  let t = row("local", other, [quickchat("local", "/Users/someone")]);
  expect(t.detail.textContent!.startsWith("~")).toBe(false);
  t.done();
  // A remote host: its home is its own, and the local one never applies to it.
  t = row("work", "/Users/someone/code/x", [quickchat("local", "/Users/someone"), quickchat("work", "/home/dev")]);
  expect(t.detail.textContent).toBe("/Users/someone/code/x");
  t.done();
  // The home is not known yet (no Quickchat project).
  t = row("local", "/Users/someone/code/x", []);
  expect(t.detail.textContent).toBe("/Users/someone/code/x");
  t.done();
});
