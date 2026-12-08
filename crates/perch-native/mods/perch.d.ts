// What a native mod gets from `import * as perch from "perch"`.
//
// Names follow the web's `@perch/sdk` (`useNavigation` here is `navigation()`, `useHosts` is
// `hosts()`, and so on): a mod written against the web's shapes reads the same fields here. Every
// function answers from what this window knows now; a mod that read something is drawn again
// when it changes, so call these in `render()` rather than caching them.
declare module "perch" {
  /** `AgentState`: what a session is doing, by the dot it shows. */
  export type AgentState = "blocked" | "working" | "done" | "idle";
  /** `StatusSection`: the status grouping a session falls in. */
  export type StatusSection = "needs" | "done" | "working" | "idle";

  /** One folder of `sessionFolders()`, `useSessionFolders`'s: a host without projects lists its sessions by folder. */
  export interface SessionFolder {
    /** `<host>:<cwd>`. */
    key: string;
    cwd: string;
    /** The shown session's folder, else the newest. */
    active: boolean;
    /** The most urgent state of its sessions. */
    state: string;
    /** Newest first. */
    sessions: SessionInfo[];
    /** A registered project has this folder as its repository. */
    registered: boolean;
    /** The workspace whose review opens, when the host can show one. */
    reviewWorkspaceId?: string;
  }

  export interface SessionInfo {
    id: string;
    title: string;
    hostId: string;
    cwd: string;
    createdAt: number;
    status: "running" | "idle";
    branch?: string;
    projectId?: string;
    projectName?: string;
    workspaceId?: string;
    workspaceLabel?: string;
    parentId?: string;
    provider?: string;
    state: AgentState;
    section: StatusSection;
    needReason?: string;
    blocked: boolean;
    unseen: boolean;
    active: boolean;
  }

  export interface WorktreeJobInfo {
    id: string;
    branch: string;
    path: string;
    status: string;
    phase: string;
    error?: string;
  }

  export interface WorkspaceInfo {
    id: string;
    projectId: string;
    name: string;
    path: string;
    branch?: string;
    dirty: boolean;
    pinned: boolean;
    sleeping: boolean;
    linked: boolean;
    active: boolean;
    shortcut?: string;
    sessions: SessionInfo[];
    children: WorkspaceInfo[];
  }

  export interface ProjectInfo {
    id: string;
    hostId: string;
    name: string;
    path: string;
    repoPath?: string;
    favorite: boolean;
    quickchat: boolean;
    workspaces: WorkspaceInfo[];
    hidden: WorkspaceInfo[];
    jobs: WorktreeJobInfo[];
    sessions: SessionInfo[];
    hasChats: boolean;
    /** The most urgent state among its sessions, for a folded project's badge. */
    top: StatusSection | null;
    instructions: boolean;
    memory: boolean;
  }

  export interface StatusProject {
    id: string;
    name: string;
    project: ProjectInfo | null;
    sessions: SessionInfo[];
  }

  export interface StatusGroup {
    key: StatusSection | "offline";
    title: string;
    note?: string;
    sessions: SessionInfo[];
    projects: StatusProject[];
  }

  /** A saved bot, with a session or without. */
  export interface SavedBotInfo {
    id: string;
    name: string;
    /** Left out while the core cannot be reached. */
    state?: "running" | "stopped" | "unknown";
    sessionId?: string;
    /** Its live jobs. */
    subSessions: number;
    /** The first source that reports a problem, in words, and what it reports. */
    problem?: { label: string; detail: string };
  }

  export interface Navigation {
    hostId: string;
    reachable: boolean;
    loading: boolean;
    error?: string;
    reorderable: boolean;
    projects: ProjectInfo[];
    quickchat: ProjectInfo | null;
    /** Each bot's session by the bot's name, followed by its jobs, which are in no list of the Project they run in. */
    bots: SessionInfo[];
    /** Every saved bot, on this computer only. `run("bots.start" | "bots.stop", { id })` works only while a screen
     * handles the person's own click or key. */
    savedBots?: SavedBotInfo[];
    sessions: SessionInfo[];
    status: StatusGroup[];
    needsYou: number;
    activeWorkspaceId: string | null;
    activeSessionId: string | null;
    shortcuts: boolean;
  }

  export interface NavigationOptions {
    showTerminals?: boolean;
    sortByAttention?: boolean;
    /** The computer whose sessions to list (default: the one shown). */
    hostId?: string;
  }

