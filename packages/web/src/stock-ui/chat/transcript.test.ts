import { describe, expect, it } from "vitest";
import type { NativeUiSnapshot } from "@perch/shared";
import { blocksOf, extraFor, RENDERED, windowStart } from "./transcript";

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
  it("draws the newest blocks, more as asked, and widens to reach an older one", () => {
    expect(windowStart(10, 0)).toBe(0);
    expect(windowStart(1500, 0)).toBe(1500 - RENDERED);
    expect(windowStart(1500, RENDERED)).toBe(1500 - 2 * RENDERED);
    expect(windowStart(1500, 10_000)).toBe(0);
    const extra = extraFor(1500, 100);
    expect(windowStart(1500, extra)).toBeLessThanOrEqual(100);
    expect(windowStart(1500, extra)).toBeGreaterThan(90);
  });
});
