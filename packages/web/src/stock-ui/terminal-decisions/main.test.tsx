// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SuggestionCard } from "@perch/shared";
import type { HeldMessage } from "@perch/shared";
import TerminalDecisions, { nameOf, rowsOf, senderLine } from "./main";
import { chooseDropdown } from "../../components/ui/selectTesting";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string, over = {}) => ({ id, task: `Task ${id}\nmore of it`, agent: "claude", worktree: false, state: "pending", ...over });
const one: SuggestionCard = { id: "c1", efforts: { claude: ["low", "max"] }, items: [item("s0", { model: "haiku", effort: "low" })] };
const two: SuggestionCard = { id: "c2", items: [item("a"), item("b"), item("done", { state: "started" })] };

function mount(props: Partial<Parameters<typeof TerminalDecisions>[0]> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onAct = vi.fn().mockResolvedValue({ outcome: "started" });
  const onClose = vi.fn();
  const render = (more = {}) => act(() => root.render(<TerminalDecisions cards={[one]} canAct onAct={onAct} onClose={onClose} {...props} {...more} />));
  render();
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  return { q, all, render, onAct, onClose, done: () => { act(() => root.unmount()); host.remove(); } };
}

it("a row is one waiting task with its name, agent, model and effort; answered ones have none", () => {
  expect(rowsOf([one, two]).map((r) => r.item.id)).toEqual(["s0", "a", "b"]);
  expect(nameOf(item("x"))).toBe("Task x");
  const t = mount({ cards: [one, two] });
  expect(t.all("native-cli-suggestion").length).toBe(3);
  expect(t.all("native-cli-suggestion-name")[0]?.textContent).toBe("Task s0");
  expect(t.all("native-cli-suggestion-options")[0]?.textContent).toBe("claude · haiku · effort low");
  t.done();
});