  export interface HostInfo {
    id: string;
    name: string;
    state: string;
    error?: string;
    detail?: string;
    address?: string;
    direct: boolean;
    enabled?: boolean;
  }

  export interface Hosts {
    activeId: string;
    active: HostInfo;
    list: HostInfo[];
    local: { hostname?: string; platform?: string; isSsh?: boolean; cwd?: string; branch?: string };
    connected: boolean;
    canCreate: boolean;
    workspaces: boolean;
  }

  export interface SidebarSettings {
    organize: "project" | "status" | "list";
    sortByAttention: boolean;
    showTerminals: boolean;
    collapsedProjects: string[];
    foldedSessions: string[];
  }

  export interface StatusLine {
    connected: boolean;
    hostId: string;
    hostName?: string;
    hostState?: string;
    sessionId: string | null;
    cwd: string;
    branch?: string;
    /** The agent's context window use, in tokens, when the core reports one. */
    contextTokens?: number;
    /** The agent's cost so far, in US dollars, when the core reports one. */
    costUsd?: number;
  }

  /** One notification (`useNotifications`' item): what happened (`heading`) and to what (`detail`). */
  export interface NotificationItem {
    id: string;
    /** `usage`: the core's usage alert (`sessionId` "usage") or a mod's `notify` ("mod:<id>"). */
    kind: "done" | "blocked" | "usage";
    title: string;
    /** A usage alert's or a mod's detail line. */
    body?: string;
    /** A mod's: the ring's colour. */
    level?: "info" | "warning" | "error";
    /** A mod's: a short mark drawn in place of the ring. */
    icon?: string;
    heading: string;
    detail: string;
    sessionId: string;
    sessionTitle?: string;
    /** The notification is about a session this window knows. */
    hasSession: boolean;
    /** How long it stays, ms: the screen dismisses it (`run("notification.dismiss", {id})`). */
    timeout: number;
  }

  /** `usePaneLook`: how pane headers are drawn. */
  export interface PaneLook {
    headerAt: "top" | "bottom";
    headerReveal: "always" | "hover";
    headerHeight: number;
  }

  // Screens: what the window passes a mod it opens as a screen (`props()`). The web's callbacks
  // are results: `onClose()` is `close()`, `actions.x(a, b)` is `close({ action: "x", args: [a, b] })`.
  //
  // A floating screen (every one here but `PaneHeaderProps`) is laid out over the whole window,
  // as the web's take the whole page: it places its own panel (at `x`, `y` or `anchorRect`) and
  // draws its own backdrop, and it closes itself on a press outside its panel (a backdrop whose
  // press calls `close()`, or `on_mouse_down_out` on a menu's panel). Under a modal screen nothing
  // beneath takes the mouse, and Escape dismisses it unless `busy`. Under the toast everything
  // beneath does, except where the mod's elements call `cx.stop_propagation()` on a press.

  /** The window's size in logical pixels (the web's `window.innerWidth`, `innerHeight`), in
   * every floating screen's props, kept current as the window resizes. */
  export interface Viewport {
    viewport: { width: number; height: number };
  }

  /** `navigator`. Close with an action (`switchTo`, `newTerminal`, `startAgent`) or `{ command, args? }`. */
  export interface NavigatorScreenProps extends Viewport {
    open: boolean;
    sessions: { id: string; title: string; cwd: string; hostId?: string; createdAt: number; state: AgentState }[];
    currentSessionId: string | null;
    connected: boolean;
    workspace: { id: string; path: string } | null;
    supportsSearch: boolean;
    /** An empty query lists this viewer's recent files (`actions.searchFiles("")`). */
    supportsRecent?: boolean;
    supportsRun: boolean;
    /** The project's saved commands can be changed (`actions.saveCommands`). */
    supportsSavedCommands?: boolean;
    /** The project's saved Run commands: picking one still asks first. */
    savedCommands?: string[];
    agents: { id: string; label: string }[];
    agentCwd: string | null;
    terminalCwd: string | null;
  }

  /** `pane-menu`. Close with an action (`splitNew`, `toggleZoom`, `rename`, `stopAgent`, `close`) or
   * `{ command }` of one of `items` (the native menu's entries). */
  export interface PaneMenuScreenProps extends Viewport {
    panelId: string;
    title: string;
    x: number;
    y: number;
    sessionId?: string;
    canClose: boolean;
    maximized: boolean;
    canStopAgent: boolean;
    items: { label: string; command: string }[];
  }

