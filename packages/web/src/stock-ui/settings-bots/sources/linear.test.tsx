// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { BotsSettingsProps, SettingsBot } from "@perch/sdk";
import BotsSettings from "../main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (over: Partial<SettingsBot> = {}): SettingsBot => ({
  id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now",
  allowlist: [], sources: [{ kind: "linear", config: { team: "ENG" } }], state: "running",
  secrets: [{ source: "linear", slot: "apiKey", set: true }], ...over,
});

it("the Linear source keeps its team and label in the bot's source settings and says how to set it up", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { save: vi.fn().mockResolvedValue({ id: "b1" }), setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() };
  const props: BotsSettingsProps = {
    connected: true, available: true, bots: [bot()], error: null, projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }], actions,
  };
  act(() => root.render(<BotsSettings {...props} />));
  const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label)!;
  act(() => button("Edit").click());
  const q = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
  expect(q("bot-linear-help")?.textContent).toContain("personal API key");
  expect(q("bot-linear-help")?.textContent).toContain("the refusal row in the bot's chat shows the user id");
  expect(q<HTMLInputElement>("bot-linear-team")?.value).toBe("ENG");
  const type = (input: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  type(q<HTMLInputElement>("bot-linear-team")!, "OPS");
  type(q<HTMLInputElement>("bot-linear-label")!, "perch");
  await act(async () => q("bot-save")!.click());
  expect(actions.save).toHaveBeenCalledWith(expect.objectContaining({ sources: [{ kind: "linear", config: { team: "OPS", label: "perch" } }] }));
  expect(q("bot-editor")).toBeNull();
  act(() => root.unmount());
  host.remove();
});
