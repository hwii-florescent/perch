//! The sidebar's project list (`WorkspaceOverview`), part of the stock screen `stock:sidebar`. Three ways to see
//! the active host's work, chosen in the organize menu and kept per device: the tree (Project, its workspaces,
//! their sessions; the default), By status (sections by what each chat asks of you, each split by project) and
//! In one list (every chat, newest first). In the tree the bots come first and Quickchat last, and each of the three
//! sections folds from its header. Data and rules come from
//! `useNavigation` (which sessions are listed, order, attention, the chat held in Done while read); actions are
//! typed commands. Everything here is arrangement: folding, menus, drag and keys.
//!
//! Reorder: one operation, move X before/after Y within a group (a project's chats, the favourites). A pointer
//! drag with the mouse (`beginReorderDrag`: the row follows the pointer, the others slide aside); Move up/down in
//! the row menus serves the keyboard and the phone. The core keeps the order, so every screen shows it.
import { memo, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from "react";
import {
  beginReorderDrag, buttonClass, cn, ConfirmDialog, Dialog, FolderBrowser, ghostButton, InstructionsDialog, MemoryDialog, nestSessions, NewSessionMenu,
  pickFolder, rowActionClass, runCommand, segmentClass, Select, SessionDot, SessionMenu, startSession, tip, useAddProject, useAddProjectRequest, useHosts, useNavigation,
  WorktreeMenu, type ProjectInfo, type SavedBotInfo, type SessionInfo, type StatusSection, type WorkspaceInfo,
} from "@perch/sdk";
import { BotMark, Chevron, CheckoutIcon, EllipsisIcon, FolderMark, NewChatIcon, OrganizeIcon, PlusIcon } from "./icons";
import {
  BODY, copyText, DOT, ENTRY_BTN, FOCUS, HiddenWorktrees, HOLDABLE, longPress, readFlag, RENAME, RESTORE, Rollup, ROW_BTN, ROW_SHAPE, RowMenu, saveFlag,
  isBot, keepListed, NO_SELECTION, SECTION_WORDS, SectionHeading, selectRows, SESSION, SESSION_TITLE, StateBadge, type HeldKeys, type Selection, STRONG, TRAILING_BRANCH, WORKSPACE_TITLE, WORKSPACE_TREE, WorktreeJobRows, type MenuItem, type OpenMenu,
} from "./parts";

// Glyph buttons at the end of a row.
const PROJECT_ICON = rowActionClass({ reveal: "project" });
/** The Bots heading's + while there are no bots: shown at rest, so the first bot can be found. */
const ALWAYS_ICON = rowActionClass();
const SESSION_MENU = rowActionClass({ reveal: "session" });
const FOLD = rowActionClass({ className: "-ml-0.5" });
/** A session row's end slot: its state word at rest; on hover or focus the "…" takes the word's place, drawn over it
 * (outside the flow, so the title keeps its width). Both are opacity changes the engine draws without the script. On a
 * touch screen, where "…" always shows, it sits in the flow after the word. */
const END_SLOT = "absolute inset-y-0 right-0 flex items-center max-[700px]:static [@media(hover:none)]:static";
const END_MENU = "bg-surface-1 max-[700px]:bg-transparent [@media(hover:none)]:bg-transparent";
const WORD_AT_REST = "group-hover/row:opacity-0 group-focus-within/row:opacity-0";
/** A Whisper header (Bots, Projects, Quickchat): a faint sentence-case label on the rows' spine, no box; the disclosure triangle
 * sits in the gutter before it, shown on hover, on focus or while folded. */
const WHISPER = "relative flex min-h-8 flex-1 cursor-pointer items-center rounded-[6px] py-1 pr-2 pl-2 text-left text-[13px] font-semibold text-subtext-0 [background:none] [border:0] [font-family:inherit] [line-height:inherit] hover:text-fg focus-visible:text-fg min-[701px]:min-h-7 min-[701px]:text-[12px] min-[701px]:font-medium";
const WHISPER_TRIANGLE = "absolute top-3 -left-px opacity-0 group-hover/ph:opacity-100 group-focus-within/ph:opacity-100 min-[701px]:top-[10px] [@media(hover:none)]:opacity-100";
/** The header's own buttons (organize, Add) show on hover or keyboard focus; a touch screen always shows them. */
const HEADER_REVEAL = "opacity-0 group-hover/oh:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";
/** A folded section's most urgent state among `sessions` (none while the host is unreachable: its states are not trusted). */
const urgentOf = (sessions: SessionInfo[], reachable: boolean) =>
  reachable ? (["needs", "done", "working"] as const).find((key) => sessions.some((session) => session.section === key)) : undefined;

/** Why a bot that may be running is not started (the core's `UNKNOWN_START`). */
const UNKNOWN_BOT = "Perch cannot tell whether this bot is running. Open its session, or stop it there, before starting it again.";
const ROWS = new Map<string, SessionInfo>();
/** The row of a bot that has no session: its id is the bot's, and it opens none. The same object each time, as a
 * session's is, so the memoised row is not drawn again. */
function rowWithoutSession(bot: SavedBotInfo): SessionInfo {
  const id = `bot:${bot.id}`;
  let row = ROWS.get(id);
  if (row?.title !== bot.name) ROWS.set(id, row = { id, title: bot.name, bot: bot.name, hostId: "local", cwd: "", createdAt: 0, status: "", state: "idle", section: "idle", blocked: false, unseen: false, active: false });
  return row;
}

/** Folded projects and sections, and folded sessions (a lead hiding its sub-sessions), each a list of ids kept per device. */
const COLLAPSED_KEY = "perch.sidebar.collapsedProjects";
const FOLDED_SESSIONS_KEY = "perch.sidebar.foldedSessions";
function readIds(key: string): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
}
const toggledId = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]);

/** Where a session row sits in its lead's family: a lead with its sub-sessions (`kids`, `folded` when hidden), or
 * a sub-session (`nested`, `last` for the final one, which ends the connector). */
type Family = { kids?: SessionInfo[]; folded?: boolean; nested?: boolean; last?: boolean };

/** How the sidebar lists work. "project" is the tree (Project → Workspace → Session), the default; the others are
 * flat views of the same chats. A saved "workspace" (the retired two-section layout) reads as the tree. */
type Organize = "project" | "status" | "list";
const ORGANIZE_KEY = "perch.sidebar.organize";
const ORGANIZE_LABELS: Record<Organize, string> = { project: "By project", status: "By status", list: "In one list" };
function readOrganize(): Organize {
  try {
    const saved = localStorage.getItem(ORGANIZE_KEY);
    return saved === "status" || saved === "list" ? saved : "project";
  } catch { return "project"; }
}
/** The tree's order: the core's (manual, with drag and favourites) or by what needs you (no drag). */
const SORT_KEY = "perch.sidebar.sort";
const SHOW_TERMINALS_KEY = "perch.sidebar.showTerminals";
/** Sent on `window` when these settings change elsewhere (by a host that keeps them itself, the native window, or by
 * a screen that changed one, as the tab strip folding a stack): the sidebar reads them again rather than being
 * mounted again. */
export const SIDEBAR_SETTINGS_EVENT = "perch:sidebar-settings";

type Drag = { handle: { onPointerDown?: (event: ReactPointerEvent) => void }; zone: Record<string, string> };

export interface WorkspaceOverviewProps {
  /** Compact mode is used inside the phone's switcher, where the containing panel owns the title and close. */
  compact?: boolean;
  /** Called after a project/workspace/session is chosen, so a containing phone panel can close itself. */
  onNavigate?: () => void;
}

