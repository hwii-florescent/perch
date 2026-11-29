// @vitest-environment jsdom
import { expect, it } from "vitest";
import { confirmRun, useRunAsk } from "./runs";

const question = (requestId: string) => ({ requestId, hostId: "local", host: "This computer", folder: "/repo", command: "make" });

it("questions wait in order, each answered once; a newer one never answers or replaces the one shown", async () => {
  const first = confirmRun(question("a"));
  const second = confirmRun(question("b"));
  expect(useRunAsk.getState().queue.map((q) => q.requestId)).toEqual(["a", "b"]);
  const [a, b] = useRunAsk.getState().queue;
  a!.answer(true);
  a!.answer(false);
  await expect(first).resolves.toBe(true);
  expect(useRunAsk.getState().queue.map((q) => q.requestId)).toEqual(["b"]);
  b!.answer(false);
  await expect(second).resolves.toBe(false);
  expect(useRunAsk.getState().queue).toEqual([]);
});
