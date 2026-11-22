// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NativeUiRequest } from "@perch/shared";
import { KEYS_HINT, Receipts, RequestCard } from "./RequestCard";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const request = { id: "r1", title: "Bash(npm test)", options: [{ key: "1", label: "Yes" }, { key: "2", label: "No" }] } as NativeUiRequest;
const key = (target: HTMLElement, name: string) => act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });

it("heads the card with who asks; number keys and ↑↓ Enter answer, and the key hint is its description, not a line", () => {
  const onAnswer = vi.fn();
  act(() => root.render(<RequestCard request={request} canAnswer answering={false} onAnswer={onAnswer} keepFocus={false} asker="Claude" />));
  const card = q("native-cli-request")!;
  expect(q("native-cli-request-heading")!.textContent).toBe("Claude asks");
  expect(card.title).toBe(KEYS_HINT);
  expect(document.getElementById(card.getAttribute("aria-describedby")!)!.textContent).toBe(KEYS_HINT);
  expect(document.activeElement).toBe(card);
  key(card, "2");
  expect(onAnswer).toHaveBeenLastCalledWith("2");
  key(card, "ArrowDown");
  key(card, "Enter");
  expect(onAnswer).toHaveBeenLastCalledWith("2");
});

it("without the lease it says where to answer and nothing answers", () => {
  const onAnswer = vi.fn();
  act(() => root.render(<RequestCard request={request} canAnswer={false} answering={false} onAnswer={onAnswer} keepFocus={false} />));
  expect(host.textContent).toContain("Take control to answer here, or answer in Terminal.");
  expect(q("native-cli-request")!.hasAttribute("aria-describedby")).toBe(false);
  key(q("native-cli-request")!, "1");
  expect(onAnswer).not.toHaveBeenCalled();
});

it("a receipt is one row with what was chosen and for what", () => {
  act(() => root.render(<Receipts items={[{ id: "a", label: "Yes, allow", title: "Bash(npm test)" }] as never} />));
  expect(q("native-cli-receipts")!.textContent).toBe("Answered “Yes, allow” — Bash(npm test)");
});
