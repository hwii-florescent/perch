// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { BotsSettingsProps, SettingsBot } from "@perch/sdk";
import BotsSettings, { parseIds, UNKNOWN_START } from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (over: Partial<SettingsBot> = {}): SettingsBot => ({
  id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now",
  allowlist: [{ source: "telegram", userId: "42" }], sources: [{ kind: "telegram" }], state: "stopped",
  secrets: [{ source: "telegram", slot: "botToken", set: false }], ...over,
});

function mount(over: Partial<BotsSettingsProps> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const actions = {
    save: vi.fn().mockResolvedValue({ id: "b1" }),
    setSecret: vi.fn().mockResolvedValue({ set: true }),
    start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn(),
  };
  const props = (more: Partial<BotsSettingsProps> = {}): BotsSettingsProps => ({
    connected: true, available: true, bots: [bot()], error: null,
    projects: [{ id: "p1", name: "perch" }], agents: [{ id: "claude", label: "Claude" }], actions, ...over, ...more,
  });
  const render = (more: Partial<BotsSettingsProps> = {}) => act(() => root.render(<BotsSettings {...props(more)} />));
  render();
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)!;
  const type = (input: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // The open editor is kept for the page (`settings:bots:draft`), so a test closes it as a person would.
  const done = () => {
    const close = [...host.querySelectorAll<HTMLButtonElement>("[data-testid=bot-editor] button")].find((b) => b.textContent === "Done" || b.textContent === "Cancel");
    if (close) act(() => close.click());
    act(() => root.unmount());
    host.remove();
  };
  return { q, button, type, render, actions, done };
}

it("a bot is listed with its state; a stopped one offers Start, an unknown one says why it cannot start, and none starts by itself", () => {
  const t = mount({ bots: [bot(), bot({ id: "b2", name: "Night", state: "unknown" }), bot({ id: "b3", state: "running" })] });
  expect(t.q("bot-state-b1")?.textContent).toBe("Stopped");
  expect(t.q("bot-state-b2")?.textContent).toBe("State unknown");
  expect((t.q("bot-start-b2") as HTMLButtonElement).disabled).toBe(true);
  expect(t.q("bot-unknown-b2")?.textContent).toBe(UNKNOWN_START);
  act(() => t.q("bot-start-b2")!.click());
  expect(t.q("bot-unknown-b1")).toBeNull();
  expect(t.q("bot-start-b3")).toBeNull();
  expect(t.actions.start).not.toHaveBeenCalled();
  act(() => t.q("bot-start-b1")!.click());
  expect(t.actions.start).toHaveBeenCalledWith("b1");
  t.done();
});

it("a token field shows only whether one is set, sends the value once and forgets it", async () => {
  const t = mount();
  act(() => t.button("Edit").click());
  expect(t.q("bot-token-state-telegram-botToken")?.textContent).toBe("Not set");
  const field = document.querySelector<HTMLInputElement>('input[type="password"]')!;
  expect(field.value).toBe("");
  t.type(field, "123:SECRET");
  await act(async () => t.q("bot-token-telegram-botToken")!.querySelector<HTMLButtonElement>("button")!.click());
  expect(t.actions.setSecret).toHaveBeenCalledWith("b1", "telegram", "botToken", "123:SECRET");
  expect(field.value).toBe("");
  // The list the core sends back says Set; the page never had the value to show.
  t.render({ bots: [bot({ secrets: [{ source: "telegram", slot: "botToken", set: true }] })] });
  expect(t.q("bot-token-state-telegram-botToken")?.textContent).toBe("Set");
  expect(document.body.innerHTML).not.toContain("123:SECRET");
  await act(async () => t.button("Clear").click());
  expect(t.actions.setSecret).toHaveBeenLastCalledWith("b1", "telegram", "botToken", null);
  t.done();
});

it("a new bot starts at Ask and Post at once, and its tokens wait until it is saved", async () => {
  const t = mount({ bots: [] });
  expect(t.q("bots-empty")).not.toBeNull();
  act(() => t.q("bot-new")!.click());
  t.type(t.q("bot-field-name") as HTMLInputElement, "Support");
  act(() => t.q("bot-connector-slack")!.click());
  expect(document.querySelector('input[type="password"]')).toBeNull();
  t.type(t.q("bot-allow-slack") as HTMLInputElement, "U01, U02 U01");
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenCalledWith(expect.objectContaining({
    name: "Support", projectId: "", agent: "claude", approval: "ask", posting: "now", sources: [{ kind: "slack" }],
    allowlist: [{ source: "slack", userId: "U01" }, { source: "slack", userId: "U02" }, { source: "slack", userId: "U01" }],
  }));
  t.done();
  expect(parseIds(" a,b  c,,")).toEqual(["a", "b", "c"]);
});

