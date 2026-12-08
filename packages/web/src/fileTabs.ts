import { create } from "zustand";
import { deletingSessionIds, effectiveWorkspace, filesOpen, usePerchStore } from "./store";
import { readViewerStored, viewerKey } from "./viewer";
import { recordClosedFile } from "./closedTabs";
import { recordRecentFile } from "./recentFiles";
import { useWorkspaceFilesStore } from "./filesystemStore";
import { workspaceRecord } from "./terminalScope";

/** A workspace resource open as a top-row tab, a peer of the workspace's sessions:
 * a file, or (`kind: "review"`) the workspace's change review, or (`kind: "browser"`)
 * a page in perch's browser, whose `path` is its URL, or (`kind: "visual"`) a page an agent showed in the
 * chat, whose `path` is its visual id (`visualTabs.ts`). */
export interface FileTab {
  workspaceId: string;
  /** A terminal's Files/Git scope (`terminalScope.ts`), which the file or review is
   * read through instead of `workspaceId`. Shown only while that terminal is. */
  scope?: string;
  /** The file's path; "" for a review. */
  path: string;
  kind?: "review" | "browser" | "mod" | "visual";
  /** A visual's title, as its tab shows it. */
  title?: string;
  /** A mod's pane (`kind: "mod"`): the mod it shows and the props it was opened with. */
  mod?: string;
  props?: Record<string, unknown>;
  /** A file opened by a single click (VS Code's preview tab, shown in italics): the next
   * previewed file replaces it in place until it is edited, double-clicked or opened for real. */
  preview?: boolean;
}

// NUL cannot occur in a path, so a review never collides with a file.
export const fileTabKey = (tab: FileTab) => `${tab.scope ?? tab.workspaceId}\n${tab.kind === "review" ? "\0review" : tab.kind === "browser" ? `\0browser\n${tab.path}` : tab.kind === "mod" ? `\0mod\n${tab.path}` : tab.kind === "visual" ? `\0visual\n${tab.path}` : tab.path}`;

/** The folder a file tab shows, absolute, with its branch when known; a review shows its root. Null for a tab
 * that is no file (a browser page, a mod). A scoped tab is read through its terminal's or chosen directory. */
export function tabDirectory(state: Parameters<typeof workspaceRecord>[0], tab: FileTab | undefined): { path: string; branch?: string } | null {
  if (!tab || tab.kind === "browser" || tab.kind === "mod" || tab.kind === "visual") return null;
  const root = workspaceRecord(state, tab.scope ?? tab.workspaceId);
  if (!root) return null;
  const parent = tab.kind === "review" ? "" : tab.path.split("/").slice(0, -1).join("/");
  return { path: parent ? `${root.path.replace(/\/+$/, "")}/${parent}` : root.path, branch: root.branch };
}

/** A browser tab starts blank under a unique `blank:` path (a tab is keyed by its path, so two blank
 * pages need distinct ones); the page's own address lives in the webview, not the tab. */
export const isBlankBrowser = (tab: Pick<FileTab, "kind" | "path">) => tab.kind === "browser" && tab.path.startsWith("blank:");
export const openBlankBrowser = (workspaceId: string) => useFileTabs.getState().open(workspaceId, `blank:${crypto.randomUUID()}`, "browser");

interface FileTabsState {
  tabs: FileTab[];
  /** The file shown in the main area instead of the session, if any. */
  active: string | null;
  open: (workspaceId: string, path: string, kind?: FileTab["kind"], scope?: string) => void;
  /** A new tab that shows a mod's view (herdr's `tab.new {mod, props}`); returns its key. */
  openMod: (workspaceId: string, mod: string, props?: Record<string, unknown>) => string;
  /** Close a tab; `record: false` keeps it out of this device's reopen history (another device closed it). */
  close: (key: string, record?: boolean) => void;
  /** Show `path` as the workspace's preview tab: in `replaceKey`'s slot (that preview tab goes,
   * unrecorded), else at the end. An already open file is just shown, preview or not. */
  openPreview: (workspaceId: string, path: string, replaceKey?: string, scope?: string) => void;
  /** A preview tab becomes a regular one. */
  pin: (key: string) => void;
  /** Back to the session view (a session tab was clicked or switched to). */
  showSession: () => void;
}

// Open tabs survive a reload, per viewer (window); the session view is what reopens.
const STORAGE_KEY = "perch.fileTabs";