export function WorkspaceOverview({ compact = false, onNavigate }: WorkspaceOverviewProps) {
  const [showTerminals, setShowTerminals] = useState(() => readFlag(SHOW_TERMINALS_KEY, "1"));
  const [organize, setOrganize] = useState<Organize>(readOrganize);
  // Sorting by attention is a view of the core's order, not a new order: no drag or Move while it is on.
  const [attentionSort, setAttentionSort] = useState(() => readFlag(SORT_KEY, "attention"));
  const nav = useNavigation({ showTerminals, sortByAttention: attentionSort });
  const hosts = useHosts();
  const adding = useAddProject();
  const { hostId: activeHostId, reachable, reorderable, projects: shownProjects, quickchat, bots = [], savedBots, savedBotsPending, activeWorkspaceId, activeSessionId: sessionId } = nav;
  // Its row is in the Bots group, so its Project's row does not stand in for it.
  const botShown = bots.some((session) => session.id === sessionId);
  const showNestHints = nav.shortcuts;
  // The saved bots by name, each as its session and jobs or as a row of its own. A session the list does not name yet is
  // shown too, as are all of them where there is no list (the web client, another computer).
  const savedOf = new Map((savedBots ?? []).map((bot) => [bots.some((session) => session.id === bot.sessionId) ? bot.sessionId! : `bot:${bot.id}`, bot]));
  const botRows = [
    ...[...savedOf].flatMap(([id, bot]) => (id === bot.sessionId ? bots.filter((session) => session.id === id || session.parentId === id) : [rowWithoutSession(bot)])),
    ...bots.filter((session) => !savedOf.has(session.id) && !savedOf.has(session.parentId ?? "")),
  ];

  // Which host the Add project dialog registers on; starts as the active one.
  const [addHostId, setAddHostId] = useState(activeHostId);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [removingProject, setRemovingProject] = useState<ProjectInfo | null>(null);
  const [memoryFor, setMemoryFor] = useState<{ projectId: string; name: string } | null>(null);
  const [instructionsFor, setInstructionsFor] = useState<{ scope: "project" | "workspace"; id: string; name: string } | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [sessionMenu, setSessionMenu] = useState<{ id: string; x: number; y: number; extraItems: Exclude<MenuItem, "divider">[] } | null>(null);
  // A folder that isn't a git repo has no worktrees, so its "+" starts a session there.
  const [newSession, setNewSession] = useState<{ project: ProjectInfo; rect: DOMRect } | null>(null);
  // Folded projects hide their workspaces and sessions (per viewer).
  const [collapsed, setCollapsed] = useState<string[]>(() => readIds(COLLAPSED_KEY));
  const [foldedSessions, setFoldedSessions] = useState<string[]>(() => readIds(FOLDED_SESSIONS_KEY));
  // Rows chosen with ⌘/⇧-click for a bulk close; `listed` is every session row this render draws that can be, in order.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  const [closing, setClosing] = useState<string[] | null>(null);
  const [closeFailures, setCloseFailures] = useState<string[]>([]);
  const listed: string[] = [];
  const listedNow = useRef<string[]>([]);
  // Rows that left the list leave the selection.
  const selecting = selection.ids.length > 0;
  useEffect(() => {
    listedNow.current = listed;
    if (selecting) setSelection((current) => keepListed(current, listed));
  });
  useEffect(() => {
    if (!selecting) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setSelection(NO_SELECTION); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [selecting]);
  useEffect(() => {
    const reread = () => {
      setShowTerminals(readFlag(SHOW_TERMINALS_KEY, "1"));
      setOrganize(readOrganize());
      setAttentionSort(readFlag(SORT_KEY, "attention"));
      setCollapsed(readIds(COLLAPSED_KEY));
      setFoldedSessions(readIds(FOLDED_SESSIONS_KEY));
    };
    window.addEventListener(SIDEBAR_SETTINGS_EVENT, reread);
    return () => window.removeEventListener(SIDEBAR_SETTINGS_EVENT, reread);
  }, []);
  const idToggler = (key: string, set: typeof setCollapsed) => (id: string) => set((current) => {
    const next = toggledId(current, id);
    saveFlag(key, JSON.stringify(next));
    return next;
  });
  const toggleCollapsed = idToggler(COLLAPSED_KEY, setCollapsed);
  // The tab strip folds the same stacks: tell it (and any other screen reading these settings).
  const toggleFolded = (id: string) => {
    const next = toggledId(readIds(FOLDED_SESSIONS_KEY), id);
    saveFlag(FOLDED_SESSIONS_KEY, JSON.stringify(next));
    setFoldedSessions(next);
    window.dispatchEvent(new Event(SIDEBAR_SETTINGS_EVENT));
  };

  function nestHint(workspace: WorkspaceInfo) {
    const label = workspace.shortcut;
    return label ? <kbd className="pointer-events-none absolute top-[7px] right-3 w-8 text-right text-[11px] leading-[18px] font-semibold text-accent tabular-nums [font-family:inherit]" data-testid={`workspace-shortcut-${workspace.id}`} aria-label={`Jump to workspace: ${label}`}>{label}</kbd> : null;
  }

  // A move writes only what it touches. `shown` is the row's siblings as listed; `flip`: the group shows its
  // strip order reversed (By status, newest first), so a move is mirrored back into strip order before it is
  // written and the first drag cannot flip the strips.
  function moveRow(kind: "project" | "session", id: string, target: string, after: boolean, shown: string[], flip = false) {
    if (kind === "project") runCommand("project.move", { id, target, after });
    else runCommand("session.move", { id, target, after: flip ? !after : after, siblings: flip ? [...shown].reverse() : shown });
  }
  const moveRowNow = useRef(moveRow);
  moveRowNow.current = moveRow;
  /** `zone` marks the item that moves (a chat row, a project's whole block) and its group; `handle.onPointerDown`
   * starts the drag from it (a project's header). On release the slot it landed in is written. */
  function dnd(kind: "project" | "session", id: string, group: string, shown: string[] = [], flip = false): Drag {
    if (!reorderable || compact) return { handle: {}, zone: {} };
    return {
      zone: { "data-reorder-group": group, "data-reorder-id": id },
      handle: {
        onPointerDown: (event) => {
          if (event.pointerType === "touch" || (event.target as HTMLElement).closest("input, textarea")) return;
          const row = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-reorder-id]");
          const list = row?.parentElement;
          if (!row || !list) return;
          let ids: string[] = [];
          beginReorderDrag(event, {
            axis: "y",
            items: () => {
              const items = [...list.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el.dataset.reorderGroup === group);
              ids = items.map((el) => el.dataset.reorderId!);
              return items;
            },
            from: (items) => items.indexOf(row),
            onMove: (ev, slide) => {
              const box = list.getBoundingClientRect();
              // Off the sidebar sideways, the row goes home and a release changes nothing.
              if (ev.clientX < box.left - 12 || ev.clientX > box.right + 12) slide.rest();
              else slide.apply(slide.slot(ev), ev);
            },
            onEnd: (apply, slide) => {
              if (!apply || slide.to === slide.from) return;
              const others = ids.filter((other) => other !== id);
              const target = others[slide.to] ?? others[others.length - 1];
              if (target) moveRowNow.current(kind, id, target, slide.to >= others.length, shown, flip);
            },
          });
        },
      },
    };
  }
  /** The row's own press handlers plus its drag, which both need `onPointerDown`. */
  function withDrag<T extends { onPointerDown: (event: ReactPointerEvent) => void }>(press: T, handle: Drag["handle"]): T {
    return { ...press, onPointerDown: (event: ReactPointerEvent) => { press.onPointerDown(event); handle.onPointerDown?.(event); } };
  }
  function moveItems(kind: "project" | "session", id: string, siblings: string[], flip = false): Exclude<MenuItem, "divider">[] {
    if (!reorderable) return [];
    const at = siblings.indexOf(id);
    return ([["up", "Move up", -1], ["down", "Move down", 1]] as const).flatMap(([key, label, step]) => {
      const target = at < 0 ? undefined : siblings[at + step];
      return target ? [{ label, testId: `workspace-${kind}-move-${key}-${id}`, onSelect: () => moveRow(kind, id, target, step > 0, siblings, flip) }] : [];
    });
  }
  function botMenu(bot: SavedBotInfo): MenuItem[] {
    return [
      ...(bot.state === "running"
        ? [{ label: bot.subSessions ? "Stop…" : "Stop", testId: `bot-stop-${bot.id}`, onSelect: () => runCommand("bots.stop", { id: bot.id }) }]
        : bot.state ? [{ label: "Start", testId: `bot-start-${bot.id}`, refused: bot.state === "unknown" ? UNKNOWN_BOT : undefined, onSelect: () => runCommand("bots.start", { id: bot.id }) }] : []),
      { label: "Bot settings…", testId: `bot-settings-${bot.id}`, onSelect: () => openBotSettings(bot.id) },
    ];
  }
  function openBotSettings(bot: string) {
    runCommand("app.settings", { page: "bots", bot });
    onNavigate?.();
  }
  function openSessionMenu(session: SessionInfo, x: number, y: number, siblings: string[], flip = false) {
    const bot = savedOf.get(session.id);
    if (bot) {
      setMenu({ x, y, label: `${bot.name} actions`, items: botMenu(bot) });
      return;
    }
    if (selection.ids.length > 1 && selection.ids.includes(session.id)) {
      const ids = selection.ids;
      setMenu({ x, y, label: "Selected sessions", items: [{ label: `Close ${ids.length} sessions`, testId: "workspace-selection-close-menu", danger: true, onSelect: () => setClosing(ids) }] });
      return;
    }
    setSessionMenu({ id: session.id, x, y, extraItems: moveItems("session", session.id, siblings, flip) });
  }
  function pickSession(id: string) {
    runCommand("session.open", { id });
    onNavigate?.();
  }
  function navigateToWorkspace(id: string) {
    runCommand("workspace.open", { id });
    onNavigate?.();
  }

  // What a row's handlers do, read when they run: rows are memoised (`SessionRow`) and keep the props they drew with.
  const rowActions = useRef<RowActions>(null!);
  rowActions.current = {
    pick: (id, keys, group) => {
      // A bot that is not running opens its settings, unless something of its session waits for the person. One that may
      // be running opens its session, if it has one.
      const bot = group === "bots" ? savedOf.get(id) : undefined;
      if (bot && (id !== bot.sessionId || (bot.state === "stopped" && bots.find((session) => session.id === id)?.section !== "needs"))) {
        setSelection(NO_SELECTION);
        openBotSettings(bot.id);
        return;
      }
      if ((keys.meta || keys.ctrl || keys.shift) && listedNow.current.includes(id)) {
        setSelection((current) => selectRows(current, id, keys, listedNow.current));
        return;
      }
      setSelection(NO_SELECTION);
      pickSession(id);
    },
    menu: openSessionMenu,
    fold: toggleFolded,
    drag: (event, id, group, shown, flip) => dnd("session", id, group, shown, flip).handle.onPointerDown?.(event),
  };
  /** One chat row (`SessionRow`) of `group`, among `siblings` as listed. */
  function sessionRow(session: SessionInfo, siblings: SessionInfo[], group: string, variant: "tree" | "status" | "list", detail = "", family: Family = {}) {
    const { kids = [], folded = false, nested = false, last = false } = family;
    const active = session.id === sessionId;
    // The bots are by name and their jobs oldest first: no row of theirs moves.
    const fixed = group === "bots";
    if (!isBot(session)) listed.push(session.id);
    // Folded away, a lead still says what needs you among its sub-sessions.
    const sections = Object.keys(SECTION_WORDS) as StatusSection[];
    // Its own state is said instead when that is more urgent, where its row says one (a plain terminal's does not,
    // nor a bot's that says Unknown or Stopped).
    const says = fixed ? botSays(session, savedOf.get(session.id)) : {};
    const until = says.word || (session.provider === "terminal" && !isBot(session)) ? sections.length : sections.indexOf(session.section) + 1;
    const hidden = folded ? sections.slice(0, until).filter((key) => key !== "idle").map((key) => ({ key, count: kids.filter((kid) => kid.section === key).length })).find((one) => one.count > 0) : undefined;
    return (
      <SessionRow
        key={session.id}
        session={session}
        siblings={fixed ? "" : siblings.map((other) => other.id).join("\n")}
        group={group}
        variant={variant}
        detail={says.detail ?? detail}
        word={says.word}
        hint={says.hint}
        lead={kids.length > 0}
        folded={folded}
        nested={nested}
        last={last}
        active={active}
        selected={selection.ids.includes(session.id)}
        lit={active || (folded && kids.some((kid) => kid.id === sessionId))}
        hiddenKey={hidden?.key}
        hiddenCount={hidden?.count ?? 0}
        reachable={reachable}
        draggable={!!reorderable && !compact && group !== "list" && !fixed}
        actions={rowActions}
      />
    );
  }
  /** What a row of the Bots group says beside its name: a muted reason, and a word in place of its session's state. */
  function botSays(session: SessionInfo, bot?: SavedBotInfo): { detail?: string; word?: string; hint?: string } {
    if (!isBot(session)) return {};
    if (reachable && session.section === "needs") return { detail: session.needReason };
    if (bot?.state === "unknown") return { word: "Unknown", hint: UNKNOWN_BOT };
    if (bot?.state === "stopped") return { word: "Stopped" };
    return { detail: bot?.problem?.label, hint: bot?.problem?.detail };
  }
  /** The rows of a list of chats, each lead followed by its sub-sessions unless it is folded. */
  function sessionList(list: SessionInfo[], group: string, variant: "tree" | "status", detailOf?: (session: SessionInfo) => string): ReactElement[] {
    const items = nestSessions(list);
    const rows: ReactElement[] = [];
    let folded = false;
    items.forEach(({ session, nested }, at) => {
      if (!nested) {
        const kids: SessionInfo[] = [];
        for (let next = at + 1; items[next]?.nested; next++) kids.push(items[next]!.session);
        folded = kids.length > 0 && foldedSessions.includes(session.id);
        rows.push(sessionRow(session, list, group, variant, detailOf?.(session), { kids, folded }));
      } else if (!folded) {
        rows.push(sessionRow(session, list, group, variant, detailOf?.(session), { nested: true, last: !items[at + 1]?.nested }));
      }
    });
    return rows;
  }
  function sessionRows(list: SessionInfo[], group: string): ReactElement {
    return (
      <div className="workspace-entry__sessions flex flex-col gap-[2px] pt-[2px]">
        {sessionList(list, group, "tree")}
      </div>
    );
  }

  /** Instructions live on the core that owns the folder; a remote project keeps its own there. */
  function instructionsItem(project: ProjectInfo, scope: "project" | "workspace", id: string, name: string, testId: string): MenuItem[] {
    return project.instructions ? [{ label: "Instructions…", testId, onSelect: () => setInstructionsFor({ scope, id, name }) }] : [];
  }
  /** A project with one checkout has no row of its own for it (the project row stands in), so Files and Git for
   * that checkout live on the project menu. */
  function singleWorkspaceOf(project: ProjectInfo): WorkspaceInfo | undefined {
    if (compact) return undefined;
    const [only] = project.workspaces;
    return only && project.workspaces.length === 1 && !only.children.length && !only.linked ? only : undefined;
  }
  function openTool(workspace: WorkspaceInfo, tool: "files" | "git") {
    runCommand("workspace.focus", { id: workspace.id });
    runCommand(tool === "files" ? "workspace.files" : "workspace.git", { id: workspace.id });
  }
  function projectMenu(project: ProjectInfo): MenuItem[] {
    const single = singleWorkspaceOf(project);
    return [
      { label: "Rename", testId: `workspace-project-rename-${project.id}`, onSelect: () => setRenamingProjectId(project.id) },
      { label: "Copy path", testId: `workspace-project-copy-${project.id}`, onSelect: () => copyText(project.path) },
      ...instructionsItem(project, "project", project.id, project.name, `workspace-project-instructions-${project.id}`),
      ...(project.memory ? [{ label: "Project home", testId: `workspace-project-home-${project.id}`, onSelect: () => runCommand("project.home", { projectId: project.id, name: project.name }) }] : []),
      ...(project.memory ? [{ label: "Memory…", testId: `workspace-project-memory-${project.id}`, onSelect: () => setMemoryFor({ projectId: project.id, name: project.name }) }] : []),
      ...moveItems("project", project.id, nav.projects.filter((other) => other.favorite === project.favorite).map((other) => other.id)),
      ...(project.sessions.some((session) => !isBot(session))
        ? [{ label: "Close all sessions", testId: `workspace-project-close-all-${project.id}`, onSelect: () => { for (const session of project.sessions) if (!isBot(session)) runCommand("session.close", { id: session.id }); } }]
        : []),
      ...(single ? [
        "divider" as const,
        { label: "Files", testId: `workspace-menu-files-${single.id}`, onSelect: () => openTool(single, "files") },
        ...(single.branch || project.repoPath ? [{ label: "Git", testId: `workspace-menu-git-${single.id}`, onSelect: () => openTool(single, "git") }] : []),
      ] : []),
      "divider",
      { label: "Remove project", testId: `workspace-project-remove-${project.id}`, danger: true, onSelect: () => setRemovingProject(project) },
    ];
  }
  function workspaceMenu(project: ProjectInfo, workspace: WorkspaceInfo): MenuItem[] {
    const open = (tool: "files" | "git") => {
      openTool(workspace, tool);
      onNavigate?.();
    };
    return [
      { label: "Rename", testId: `workspace-rename-item-${workspace.id}`, onSelect: () => setRenamingId(workspace.id) },
      { label: "Copy path", testId: `workspace-copy-${workspace.id}`, onSelect: () => copyText(workspace.path) },
      ...(workspace.branch ? [{ label: "Copy branch name", testId: `workspace-copy-branch-${workspace.id}`, onSelect: () => copyText(workspace.branch!) }] : []),
      { label: workspace.pinned ? "Unpin" : "Pin", testId: `workspace-pin-${workspace.id}`, onSelect: () => runCommand("workspace.pin", { id: workspace.id, pinned: !workspace.pinned }) },
      ...instructionsItem(project, "workspace", workspace.id, workspace.name, `workspace-instructions-${workspace.id}`),
      "divider",
      { label: "Files", testId: `workspace-menu-files-${workspace.id}`, onSelect: () => open("files") },
      ...(workspace.branch || project.repoPath ? [{ label: "Git", testId: `workspace-menu-git-${workspace.id}`, onSelect: () => open("git") }] : []),
      ...(workspace.linked ? ["divider" as const, { label: "Hide from sidebar", testId: `workspace-hide-${workspace.id}`, onSelect: () => runCommand("workspace.hide", { id: workspace.id, hidden: true }) }] : []),
      ...(workspace.linked && project.repoPath
        ? [{ label: "Delete worktree", testId: `workspace-delete-${workspace.id}`, danger: true, onSelect: () => runCommand("worktree.remove", { id: workspace.id }) }]
        : []),
    ];
  }
  function chooseOrganize(next: Organize) {
    setOrganize(next);
    saveFlag(ORGANIZE_KEY, next);
  }

  // The home screen's "Add project" and its key start the same flow.
  const activeHostIdRef = useRef(activeHostId);
  activeHostIdRef.current = activeHostId;
  useAddProjectRequest(useCallback(() => { setAddHostId(activeHostIdRef.current); setAddOpen(true); }, []));
  useEffect(() => {
    if (adding.status !== "success") return;
    // The sidebar lists one host at a time: follow the project to its host.
    if (adding.hostId && adding.hostId !== activeHostId) runCommand("host.select", { id: adding.hostId });
    // A folded list would hide it.
    const folds = `projects:${adding.hostId ?? activeHostId}`;
    if (collapsed.includes(folds)) toggleCollapsed(folds);
    setName("");
    setAddOpen(false);
    adding.clear();
  }, [adding.status]); // eslint-disable-line react-hooks/exhaustive-deps
  function submitProject(path: string) {
    adding.add(path, name, addHostId);
  }
  async function browseNative() {
    const picked = await pickFolder?.("Add project");
    if (picked) submitProject(picked);
  }

  /** The "+" at the end of a project line: a worktree menu for a git project, else a new session in its folder. */
  function projectPlus(project: ProjectInfo, className: string) {
    return project.repoPath ? <WorktreeMenu hostId={project.hostId} path={project.repoPath} className={className} /> : (
      <button
        type="button"
        className={cn("worktree-menu__btn", className)}
        data-testid={`workspace-project-new-session-${project.id}`}
        title="New session in this folder"
        aria-label="New session"
        onClick={(event) => setNewSession({ project, rect: event.currentTarget.getBoundingClientRect() })}
      >
        <PlusIcon />
      </button>
    );
  }
  function openProject(project: ProjectInfo) {
    const first = project.workspaces[0];
    if (first) navigateToWorkspace(first.id);
  }

  // "In one list": every session on this host, projects and Quickchat alike, newest first. Purely chronological:
  // the core's order does not apply, and there is no drag.
  // Each view is made only where it is drawn, so `listed` has the rows on screen, in their order.
  const listView = () => (
    <div className="flex flex-col gap-[2px] py-[0.2rem]" data-testid="workspace-session-list">
      {nav.sessions.length === 0 && <div className="px-[0.3rem] py-2 text-[0.7rem] text-subtext-0">No sessions yet.</div>}
      {nav.sessions.map((session) => sessionRow(session, [], "list", "list"))}
    </div>
  );

  // Projects with no agent chat yet, listed last in By status so none goes missing.
  const emptyProjects = nav.projects.filter((project) => !project.hasChats);
  const statusView = () => (
    <div className="flex flex-col gap-[2px] py-[0.2rem]" data-testid="workspace-status-view">
      {nav.sessions.length === 0 && <div className="px-[0.3rem] py-2 text-[0.7rem] text-subtext-0">No chats yet.</div>}
      {nav.status.map((section) => (
        <div className="flex flex-col gap-[2px]" key={section.key} data-testid={`status-section-${section.key}`}>
          <SectionHeading section={section.key === "offline" ? undefined : (section.key as StatusSection)} title={section.title} count={section.sessions.length} note={section.note} countLabel={`${section.sessions.length} chats`} testId={`status-section-title-${section.key}`} />
          {/* Each section keeps its chats under their project, in the sidebar's project order. */}
          {section.projects.map((cluster) => (
            <div className="flex flex-col gap-[2px]" key={cluster.id} data-testid={`status-project-${section.key}-${cluster.id}`}>
              <div className="group/ph flex items-center pr-1 pl-3">
                {cluster.project && !cluster.project.quickchat ? <FolderMark /> : <span className="mr-1.5 w-3 shrink-0" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate py-[3px] text-[12.5px] font-medium text-fg" data-testid="status-project-title">{cluster.name}</span>
                {cluster.project && !cluster.project.quickchat && projectPlus(cluster.project, cn(PROJECT_ICON, "size-5"))}
              </div>
              {sessionList(cluster.sessions, `status:${section.key}:${cluster.id}`, "status",
                (session) => [isBot(session) ? null : session.workspaceLabel, section.key === "needs" ? session.needReason : null].filter(Boolean).join(" · "))}
            </div>
          ))}
        </div>
      ))}
      {emptyProjects.length > 0 && (
        <div className="flex flex-col" data-testid="status-no-sessions">
          <SectionHeading title="No sessions" count={emptyProjects.length} countLabel={`${emptyProjects.length} projects`} testId="status-no-sessions-title" />
          {emptyProjects.map((project) => (
            <div className="group/ph flex min-w-0 items-center rounded-ui hover:bg-surface-1" key={project.id} data-testid={`status-empty-project-${project.id}`}>
              <button type="button" className={cn(SESSION, "min-h-9 gap-0 py-0 pl-3 text-fg min-[701px]:min-h-6")} title={project.path} onClick={() => openProject(project)}>
                <FolderMark />
                <span className={cn(SESSION_TITLE, "text-[12.5px] font-medium")}>{project.name}</span>
              </button>
              {projectPlus(project, cn(PROJECT_ICON, "size-5"))}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // After the projects, inside their scrolling list.
  const chatsSection = () => quickchat && (() => {
    // In the strip's order, as a project's sessions are: oldest first, each sub-session after its lead.
    const chats = quickchat.sessions;
    const chatsCollapsed = collapsed.includes(quickchat.id);
    return (
      <div className="flex flex-col gap-[2px]" data-testid="workspace-chats">
        <div className="group/ph flex items-stretch">
          <button
            type="button"
            className={WHISPER}
            data-testid="workspace-chats-collapse"
            aria-expanded={!chatsCollapsed}
            onClick={() => toggleCollapsed(quickchat.id)}
          >
            <Chevron open={!chatsCollapsed} size={8} className={cn(WHISPER_TRIANGLE, chatsCollapsed && "opacity-100")} />
            Quickchat
          </button>
          {chatsCollapsed && chats.length > 0 && <FoldedCount count={chats.length} noun="chat" sessions={chats} reachable={reachable} testId="workspace-chats-rollup" />}
          {chats.some((chat) => !isBot(chat)) && (
            <button
              type="button"
              className={PROJECT_ICON}
              data-testid="workspace-chats-menu"
              title="Quickchat actions"
              aria-label="Quickchat actions"
              aria-haspopup="menu"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                setMenu({ x: rect.left, y: rect.bottom + 4, label: "Quickchat actions", items: [
                  { label: "Close all chats", testId: "workspace-chats-close-all", danger: true, onSelect: () => { for (const chat of chats) if (!isBot(chat)) runCommand("session.close", { id: chat.id }); } },
                ] });
              }}
            >
              <EllipsisIcon />
            </button>
          )}
          <button
            type="button"
            className={PROJECT_ICON}
            data-testid="workspace-chats-new"
            title={tip("New chat", "nests.scratchpad")}
            aria-label="New chat"
            onClick={() => {
              runCommand("quickchat.new");
              onNavigate?.();
            }}
          >
            <NewChatIcon />
          </button>
        </div>
        {!chatsCollapsed && chats.length > 0 && (
          <div className="flex flex-col gap-[2px] pt-[2px]">
            {sessionList(chats, "chats", "tree")}
          </div>
        )}
      </div>
    );
  })();

  // Before the projects. A bot is changed and deleted in Settings > Bots. The desktop app (which lists the saved bots) always
  // draws the group in the tree, as its heading and + while there are none, so the first bot can be made here; the web
  // client has no list and draws it only for bots' sessions.
  const botsKey = `bots:${activeHostId}`;
  const botsShown = botRows.length > 0 || ((savedBots !== undefined || savedBotsPending) && organize === "project");
  const botsSection = () => botsShown && (
    <div className="flex flex-col gap-[2px]" data-testid="workspace-bots">
      <div className="group/ph flex items-stretch">
        <button
          type="button"
          className={WHISPER}
          data-testid="workspace-bots-collapse"
          aria-expanded={!collapsed.includes(botsKey)}
          onClick={() => toggleCollapsed(botsKey)}
        >
          <Chevron open={!collapsed.includes(botsKey)} size={8} className={cn(WHISPER_TRIANGLE, collapsed.includes(botsKey) && "opacity-100")} />
          Bots
        </button>
        {collapsed.includes(botsKey) && botRows.length > 0 && <FoldedCount count={botRows.filter(isBot).length} noun="bot" sessions={bots.filter((session) => !botSays(session, savedOf.get(session.id)).word)} reachable={reachable} testId="workspace-bots-rollup" />}
        {(savedBots || savedBotsPending) && (
          <button type="button" className={botRows.length > 0 ? PROJECT_ICON : ALWAYS_ICON} data-testid="workspace-bots-new" title="New bot" aria-label="New bot" onClick={() => openBotSettings("new")}>
            <PlusIcon />
          </button>
        )}
      </div>
      {!collapsed.includes(botsKey) && botRows.length > 0 && (
        <div className="flex flex-col gap-[2px] pt-[2px]">
          {sessionList(botRows, "bots", "tree")}
        </div>
      )}
    </div>
  );

  function renderWorkspace(project: ProjectInfo, workspace: WorkspaceInfo): ReactElement {
    const workspaceActive = workspace.id === activeWorkspaceId;
    return (
      <div className="flex flex-col gap-[2px]" data-testid={`workspace-node-${workspace.id}`} key={workspace.id}>
        <div
          {...longPress((x, y) => setMenu({ x, y, label: "Workspace actions", items: workspaceMenu(project, workspace) }))}
          className={cn("workspace-entry group/entry relative cursor-pointer rounded-ui", HOLDABLE)}
          data-testid={`workspace-entry-${workspace.id}`}
          onClick={(event) => {
            if (renamingId === workspace.id || (event.target as HTMLElement).closest("button, input, a")) return;
            navigateToWorkspace(workspace.id);
          }}
          onContextMenu={(event) => {
            if ((event.target as HTMLElement).closest(".workspace-entry__sessions")) return;
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, label: "Workspace actions", items: workspaceMenu(project, workspace) });
          }}
        >
          {renamingId === workspace.id ? (
            <input
              className={RENAME}
              data-testid={`workspace-rename-${workspace.id}`}
              aria-label="Workspace name"
              autoFocus
              defaultValue={workspace.name}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  runCommand("workspace.rename", { id: workspace.id, name: event.currentTarget.value });
                  setRenamingId(null);
                } else if (event.key === "Escape") {
                  setRenamingId(null);
                }
              }}
              onBlur={() => setRenamingId(null)}
            />
          ) : (
            <div className={cn("group/ws relative flex flex-wrap items-stretch rounded-[6px] hover:bg-surface-1", workspaceActive && !botShown && workspace.sessions.length === 0 && "bg-surface-1")}>
              <button
                type="button"
                className={cn(ENTRY_BTN, "flex-1 bg-transparent pr-12", workspaceActive && "workspace-entry__button--active")}
                aria-pressed={workspaceActive}
                onClick={() => navigateToWorkspace(workspace.id)}
                title={workspace.path}
              >
                <CheckoutIcon linked={workspace.linked} />
                <span className={cn(BODY, "flex items-baseline gap-[0.35rem]")}>
                  <strong
                    className={cn(WORKSPACE_TITLE, workspaceActive ? "text-fg" : "text-subtext-0 group-hover/ws:text-fg")}
                    title="Double-click to rename"
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      setRenamingId(workspace.id);
                    }}
                  >
                    {workspace.name}
                  </strong>
                  {/* A branch only when it tells checkouts apart; the path is in the tooltip. */}
                  {workspace.branch && workspace.branch !== workspace.name && <span className={TRAILING_BRANCH}>{workspace.branch}</span>}
                </span>
                {workspace.dirty && <span className={DOT} title="Uncommitted changes" aria-label="Uncommitted changes">●</span>}
                {/* Only what needs attention; "ready" is the norm. */}
                {(workspace.pinned || workspace.sleeping) && (
                  <span className="shrink-0 text-[0.58rem] text-subtext-0">
                    {[workspace.pinned && "pinned", workspace.sleeping && "sleeping"].filter(Boolean).join(" · ")}
                  </span>
                )}
              </button>
              {nestHint(workspace)}
            </div>
          )}
          {workspace.sleeping && (
            <button type="button" className={RESTORE} onClick={() => runCommand("workspace.restore", { id: workspace.id })}>
              Restore
            </button>
          )}
          {workspace.sessions.length > 0 && sessionRows(workspace.sessions, workspace.id)}
        </div>
        {workspace.children.length > 0 && (
          <div className={`${WORKSPACE_TREE} ml-[0.9rem]`} data-testid={`workspace-children-${workspace.id}`}>
            {workspace.children.map((child) => renderWorkspace(project, child))}
          </div>
        )}
      </div>
    );
  }

  function renderProject(project: ProjectInfo): ReactElement {
    const projectCollapsed = collapsed.includes(project.id) && !showNestHints;
    const single = singleWorkspaceOf(project);
    const shortcutHint = single ? nestHint(single) : null;
    // With nothing to fold away, the header opens the checkout instead.
    const collapsible = !single;
    // Folded, a project still says what needs you.
    const foldedTop = projectCollapsed ? project.top : null;
    const foldedCount = foldedTop && foldedTop !== "idle" ? project.sessions.filter((s) => s.section === foldedTop).length : 0;
    const onHeaderClick = () => (single ? navigateToWorkspace(single.id) : toggleCollapsed(project.id));
    // Reorder inside the favourites or the rest; the whole project is the drop target.
    const projectDnd = dnd("project", project.id, project.favorite ? "favorites" : "projects");
    return (
      <div {...projectDnd.zone} className="workspace-project flex flex-col gap-[2px]" key={project.id} data-testid={`workspace-project-${project.id}`}>
        <div
          {...withDrag(longPress((x, y) => setMenu({ x, y, label: "Project actions", items: projectMenu(project) })), renamingProjectId === project.id ? {} : projectDnd.handle)}
          className={cn("group/ph relative flex cursor-pointer flex-wrap items-stretch rounded-[6px] hover:bg-surface-1", HOLDABLE, single && "workspace-entry", single && single.id === activeWorkspaceId && !botShown && (projectCollapsed || project.sessions.length === 0) && "bg-surface-1")}
          data-testid={single ? `workspace-entry-${single.id}` : undefined}
          onClick={(event) => {
            if (renamingProjectId === project.id || (event.target as HTMLElement).closest("button, input, a")) return;
            onHeaderClick();
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, label: "Project actions", items: projectMenu(project) });
          }}
        >
          {renamingProjectId === project.id ? (
            <input
              className={RENAME}
              data-testid={`workspace-project-rename-input-${project.id}`}
              aria-label="Project name"
              autoFocus
              defaultValue={project.name}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  runCommand("project.rename", { id: project.id, name: event.currentTarget.value });
                  setRenamingProjectId(null);
                } else if (event.key === "Escape") {
                  setRenamingProjectId(null);
                }
              }}
              onBlur={() => setRenamingProjectId(null)}
            />
          ) : (
            <button
              type="button"
              className={cn(
                ROW_BTN,
                ROW_SHAPE,
                "flex-1 cursor-pointer gap-2 bg-transparent py-[3px] pr-3 pl-2 text-fg min-[701px]:py-0",
                single && "workspace-entry__button",
                single && single.id === activeWorkspaceId && "workspace-entry__button--active",
                FOCUS,
              )}
              data-testid={`project-toggle-${project.id}`}
              aria-expanded={collapsible ? !projectCollapsed : undefined}
              onClick={onHeaderClick}
              title={project.path}
            >
              {collapsible && <Chevron open={!projectCollapsed} size={10} className="-ml-1 hidden shrink-0 text-subtext-0 min-[701px]:block" />}
              <FolderMark className="h-3 w-3 shrink-0 text-subtext-0" filled={project.favorite} testId="project-folder-icon" />
              <span className="grid min-w-0 flex-1 gap-[0.1rem]">
                <strong className={cn(STRONG, single && single.id === activeWorkspaceId ? "text-fg" : "text-subtext-0 group-hover/ph:text-fg")}>{project.name}</strong>
              </span>
              {single?.branch && single.branch !== project.name && <span className={TRAILING_BRANCH}>{single.branch}</span>}
              {single?.dirty && <span className={DOT} title="Uncommitted changes" aria-label="Uncommitted changes">●</span>}
              {collapsible && <Chevron open={!projectCollapsed} className="shrink-0 text-subtext-0 min-[701px]:hidden" />}
            </button>
          )}
          {foldedTop && foldedCount > 0 && (
            <span className="flex items-center self-center pr-1"><Rollup count={foldedCount} section={foldedTop} testId={`project-rollup-${project.id}`} /></span>
          )}
          <button
            type="button"
            className={cn(PROJECT_ICON, shortcutHint && "invisible")}
            data-testid={`workspace-project-menu-${project.id}`}
            title="Project actions"
            aria-label="Project actions"
            aria-haspopup="menu"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setMenu({ x: rect.left, y: rect.bottom + 4, label: "Project actions", items: projectMenu(project) });
            }}
          >
            <EllipsisIcon />
          </button>
          {projectPlus(project, cn(PROJECT_ICON, shortcutHint && "invisible"))}
          {/* The row's, not the button's: it ends where the row ends, over the hidden actions. */}
          {shortcutHint}
        </div>
        {(!projectCollapsed || single) && (project.workspaces.length + project.hidden.length > 0 || project.jobs.length > 0) && (
          <div className="workspace-project__workspaces flex flex-col gap-[2px]">
            {single ? (
              <>
                {single.sleeping && (
                  <button type="button" className={RESTORE} onClick={() => runCommand("workspace.restore", { id: single.id })}>
                    Restore
                  </button>
                )}
                {!projectCollapsed && single.sessions.length > 0 && sessionRows(single.sessions, single.id)}
              </>
            ) : (
              <div className={WORKSPACE_TREE} data-testid="workspace-tree-root">
                {project.workspaces.map((workspace) => renderWorkspace(project, workspace))}
              </div>
            )}
            <WorktreeJobRows jobs={project.jobs} />
            {project.hidden.length > 0 && <HiddenWorktrees workspaces={project.hidden} projectId={project.id} />}
          </div>
        )}
      </div>
    );
  }

  const organizeButton = (
    <button
      type="button"
      className={cn(segmentClass(), HEADER_REVEAL, "grid w-9 place-items-center p-0 min-[701px]:my-[3px] min-[701px]:rounded-ui [@media(max-width:700px)]:h-[2.75rem] [@media(max-width:700px)]:w-[2.75rem] [@media(max-width:700px)]:min-w-[2.75rem]")}
      title="Organize sidebar"
      aria-label="Organize sidebar"
      aria-haspopup="menu"
      data-testid="workspace-organize"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setMenu({ x: rect.left, y: rect.bottom + 4, label: "Organize sidebar", items: [
          ...(Object.keys(ORGANIZE_LABELS) as Organize[]).map((key) => (
            { label: ORGANIZE_LABELS[key], checked: organize === key, testId: `workspace-organize-${key}`, onSelect: () => chooseOrganize(key) }
          )),
          "divider" as const,
          { label: "Show terminals", checked: showTerminals, testId: "workspace-show-terminals", onSelect: () => { setShowTerminals(!showTerminals); saveFlag(SHOW_TERMINALS_KEY, showTerminals ? "0" : "1"); } },
          ...(organize === "project" ? [
            "divider" as const,
            { label: "Sort by attention", checked: attentionSort, testId: "workspace-sort-attention", onSelect: () => { setAttentionSort(!attentionSort); saveFlag(SORT_KEY, attentionSort ? "manual" : "attention"); } },
          ] : []),
        ] });
      }}
    >
      <OrganizeIcon />
    </button>
  );

  const projectCount = nav.projects.length;
  const projectsKey = `projects:${activeHostId}`;
  const projectsFolded = organize === "project" && collapsed.includes(projectsKey) && !showNestHints;
  const sectionCount = organize !== "project"
    ? `${nav.sessions.length} session${nav.sessions.length === 1 ? "" : "s"}`
    : projectCount ? `${projectCount} project${projectCount === 1 ? "" : "s"}` : "No projects";
  // After the bots it is a row of the scrolling list, so a long list of them scrolls it too.
  const inList = organize === "project" && botsShown;
  const header = (
    <div className={cn("group/oh group/ph flex shrink-0 items-stretch justify-between gap-[0.45rem]", inList ? "" : organize === "project" ? "pl-1 min-[701px]:pr-[3px] min-[701px]:pl-[3px]" : "pl-[0.75rem] min-[701px]:pr-[3px] min-[701px]:pl-[11px]")} data-testid="workspace-overview-header">
      {organize === "project" ? <>
        <button
          type="button"
          className={cn(WHISPER, "gap-[0.45rem]", !inList && "py-[0.55rem] text-fg min-[701px]:text-subtext-0")}
          data-testid="workspace-projects-collapse"
          aria-expanded={!projectsFolded}
          onClick={() => toggleCollapsed(projectsKey)}
        >
          <Chevron open={!projectsFolded} size={8} className={cn(WHISPER_TRIANGLE, inList ? "top-[21px]" : "top-[18px] min-[701px]:top-[14px]", projectsFolded && "opacity-100")} />
          <span data-testid="workspace-overview-title">Projects</span>
          {!projectsFolded && <span className="text-[0.65rem] font-normal whitespace-nowrap text-subtext-0 min-[701px]:hidden">{sectionCount}</span>}
        </button>
        {projectsFolded && projectCount > 0 && <FoldedCount count={projectCount} noun="project" sessions={nav.projects.flatMap((project) => project.sessions)} reachable={reachable} needsSaid={nav.needsYou > 0} testId="workspace-projects-rollup" />}
      </> : (
        <div className="flex min-w-0 items-center gap-[0.45rem] py-[0.55rem]">
          <span className="text-[13px] font-semibold whitespace-nowrap text-fg min-[701px]:text-[12px] min-[701px]:font-medium min-[701px]:text-subtext-0" data-testid="workspace-overview-title">Sessions</span>
          <span className="text-[0.65rem] whitespace-nowrap text-subtext-0 min-[701px]:hidden">{sectionCount}</span>
        </div>
      )}
      <div className="flex shrink-0 items-stretch">
        {/* Across every project: how many chats need you, and one click to the next. */}
        {nav.needsYou > 0 && (
          <button
            type="button"
            className={cn("my-[3px] cursor-pointer self-center rounded-ui bg-transparent px-2 py-[0.15rem] text-[0.68rem] font-medium text-accent [border:0] [font-family:inherit] hover:bg-surface-1 [@media(max-width:700px)]:min-h-[2.75rem]", FOCUS)}
            data-testid="workspace-needs-you"
            title={tip("Open the next chat that needs you", "global.needsYou")}
            onClick={() => { runCommand("global.needsYou"); onNavigate?.(); }}
          >
            {nav.needsYou} need{nav.needsYou === 1 ? "s" : ""} you
          </button>
        )}
        {organizeButton}
        <button
          type="button"
          className={cn(segmentClass(), HEADER_REVEAL, "gap-1 px-[0.6rem] text-[0.72rem] font-medium min-[701px]:my-[3px] min-[701px]:rounded-ui [@media(max-width:700px)]:min-h-[2.75rem] [@media(max-width:700px)]:px-[0.65rem]")}
          data-testid="workspace-add-project"
          title={tip("Add project", "nests.addBirdhouse")}
          aria-label="Add project"
          onClick={() => { setAddHostId(activeHostId); setAddOpen((open) => !open); }}
        >
          <PlusIcon size={12} />
          Add
        </button>
      </div>
    </div>
  );
  const noProjects = organize === "project" && projectCount === 0 && !nav.loading && !projectsFolded && (
    <div className="grid justify-items-start gap-[0.32rem] px-3 py-4 text-[0.68rem] text-subtext-0 min-[701px]:px-4">
      <FolderMark className="mb-[0.15rem] size-5 text-accent" />
      <strong className="text-[0.77rem] font-semibold text-fg">Add a project</strong>
      <span>A project keeps its workspaces, sessions and files together.</span>
      {!addOpen && (
        <button type="button" className={buttonClass({ variant: "soft", size: "sm", className: "mt-[0.35rem] inline-flex items-center gap-1 rounded-ui text-fg" })} onClick={() => setAddOpen(true)} data-testid="workspace-empty-add">
          <PlusIcon size={12} />
          Register folder
        </button>
      )}
    </div>
  );
  return (
    <section
      className={cn(
        "workspace-overview flex flex-col overflow-hidden",
        // compact = the phone switcher, where the panel owns the bottom edge
        compact ? "min-h-full flex-1" : "min-h-0 flex-1",
      )}
      data-testid="workspace-overview"
      aria-label="Projects and workspaces"
    >
      {!inList && header}

      {addOpen && (
        <Dialog title="Add project" onClose={() => setAddOpen(false)} testId="workspace-add-form">
          <label className="grid gap-[0.16rem] text-[0.7rem] text-subtext-0">
            <span>Name <em className="text-overlay-1 not-italic">optional</em></span>
            <input
              className="w-full min-w-0 rounded-ui bg-surface-0 px-[0.5rem] py-[0.4rem] text-fg focus:[outline:1px_solid_var(--accent)]"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Project name"
              data-testid="workspace-project-name"
            />
          </label>
          {hosts.list.length > 1 && (
            <label className="grid gap-[0.16rem] text-[0.7rem] text-subtext-0">
              <span>Host</span>
              <Select testId="workspace-add-host" ariaLabel="Host" value={addHostId} onChange={setAddHostId}
                options={[{ value: "local", label: "This machine" }, ...hosts.list.filter((host) => host.id !== "local" && host.enabled).map((host) => {
                  // A host the core has not reported on yet is still connecting.
                  const state = host.state === "disabled" ? "connecting" : host.state;
                  return { value: host.id, label: `${host.name}${state === "connected" ? "" : ` (${state})`}`, disabled: state !== "connected" };
                })]} />
            </label>
          )}
          {pickFolder && addHostId === "local" && (
            <button type="button" className={cn(ghostButton, "px-[0.6rem] py-[0.4rem] text-left text-[0.8rem] text-fg")} data-testid="workspace-add-browse-native" onClick={() => void browseNative()}>
              Browse folder…
            </button>
          )}
          {/* Same folder picker as "+ New session"; its "Use this folder" registers. */}
          <FolderBrowser key={addHostId} hostId={addHostId} onUseFolder={submitProject} />
          {adding.status === "pending" && <span className="text-[0.7rem] text-subtext-0" role="status">Registering folder…</span>}
          {adding.status === "error" && <span className="text-[0.7rem] text-red" role="alert">{adding.error}</span>}
          <div className="flex justify-end">
            <button type="button" className={cn(ghostButton, "px-[0.6rem] py-[0.3rem] text-[0.75rem]", FOCUS)} disabled={adding.status === "pending"} onClick={() => setAddOpen(false)}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}

      {nav.loading && (
        <div className="shrink-0 px-[0.65rem] py-[0.55rem] text-[0.7rem] text-subtext-0" role="status">Loading workspace…</div>
      )}
      {nav.error && (
        <div className="flex shrink-0 items-center gap-[0.45rem] px-[0.65rem] py-[0.55rem] text-[0.7rem] text-red" role="alert">
          {nav.error}
          <button type="button" className={buttonClass({ size: "sm", className: "ml-auto text-inherit hover:text-inherit" })} onClick={() => runCommand("host.refresh", { id: activeHostId })}>Retry</button>
        </div>
      )}

      {!inList && noProjects}
      <div className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto px-[3px] py-[3px] [&>*]:shrink-0" data-testid="project-list">
        {organize !== "project" && !showNestHints ? (organize === "list" ? listView() : statusView()) : <>
          {organize === "project" && botsSection()}
          {inList && header}
          {inList && noProjects}
          {/* A worktree being made, or that could not be, still shows. */}
          {projectsFolded ? <WorktreeJobRows jobs={shownProjects.flatMap((project) => project.jobs)} /> : shownProjects.map(renderProject)}
          {chatsSection()}
          {/* The other views show the projects only for their keys' hints: nothing pushes them down. */}
          {organize !== "project" && botsSection()}
        </>}
      </div>
      {(selection.ids.length > 1 || closeFailures.length > 0) && (
        <div className="flex shrink-0 flex-col gap-1 border-t border-overlay-0 px-[11px] py-1.5 text-[12px] text-subtext-0" data-testid="workspace-selection-bar" role="toolbar" aria-label="Selected sessions">
          {selection.ids.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate tabular-nums" data-testid="workspace-selection-count">{selection.ids.length} selected</span>
              <button type="button" className={buttonClass({ size: "xs", tone: "danger" })} data-testid="workspace-selection-close" onClick={() => setClosing(selection.ids)}>Close</button>
              <button type="button" className={buttonClass({ size: "xs" })} data-testid="workspace-selection-clear" onClick={() => setSelection(NO_SELECTION)}>Clear</button>
            </div>
          )}
          {closeFailures.length > 0 && (
            <div className="flex items-start gap-2 text-red" role="alert" data-testid="workspace-selection-failures">
              <span className="grid min-w-0 flex-1 gap-0.5">{closeFailures.map((line) => <span key={line} className="[overflow-wrap:anywhere]">{line}</span>)}</span>
              <button type="button" className={buttonClass({ size: "xs" })} onClick={() => setCloseFailures([])}>Dismiss</button>
            </div>
          )}
        </div>
      )}
      {closing && (() => {
        const byId = new Map(nav.sessions.map((session) => [session.id, session]));
        const agents = closing.filter((id) => (byId.get(id)?.provider ?? "terminal") !== "terminal").length;
        const message = `Close ${closing.length} sessions? ${agents ? `${agents === closing.length ? "All" : agents} of them run${agents === 1 ? "s an agent, which stops" : " agents, which stop"}; transcripts stay on disk.` : "Their shells end."}`;
        return (
          <ConfirmDialog
            message={message}
            confirmLabel="Close"
            onConfirm={() => {
              // Each closes on its own: one that fails is named, the others still close.
              const failed: string[] = [];
              for (const id of closing) {
                const name = byId.get(id)?.title || "Untitled session";
                try {
                  if (!runCommand("session.close", { id })) failed.push(`${name}: not closed`);
                } catch (error) {
                  failed.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
                }
              }
              setCloseFailures(failed);
              setSelection(NO_SELECTION);
              setClosing(null);
            }}
            onCancel={() => setClosing(null)}
          />
        );
      })()}
      {menu && <RowMenu {...menu} onClose={() => setMenu(null)} />}
      {sessionMenu && <SessionMenu key={sessionMenu.id} {...sessionMenu} onClose={() => setSessionMenu(null)} />}
      {newSession && (
        <NewSessionMenu
          hostId={newSession.project.hostId}
          cwd={null}
          projects={[newSession.project.path]}
          anchorRect={newSession.rect}
          onClose={() => setNewSession(null)}
          onSelect={(cwd, agent) => startSession(newSession.project.hostId, cwd, agent)}
        />
      )}
      {removingProject && (
        <ConfirmDialog
          message={`Remove "${removingProject.name}" from perch? Its sessions close (their agents and shells end); the folder and the agents' transcripts stay on disk.`}
          confirmLabel="Remove"
          onConfirm={() => {
            runCommand("project.close", { id: removingProject.id, confirmed: true });
            setRemovingProject(null);
          }}
          onCancel={() => setRemovingProject(null)}
        />
      )}
      {instructionsFor && <InstructionsDialog {...instructionsFor} onClose={() => setInstructionsFor(null)} />}
      {memoryFor && <MemoryDialog {...memoryFor} onClose={() => setMemoryFor(null)} />}
    </section>
  );
}

