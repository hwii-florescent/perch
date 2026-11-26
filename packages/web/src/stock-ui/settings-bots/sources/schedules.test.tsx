// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { BotsSettingsProps, SettingsBot } from "@perch/sdk";
import BotsSettings from "../main";
import { lastTriggered } from "./schedules";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const digest = { id: "s1", name: "Digest", days: [1, 3], time: "09:00", prompt: "Summarise the PRs.", target: { source: "telegram", threadId: "-100" } };
const bot: SettingsBot = {
  id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now", allowlist: [], state: "stopped", secrets: [],
  sources: [{ kind: "telegram" }, { kind: "schedule", config: { schedules: [digest] } }], scheduleRuns: { s1: Date.UTC(2026, 10, 23, 14, 0) },
};

it("a schedule shows when it was last triggered, and Save sends its days, time, prompt and chat as the schedule source's settings", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const save = vi.fn().mockResolvedValue({});
  const props: BotsSettingsProps = {
    connected: true, available: true, bots: [bot], error: null, projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }],
    actions: { save, setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() },
  };
  act(() => root.render(<BotsSettings {...props} />));
  const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)!;
  const field = (label: string) => host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => button("Edit").click());
  expect(host.querySelector("[data-testid=bot-schedule-last-s1]")?.textContent).toBe(lastTriggered(bot.scheduleRuns!.s1));
  expect(lastTriggered(undefined)).toBe("Not triggered yet");
  expect(field("Mon for Digest").getAttribute("aria-pressed")).toBe("true");
  expect(field("Tue for Digest").getAttribute("aria-pressed")).toBe("false");
  expect(field("Time of Digest").type).toBe("time");

  act(() => host.querySelector<HTMLButtonElement>("[data-testid=bot-schedule-add]")!.click());
  const added = host.querySelectorAll("[data-testid^=bot-schedule-s]")[1] as HTMLElement;
  const id = added.dataset.testid!.replace("bot-schedule-", "");
  expect(added.textContent).toContain("Not triggered yet");
  type(field("Name of Schedule 2"), "Standup");
  type(field("Time of Standup"), "08:30");
  type(host.querySelector<HTMLTextAreaElement>('[aria-label="Prompt of Standup"]')!, "What is blocked?");
  type(field("Chat id for Standup"), " 42 ");
  act(() => field("Sat for Standup").click());
  act(() => field("Mon for Standup").click());
  act(() => host.querySelector<HTMLButtonElement>("[data-testid=bot-save]")!.click());
  await act(async () => {});
  const sent = save.mock.calls[0]![0].sources.find((source: { kind: string }) => source.kind === "schedule").config.schedules;
  expect(sent).toEqual([digest, { id, name: "Standup", days: [2, 3, 4, 5, 6], time: "08:30", prompt: "What is blocked?", target: { source: "telegram", threadId: "42" } }]);

  // Save closed the editor; open it again and remove the schedule.
  act(() => button("Edit").click());
  act(() => button("Remove").click());
  expect(host.querySelector("[data-testid=bot-schedules]")?.textContent).toContain("No schedules yet.");
  act(() => host.querySelector<HTMLButtonElement>("[data-testid=bot-save]")!.click());
  await act(async () => {});
  expect(save.mock.calls[1]![0].sources[1].config.schedules).toEqual([]);
  act(() => root.unmount());
  host.remove();
});
