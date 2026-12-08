/**
 * Pure, already-side-effect-free selectors over `PerchState` (or a `Pick` of
 * it). Pure move from store.ts — see the refactor plan's Phase 6. No logic
 * changed.
 */
import type { SessionSummary } from "@perch/shared";
import type { ActiveProject, PerchState, WorkspaceRecord } from "./index";

/** A project = every session sharing one `(hostId, cwd)`. The sidebar has
 * always grouped this way; the nav redesign just promotes the grouping to a
 * first-class, selectable navigation level. */
export interface ProjectGroup {
  /** `${hostId}:${cwd}` — also the `workspaceGit` / `tabOrder` cache key. */
  key: string;
  hostId: string;
  cwd: string;
  /** Sessions in the project, newest-first. */
  sessions: SessionSummary[];
  /** Newest session's createdAt — used to order projects newest-first. */
  newestAt: number;
}

/** The slice of store state every project-navigation helper below reads. */
export type ProjectNavState = Pick<
  PerchState,
  "sessions" | "sessionId" | "activeHostId" | "activeProject"
> & {
  /** Optional so project-only callers keep working; the full store state has both. */
  activeWorkspaceId?: string | null;
  /** Optional; with it, a bot's closed tab is left out of the strip. */
  putAway?: string[];
  workspaces?: WorkspaceRecord[];
  /** The cores' chat order (`workspace.order`); absent = each strip keeps its own order. */
  workspaceOrderByHost?: PerchState["workspaceOrderByHost"];
  /** Optional; with it, Quickchat's sessions and bots' leads in their homes (no project) are left out of `projectsForHost`. */
  workspaceProjects?: PerchState["workspaceProjects"];
};

/** Whether `session` is a bot's own (its lead), not one of its jobs: the bot keeps it, and no close ends it. */
export const isBotLead = (session: SessionSummary | undefined): boolean => !!session?.botName && !session.parentSessionId;

/** Projects belonging to `hostId`, newest-first. A Quickchat is no project, nor a bot's home (its Project is listed to no one). */
export function projectsForHost(state: ProjectNavState, hostId: string): ProjectGroup[] {
  const map = new Map<string, ProjectGroup>();
  const quickchats = new Set(state.workspaceProjects?.filter((project) => project.quickchat).map((project) => project.id));
  const listed = state.workspaceProjects && new Set(state.workspaceProjects.map((project) => project.id));
  const inHome = (s: SessionSummary) => !!listed && isBotLead(s) && !listed.has(s.projectId ?? "");
  for (const s of state.sessions) {
    if ((s.hostId ?? "local") !== hostId || quickchats.has(s.projectId ?? "") || inHome(s)) continue;
    const cwd = s.cwd ?? "(unknown)";
    const key = `${hostId}:${cwd}`;
    let group = map.get(key);
    if (!group) {
      group = { key, hostId, cwd, sessions: [], newestAt: 0 };
      map.set(key, group);
    }
    group.sessions.push(s);
    if (s.createdAt > group.newestAt) group.newestAt = s.createdAt;
  }
  for (const group of map.values()) group.sessions.sort((a, b) => b.createdAt - a.createdAt);
  return [...map.values()].sort((a, b) => b.newestAt - a.newestAt);
}

/**
 * Resolve the project the sidebar and tab bar are scoped to.
 *
 * Normally this is just `activeProject`, but two cases need a fallback:
 *  - the pin points at a project with no listed sessions. That happens
 *    legitimately right after "+ New session" in a fresh directory (Fix 3
 *    defers the DB row until the first message, so the project has no
 *    sessions yet) — detected by the active session having no row — in which
 *    case the pin is kept so the new project doesn't blink out of the nav;
 *  - otherwise the project genuinely disappeared (its last session was
 *    deleted), so fall back to the host's most recent project.
 * `null` means the active host has no projects at all.
 */
export function effectiveActiveProject(state: ProjectNavState): ActiveProject | null {
  const hostId = state.activeHostId;
  const projects = projectsForHost(state, hostId);
  const pinned = state.activeProject;
  if (pinned && pinned.hostId === hostId) {
    if (projects.some((p) => p.cwd === pinned.cwd)) return pinned;
    const activeIsUnpersisted =
      state.sessionId != null && !state.sessions.some((s) => s.id === state.sessionId);
    if (activeIsUnpersisted) return pinned;
  }
  const first = projects[0];
  if (!first) return null;
  // A store selector (`usePerchStore(effectiveActiveProject)`): the same project must be the same object, or
  // React re-renders forever ("getSnapshot should be cached").
  if (fallbackProject?.hostId !== hostId || fallbackProject.cwd !== first.cwd) fallbackProject = { hostId, cwd: first.cwd };
  return fallbackProject;
}
let fallbackProject: ActiveProject | null = null;

/** The workspace the tab strip is scoped to: `activeWorkspaceId`, else the
 * active session's `workspaceId`, resolved against `state.workspaces`. `null`
 * when nothing resolves (hosts without workspace support). */
export function effectiveWorkspace(state: ProjectNavState): WorkspaceRecord | null {
  const id =
    state.activeWorkspaceId ??
    state.sessions.find((s) => s.id === state.sessionId)?.workspaceId ??
    null;
  return (id && state.workspaces?.find((w) => w.id === id)) || null;
}

/** Sessions of the effective workspace (a project checkout or one of its git
 * worktrees), sorted oldest-first — the ordering `TabBar` renders (before any
 * stored drag order) and the one `keybinds.ts` (leader,n/p/1-9) cycles
 * through, so both always agree. A session with no `workspaceId` belongs to
 * the workspace whose `(hostId, path)` matches its `(hostId, cwd)`. With no
 * effective workspace it falls back to the whole project `(hostId, cwd)`. */
export function activeWorkspaceSessions(state: ProjectNavState): SessionSummary[] {
  const ws = effectiveWorkspace(state);
  if (ws) {
    return state.sessions
      .filter(
        (s) =>
          !state.putAway?.includes(s.id) &&
          (s.workspaceId === ws.id ||
            (!s.workspaceId && (s.hostId ?? "local") === ws.hostId && s.cwd === ws.path)),
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }
  // The home screen (no session, no workspace) has no tabs; the project fallback below
  // would show the first project's sessions instead.
  if (state.sessionId == null && state.workspaces?.length) return [];
  const project = effectiveActiveProject(state);
  if (!project) {
    const current = state.sessions.find((s) => s.id === state.sessionId);
    return current ? [current] : [];
  }
  return state.sessions
    .filter((s) => (s.hostId ?? "local") === project.hostId && s.cwd === project.cwd)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Ids of the sessions belonging to one project (host + cwd), using the
 * exact same membership rule as `projectsForHost` (absent hostId treated as
 * "local"). Backs the sidebar's "close all sessions in this project" bulk
 * action — kept as a
 * pure function so the bulk action's selection can be unit-tested without
 * mounting `Sidebar.tsx`. */
export function sessionIdsForProject(
  sessions: SessionSummary[],
  hostId: string,
  cwd: string
): string[] {
  return sessions
    .filter((s) => (s.hostId ?? "local") === hostId && (s.cwd ?? "(unknown)") === cwd)
    .map((s) => s.id);
}

/** Drop one key from a `Record`, immutably. Shared by every per-session map
 * (`sessionLayouts`, `cliTerminalIds`, `cliAgentBySession`) that has to evict
 * its entry for a deleted session. */
export function omitKey<T>(map: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _omitted, ...rest } = map;
  return rest;
}
