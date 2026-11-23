/**
 * Navigator.tsx: the command palette (Cmd+P, Ctrl+K outside a terminal, the leader chord). The screen is
 * `stock:navigator` (`stock-ui/navigator/main.tsx`) or the person's package chosen for it; this file gives it the
 * sessions, the focused workspace's file search, the host's agents and what each row does.
 */
import { useEffect, useRef } from "react";
import { effectiveWorkspace, usePerchStore } from "../store";
import { useWorkspaceFilesStore } from "../filesystemStore";
import { sessionDotState } from "../statusDot";
import { splitActiveTab } from "../tiledPanes";
import { freezeTarget, openFileAction, runAction, saveCommandsAction } from "../workspaceActions";
import NavigatorScreen from "../stock-ui/navigator/main";
import { StockRoute } from "./mod-root";

export interface NavigatorProps {
  open: boolean;
  onClose: () => void;
}

const EMPTY: string[] = [];

export function Navigator({ open, onClose }: NavigatorProps) {
  const sessions = usePerchStore((s) => s.sessions);
  const sessionId = usePerchStore((s) => s.sessionId);
  const hostId = usePerchStore((s) => s.activeHostId);
  const activeProject = usePerchStore((s) => s.activeProject);
  const catalog = usePerchStore((s) => s.agentManifestsByHost[hostId]);
  const connected = usePerchStore((s) => s.connected);
  const liveWorkspace = usePerchStore(effectiveWorkspace);
  // The target is frozen when the Navigator opens: a focus change while it is up never redirects a row.
  const frozen = useRef<Readonly<{ workspace: typeof liveWorkspace; agentCwd: string | null; terminalCwd: string | null }> | null>(null);
  if (!open) frozen.current = null;
  else if (!frozen.current) {
    const current = sessions.find((session) => session.id === sessionId);
    frozen.current = freezeTarget({ workspace: liveWorkspace, agentCwd: current?.cwd ?? activeProject?.cwd ?? null, terminalCwd: sessionId && current?.cwd ? current.cwd : null });
  }
  const workspace = frozen.current?.workspace ?? liveWorkspace;
  const supportsSearch = usePerchStore((s) => (workspace?.hostId === "local" ? s.serverInfo?.capabilities : s.workspaceCapabilitiesByHost[workspace?.hostId ?? ""])?.includes("fs.search") === true);
  const search = useWorkspaceFilesStore((s) => workspace ? s.searches[workspace.id] : undefined);
  // Run goes to the workspace's own host, when that host owns runs (a remote one relays them through `runtime.relay.v1`).
  const supportsRun = usePerchStore((s) => (workspace?.hostId === "local" ? s.serverInfo?.capabilities : s.workspaceCapabilitiesByHost[workspace?.hostId ?? ""])?.includes("workspace.run.v1") === true);
  const hostName = usePerchStore((s) => (!workspace || workspace.hostId === "local" ? undefined : s.hosts.find((host) => host.id === workspace.hostId)?.name ?? workspace.hostId));
  const supportsRecent = usePerchStore((s) => (workspace?.hostId === "local" ? s.serverInfo?.capabilities : s.workspaceCapabilitiesByHost[workspace?.hostId ?? ""])?.includes("fs.search.recent.v1") === true);
  const supportsSavedCommands = usePerchStore((s) => workspace?.hostId === "local" && s.serverInfo?.capabilities?.includes("project.commands.v1") === true);
  const savedSetting = usePerchStore((s) => s.workspaceProjects.find((project) => project.id === workspace?.projectId)?.settings?.commands);
  const savedCommands = Array.isArray(savedSetting) ? savedSetting.filter((command): command is string => typeof command === "string") : EMPTY;
  useEffect(() => { if (open && connected) usePerchStore.getState().fetchAgentManifests(hostId); }, [open, connected, hostId]);
  if (!open) return null;
  const agentCwd = frozen.current!.agentCwd;
  const store = usePerchStore.getState;
  const props = {
    open, onClose, connected, supportsSearch, supportsRecent, supportsRun, supportsSavedCommands, savedCommands, search,
    currentSessionId: sessionId,
    sessions: sessions.map((s) => ({ id: s.id, title: s.title, cwd: s.cwd, hostId: s.hostId, createdAt: s.createdAt, state: sessionDotState(s), ...(s.runState ? { run: s.runState } : {}) })),
    workspace: workspace ? { id: workspace.id, path: workspace.path, ...(hostName ? { host: hostName } : {}) } : null,
    agents: (catalog?.manifests ?? [])
      .filter((entry) => entry.available && entry.enabled !== false && entry.supportedModes.includes("cli") && entry.capabilities.includes("interactiveTerminal"))
      .map((entry) => ({ id: entry.id, label: entry.displayName })),
    agentCwd,
    terminalCwd: frozen.current!.terminalCwd,
    actions: {
      switchTo: (id: string) => store().switchSession(id),
      searchFiles: (query: string) => { if (workspace) useWorkspaceFilesStore.getState().searchFiles(workspace.id, query); },
      openFile: (path: string) => { if (workspace) openFileAction({ workspaceId: workspace.id, path }); },
      newTerminal: () => splitActiveTab("right"),
      startAgent: (agent: string) => { if (agentCwd) store().createSessionOnHost(hostId, agentCwd, agent); },
      manageAgents: () => store().openAgentCatalog(),
      run: (workspaceId: string, command: string) => runAction({ workspaceId, command }),
      saveCommands: (commands: string[]) => (workspace ? saveCommandsAction({ projectId: workspace.projectId, commands }) : Promise.reject(new Error("Select a workspace first."))),
    },
  };
  return <StockRoute name="navigator" props={props} stock={NavigatorScreen} />;
}
