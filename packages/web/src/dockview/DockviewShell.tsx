import { createContext, useContext, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { currentMods, subscribeMods } from "../mods";
import { ModView } from "../components/ModView";
import {
  DockviewDefaultTab,
  DockviewReact,
  positionToDirection,
  themeAbyss,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelHeaderProps,
  type IDockviewPanelProps,
} from "dockview-react";
import "dockview-react/dist/styles/dockview.css";
import "./paneSplit.css";
import { AgentPane } from "../views/AgentPane";
import { TerminalView } from "../views/Terminal";
import { usePerchStore } from "../store";
import { useFileTabs } from "../fileTabs";
import { closeWorkspaceTerminal, listWorkspaceTerminals, terminalErrorCode } from "../workspaceTerminals";
import { newId } from "../ids";
import { forgetTerminal } from "../terminalKeeper";
import { shellTerminalKey } from "../views/PersistentTerminal";
import {
  createDockviewController,
  getDockviewController,
  panelKind,
  registerDockviewController,
  sessionChatPanelSessionId,
} from "./dockviewController";
import { PaneContextMenu } from "../components/PaneContextMenu";
import { SessionSplitPopover } from "./SessionSplitPopover";
import { isSessionDrag, readSessionDragId } from "./sessionDrag";
import { usePaneLabelsEnabled } from "../paneLabels";
import { StockRoute, StockView } from "../components/mod-root";
import type { DockActionsProps, DockTabProps } from "@perch/sdk";
// A docked group's tab and its end buttons are stock screens (`stock:dock-tab`, `stock:dock-actions`) or the person's
// copies; the strip, drag and drop, and what each action does stay dockview's and this file's.
import DockTab from "../stock-ui/dock-tab/main";
import DockActions from "../stock-ui/dock-actions/main";
import { focusMainResponder } from "../browserNative";

/** Info needed to render `<PaneContextMenu>` for a right-clicked tab. Module
 * state (not React state) because `PaneTab` is a stable module-level
 * function passed to dockview-react as `defaultTabComponent` — dockview
 * renders it outside `DockviewShell`'s own tree, so it can't reach a
 * `useState` setter via props/context without prop-drilling through
 * dockview's own component config (which doesn't support extra params for
 * the *default* tab component). Mirrors the `dockviewController.ts`
 * register/get pattern already used to bridge `keybinds.ts` into this
 * module-level-singleton shell. */
let openPaneContextMenu: ((panelId: string, title: string, x: number, y: number) => void) | null = null;

/** One pane needs no header: the top row's tab already names it. Splits show
 * every group's header so panes can be told apart, moved and closed. */
function syncPaneHeaders(api: DockviewApi): void {
  const single = api.groups.length === 1 && api.groups[0]!.panels.length <= 1;
  for (const group of api.groups) {
    if (group.header.hidden !== single) group.header.hidden = single;
  }
}

/** Same bridge pattern as `openPaneContextMenu` above, for the "split with
 * another session" picker (`SessionSplitPopover.tsx`) opened from
 * `PaneGroupHeaderActions`'s new button — that component is also rendered by
 * dockview outside `DockviewShell`'s own tree. */
let openSessionSplitPopover: ((referencePanelId: string, x: number, y: number) => void) | null = null;

/** Custom tab renderer applied to every dockview panel (chat + terminals),
 * layering a right-click context menu on top of the stock `DockviewDefaultTab`
 * look (drag handle, active styling, built-in close button, etc.). Also
 * renders the Wave 2 item 12 "active agent" badge on the "chat" panel's tab
 * (e.g. "Chat · claude") when the pane-labels setting is enabled — dockview's
 * own `Tab` wrapper element (which owns click/drag/context-menu handling)
 * wraps whatever this component renders as a plain child, and `.dv-default-
 * tab`'s CSS is a *descendant* selector (`.dv-tab .dv-default-tab`, not a
 * direct-child one), so nesting `DockviewDefaultTab` one level deeper inside
 * our own wrapper div is visually and behaviorally transparent. */
function PaneTab(props: IDockviewPanelHeaderProps) {
  const paneLabelsEnabled = usePaneLabelsEnabled();
  const agent = usePerchStore((s) => {
    const sessionId = typeof props.params?.sessionId === "string" ? props.params.sessionId : s.sessionId;
    if (!sessionId) return "claude";
    const session = s.sessions.find((candidate) => candidate.id === sessionId);
    return session?.currentProviderId ?? s.cliAgentBySession[sessionId] ?? session?.cliProviderId ?? "claude";
  });
  const [title, setTitle] = useState(props.api.title ?? "");
  useEffect(() => {
    setTitle(props.api.title ?? "");
    const disposable = props.api.onDidTitleChange((event) => setTitle(event.title));
    return () => disposable.dispose();
  }, [props.api]);
  const id = props.api.id;
  const tab: DockTabProps = {
    id,
    title,
    agent: id === "chat" && paneLabelsEnabled ? agent : null,
    // The engine's own title and close (drag, active state and middle-click are dockview's).
    defaultTab: <DockviewDefaultTab {...props} closeActionOverride={() => getDockviewController()?.closePanel(id)} />,
    onClose: () => getDockviewController()?.closePanel(id),
    onMenu: (x: number, y: number) => openPaneContextMenu?.(id, props.api.title ?? "", x, y),
  };
  return <StockRoute name="dock-tab" props={tab} stock={DockTab} />;
}

const PrimaryHidden = createContext(false);

function ChatPanel() {
  // Tiled tabs each have a stable, session-bound AgentPane in SplitCanvas.
  // Never attach a second xterm to the same PTY in the hidden Dockview.
  const hidden = useContext(PrimaryHidden);
  return hidden ? null : <AgentPane />;
}

/** Renders a split-pane chat bound to a specific session (added via
 * `DockviewController.addSessionChatPanel` — the "Split with session" picker
 * or drag-and-drop, both below). `params.sessionId` is set at `addPanel`
 * time and round-trips through dockview's own layout persistence
 * (`toJSON`/`fromJSON`), so a restored layout reconstructs this with the
 * same binding automatically — no bespoke persistence code needed here.
 * The wrapper div carries the `session-pane-<id>` testid the task asked for;
 * `display: contents` keeps it out of the box tree entirely so it doesn't
 * disturb `AgentPane`'s `.chat` height/flex model (see that file's own CSS
 * comment on its `.dv-react-part` parent contract). */
function SessionChatPanel(props: IDockviewPanelProps) {
  const sessionId = typeof props.params?.sessionId === "string" ? (props.params.sessionId as string) : undefined;
  if (!sessionId) {
    // Malformed/legacy params (shouldn't happen via addSessionChatPanel, but
    // a hand-edited or future-incompatible persisted layout could produce
    // one) — degrade instead of crashing.
    return <div className="inactive-session-pane">Session pane is missing its session id.</div>;
  }
  return (
    <div data-testid={`session-pane-${sessionId}`} style={{ display: "contents" }}>
      <AgentPane sessionId={sessionId} />
    </div>
  );
}

function TerminalPanel(props: IDockviewPanelProps) {
  const [active, setActive] = useState(props.api.isVisible);
  const [ownerSessionId] = useState(() => usePerchStore.getState().sessionId ?? undefined);

  useEffect(() => {
    setActive(props.api.isVisible);
    const disposable = props.api.onDidVisibilityChange((e) => setActive(e.isVisible));
    return () => disposable.dispose();
  }, [props.api]);

  const paneId = typeof props.params?.shellPaneId === "string" ? props.params.shellPaneId : props.api.id;
  return <TerminalView active={active} paneId={paneId} sessionId={ownerSessionId} layoutPanelId={props.api.id}
    onPaneChange={(shellPaneId) => props.api.updateParameters({ shellPaneId })} />;
}

/** Files open as top-row tabs now (`fileTabs.ts`); this panel only keeps
 * layouts saved with a file pane restorable, as that file's editor. */
function FilesPanel(props: IDockviewPanelProps) {
  const workspaceId = typeof props.params?.workspaceId === "string"
    ? props.params.workspaceId
    : undefined;
  if (!workspaceId) {
    return <div className="inactive-session-pane">File pane is missing its workspace id.</div>;
  }
  const initialPath = typeof props.params?.path === "string" ? props.params.path : undefined;
  return (
    <StockView name="files" props={{ layout: "editor", workspaceId, initialPath }} instance={`files-dock:${props.api.id}`} placeholder={<div className="terminal__notice" role="status">Loading file…</div>} />
  );
}

/** Git now lives in the right drawer (App.tsx); this panel only keeps
 * layouts saved before that move restorable. Git data is keyed by the
 * durable workspace id carried in Dockview params, so a restored mixed layout
 * cannot accidentally display another project's branch or comments. */
function GitReviewPanel(props: IDockviewPanelProps) {
  const workspaceId = typeof props.params?.workspaceId === "string"
    ? props.params.workspaceId
    : undefined;
  if (!workspaceId) {
    return <div className="inactive-session-pane">Git pane is missing its workspace id.</div>;
  }
  return <StockView name="review" props={{ workspaceId }} instance={`review-dock:${props.api.id}`} placeholder={<div className="terminal__notice" role="status">Loading review…</div>} />;
}

/** A mod's docked view. Looks the mod up on every change, so a mod that was turned off or removed
 * stops showing at once (and a restored layout never runs a mod that is off). */
function ModPanel(props: IDockviewPanelProps) {
  const mods = useSyncExternalStore(subscribeMods, currentMods);
  const mod = mods?.mods.find((candidate) => candidate.id === (props.params as { modId?: string } | undefined)?.modId);
  if (!mod?.enabled || mod.error) return <div className="inactive-session-pane">{mods ? "This mod is off or gone." : "Loading…"}</div>;
  return <ModView mod={mod} instance={`dock:${props.api.id}`} />;
}

const components = {
  chat: ChatPanel,
  terminal: TerminalPanel,
  sessionChat: SessionChatPanel,
  files: FilesPanel,
  gitReview: GitReviewPanel,
  modPanel: ModPanel,
};

/** Group-header "+" action (Bug 3): dockview applies `rightHeaderActionsComponent`
 * to every group uniformly, so this self-filters to only render for a group
 * that actually holds a terminal panel (never the "chat" group — there's only
 * ever one chat panel and it must never gain a sibling tab this way). Clicking
 * it adds a new terminal as a TAB within this same group (`direction: "within"`)
 * rather than a new split panel, so repeated use of "Open terminal" -> "+"
 * grows one group's tab bar instead of stacking panels across the layout.
 *
 * The sibling "⋯" button next to it (`data-testid="pane-group-menu"`) is the
 * *discoverability* fix for split/zoom/rename/close: before this, the only
 * way to reach `PaneContextMenu` was a right-click on a tab, or memorizing
 * the `Ctrl+Space` leader chord — the chat group (a brand-new session's
 * *only* pane) had no visible affordance suggesting panes can be split at
 * all. This button renders in every group, including chat's, and opens the
 * exact same context menu the right-click already does, anchored under the
 * button instead of at a cursor position. */
function PaneGroupHeaderActions({ panels, activePanel }: IDockviewHeaderActionsProps) {
  // Classified by `component`, not "any panel whose id isn't chat" — a
  // session-chat panel's id is `session-chat-<sessionId>` (definitely not
  // "chat"), so the old id-based check would have wrongly treated a
  // session-chat group as a terminal group and offered "Add terminal"
  // there too (which would then add a TERMINAL tab into someone's session
  // chat group). See dockviewController.ts's `panelKind`.
  const terminalPanel = panels.find((p) => panelKind(p) === "terminal");
  const actions: DockActionsProps = {
    onAddTerminal: terminalPanel ? () => getDockviewController()?.addTerminalTabInGroup(terminalPanel.id) : null,
    onSplitSession: activePanel ? (x: number, y: number) => openSessionSplitPopover?.(activePanel.id, x, y) : null,
    onMenu: activePanel ? (x: number, y: number) => openPaneContextMenu?.(activePanel.id, activePanel.title ?? "", x, y) : null,
  };
  return <StockRoute name="dock-actions" props={actions} stock={DockActions} />;
}

const LAYOUT_SAVE_DEBOUNCE_MS = 500;

/** Blank/no-saved-layout/corrupt-JSON fallback: single Chat panel, matching
 * the shell's pre-Phase-3 default.
 *
 * `handleReady` already seeds this exact single-panel layout on mount, and
 * every brand-new session's first `session.layout` reply is `layout: null`
 * (nothing saved yet) — a very common case. If the live layout already IS
 * the default, skip the clear()+addPanel() churn: `clear()` disposes and
 * `addPanel()` re-creates the panel's component instance, which would
 * needlessly unmount/remount `AgentPane` (discarding in-progress local state
 * such as unsent typed text) purely to reproduce the layout that's already
 * showing. */
function applyDefaultLayout(api: DockviewApi) {
  const panels = api.panels;
  if (panels.length === 1 && panels[0]?.id === "chat") return;
  api.clear();
  api.addPanel({ id: "chat", component: "chat", title: "Chat" });
}

/** A closed terminal pane's shell ends with it; only switching sessions keeps
 * a pane's shell running out of view. */
/** Ends the shell a closing pane shows, on the host its session runs on; resolves whether the panel may go. A close
 * that fails or whose outcome is unknown keeps the panel and its shell visible. */
async function endPaneShell(paneId: string): Promise<boolean> {
  const { sessionId, sessions } = usePerchStore.getState();
  if (!sessionId) return true;
  const hostId = sessions.find((session) => session.id === sessionId)?.hostId ?? "local";
  try {
    const row = (await listWorkspaceTerminals(sessionId, hostId)).find((candidate) => candidate.paneId === paneId);
    if (row) await closeWorkspaceTerminal(sessionId, row.id, { hostId, expectedIncarnation: row.runtimeIncarnation });
  } catch (error) {
    // Shown, never retried: the pane stays and closing it again reads the shell's state first.
    const unknown = terminalErrorCode(error) === "remote_outcome_unknown";
    const id = `shell-close:${sessionId}:${paneId}`;
    usePerchStore.setState((state) => ({ toasts: [...state.toasts.filter((toast) => toast.sessionId !== id), {
      id: newId(), sessionId: id, kind: "usage" as const, level: unknown ? "warning" as const : "error" as const, timeout: 60_000,
      title: unknown ? "Closing the shell was not confirmed" : "The shell was not closed",
      body: unknown
        ? "It may still be running, so its pane stays open. Close it again once the host is back."
        : `${(error as Error).message}. Its pane stays open.`,
    }] }));
    return false;
  }
  forgetTerminal(shellTerminalKey(sessionId, paneId));
  return true;
}

export function DockviewShell({ primaryHidden = false }: { primaryHidden?: boolean }) {
  const apiRef = useRef<DockviewApi | null>(null);
  const [readyApi, setReadyApi] = useState<DockviewApi | null>(null);
  const [appliedSessionId, setAppliedSessionId] = useState<string | null>(null);
  const activeFile = useFileTabs((s) => s.active);
  const settingsOpen = usePerchStore((s) => s.settingsOpen);
  const sessionId = usePerchStore((s) => s.sessionId);
  const sessions = usePerchStore((s) => s.sessions);
  const sessionLayouts = usePerchStore((s) => s.sessionLayouts);
  const fetchSessionLayout = usePerchStore((s) => s.fetchSessionLayout);
  const saveSessionLayout = usePerchStore((s) => s.saveSessionLayout);

  // Phase 5: right-click context menu state for the currently-targeted tab
  // (null when no menu is open). Populated via the module-level
  // `openPaneContextMenu` bridge set below so `PaneTab` (rendered by
  // dockview outside this component's own tree) can reach this state.
  const [contextMenu, setContextMenu] = useState<{ panelId: string; title: string; x: number; y: number } | null>(
    null,
  );

  // "Split with another session" picker state — which group's header button
  // opened it (`referencePanelId`, so the pick/drag target lands there) and
  // where to anchor it. Same module-level-bridge pattern as `contextMenu`
  // above, since `PaneGroupHeaderActions` also renders outside this tree.
  const [sessionSplit, setSessionSplit] = useState<{ referencePanelId: string; x: number; y: number } | null>(null);

  // Unregister the dockview controller (Phase 4 keybindings) on unmount so
  // a stale controller pointing at a disposed api never lingers. Also wires
  // (and tears down) the Phase 5 pane-context-menu bridge and the
  // session-split-popover bridge.
  useEffect(() => {
    openPaneContextMenu = (panelId, title, x, y) => setContextMenu({ panelId, title, x, y });
    openSessionSplitPopover = (referencePanelId, x, y) => setSessionSplit({ referencePanelId, x, y });
    return () => {
      registerDockviewController(null);
      openPaneContextMenu = null;
      openSessionSplitPopover = null;
    };
  }, []);

  // Which session's layout is currently materialized in the live dockview
  // instance, for the *current activation* (reset to null every time
  // sessionId changes, even if we've visited this same session before — see
  // the fetch effect below for why re-visits must not reuse a stale cache
  // hit). Lets the onDidLayoutChange listener know who to save against, and
  // lets the apply effect know it's already handled this activation.
  const appliedSessionIdRef = useRef<string | null>(null);
  // Guards onDidLayoutChange from persisting a layout WE are in the middle of
  // programmatically restoring (fromJSON/clear/addPanel all fire the event).
  const restoringRef = useRef(false);
  // Debounced-save bookkeeping. A pending save always records which session
  // it belongs to (captured at the time of the layout-change event, not at
  // timer-fire time) and the snapshot to send, so a fast session switch can
  // flush it immediately instead of silently dropping the edit.
  const pendingSaveRef = useRef<{ sessionId: string; snapshot: unknown } | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedPanelIdsRef = useRef("");

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current != null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (pending) {
      pendingSaveRef.current = null;
      saveSessionLayout(pending.sessionId, pending.snapshot);
    }
  }, [saveSessionLayout]);

  useEffect(() => {
    window.addEventListener("pagehide", flushPendingSave);
    window.addEventListener("beforeunload", flushPendingSave);
    return () => {
      window.removeEventListener("pagehide", flushPendingSave);
      window.removeEventListener("beforeunload", flushPendingSave);
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleReady = useCallback(
    (event: DockviewReadyEvent) => {
      apiRef.current = event.api;
      // A fast layout reply can precede Dockview's onReady callback. Ref
      // assignment alone would never rerun the restore effect in that case.
      setReadyApi(event.api);
      // Default panel so the shell never renders empty while the first
      // session.layout round-trip is in flight.
      event.api.addPanel({ id: "chat", component: "chat", title: "Chat" });
      syncPaneHeaders(event.api);

      // Phase 4: expose this dockview instance to keybinds.ts (leader,x/v/-/z)
      // via the module-level controller — see dockviewController.ts for why.
      registerDockviewController(createDockviewController(event.api, endPaneShell));

      event.api.onDidLayoutChange(() => {
        syncPaneHeaders(event.api);
        if (restoringRef.current) return;
        const activeId = appliedSessionIdRef.current;
        if (!activeId) return;
        const snapshot = event.api.toJSON();
        pendingSaveRef.current = { sessionId: activeId, snapshot };
        const panelIds = Object.keys(snapshot.panels).sort().join("\0");
        // Opening/closing a pane is already a completed user action. Save it
        // immediately; only frequent layout/resize updates need debouncing.
        if (panelIds !== savedPanelIdsRef.current) {
          savedPanelIdsRef.current = panelIds;
          flushPendingSave();
          return;
        }
        if (saveTimerRef.current != null) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(flushPendingSave, LAYOUT_SAVE_DEBOUNCE_MS);
      });

      // Drag-and-drop a session (from `SessionSplitPopover.tsx`'s picker
      // list) onto any edge/centre of any group, splitting/tabbing it in as
      // that session's own chat panel — dockview's OWN native drop-target
      // overlay (the same highlight a terminal-tab drag already shows) does
      // all the hover/zone-detection work; we only opt our custom drag
      // payload into it (`onUnhandledDragOver`, which by default rejects any
      // drag that isn't dockview's own internal panel-move data) and read the
      // payload back out once dockview reports it as "unhandled" (`onDidDrop`
      // fires only for drags dockview itself didn't know how to process —
      // exactly external drags like this one). See `sessionDrag.ts`'s header
      // comment for the full mechanism.
      event.api.onUnhandledDragOver((e) => {
        if (e.nativeEvent instanceof DragEvent && isSessionDrag(e.nativeEvent.dataTransfer)) {
          e.accept();
        }
      });
      event.api.onDidDrop((e) => {
        if (!(e.nativeEvent instanceof DragEvent)) return;
        const draggedSessionId = readSessionDragId(e.nativeEvent.dataTransfer);
        if (!draggedSessionId) return; // not our drag — nothing to do
        const referencePanelId = e.panel?.id ?? e.group?.activePanel?.id ?? "chat";
        const direction = positionToDirection(e.position);
        const title = usePerchStore.getState().sessions.find((s) => s.id === draggedSessionId)?.title ?? "Session";
        getDockviewController()?.addSessionChatPanel(draggedSessionId, title, referencePanelId, direction);
      });
    },
    [flushPendingSave],
  );

  // On every session switch: flush any pending save for the session being
  // left, mark this activation as "not yet applied", and — critically —
  // synchronously invalidate any cache entry left over from a *previous*
  // activation of this same session before asking the server for a fresh
  // one. Re-visiting a session (A -> B -> A) would otherwise find A's old
  // cache entry (fetched before this test's edits were saved) still
  // present, apply it immediately as a "flash", and later ignore the real
  // reply because the effect below only re-applies once per activation.
  // Worse, that flash is a *real* dockview mutation (clear+addPanel), which
  // can itself trigger onDidLayoutChange asynchronously and queue a save
  // that then overwrites the correct persisted layout once flushed. The
  // invalidation below is done via getState()/setState() rather than the
  // `sessionLayouts` value from the hook, so the apply effect (which also
  // reads via getState()) sees it has been cleared within this same commit
  // — plain `useState`/store-subscription values from this render's closure
  // would still show the stale entry until a subsequent render.
  useEffect(() => {
    if (!sessionId) return;
    flushPendingSave();
    appliedSessionIdRef.current = null;
    setAppliedSessionId(null);
    usePerchStore.setState((state) => {
      if (!(sessionId in state.sessionLayouts)) return state;
      const next = { ...state.sessionLayouts };
      delete next[sessionId];
      return { sessionLayouts: next };
    });
    fetchSessionLayout(sessionId);
  }, [sessionId, fetchSessionLayout, flushPendingSave]);

  // Apply the layout once the server's reply for the *current* activation
  // has landed (a session switch can happen well before the round-trip
  // resolves). Reads the live store state directly rather than the
  // `sessionLayouts` value captured by this render's hook subscription, so
  // it reliably observes the invalidation performed by the effect above
  // within the same commit (see comment there).
  useEffect(() => {
    const api = readyApi;
    if (!api || !sessionId) return;
    if (appliedSessionIdRef.current === sessionId) return; // already applied this activation

    const current = usePerchStore.getState().sessionLayouts;
    if (!(sessionId in current)) return; // reply hasn't arrived yet (or was just invalidated)
    const layout = current[sessionId];

    restoringRef.current = true;
    try {
      if (layout) {
        // Stable Dockview pane IDs reattach to server-owned shells. Restoring
        // a layout or changing viewport releases views without closing shells.
        api.fromJSON(layout as Parameters<DockviewApi["fromJSON"]>[0]);
      } else {
        applyDefaultLayout(api);
      }
    } catch {
      // Corrupt/incompatible JSON (e.g. saved by a different dockview
      // version) — fall back to the default layout instead of crashing.
      applyDefaultLayout(api);
    } finally {
      restoringRef.current = false;
      syncPaneHeaders(api);
      appliedSessionIdRef.current = sessionId;
      setAppliedSessionId(sessionId);
      savedPanelIdsRef.current = Object.keys(api.toJSON().panels).sort().join("\0");
    }
    // sessionLayouts is intentionally in the dependency array (to re-run
    // this effect when a new reply arrives) even though the value used
    // inside is read fresh via getState().
  }, [sessionId, sessionLayouts, readyApi]);

  // Dockview activation selects a panel, but does not focus its input. Wait
  // for this session's restored layout and any asynchronously mounted xterm.
  useEffect(() => {
    if (primaryHidden || !readyApi || !sessionId || appliedSessionId !== sessionId || activeFile || settingsOpen) return;
    let frame = 0;
    let observer: MutationObserver | undefined;
    const focusPanel = () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      const element = readyApi.activePanel?.view.content.element;
      if (!element) return;
      const focus = () => {
        frame = requestAnimationFrame(() => {
          const input = element.querySelector<HTMLTextAreaElement>(".xterm-helper-textarea, textarea");
          if (!input || !input.isConnected) return;
          input.focus({ preventScroll: true });
          focusMainResponder(input);
          observer?.disconnect();
        });
      };
      observer = new MutationObserver(() => { cancelAnimationFrame(frame); focus(); });
      observer.observe(element, { childList: true, subtree: true });
      focus();
    };
    focusPanel();
    const changed = readyApi.onDidActivePanelChange(focusPanel);
    return () => { changed.dispose(); cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [readyApi, sessionId, appliedSessionId, activeFile, settingsOpen, primaryHidden]);

  return (
    <>
      <PrimaryHidden.Provider value={primaryHidden}>
      <DockviewReact
        className="dockview-theme-perch"
        theme={themeAbyss}
        components={components}
        defaultTabComponent={PaneTab}
        rightHeaderActionsComponent={PaneGroupHeaderActions}
        onReady={handleReady}
      />
      </PrimaryHidden.Provider>
      {contextMenu &&
        (() => {
          const controller = getDockviewController();
          if (!controller) return null;
          return (
            <PaneContextMenu
              panelId={contextMenu.panelId}
              title={contextMenu.title}
              x={contextMenu.x}
              y={contextMenu.y}
              controller={controller}
              sessionId={apiRef.current ? referencePanelSessionId(apiRef.current, contextMenu.panelId, sessionId) : undefined}
              onSplitSession={() => setSessionSplit({ referencePanelId: contextMenu.panelId, x: contextMenu.x, y: contextMenu.y })}
              onClose={() => setContextMenu(null)}
            />
          );
        })()}
      {sessionSplit &&
        (() => {
          const controller = getDockviewController();
          const api = apiRef.current;
          if (!controller || !api) return null;
          // Exclude whichever session the triggering group is already
          // showing — splitting a pane with the very session it's already
          // bound to would just be a same-session duplicate.
          const excludeId = referencePanelSessionId(api, sessionSplit.referencePanelId, sessionId);
          const candidates = sessions.filter((s) => s.id !== excludeId);
          return (
            <SessionSplitPopover
              sessions={candidates}
              openSessionIds={controller.openSessionChatIds()}
              x={sessionSplit.x}
              y={sessionSplit.y}
              onPick={(pickedSessionId, title) =>
                controller.addSessionChatPanel(pickedSessionId, title, sessionSplit.referencePanelId, "right")
              }
              onClose={() => setSessionSplit(null)}
            />
          );
        })()}
    </>
  );
}

/** Which session (if any) `referencePanelId` is currently showing — "chat"
 * (the one permanent panel) shows `activeSessionId`; a `sessionChat` panel
 * shows whatever session id is in its own params. Used only to keep the
 * split-session picker from offering "split this pane with the session it's
 * already showing". */
function referencePanelSessionId(api: DockviewApi, referencePanelId: string, activeSessionId: string | null): string | undefined {
  if (referencePanelId === "chat") return activeSessionId ?? undefined;
  const panel = api.panels.find((p) => p.id === referencePanelId);
  return panel ? sessionChatPanelSessionId(panel) : undefined;
}
