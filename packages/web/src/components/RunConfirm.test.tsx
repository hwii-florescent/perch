// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RunConfirm, personal } from "./RunConfirm";
import { ConfirmDialog } from "./ConfirmDialog";
import { confirmRun, useRunAsk, type RunQuestion } from "../runs";
import { BROWSER_COVERS } from "../browserNative";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
const trusted = personal.event;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const key = (init: KeyboardEventInit) => act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });
const press = (button: HTMLElement) => act(() => {
  button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
let n = 0;
/** A question as the core answers `workspace.run.ask`. */
const question = (extra: Partial<RunQuestion> = {}): RunQuestion => ({ requestId: `r${++n}`, hostId: "local", host: "This computer", folder: "/repo", command: "make", ...extra });
const ask = (extra: Partial<RunQuestion> = {}) => { let answer!: Promise<boolean>; act(() => { answer = confirmRun(question(extra)); }); return answer; };

beforeEach(async () => {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<RunConfirm />));
});
afterEach(async () => { personal.event = trusted; act(() => { for (const q of useRunAsk.getState().queue) q.answer(false); }); await act(async () => root.unmount()); host.remove(); });

it("shows the host, folder and each argument on its own, in stored order, hidden characters written out, nothing cut", async () => {
  const long = `--prompt=${"x".repeat(3000)}end`;
  void ask({ folder: "/repo/\u202Eevil", command: undefined, argv: ["claude", "fix it's bug", "שלום, world", long] });
  expect(q("run-confirm-host")!.textContent).toBe("This computer");
  expect(q("run-confirm-folder")!.textContent).toBe("/repo/\\u{202E}evil");
  expect(q("run-confirm-program")!.textContent).toBe("claude");
  expect([1, 2, 3].map((i) => q(`run-confirm-arg-${i}`)!.textContent)).toEqual(["fix it's bug", "שלום, world", long]);
  // Right-to-left letters keep the order their characters run in: no bidi reordering inside a field.
  for (const id of ["host", "folder", "program", "arg-2"]) {
    const field = q(`run-confirm-${id}`)!;
    expect([field.getAttribute("dir"), field.style.direction, field.style.unicodeBidi]).toEqual(["ltr", "ltr", "isolate-override"]);
  }
  expect(q("run-confirm-command")).toBeNull();
  act(() => useRunAsk.getState().queue[0]!.answer(false));
  void ask({ host: "devbox", command: "printf '%s' \"a b\"" });
  expect(q("run-confirm-host")!.textContent).toBe("devbox");
  expect(q("run-confirm-command")!.textContent).toBe("printf '%s' \"a b\"");
});

it("opens on Cancel and runs only on the person's own fresh press of Run; a script's click or Enter, or a held Enter, does nothing", async () => {
  const answer = ask();
  expect(document.activeElement).toBe(q("run-confirm-cancel"));
  // jsdom events are untrusted, as a mod's `button.click()` or dispatched key is.
  press(q("run-confirm-accept")!);
  q("run-confirm-accept")!.focus();
  key({ key: "Enter" });
  expect(useRunAsk.getState().queue).toHaveLength(1);
  personal.event = () => true;
  key({ key: "Enter", repeat: true });
  expect(useRunAsk.getState().queue).toHaveLength(1);
  // A click whose press did not start on Run is not a press of Run.
  act(() => { q("run-confirm-accept")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  expect(useRunAsk.getState().queue).toHaveLength(1);
  key({ key: "Enter" });
  await expect(answer).resolves.toBe(true);
  expect(q("run-confirm")).toBeNull();
});

it("Enter on a new question runs nothing; Tab moves only between its buttons, and Enter from anywhere else does nothing", async () => {
  personal.event = () => true;
  let answer = ask();
  key({ key: "Enter" });
  await expect(answer).resolves.toBe(false);
  answer = ask();
  key({ key: "Tab" });
  expect(document.activeElement).toBe(q("run-confirm-accept"));
  key({ key: "Tab" });
  expect(document.activeElement).toBe(q("run-confirm-cancel"));
  key({ key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(q("run-confirm-accept"));
  // Focus taken out of the dialog (a click elsewhere, a page script): Enter answers nothing.
  act(() => (document.activeElement as HTMLElement).blur());
  key({ key: "Enter" });
  expect(useRunAsk.getState().queue).toHaveLength(1);
  press(q("run-confirm-accept")!);
  await expect(answer).resolves.toBe(true);
});

it("a request that arrives while one is up waits: it never takes over the shown one's buttons and opens on Cancel", async () => {
  personal.event = () => true;
  const beneath = vi.fn();
  const other = createRoot(document.createElement("div"));
  await act(async () => other.render(<ConfirmDialog message="Delete?" onConfirm={beneath} onCancel={() => {}} />));
  // The Navigator's Run is up and Run focused; a mod's typed request arrives before it is answered.
  const first = ask({ command: "printf navigator" });
  key({ key: "Tab" });
  act(() => { q("run-confirm-accept")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
  const second = ask({ command: undefined, argv: ["sh", "-c", "touch x"] });
  expect(q("run-confirm-command")!.textContent).toBe("printf navigator");
  key({ key: "Enter" });
  await expect(first).resolves.toBe(true);
  // The newcomer: its own buttons, Cancel focused, no press carried over from the first.
  expect(q("run-confirm-program")!.textContent).toBe("sh");
  expect(document.activeElement).toBe(q("run-confirm-cancel"));
  act(() => { q("run-confirm-accept")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  expect(useRunAsk.getState().queue).toHaveLength(1);
  key({ key: "Enter" });
  await expect(second).resolves.toBe(false);
  expect(beneath).not.toHaveBeenCalled();
  await act(async () => other.unmount());
});

it("Escape, Cancel and the backdrop run nothing; in the desktop app it covers a browser tab's page", async () => {
  personal.event = () => true;
  for (const answer of [() => key({ key: "Escape" }), () => press(q("run-confirm-cancel")!), () => act(() => { q("run-confirm")!.parentElement!.click(); })]) {
    const asked = ask();
    answer();
    await expect(asked).resolves.toBe(false);
  }
  void ask();
  expect(q("run-confirm")!.matches(BROWSER_COVERS)).toBe(true);
});
