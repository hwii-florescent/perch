// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SuggestionCard } from "@perch/shared";
import TerminalSuggestions, { rowsOf } from "./main";
import { chooseDropdown } from "../../components/ui/selectTesting";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string, over = {}) => ({ id, task: `Task ${id}`, agent: "claude", worktree: false, state: "pending", ...over });
const one: SuggestionCard = { id: "c1", efforts: { claude: ["low", "max"] }, items: [item("s0")] };
const two: SuggestionCard = { id: "c2", items: [item("a"), item("b"), item("done", { state: "started" })] };
const SIZE = { line: 30, visible: 3, panel: 70 };

function mount(props: Partial<Parameters<typeof TerminalSuggestions>[0]> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onAct = vi.fn().mockResolvedValue({ outcome: "started" });
  const onOptions = vi.fn();
  const render = (more = {}) => act(() => root.render(<TerminalSuggestions cards={[one]} canAct options={null} {...SIZE} onAct={onAct} onOptions={onOptions} {...props} {...more} />));
  render();
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  return { host, q, render, onAct, onOptions, done: () => { act(() => root.unmount()); host.remove(); } };
}

it("a row is one waiting task and a card of several has one more with Start all; the list is `visible` rows high at most", () => {
  expect(rowsOf([one, two]).map((r) => r.item?.id ?? `all ${r.all}`)).toEqual(["s0", "a", "b", "all 2"]);
  const t = mount({ cards: [one, two] });
  expect(t.host.querySelectorAll('[data-testid="native-cli-suggestion"]').length).toBe(3);
  expect(t.host.querySelector<HTMLElement>("ul")!.style.height).toBe("90px");
  t.done();
});

it("Start and Dismiss report the click for that task; a refusal shows in the core's words", async () => {
  const t = mount({ onAct: vi.fn().mockResolvedValue({ outcome: "refused", reason: "You already have 4 sub-sessions running." }) });
  await act(async () => t.q("native-cli-suggestion-start").click());
  expect(t.q("native-cli-suggestion-note").textContent).toBe("You already have 4 sub-sessions running.");
  t.done();
  const u = mount();
  await act(async () => u.q("native-cli-suggestion-start").click());
  expect(u.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  await act(async () => u.q("native-cli-suggestion-dismiss").click());
  expect(u.onAct).toHaveBeenLastCalledWith("c1", { action: "dismiss", suggestionId: "s0" });
  u.done();
});

it("Options is the window's: the toggle reports the task, and the panel (agent, model, effort) shows for it and sends its choices", async () => {
  const t = mount();
  await act(async () => t.q("native-cli-suggestion-options-toggle").click());
  expect(t.onOptions).toHaveBeenCalledWith("s0");
  t.render({ options: "s0" });
  expect(t.q("native-cli-suggestion-options-form").style.height).toBe("70px");
  await chooseDropdown(t.q("native-cli-suggestion-effort"), "max");
  await act(async () => t.q("native-cli-suggestion-start-options").click());
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0", agent: "claude", model: "", effort: "max", worktree: false });
  await act(async () => t.q("native-cli-suggestion-options-toggle").click());
  expect(t.onOptions).toHaveBeenLastCalledWith(null);
  t.done();
});

it("Start all and Dismiss all act on the card, and without the input lease nothing can be clicked", async () => {
  const t = mount({ cards: [two] });
  await act(async () => t.q("native-cli-suggestion-start-all").click());
  expect(t.onAct).toHaveBeenCalledWith("c2", { action: "start_all" });
  t.render({ canAct: false });
  expect(t.host.querySelector<HTMLButtonElement>('[data-testid="native-cli-suggestion-start"]')!.disabled).toBe(true);
  expect(t.q("native-cli-suggestion-start-all").hasAttribute("disabled")).toBe(true);
  t.done();
});
