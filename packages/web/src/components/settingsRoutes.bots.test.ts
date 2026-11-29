// @vitest-environment jsdom
import { expect, it } from "vitest";
import { botProjects, botsLifecycleKey } from "./settingsRoutes";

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

it("Settings > Bots offers only the Projects the core says a job can run in, and the older rule from a core that says none", () => {
  const projects = [
    { id: "repo", name: "Repo", path: "/code/repo" },
    { id: "plain", name: "Plain", path: "/code/plain" },
    { id: "far", name: "Far", path: "/srv/far", hostId: "remote-1" },
  ];
  expect(botProjects(projects, [], ["repo"])).toEqual([{ id: "repo", name: "Repo" }]);
  expect(botProjects(projects, [], null).map((project) => project.id)).toEqual(["repo", "plain"]);
});
