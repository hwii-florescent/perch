import type { AgentControlChannel, AgentControlLease, AgentLifecycleStatus, ClientMessage, ServerMessage } from "@perch/shared";
import { socket } from "./ws";
import { onTerminalData } from "./terminalBus";
import { newId } from "./ids";

type Reply = Extract<ServerMessage, { type: "agent.terminal.opened" | "agent.control" | "agent.lifecycle" }>;
interface Pending {
  accept: (message: Reply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  releaseLate?: ClientMessage;
}
interface View {
  /** The host the agent runs on ("local": this core). */
  hostId: string;
  sharedInput: boolean;
  status: AgentLifecycleStatus;
  leases: Partial<Record<AgentControlChannel, AgentControlLease>>;
  listeners: Map<string, (status: AgentLifecycleStatus, controlling: boolean, resizing: boolean) => void>;
}
const pending = new Map<string, Pending>();
// Request ids that already settled, so their late replies are swallowed; one
// that never got its reply keeps the message that releases what it opened.
// Only that plain message: a callback would keep its view's xterm alive.
const retired = new Map<string, ClientMessage | undefined>();
const views = new Map<string, View>();
/** Remote stops in flight: request id → the agent's session. A refusal or an unknown outcome is shown (`onStopNotConfirmed`). */
const stops = new Map<string, string>();
let stopNotConfirmed: (sessionId: string, title: string, detail: string) => void = () => {};
/** Where a remote stop that was refused, or whose outcome is unknown, is shown: the store's notifications. */
export function onStopNotConfirmed(show: typeof stopNotConfirmed): void { stopNotConfirmed = show; }
const UNKNOWN_STOP = new Set(["remote_outcome_unknown", "stop_unconfirmed", "runtime_state_unknown"]);
/** Each open view's way to take the PTY size back, by view id (see `takeBackAllSizes`). */
const takeBacks = new Map<string, { terminalId: () => string | undefined; take: () => Promise<void> }>();

/** This connection's client id, as the core names it in the leases it grants (learnt from the
 * first one): a lease the core hands back under it (a phone giving a terminal's size back) is this
 * page's to use. */
let ownClientId: string | undefined;
/** Terminal views a phone shows (`showOnPhone`). Each holds its terminal's size while shown and the
 * page is in the foreground, and gives it back when hidden, locked or in the background. */
const phoneShown = new Set<{ take: () => Promise<void>; give: () => Promise<void> }>();
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  for (const shown of phoneShown) void (document.hidden ? shown.give() : shown.take()).catch(() => {});
});

/** The device id the core gives a connection with no paired device: this computer's own window. */
export const LOCAL_DEVICE = "local";

/** Another device (a phone) holds this terminal's size. */
export const sizedByOtherDevice = (status: AgentLifecycleStatus | null | undefined): boolean =>
  !!status?.resizeOwner && status.resizeOwner.deviceId !== LOCAL_DEVICE;

/** Take the size of every terminal a phone holds, back to the views here. The one that asked fits itself as it is shown. */
export async function takeBackAllSizes(): Promise<void> {
  const taken = new Set<string>();
  const jobs: Promise<void>[] = [];
  for (const { terminalId, take } of takeBacks.values()) {
    const id = terminalId();
    const view = id ? views.get(id) : undefined;
    if (!id || taken.has(id) || !view || view.leases.resize || !sizedByOtherDevice(view.status)) continue;
    taken.add(id);
    jobs.push(take());
  }
  await Promise.all(jobs);
}

function retire(id: string, releaseLate?: ClientMessage) {
  retired.set(id, releaseLate);
  if (retired.size > 128) retired.delete(retired.keys().next().value!);
}
function request(message: ClientMessage & { requestId: string }, accept: (reply: Reply) => void, releaseLate?: ClientMessage): Promise<void> {
  if (pending.size >= 64) return Promise.reject(new Error("Too many agent requests. Try again shortly."));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(message.requestId);
      retire(message.requestId, releaseLate);
      if (releaseLate) socket.send(releaseLate);
      reject(new Error("Agent request timed out. Reconnect to check its state."));
    }, 15_000);
    pending.set(message.requestId, { timer, reject, releaseLate, accept: (reply) => {
      try { accept(reply); resolve(); } catch (error) { reject(error); }
    } });
    socket.send(message);
  });
}
function notify(view: View) {
  for (const listener of view.listeners.values()) listener(view.status, !!view.leases.input, !!view.leases.resize);
}

