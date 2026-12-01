// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const ran = vi.hoisted(() => [] as [string, unknown][]);
vi.mock("@perch/sdk", async (original) => ({ ...(await original<object>()), runCommand: (id: string, args: unknown) => { ran.push([id, args]); return true; } }));
const { keepListed, longPress, NO_SELECTION, RowMenu, selectRows, StateBadge, WorktreeJobRows } = await import("./parts");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a sub-session's state is a dot in the pill's colour with the word as its label, and needs you is a mark of its own", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<><StateBadge dot section="working" testId="w" /><StateBadge dot section="needs" testId="n" /><StateBadge dot section="idle" testId="i" /><StateBadge section="working" testId="p" /></>));
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`);
  expect(q("w")).toMatchObject({ textContent: "" });
  expect(q("w")!.getAttribute("aria-label")).toBe("Working");
  expect(q("w")!.title).toBe("Working");
  expect(q("n")!.getAttribute("aria-label")).toBe("Needs you");
  expect(q("n")!.textContent).toBe("!");
  expect(q("n")!.className).not.toBe(q("w")!.className);
  expect(q("i")).toBeNull();
  // The lead's pill still has the word.
  expect(q("p")!.textContent).toBe("Working");
  act(() => root.unmount());
  host.remove();
});

it("a hold opens the menu, the click that ends it chooses nothing wherever it lands, and the next tap is the person's", () => {
  vi.useFakeTimers();
  try {
    const item = document.createElement("button");
    document.body.append(item);
    const chosen = vi.fn();
    item.addEventListener("click", chosen);
    const opened = vi.fn();
    const hold = longPress(opened);
    hold.onPointerDown({ pointerType: "touch", clientX: 5, clientY: 5 } as never);
    vi.advanceTimersByTime(450);
    expect(opened).toHaveBeenCalledWith(5, 5);
    // The browser's click for the lifted finger lands on the menu item now under it.
    item.click();
    expect(chosen).not.toHaveBeenCalled();
    // A real tap later: a new press, then its click.
    window.dispatchEvent(new Event("pointerdown"));
    item.click();
    expect(chosen).toHaveBeenCalledTimes(1);
    // A browser that sends no click after a hold: the next tap is still the person's.
    hold.onPointerDown({ pointerType: "touch", clientX: 5, clientY: 5 } as never);
    vi.advanceTimersByTime(450);
    window.dispatchEvent(new Event("pointerdown"));
    item.click();
    expect(chosen).toHaveBeenCalledTimes(2);
    // A mouse never holds.
    hold.onPointerDown({ pointerType: "mouse", clientX: 5, clientY: 5 } as never);
    vi.advanceTimersByTime(1000);
    expect(opened).toHaveBeenCalledTimes(2);
    item.remove();
  } finally {
    vi.useRealTimers();
  }
});

it("a row menu opened by a hold stays open when the finger lifts, and a new press outside closes it", () => {
  const row = document.createElement("div");
  document.body.append(row);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onClose = vi.fn();
  const onSelect = vi.fn();
  act(() => root.render(<RowMenu x={10} y={10} label="Workspace actions" items={[{ label: "Files", testId: "menu-files", onSelect }]} onClose={onClose} />));
  const press = (target: Element, type: string) => act(() => void target.dispatchEvent(new Event(type, { bubbles: true })));

  // Lifting the finger that held the row open: the browser's compatibility mousedown lands on the row.
  press(row, "mousedown");
  expect(onClose).not.toHaveBeenCalled();
  // A press inside the menu is the menu's own.
  press(document.querySelector("[data-testid=menu-files]")!, "pointerdown");
  expect(onClose).not.toHaveBeenCalled();
  // A new press anywhere else closes it.
  press(row, "pointerdown");
  expect(onClose).toHaveBeenCalledTimes(1);

  act(() => root.unmount());
  host.remove();
  row.remove();
});

it("selecting rows: ⌘ toggles, ⇧ takes the run from the anchor either way, a plain click clears, unlisted rows drop out", () => {
  const order = ["a", "b", "c", "d", "e"];
  let state = selectRows(NO_SELECTION, "b", { meta: true }, order);
  expect(state).toEqual({ ids: ["b"], anchor: "b" });
  state = selectRows(state, "d", { ctrl: true }, order);
  expect(state).toEqual({ ids: ["b", "d"], anchor: "d" });
  // ⌘ again takes a row out.
  expect(selectRows(state, "b", { meta: true }, order)).toEqual({ ids: ["d"], anchor: "b" });
  // ⇧ from the anchor, downwards and upwards.
  expect(selectRows(state, "e", { shift: true }, order)).toEqual({ ids: ["d", "e"], anchor: "d" });
  expect(selectRows(state, "a", { shift: true }, order)).toEqual({ ids: ["a", "b", "c", "d"], anchor: "d" });
  // ⇧ with no anchor starts one.
  expect(selectRows(NO_SELECTION, "c", { shift: true }, order)).toEqual({ ids: ["c"], anchor: "c" });
  // A plain click clears.
  expect(selectRows(state, "c", {}, order)).toBe(NO_SELECTION);
  // A row that leaves the list leaves the selection, the anchor too; nothing left is the same object.
  expect(keepListed(state, ["a", "b", "c", "e"])).toEqual({ ids: ["b"], anchor: null });
  expect(keepListed(state, order)).toBe(state);
  // ⇧ after the anchor left the list toggles instead of running from a row that is gone.
  expect(selectRows(state, "a", { shift: true }, ["a", "b", "c"])).toEqual({ ids: ["b", "a"], anchor: "a" });
});

it("a made worktree whose setup ran names its terminal until dismissed; one whose setup did not run says why", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const job = (branch: string, setup: object) => ({ id: `j-${branch}`, branch, path: `/wt/${branch}`, status: "done" as const, phase: "Created", setup });
  act(() => root.render(<WorktreeJobRows jobs={[
    job("ran", { state: "started", sessionId: "run-1" }),
    job("skip", { state: "skipped", reason: "The setup command changed after the form opened. Nothing ran." }),
  ] as never} />));
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  expect(q("worktree-job-phase-ran")!.textContent).toBe("Created; setup is running");
  expect(q("worktree-job-error-ran")).toBeNull();
  expect(q("worktree-job-retry-ran")).toBeNull();
  q("worktree-job-open-ran")!.click();
  q("worktree-job-dismiss-ran")!.click();
  expect(ran).toEqual([["session.open", { id: "run-1" }], ["worktree.dismiss", { id: "j-ran" }]]);
  expect(q("worktree-job-phase-skip")!.textContent).toBe("Created; setup did not run");
  expect(q("worktree-job-error-skip")!.textContent).toBe("The setup command changed after the form opened. Nothing ran.");
  expect(q("worktree-job-open-skip")).toBeNull();
  act(() => root.unmount());
  host.remove();
});
