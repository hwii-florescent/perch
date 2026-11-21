// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import Launcher from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a project's folder reads as ~ with its middle cut, the full path is the tooltip, and the name is not squeezed for it", () => {
  const deep = "/Users/someone/code/clients/acme/services/billing/repo-with-a-rather-long-project-name";
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { start: vi.fn(), openBrowser: vi.fn(), focusWorkspace: vi.fn(), openFile: vi.fn(), addProject: vi.fn() };
  act(() => root.render(<Launcher hostId="local" projects={[{ id: "p", name: "repo-with-a-rather-long-project-name", path: deep, workspace: null }]} activeProjectId="p" onClose={vi.fn()} actions={actions} />));
  const row = document.querySelector<HTMLElement>('[data-testid="new-session-row-p"]')!;
  const [label, detail] = Array.from(row.querySelectorAll("span")) as [HTMLElement, HTMLElement];
  expect(row.title).toBe(deep);
  expect(detail.textContent!.startsWith("~/…/")).toBe(true);
  expect(detail.textContent!.length).toBeLessThanOrEqual(28);
  // The name keeps its width up to 55% of the row, and the folder is budgeted to what the name leaves.
  expect(label.className).toMatch(/shrink-0/);
  expect(label.className).toMatch(/max-w-\[55%\]/);
  act(() => root.unmount());
  host.remove();
});
