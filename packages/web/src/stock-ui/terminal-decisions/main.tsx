//! Terminal decisions, the stock screen `stock:terminal-decisions`: the dialog the Pending decisions chip under a lead's
//! terminal (`stock:terminal-suggestions`) opens. It lists every task the lead suggested that still waits, one row each
//! with its name, agent, model and effort, and Approve (start it) and Cancel (dismiss it). A press on a row opens its
//! details: the full task and the agent, model, effort and worktree it will run with once Approved, which can be changed
//! first. Approve all and Cancel all answer every waiting task. Enter approves the focused row, Escape closes (the
//! window gives the keyboard back to the terminal).
//!
//! The core decides what each click does and says why it refused; this screen draws what it is given and reports the
//! click. The window answers under the terminal's own input lease, so without it every button is disabled and the
//! dialog says why. It closes itself when nothing waits any more.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:terminal-decisions` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useRef, useState } from "react";
import { buttonClass as button, cn, Dialog, Select, type BotPost, type HeldMessage, type InboundClick, type InboundOutcome, type InboundState, type SuggestionAction, type SuggestionCard, type SuggestionItem, type SuggestionOutcome } from "@perch/sdk";

/** What a click asks of the core for one card; the window adds the terminal and its input lease. */
export type SuggestionClick = Omit<SuggestionAction, "sessionId" | "generation" | "cardId">;

export interface TerminalDecisionsProps {
  cards: readonly SuggestionCard[];
  /** This window holds the terminal's input lease, so the core takes the answer. */
  canAct: boolean;
  onAct: (cardId: string, click: SuggestionClick) => Promise<SuggestionOutcome>;
  onClose: () => void;
  /** The messages held for this session's person, a bot's posts that wait for them, and how to answer them. While its
   * `state.stopped` a bot's posts are answered and its tasks cancelled without the input lease. */
  inbound?: { state: InboundState; act: (click: InboundClick) => Promise<InboundOutcome>; onOpen: (sessionId: string) => void };
  /** Sends a task to the lead as the person's own message (the chat's Do it here). */
  onSendHere?: (task: string) => Promise<{ ok: boolean; reason?: string }>;
}

const AGENTS = ["claude", "codex", "pi", "omp"].map((name) => ({ value: name, label: name }));
const FIELD = "rounded-ui bg-surface-1 px-2 py-1 text-inherit [border:0] [font:inherit]";
const NO_LEASE = "Another view holds this terminal's input. Take control of the terminal to answer these.";
const STOPPED = "This bot is stopped. Start it to approve a task or deliver a message.";

/** What the task will run with, as the person would read it. */
export function optionsLine(item: Pick<SuggestionItem, "agent" | "model" | "effort" | "worktree" | "projectId" | "projectName">): string {
  // A bot's job names the Project its Start runs in, so the person sees which repository they approve.
  const project = item.projectId ? `in ${item.projectName ?? "a Project that is gone"}` : undefined;
  return [project, item.agent, item.model, item.effort ? `effort ${item.effort}` : undefined, item.worktree ? "own worktree" : undefined].filter(Boolean).join(" · ");
}

/** Who a held message is from. */
export function senderLine(message: Pick<HeldMessage, "fromProvider" | "fromLabel">): string {
  return [message.fromProvider, message.fromLabel && `“${message.fromLabel}”`].filter(Boolean).join(" ") || "another session";
}

const SOURCE_NAMES: Record<string, string> = { telegram: "Telegram", slack: "Slack", schedule: "Schedule", github: "GitHub", linear: "Linear", fake: "Test source" };

/** Where a bot's held reply goes: "<source> · <name>". */
export function outboxPlace(post: Pick<BotPost, "source" | "senderName">): string {
  const source = SOURCE_NAMES[post.source] ?? post.source;
  return [source, post.senderName].filter(Boolean).join(" · ");
}

/** A task's name in the list: the first line of its text. */
export function nameOf(item: Pick<SuggestionItem, "task">): string {
  return item.task.trim().split("\n")[0] || "Task";
}

/** The waiting tasks, in order, each with the card it belongs to. */
export function rowsOf(cards: readonly SuggestionCard[]): { card: SuggestionCard; item: SuggestionItem }[] {
  return cards.flatMap((card) => card.items.filter((item) => item.state === "pending").map((item) => ({ card, item })));
}

