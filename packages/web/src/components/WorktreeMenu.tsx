/**
 * WorktreeMenu.tsx: a git project's "+" (new workspace on a new worktree) and its worktree list. The screen is
 * `stock:worktree` (`stock-ui/worktree/main.tsx`) or the person's package chosen for it; this file gives it the
 * project's worktrees and what the host supports, and binds each operation to the store's `worktree.*` requests
 * (the dirty guard and kept-branch review are the core's answers, passed through).
 */
import { useMemo } from "react";
import type { WorktreeReply } from "../store";
import { usePerchStore } from "../store";
import WorktreeScreen from "../stock-ui/worktree/main";
import { saveProjectSetup } from "../runs";
import { StockRoute } from "./mod-root";

export interface WorktreeMenuProps {
  hostId: string;
  /** The project group's cwd — used as the repo path for every git call. */
  cwd: string;
  /** `${hostId}:${cwd}` — the shared project key (store cache + leader,W). */
  projectKey: string;
  /** Extra classes for the + trigger (the sidebar project row hides it until hover). */
  className?: string;
}

/** Start `agent` in the workspace at `path` once the core has registered it
 * (a background create reports the path before the workspace exists). */
function startPaneWhenReady(hostId: string, path: string, agent: string) {
  const find = () => usePerchStore.getState().workspaces.find((w) => w.hostId === hostId && w.path === path && w.state !== "archived");
  let finished = false;
  let stop = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Unsubscribe before starting: createSessionOnHost updates the store, which
  // would re-enter this listener.
  const check = () => {
    const workspace = find();
    if (!workspace || finished) return;
    finished = true;
    stop();
    clearTimeout(timer);
    const state = usePerchStore.getState();
    state.focusWorkspace(workspace.id);
    state.createSessionOnHost(hostId, path, agent);
  };
  stop = usePerchStore.subscribe(check);
  timer = setTimeout(() => { finished = true; stop(); }, 5 * 60_000);
  check();
}

const answer = (reply: WorktreeReply) => (reply.type === "worktree.error" ? { error: reply.message, dirty: reply.dirty } : {});

/** A project's saved worktree setup command (`settings.worktreeSetup`), or null. */
export function savedSetup(settings: Record<string, unknown> | undefined): { command: string; forAgents: boolean } | null {
  const setup = settings?.worktreeSetup as { command?: unknown; forAgents?: unknown } | undefined;
  return typeof setup?.command === "string" && setup.command ? { command: setup.command, forAgents: setup.forAgents === true } : null;
}

export function WorktreeMenu({ hostId, cwd, projectKey, className }: WorktreeMenuProps) {
  const worktrees = usePerchStore((s) => s.worktrees[projectKey]);
  const hostCaps = usePerchStore((s) => (hostId === "local" ? s.serverInfo?.capabilities : s.workspaceCapabilitiesByHost[hostId]));
  // Hosts that run creates in the background (`worktree.job`, relayed for a remote): the form closes at once and
  // progress shows as a sidebar row.
  const background = hostCaps?.includes("worktree.job") === true;
  const projects = usePerchStore((s) => s.workspaceProjects);
  const workspaces = usePerchStore((s) => s.workspaces);
  const emptyAgent = usePerchStore((s) => s.settings?.emptyWorkspaceAgent);
  const menuRequest = usePerchStore((s) => s.worktreeMenuRequest);
  // Parent workspace choices: this repo's active linked worktrees.
  const parentChoices = useMemo(() => {
    if (!hostCaps?.includes("workspace.nest")) return [];
    const project = projects.find((p) => p.hostId === hostId && p.repoPath === cwd);
    return project ? workspaces.filter((w) => w.projectId === project.id && w.parentWorkspaceId && w.state !== "archived" && !w.hidden).map((w) => ({ id: w.id, name: w.name, path: w.path })) : [];
  }, [hostCaps, projects, workspaces, hostId, cwd]);
  const deleteSupported = hostCaps?.includes("worktree.delete") === true;
  const project = projects.find((p) => p.hostId === hostId && p.repoPath === cwd);
  // A setup command is this computer's: set in its core's project settings, run in its own Run terminal. It belongs
  // to a Project: a plain folder's menu offers none.
  const setupSupported = hostId === "local" && hostCaps?.includes("project.setup.v1") === true && !!project;
  const setup = useMemo(() => savedSetup(project?.settings), [project?.settings]);
  const projectId = project?.id;
  const actions = useMemo(() => {
    const store = usePerchStore.getState;
    return {
      list: () => store().listWorktrees(hostId, cwd).then(answer),
      create: async ({ branch, newBranch, path, extra, agent, runSetup, setupFolder }: { branch: string; newBranch: boolean; path?: string; extra?: { name?: string; startFrom?: string; parentWorkspaceId?: string }; agent?: string; runSetup?: string; setupFolder?: string }) => {
        const options = setupSupported && runSetup ? { ...extra, runSetup, setupFolder } : extra;
        const reply = background
          ? await store().startWorktreeJob(hostId, cwd, branch, newBranch, path, options)
          : await store().createWorktree(hostId, cwd, branch, newBranch, path, options);
        if (reply.type === "worktree.error") return { error: reply.message };
        const created = reply.type === "worktree.job.started" ? reply.job.path : reply.type === "worktree.done" ? reply.path : "";
        if (agent && created) startPaneWhenReady(hostId, created, agent);
        return { background: reply.type === "worktree.job.started", setup: reply.type === "worktree.done" ? reply.setup : undefined };
      },
      saveSetup: async (command: string | null, forAgents: boolean) => {
        if (!projectId) return { error: "This folder is not a Project here." };
        return saveProjectSetup(projectId, command, forAgents).then(() => ({}), (error: Error) => ({ error: error.message }));
      },
      openSession: (id: string) => store().switchSession(id),
      remove: async (path: string, force: boolean) => {
        const reply = await store().removeWorktree(hostId, cwd, path, force, deleteSupported);
        return { ...answer(reply), preservedBranch: reply.type === "worktree.done" ? reply.preservedBranch : undefined };
      },
      deleteBranch: (branch: string, head: string) => store().deleteWorktreeBranch(hostId, cwd, branch, head).then(answer),
      open: (path: string) => store().createSessionOnHost(hostId, path, undefined),
      takeRequest: () => store().clearWorktreeMenuRequest(),
    };
  }, [hostId, cwd, background, deleteSupported, setupSupported, projectId]);
  // The setup command is Perch's own screen's to show, save and run, as on the native client: a package chosen for this
  // screen gets none of it.
  const forChosen = useMemo(() => ({
    setupSupported: false,
    actions: { ...actions, saveSetup: undefined, create: (options: Parameters<typeof actions.create>[0]) => actions.create({ ...options, runSetup: undefined, setupFolder: undefined }) },
  }), [actions]);
  const props = {
    hostId, cwd, projectKey, className, worktrees, background, deleteSupported, parentChoices, emptyAgent, actions, setupSupported, setup,
    startFromSupported: hostCaps?.includes("worktree.startFrom") === true,
    request: menuRequest && menuRequest.projectKey === projectKey ? menuRequest : null,
  };
  return <StockRoute name="worktree" props={props} stock={WorktreeScreen} forChosen={forChosen} />;
}
