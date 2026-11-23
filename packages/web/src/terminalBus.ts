/**
 * Raw terminal byte stream, deliberately kept outside the zustand store.
 * PTY output can arrive many times a second; routing it through reactive
 * state would re-render the whole subscribed tree per chunk. Terminal.tsx
 * subscribes directly and writes straight into xterm.js instead. Session
 * metadata (existence, cols/rows, exit code) still lives in the store since
 * that only changes rarely and other UI (status bar, tab badges) cares
 * about it.
 *
 * Each view of a persistent shell gets its own frames, naming the view: such a
 * frame goes only to that view's listener (and to listeners that name no view),
 * so two views of one shell on a page never write each other's output. A frame
 * naming no view (an agent terminal, an older core) goes to every listener.
 */

type Listener = (data: string) => void;
interface Entry { listener: Listener; viewId?: string }

const listeners = new Map<string, Set<Entry>>();

export function emitTerminalData(terminalId: string, data: string, viewId?: string): void {
  const set = listeners.get(terminalId);
  if (!set) return;
  for (const entry of set) if (!viewId || !entry.viewId || entry.viewId === viewId) entry.listener(data);
}

export function onTerminalData(terminalId: string, listener: Listener, viewId?: string): () => void {
  let set = listeners.get(terminalId);
  if (!set) {
    set = new Set();
    listeners.set(terminalId, set);
  }
  const entry: Entry = { listener, viewId };
  set.add(entry);
  return () => {
    set?.delete(entry);
    if (set?.size === 0 && listeners.get(terminalId) === set) listeners.delete(terminalId);
  };
}
