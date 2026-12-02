import { useState } from "react";
import { buttonClass as button, cn, CopyButton, type BotPost, type InboundClick, type InboundOutcome } from "@perch/sdk";
import { ROW } from "./look";
import { sourceName } from "./SenderCard";

/** Where a post went, in words: "<source> · <name>". */
export function postPlace(post: Pick<BotPost, "source" | "senderName">): string {
  return [sourceName(post.source), post.senderName].filter(Boolean).join(" · ");
}

/** What became of a post, as its row says it. The core decided; this only words it. */
export function postLine(post: BotPost): string {
  let place = postPlace(post);
  const what = post.kind === "report" ? "Report" : "Reply";
  if (post.kind === "delivery") {
    if (post.state === "redelivered") return `Message from ${place} delivered again`;
    if (post.state === "dismissed") return `Message from ${place} not confirmed: dismissed`;
    return `Message from ${place} not confirmed: the bot may not have read it`;
  }
  if (post.kind === "refusal") {
    // The id is what the owner adds to the bot's list to let this person in.
    if (post.senderId) place = `${place} (id ${post.senderId})`;
    if (post.state === "posted") return `Refused ${place}: not on this bot's list; told to ask you`;
    if (post.state === "failed" || post.state === "unconfirmed") return `Refused ${place}: not on this bot's list; the note was not confirmed`;
    return `Refused ${place}: not on this bot's list`;
  }
  switch (post.state) {
    case "posted": return `${what} posted to ${place}`;
    case "queued": case "posting": return `${what} posting to ${place}…`;
    case "failed": return `${what} not posted to ${place}`;
    case "unconfirmed": return `${what} to ${place} not confirmed: it may have been posted`;
    case "discarded": return `${what} to ${place} discarded`;
    case "empty": return `No reply to ${place}: the turn ended without one`;
    case "held": return `${what} to ${place} waits for you`;
    case "dismissed": return `${what} to ${place} not sent: dismissed`;
    default: return `${what} to ${place}: ${post.state}`;
  }
}

/** Whether a post's row offers Retry: a failed or unconfirmed one, which Perch never sends again by itself. */
export function canRetry(post: BotPost): boolean {
  return post.kind !== "delivery" && (post.state === "failed" || post.state === "unconfirmed");
}

/** Whether a row is a message Perch cannot show reached the bot: the person delivers it again or dismisses it. */
export function isUnresolved(post: BotPost): boolean {
  return post.kind === "delivery" && post.state === "unresolved";
}

/** The posts that wait for the person, as the core counts them: not the note to a refused sender. */
export function waitingPosts(posts: readonly BotPost[]): BotPost[] {
  return posts.filter((post) => post.kind !== "refusal" && ["held", "failed", "unconfirmed", "unresolved"].includes(post.state));
}

/** One of a bot's posts as a quiet row in its chat: what became of it, and Retry or Dismiss when it failed or is
 * unconfirmed. A click opens the text that was (or was to be) posted. */
export function BotPostRow({ post, canAct, act }: { post: BotPost; canAct: boolean; act: (click: InboundClick) => Promise<InboundOutcome> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const alert = canRetry(post) || isUnresolved(post) || (post.kind === "refusal" && post.state !== "posted");
  const answer = async (action: "retry_post" | "deliver_again" | "dismiss_post") => {
    setBusy(true);
    setNote("");
    try {
      const result = await act({ action, postId: post.id });
      if (result.outcome === "refused") setNote(result.reason || "Perch refused");
    } finally { setBusy(false); }
  };
  return <article className="flex min-w-0 flex-col" data-testid="native-cli-bot-post" data-post={post.id} data-state={post.state} data-kind={post.kind}>
    <div className={cn(ROW, "hover:bg-surface-0 hover:text-fg")} role={alert ? "alert" : undefined}>
      <button type="button" aria-expanded={open} data-testid="native-cli-bot-post-toggle" onClick={() => setOpen(!open)} disabled={!post.text}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-inherit [background:none] [border:0] [font:inherit] p-0">
        <span aria-hidden className="w-3.5 shrink-0 text-center">↱</span>
        <span className={cn("min-w-0 truncate", alert && "text-yellow")} data-testid="native-cli-bot-post-line">{postLine(post)}</span>
        {post.reason && <span className="min-w-0 truncate text-subtext-0 opacity-75" data-testid="native-cli-bot-post-reason">{post.reason}</span>}
      </button>
      {canRetry(post) && post.kind !== "refusal" && <button type="button" disabled={!canAct || busy} data-testid="native-cli-bot-post-dismiss" onClick={() => void answer("dismiss_post")} className={button({ size: "sm" })}>Dismiss</button>}
      {canRetry(post) && <button type="button" disabled={!canAct || busy} data-testid="native-cli-bot-post-retry" onClick={() => void answer("retry_post")} className={button({ size: "sm" })}>Retry</button>}
      {isUnresolved(post) && <>
        <button type="button" disabled={!canAct || busy} data-testid="native-cli-bot-post-dismiss" onClick={() => void answer("dismiss_post")} className={button({ size: "sm" })}>Dismiss</button>
        <button type="button" disabled={!canAct || busy} data-testid="native-cli-bot-post-deliver-again" onClick={() => void answer("deliver_again")} className={button({ size: "sm" })}>Deliver again</button>
      </>}
    </div>
    {note && <div className="ml-[1.375rem] text-[12px] text-yellow" role="status">{note}</div>}
    {open && post.text && <div className="ml-[1.375rem] flex min-w-0 flex-col gap-1 py-1 text-[0.88rem]">
      <div className="whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="native-cli-bot-post-text">{post.text}</div>
      {post.file && <div className="text-[12px] text-subtext-0">File: <code>{post.file}</code></div>}
      <CopyButton text={post.text} label="Copy text" className="self-start" />
    </div>}
  </article>;
}

/** A bot's posts placed in its transcript: each after the turn of the message it answers (the block whose banner
 * carries that message's id, through the turn's last block), and the rest (refusals, posts whose turn is not drawn) at
 * the end. Held posts are not rows: they are Pending decisions. */
export function placePosts(posts: readonly BotPost[], blocks: readonly { id: string; turn: string; sender?: { messageId?: string } }[]): { after: Map<string, BotPost[]>; end: BotPost[] } {
  const turnOf = new Map<string, string>();
  for (const block of blocks) if (block.sender?.messageId) turnOf.set(block.sender.messageId, block.turn);
  const lastOfTurn = new Map<string, string>();
  for (const block of blocks) lastOfTurn.set(block.turn, block.id);
  const after = new Map<string, BotPost[]>();
  const end: BotPost[] = [];
  for (const post of posts) {
    if (post.state === "held") continue;
    const turn = post.mailId ? turnOf.get(post.mailId) : undefined;
    const block = turn !== undefined ? lastOfTurn.get(turn) : undefined;
    if (block) after.set(block, [...(after.get(block) ?? []), post]);
    else end.push(post);
  }
  return { after, end };
}
