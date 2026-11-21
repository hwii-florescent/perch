//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
import { useSyncExternalStore } from "react";
import { host } from "../bound.mjs";
import { exchange } from "./ws.mjs";

let commands = {};
const asked = new Set();
const own = new Set();
const tell = () => { for (const listener of [...own]) listener(); };

function fetchCommands(sessionId) {
  if (!sessionId || asked.has(sessionId)) return;
  asked.add(sessionId);
  exchange({ type: "commands.list", sessionId }).then((reply) => {
    if (reply?.type !== "commands.list") return;
    commands = { ...commands, [sessionId]: { claude: reply.claude ?? [], codex: reply.codex ?? [], pi: reply.pi ?? [], omp: reply.omp ?? [] } };
    tell();
  }, () => asked.delete(sessionId));
}
const switchSession = (id) => { host().command("session.open", { id }); };

let made = null;
/** The store's state now: one object while nothing it holds changed, so a selector gives the same answer. */
function getState() {
  const window = host().chatStore();
  if (made?.window === window && made.commands === commands) return made.state;
  const state = {
    connected: window.connected,
    sessions: window.sessions,
    activeHostId: "local",
    workspaceProjects: window.workspaceProjects,
    serverInfo: { capabilities: window.capabilities },
    workspaceCapabilitiesByHost: window.hostCapabilities,
    sessionCommands: commands,
    fetchCommands,
    switchSession,
  };
  made = { window, commands, state };
  return state;
}

function subscribe(listener) {
  own.add(listener);
  const stop = host().subscribe(listener);
  return () => { own.delete(listener); stop(); };
}

export function usePerchStore(selector) {
  return useSyncExternalStore(subscribe, () => selector(getState()));
}
usePerchStore.getState = getState;
