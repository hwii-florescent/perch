/** Explicit Run uses a new owned process, never input to an existing terminal.
 * A lost acknowledgement has an UNKNOWN outcome. No retries or reconnect queue.
 */
import { create } from "zustand";
import { socket } from "./ws";
import { newId } from "./ids";
import { usePerchStore } from "./store";

/** Replaces the project's saved Run commands. Saving runs nothing; the core re-checks every command. */
export function saveProjectCommands(projectId: string, commands: string[]): Promise<void> {
  const state = usePerchStore.getState();
  if (!socket.connected || !state.serverInfo?.capabilities?.includes("project.commands.v1")) {
    return Promise.reject(new Error("Saving commands needs a connected local core that supports it."));
  }
  const requestId = newId();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("The core did not confirm the saved commands.")), 10_000);
    const off = socket.onMessage((reply) => {
      if (!("requestId" in reply) || reply.requestId !== requestId) return;
      if (reply.type === "project.updated") finish();
      else if (reply.type === "error") finish(new Error(reply.message));
    });
    function finish(error?: Error) {
      clearTimeout(timer); off();
      if (error) reject(error); else resolve();
    }
    socket.send({ type: "project.commands", requestId, projectId, commands });
  });
}

/** A program a mod, a key or `perch mod do` asked to run (`tab.new`/`project.new` with `argv`), waiting on the
 * person's answer in `RunConfirm`: installing a mod is not a person's intent to run a program (DECISIONS 2026-11-28). */
export const useRunAsk = create<{ pending: { workspaceId: string; command: string; answer: (run: boolean) => void } | null }>(() => ({ pending: null }));

/** True once the person confirms running `command` in workspace `workspaceId`; false on cancel, or when a newer ask
 * replaces this one (one question at a time, and an unanswered one never runs later). */
export function confirmRun(workspaceId: string, command: string): Promise<boolean> {
  useRunAsk.getState().pending?.answer(false);
  return new Promise((resolve) => {
    const pending = { workspaceId, command, answer: (run: boolean) => {
      if (useRunAsk.getState().pending === pending) useRunAsk.setState({ pending: null });
      resolve(run);
    } };
    useRunAsk.setState({ pending });
  });
}

/** How long a lost remote Run reply waits for its host to come back and list its sessions. */
const RECONCILE_MS = 120_000;

/** A remote Run whose reply was lost: it ran exactly when the host's session list, read after the host returns, holds
 * its deterministic session `run-<requestId>`. Only a list the hub tags as this host's fresh one counts: any other
 * (another host's update, a reply to our own request) carries this host's rows from before the drop. Nothing is resent;
 * with no answer in time the outcome stays unknown. */
function reconcileLostRun(hostId: string, requestId: string): Promise<string> {
  const sessionId = `run-${requestId}`;
  return new Promise((resolve, reject) => {
    let away = false;
    let back = false;
    const timer = setTimeout(() => finish(new Error("Run outcome is unknown: the host has not come back. Check its terminals before running again.")), RECONCILE_MS);
    const off = socket.onMessage((message) => {
      if (message.type === "host.info" && message.hostId === hostId) {
        if (message.state !== "connected") away = true;
        else if (away) back = true;
      } else if (message.type === "session.list" && back && message.refreshedHostId === hostId) {
        if (message.sessions.some((session) => session.id === sessionId)) finish(undefined, sessionId);
        else finish(new Error("Run was not started on the host; nothing ran."));
      }
    });
    function finish(error?: Error, id?: string) {
      clearTimeout(timer); off();
      if (error) reject(error); else resolve(id!);
    }
  });
}

export function runInWorkspace(workspaceId: string, command: string): Promise<string> {
  const state = usePerchStore.getState();
  const workspace = state.workspaces.find((w) => w.id === workspaceId);
  const capabilities = workspace?.hostId === "local" ? state.serverInfo?.capabilities : state.workspaceCapabilitiesByHost?.[workspace?.hostId ?? ""];
  if (!socket.connected || !workspace || !capabilities?.includes("workspace.run.v1")) {
    return Promise.reject(new Error("Run needs a connected workspace whose core supports it."));
  }
  const hostId = workspace.hostId;
  const requestId = newId();
  return new Promise((resolve, reject) => {
    const unknown = () => finish(new Error("Run outcome is unknown. Check the workspace’s terminals before running again."));
    const timer = setTimeout(unknown, 20_000);
    const off = socket.onMessage((reply) => {
      if (!("requestId" in reply) || reply.requestId !== requestId) return;
      if (reply.type === "workspace.run.started") finish(undefined, reply.sessionId);
      else if (reply.type === "error" && reply.code === "remote_outcome_unknown" && hostId !== "local") {
        clearTimeout(timer); off(); offConnection();
        reconcileLostRun(hostId, requestId).then(resolve, reject);
      } else if (reply.type === "error") finish(new Error(reply.message));
    });
    const offConnection = socket.onConnectionChange((connected) => { if (!connected) unknown(); });
    function finish(error?: Error, sessionId?: string) {
      clearTimeout(timer); off(); offConnection();
      if (error) reject(error);
      else if (sessionId) resolve(sessionId);
    }
    socket.send({ type: "workspace.run", requestId, workspaceId, command });
  });
}
