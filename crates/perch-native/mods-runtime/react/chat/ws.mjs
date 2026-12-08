//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest (an answer
//! that names no lease too) on the window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
import { host } from "../bound.mjs";

const messages = new Set();
const connections = new Set();

/** Whether `frame` goes on the agent's terminal connection. */
export const viaTerminal = (frame) => frame.type.startsWith("agent.ui.") || frame.generation !== undefined;

/** Tells the listeners `message`, as the socket tells them a message from the core. */
export function emit(message) {
  for (const listener of [...messages]) {
    try { listener(message); } catch (error) { console.error(`chat: ${error?.message ?? error}`); }
  }
}

let heard = null;
/** Tells the listeners what the core broadcast to the window since the last call (`suggestions.changed`,
 * `inbound.changed`): no request of the chat's asked for it, and nothing here holds a socket to hear it on. Called
 * whenever the host notifies the open chat; the first call only learns where the broadcasts stand. */
export function hear() {
  const news = host().chatBroadcasts(heard);
  heard = news.seq;
  for (const message of news.messages) emit(message);
}

/** Sends `frame`; settles with the core's reply under `frame`'s request id. Rejects when it could not be sent or the
 * connection went before the reply; the error says which. */
export async function exchange(frame) {
  const reply = await host().chatExchange(frame.sessionId ?? "", frame, viaTerminal(frame));
  return reply && typeof reply === "object" && frame.requestId !== undefined ? { ...reply, requestId: frame.requestId } : reply;
}

export const socket = {
  send(frame) {
    exchange(frame).then(emit, (error) => {
      if (frame.requestId !== undefined) emit({ type: "error", requestId: frame.requestId, message: String(error?.message ?? error) });
    });
  },
  onMessage(listener) { messages.add(listener); return () => messages.delete(listener); },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(listener) { connections.add(listener); return () => connections.delete(listener); },
};
