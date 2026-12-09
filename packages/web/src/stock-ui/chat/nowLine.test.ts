import { expect, it } from "vitest";
import { nowLine } from "./nowLine";

const base = { connected: true, exited: false, ready: true, waiting: false, asking: false, working: false };

it("says nothing while ready, and never shows unknown as ready", () => {
  expect(nowLine(base)).toBeNull();
  expect(nowLine({ ...base, connected: false, exited: true })).toEqual({ text: "Reconnecting…", tone: "alert" });
  expect(nowLine({ ...base, exited: true })).toEqual({ text: "CLI exited", tone: "alert" });
  expect(nowLine({ ...base, ready: false })).toEqual({ text: "Connecting to CLI…", tone: "quiet" });
});

it("says nothing about a bot lead the core has not yet answered for, never connecting and never stopped", () => {
  expect(nowLine({ ...base, ready: false, checking: true })).toBeNull();
  expect(nowLine({ ...base, ready: false, checking: true, stopped: true })!.text).toMatch(/^This bot is stopped/);
  expect(nowLine({ ...base, ready: false, checking: true, connected: false })!.text).toBe("Reconnecting…");
});

it("says a stopped bot has no CLI to connect to, and how to start it", () => {
  const stopped = { ...base, ready: false, stopped: true };
  expect(nowLine(stopped)!.text).toBe("This bot is stopped. Start it from its menu in the sidebar or in Settings > Bots.");
  expect(nowLine({ ...stopped, connected: false })!.text).toBe("Reconnecting…");
  expect(nowLine({ ...stopped, ready: true })).toBeNull();
});

it("says the CLI waits on the person, and what a running turn is doing", () => {
  expect(nowLine({ ...base, working: true, waiting: true, asking: true })).toEqual({ text: "Waiting for you — answer below", tone: "needs" });
  expect(nowLine({ ...base, waiting: true })!.text).toBe("Waiting for you — answer in Terminal");
  expect(nowLine({ ...base, working: true, activity: "Running npm test" })).toEqual({ text: "Working", detail: "Running npm test", tone: "quiet" });
  expect(nowLine({ ...base, working: true })!.detail).toBeUndefined();
});
