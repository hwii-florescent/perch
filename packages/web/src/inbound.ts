import { useCallback, useEffect, useRef, useState } from "react";
import type { BotPost, HeldMessage, InboundActResultMessage } from "@perch/shared";
import { newId } from "./ids";
import { usePerchStore } from "./store";
import { socket } from "./ws";

/** What a session does with messages from other sessions, and the messages it holds for its person. The core
 * keeps both and enforces them (`crates/perch-core/src/server/inbound.rs`); this asks, keeps the latest answer
 * and sends the person's choice. Without the capability (an older core), for a remote session or without a
 * connection there is nothing to show. */
const CAPABILITY = "inbound.v1";
const TIMEOUT_MS = 5000;
const ACT_TIMEOUT_MS = 30_000;

export type InboundModeName = "accept" | "hold" | "refuse";
/** `posts`: a bot's lead's posts and their receipts, with the outbox (`bots.v1`). `stopped`: that bot is stopped, so
 * its posts are answered and its tasks dismissed without the input lease. */
export interface InboundState { mode: InboundModeName; held: HeldMessage[]; posts?: BotPost[]; stopped?: boolean }
const NONE: InboundState = { mode: "accept", held: [] };

const pending = new Map<string, (state: InboundState | null) => void>();
const listeners = new Set<(sessionId: string) => void>();
const acting = new Map<string, (result: InboundOutcome) => void>();
/** What an action came to, in the core's words. */
export type InboundOutcome = Pick<InboundActResultMessage, "outcome" | "reason" | "count">;
const UNHEARD: InboundOutcome = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };

socket.onMessage((message) => {
  if (message.type === "inbound.state") {
    const mode = message.mode === "hold" || message.mode === "refuse" ? message.mode : "accept";
    pending.get(message.requestId)?.(message.error ? null : { mode, held: message.held, posts: message.posts ?? [], ...(message.stopped ? { stopped: true } : {}) });
    pending.delete(message.requestId);
  } else if (message.type === "inbound.changed") {
    for (const listener of listeners) listener(message.sessionId);
  } else if (message.type === "inbound.act.result") {
    acting.get(message.requestId)?.({ outcome: message.outcome, reason: message.reason, count: message.count });
    acting.delete(message.requestId);
  }
});
socket.onConnectionChange((connected) => {
  if (connected) return;
  for (const [id, settle] of pending) { settle(null); pending.delete(id); }
  for (const [id, settle] of acting) { acting.delete(id); settle(UNHEARD); }
});

function ask(sessionId: string): Promise<InboundState | null> {
  const requestId = newId();
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    setTimeout(() => { if (pending.delete(requestId)) resolve(null); }, TIMEOUT_MS);
    // A bot lead's posts are asked for only from a core that has bots.
    const bots = usePerchStore.getState().serverInfo?.capabilities?.includes("bots.v1") ?? false;
    socket.send({ type: "inbound.get", requestId, sessionId, ...(bots ? { bots: true } : {}) });
  });
}

export interface InboundAction {
  sessionId: string;
  action: "set_mode" | "deliver" | "discard" | "deliver_all" | "discard_all" | "post" | "discard_post" | "retry_post" | "deliver_again" | "dismiss_post";
  mode?: InboundModeName;
  messageId?: string;
  /** A bot's post (`post`, `discard_post`, `retry_post`, and for a message that is unresolved `deliver_again` or
   * `dismiss_post`), and the edited text for `post`. */
  postId?: string;
  text?: string;
  /** The chat's input lease; deliver and discard need it, the mode does not. */
  generation?: number;
}

/** Set the mode, or deliver or discard what is held. */
export function actOnInbound(args: InboundAction): Promise<InboundOutcome> {
  const requestId = newId();
  return new Promise((resolve) => {
    acting.set(requestId, resolve);
    setTimeout(() => { if (acting.delete(requestId)) resolve(UNHEARD); }, ACT_TIMEOUT_MS);
    socket.send({ type: "inbound.act", requestId, ...args });
  });
}

const MENU_LABEL: Record<InboundModeName, string> = {
  accept: "Accept messages from other sessions",
  hold: "Hold messages for my approval",
  refuse: "Refuse messages from other sessions",
};

/** The session row menu's three choices for what the session does with messages from other sessions, the
 * current one marked. Only for an agent session on this computer, and only when the core can do it. */
export function inboundMenuItems(session: { id: string; hostId?: string; cliProviderId?: string; inboundMode?: "hold" | "refuse" }): { label: string; testId: string; onSelect: () => void }[] {
  const state = usePerchStore.getState();
  if (!session.cliProviderId || (session.hostId ?? "local") !== "local" || !state.serverInfo?.capabilities?.includes(CAPABILITY)) return [];
  const current = session.inboundMode ?? "accept";
  return (Object.keys(MENU_LABEL) as InboundModeName[]).map((mode) => ({
    label: `${mode === current ? "✓ " : ""}${MENU_LABEL[mode]}`,
    testId: `session-inbound-${mode}-${session.id}`,
    onSelect: () => { if (mode !== current) void actOnInbound({ sessionId: session.id, action: "set_mode", mode }); },
  }));
}

/** Whether the connected core can do inbound control at all. */
export function useInboundAvailable(): boolean {
  return usePerchStore((state) => state.serverInfo?.capabilities?.includes(CAPABILITY) === true);
}

/** The mode and held messages of `sessionId`; the default (accepting, nothing held) while unknown. `settled`: the core
 * has answered (or failed to) for this session, or will not be asked, so what `state` says is no longer a guess. */
export function useInbound(sessionId: string): { state: InboundState; settled: boolean; refresh: () => void } {
  const connected = usePerchStore((state) => state.connected);
  const local = usePerchStore((state) => (state.sessions.find((session) => session.id === sessionId)?.hostId ?? "local") === "local");
  const capable = useInboundAvailable();
  // `state: null`: asked and not answered (an error or a timeout), which still ends the wait.
  const [answer, setAnswer] = useState<{ sessionId: string; state: InboundState | null }>({ sessionId: "", state: NONE });
  const enabled = connected && local && capable;
  const live = useRef(true);
  // Answers can arrive out of order: one asked for before the one shown never replaces it.
  const order = useRef({ asked: 0, shown: 0 });
  // Counts the changes of `enabled`: what a request asked in an earlier one comes to (its answer, or its failure when the
  // connection goes) says nothing of this one.
  const connection = useRef(0);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const refresh = useCallback(() => {
    if (!enabled) return;
    const asked = ++order.current.asked;
    const during = connection.current;
    void ask(sessionId).then((state) => {
      if (!live.current || asked < order.current.shown || during !== connection.current) return;
      // A newer request is out: its answer or its failure decides, not this older one's.
      if (!state) { if (asked !== order.current.asked) return; setAnswer((was) => (was.sessionId === sessionId ? was : { sessionId, state: null })); return; }
      order.current.shown = asked;
      setAnswer({ sessionId, state });
    });
  }, [enabled, sessionId]);
  // An answer from an earlier connection says nothing of this one: the core is asked again, and until it answers the bot may have started or stopped meanwhile.
  useEffect(() => { connection.current++; if (!enabled) setAnswer({ sessionId: "", state: NONE }); }, [enabled]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    const listener = (changed: string) => { if (changed === sessionId) refresh(); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [enabled, sessionId, refresh]);
  const answered = enabled && answer.sessionId === sessionId;
  return { state: (answered && answer.state) || NONE, settled: !enabled || answered, refresh };
}
