//! A socket that never connects: the harness feeds the app's store from a fixture, so nothing may reach for a core.
//! Same surface as `packages/web/src/ws.ts`. A screen whose fixture answers what it asks (the chat) installs a
//! stand-in core (`installCore`): each message sent gets that core's reply, heard by the listeners a moment later, as
//! a socket would deliver it; a message it does not answer is never answered. Without one every call is a no-op.
export type ServerMessageHandler = (msg: unknown) => void;
export type ConnectionHandler = (connected: boolean) => void;
type Frame = { type: string; requestId?: string } & Record<string, unknown>;

let core: ((frame: Frame) => unknown) | null = null;
const handlers = new Set<ServerMessageHandler>();
export function installCore(answer: (frame: Frame) => unknown): void { core = answer; }

export const socket = {
  connect(): void {},
  recoverTerminalStream(): void {},
  send(msg: unknown): void {
    const reply = core?.(msg as Frame);
    if (reply) setTimeout(() => { for (const handler of [...handlers]) handler(reply); }, 0);
  },
  switchSession(_sessionId: string): void {},
  newSession(): void {},
  connected: false,
  currentSessionId: null as string | null,
  onMessage(handler: ServerMessageHandler): () => void { handlers.add(handler); return () => void handlers.delete(handler); },
  onConnectionChange(_handler: ConnectionHandler): () => void { return () => {}; },
};
