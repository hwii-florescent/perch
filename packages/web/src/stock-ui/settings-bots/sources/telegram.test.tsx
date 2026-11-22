// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { BotsSettingsProps, SettingsBot } from "@perch/sdk";
import BotsSettings from "../main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (over: Partial<SettingsBot> = {}): SettingsBot => ({
  id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now",
  allowlist: [], sources: [{ kind: "telegram" }], state: "running",
  secrets: [{ source: "telegram", slot: "botToken", set: true }], ...over,
});

it("the Telegram source says how to set it up and shows what its last read found wrong", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = { save: vi.fn(), setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() };
  const props = (bots: SettingsBot[]): BotsSettingsProps => ({
    connected: true, available: true, bots, error: null, projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }], actions,
  });
  act(() => root.render(<BotsSettings {...props([bot()])} />));
  act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Edit")!.click());
  const q = (id: string) => host.querySelector(`[data-testid="${id}"]`);
  expect(q("bot-telegram-help")?.textContent).toContain("@BotFather");
  expect(q("bot-telegram-help")?.textContent).toContain("Privacy Mode");
  expect(q("bot-problem-telegram")).toBeNull();
  const webhook = "This bot token has a webhook set, so Telegram sends its messages there and Perch cannot read them.";
  act(() => root.render(<BotsSettings {...props([bot({ sourceProblems: { telegram: webhook } })])} />));
  expect(q("bot-problem-telegram")?.textContent).toBe(webhook);
  act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Done")!.click());
  act(() => root.unmount());
  host.remove();
});
