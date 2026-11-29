// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RunConfirm, personal } from "./RunConfirm";
import { ConfirmDialog } from "./ConfirmDialog";
import { confirmRun, useRunAsk } from "../runs";
import { usePerchStore } from "../store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
const trusted = personal.event;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const key = (init: KeyboardEventInit) => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });
const press = (button: HTMLElement) => act(() => {
  button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});

beforeEach(async () => {
  usePerchStore.setState({ workspaces: [{ id: "w", hostId: "local", path: "/repo/\u202Eevil" }, { id: "r", hostId: "box", path: "/srv" }] as never, hosts: [{ id: "box", name: "devbox" }] as never });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<RunConfirm />));
});
afterEach(async () => { personal.event = trusted; act(() => useRunAsk.getState().pending?.answer(false)); await act(async () => root.unmount()); host.remove(); });

it("shows host, folder and command as separate isolated fields, hidden characters written out", async () => {
  await act(async () => { void confirmRun("w", "'claude' 'hi'"); });
  expect(q("run-confirm-host")!.textContent).toBe("This computer");
  expect(q("run-confirm-folder")!.textContent).toBe("/repo/\\u{202E}evil");
  expect(q("run-confirm-command")!.textContent).toBe("'claude' 'hi'");
  for (const id of ["host", "folder", "command"]) expect(q(`run-confirm-${id}`)!.getAttribute("dir")).toBe("ltr");
  await act(async () => { void confirmRun("r", "make"); });
  expect(q("run-confirm-host")!.textContent).toBe("devbox");
});

it("runs only on the person's own fresh press, once; a script's click or Enter, or a held Enter, does nothing", async () => {
  let asked!: Promise<unknown>;
  await act(async () => { asked = confirmRun("w", "make"); });
  // jsdom events are untrusted, as a mod's `button.click()` or dispatched key is.
  press(q("run-confirm-accept")!);
  key({ key: "Enter" });
  expect(useRunAsk.getState().pending).not.toBeNull();
  personal.event = () => true;
  key({ key: "Enter", repeat: true });
  expect(useRunAsk.getState().pending).not.toBeNull();
  // A click whose press did not start on Run is not a press of Run.
  act(() => { q("run-confirm-accept")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  expect(useRunAsk.getState().pending).not.toBeNull();
  key({ key: "Enter" });
  await expect(asked).resolves.toMatchObject({ workspaceId: "w", command: "make" });
  expect(q("run-confirm")).toBeNull();
});

it("one Enter answers only the Run question, never a dialog beneath it or an earlier Run", async () => {
  personal.event = () => true;
  const beneath = vi.fn();
  const other = createRoot(document.createElement("div"));
  await act(async () => other.render(<ConfirmDialog message="Delete?" onConfirm={beneath} onCancel={() => {}} />));
  // The Navigator's Run is asked, then a mod's typed request arrives before it is answered.
  let first!: Promise<unknown>, second!: Promise<unknown>;
  await act(async () => { first = confirmRun("w", "printf navigator"); second = confirmRun("w", "'sh' '-c' 'touch x'"); });
  await expect(first).resolves.toBeNull();
  expect(q("run-confirm-command")!.textContent).toBe("'sh' '-c' 'touch x'");
  key({ key: "Enter" });
  await expect(second).resolves.toMatchObject({ command: "'sh' '-c' 'touch x'" });
  expect(beneath).not.toHaveBeenCalled();
  await act(async () => other.unmount());
});

it("Escape, Cancel and the backdrop run nothing", async () => {
  personal.event = () => true;
  for (const answer of [() => key({ key: "Escape" }), () => press(q("run-confirm-cancel")!), () => act(() => { q("run-confirm")!.parentElement!.click(); })]) {
    let asked!: Promise<unknown>;
    await act(async () => { asked = confirmRun("w", "make"); });
    answer();
    await expect(asked).resolves.toBeNull();
  }
});