  /** `tab-menu`. Close with an action (`rename`, `splitNew`, `showFull`, `stopAgent`, `close`). */
  export interface TabMenuScreenProps extends Viewport {
    id: string;
    x: number;
    y: number;
    self: { id: string; kind: "session"; label: string; title?: string };
    canSplitNew: boolean;
    canSplitMore: boolean;
    offered: { id: string; label: string }[];
    inSplit: boolean;
    canStopAgent: boolean;
    extraItems: never[];
  }

  /** `confirm`. Close with `{ confirmed: true }` (`onConfirm`) or `{ confirmed: false }` (`onCancel`). */
  export interface ConfirmProps extends Viewport {
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    busy?: boolean;
  }

  /** `confirm`, when the window asks before closing an agent's tab: the web's close guard, which asks through the
   * confirmation. Close with `{ confirmed: true, never }` (`onStop(never)`: stop it for everyone; `never` turns the
   * warning off) or `{ confirmed: false }`. */
  export interface CloseGuardProps extends Viewport {
    sessionId: string;
    label: string;
  }

  /** `dialog`: the opener's title and fields. Close with `{ value }`. */
  export interface DialogProps extends Viewport {
    title: string;
    testId?: string;
    [field: string]: unknown;
  }

  /** `new-session`. Close with `{ cwd, agent }` (`onSelect`; no `cwd`: a Quickchat). */
  export interface NewSessionScreenProps extends Viewport {
    hostId: string;
    projectCwds: string[];
    fixedCwd?: string;
    anchorRect: { x: number; y: number; width: number; height: number };
  }

  /** `pane-header`, one copy per pane while the area is split. */
  export interface PaneHeaderProps {
    id: string;
    corner: boolean;
  }

  export interface WorkspaceTab {
    id: string;
    kind: "session";
    label: string;
    title: string;
    state: "focused" | "visible" | "hidden";
    dirty: boolean;
    preview: boolean;
    path: string;
    provider?: string;
    activity?: AgentState;
    blocked?: boolean;
    unseen?: boolean;
    /** The key that jumps here, only while the person holds the tab keys' modifiers. */
    shortcut?: string;
  }

  export interface WorkspaceTabs {
    hostId: string;
    cwd: string | null;
    workspace: { id: string; path: string } | null;
    activeId: string | null;
    tabs: WorkspaceTab[];
    tabShape: "square";
    draggingId: null;
  }

  export interface Focus {
    hostId: string;
    workspaceId: string | null;
    sessionId: string | null;
    terminalId: null;
    panes: { id: string; kind: "session"; title: string; focused: boolean }[];
  }

  export interface TerminalRecord {
    target: string;
    hostId: string;
    sessionId: string;
    workspaceId?: string;
    parentSessionId?: string;
    kind: "terminal" | "agent";
    provider: string;
    title: string;
    cwd: string;
    terminalId: null;
    shown: boolean;
    open: boolean;
    pinned: boolean;
    order: null;
    focused: boolean;
    /** Never more than is known: `unknown` unless this window has it open. */
    state: "running" | "unknown" | "host-unavailable";
  }

  export interface AgentChoices {
    connected: boolean;
    discovery: boolean;
    /** Loading until a computer that lists its agents has answered; ready otherwise. */
    state: "ready" | "loading";
    /** `isDefault` where the computer's list says. */
    choices: { id: string; label: string; isDefault?: boolean }[];
  }

  export interface Command {
    id: string;
    title: string;
    /** The arguments `run` takes, as `{name}`; null for none. */
    args: string | null;
    /** The key that runs it, as the person has it bound. */
    keys: string | null;
  }

  export interface Keybinding {
    keys: string;
    description: string;
    group: "global" | "tabs" | "nests" | "panes" | "terminal" | "leader" | "navigator";
  }

  /** The 18 theme tokens by the web's CSS names (`--accent` is `accent`), as `#rrggbb`. */
  export interface ThemeTokens {
    accent: string;
    "panel-bg": string;
    "surface-0": string;
    "surface-1": string;
    "surface-dim": string;
    "overlay-0": string;
    "overlay-1": string;
    text: string;
    "subtext-0": string;
    mauve: string;
    green: string;
    yellow: string;
    red: string;
    blue: string;
    teal: string;
    peach: string;
    backdrop: string;
    "card-bg": string;
  }

