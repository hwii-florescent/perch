// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NavigatorScreenProps } from "@perch/sdk";
import Navigator from "./main";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); host = document.body.appendChild(document.createElement("div")); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("Enter on a focused filter chip is the chip's own: it does not run the selected choice", () => {
  const manage = vi.fn();
  const props = {
    open: true, onClose: vi.fn(), sessions: [], currentSessionId: null, connected: false, workspace: null, agents: [], agentCwd: null, terminalCwd: null,
    actions: { manageAgents: manage },
  } as unknown as NavigatorScreenProps;
  act(() => root.render(<Navigator {...props} />));
  const enter = () => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  enter();
  expect(manage, "nothing focused: Enter runs the selected choice").toHaveBeenCalledOnce();
  const chip = [...host.ownerDocument.querySelectorAll("button")].find((b) => b.textContent === "Working")!;
  act(() => chip.focus());
  enter();
  expect(manage, "a focused chip keeps its Enter").toHaveBeenCalledOnce();
});