it("Approve starts and Cancel dismisses that task; a refusal shows in the core's words", async () => {
  const t = mount({ onAct: vi.fn().mockResolvedValue({ outcome: "refused", reason: "You already have 4 sub-sessions running." }) });
  await act(async () => t.q("native-cli-suggestion-approve").click());
  expect(t.q("native-cli-suggestion-note").textContent).toBe("You already have 4 sub-sessions running.");
  t.done();
  const u = mount();
  await act(async () => u.q("native-cli-suggestion-approve").click());
  expect(u.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  await act(async () => u.q("native-cli-suggestion-cancel").click());
  expect(u.onAct).toHaveBeenLastCalledWith("c1", { action: "dismiss", suggestionId: "s0" });
  u.done();
});

it("Enter on a focused row approves it; Enter on a row's own button is that button's", async () => {
  const t = mount();
  const row = t.q("native-cli-suggestion");
  await act(async () => { row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0" });
  t.onAct.mockClear();
  await act(async () => { t.q("native-cli-suggestion-cancel").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  expect(t.onAct).not.toHaveBeenCalled();
  t.done();
});

it("a press on a row opens its details: the full task and the choices it will run with, sent on Approve", async () => {
  const t = mount();
  await act(async () => t.q("native-cli-suggestion-open").click());
  expect(t.q("native-cli-suggestion-task").textContent).toBe("Task s0\nmore of it");
  await chooseDropdown(t.q("native-cli-suggestion-effort"), "max");
  await act(async () => t.q("native-cli-suggestion-details").querySelector<HTMLElement>('[data-testid="native-cli-suggestion-approve"]')!.click());
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "start", suggestionId: "s0", agent: "claude", model: "haiku", effort: "max", worktree: false });
  // The task left: the list is back.
  t.render({ cards: [{ ...one, items: [item("s0", { state: "started" }), item("s1")] }] });
  expect(t.q("native-cli-suggestion-details")).toBeNull();
  expect(t.all("native-cli-suggestion").length).toBe(1);
  t.done();
});

it("Approve all and Cancel all answer every card that waits; the dialog closes when nothing waits", async () => {
  const t = mount({ cards: [one, two] });
  await act(async () => t.q("native-cli-suggestion-approve-all").click());
  expect(t.onAct.mock.calls).toEqual([["c1", { action: "start_all" }], ["c2", { action: "start_all" }]]);
  t.onAct.mockClear();
  await act(async () => t.q("native-cli-suggestion-cancel-all").click());
  expect(t.onAct.mock.calls).toEqual([["c1", { action: "dismiss" }], ["c2", { action: "dismiss" }]]);
  expect(t.onClose).not.toHaveBeenCalled();
  t.render({ cards: [] });
  expect(t.onClose).toHaveBeenCalled();
  t.done();
});

it("without the input lease nothing can be answered and the dialog says why", () => {
  const t = mount({ cards: [two], canAct: false });
  expect(t.q("native-cli-suggestion-lease").textContent).toContain("Take control");
  for (const id of ["native-cli-suggestion-approve", "native-cli-suggestion-cancel", "native-cli-suggestion-approve-all", "native-cli-suggestion-cancel-all"]) {
    expect(t.q(id).hasAttribute("disabled")).toBe(true);
  }
  t.done();
});

const held = (id: string, text = `text ${id}`): HeldMessage => ({ id, fromSessionId: "lead", fromProvider: "claude", fromLabel: "the lead", text, at: 0 });

it("from a chat: the held messages wait in their own section, with their sender, Deliver, Discard and both for all", async () => {
  expect(senderLine(held("a"))).toBe("claude “the lead”");
  const act2 = vi.fn().mockResolvedValue({ outcome: "done", count: 1 });
  const onOpen = vi.fn();
  const t = mount({ cards: [], inbound: { state: { mode: "hold", held: [held("a", "please run the tests"), held("b")] }, act: act2, onOpen } });
  expect(document.querySelector('[role="dialog"]')!.getAttribute("aria-label")).toBe("Pending decisions (2)");
  expect(t.q("native-cli-inbound").textContent).toContain("Messages waiting for you");
  expect(t.all("native-cli-held").length).toBe(2);
  expect(t.q("native-cli-held-text").textContent).toBe("please run the tests");
  expect(t.q("native-cli-held-from").textContent).toBe("claude “the lead”");
  await act(async () => t.q("native-cli-held-deliver").click());
  expect(act2).toHaveBeenLastCalledWith({ action: "deliver", messageId: "a" });
  await act(async () => t.q("native-cli-held-discard").click());
  expect(act2).toHaveBeenLastCalledWith({ action: "discard", messageId: "a" });
  await act(async () => t.q("native-cli-held-deliver-all").click());
  expect(act2).toHaveBeenLastCalledWith({ action: "deliver_all" });
  await act(async () => t.q("native-cli-held-discard-all").click());
  expect(act2).toHaveBeenLastCalledWith({ action: "discard_all" });
  await act(async () => t.q("native-cli-held-open").click());
  expect(onOpen).toHaveBeenCalledWith("lead");
  expect(t.onClose).not.toHaveBeenCalled();
  t.done();
});

it("a held message's refusal is in the core's words; without the lease nothing is answered; tasks and messages count together", async () => {
  const refused = vi.fn().mockResolvedValue({ outcome: "refused", reason: "Take control of this chat before answering a held message" });
  const t = mount({ cards: [one], inbound: { state: { mode: "hold", held: [held("a")] }, act: refused, onOpen: () => {} } });
  expect(document.querySelector('[role="dialog"]')!.getAttribute("aria-label")).toBe("Pending decisions (2)");
  await act(async () => t.q("native-cli-held-deliver").click());
  expect(t.q("native-cli-inbound-note").textContent).toContain("Take control of this chat");
  t.done();
  const u = mount({ cards: [], canAct: false, inbound: { state: { mode: "hold", held: [held("a")] }, act: refused, onOpen: () => {} } });
  expect((u.q("native-cli-held-deliver") as HTMLButtonElement).disabled).toBe(true);
  u.done();
});

it("from a chat a task's details offer Do it here: sent first, recorded as handed after; a send that failed stays", async () => {
  const onSendHere = vi.fn().mockResolvedValue({ ok: false, reason: "The CLI is not ready" });
  const t = mount({ onSendHere });
  await act(async () => t.q("native-cli-suggestion-open").click());
  await act(async () => t.q("native-cli-suggestion-here").click());
  expect(onSendHere).toHaveBeenCalledWith("Task s0\nmore of it");
  expect(t.onAct).not.toHaveBeenCalled();
  expect(t.q("native-cli-suggestion-note").textContent).toBe("The CLI is not ready");
  onSendHere.mockResolvedValue({ ok: true });
  await act(async () => t.q("native-cli-suggestion-here").click());
  expect(t.onAct).toHaveBeenCalledWith("c1", { action: "handed", suggestionId: "s0" });
  t.done();
  // The Terminal's dialog has no Do it here.
  const u = mount();
  await act(async () => u.q("native-cli-suggestion-open").click());
  expect(u.q("native-cli-suggestion-here")).toBeNull();
  u.done();
});

it("a bot's held reply is a Pending decision: Post as written, Post an edit, or Discard", async () => {
  const held = { id: "p1", source: "telegram", threadId: "t", senderName: "Ana", kind: "reply", text: "draft", state: "held", at: 0 };
  const act_ = vi.fn().mockResolvedValue({ outcome: "done", count: 1 });
  const inbound = { state: { mode: "accept" as const, held: [], posts: [held, { ...held, id: "p2", state: "posted" }] }, act: act_, onOpen: vi.fn() };
  const t = mount({ cards: [], inbound });
  expect(t.all("native-cli-outbox-post").length).toBe(1);
  expect(t.q("native-cli-outbox-to").textContent).toBe("Reply to Telegram · Ana");
  expect(document.body.textContent).toContain("Pending decisions (1)");
  await act(async () => t.q("native-cli-outbox-post-button").click());
  expect(act_).toHaveBeenLastCalledWith({ action: "post", postId: "p1" });
  await act(async () => t.q("native-cli-outbox-edit").click());
  const editor = t.q("native-cli-outbox-editor") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(editor, "edited");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => t.q("native-cli-outbox-post-button").click());
  expect(act_).toHaveBeenLastCalledWith({ action: "post", postId: "p1", text: "edited" });
  await act(async () => t.q("native-cli-outbox-discard").click());
  expect(act_).toHaveBeenLastCalledWith({ action: "discard_post", postId: "p1" });
  t.done();
});

it("a bot's posts that were not sent or not confirmed wait too, each sent again or dismissed; a refused sender's note does not", async () => {
  const post = { id: "p1", source: "telegram", threadId: "t", senderName: "Ana", kind: "reply", text: "draft", state: "failed", reason: "no such chat", at: 0 };
  const act_ = vi.fn().mockResolvedValue({ outcome: "refused", reason: "that post was already answered" });
  const posts = [post, { ...post, id: "p2", state: "unconfirmed" }, { ...post, id: "p3", kind: "delivery", state: "unresolved" }, { ...post, id: "p4", kind: "refusal" }, { ...post, id: "p5", state: "dismissed" }];
  const t = mount({ cards: [], inbound: { state: { mode: "accept", held: [], posts }, act: act_, onOpen: vi.fn() } });
  expect(document.body.textContent).toContain("Pending decisions (3)");
  expect(t.all("native-cli-unsent-line").map((line) => line.textContent)).toEqual([
    "Reply to Telegram · Ana not sent", "Reply to Telegram · Ana may not have been sent", "Message from Telegram · Ana may not have reached the bot",
  ]);
  expect(t.q("native-cli-unsent-reason").textContent).toBe("no such chat");
  await act(async () => t.all("native-cli-unsent-again")[0]!.click());
  expect(act_).toHaveBeenLastCalledWith({ action: "retry_post", postId: "p1" });
  expect(t.q("native-cli-unsent-note").textContent).toBe("that post was already answered");
  await act(async () => t.all("native-cli-unsent-again")[2]!.click());
  expect(act_).toHaveBeenLastCalledWith({ action: "deliver_again", postId: "p3" });
  await act(async () => t.all("native-cli-unsent-dismiss")[1]!.click());
  expect(act_).toHaveBeenLastCalledWith({ action: "dismiss_post", postId: "p2" });
  t.done();
});

it("while the bot is stopped its posts are answered and its tasks cancelled without the input; nothing is approved", () => {
  const post = { id: "p1", source: "telegram", threadId: "t", senderName: "Ana", kind: "reply", text: "draft", state: "held", at: 0 };
  const posts = [post, { ...post, id: "p2", state: "failed" }];
  const off = (stopped: boolean) => {
    const t = mount({ canAct: false, inbound: { state: { mode: "accept", held: [], posts, stopped }, act: vi.fn(), onOpen: vi.fn() } });
    const ids = ["native-cli-suggestion-approve", "native-cli-suggestion-approve-all", "native-cli-suggestion-cancel", "native-cli-suggestion-cancel-all", "native-cli-outbox-post-button", "native-cli-unsent-again", "native-cli-unsent-dismiss"];
    const seen = { why: t.q("native-cli-suggestion-lease").textContent, off: ids.map((id) => t.q(id).hasAttribute("disabled")) };
    t.done();
    return seen;
  };
  expect(off(true)).toEqual({ why: "This bot is stopped. Start it to approve a task or deliver a message.", off: [true, true, false, false, false, false, false] });
  expect(off(false).off).toEqual(Array(7).fill(true));
});
