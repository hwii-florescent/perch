// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SessionSummary, SuggestionCard } from "@perch/shared";
import type { InboundState } from "../../inbound";

const mocks = vi.hoisted(() => ({ cards: [] as SuggestionCard[], act: vi.fn(), generation: vi.fn(), inbound: { mode: "accept", held: [] } as InboundState, answer: vi.fn() }));
vi.mock("../../inbound", () => ({ useInbound: () => ({ state: mocks.inbound, refresh: () => {} }), actOnInbound: mocks.answer }));
vi.mock("../../suggestions", async (original) => ({
  ...(await original<typeof import("../../suggestions")>()),
  useSuggestions: () => ({ cards: mocks.cards, refresh: () => {} }),
  actOnSuggestion: mocks.act,
}));
vi.mock("../../agentTerminals", () => ({ onStopNotConfirmed: () => {}, agentInputGeneration: mocks.generation }));
import { waitingCount } from "../../suggestions";
import { usePerchStore } from "../../store";
import { TerminalSuggestions } from "./TerminalSuggestions";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); mocks.act.mockReset(); mocks.generation.mockReset(); usePerchStore.setState({ connected: true }); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const card = (states: string[]): SuggestionCard => ({
  id: "c1",
  items: states.map((state, index) => ({ id: `s${index}`, task: `task ${index}`, agent: "claude", worktree: false, state })),
});
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

it("counts only the tasks still waiting for the person", () => {
  expect(waitingCount([card(["pending", "started", "pending", "dismissed"]), card(["pending"])])).toBe(3);
  expect(waitingCount([])).toBe(0);
});

it("shows nothing when nothing waits, else a count that opens the same cards and acts under the terminal's lease", async () => {
  mocks.cards = [card(["started"])];
  act(() => root.render(<TerminalSuggestions sessionId="lead" terminalId="t1" controlling />));
  expect(q("terminal-suggestions")).toBeNull();

  mocks.cards = [card(["pending", "pending"])];
  mocks.generation.mockReturnValue(7);
  mocks.act.mockResolvedValue({ outcome: "started" });
  act(() => root.render(<TerminalSuggestions sessionId="lead" terminalId="t1" controlling />));
  expect(q("terminal-suggestions-toggle")!.textContent).toBe("2 suggested tasks");
  expect(q("terminal-suggestions-panel")).toBeNull();
  await act(async () => q("terminal-suggestions-toggle")!.click());
  await act(async () => q("native-cli-suggestion-start-all")!.click());
  expect(mocks.act).toHaveBeenCalledWith({ sessionId: "lead", cardId: "c1", generation: 7, action: "start_all" });
});

it("does not ask the core without the terminal's input lease", async () => {
  mocks.cards = [card(["pending"])];
  mocks.generation.mockReturnValue(undefined);
  act(() => root.render(<TerminalSuggestions sessionId="lead" terminalId="t1" controlling={false} />));
  expect(q("terminal-suggestions-toggle")!.textContent).toBe("1 suggested task");
  await act(async () => q("terminal-suggestions-toggle")!.click());
  expect((q("native-cli-suggestion-start") as HTMLButtonElement).disabled).toBe(true);
  expect(mocks.act).not.toHaveBeenCalled();
});

it("a bot's session counts the bot's waiting posts too and answers both, without the input while the bot is stopped", async () => {
  const post = { id: "p1", source: "telegram", threadId: "t", senderName: "Ana", kind: "reply", text: "draft", state: "failed", at: 0 };
  usePerchStore.setState({ sessions: [{ id: "lead", botName: "Night" } as SessionSummary] });
  mocks.cards = [card(["pending"])];
  mocks.inbound = { mode: "accept", held: [], posts: [post, { ...post, id: "p2", kind: "refusal" }], stopped: true };
  mocks.generation.mockReturnValue(undefined);
  mocks.act.mockResolvedValue({ outcome: "dismissed" });
  mocks.answer.mockResolvedValue({ outcome: "done" });
  act(() => root.render(<TerminalSuggestions sessionId="lead" terminalId={null} controlling={false} />));
  expect(q("terminal-suggestions-toggle")!.textContent).toBe("Pending decisions (2)");
  await act(async () => q("terminal-suggestions-toggle")!.click());
  const dialog = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  await act(async () => dialog("native-cli-unsent-dismiss").click());
  expect(mocks.answer).toHaveBeenCalledWith({ sessionId: "lead", action: "dismiss_post", postId: "p1", generation: undefined });
  await act(async () => dialog("native-cli-suggestion-cancel").click());
  expect(mocks.act).toHaveBeenCalledWith({ sessionId: "lead", cardId: "c1", action: "dismiss", suggestionId: "s0" });
  expect((dialog("native-cli-suggestion-approve") as HTMLButtonElement).disabled).toBe(true);
  // All of it answered, the dialog is closed: what comes next waits behind the count.
  const show = () => act(() => root.render(<TerminalSuggestions sessionId="lead" terminalId={null} controlling={false} />));
  mocks.cards = [];
  mocks.inbound = { mode: "accept", held: [], posts: [], stopped: true };
  show();
  mocks.inbound = { mode: "accept", held: [], posts: [post], stopped: true };
  show();
  expect(q("terminal-suggestions-toggle")!.textContent).toBe("Pending decisions (1)");
  expect(dialog("native-cli-unsent-dismiss")).toBeNull();
});
