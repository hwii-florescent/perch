import type { StorageStateMessage } from "@perch/shared";
import { socket } from "./ws";

/** This computer's storage scan (`stock:storage`). The core owns every fact and the deletes
 * (`crates/perch-core/src/storage.rs`, `server/storage.rs`) and broadcasts its state whole as
 * `storage.state`, on connect too; this keeps the latest and sends the three requests. Without the
 * capability (an older core) or a connection there is nothing to scan. */
export type StorageState = Omit<StorageStateMessage, "type">;

const CAPABILITY = "storage.v1";
let capabilities: string[] = [];
let state: StorageState | null = null;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };

socket.onMessage((message) => {
  if (message.type === "server.info") {
    capabilities = message.capabilities ?? [];
    notify();
  } else if (message.type === "storage.state") {
    const { type: _type, ...next } = message;
    state = next;
    notify();
  }
});
socket.onConnectionChange(notify);

export const subscribeStorage = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const storageState = () => state;
/** Whether the connected core can scan this computer. */
export const storageAvailable = () => capabilities.includes(CAPABILITY) && socket.connected;

export const scanStorage = () => { if (storageAvailable()) socket.send({ type: "storage.scan" }); };
export const cancelStorageScan = () => { if (storageAvailable()) socket.send({ type: "storage.cancel" }); };
/** Ids of the latest scan only; the core checks each again before deleting it. */
export const cleanStorage = (ids: string[]) => { if (storageAvailable() && ids.length) socket.send({ type: "storage.clean", ids }); };
