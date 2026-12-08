// @vitest-environment jsdom
import { act, useState } from "react";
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

it("Enter on Cancel or on a box in the dialog is that control's own, and ticking the box keeps the focus there", async () => {
  const onConfirm = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  // Like the close guard: `onConfirm` is a new function after each tick.
  function Guard() {
    const [never, setNever] = useState(false);
    return (
      <ConfirmDialog message="Close it?" onConfirm={() => onConfirm(never)} onCancel={() => {}}>
        <input type="checkbox" data-testid="never" checked={never} onChange={(e) => setNever(e.target.checked)} />
      </ConfirmDialog>
    );
  }
  await act(async () => root.render(<Guard />));
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  expect(document.activeElement, "the accept button takes the focus once, on mount").toBe(q("confirm-accept"));
  const enter = () => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  act(() => q("confirm-cancel").focus());
  enter();
  expect(onConfirm).not.toHaveBeenCalled();
  act(() => q("never").focus());
  enter();
  expect(onConfirm).not.toHaveBeenCalled();
  act(() => q("never").click());
  expect((q("never") as HTMLInputElement).checked).toBe(true);
  expect(document.activeElement, "ticking the box leaves the focus on it").toBe(q("never"));
  act(() => q("confirm-accept").focus());
  enter();
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith(true);
  await act(async () => root.unmount());
  host.remove();
});