/** Dispatch before generic chat errors; attach installs the data listener in
 * this same message turn, before any following live terminal frame. */
export function handleAgentTerminalMessage(message: ServerMessage): boolean {
  if (message.type === "agent.lifecycle.changed") {
    for (const view of views.values()) {
      const key = view.status.key;
      if (view.hostId !== message.hostId) continue;
      if (key.workspaceId !== message.status.key.workspaceId || key.sessionId !== message.status.key.sessionId || key.agentId !== message.status.key.agentId || view.status.revision > message.status.revision) continue;
      view.status = message.status;
      if (view.leases.input?.generation !== message.status.inputOwner?.generation) delete view.leases.input;
      if (view.leases.resize?.generation !== message.status.resizeOwner?.generation) delete view.leases.resize;
      // A phone gave the size back to this connection, which held it before: it sizes the PTY again.
      if (!view.leases.resize && ownClientId && message.status.resizeOwner?.clientId === ownClientId) view.leases.resize = message.status.resizeOwner;
      notify(view);
    }
    // A remote host's status also feeds the store's lifecycle record.
    return message.hostId === "local";
  }
  if (!("requestId" in message) || !message.requestId) return false;
  const stop = stops.get(message.requestId);
  if (stop !== undefined && (message.type === "error" || message.type === "terminal.kill.result")) {
    stops.delete(message.requestId);
    if (message.type === "error") stopNotConfirmed(stop, UNKNOWN_STOP.has(message.code ?? "") ? "Stop not confirmed" : "Agent not stopped", message.message);
    return true;
  }
  const item = pending.get(message.requestId);
  if (!item) {
    const releaseLate = retired.get(message.requestId);
    if (message.type === "agent.terminal.opened" && releaseLate) socket.send(releaseLate);
    return retired.has(message.requestId);
  }
  if (message.type !== "error" && message.type !== "agent.terminal.opened" && message.type !== "agent.control" && message.type !== "agent.lifecycle") return false;
  pending.delete(message.requestId);
  clearTimeout(item.timer);
  retire(message.requestId);
  if (message.type === "error") item.reject(Object.assign(new Error(message.message), { code: message.code }));
  else item.accept(message);
  return true;
}

/** The host went away: the leases it granted are void (the hub dropped them and the remote clears them), so no
 * view of an agent there may type or size it until it attaches and takes control again. */
export function agentHostLost(hostId: string): void {
  for (const view of views.values()) {
    if (view.hostId !== hostId) continue;
    view.leases = {};
    notify(view);
  }
}

/** Read an agent's lifecycle, with perchd's own answer on whether its process runs (`runtimeState`). A read, so it is
 * what a view reconnecting to a remote host decides by; it never starts anything. */
export function readAgentLifecycle(sessionId: string, agentId: string, workspaceId?: string): Promise<AgentLifecycleStatus> {
  let status: AgentLifecycleStatus | undefined;
  return request({ type: "agent.lifecycle.get", requestId: newId(), sessionId, agentId, ...(workspaceId ? { workspaceId } : {}) }, (reply) => {
    if (reply.type !== "agent.lifecycle" || reply.status.key.sessionId !== sessionId) throw new Error("Unexpected agent lifecycle response");
    status = reply.status;
  }).then(() => status!);
}

socket.onConnectionChange((connected) => {
  if (connected) return;
  for (const [id, item] of pending) {
    clearTimeout(item.timer);
    retire(id, item.releaseLate);
    item.reject(new Error("Connection lost. The agent will reconnect when the host returns."));
  }
  pending.clear();
  for (const sessionId of stops.values()) stopNotConfirmed(sessionId, "Stop not confirmed", "The connection was lost before the host answered. Check the agent before stopping it again.");
  stops.clear();
  views.clear();
  ownClientId = undefined;
});

/** Whether the transport this chat's terminal rides on is up. Here it is the page's one socket, which the store's
 * `connected` already says; the native client's terminal has a connection of its own that can drop alone
 * (`crates/perch-native/mods-runtime/react/chat/agent-terminals.mjs`). */
export const useAgentTerminalLive = (_sessionId: string): boolean => true;