/** A folded Whisper header's end: how many `noun`s it holds and the most urgent state among its sessions, where a row's word sits. */
function FoldedCount({ count, noun, sessions, reachable, needsSaid, testId }: { count: number; noun: string; sessions: SessionInfo[]; reachable: boolean; needsSaid?: boolean; testId: string }) {
  const most = urgentOf(sessions, reachable);
  const urgent = needsSaid && most === "needs" ? null : most; // the header's own "N need you" says it
  return (
    <span className="flex shrink-0 items-center gap-1.5 self-center pr-1" data-testid={testId}>
      <span className="text-[11px] text-subtext-0 tabular-nums" aria-label={`${count} ${noun}${count === 1 ? "" : "s"}`}>{count}</span>
      {urgent && <StateBadge section={urgent} />}
    </span>
  );
}

/** What a session row asks of the overview, by the time its handler runs (`siblings`: the row's group as listed). */
type RowActions = {
  pick: (id: string, keys: HeldKeys, group: string) => void;
  menu: (session: SessionInfo, x: number, y: number, siblings: string[], flip?: boolean) => void;
  fold: (id: string) => void;
  drag: (event: ReactPointerEvent, id: string, group: string, siblings: string[], flip: boolean) => void;
};

type SessionRowProps = {
  session: SessionInfo;
  /** The ids of the row's group as listed, one per line (a string, so an unchanged group compares equal). */
  siblings: string;
  group: string;
  variant: "tree" | "status" | "list";
  detail: string;
  /** Said at the row's end in place of the session's state. */
  word?: string;
  /** What the row's tooltip says in place of `detail`, when there is more to say. */
  hint?: string;
  lead: boolean;
  folded: boolean;
  nested: boolean;
  last: boolean;
  active: boolean;
  /** Chosen for a bulk close (⌘/⇧-click). */
  selected: boolean;
  lit: boolean;
  hiddenKey?: StatusSection;
  hiddenCount: number;
  reachable: boolean;
  draggable: boolean;
  actions: { current: RowActions };
};

