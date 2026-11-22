//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { host } from "../bound.mjs";
import { emit, hear } from "./ws.mjs";

/** The chat's lease on terminal `id` (the session's id here): null (the window fills it in) while this window holds the
 * input, else undefined (no lease: the chat asks to take control first). */
export function agentInputGeneration(id) {
  return host().chatView(id)?.controlling ? null : undefined;
}

/** Whether the connection the chat's terminal rides on is up: the window's connection can be fine while the terminal's own
 * dropped (`perch.chatView`'s `down`, until it attaches again). The chat reads it with the window's `connected`. */
export function useAgentTerminalLive(sessionId) {
  return useSyncExternalStore((listener) => host().subscribe(listener), () => !host().chatView(sessionId)?.down);
}

export function openAgentTerminal(sessionId, _providerId, _cols, _rows, onReady, _onData, onStatus) {
  let released = false;
  let opened = false;
  let seen = null;
  let exited = false;
  let ready;
  const readied = new Promise((resolve) => { ready = resolve; });
  const check = () => {
    if (released) return;
    hear();
    const view = host().chatView(sessionId);
    if (view === seen) return;
    seen = view;
    // Committed in this call, as the transcript is (`native-ui.mjs`).
    flushSync(() => {
      if (!opened && view.live) {
        opened = true;
        onReady(sessionId, view.lifecycle ?? {}, "");
        ready();
      }
      if (opened) onStatus(view.lifecycle, view.controlling, false);
    });
    // The CLI ended: the web hears `terminal.exit` on its socket; here the tab's terminal says so.
    if (view.exited && !exited) emit({ type: "terminal.exit", terminalId: sessionId });
    exited = view.exited;
  };
  const stop = host().subscribe(check);
  check();
  return {
    ready: readied,
    release: () => { released = true; stop(); },
    takeControl: async (ifUnowned = false) => {
      const view = host().chatView(sessionId);
      if (released || view.controlling || (ifUnowned && view.inputElsewhere)) return;
      host().chatTakeControl(sessionId);
    },
    takeResize: async () => {},
    typed: async () => {},
    showOnPhone: () => () => {},
  };
}
