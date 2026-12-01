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

/** Sets (or, with no command, clears) the project's worktree setup command and whether worktrees agents create run it
 * too. Saving runs nothing; the core re-checks the command. */
export function saveProjectSetup(projectId: string, command: string | null, forAgents: boolean): Promise<void> {
  const state = usePerchStore.getState();
  if (!socket.connected || !state.serverInfo?.capabilities?.includes("project.setup.v1")) {
    return Promise.reject(new Error("Saving a setup command needs a connected local core that supports it."));
  }
  const requestId = newId();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("The core did not confirm the setup command.")), 10_000);
    const off = socket.onMessage((reply) => {
      if (!("requestId" in reply) || reply.requestId !== requestId) return;
      if (reply.type === "project.updated") finish();
      else if (reply.type === "error") finish(new Error(reply.message));
    });
    function finish(error?: Error) {
      clearTimeout(timer); off();
      if (error) reject(error); else resolve();
    }
    socket.send({ type: "project.setup", requestId, projectId, command, forAgents });
  });
}

/** What Run starts: one line of shell source (the Navigator's `>`), or a program and its arguments run by no shell
 * (`tab.new`/`project.new` with `argv`). */
export type RunProgram = Readonly<{ command: string } | { argv: string[] }>;

/** A Run the core holds for the person to confirm (`workspace.run.asked`): the host, the real folder and the program
 * exactly as it will run them. The question shows this and nothing the store says. */
export type RunQuestion = Readonly<{ requestId: string; hostId: string; host: string; workspaceId?: string; folder: string; command?: string; argv?: string[] }>;

/** The Run questions waiting for the person, oldest first; `RunConfirm` (app-owned: no mod draws it or holds its answer)
 * shows the first. The Navigator's Run and `tab.new`/`project.new` with `argv` (a mod, a key, Settings, `perch mod do`)
 * all ask here: installing a mod is not a person's intent to run a program (DECISIONS 2026-11-28). A newer question
 * waits behind the one on screen and never takes over its buttons. */
export const useRunAsk = create<{ queue: (RunQuestion & { answer: (run: boolean) => void })[] }>(() => ({ queue: [] }));

const hostCapable = (hostId: string, capability: string) => {
  const state = usePerchStore.getState();
  return (hostId === "local" ? state.serverInfo?.capabilities : state.workspaceCapabilitiesByHost?.[hostId])?.includes(capability) === true;
};
const runCapable = (hostId: string) => hostCapable(hostId, "workspace.run.v2");

/** Ask the core to hold a Run of `program` in a workspace, or (`project.new`, before its project is added) at `folder`
 * on `hostId`. Resolves what the core will run, for the person to confirm; rejects, asking nothing, when the core
 * refuses (a hidden character, a folder gone, a host whose core cannot hold the question). Given up unanswered, the
 * question is cancelled too, so one the core holds later is no approval nobody sees and keeps no place waiting. */
export function askRun(where: Readonly<{ workspaceId: string } | { hostId: string; folder: string }>, program: RunProgram): Promise<RunQuestion> {
  const state = usePerchStore.getState();
  const hostId = "workspaceId" in where ? state.workspaces.find((w) => w.id === where.workspaceId)?.hostId : where.hostId;
  if (!socket.connected || !hostId || !runCapable(hostId)) return Promise.reject(new Error("Run needs a connected workspace whose core supports it; nothing was asked or run."));
  const requestId = newId();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (socket.connected && hostCapable(hostId, "workspace.run.cancel.v2")) socket.send({ type: "workspace.run.cancel", requestId });
      finish(new Error("The core did not answer; nothing was asked or run."));
    }, 20_000);
    const off = socket.onMessage((reply) => {
      if (!("requestId" in reply) || reply.requestId !== requestId) return;
      if (reply.type === "workspace.run.asked") {
        const named = reply.hostId === "local" ? "This computer" : usePerchStore.getState().hosts.find((h) => h.id === reply.hostId)?.name ?? reply.hostId;
        finish(undefined, Object.freeze({ requestId, hostId: reply.hostId, host: named, workspaceId: reply.workspaceId, folder: reply.folder, command: reply.command, argv: reply.argv && Object.freeze([...reply.argv]) as string[] }));
      } else if (reply.type === "error") finish(new Error(reply.message));
    });
    const offConnection = socket.onConnectionChange((connected) => { if (!connected) finish(new Error("The core went away; nothing was asked or run.")); });
    function finish(error?: Error, question?: RunQuestion) {
      clearTimeout(timer); off(); offConnection();
      if (error) reject(error); else resolve(question!);
    }
    socket.send({ type: "workspace.run.ask", requestId, ...("workspaceId" in where ? { workspaceId: where.workspaceId } : { folder: where.folder, ...(where.hostId !== "local" ? { hostId: where.hostId } : {}) }), ...program });
  });
}

/** Show `question` to the person once the ones before it are answered. Resolves true only when they confirm it, false
 * when they cancel; the first answer counts. A cancel also drops the core's approval (`workspace.run.cancel`), so it
 * can never run and no longer counts against the questions the core lets wait. */
export function confirmRun(question: RunQuestion): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const pending = { ...question, answer: (run: boolean) => {
      if (answered) return;
      answered = true;
      useRunAsk.setState((state) => ({ queue: state.queue.filter((q) => q !== pending) }));
      if (!run && socket.connected && hostCapable(question.hostId, "workspace.run.cancel.v2")) socket.send({ type: "workspace.run.cancel", requestId: question.requestId });
      resolve(run);
    } };
    useRunAsk.setState((state) => ({ queue: [...state.queue, pending] }));
  });
}

/** Ask, show, and once the person confirms run `program` in workspace `workspaceId`: the new session's id, or null when
 * they cancel (nothing ran). */
export async function askAndRun(workspaceId: string, program: RunProgram): Promise<string | null> {
  const question = await askRun({ workspaceId }, program);
  return (await confirmRun(question)) ? runConfirmed(question, workspaceId) : null;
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

/** Runs the Run the person confirmed (`question`) in a new terminal of workspace `workspaceId`: the core runs only what
 * it held for that question, once, and only while the workspace is at the folder it showed. */
export function runConfirmed(question: RunQuestion, workspaceId: string): Promise<string> {
  const state = usePerchStore.getState();
  const workspace = state.workspaces.find((w) => w.id === workspaceId);
  if (!socket.connected || !workspace || workspace.hostId !== question.hostId || !runCapable(workspace.hostId)) {
    return Promise.reject(new Error("Run needs a connected workspace whose core supports it; nothing ran."));
  }
  const hostId = workspace.hostId;
  const requestId = question.requestId;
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
    socket.send({ type: "workspace.run", requestId, workspaceId, ...(question.argv ? { argv: [...question.argv] } : { command: question.command ?? "" }) });
  });
}