it("Stop and Delete of a bot with sub-sessions ask what becomes of them", () => {
  const t = mount({ bots: [bot({ state: "running", subSessions: 2 })] });
  act(() => t.button("Stop").click());
  expect(t.actions.stop).not.toHaveBeenCalled();
  act(() => t.q("bot-stop-sub-sessions")!.click());
  expect(t.actions.stop).toHaveBeenCalledWith("b1", true, 2);
  act(() => t.button("Delete…").click());
  act(() => t.button("Keep them as sessions").click());
  expect(t.actions.remove).toHaveBeenCalledWith("b1", false, 2);
  t.done();
});

it("a sub-session that appears while Delete asks changes the question, and the answer carries the count it showed", () => {
  const t = mount({ bots: [bot({ state: "running", subSessions: 0 })] });
  act(() => t.button("Delete…").click());
  expect(document.body.textContent).toContain("Its session, transcript and home folder stay");
  t.render({ bots: [bot({ state: "running", subSessions: 1 })] });
  expect(document.body.textContent).toContain("It has 1 sub-session");
  act(() => t.q("bot-stop-sub-sessions")!.click());
  expect(t.actions.remove).toHaveBeenCalledWith("b1", true, 1);
  t.done();
});

it("an older core says it has no bots instead of showing controls", () => {
  const t = mount({ available: false });
  expect(t.q("settings-bots")?.textContent).toContain("does not run bots");
  expect(t.q("bot-new")).toBeNull();
  t.done();
});

it("every source's problem shows under it while the editor is open, and goes when the core clears it", () => {
  const kinds = ["telegram", "slack", "github", "linear"];
  const all = bot({
    sources: [{ kind: "telegram" }, { kind: "slack" }, { kind: "github", config: { repositories: ["octo/app"] } }, { kind: "linear", config: { team: "ENG" } }],
    allowlist: [],
  });
  const problems: Record<string, string> = Object.fromEntries(kinds.map((kind) => [kind, `${kind}: the token was refused`]));
  const { q, button, render, done } = mount({ bots: [all] });
  act(() => button("Edit").click());
  for (const kind of kinds) expect(q(`bot-problem-${kind}`)).toBeNull();
  render({ bots: [{ ...all, sourceProblems: problems }] });
  for (const kind of kinds) expect(q(`bot-problem-${kind}`)?.textContent).toBe(problems[kind]);
  const slack = "slack: the token was refused";
  render({ bots: [{ ...all, sourceProblems: { slack } }] });
  expect(q("bot-problem-telegram")).toBeNull();
  expect(q("bot-problem-slack")?.textContent).toBe(slack);
  done();
});

it("the form offers the agent's models with free text, its efforts only when it has some, and Import... copies a file into the soul", async () => {
  const importSoul = vi.fn().mockResolvedValue({});
  const t = mount({
    bots: [bot({ home: "/Users/me/.perch/bots/triage", memoryId: "bot:triage" })],
    agents: [{ id: "claude", label: "Claude" }, { id: "pi", label: "Pi" }],
    models: { claude: [{ id: "claude-haiku-4-5", label: "Haiku" }] },
    efforts: { claude: ["low", "high"] },
  });
  t.actions.save.mockResolvedValue({});
  Object.assign(t.actions, { importSoul });
  t.render({ actions: { ...t.actions, importSoul } });
  act(() => t.button("Edit").click());
  expect(t.q("bot-connector-chat")?.textContent).toContain("Always on");
  expect(t.q("bot-field-effort")).not.toBeNull();
  expect(t.q("bot-soul")?.textContent).toContain("/Users/me/.perch/bots/triage");
  expect(t.q("bot-field-project")?.textContent).toContain("perch");
  t.type(t.q("bot-field-model") as HTMLInputElement, "my-own-model");
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenLastCalledWith(expect.objectContaining({ model: "my-own-model" }));
  act(() => t.button("Edit").click());
  act(() => t.q("bot-soul-import-open")!.click());
  t.type(t.q("bot-soul-import-path") as HTMLInputElement, " ~/BOT.md ");
  await act(async () => t.q("bot-soul-import-run")!.click());
  expect(importSoul).toHaveBeenCalledWith("b1", "~/BOT.md");
  expect(t.q("bot-soul-import")).toBeNull();
  t.done();
  const pi = mount({ bots: [bot({ agent: "pi" })], efforts: { claude: ["low"] } });
  act(() => pi.button("Edit").click());
  expect(pi.q("bot-field-effort")).toBeNull();
  expect(pi.q("bot-soul-import-open")).toBeNull();
  pi.done();
});