export function agentInputGeneration(terminalId: string): number | undefined {
  return views.get(terminalId)?.leases.input?.generation;
}

export function sendAgentTerminalInput(terminalId: string, data: string): boolean {
  const view = views.get(terminalId);
  if (!view) return false;
  if (view.sharedInput || view.leases.input) socket.send({ type: "terminal.input", terminalId, data, ...(view.sharedInput ? { shared: true } : { generation: view.leases.input!.generation }) });
  return true;
}
/** How long a terminal's size must hold still before the PTY is resized, as Ghostty coalesces
 * resizes: a drag or an animation is one resize, and the program repaints once. */
export const RESIZE_QUIET_MS = 25;
const resizeWaits = new Map<string, ReturnType<typeof setTimeout>>();

/** Run `send` once `terminalId`'s size has held still for {@link RESIZE_QUIET_MS}; a newer size replaces it. */
export function afterResizeQuiet(terminalId: string, send: () => void): void {
  clearTimeout(resizeWaits.get(terminalId));
  resizeWaits.set(terminalId, setTimeout(() => { resizeWaits.delete(terminalId); send(); }, RESIZE_QUIET_MS));
}

export function resizeAgentTerminal(terminalId: string, cols: number, rows: number): boolean {
  if (!views.has(terminalId)) return false;
  afterResizeQuiet(terminalId, () => {
    const lease = views.get(terminalId)?.leases.resize;
    if (lease) socket.send({ type: "terminal.resize", terminalId, cols, rows, generation: lease.generation });
  });
  return true;
}

/** Kill the agent this client drives in `sessionId`. Only the view holding
 * input may stop it (the server checks the lease too). A lead's sub-sessions
 * stop too only with `stopSubSessions`, once the lead has; otherwise they keep
 * running as ordinary sessions. A person's Stop asks first (`requestStopAgent`). */
export function stopAgent(sessionId: string, stopSubSessions = false): boolean {
  for (const [terminalId, view] of views) {
    if (view.status.key.sessionId !== sessionId || !view.leases.input) continue;
    // A remote stop is correlated and names the process it means, so a later one under the same key is never
    // stopped by it; its refusal or an unknown outcome is shown as a notification.
    const requestId = view.hostId !== "local" ? newId() : undefined;
    const remote = requestId
      ? { requestId, ...(view.status.runtimeIncarnation ? { expectedIncarnation: view.status.runtimeIncarnation } : {}) }
      : {};
    if (requestId) {
      stops.set(requestId, sessionId);
      if (stops.size > 64) stops.delete(stops.keys().next().value!);
    }
    socket.send({ type: "terminal.kill", terminalId, ...(stopSubSessions ? { stopSubSessions } : {}), ...remote });
    return true;
  }
  return false;
}

/** This view may type, but does not hold authority to stop/delete execution. */
export function isWatchingAgent(sessionId: string): boolean {
  return [...views.values()].some((view) => view.status.key.sessionId === sessionId) && !canStopAgent(sessionId);
}

export function canStopAgent(sessionId: string): boolean {
  return [...views.values()].some((view) => view.status.key.sessionId === sessionId && !!view.leases.input);
}

