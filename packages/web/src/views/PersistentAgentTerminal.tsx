import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AgentLifecycleStatus } from "@perch/shared";
import { dismissBot } from "../closeGuard";
import { isBotLead, usePerchStore } from "../store";
import { socket } from "../ws";
import { agentHostLost, openAgentTerminal, readAgentLifecycle, sizedByOtherDevice, takeBackAllSizes } from "../agentTerminals";
import { createPerchTerminal, onTerminalInput, type PerchTerminal } from "../xtermSetup";
import { useTerminalSearch } from "../terminalSearch";
import { TerminalSearchBar } from "../components/TerminalSearchBar";
import { attachClipboardImagePaste } from "../clipboardImagePaste";
import { attachAgentFileDrop, type FileDropNotice } from "../agentFileDrop";
import { BorrowTerminals, KeptTerminal, forgetTerminal, showTerminal } from "../terminalKeeper";
import { MobileKeyBar } from "../components/MobileKeyBar";
import { isTouchPhone, useIsMobileWidth } from "../responsive";
import { StockRoute } from "../components/mod-root";
import type { AgentControlProps } from "@perch/sdk";
// The chip, the error line and the exited/sleeping banner are the stock screen `stock:agent-control` (or the person's
// copy); the lease, starting and closing stay this file's.
import AgentControl from "../stock-ui/agent-control/main";
import { PhoneSizeNotice } from "../components/PhoneSizeNotice";
import { TerminalSuggestions } from "./nativeChat/TerminalSuggestions";

