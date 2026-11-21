// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SuggestionCard } from "@perch/shared";
import TerminalSuggestions from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const card: SuggestionCard = {
  id: "c1", efforts: { claude: ["low", "max"] },
  items: [{ id: "s0", task: "Add the tests", agent: "claude", worktree: false, state: "pending" }],
};

it("Start reports the click, and the bar says when it cannot act", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onAct = vi.fn().mockResolvedValue({ outcome: "started" });
  act(() => root.render(<TerminalSuggestions cards={[card]} canAct onAct={onAct} onOpen={() => {}} />));
  await act(async () => host.querySelector<HTMLElement>('[data-testid="native-cli-suggestion-start"]')!.click());
  expect(onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  act(() => root.render(<TerminalSuggestions cards={[card]} canAct={false} onAct={onAct} onOpen={() => {}} />));
  expect(host.querySelector<HTMLButtonElement>('[data-testid="native-cli-suggestion-start"]')!.disabled).toBe(true);
  act(() => root.unmount());
  host.remove();
});
