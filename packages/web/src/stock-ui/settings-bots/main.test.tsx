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
  return { q, button, type, render, actions, done, unmount: () => { root.unmount(); host.remove(); } };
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

it("opens at the bot asked for or at New bot, once the list is there, and at the plain page for one that is gone", () => {
  const bots = [bot(), bot({ id: "b2", name: "Night" })];
  const t = mount({ open: "b2", bots: null });
  expect(t.q("bot-editor")).toBeNull();
  t.render({ bots });
  expect(t.q("bot-editor")?.textContent).toContain("Edit Night");
  act(() => t.button("Done").click());
  t.render({ bots: [...bots] });
  expect(t.q("bot-editor")).toBeNull();
  t.done();
  const fresh = mount({ open: "new", bots });
  expect(fresh.q("bot-editor")?.textContent).toContain("New bot");
  fresh.done();
  // One that is gone, with nothing unsaved in the editor the page was left with.
  const left = mount({ open: "b2", bots });
  act(() => left.unmount());
  const gone = mount({ open: "b9", bots });
  expect(gone.q("bot-editor")).toBeNull();
  expect(gone.q("bot-b2")).not.toBeNull();
  gone.done();
});

it("opening another bot or New bot keeps a draft's unsaved changes, says so, and opens it once they are saved or cancelled", async () => {
  const bots = [bot(), bot({ id: "b2", name: "Night" })];
  const name = () => [...document.querySelectorAll<HTMLInputElement>("[data-testid=bot-editor] input")].find((input) => /Triage|Night/.test(input.value))!;
  const left = mount({ bots });
  act(() => left.button("Edit").click());
  // The page is left with the editor open, and nothing changed in it: another bot may take its place.
  act(() => left.unmount());
  const looked = mount({ open: "b2", bots });
  expect(name().value).toBe("Night");
  looked.type(name(), "Night watch");
  act(() => looked.unmount());

  for (const [open, other] of [["b1", "Triage"], ["new", "a new bot"]]) {
    const t = mount({ open, bots });
    expect(name().value).toBe("Night watch");
    expect(t.q("bot-kept-draft")?.textContent).toBe(`Unsaved changes to Night watch. Save or cancel them to open ${other}.`);
    act(() => t.unmount());
  }
  expect(document.querySelector("[data-testid=bot-editor]")).toBeNull();
  // The bot it belongs to opens on it, with nothing to say.
  const own = mount({ open: "b2", bots });
  expect([name().value, own.q("bot-kept-draft")]).toEqual(["Night watch", null]);
  act(() => own.unmount());

  const t = mount({ open: "b1", bots });
  // Typed back to what it was for a moment, it is still the one being edited.
  t.type(name(), "Night");
  expect([name().value, t.q("bot-kept-draft")?.textContent]).toEqual(["Night", "Press Done to open Triage."]);
  t.type(name(), "Night watch");
  // What is typed while a Save is out stays, and nothing closes the editor until it answers.
  let answer = (_: object) => {};
  t.actions.save.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  act(() => t.q("bot-save")!.click());
  expect(t.button("Cancel").disabled).toBe(true);
  t.type(name(), "Night owl");
  await act(async () => answer({}));
  expect([name().value, t.button("Cancel").disabled]).toEqual(["Night owl", false]);
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b2", name: "Night owl" }));
  expect([name().value, t.q("bot-kept-draft")]).toEqual(["Triage", null]);
  act(() => t.unmount());

  // Triage's editor was left with nothing changed: opened again, it says what the core has by now.
  const newer = mount({ open: "b1", bots: [bot({ name: "Triage two" }), bots[1]!] });
  expect(name().value).toBe("Triage two");
  newer.done();
});

it("a new bot that was saved has nothing unsaved, however the core keeps it, and one with only its agent chosen has", async () => {
  const night = bot({ id: "b2", name: "Night" });
  const agents = [{ id: "claude", label: "Claude" }, { id: "codex", label: "Codex" }];
  // The form waits for the agents, since a new bot starts with the first.
  const t = mount({ open: "new", bots: [night], agents: [] });
  expect(t.q("bot-editor")).toBeNull();
  t.render({ agents });
  t.type(document.querySelector<HTMLInputElement>("[data-testid=bot-editor] input")!, " Triage ");
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenCalledWith(expect.objectContaining({ agent: "claude" }));
  expect(t.button("Done")).toBeDefined();
  act(() => t.unmount());
  const other = mount({ open: "b2", bots: [night, bot({ sources: [{ kind: "telegram", config: {} }] })], agents });
  expect(other.q("bot-editor")?.textContent).toContain("Edit Night");
  other.done();

  const fresh = mount({ open: "new", bots: [night], agents });
  expect(fresh.button("Cancel")).toBeDefined();
  act(() => fresh.q("bot-field-agent")!.click());
  act(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent === "Codex")!.click());
  act(() => fresh.unmount());
  const after = mount({ open: "b2", bots: [night], agents });
  expect(after.q("bot-kept-draft")?.textContent).toContain("Unsaved changes to a new bot.");
  act(() => after.button("Cancel").click());
  expect(after.q("bot-editor")?.textContent).toContain("Edit Night");
  after.done();
});