export function openAgentTerminal(
  sessionId: string, providerId: string, cols: number, rows: number,
  onReady: (terminalId: string, status: AgentLifecycleStatus, replay: string) => void,
  onData: (data: string) => void,
  onStatus: (status: AgentLifecycleStatus, controlling: boolean, resizing: boolean) => void,
  dimensions: () => { cols: number; rows: number } = () => ({ cols, rows }),
  sharedInput = false,
  /** A remote agent names its host; `expectedIncarnation` attaches only to that exact process and never starts one. */
  target: { hostId?: string; expectedIncarnation?: string } = {},
) {
  const viewId = newId();
  const hostId = target.hostId ?? "local";
  const routed = hostId !== "local" ? { hostId } : {};
  let terminalId: string | undefined;
  let unsubscribe: (() => void) | undefined;
  let released = false;
  const releaseMessage: ClientMessage = { type: "agent.terminal.release", sessionId, providerId, viewId, ...routed };
  const releaseRemote = () => socket.send(releaseMessage);
  const release = () => {
    released = true;
    takeBacks.delete(viewId);
    unsubscribe?.();
    releaseRemote();
    if (terminalId) {
      const view = views.get(terminalId);
      view?.listeners.delete(viewId);
      if (!view?.listeners.size) views.delete(terminalId);
    }
  };
  async function acquire(channel: AgentControlChannel, ifUnowned = false) {
    if (released || !terminalId) return;
    const view = views.get(terminalId);
    if (!view) return;
    await request({
      type: "agent.control.acquire",
      requestId: newId(), sessionId, agentId: providerId, workspaceId: view.status.key.workspaceId, channel, ...(ifUnowned ? { ifUnowned: true } : {}),
    }, (reply) => {
      if (reply.type !== "agent.control" || reply.sessionId !== sessionId || reply.agentId !== providerId || reply.channel !== channel) throw new Error("Unexpected agent control response");
      // A released view cannot reclaim a lease after its response arrives.
      if (released) { releaseRemote(); return; }
      if (reply.status && reply.status.revision >= view.status.revision) view.status = reply.status;
      if (reply.lease) { view.leases[channel] = reply.lease; ownClientId = reply.lease.clientId; }
      else delete view.leases[channel];
      notify(view);
    });
  }
  const ready = request({
    type: "agent.terminal.open", requestId: viewId, viewId, sessionId, providerId, cols, rows, ...routed,
    ...(target.expectedIncarnation ? { expectedIncarnation: target.expectedIncarnation } : {}),
  }, (reply) => {
    if (reply.type !== "agent.terminal.opened" || reply.status.key.sessionId !== sessionId || reply.status.providerId !== providerId) throw new Error("Unexpected agent terminal response");
    terminalId = reply.terminalId;
    if (released) { releaseRemote(); return; }
    const view = views.get(terminalId) ?? { hostId, sharedInput, status: reply.status, leases: {}, listeners: new Map() };
    view.status = reply.status;
    view.listeners.set(viewId, onStatus);
    views.set(terminalId, view);
    unsubscribe = onTerminalData(terminalId, onData);
    onReady(terminalId, reply.status, reply.replay);
    notify(view);
  }, releaseMessage);
  const takeResize = async (ifUnowned = false) => {
    await acquire("resize", ifUnowned);
    // The local fit may predate this lease. Synchronize the current grid.
    if (!released && terminalId) {
      const size = dimensions();
      resizeAgentTerminal(terminalId, size.cols, size.rows);
    }
  };
  takeBacks.set(viewId, { terminalId: () => terminalId, take: () => takeResize() });
  /** Give up this view's size, so the desktop view the core hands it back to sizes the PTY again. */
  const giveResize = async () => {
    const view = terminalId ? views.get(terminalId) : undefined;
    const lease = view?.leases.resize;
    if (released || !view || !lease) return;
    await request({
      type: "agent.control.release",
      requestId: newId(), sessionId, workspaceId: view.status.key.workspaceId, agentId: providerId, channel: "resize", generation: lease.generation,
    }, (reply) => {
      if (reply.type !== "agent.control") throw new Error("Unexpected agent control response");
      if (view.leases.resize?.generation === lease.generation) delete view.leases.resize;
      if (reply.status && reply.status.revision >= view.status.revision) view.status = reply.status;
      notify(view);
    });
  };
  /** A phone shows this view: it takes the size now (no typing needed) and on each return to the
   * foreground, and gives it back when it stops showing it (the returned function) or goes to the
   * background. Desktop windows never call this: between them the size follows typing. */
  const showOnPhone = () => {
    let shown = true;
    const phone = {
      take: async () => { await takeResize(); if (!shown || document.hidden) await giveResize(); },
      give: giveResize,
    };
    phoneShown.add(phone);
    if (!document.hidden) void ready.then(phone.take).catch(() => {});
    return () => { shown = false; phoneShown.delete(phone); void giveResize().catch(() => {}); };
  };
  // A person typed here: the size comes to this view, from another window or a phone, once
  // while the request is on its way. Being looked at or focused never moves it.
  let sizing = false;
  const typed = async () => {
    const view = terminalId ? views.get(terminalId) : undefined;
    if (released || sizing || !view || view.leases.resize) return;
    sizing = true;
    try { await takeResize(); } finally { sizing = false; }
  };
  return {
    ready, release, takeResize, typed, showOnPhone,
    takeControl: async (ifUnowned = false) => { await acquire("input", ifUnowned); await takeResize(ifUnowned); },
  };
}
