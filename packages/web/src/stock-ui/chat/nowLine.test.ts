import { expect, it } from "vitest";
import { nowLine } from "./nowLine";

const base = { connected: true, exited: false, ready: true, waiting: false, asking: false, working: false };

it("says nothing while ready, and never shows unknown as ready", () => {
  expect(nowLine(base)).toBeNull();
  expect(nowLine({ ...base, connected: false, exited: true })).toEqual({ text: "Reconnecting…", tone: "alert" });
  expect(nowLine({ ...base, exited: true })).toEqual({ text: "CLI exited", tone: "alert" });
  expect(nowLine({ ...base, ready: false })).toEqual({ text: "Connecting to CLI…", tone: "quiet" });
});

it("says the CLI waits on the person, and what a running turn is doing", () => {
  expect(nowLine({ ...base, working: true, waiting: true, asking: true })).toEqual({ text: "Waiting for you — answer below", tone: "needs" });
  expect(nowLine({ ...base, waiting: true })!.text).toBe("Waiting for you — answer in Terminal");
  expect(nowLine({ ...base, working: true, activity: "Running npm test" })).toEqual({ text: "Working", detail: "Running npm test", tone: "quiet" });
  expect(nowLine({ ...base, working: true })!.detail).toBeUndefined();
});