it("a new bot's Save is sent once, also when the page is left while it is out, and its editor stays until Done", async () => {
  const night = bot({ id: "b2", name: "Night" });
  let answer = (_: object) => {};
  const t = mount({ open: "new", bots: [night] });
  t.type(t.q("bot-field-name") as HTMLInputElement, "Triage");
  t.actions.save.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  act(() => t.q("bot-save")!.click());
  act(() => t.unmount());
  const back = mount({ open: "b2", bots: [night] });
  expect([(back.q("bot-save") as HTMLButtonElement).disabled, back.button("Cancel").disabled]).toEqual([true, true]);
  await act(async () => answer({ id: "b9" }));
  const both = [night, bot({ id: "b9" })];
  // The connection drops and returns: only Done opens the bot asked for.
  for (const bots of [both, null, both]) back.render({ bots });
  expect(back.q("bot-kept-draft")?.textContent).toBe("Press Done to open Night.");
  act(() => back.button("Done").click());
  expect(back.q("bot-editor")?.textContent).toContain("Edit Night");
  back.done();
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

/** Choose `text` as a file in the hidden file input `testId`, as the system's Open panel would. */
function choose(input: HTMLInputElement, text: string) {
  Object.defineProperty(input, "files", { configurable: true, value: [new File([text], "chosen.md", { type: "text/markdown" })] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

it("the form offers the agent's models with free text, its efforts only when it has some, and Import... and Browse... copy a chosen file", async () => {
  const importFile = vi.fn().mockResolvedValue({});
  const t = mount({
    bots: [bot({ home: "/Users/me/.perch/bots/triage", memoryId: "bot:triage" })],
    agents: [{ id: "claude", label: "Claude" }, { id: "pi", label: "Pi" }],
    models: { claude: [{ id: "claude-haiku-4-5", label: "Haiku" }] },
    efforts: { claude: ["low", "high"] },
  });
  t.actions.save.mockResolvedValue({});
  Object.assign(t.actions, { importFile });
  t.render({ actions: { ...t.actions, importFile } });
  act(() => t.button("Edit").click());
  expect(t.q("bot-connector-chat")?.textContent).toContain("Always on");
  expect(t.q("bot-field-effort")).not.toBeNull();
  expect(t.q("bot-soul")?.textContent).toContain("/Users/me/.perch/bots/triage");
  expect(t.q("bot-field-project")?.textContent).toContain("perch");
  t.type(t.q("bot-field-model") as HTMLInputElement, "my-own-model");
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenLastCalledWith(expect.objectContaining({ model: "my-own-model" }));
  act(() => t.button("Edit").click());
  // No path is typed: each button opens the file input, whose chosen file's text is sent.
  const soul = t.q("bot-soul-import-input") as HTMLInputElement;
  expect(soul.type).toBe("file");
  let opened = 0;
  soul.click = () => { opened += 1; };
  act(() => t.q("bot-soul-import")!.click());
  expect(opened).toBe(1);
  await act(async () => { choose(soul, "I answer in haiku."); await new Promise((r) => setTimeout(r, 0)); });
  expect(importFile).toHaveBeenCalledWith("b1", "soul", "I answer in haiku.");
  importFile.mockResolvedValueOnce({ error: "MEMORY.md is longer than Perch keeps." });
  await act(async () => { choose(t.q("bot-memory-browse-input") as HTMLInputElement, "2026-11-26: a fact."); await new Promise((r) => setTimeout(r, 0)); });
  expect(importFile).toHaveBeenLastCalledWith("b1", "memory", "2026-11-26: a fact.");
  expect(t.q("bot-home-error")?.textContent).toContain("longer than");
  expect(t.q("bot-memory-open")).toBeNull();
  // Beside Browse: what the memory holds reaches the provider, and taking it out later does not take that back.
  expect(t.q("bot-memory")?.textContent).toContain("does not take back what was already sent");
  // A file the client cannot read says why beside the control, and nothing is sent.
  const sent = importFile.mock.calls.length;
  const unreadable = t.q("bot-soul-import-input") as HTMLInputElement;
  const broken = new File(["x"], "soul.md");
  broken.text = () => Promise.reject(new Error("The file changed after you picked it. Pick it again."));
  await act(async () => {
    Object.defineProperty(unreadable, "files", { configurable: true, value: [broken] });
    unreadable.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(t.q("bot-home-error")?.textContent).toContain("changed after you picked it");
  await act(async () => { choose(t.q("bot-memory-browse-input") as HTMLInputElement, "x".repeat(64_001)); await new Promise((r) => setTimeout(r, 0)); });
  expect(t.q("bot-home-error")?.textContent).toContain("too long");
  expect(importFile.mock.calls.length).toBe(sent);
  t.done();
  // A core without homes offers neither, even for a bot that has a home.
  const pi = mount({ bots: [bot({ agent: "pi", memoryId: "bot:triage" })], efforts: { claude: ["low"] } });
  act(() => pi.button("Edit").click());
  expect(pi.q("bot-field-effort")).toBeNull();
  expect(pi.q("bot-soul-edit")).not.toBeNull();
  expect(pi.q("bot-soul-import")).toBeNull();
  expect(pi.q("bot-memory-browse")).toBeNull();
  pi.done();
});

it("a new bot kept with an error keeps its id, so the next Save edits it instead of making another", async () => {
  const t = mount({ bots: [] });
  t.actions.save.mockResolvedValueOnce({ id: "b9", error: "Perch could not make the bot's home folder." });
  act(() => t.q("bot-new")!.click());
  t.type(t.q("bot-field-name") as HTMLInputElement, "Triage");
  await act(async () => t.q("bot-save")!.click());
  expect(t.q("bot-editor-error")?.textContent).toContain("home folder");
  t.actions.save.mockResolvedValueOnce({ id: "b9" });
  await act(async () => t.q("bot-save")!.click());
  expect(t.actions.save).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b9", name: "Triage" }));
  t.done();
});
