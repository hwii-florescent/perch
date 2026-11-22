// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChipRow, tasksChipLabel } from "./ChipRow";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const list = { tasks: [
  { content: "Read the notes", status: "completed" as const },
  { content: "Write the summary", status: "in_progress" as const, activeForm: "Writing the summary" },
  { content: "Ship it", status: "pending" as const, activeForm: "Shipping it" },
] };

it("draws nothing when there are no tasks and nothing to decide", () => {
  act(() => root.render(<ChipRow decisions={0} onDecisions={() => {}} />));
  expect(q("native-cli-chips")).toBeNull();
});

it("the Tasks chip reads the task in progress and done of all; its popover is the list with each state for screen readers", () => {
  expect(tasksChipLabel(list)).toEqual({ name: "Writing the summary", count: "1/3", done: 1 });
  expect(tasksChipLabel({ tasks: [list.tasks[0]!] }).name).toBe("Tasks");
  act(() => root.render(<ChipRow tasks={list} decisions={0} onDecisions={() => {}} />));
  const chip = q("native-cli-tasks-chip")!;
  expect(chip.textContent).toBe("Writing the summary1/3");
  expect(chip.getAttribute("aria-label")).toBe("Tasks, 1 of 3 completed");
  expect(q("native-cli-tasks-popover")).toBeNull();
  act(() => chip.click());
  const items = Array.from(host.querySelectorAll("li")).map((item) => item.textContent);
  expect(items).toEqual(["Completed: Read the notes", "In progress: Writing the summary", "Pending: Ship it"]);
  act(() => { q("native-cli-tasks")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(q("native-cli-tasks-popover")).toBeNull();
  expect(q("native-cli-decisions-chip")).toBeNull();
});

it("Pending decisions counts what waits and opens the dialog", () => {
  const onDecisions = vi.fn();
  act(() => root.render(<ChipRow decisions={3} onDecisions={onDecisions} />));
  expect(q("native-cli-decisions-chip")!.textContent).toBe("Pending decisions(3)"); // two runs, the gap between them
  act(() => q("native-cli-decisions-chip")!.click());
  expect(onDecisions).toHaveBeenCalled();
});
