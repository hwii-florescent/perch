// @vitest-environment jsdom
import { expect, it } from "vitest";
import { botsLifecycleKey } from "./settingsRoutes";

const lead = { id: "lead", status: "idle", chatProviderId: "claude" };

it("Settings > Bots asks again when a sub-session appears under a bot's lead, or the lead's agent quits, and not otherwise", () => {
  const bots = [{ leadSessionId: "lead" }];
  const open = botsLifecycleKey(bots, [lead, { id: "other", status: "running" }]);
  expect(botsLifecycleKey(null, [lead])).toBeNull();
  // Someone else's session changing is nothing to Settings.
  expect(botsLifecycleKey(bots, [lead, { id: "other", status: "idle" }])).toBe(open);
  // A child appears while the page is open.
  const child = botsLifecycleKey(bots, [lead, { id: "c1", status: "running", parentSessionId: "lead" }]);
  expect(child).not.toBe(open);
  // It is kept as an ordinary session, or ends.
  expect(botsLifecycleKey(bots, [lead, { id: "c1", status: "running" }])).not.toBe(child);
  // The lead's agent quits.
  expect(botsLifecycleKey(bots, [{ id: "lead", status: "idle" }])).not.toBe(open);
});
