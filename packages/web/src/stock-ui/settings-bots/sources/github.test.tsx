// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { BotsSettingsProps, SettingsBot } from "@perch/sdk";
import BotsSettings from "../main";
import { parseRepositories } from "./github";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (over: Partial<SettingsBot> = {}): SettingsBot => ({
  id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now",
  allowlist: [], sources: [{ kind: "github", config: { repositories: ["octo/app"] } }], state: "running",
  secrets: [{ source: "github", slot: "token", set: true }], ...over,
});

it("the GitHub source keeps its repositories, label and failed checks in the bot's draft and saves them", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { save: vi.fn().mockResolvedValue({}), setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() };
  const props: BotsSettingsProps = {
    connected: true, available: true, bots: [bot()], error: null, projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }], actions,
  };
  act(() => root.render(<BotsSettings {...props} />));
  act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Edit")!.click());
  const q = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`)!;
  const type = (input: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(q("bot-github-help").textContent).toContain("fine-grained personal access token");
  expect(q<HTMLInputElement>("bot-github-repositories").value).toBe("octo/app");
  expect(q("bot-source-github").textContent).toContain("GitHub logins");
  type(q<HTMLInputElement>("bot-github-repositories"), "octo/app, octo/site");
  type(q<HTMLInputElement>("bot-github-label"), "perch");
  act(() => q<HTMLInputElement>("bot-github-checks").click());
  type(q<HTMLInputElement>("bot-allow-github"), "alice, bob");
  await act(async () => q("bot-save").click());
  const saved = actions.save.mock.calls[0]![0];
  expect(saved.sources).toEqual([{ kind: "github", config: { repositories: ["octo/app", "octo/site"], label: "perch", checks: true } }]);
  expect(saved.allowlist).toEqual([{ source: "github", userId: "alice" }, { source: "github", userId: "bob" }]);
  // An emptied label is no label, not an empty one.
  act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Edit")?.click());
  type(q<HTMLInputElement>("bot-github-label"), " ");
  await act(async () => q("bot-save").click());
  expect(actions.save.mock.calls.at(-1)![0].sources[0].config).not.toHaveProperty("label");
  act(() => root.unmount());
  host.remove();
});

it("GitHub people are shown by login, kept by the core's account id, and a login saved before ids is named to add again", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { save: vi.fn().mockResolvedValue({}), setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() };
  const allowlist = [{ source: "github", userId: "11", name: "alice" }, { source: "github", userId: "bob" }];
  const props: BotsSettingsProps = {
    connected: true, available: true, bots: [bot({ allowlist })], error: null, projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }], actions,
  };
  act(() => root.render(<BotsSettings {...props} />));
  act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Edit")!.click());
  const q = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`)!;
  expect(q<HTMLInputElement>("bot-allow-github").value).toBe("alice, bob");
  expect(q("bot-github-legacy").textContent).toContain("bob: saved before Perch kept GitHub account ids");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(q("bot-allow-github"), "alice, bob, carol");
    q("bot-allow-github").dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => q("bot-save").click());
  expect(actions.save.mock.calls[0]![0].allowlist).toEqual([...allowlist, { source: "github", userId: "carol" }]);
  act(() => root.unmount());
  host.remove();
});

it("repositories are split on commas and spaces", () => {
  expect(parseRepositories(" octo/app,octo/site  octo/x ,")).toEqual(["octo/app", "octo/site", "octo/x"]);
});