/** The PTY's size, in-band in its output (`terminal::pty_size_marker`). */
const SIZE_MARKER = /\x1b\[8;(\d+);(\d+)t/g;

interface ViewState {
  terminalId: string | null;
  status: AgentLifecycleStatus | null;
  controlling: boolean;
  /** This view holds the PTY's size. */
  resizing: boolean;
  writable: boolean;
  shared: boolean;
  pending: boolean;
  error: string | null;
  exitCode: number | null;
  /** The remote host went away since this view attached: it is read-only until the agent's state is read again. */
  stale: boolean;
  /** What that read found, when it is not a plain reattach. */
  notice: string | null;
  /** A different process now runs the agent: its incarnation, attached only on a person's click. */
  changed: string | null;
}
const OPENING: ViewState = { terminalId: null, status: null, controlling: false, resizing: false, writable: false, shared: false, pending: false, error: null, exitCode: null, stale: false, notice: null, changed: null };

/** Where a view's agent runs: its host, and the process a reattach expects. */
interface AgentTarget { hostId: string; expectedIncarnation?: string }

/** One agent terminal and its connection, kept across unmounts
 * (`terminalKeeper.ts`). */
class AgentView extends KeptTerminal<ViewState> {
  readonly created: PerchTerminal;
  /** The terminal id while this view may type into it. */
  inputId: string | null = null;
  private binding: ReturnType<typeof openAgentTerminal>;
  private stop: () => void;

  constructor(private readonly sessionId: string, private readonly agent: string, container: HTMLElement, target: AgentTarget) {
    super(OPENING, container);
    const remote = target.hostId !== "local";
    let attachedId: string | null = null;
    let replayDone = false;
    let ownsInput = false;
    let ownsResize = false;
    let sharedInput = false;
    let ready = false;
    let claimingResize = false;
    let exited = false;
    let initialControl = false;
    let responses = "";
    // Until attached, the fitted size is what a new PTY starts at; after,
    // only the controlling view sizes it and the others follow its markers.
    const created = createPerchTerminal(this.host, (cols, rows) => {
      if (this.inputId) usePerchStore.getState().resizeTerminal(this.inputId, cols, rows);
    }, usePerchStore.getState().terminalProfile, () => !attachedId || ownsResize, sessionId);
    this.created = created;
    const write = (data: string, callback?: () => void) => {
      let last = 0;
      for (const match of data.matchAll(SIZE_MARKER)) {
        created.term.write(data.slice(last, match.index));
        created.follow(Number(match[2]), Number(match[1]));
        last = match.index + match[0].length;
      }
      created.term.write(data.slice(last), callback);
    };
    created.term.options.disableStdin = true;
    const updateInput = () => {
      this.inputId = !this.disposed && !this.state.stale && replayDone && (sharedInput || ownsInput) && !exited ? attachedId : null;
      created.term.options.disableStdin = this.inputId === null;
      this.set({ writable: this.inputId !== null });
      if (this.inputId && (sharedInput ? ownsResize : ownsInput) && responses) {
        usePerchStore.getState().sendTerminalInput(this.inputId, responses);
        responses = "";
      }
    };
    const input = onTerminalInput(created.term, (data, user) => {
      if (this.inputId && (!sharedInput || user || ownsResize)) usePerchStore.getState().sendTerminalInput(this.inputId, data);
      // The size goes where a person types (from another window or a phone), never where a
      // window is merely looked at: each resize makes the agent repaint over its history.
      if (this.inputId && user && !exited) opened.typed().catch((reason: Error) => { if (!this.disposed) this.set({ error: reason.message }); });
      // Only fresh query replies may wait for a response-owner lease. Never
      // send replies to history replay, or let passive views answer twice.
      else if (replayDone && !user && (initialControl || claimingResize || (sharedInput && !this.state.status?.resizeOwner)) && !exited && responses.length + data.length <= 2048) responses += data;
    });
    const perch = usePerchStore.getState();
    const advertised = (remote ? perch.workspaceCapabilitiesByHost[target.hostId] : perch.serverInfo?.capabilities)?.includes("terminal.sharedInput") === true;
    sharedInput = advertised && input.tracksUserInput;
    this.set({ shared: sharedInput, ...(advertised && !input.tracksUserInput ? { error: "Shared typing is unavailable in this terminal version. Use Take control." } : {}) });
    const claimUnownedResize = async () => {
      if (!sharedInput || !ready || this.disposed || exited || claimingResize || this.state.status?.resizeOwner) return;
      claimingResize = true;
      try { await opened.takeResize(true); }
      catch (reason) { if (!this.disposed) this.set({ error: (reason as Error).message }); }
      finally { claimingResize = false; if (!ownsResize) responses = ""; }
    };
    const opened = openAgentTerminal(sessionId, agent, created.term.cols, created.term.rows,
      (id, snapshot, replay) => {
        if (this.disposed) return;
        attachedId = id;
        this.set({ terminalId: id, status: snapshot });
        initialControl = !snapshot.inputOwner;
        const suppressClipboard = created.term.parser.registerOscHandler(52, () => true);
        write(replay, () => {
          suppressClipboard.dispose();
          replayDone = true;
          if (!this.disposed) { updateInput(); created.fit(); }
        });
      },
      (data) => { if (!this.disposed) write(data); },
      (snapshot, owned, resizing) => {
        if (this.disposed) return;
        ownsInput = owned;
        ownsResize = resizing;
        this.set({ status: snapshot, controlling: owned, resizing });
        if (this.endedOffScreen()) return;
        updateInput();
        if (ownsResize) created.fit();
        void claimUnownedResize();
      },
      () => ({ cols: created.term.cols, rows: created.term.rows }),
      sharedInput,
      target,
    );
    this.binding = opened;
    opened.ready.then(async () => {
      if (!this.disposed && initialControl) {
        this.set({ pending: true });
        try { await opened.takeControl(sharedInput); }
        catch (reason) { if (!this.disposed) this.set({ error: (reason as Error).message }); }
        finally { initialControl = false; responses = ""; if (!this.disposed) { this.set({ pending: false }); created.fit(); } }
      }
      ready = true;
      await claimUnownedResize();
    }).catch((reason: Error) => { if (!this.disposed) this.set({ error: reason.message }); });
    const stopExit = socket.onMessage((message) => {
      if (message.type !== "terminal.exit" || message.terminalId !== attachedId) return;
      exited = true;
      ownsInput = false;
      this.inputId = null;
      created.term.options.disableStdin = true;
      this.set({ controlling: false, writable: false, exitCode: message.code });
      this.endedOffScreen();
    });
    // A remote host going away voids this view's leases and its stream: it turns read-only, and nothing is typed,
    // sized or reopened until the agent's state is read again (`PersistentAgentTerminal`).
    const stopHost = remote ? usePerchStore.subscribe((state, previous) => {
      if (previous.hostStates[target.hostId]?.state !== "connected" || state.hostStates[target.hostId]?.state === "connected" || this.disposed) return;
      ownsInput = false;
      ownsResize = false;
      this.set({ stale: true, notice: null, changed: null, controlling: false, resizing: false });
      updateInput();
      agentHostLost(target.hostId);
    }) : () => {};
    this.stop = () => { opened.release(); input.dispose(); stopExit(); stopHost(); created.dispose(); };
  }

  /** A bot's agent ended with its terminal off screen: its tab closes as on screen, and the ended terminal is never
   * shown for the bot's next run. */
  private endedOffScreen(): boolean {
    if (this.mounted || this.state.exitCode === null || this.state.status?.state !== "exited" || !leadsBot(this.sessionId)) return false;
    forgetTerminal(keyOf(this.sessionId, this.agent));
    dismissBot(this.sessionId);
    return true;
  }

  /** The reconnect read found something other than this same process alive. */
  reconciled(patch: Pick<ViewState, "notice" | "changed"> & { status?: AgentLifecycleStatus }) {
    this.set(patch);
  }

  /** A phone shows this terminal: it holds the PTY's size until the returned function (`agentTerminals.ts`). */
  showOnPhone() { return this.binding.showOnPhone(); }

  /** Type `data` as if on the keyboard from any writable attached view. */
  sendKey(data: string) {
    if (this.inputId) usePerchStore.getState().sendTerminalInput(this.inputId, data);
  }

  async takeControl() {
    if (this.state.pending) return;
    this.set({ pending: true, error: null });
    try {
      await this.binding.takeControl();
      this.created.fit();
    } catch (reason) { this.set({ error: (reason as Error).message }); }
    finally { this.set({ pending: false }); }
  }

  /** Take the size back from a phone: this terminal (with its stop authority, as "Fit here" did), or every one a phone holds. */
  async takeBack(all: boolean) {
    if (this.state.pending) return;
    this.set({ pending: true, error: null });
    try {
      if (all) await takeBackAllSizes();
      else await this.binding.takeControl();
      this.created.fit();
    } catch (reason) { this.set({ error: (reason as Error).message }); }
    finally { this.set({ pending: false }); }
  }

  protected teardown() {
    this.inputId = null;
    this.stop();
  }
}

const keyOf = (sessionId: string, agent: string) => `agent\0${sessionId}\0${agent}`;
const leadsBot = (sessionId: string) => isBotLead(usePerchStore.getState().sessions.find((session) => session.id === sessionId));


export function PersistentAgentTerminal({ sessionId, agent, cliError, onClose, hostId: owner }: {
  sessionId: string; agent: string; cliError?: string | null; onClose?: () => void;
  /** The host the agent runs on, as the caller resolved it; else the session's. */
  hostId?: string;
}) {
  const connected = usePerchStore((state) => state.connected);
  const hostId = usePerchStore((state) => owner ?? state.sessions.find((session) => session.id === sessionId)?.hostId ?? "local");
  const hostUp = usePerchStore((state) => hostId === "local" || state.hostStates[hostId]?.state === "connected");
  // The process a reattach names, so it attaches to exactly that one and never starts another.
  const [expected, setExpected] = useState<string | undefined>(undefined);
  // Under a borrowing surface (an overlay, a peek) the kept terminal moves here and back, never a second copy.
  const borrow = useContext(BorrowTerminals);
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<AgentView | null>(null);
  const [restart, setRestart] = useState(0);
  const [fileDrop, setFileDrop] = useState<FileDropNotice>(null);
  const { terminalId, status, controlling, resizing, writable, shared, pending, error, exitCode, stale, notice, changed } = useSyncExternalStore(
    view?.subscribe ?? noSubscription, view?.getState ?? openingState,
  );
  const search = useTerminalSearch(view?.created.term ?? null);
  const isMobile = useIsMobileWidth();

  useEffect(() => {
    if (!connected || !container.current) return;
    const surface = container.current;
    const shown = showTerminal(keyOf(sessionId, agent), sessionId, surface, () => new AgentView(sessionId, agent, surface, { hostId, expectedIncarnation: expected }), { borrow });
    setView(shown.view);
    // A phone takes the size of the terminal it shows, and gives it back when it stops showing it.
    const leavePhone = isTouchPhone() ? shown.view.showOnPhone() : undefined;
    const stopPaste = attachClipboardImagePaste(surface, () => shown.view.inputId);
    setFileDrop(null);
    const stopDrop = attachAgentFileDrop(
      surface, sessionId, () => shown.view.inputId,
      (text) => { shown.view.created.term.paste(text); shown.view.created.term.focus(); }, setFileDrop,
    );
    return () => { leavePhone?.(); stopDrop(); stopPaste(); shown.hide(); };
  }, [connected, sessionId, agent, restart, borrow, hostId, expected]);

  function startOver() {
    forgetTerminal(keyOf(sessionId, agent));
    setExpected(undefined);
    setRestart((value) => value + 1);
  }

  /** Attach to the process `incarnation` names, and only that one: a new view whose replay repaints the screen. */
  function reattach(incarnation: string) {
    forgetTerminal(keyOf(sessionId, agent));
    setExpected(incarnation);
    setRestart((value) => value + 1);
  }

  // Back from a remote host's absence: read the agent's state (perchd's answer), then attach only to the same process.
  // A different process, an ended one or an unknown state stays read-only and says so; the next host event reads again.
  useEffect(() => {
    if (!view || !stale || !hostUp || hostId === "local") return;
    let cancelled = false;
    const shown = view.getState().status;
    readAgentLifecycle(sessionId, agent, shown?.key.workspaceId).then((now) => {
      if (cancelled) return;
      const was = shown?.runtimeIncarnation;
      if (now.runtimeState === "alive" && was && now.runtimeIncarnation === was) reattach(was);
      else if (now.runtimeState === "alive" && now.runtimeIncarnation) view.reconciled({ changed: now.runtimeIncarnation, notice: "A different process now runs this agent. Attach to see it." });
      else if (now.runtimeState === "exited") view.reconciled({ status: now, changed: null, notice: now.state === "sleeping" ? null : "This agent's process ended while the host was away." });
      else view.reconciled({ changed: null, notice: "This agent's state is unknown. It is read again when the host reconnects." });
    }).catch((reason: Error) => {
      if (!cancelled) view.reconciled({ changed: null, notice: `This agent's state is unknown (${reason.message}). It is read again when the host reconnects.` });
    });
    return () => { cancelled = true; };
    // reattach reads only stable ids; the host's return is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, stale, hostUp, hostId, sessionId, agent]);

  // The agent and the shell it runs in have both exited (the user left the
  // shell): the session is done, so close it like its tab's ×, with no banner,
  // as any terminal emulator closes a tab on `exit`. Hibernation also closes
  // the pty but leaves the agent `sleeping`, never `exited`. A bot's session stays, so a pane this did not take off
  // the screen (a layout's, a peek's) asks once for the ended process alone, which starts nothing even if the bot is
  // being deleted: it says that the agent ended, and Retry shows the bot's next run.
  const finished = exitCode !== null && status?.state === "exited";
  const ended = useRef<AgentView | null>(null);
  useEffect(() => {
    const bot = leadsBot(sessionId);
    if (!finished || (bot && ended.current === view)) return;
    ended.current = view;
    onClose?.();
    if (bot) reattach(status?.runtimeIncarnation ?? "ended");
    // reattach reads only stable ids; the exit is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, onClose]);

  // A hibernated agent has no process, so the pty closes exactly like an
  // exit — but its conversation is kept and reattaching resumes it. Saying
  // "exited (code 0)" for that would read as lost work.
  const sleeping = status?.state === "sleeping";
  // Shared typing never needs takeover. On a phone, Fit here moves sizing/stop authority
  // without making the other screens read-only; the desktop has the take-back notice instead.
  // A phone holds the size of this computer's terminal: the notice offers it back, in place of "Fit here".
  const phoneSized = !isMobile && shared && !resizing && !!terminalId && sizedByOtherDevice(status);
  const label = !connected ? "Reconnecting…" : stale ? (notice ?? (hostUp ? "Checking this agent's state…" : "The host is disconnected. This view is read-only; the agent's state is unknown.")) : phoneSized ? null : sleeping || exitCode !== null ? null : error && !terminalId ? "Agent unavailable" : !status ? "Opening agent…" : controlling ? null : shared ? (isMobile ? "Shared terminal" : null) : status.inputOwner ? "Another view is typing in this agent" : "Viewing agent";
  const controls: Omit<AgentControlProps, "part"> = {
    agent,
    label,
    connected,
    pending,
    onRetry: !terminalId && error && connected ? startOver : null,
    control: changed
      ? { label: "Attach", disabled: !connected || !hostUp, onClick: () => reattach(changed) }
      : stale ? null
      : terminalId && status && !controlling && (isMobile || !shared)
      ? { label: pending ? (shared ? "Fitting…" : "Taking control…") : shared ? "Fit here" : "Take control", disabled: pending || !connected, onClick: () => void view?.takeControl() }
      : null,
    error: error || cliError || null,
    sleeping: sleeping ? { onResume: startOver } : null,
    state: { controlling, shared, writable, phone: isMobile },
  };
  return <div className="terminal terminal--persistent" data-testid="persistent-agent-terminal" data-session-id={sessionId} data-terminal-id={terminalId ?? undefined} data-controlling={controlling || undefined} data-writable={writable || undefined}>
    <StockRoute name="agent-control" stock={AgentControl} props={{ ...controls, part: "top" }} />
    {phoneSized && status?.resizeOwner && <PhoneSizeNotice generation={status.resizeOwner.generation} pending={pending} onThisTab={() => void view?.takeBack(false)} onAllTabs={() => void view?.takeBack(true)} />}
    <div className="terminal__surface" ref={container} />
    <TerminalSearchBar controller={search} />
    <TerminalSuggestions sessionId={sessionId} terminalId={terminalId} controlling={controlling} />
    {fileDrop && (
      <div
        className={fileDrop.error ? "terminal__cli-error max-w-full break-words" : "terminal__exited"}
        role={fileDrop.error ? "alert" : "status"}
      >
        {fileDrop.message}
      </div>
    )}
    {isMobile && writable && exitCode === null && !sleeping && view && <MobileKeyBar term={view.created.term} send={(data) => view.sendKey(data)} />}
    <StockRoute name="agent-control" stock={AgentControl} props={{ ...controls, part: "bottom" }} />
  </div>;
}

const noSubscription = () => () => {};
const openingState = () => OPENING;