  /** `useNavigation`: projects, workspaces and sessions of the shown computer. */
  export function navigation(options?: NavigationOptions): Navigation;
  /** `useHosts`: the computers and which one is shown. */
  export function hosts(): Hosts;
  /** `useStatusLine`: where the focused session is. */
  export function statusLine(): StatusLine;
  /** `useWorkspaceTabs`: the window's tab strip. */
  export function workspaceTabs(): WorkspaceTabs;
  /** `useWorkspaceFiles(workspaceId)`'s data: the workspace (null when gone), the connection, its folder listings,
   * open documents and previews by path, the last search, word wrap, and its Git state (`git.entries`: the status's entries,
   * none until the status is ready). Re-read when any of them changes. */
  export function workspaceFiles(workspaceId: string): {
    workspace: { id: string; name: string; path: string; hostId: string } | null;
    connected: boolean;
    trees: Record<string, unknown>;
    documents: Record<string, unknown>;
    previews: Record<string, unknown>;
    search: unknown | null;
    wrap: boolean;
    git: { isGit: boolean; ready: boolean; statusState: string; statusError: string | null; entries: unknown[] };
  };
  /** Runs one of `useWorkspaceFiles`' actions on the window's file store, once the current call has unwound:
   * `requestTree(path)`, `searchFiles(query)`, `openFile(path, force?)`, `reloadFile(path)`, `requestPreview(path)`,
   * `updateDraft(path, content)`, `saveFile(path)`, `overwriteFile(path)`, `extractArchive(path)`, `setWrap(on)`. */
  export function filesDo(action: string, workspaceId: string, ...args: unknown[]): void;
  /** `useGitReview(workspaceId)`'s data from the window's Git store (`gitReviewStore`'s state fields and comments;
   * not the diff, which `gitReviewDiff` summarises and `diffRevision` versions), with `ready` (connected, and the host offers Git), the workspace's name and start snapshot,
   * the sessions a packet can go to, and `revision`. Re-read when the review or the sidebar's store moves. */
  export function gitReview(workspaceId: string): Record<string, unknown> & { ready: boolean; revision: number };
  /** The `revision` `gitReview` would answer now, without building the review. */
  export function gitReviewRevision(workspaceId: string): number;
  /** The review's diff without its lines: each file's paths, status, `additions` and `deletions`; null without one. */
  export function gitReviewDiff(workspaceId: string): Record<string, unknown> | null;
  /** File `index`'s hunks in the diff at `diffRevision`; null once the diff has moved on. */
  export function gitReviewHunks(workspaceId: string, diffRevision: number, index: number): unknown[] | null;
  /** Runs `useGitReview` action `action` (`refreshStatus`, `loadDiff`, `stage`, `discardPreview`, `commit`,
   * `createComment`, `previewBatch`, `sendBatch`, ...) on the window's Git store; settles with its preview,
   * packet or delivery, null for the rest. */
  export function gitDo(action: string, workspaceId: string, ...args: unknown[]): Promise<unknown>;
  /** A chat's transcript (`agent.ui.snapshot` of `sessionId` and `providerId`) as the window keeps it: `head` is the
   * snapshot without `messages` and `transcript.blocks`, which are listed as `[key, version]` (a version moves only when
   * that entry changed); null before the core sent one. */
  export function chatFeed(sessionId: string, providerId: string): { revision: number; head: Record<string, unknown>; messages: [string, number][]; blocks: [string, number][] } | null;
  /** The entries of `list` (`messages` or `blocks`) under `keys`, as `[key, version, value]`; a key no longer held is left out. */
  export function chatParts(sessionId: string, providerId: string, list: string, keys: string[]): [string, number, unknown][];
  /** What the web's chat reads of its store: `connected`, `sessions`, `workspaceProjects`, `capabilities`, `hostCapabilities`. */
  export function chatStore(): Record<string, unknown>;
  /** The terminal of session `sessionId`'s tab as its chat sees it: `live`, `controlling`, `inputElsewhere`, `canTakeControl`,
   * `taking`, `exited`, `down` (its own connection dropped and is not attached again) and `lifecycle`. */
  export function chatView(sessionId: string): Record<string, unknown>;
  /** What the core broadcast to the window with no request of a chat's (`suggestions.changed`, `inbound.changed`) since
   * broadcast `after`: `{ seq, messages }`; no messages for a null `after`, which only learns `seq`. */
  export function chatBroadcasts(after: number | null): { seq: number; messages: Record<string, unknown>[] };
  /** Takes the input of session `sessionId`'s terminal, as its Take control does. */
  export function chatTakeControl(sessionId: string): void;
  /** Sends one of the chat's messages (`agent.ui.*`, `crew.*`, `suggestion*`, `inbound.*`, `git.*`, `fs.search`,
   * `commands.list`): with `terminal`, on the session's terminal connection (its input lease); settles with the core's reply. */
  export function chatExchange(sessionId: string, frame: Record<string, unknown>, terminal: boolean): Promise<Record<string, unknown>>;
  /** A file the chat attaches, as the web's `File` is read: `handle` names, for this screen's upload only and for a few
   * minutes, the file the person pasted, dropped or picked; `preview` a copy of a picture under the chat's data folder
   * (null for anything else). */
  export type ChatFile = { name: string; type: string; size: number; handle: string; preview: string | null };
  /** What the clipboard holds for a paste: its text (null for none) and its files (copied in Finder, or a picture).
   * Only while the person's Cmd/Ctrl+V is handled; refused at any other time. */
  export function chatClipboard(): { text: string | null; files: ChatFile[] };
  /** Files dropped from outside, by absolute path: only while that drop is handled, and only its paths. */
  export function chatFiles(paths: string[]): ChatFile[];
  /** The picture the core staged at `path` (a sent message's attachment), as a copy under the chat's data folder a screen's
   * `<img>` reads; settles with that file's path, or rejects when the core has no such picture. */
  export function chatPicture(path: string): Promise<string>;
  /** Opens the system's file picker (a file input's `click()`), only on the person's click or key; the files chosen,
   * none if cancelled. */
  export function chatPickFiles(): Promise<ChatFile[]>;
  /** The text of a file picked on this screen (`chatPickFiles`), by its handle: a page's `File.text()`. */
  export function chatPickedText(handle: string): string;
  /** Stages the file `handle` names (a `ChatFile`'s, given to this screen, whose key is `chat#<sessionId>`) with the core
   * for session `sessionId` (the web's `POST upload`); refuses any other string. Settles with the copy's absolute `path`
   * and `name`. */
  export function chatUpload(sessionId: string, handle: string): Promise<{ path: string; name: string }>;
  /** `FileAsset`'s view of a file: the workspace's folder on this computer (`root`, null when the workspace is on
   * another computer or gone) and the file's archive extraction (null before one). */
  export function mediaFile(workspaceId: string, path: string): {
    root: string | null;
    extraction: { state: "idle" | "loading" | "ready" | "error"; destination?: string; error?: string } | null;
  };
  /** What has the keyboard, and the panes on screen. */
  export function focus(): Focus;
  /** Every session on every computer, as a terminal record. */
  export function terminals(): TerminalRecord[];
  /** `useAgentChoices`: what a computer (default `local`) can start. */
  export function agentChoices(hostId?: string): AgentChoices;
  /** The sidebar's view settings (the web's `perch.sidebar.*`). */
  export function sidebarSettings(): SidebarSettings;
  /** Changes the named settings; a wrong value throws and changes nothing. */
  export function setSidebarSettings(patch: Partial<SidebarSettings>): SidebarSettings;
  /** The scale factor of the window this mod is drawn in: device pixels per logical pixel. */
  export function scale(): number;
  /** A number that moves whenever anything this module answers may have changed (not a read: it re-renders nothing). */
  export function revision(): number;
  /** Every published part's revision, by part name. */
  export function revisions(): Record<string, number>;
  /** The parts this mod's calls read since it last asked, which the asking forgets: a screen reads a snapshot again
   * only when one of the parts that snapshot read has moved (`revisions`). */
  export function takeReads(): string[];
  /** The theme on screen, as its 18 tokens. */
  export function theme(): ThemeTokens;
  export function themeName(): string;
  export function themes(): string[];
  /** The light ones among `themes()`; the rest are dark. */
  export function lightThemes(): string[];
  /** Every command `run` takes. */
  export function commands(): Command[];
  /** Each bound command and its keys. */
  export function keys(): { command: string; keys: string }[];
  /** `useKeybindings`: every binding grouped as the help screen groups them. */
  export function keybindings(): Keybinding[];
  /** `shortcutFor`: the key that runs a command, or null. */
  export function shortcutLabel(command: string): string | null;
  /** A modal screen keeps Escape for itself (`true`: it gets the key, as a search text to clear or a key being
   * recorded needs) or gives it back to the window, which dismisses the screen with it. */
  export function holdEscape(held: boolean): void;
  /** What the window opened this screen with (`{}` for none); a change re-renders the mod. */
  export function props<T = Record<string, unknown>>(): T;
  /** Closes this floating screen with `result`, which the window acts on; no result is a dismissal. */
  export function close(result?: unknown): void;
  /** Opens floating screen `id` (`confirm`, `new-session`, `dialog`, ...) with `props`, as the window opens it, and
   * resolves with its result (`null` when dismissed or replaced). Rejects when no mod draws that screen. */
  export function openScreen(id: string, props?: Record<string, unknown>): Promise<unknown>;
  /** `useNotifications`: the notifications, oldest first. Open and dismiss them with `run`. */
  export function notifications(): { items: NotificationItem[] };
  /** Show a notification from this mod. Opening it runs `action` (else only puts it away);
   * `timeout` is clamped to 1 to 60 s (default 6 s). */
  export function notify(note: {
    title: string;
    body?: string;
    level?: "info" | "warning" | "error";
    icon?: string;
    action?: { command: string; args?: unknown };
    timeout?: number;
  }): void;
  /** The window's requests to a screen, a count per kind that grows by one per request:
   * `"new-tab"` (Cmd+T, for the tab strip, which opens its New session menu at its "+") and `"add-project"` (the
   * start page's or the launcher's Add project, for the sidebar, which opens its form). */
  export function requests(): { "new-tab": number; "add-project": number };
  /** Whether the last request of `kind` is recent enough (3 s) that a screen mounting now takes it: the sidebar
   * that the Add project request showed. */
  export function requestFresh(kind: string): boolean;
  /** `useSessionFolders`: the shown computer's sessions by the folder they run in, newest first. */
  export function sessionFolders(): { hostId: string; folders: SessionFolder[] };
  /** `useAddProject`'s state: the last Add project request. */
  export function addProject(): { status: "idle" | "pending" | "error" | "success"; error?: string; hostId?: string };
  /** `useAddProject().add`: registers `path` on `hostId` (default: the shown computer) as a project, named
   * `name` or by its folder. Ignored while one is pending. */
  export function addProjectFolder(path: string, name?: string | null, hostId?: string | null): void;
  /** `useAddProject().clear`: forgets the last answer. */
  export function clearAddProject(): void;
  /**
   * A question for the core, answered with what it says or rejected with its refusal: `fs.browse` (`{hostId,
   * path?}`: `{path, parent?, entries}`, a remote host's listing routed by the core), `instructions.get` and
   * `instructions.set` (`{scope, id, text?, folders?}`: the Instructions state), `memory.list`, `memory.get`,
   * `memory.set`, `memory.delete` and `memory.enable` (`{projectId, name?, text?, baseRevision?, enabled?}`: the
   * memory state, or `{file?, error?}` for `memory.get`), and for Settings' pages `device.list`, `device.pair.start`,
   * `device.pair.cancel` (the paired devices, or the pairing code), `device.revoke` (`{deviceId}`), `phone.access.get`,
   * `machine.hosts`, `machine.probe` and `machine.install` (`{sshHost}`), `agent.models.list`, `agent.manifest.list`
   * and `agent.provider.configure` (`{hostId?, providerId, enabled?, isDefault?}`). The fields are the core's
   * messages' own. Only the worktree menu's copies (`worktree`, `sidebar`) ask `project.setup` or a create with
   * `runSetup`: a project's setup command is a program to run, so another mod is refused.
   */
  export function ask(kind: string, args: Record<string, unknown>): Promise<unknown>;
  /** Whether computer `hostId`'s core (default this one) has `capability` (its `server.info`), e.g.
   * `"memory.off.v1"`. `"project.setup.v1"` is false for any copy but the worktree menu's, which alone may run it. */
  export function coreCan(capability: string, hostId?: string): boolean;
  /** Context Bridge: whether Ask agent is offered for a workspace (this computer's core can, the workspace is local). */
  export function contextBridgeAvailable(workspaceId: string): boolean;
  /** Ask an agent about `source` (`{kind: "file" | "editor" | "diff" | "terminal", ...}`): the window opens the
   * Context Bridge dialog on it. Nothing is sent. */
  export function askAgent(workspaceId: string, source: Record<string, unknown>): void;
  /** Ask about a file: this window's unsaved draft of it when there is one, else the file on disk. */
  export function askAgentAboutFile(workspaceId: string, path: string): void;
  /** The Context Bridge menu's Ask agent: its terminal selection becomes what the dialog asks about. */
  export function contextAsk(): void;
  /** Prepares the window's capture with `instruction`: `{packet, agents}`, or the core's refusal. Takes no lease. */
  export function contextPreview(instruction: string): Promise<{ packet: Record<string, unknown>; agents: Record<string, unknown>[] }>;
  /** Sends the window's capture to the agent `targetSessionId`, once per capture (a second call is refused), never
   * retried; resolves when the core confirms delivery. `preview` is what the screen showed. */
  export function contextSend(instruction: string, digest: string, targetSessionId: string, preview: unknown): Promise<null>;
  /** Goes to agent `sessionId`'s tab; false when it is gone. */
  /** The terminal-decisions dialog's click on card `cardId` of terminal tab `tab`: `click` is `{action, suggestionId?, agent?, model?, effort?, worktree?}`. Answers `{outcome, reason, results}` from the core, put on the terminal's own connection (a refusal when this window does not hold its input). */
  export function suggestionAct(tab: string, cardId: string, click: Record<string, unknown>): Promise<{ outcome: string; reason?: string; results?: unknown[] }>;
  /** The terminal-decisions dialog's click on what a bot's session `tab` holds: `click` is `{action, messageId?, postId?, text?}`. Answers `{outcome, reason, count}` from the core, as `suggestionAct`; a stopped bot's posts need no input lease. */
  export function inboundAct(tab: string, click: Record<string, unknown>): Promise<{ outcome: string; reason?: string; count?: number }>;
  /** The terminal-suggestions chip's press: opens the decisions dialog of terminal tab `tab` (the `terminal-decisions` screen) while anything waits. */
  export function suggestionsOpen(tab: string): void;
  export function contextOpenAgent(sessionId: string): boolean;
  /** Settings' "Empty workspace opens": the pane a new workspace starts with (`""` for none), null until the core
   * has sent its settings. */
  export function emptyWorkspaceAgent(): string | null;
  /** The worktree setup command of the project whose repository is `path` on `hostId`: `{command, forAgents}`, null
   * when it has none. */
  export function worktreeSetup(hostId: string, path: string): { command: string; forAgents: boolean } | null;
  /** The window's last request for a project's worktree menu (leader W, New workspace, `worktree.remove`), null once
   * taken: the menu of `projectKey` (`host:repoPath`) opens, on its create form with `create`, or asks before removing
   * `remove`. */
  export function worktreeMenuRequest(): {
    projectKey: string;
    nonce: number;
    remove?: { path: string; branch?: string };
    create?: boolean;
  } | null;
  /** The worktree menu took the window's request. */
  export function takeWorktreeRequest(): void;
  /** The instant a test holds the screens' clock at (ms since the epoch), else null. */
  export function heldClock(): number | null;
  /** `shortcutFor(event, scope)` for a screen's own scope (`"directory"`): the command the key event presses. */
  export function shortcutFor(
    event: { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean },
    scope: string,
  ): { id: string; scope: string } | null;
  /** An in-flow screen says one of its own fields has the keyboard (true) or let it go (false): while it holds it,
   * the window types into it and does not move the keyboard to a terminal. */
  export function holdKeyboard(held: boolean): void;
  /** The window asks this in-flow copy to take the keyboard (F6, or Tab out of the part before it), else null. */
  export function focusRequest(): { serial: number; edge: "first" | "last" | "restore" } | null;
  /** This copy took the keyboard the request `serial` asked it to take. */
  export function focusDone(serial: number): void;
  /** The keyboard leaves this in-flow copy for the next or previous part of the window, or for the focused pane. */
  export function leaveKeyboard(dir: "next" | "prev" | "pane"): void;
  /** Whether this copy's opening is the modal screen on top (true with no window attached). */
  export function isTopModal(): boolean;
  /** While tests probe, the screen's focus: `{ active, order, describes }` (`Perch::focus_report`). */
  export function reportFocus(report: { active: string | null; order: string[]; describes: number }): void;
  /** Whether the screen `id` sits in a region of the window (a sidebar) rather than over all of it. */
  export function inRegion(id: string): boolean;
  /** `useZoom`: the terminals' zoom factor (1 is 100%). */
  export function zoom(): number;
  /** `useBrowserPages`: the drawer's browser pages of a workspace, the one shown and its browser tab count. */
  export function browserPages(workspaceId: string): {
    pages: { id: string; url: string; title?: string; icon?: string }[];
    shownId: string | null;
    tabCount: number;
  };
  /** The Projects whose agents may use local pages until Perch quits, for Settings; the command
   * `browser.endLocalAccess` with an `id` ends one. */
  export function localAccess(): { id: string; name: string }[];
  /** A tab drag in flight, for the tab strip to slide its tabs as the web's does (`slideDrag.ts`): the dragged
   * tab, whether the pointer is over the strip, and each tab's offset along it (`slideOffsets`); null when no tab
   * is dragged. */
  export function tabSlide(): { id: string; overStrip: boolean; offsets: { id: string; px: number }[] } | null;
  /** The pointer the window last forwarded for a press a mod follows (`run("pointer.follow", {token, x, y})`):
   * `seq` counts the forwards, `phase` is `move` while the press lasts, then `up` where it was let go or `cancel`
   * (Escape, the window losing focus, a lost release). Null before any; the last one stays after it ends. */
  export function pointerFollow(): { token: string; seq: number; phase: "move" | "up" | "cancel"; x: number; y: number } | null;
  /** `usePaneLook`. */
  export function paneLook(): PaneLook;
  /** The core's settings as it last sent them (`PerchSettings` in `@perch/sdk`), null until it has. */
  export function settings(): Record<string, unknown> | null;
  /** This computer's storage scan as the core last broadcast it (`storage.state`, `StorageState` in `@perch/sdk`), null
   * before the first. */
  export function storageScan(): Record<string, unknown> | null;
  /** A change to the core: `settings.update` with its `patch` (only the fields that change), `hosts.upsert` with a
   * `host`, `hosts.delete` with an `id`, `browser.history.clear`, `storage.scan`, `storage.cancel`, `storage.clean` with
   * `ids` (of the latest scan). Throws when the arguments are not what the core takes. The core answers with its
   * broadcast, which `settings()`, `hostEntries()` and `storageScan()` then show. */
  export function send(kind: string, args: Record<string, unknown>): void;
  /** Settings > SSH hosts: the configured computers and each one's connection by id. */
  export function hostEntries(): { hosts: Record<string, unknown>[]; hostStates: Record<string, { state: string; error?: string }> };
  /** Settings > Keyboard: every command with its key, grouped as the web groups them, and whether any key is changed
   * from its default. */
  export function keyboard(): {
    groups: { id: string; title: string; rows: { id: string; description: string; keys: string; edited: boolean }[] }[];
    hasOverrides: boolean;
  };
  /** What recording `event` (the DOM keydown's `key`, `metaKey`, `ctrlKey`, `altKey`, `shiftKey`) gives command `id`:
   * null for a modifier alone; `{kind: "error", text}`; or `{kind: "saved", note?, keybindings}`, the choices to save
   * with `send("settings.update", {patch: {keybindings}})`. */
  export function recordKey(
    id: string,
    event: { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean },
  ): { kind: "error"; text: string } | { kind: "saved"; note?: string; keybindings: Record<string, string> } | null;
  /** `usePlanUsage`: plan usage as the core last answered `usage.get` (`run("usage.get")` asks), with the last
   * `usage.redeemResult`; `{ usage: [], updatedAt: 0, spend: null, redeemResult: null }` until it answers. */
  export function planUsage(): {
    usage: Record<string, unknown>[];
    updatedAt: number;
    spend: Record<string, unknown> | null;
    redeemResult: Record<string, unknown> | null;
  };
  /** The window's logical size (`window.innerWidth`/`innerHeight`); null before a window has drawn the mod. A resize
   * re-renders the mod. */
  export function viewport(): { width: number; height: number } | null;
  /** A host's agents (default `local`), by id and display name, to tell them apart and draw their icons. */
  export function providers(hostId?: string): { id: string; name: string }[];
  /** `startSession`: starts `agent` in `cwd` on `hostId` (no `cwd`: a Quickchat). Rejects with why not. */
  export function startSession(hostId: string, cwd: string | undefined, agent: string): Promise<true>;
  /** `runCommand`: runs a command as its key would. Rejects with why it could not. */
  export function run(id: string, args?: Record<string, unknown>): Promise<true>;
}
