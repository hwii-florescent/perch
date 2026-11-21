//! The native `nativeUi.ts`: a chat's transcript is the window's (`perch.chatFeed`, kept in Rust as `ChatFeed`), not a
//! message stream. Each change gives the screen the snapshot's head and each message's and block's key with a version;
//! only the entries whose version moved are read (`perch.chatParts`), and the rest keep their objects, so their rows
//! (memoised) are not drawn again and a long transcript is not copied into the script on every streamed line.
import { flushSync } from "react-dom";
import { host } from "../bound.mjs";
import { exchange } from "./ws.mjs";

/** `uncertain`: the request may have reached the CLI (timeout, lost connection, unconfirmed delivery), so a send must
 * never be replayed as the same message. Anything else provably did not deliver. */
export class NativeUiError extends Error {
  constructor(message, uncertain = false) { super(message); this.uncertain = uncertain; }
}

/** `held` (key -> [version, value]) brought to `listed` ([key, version] pairs); the entries in order. */
function entries(session, provider, name, listed, held) {
  const want = listed.filter(([key, version]) => held.get(key)?.[0] !== version).map(([key]) => key);
  if (want.length) for (const [key, version, value] of host().chatParts(session, provider, name, want)) held.set(key, [version, value]);
  if (held.size > listed.length) {
    const keep = new Set(listed.map(([key]) => key));
    for (const key of held.keys()) if (!keep.has(key)) held.delete(key);
  }
  return listed.map(([key]) => held.get(key)?.[1]).filter((value) => value !== undefined);
}

export function subscribeNativeUi(session, provider, listener) {
  const messages = new Map();
  const blocks = new Map();
  let revision = null;
  let stopped = false;
  const check = () => {
    if (stopped) return;
    const feed = host().chatFeed(session, provider);
    if (!feed || feed.revision === revision) return;
    revision = feed.revision;
    const snapshot = { ...feed.head, messages: entries(session, provider, "messages", feed.messages, messages) };
    if (feed.head.transcript) snapshot.transcript = { ...feed.head.transcript, blocks: entries(session, provider, "blocks", feed.blocks, blocks) };
    // Committed in this call, not in React's later work: a copy mounted again (Chat, Terminal, Chat) had its scheduled
    // render never run, and showed an empty transcript until the next change.
    flushSync(() => listener(snapshot));
  };
  const stop = host().subscribe(check);
  check();
  return () => { stopped = true; stop(); };
}

const TIMEOUT_MS = 15_000;
let pending = 0;
export function requestNativeUi(request) {
  if (pending >= 32) return Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond."));
  pending++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new NativeUiError("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", true)), TIMEOUT_MS);
    exchange(request).then((reply) => {
      if (reply?.type === "error") reject(new NativeUiError(reply.message, reply.code === "native_ui_delivery_unconfirmed"));
      else if (reply?.sessionId !== request.sessionId || (reply.type === "agent.ui.snapshot" && reply.providerId !== request.providerId)) reject(new Error("Unexpected native CLI response"));
      else resolve(reply);
    }, (error) => {
      // ponytail: the window says "Nothing was sent." when it refused before sending (no terminal attached, a message
      // it does not carry); anything else (the connection went) may have reached the CLI. A structured reason would
      // need the host error to carry a code.
      const message = String(error?.message ?? error);
      reject(new NativeUiError(message, !message.includes("Nothing was sent")));
    }).finally(() => { clearTimeout(timer); pending--; });
  });
}
