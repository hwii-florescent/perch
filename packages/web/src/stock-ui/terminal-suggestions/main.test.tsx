// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import TerminalSuggestions from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("the chip says how many decisions wait and opens the dialog when pressed", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onOpen = vi.fn();
  act(() => root.render(<TerminalSuggestions count={3} onOpen={onOpen} />));
  const chip = host.querySelector<HTMLElement>('[data-testid="terminal-suggestions-chip"]')!;
  expect(chip.textContent).toBe("Pending decisions (3)");
  act(() => chip.click());
  expect(onOpen).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
  host.remove();
});