function loadTabs(): FileTab[] {
  try {
    const parsed: unknown = JSON.parse(readViewerStored(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((tab): tab is FileTab => typeof tab?.workspaceId === "string" && typeof tab?.path === "string" && (tab.kind === undefined || tab.kind === "review" || tab.kind === "browser" || tab.kind === "visual" || (tab.kind === "mod" && typeof tab.mod === "string")))
      : [];
  } catch {
    return [];
  }
}

export const useFileTabs = create<FileTabsState>((set, get) => ({
  tabs: loadTabs(),
  active: null,
  open: (workspaceId, path, kind, scope) => set((state) => {
    if (!kind && !scope) recordRecentFile(workspaceId, path);
    const next: FileTab = { workspaceId, path, ...(kind ? { kind } : {}), ...(scope ? { scope } : {}) };
    const key = fileTabKey(next);
    const known = state.tabs.some((tab) => fileTabKey(tab) === key);
    return { tabs: known ? state.tabs : [...state.tabs, next], active: key };
  }),
  openMod: (workspaceId, mod, props) => {
    const tab: FileTab = { workspaceId, path: `${mod}:${crypto.randomUUID()}`, kind: "mod", mod, ...(props ? { props } : {}) };
    set((state) => ({ tabs: [...state.tabs, tab], active: fileTabKey(tab) }));
    return fileTabKey(tab);
  },
  openPreview: (workspaceId, path, replaceKey, scope) => set((state) => {
    if (!scope) recordRecentFile(workspaceId, path);
    const next: FileTab = { workspaceId, path, preview: true, ...(scope ? { scope } : {}) };
    const key = fileTabKey(next);
    if (state.tabs.some((tab) => fileTabKey(tab) === key)) return { active: key };
    const at = replaceKey ? state.tabs.findIndex((tab) => fileTabKey(tab) === replaceKey && tab.preview) : -1;
    if (at < 0) return { tabs: [...state.tabs, next], active: key };
    const tabs = [...state.tabs];
    tabs[at] = next;
    return { tabs, active: key };
  }),
  pin: (key) => set((state) => (
    state.tabs.some((tab) => tab.preview && fileTabKey(tab) === key)
      ? { tabs: state.tabs.map((tab) => (tab.preview && fileTabKey(tab) === key ? { ...tab, preview: false } : tab)) }
      : state
  )),
  close: (key, record = true) => {
    const closing = get().tabs.find((tab) => fileTabKey(tab) === key);
    const kind = closing?.kind;
    if (record && closing && kind !== "mod" && kind !== "visual") recordClosedFile({ ...closing, kind });
    set((state) => ({
      tabs: state.tabs.filter((tab) => fileTabKey(tab) !== key),
      active: state.active === key ? null : state.active,
    }));
  },
  showSession: () => set({ active: null }),
}));
filesOpen.in = (workspaceId) => useFileTabs.getState().tabs.some((tab) => tab.workspaceId === workspaceId);

useFileTabs.subscribe((state, previous) => {
  if (state.tabs === previous.tabs) return;
  try { localStorage.setItem(viewerKey(STORAGE_KEY), JSON.stringify(state.tabs)); } catch { /* convenience only */ }
});

// Editing a previewed file makes its tab permanent (and it stays so after a save).
useWorkspaceFilesStore.subscribe((state, previous) => {
  if (state.documents === previous.documents) return;
  const { tabs } = useFileTabs.getState();
  const edited = tabs.filter((tab) => {
    const document = tab.preview ? state.documents[tab.scope ?? tab.workspaceId]?.[tab.path] : undefined;
    return document != null && document.content !== document.savedContent;
  });
  if (edited.length > 0) useFileTabs.setState({ tabs: tabs.map((tab) => (edited.includes(tab) ? { ...tab, preview: false } : tab)) });
});

// What each workspace has selected: an open file or review, or null for its
// session. Per page load. It records the user's choices only (open, close, a
// click on a session tab), never the resets below, which run before a
// navigation has finished changing the workspace.
const selected = new Map<string, string | null>();
let resetting = false;

useFileTabs.subscribe((state, previous) => {
  if (state.active === previous.active || resetting) return;
  const workspaceId = effectiveWorkspace(usePerchStore.getState())?.id;
  if (workspaceId) selected.set(workspaceId, state.active);
});

/** What `workspaceId` has selected, if it has been chosen this page load (null = its session). */
export const selectedKey = (workspaceId: string): string | null | undefined => selected.get(workspaceId);

/** Record `key` as `workspaceId`'s selection (a restored one) and show it if that workspace is on screen. */
export function selectResource(workspaceId: string, key: string): void {
  selected.set(workspaceId, key);
  if (effectiveWorkspace(usePerchStore.getState())?.id === workspaceId) restoreSelection(workspaceId);
}

/** Reselect what `workspaceId` had on screen when it was left (if still open). */
export function restoreSelection(workspaceId: string): void {
  const key = selected.get(workspaceId);
  const { tabs, active } = useFileTabs.getState();
  if (key && key !== active && tabs.some((tab) => fileTabKey(tab) === key)) useFileTabs.setState({ active: key });
}

// Any session or workspace switch (tab, sidebar, Navigator, keybinding) shows that session,
// except when the workspace's last session closes: the file or review on screen stays, else its newest is shown.
// Only a session that is gone counts: "new chat" focuses the workspace and then clears the session
// while the old one lives on elsewhere, and that is a start screen, not a closed tab.
usePerchStore.subscribe((state, previous) => {
  const files = useFileTabs.getState();
  const workspaceId = effectiveWorkspace(state)?.id;
  const sameWorkspace = workspaceId === effectiveWorkspace(previous)?.id;
  if (state.sessionId === previous.sessionId && sameWorkspace) return;
  const closed = state.sessionId === null && previous.sessionId !== null && sameWorkspace
    && (deletingSessionIds.has(previous.sessionId) || !state.sessions.some((session) => session.id === previous.sessionId));
  const here = closed ? files.tabs.filter((tab) => tab.workspaceId === workspaceId) : [];
  const left = here.find((tab) => fileTabKey(tab) === files.active) ?? here.at(-1);
  if (left) {
    // Already open: show that tab itself (a re-open would drop its terminal scope, or a mod's props).
    useFileTabs.setState({ active: fileTabKey(left) });
    return;
  }
  if (!files.active) return;
  resetting = true;
  files.showSession();
  resetting = false;
});
