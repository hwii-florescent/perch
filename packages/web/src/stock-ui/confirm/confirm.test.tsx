// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ConfirmDialog } from "../../components/ConfirmDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("one Enter answers only the confirmation opened last, and the one beneath once it is alone", async () => {
  const [lower, upper] = [vi.fn(), vi.fn()];
  const [a, b] = [createRoot(document.createElement("div")), createRoot(document.createElement("div"))];
  await act(async () => a.render(<ConfirmDialog message="Delete the session?" onConfirm={lower} onCancel={() => {}} />));
  await act(async () => b.render(<ConfirmDialog message="Discard changes?" onConfirm={upper} onCancel={() => {}} />));
  const enter = () => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  enter();
  expect(upper).toHaveBeenCalledOnce();
  expect(lower).not.toHaveBeenCalled();
  await act(async () => b.unmount());
  enter();
  expect(lower).toHaveBeenCalledOnce();
  await act(async () => a.unmount());
});