/** One chat row. `variant`: the tree's and Quickchat's (state badge), By status's (one line with `detail`), or
 * the flat list's (its project's name, then the badge). No row is filled at rest, only the
 * active and the hovered one; each sub-session hangs off an elbow connector, and the lead carries the fold chevron. Memoised: a row whose
 * session and place are unchanged is not rendered again when another row changes. */
const SessionRow = memo(function SessionRow({ session, siblings: siblingIds, group, variant, detail, word, hint, lead, folded, nested, last, active, selected, lit, hiddenKey, hiddenCount, reachable, draggable, actions }: SessionRowProps) {
  const siblings = siblingIds ? siblingIds.split("\n") : [];
  const flip = group.startsWith("status:"); // By status shows newest first
  // Quickchat's and the bots' rows start at their header's label, the other trees' further in.
  const spine = group === "chats" || group === "bots";
  // A bot's session is known by the bot's name, whatever its title.
  const title = (isBot(session) && session.bot) || session.title || (variant === "tree" && group !== "chats" ? "New session" : "New chat");
  // In the flat list and under a bot a row says its project; a bot's says why it needs you, or what is wrong.
  const project = variant === "list" || (group === "bots" && nested) ? session.projectName : undefined;
  const reason = variant === "tree" && !project && detail;
  const wordClass = cn(WORD_AT_REST, active && "opacity-0");
  const badge = word ? <span className={cn("shrink-0 px-1.5 py-px text-[11px] leading-4 text-subtext-0", wordClass)} data-state={word.toLowerCase()} data-testid={`session-state-${session.id}`}>{word}</span>
    : reachable && (session.provider !== "terminal" || isBot(session)) && variant !== "status" && <StateBadge section={session.section} dot={nested} testId={`session-state-${session.id}`} className={wordClass} />;
  const pick = (event?: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }) =>
    actions.current.pick(session.id, { meta: event?.metaKey, ctrl: event?.ctrlKey, shift: event?.shiftKey }, group);
  const openMenu = (x: number, y: number) => actions.current.menu(session, x, y, siblings, flip);
  const press = longPress(openMenu);
  // A chat row's wrapper props: drag within `group`, and a menu (right-click or hold) with Move up/down.
  const zone = draggable ? { "data-reorder-group": group, "data-reorder-id": session.id } : {};
  const button = (
    <button
      type="button"
      className={cn(SESSION, lead && "w-auto min-w-0 flex-initial pr-1", variant === "status" && "min-h-9 py-0", variant === "status" && !nested && "pl-[1.875rem]", variant === "tree" && !spine && !nested && "pl-[1.525rem]", nested && "pl-1", active ? "workspace-entry__session--active text-fg" : "text-subtext-0")}
      aria-current={active ? "page" : undefined}
      title={variant === "tree" ? [title, project, hint || detail].filter(Boolean).join(" · ") : [variant === "status" && detail, session.cwd].filter(Boolean).join(" · ")}
      data-testid={`workspace-session-${session.id}`}
      data-session={variant === "status" ? session.id : undefined}
      onClick={(event) => pick(event)}
    >
      {variant === "status" ? <>
        {/* The section says the state, so the row is just the harness and the name. */}
        <SessionDot plain id={session.id} className="h-4 w-4" />
        {/* One line: the name, then what it adds (the workspace, or why it needs you), muted. */}
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className={cn("min-w-0 shrink-[2] truncate", !active && "group-hover/row:text-fg")}>{title}</span>
          {session.bot && <BotMark name={session.bot} />}
          {detail && <span className="min-w-0 flex-1 truncate text-[0.62rem] text-subtext-0" data-testid="status-row-detail">{detail}</span>}
        </span>
      </> : <>
        {session.id.startsWith("bot:") ? <span className="grid h-[18px] w-[18px] shrink-0 place-items-center"><BotMark name={title} /></span> : <SessionDot plain id={session.id} className="h-[18px] w-[18px]" />}
        <span className={cn(SESSION_TITLE, (lead || reason) && "flex-initial", !active && "group-hover/row:text-fg")}>{title}</span>
        {session.bot && group !== "bots" && <BotMark name={session.bot} />}
        {/* A long reason gives way before the name does. */}
        {reason && <span className={cn("min-w-0 shrink-[9999] truncate text-[0.62rem] text-subtext-0", !lead && "flex-1")} data-testid="session-row-detail">{reason}</span>}
        {project && <span className="min-w-0 max-w-[35%] truncate text-[0.62rem] text-subtext-0" title={project} data-testid="session-row-project">{project}</span>}
        {!lead && badge}
      </>}
    </button>
  );
  return (
    <div
      className={cn("group/row relative flex min-w-0 items-stretch rounded-[6px]", lit ? "bg-surface-1" : selected ? "bg-accent/15" : "hover:bg-surface-1 focus-within:bg-surface-1")}
      data-sub-session={nested || undefined}
      data-selected={selected || undefined}
      {...zone}
      {...press}
      onPointerDown={(event: ReactPointerEvent) => {
        press.onPointerDown(event);
        if (draggable) actions.current.drag(event, session.id, group, siblings, flip);
      }}
      onContextMenu={(event: React.MouseEvent) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY);
      }}
    >
      {/* A sub-session spans the row like any other; only its elbow and content are indented. The elbow comes
        * down from the lead's icon column (row padding + half the 18px icon) and turns into this row; the rows
        * before the last go on. */}
      {nested && (
        <span className={cn("-mt-[2px] flex w-2.5 shrink-0 flex-col", variant === "status" ? "ml-[2.375rem]" : spine ? "ml-4" : "ml-[2.025rem]")} aria-hidden="true" data-testid={`session-elbow-${session.id}`}>
          <span className="flex-1 rounded-bl-[6px] border-b border-l border-overlay-1" />
          <span className={cn("flex-1", !last && "border-l border-overlay-1")} />
        </span>
      )}
      {button}
      {lead && <>
        <button
          type="button"
          className={FOLD}
          data-testid={`session-fold-${session.id}`}
          title={folded ? "Show sub-sessions" : "Hide sub-sessions"}
          aria-label={`${folded ? "Show" : "Hide"} sub-sessions of ${title}`}
          aria-expanded={!folded}
          onClick={() => actions.current.fold(session.id)}
        >
          <Chevron open={!folded} size={10} />
        </button>
        {/* The rest of the line stays the row's own button, holding the state at its end. */}
        <div role="presentation" className="flex flex-1 cursor-pointer items-center justify-end gap-1 px-1 whitespace-nowrap" onClick={(event) => { event.stopPropagation(); pick(event); }}>
          {(word || !hiddenKey) && badge}
          {hiddenKey && <Rollup count={hiddenCount} section={hiddenKey} testId={`session-rollup-${session.id}`} className={wordClass} />}
        </div>
      </>}
      {/* A By status row has no state word for the "…" to take the place of: it keeps its own room after the detail. */}
      <span className={cn(END_SLOT, variant === "status" && "static")}>
      <button
        type="button"
        className={cn(SESSION_MENU, END_MENU, active && "opacity-100")}
        data-testid={`session-menu-button-${session.id}`}
        title="More"
        aria-label={`More for ${(isBot(session) && session.bot) || session.title || (variant === "tree" && group !== "chats" ? "session" : "chat")}`}
        aria-haspopup="menu"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          openMenu(rect.left, rect.bottom + 4);
        }}
      >
        <EllipsisIcon />
      </button>
      </span>
    </div>
  );
});
