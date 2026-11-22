import { describe, expect, it } from "vitest";
import type { NativeUiSnapshot } from "@perch/shared";
import { blocksOf, PAGE, RENDERED, slid, WINDOW, windowAround, windowOf, windowStart, type DrawnWindow } from "./transcript";

const snapshot = (extra: Partial<NativeUiSnapshot>): NativeUiSnapshot => ({ version: 1, revision: 1, pid: 1, providerSessionId: "s", cwd: "/", model: null, running: false, messages: [], truncated: false, ...extra });

describe("blocksOf", () => {
  it("draws the core's projection as sent", () => {
    const blocks = [{ kind: "message" as const, id: "u", turn: "u" }];
    expect(blocksOf(snapshot({ transcript: { blocks } }))).toBe(blocks);
  });

  it("shows an older core's messages unfolded, without tool rows", () => {
    const message = (id: string, role: string, text = "") => ({ id, role, text, thinking: "", tools: [] });
    const blocks = blocksOf(snapshot({ messages: [message("u", "user", "hi"), message("a", "assistant"), message("r", "toolResult", "out"), message("b", "assistant", "done")] }));
    expect(blocks.map((block) => block.id)).toEqual(["u", "b"]);
    expect(blocksOf(null)).toEqual([]);
  });
});

describe("the drawn window", () => {
  const ids = (length: number) => Array.from({ length }, (_, n) => ({ id: `b${n}` }));
  const at = (blocks: { id: string }[], win: DrawnWindow | null) => windowOf(blocks, win);

  it("draws the newest blocks at first", () => {
    expect(windowStart(10, 0)).toBe(0);
    expect(windowStart(1500, 0)).toBe(1500 - RENDERED);
    expect(at(ids(1500), null)).toEqual({ from: 1500 - RENDERED, to: 1500 });
  });

  it("slides a bounded window towards older messages, one side at a time, however far the reader goes", () => {
    const blocks = ids(1500);
    let win: DrawnWindow | null = null;
    let widest = 0;
    for (let step = 0; step < 100; step++) {
      const drawn = at(blocks, win);
      widest = Math.max(widest, drawn.to - drawn.from);
      const next = slid(blocks, drawn, { nearTop: true, nearEnd: false, upper: true });
      if (next === undefined) break;
      const after = at(blocks, next);
      // Only the top moved, or only the end: the host keeps the place for one change at a time.
      expect(after.from === drawn.from || after.to === drawn.to).toBe(true);
      win = next;
    }
    expect(at(blocks, win).from).toBe(0);
    expect(widest).toBeLessThanOrEqual(WINDOW + PAGE);
    expect(at(blocks, win).to - at(blocks, win).from).toBeLessThanOrEqual(WINDOW);
  });

  it("slides back down to the newest and lets the window go once it reaches them", () => {
    const blocks = ids(1500);
    let win: DrawnWindow | null = windowAround(blocks, 10);
    for (let step = 0; step < 100 && win; step++) {
      const next = slid(blocks, at(blocks, win), { nearTop: false, nearEnd: true, upper: false });
      if (next === undefined) break;
      expect(at(blocks, next).to - at(blocks, next).from).toBeLessThanOrEqual(WINDOW + PAGE);
      win = next;
    }
    expect(win?.last).toBeNull();
    expect(at(blocks, win).to).toBe(1500);
  });

  it("keeps its blocks as messages arrive, and brings an old block into view with a bounded window", () => {
    const blocks = ids(1500);
    const win = windowAround(blocks, 100);
    expect(at(blocks, win)).toEqual({ from: 95, to: 95 + WINDOW });
    expect(at([...blocks, { id: "new" }], win)).toEqual({ from: 95, to: 95 + WINDOW });
    expect(at(blocks.slice(200), win)).toEqual(at(blocks.slice(200), null));
  });
});