function Details({ card, item, canAct, canCancel, back, run, here }: { card: SuggestionCard; item: SuggestionItem; canAct: boolean; canCancel: boolean; back: () => void; run: (click: SuggestionClick) => void; here?: () => void }) {
  const efforts = card.efforts ?? {};
  const [agent, setAgent] = useState(item.agent);
  const [model, setModel] = useState(item.model ?? "");
  const [effort, setEffort] = useState(item.effort ?? "");
  const [worktree, setWorktree] = useState(item.worktree);
  return <div className="grid gap-2 text-[0.8rem]" data-testid="native-cli-suggestion-details">
    <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-ui bg-surface-0 p-2" data-testid="native-cli-suggestion-task">{item.task}</div>
    <div className="flex flex-wrap items-center gap-2" data-testid="native-cli-suggestion-options-form">
      <label className="flex items-center gap-1">Agent
        <Select value={agent} ariaLabel="Agent" testId="native-cli-suggestion-agent" onChange={setAgent} options={AGENTS} /></label>
      <label className="flex items-center gap-1">Model
        <input type="text" value={model} placeholder="the agent's default" aria-label="Model" data-testid="native-cli-suggestion-model" onChange={(event) => setModel(event.target.value)} className={cn(FIELD, "w-40")} /></label>
      {efforts[agent] ? <label className="flex items-center gap-1">Effort
        <Select value={efforts[agent].includes(effort) ? effort : ""} ariaLabel="Effort" testId="native-cli-suggestion-effort" onChange={setEffort}
          options={[{ value: "", label: "the agent's default" }, ...efforts[agent].map((level) => ({ value: level, label: level }))]} /></label>
        : <span className="text-subtext-0" data-testid="native-cli-suggestion-no-effort">{agent} has no effort setting</span>}
      <label className="flex items-center gap-1"><input type="checkbox" checked={worktree} aria-label="Own git worktree" data-testid="native-cli-suggestion-worktree" onChange={(event) => setWorktree(event.target.checked)} />Own worktree</label>
    </div>
    <div className="flex justify-end gap-2">
      <button type="button" data-testid="native-cli-suggestion-back" onClick={back} className={button({ size: "sm" })}>Back</button>
      {here && <button type="button" disabled={!canAct} data-testid="native-cli-suggestion-here" onClick={here} className={button({ size: "sm" })}>Do it here</button>}
      <button type="button" disabled={!canCancel} data-testid="native-cli-suggestion-cancel" onClick={() => run({ action: "dismiss" })} className={button({ size: "sm" })}>Cancel</button>
      <button type="button" disabled={!canAct} data-testid="native-cli-suggestion-approve" onClick={() => run({ action: "start", agent, model: model.trim(), effort: efforts[agent]?.includes(effort) ? effort : "", worktree })} className={button({ size: "sm", variant: "soft" })}>Approve</button>
    </div>
  </div>;
}

/** A bot's outbox: each reply it holds, where it goes, its text, and Post, Edit and Discard. Edit opens the text to
 * change; Post then posts what is written. The core decides and says why it refused. */
