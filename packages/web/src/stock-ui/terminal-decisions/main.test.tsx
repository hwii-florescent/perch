// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SuggestionCard } from "@perch/shared";
import TerminalDecisions, { nameOf, rowsOf } from "./main";
import { chooseDropdown } from "../../components/ui/selectTesting";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string, over = {}) => ({ id, task: `Task ${id}\nmore of it`, agent: "claude", worktree: false, state: "pending", ...over });
const one: SuggestionCard = { id: "c1", efforts: { claude: ["low", "max"] }, items: [item("s0", { model: "haiku", effort: "low" })] };
const two: SuggestionCard = { id: "c2", items: [item("a"), item("b"), item("done", { state: "started" })] };

function mount(props: Partial<Parameters<typeof TerminalDecisions>[0]> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onAct = vi.fn().mockResolvedValue({ outcome: "started" });
  const onClose = vi.fn();
  const render = (more = {}) => act(() => root.render(<TerminalDecisions cards={[one]} canAct onAct={onAct} onClose={onClose} {...props} {...more} />));
  render();
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  return { q, all, render, onAct, onClose, done: () => { act(() => root.unmount()); host.remove(); } };
}

it("a row is one waiting task with its name, agent, model and effort; answered ones have none", () => {
  expect(rowsOf([one, two]).map((r) => r.item.id)).toEqual(["s0", "a", "b"]);
  expect(nameOf(item("x"))).toBe("Task x");
  const t = mount({ cards: [one, two] });
  expect(t.all("native-cli-suggestion").length).toBe(3);
  expect(t.all("native-cli-suggestion-name")[0]?.textContent).toBe("Task s0");
  expect(t.all("native-cli-suggestion-options")[0]?.textContent).toBe("claude · haiku · effort low");
  t.done();
});

it("Approve starts and Cancel dismisses that task; a refusal shows in the core's words", async () => {
  const t = mount({ onAct: vi.fn().mockResolvedValue({ outcome: "refused", reason: "You already have 4 sub-sessions running." }) });
  await act(async () => t.q("native-cli-suggestion-approve").click());
  expect(t.q("native-cli-suggestion-note").textContent).toBe("You already have 4 sub-sessions running.");
  t.done();
  const u = mount();
  await act(async () => u.q("native-cli-suggestion-approve").click());
  expect(u.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  await act(async () => u.q("native-cli-suggestion-cancel").click());
  expect(u.onAct).toHaveBeenLastCalledWith("c1", { action: "dismiss", suggestionId: "s0" });
  u.done();
});

it("Enter on a focused row approves it; Enter on a row's own button is that button's", async () => {
  const t = mount();
  const row = t.q("native-cli-suggestion");
  await act(async () => { row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  t.onAct.mockClear();
  await act(async () => { t.q("native-cli-suggestion-cancel").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  expect(t.onAct).not.toHaveBeenCalled();
  t.done();
});

it("a press on a row opens its details: the full task and the choices it will run with, sent on Approve", async () => {
  const t = mount();
  await act(async () => t.q("native-cli-suggestion-open").click());
  expect(t.q("native-cli-suggestion-task").textContent).toBe("Task s0\nmore of it");
  await chooseDropdown(t.q("native-cli-suggestion-effort"), "max");
  await act(async () => t.q("native-cli-suggestion-details").querySelector<HTMLElement>('[data-testid="native-cli-suggestion-approve"]')!.click());
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0", agent: "claude", model: "haiku", effort: "max", worktree: false });
  // The task left: the list is back.
  t.render({ cards: [{ ...one, items: [item("s0", { state: "started" }), item("s1")] }] });
  expect(t.q("native-cli-suggestion-details")).toBeNull();
  expect(t.all("native-cli-suggestion").length).toBe(1);
  t.done();
});

it("Approve all and Cancel all answer every card that waits; the dialog closes when nothing waits", async () => {
  const t = mount({ cards: [one, two] });
  await act(async () => t.q("native-cli-suggestion-approve-all").click());
  expect(t.onAct.mock.calls).toEqual([["c1", { action: "start_all" }], ["c2", { action: "start_all" }]]);
  t.onAct.mockClear();
  await act(async () => t.q("native-cli-suggestion-cancel-all").click());
  expect(t.onAct.mock.calls).toEqual([["c1", { action: "dismiss" }], ["c2", { action: "dismiss" }]]);
  expect(t.onClose).not.toHaveBeenCalled();
  t.render({ cards: [] });
  expect(t.onClose).toHaveBeenCalled();
  t.done();
});

it("without the input lease nothing can be answered and the dialog says why", () => {
  const t = mount({ cards: [two], canAct: false });
  expect(t.q("native-cli-suggestion-lease").textContent).toContain("Take control");
  for (const id of ["native-cli-suggestion-approve", "native-cli-suggestion-cancel", "native-cli-suggestion-approve-all", "native-cli-suggestion-cancel-all"]) {
    expect(t.q(id).hasAttribute("disabled")).toBe(true);
  }
  t.done();
});
