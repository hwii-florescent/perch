/** Explicit Run uses a new owned process, never input to an existing terminal.
 * A lost acknowledgement has an UNKNOWN outcome. No retries or reconnect queue.
 */
import { create } from "zustand";
import { socket } from "./ws";
import { newId } from "./ids";
import { usePerchStore } from "./store";
import { hasHidden } from "./visibleText";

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

/** What a person is asked to approve, read once when the question is asked: the workspace, its host and folder, and
 * the command line exactly as the core will run it. Running it later uses this, never what the store says by then. */
export type RunTarget = Readonly<{ workspaceId: string; hostId: string; host: string; path: string; command: string }>;

/** The one Run question on screen (`RunConfirm`, app-owned: no mod draws it or holds its answer). The Navigator's Run
 * and `tab.new`/`project.new` with `argv` (a mod, a key, Settings, `perch mod do`) all ask here: installing a mod is
 * not a person's intent to run a program (DECISIONS 2026-11-28). */
export const useRunAsk = create<{ pending: (RunTarget & { answer: (run: boolean) => void }) | null }>(() => ({ pending: null }));

/** Ask the person to run `command` in workspace `workspaceId`. Resolves the target they saw once they accept it, or
 * null when they cancel or a newer question replaces this one (one at a time; an unanswered one never runs later).
 * Answers after the first are ignored. Rejects, asking nothing, when the workspace is unknown or the command holds a
 * character the question could not show as it runs. */
export function confirmRun(workspaceId: string, command: string): Promise<RunTarget | null> {
  const state = usePerchStore.getState();
  const workspace = state.workspaces.find((w) => w.id === workspaceId);
  if (!workspace) return Promise.reject(new Error("Run needs a workspace Perch lists."));
  if (!command.trim() || hasHidden(command)) return Promise.reject(new Error("Run takes one line without control or invisible formatting characters; nothing was asked or run."));
  const host = workspace.hostId === "local" ? "This computer" : state.hosts.find((h) => h.id === workspace.hostId)?.name ?? workspace.hostId;
  const target: RunTarget = Object.freeze({ workspaceId, hostId: workspace.hostId, host, path: workspace.path, command });
  useRunAsk.getState().pending?.answer(false);
  return new Promise((resolve) => {
    let answered = false;
    const pending = { ...target, answer: (run: boolean) => {
      if (answered) return;
      answered = true;
      if (useRunAsk.getState().pending === pending) useRunAsk.setState({ pending: null });
      resolve(run ? target : null);
    } };
    useRunAsk.setState({ pending });
  });
}

/** Run what the person approved: refused, running nothing, when the workspace has since moved to another host or
 * folder (a linked worktree's path can change under the same id); the core checks the folder again on admission. */
export function runTarget(target: RunTarget): Promise<string> {
  const workspace = usePerchStore.getState().workspaces.find((w) => w.id === target.workspaceId);
  if (workspace && (workspace.hostId !== target.hostId || workspace.path !== target.path)) {
    return Promise.reject(new Error(`The workspace is now at ${workspace.path} (you confirmed ${target.path}); nothing ran.`));
  }
  return runInWorkspace(target.workspaceId, target.command, target.path);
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

/** Runs `command` in a new terminal of the workspace. Only for a confirmed target: `runTarget`. `expectedPath`: the
 * folder the person confirmed, which the core requires the workspace to still be at. */
export function runInWorkspace(workspaceId: string, command: string, expectedPath?: string): Promise<string> {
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
    socket.send({ type: "workspace.run", requestId, workspaceId, command, ...(expectedPath === undefined ? {} : { expectedPath }) });
  });
}