function Outbox({ posts, canAct, act }: { posts: readonly BotPost[]; canAct: boolean; act: (click: InboundClick) => Promise<InboundOutcome> }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<Record<string, string>>({});
  const off = !canAct || busy;
  const answer = async (click: InboundClick) => {
    setBusy(true);
    setNote("");
    try {
      const result = await act(click);
      if (result.outcome === "refused") setNote(result.reason || "Perch refused");
      else if ("postId" in click) {
        const id = click.postId;
        setEditing((all) => { const next = { ...all }; delete next[id]; return next; });
      }
    } finally { setBusy(false); }
  };
  return <section aria-label="Replies waiting to be posted" className="grid gap-1" data-testid="native-cli-outbox">
    <h3 className="m-0 text-[0.8rem] font-semibold text-subtext-0">Replies waiting to be posted</h3>
    <ul className="m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0">
      {posts.map((post) => {
        const draft = editing[post.id];
        return <li key={post.id} className="grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]" data-testid="native-cli-outbox-post" data-post={post.id}>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-subtext-0" data-testid="native-cli-outbox-to">{post.kind === "report" ? "Report to " : "Reply to "}{outboxPlace(post)}</span>
            <button type="button" disabled={off} data-testid="native-cli-outbox-post-button" onClick={() => void answer(draft === undefined ? { action: "post", postId: post.id } : { action: "post", postId: post.id, text: draft })} className={button({ size: "sm", variant: "soft" })}>Post</button>
            <button type="button" disabled={off || draft !== undefined} data-testid="native-cli-outbox-edit" onClick={() => setEditing((all) => ({ ...all, [post.id]: post.text }))} className={button({ size: "sm" })}>Edit</button>
            <button type="button" disabled={off} data-testid="native-cli-outbox-discard" onClick={() => void answer({ action: "discard_post", postId: post.id })} className={button({ size: "sm" })}>Discard</button>
          </div>
          {draft === undefined
            ? <p className="m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="native-cli-outbox-text">{post.text}</p>
            : <textarea aria-label="Reply text" data-testid="native-cli-outbox-editor" value={draft} rows={4} onChange={(event) => setEditing((all) => ({ ...all, [post.id]: event.target.value }))} className={cn(FIELD, "w-full resize-y")} />}
          {post.file && <span className="text-subtext-0">File: <code>{post.file}</code></span>}
        </li>;
      })}
    </ul>
    {note && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-outbox-note">{note}</div>}
  </section>;
}

/** What became of a bot's post that needs an answer. */
export function unsentLine(post: Pick<BotPost, "kind" | "state" | "source" | "senderName">): string {
  if (post.state === "unresolved") return `Message from ${outboxPlace(post)} may not have reached the bot`;
  const what = `${post.kind === "report" ? "Report" : "Reply"} to ${outboxPlace(post)}`;
  return post.state === "failed" ? `${what} not sent` : `${what} may not have been sent`;
}

/** A bot's replies that were not sent or may not have been, and the messages Perch cannot show reached it: send or
 * deliver again, or Dismiss. Perch never does either by itself. */
function Unsent({ posts, canAct, act }: { posts: readonly BotPost[]; canAct: boolean; act: (click: InboundClick) => Promise<InboundOutcome> }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const answer = async (click: InboundClick) => {
    setBusy(true);
    setNote("");
    try {
      const result = await act(click);
      if (result.outcome === "refused") setNote(result.reason || "Perch refused");
    } finally { setBusy(false); }
  };
  return <section aria-label="Not sent or not confirmed" className="grid gap-1" data-testid="native-cli-unsent">
    <h3 className="m-0 text-[0.8rem] font-semibold text-subtext-0">Not sent or not confirmed</h3>
    <ul className="m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0">
      {posts.map((post) => {
        const again = post.state === "unresolved" ? "deliver_again" as const : "retry_post" as const;
        return <li key={post.id} className="grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]" data-testid="native-cli-unsent-post" data-post={post.id} data-state={post.state}>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-subtext-0" title={post.reason} data-testid="native-cli-unsent-line">{unsentLine(post)}</span>
            <button type="button" disabled={!canAct || busy} data-testid="native-cli-unsent-again" onClick={() => void answer({ action: again, postId: post.id })} className={button({ size: "sm", variant: "soft" })}>{again === "retry_post" ? "Retry" : "Deliver again"}</button>
            <button type="button" disabled={!canAct || busy} data-testid="native-cli-unsent-dismiss" onClick={() => void answer({ action: "dismiss_post", postId: post.id })} className={button({ size: "sm" })}>Dismiss</button>
          </div>
          {post.reason && <span className="text-yellow [overflow-wrap:anywhere]" data-testid="native-cli-unsent-reason">{post.reason}</span>}
          <p className="m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="native-cli-unsent-text">{post.text}</p>
        </li>;
      })}
    </ul>
    {note && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-unsent-note">{note}</div>}
  </section>;
}

/** The held messages' section: each with its sender, text, Open, Deliver and Discard, and both for all when several wait.
 * The core decides and says why it refused. */
function Held({ held, canAct, act, onOpen }: { held: readonly HeldMessage[]; canAct: boolean; act: (click: InboundClick) => Promise<InboundOutcome>; onOpen: (sessionId: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const off = !canAct || busy;
  const answer = async (click: InboundClick) => {
    setBusy(true);
    setNote("");
    try {
      const result = await act(click);
      if (result.outcome === "refused") setNote(result.reason || "Perch refused");
    } finally { setBusy(false); }
  };
  return <section aria-label="Messages waiting for you" className="grid gap-1" data-testid="native-cli-inbound">
    <h3 className="m-0 text-[0.8rem] font-semibold text-subtext-0">Messages waiting for you</h3>
    <ul className="m-0 grid max-h-[40vh] list-none gap-1 overflow-y-auto p-0">
      {held.map((message) => <li key={message.id} className="grid gap-1 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem]" data-testid="native-cli-held" data-held={message.id}>
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-subtext-0" data-testid="native-cli-held-from">{senderLine(message)}</span>
          <button type="button" data-testid="native-cli-held-open" onClick={() => onOpen(message.fromSessionId)} className={button({ size: "sm" })}>Open</button>
          <button type="button" disabled={off} data-testid="native-cli-held-deliver" onClick={() => void answer({ action: "deliver", messageId: message.id })} className={button({ size: "sm", variant: "soft" })}>Deliver</button>
          <button type="button" disabled={off} data-testid="native-cli-held-discard" onClick={() => void answer({ action: "discard", messageId: message.id })} className={button({ size: "sm" })}>Discard</button>
        </div>
        <p className="m-0 max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="native-cli-held-text">{message.text}{message.truncated ? " …" : ""}</p>
      </li>)}
    </ul>
    {note && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-inbound-note">{note}</div>}
    {held.length > 1 && <div className="flex justify-end gap-2">
      <button type="button" disabled={off} data-testid="native-cli-held-discard-all" onClick={() => void answer({ action: "discard_all" })} className={button({ size: "sm" })}>Discard all</button>
      <button type="button" disabled={off} data-testid="native-cli-held-deliver-all" onClick={() => void answer({ action: "deliver_all" })} className={button({ size: "sm", variant: "soft" })}>Deliver all ({held.length})</button>
    </div>}
  </section>;
}

export default function TerminalDecisions({ cards, canAct, onAct, onClose, inbound, onSendHere }: TerminalDecisionsProps) {
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const rowRefs = useRef<(HTMLElement | null)[]>([]);
  const rows = rowsOf(cards);
  const open = rows.find((row) => row.item.id === selected);
  const held = inbound?.state.held ?? [];
  const outbox = (inbound?.state.posts ?? []).filter((post) => post.state === "held");
  // The core's count (`bots_waiting`): not the note to a refused sender.
  const unsent = (inbound?.state.posts ?? []).filter((post) => post.kind !== "refusal" && ["failed", "unconfirmed", "unresolved"].includes(post.state));
  const count = rows.length + held.length + outbox.length + unsent.length;
  // Nothing waits any more: the dialog has nothing left to say.
  useEffect(() => { if (!count) onClose(); }, [count, onClose]);
  const stopped = inbound?.state.stopped === true;
  const canAnswer = canAct || stopped;
  const off = !canAct || busy;
  const offCancel = !canAnswer || busy;
  const say = (key: string, result: SuggestionOutcome) => {
    const ok = result.outcome === "started" || result.outcome === "dismissed" || result.outcome === "handed";
    setNotes((all) => ({ ...all, [key]: ok ? "" : result.reason || (result.outcome === "partial" ? "Some tasks were not started" : "Perch refused") }));
  };
  const act = async (key: string, cardId: string, click: SuggestionClick) => {
    setBusy(true);
    try { say(key, await onAct(cardId, click)); } finally { setBusy(false); }
  };
  /** One answer for every waiting task: each card that has one, in turn; the first refusal is what is shown. */
  const all = async (click: SuggestionClick) => {
    setBusy(true);
    try {
      let refused = "";
      for (const card of new Set(rows.map((row) => row.card))) {
        const result = await onAct(card.id, click);
        const ok = result.outcome === "started" || result.outcome === "dismissed" || result.outcome === "handed";
        if (!ok && !refused) refused = result.reason || "Perch refused";
      }
      setNotes((now) => ({ ...now, all: refused }));
    } finally { setBusy(false); }
  };
  // Sent first and recorded after: a task that did not reach the lead stays waiting, with the reason.
  const here = async (cardId: string, item: SuggestionItem) => {
    if (!onSendHere) return;
    setBusy(true);
    try {
      const sent = await onSendHere(item.task);
      if (!sent.ok) setNotes((all) => ({ ...all, [item.id]: sent.reason || "The message was not sent" }));
      else say(item.id, await onAct(cardId, { action: "handed", suggestionId: item.id }));
    } finally { setBusy(false); }
  };
  return <Dialog title={open ? "Pending decision" : `Pending decisions (${count})`} onClose={onClose} testId="terminal-decisions">
    {!canAct && (!stopped || rows.length + held.length > 0) && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-suggestion-lease">{stopped ? STOPPED : NO_LEASE}</div>}
    {open ? <>
      {notes[open.item.id] && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-suggestion-note">{notes[open.item.id]}</div>}
      <Details key={open.item.id} card={open.card} item={open.item} canAct={!off} canCancel={!offCancel} back={() => setSelected(null)} run={(click) => void act(open.item.id, open.card.id, { ...click, suggestionId: open.item.id })}
        here={onSendHere ? () => void here(open.card.id, open.item) : undefined} />
    </> : <>
      {rows.length > 0 && <>
      <ul className="m-0 grid max-h-[50vh] list-none gap-1 overflow-y-auto p-0" aria-label="Pending decisions">
        {rows.map(({ card, item }, index) => <li key={item.id} ref={(el) => { rowRefs.current[index] = el; }} tabIndex={0} autoFocus={index === 0} data-testid="native-cli-suggestion" data-suggestion={item.id}
          className="flex items-center gap-2 rounded-ui bg-surface-0 px-2 py-1 text-[0.8rem] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg"
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && event.target === event.currentTarget && !off) { event.preventDefault(); void act(item.id, card.id, { action: "start", suggestionId: item.id }); }
            else if (event.key === "ArrowDown") { event.preventDefault(); rowRefs.current[index + 1]?.focus(); }
            else if (event.key === "ArrowUp") { event.preventDefault(); rowRefs.current[index - 1]?.focus(); }
          }}>
          <button type="button" title={item.task} data-testid="native-cli-suggestion-open" onClick={() => setSelected(item.id)} className="grid min-w-0 flex-1 gap-0.5 text-left text-inherit [background:none] [border:0] [font:inherit]">
            <span className="truncate" data-testid="native-cli-suggestion-name">{nameOf(item)}</span>
            {notes[item.id] ? <span className="truncate text-yellow" role="status" data-testid="native-cli-suggestion-note">{notes[item.id]}</span>
              : <span className="truncate text-subtext-0" data-testid="native-cli-suggestion-options">{optionsLine(item)}</span>}
          </button>
          <button type="button" disabled={off} data-testid="native-cli-suggestion-approve" onClick={() => void act(item.id, card.id, { action: "start", suggestionId: item.id })} className={button({ size: "sm", variant: "soft" })}>Approve</button>
          <button type="button" disabled={offCancel} data-testid="native-cli-suggestion-cancel" onClick={() => void act(item.id, card.id, { action: "dismiss", suggestionId: item.id })} className={button({ size: "sm" })}>Cancel</button>
        </li>)}
      </ul>
      {notes.all && <div className="text-[0.8rem] text-yellow" role="status" data-testid="native-cli-suggestion-note">{notes.all}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={offCancel} data-testid="native-cli-suggestion-cancel-all" onClick={() => void all({ action: "dismiss" })} className={button({ size: "sm" })}>Cancel all</button>
        <button type="button" disabled={off} data-testid="native-cli-suggestion-approve-all" onClick={() => void all({ action: "start_all" })} className={button({ size: "sm", variant: "soft" })}>Approve all</button>
      </div>
      </>}
      {inbound && outbox.length > 0 && <Outbox posts={outbox} canAct={canAnswer} act={inbound.act} />}
      {inbound && unsent.length > 0 && <Unsent posts={unsent} canAct={canAnswer} act={inbound.act} />}
      {inbound && held.length > 0 && <Held held={held} canAct={canAct} act={inbound.act} onOpen={inbound.onOpen} />}
    </>}
  </Dialog>;
}
