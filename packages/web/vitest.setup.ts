// Importing the store connects its socket (store/index.ts), and a test environment has no core to answer: the
// real WebSocket is refused a few milliseconds later, which sets the store's `connected` back to false under a test
// that had just set it true, and its reconnect timer fires again after the environment is gone. Where it landed
// depended on the machine's load, so a full run failed tests that passed alone. Every test file gets a socket that
// stays connecting and says nothing; a test that needs a socket's behaviour stubs its own (`vi.stubGlobal`).
class IdleWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly readyState = IdleWebSocket.CONNECTING;
  binaryType = "blob";
  constructor(readonly url: string) {
    super();
  }
  send() {}
  close() {}
}

Object.defineProperty(globalThis, "WebSocket", { value: IdleWebSocket, writable: true, configurable: true });
