// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BotPost, NativeUiEnvelope } from "@perch/shared";
import { BotPostRow, canRetry, placePosts, postLine } from "./BotPosts";
import { senderTitle } from "./SenderCard";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const post = (over: Partial<BotPost> = {}): BotPost => ({ id: "p1", source: "telegram", threadId: "t", senderName: "Ana", kind: "reply", text: "Done: the build is green.", state: "posted", mailId: "m1", at: 0, ...over });

it("titles a message from outside Perch with its source and sender", () => {
  const outside: NativeUiEnvelope = { kind: "external", sender: "external", provider: "telegram", label: "Ana", at: "09:00 UTC", body: "is the build green?", messageId: "m1" };
  expect(senderTitle(outside)).toBe("Telegram · Ana");
  expect(senderTitle({ ...outside, provider: "slack", label: undefined })).toBe("Slack");
});

it("says what became of each post, and offers Retry only for a failed or unconfirmed one", () => {
  expect(postLine(post())).toBe("Reply posted to Telegram · Ana");
  expect(postLine(post({ kind: "report", state: "failed" }))).toBe("Report not posted to Telegram · Ana");
  expect(postLine(post({ state: "unconfirmed" }))).toBe("Reply to Telegram · Ana not confirmed: it may have been posted");
  expect(postLine(post({ kind: "refusal", senderName: "Eve" }))).toBe("Refused Telegram · Eve: not on this bot's list; told to ask you");
  expect(postLine(post({ kind: "refusal", senderName: "Eve", senderId: "5151" }))).toBe("Refused Telegram · Eve (id 5151): not on this bot's list; told to ask you");
  expect(postLine(post({ state: "empty" }))).toBe("No reply to Telegram · Ana: the turn ended without one");
  expect([post(), post({ state: "failed" }), post({ state: "unconfirmed" }), post({ state: "held" })].map(canRetry)).toEqual([false, true, true, false]);
});

it("places a post after the turn of the message it answers, the rest at the end, and no held one", () => {
  const blocks = [
    { id: "u1", turn: "u1", sender: { messageId: "m1" } },
    { id: "r1", turn: "u1" },
    { id: "a1", turn: "u1" },
    { id: "u2", turn: "u2" },
  ];
  const placed = placePosts([post(), post({ id: "p2", kind: "refusal", mailId: undefined }), post({ id: "p3", state: "held" }), post({ id: "p4", mailId: "gone" })], blocks);
  expect(placed.after.get("a1")?.map((p) => p.id)).toEqual(["p1"]);
  expect(placed.end.map((p) => p.id)).toEqual(["p2", "p4"]);
});

it("Retry asks the core once for that post and shows a refusal in its words; without control it is off", async () => {
  const act_ = vi.fn().mockResolvedValue({ outcome: "refused", reason: "that post was already answered" });
  act(() => root.render(<BotPostRow post={post({ state: "unconfirmed", reason: "timed out" })} canAct act={act_} />));
  expect(q("native-cli-bot-post-reason")!.textContent).toBe("timed out");
  await act(async () => q("native-cli-bot-post-retry")!.click());
  expect(act_).toHaveBeenCalledWith({ action: "retry_post", postId: "p1" });
  expect(host.textContent).toContain("that post was already answered");
  await act(async () => q("native-cli-bot-post-dismiss")!.click());
  expect(act_).toHaveBeenLastCalledWith({ action: "dismiss_post", postId: "p1" });
  expect(postLine(post({ state: "dismissed" }))).toBe("Reply to Telegram · Ana not sent: dismissed");
  act(() => root.render(<BotPostRow post={post({ kind: "refusal", state: "failed" })} canAct act={act_} />));
  expect(q("native-cli-bot-post-dismiss")).toBeNull();
  act(() => root.render(<BotPostRow post={post({ state: "failed" })} canAct={false} act={act_} />));
  expect((q("native-cli-bot-post-retry") as HTMLButtonElement).disabled).toBe(true);
  act(() => root.render(<BotPostRow post={post()} canAct act={act_} />));
  expect(q("native-cli-bot-post-retry")).toBeNull();
  await act(async () => q("native-cli-bot-post-toggle")!.click());
  expect(q("native-cli-bot-post-text")!.textContent).toBe("Done: the build is green.");
});

it("a message Perch cannot show reached the bot offers Deliver again and Dismiss, never Retry", async () => {
  const unresolved = post({ kind: "delivery", state: "unresolved", text: "" });
  expect(postLine(unresolved)).toBe("Message from Telegram · Ana not confirmed: the bot may not have read it");
  expect(canRetry(unresolved)).toBe(false);
  const act_ = vi.fn().mockResolvedValue({ outcome: "done" });
  act(() => root.render(<BotPostRow post={unresolved} canAct act={act_} />));
  expect(q("native-cli-bot-post-retry")).toBeNull();
  await act(async () => q("native-cli-bot-post-deliver-again")!.click());
  expect(act_).toHaveBeenCalledWith({ action: "deliver_again", postId: "p1" });
  await act(async () => q("native-cli-bot-post-dismiss")!.click());
  expect(act_).toHaveBeenCalledWith({ action: "dismiss_post", postId: "p1" });
  act(() => root.render(<BotPostRow post={{ ...unresolved, state: "redelivered" }} canAct act={act_} />));
  expect(q("native-cli-bot-post-deliver-again")).toBeNull();
  expect(postLine({ ...unresolved, state: "redelivered" })).toBe("Message from Telegram · Ana delivered again");
});
