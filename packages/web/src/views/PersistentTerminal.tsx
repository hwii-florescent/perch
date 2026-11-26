import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { WorkspaceTerminal } from "@perch/shared";
import { usePerchStore } from "../store";
import { socket } from "../ws";
import { createPerchTerminal, type PerchTerminal } from "../xtermSetup";
import { useTerminalSearch } from "../terminalSearch";
import { TerminalSearchBar } from "../components/TerminalSearchBar";
import { attachClipboardImagePaste } from "../clipboardImagePaste";
import { attachAgentFileDrop, type FileDropNotice } from "../agentFileDrop";
import { closeWorkspaceTerminal, listWorkspaceTerminals, openWorkspaceTerminal, terminalErrorCode } from "../workspaceTerminals";
import { getDockviewController } from "../dockview/dockviewController";
import { newId } from "../ids";
import { BorrowTerminals, KeptTerminal, forgetTerminal, showTerminal } from "../terminalKeeper";
import { StockRoute } from "../components/mod-root";
import type { TerminalToolbarProps } from "@perch/sdk";
// The shell toolbar is the stock screen `stock:terminal-toolbar`, or the person's copy; the shells stay this file's.
import TerminalToolbar from "../stock-ui/terminal-toolbar/main";

interface ShellState {
  current: WorkspaceTerminal | null;
  error: string | null;
  /** The remote host went away since this view attached: read-only until the shell's state is read again. */
  stale: boolean;
  /** What that read found, when it is not a plain reattach. */
  notice: string | null;
  /** A different process now runs in this pane: its incarnation, attached only on a person's click. */
  changed: string | null;
}
const OPENING: ShellState = { current: null, error: null, stale: false, notice: null, changed: null };
export const shellTerminalKey = (sessionId: string, paneId: string) => `shell\0${sessionId}\0${paneId}`;

/** One shell pane's terminal and connection, kept across unmounts
 * (`terminalKeeper.ts`). */
class ShellView extends KeptTerminal<ShellState> {
  readonly created: PerchTerminal;
  /** The terminal id while its shell runs. */
  inputId: string | null = null;
  private stop: () => void;

  constructor(sessionId: string, paneId: string, container: HTMLElement, hostId: string, expectedIncarnation?: string) {
    super(OPENING, container);
    let attachedId: string | null = null;
    let exited = false;
    let exitCode: number | undefined;
    const created = createPerchTerminal(this.host, (cols, rows) => {
      if (this.inputId) usePerchStore.getState().resizeTerminal(this.inputId, cols, rows);
    }, usePerchStore.getState().terminalProfile, undefined, sessionId);
    this.created = created;
    created.term.options.disableStdin = true;
    const binding = openWorkspaceTerminal(sessionId, paneId, created.term.cols, created.term.rows, (row, replay) => {
      if (this.disposed) return;
      attachedId = row.id;
      // Historical terminal queries must not send fresh responses to a shell
      // that already received them. xterm parses writes asynchronously, so
      // activate input only after the replay parser reaches this barrier.
      // Replaying an old OSC 52 must not copy into the user's clipboard again.
      const suppressClipboard = created.term.parser.registerOscHandler(52, () => true);
      created.term.write(replay, () => {
        suppressClipboard.dispose();
        if (!this.disposed) {
          this.inputId = row.state === "running" && !exited && !this.state.stale ? row.id : null;
          created.term.options.disableStdin = this.inputId === null;
          this.set({ current: exited ? { ...row, state: "exited", exitCode } : row });
          created.fit();
        }
      });
      usePerchStore.setState((state) => ({ terminals: { ...state.terminals, [row.id]: {
        id: row.id, cols: row.cols, rows: row.rows, exitCode: row.exitCode ?? null,
      } } }));
      created.fit();
    }, (data) => created.term.write(data), { hostId, expectedIncarnation });
    binding.ready.catch((reason: Error) => { if (!this.disposed) this.set({ error: reason.message }); });
    const input = created.term.onData((data) => {
      if (this.inputId) usePerchStore.getState().sendTerminalInput(this.inputId, data);
    });
    const stopExit = socket.onMessage((message) => {
      if (message.type !== "terminal.exit" || message.terminalId !== attachedId) return;
      exited = true;
      exitCode = message.code;
      this.inputId = null;
      created.term.options.disableStdin = true;
      const current = this.state.current;
      if (current) this.set({ current: { ...current, state: "exited", exitCode: message.code } });
    });
    // A remote host going away ends this view's stream: it turns read-only and nothing is typed or reopened until
    // the shell's state is read again (`PersistentTerminal`).
    const stopHost = hostId !== "local" ? usePerchStore.subscribe((state, previous) => {
      if (previous.hostStates[hostId]?.state !== "connected" || state.hostStates[hostId]?.state === "connected" || this.disposed) return;
      this.inputId = null;
      created.term.options.disableStdin = true;
      this.set({ stale: true, notice: null, changed: null });
    }) : () => {};
    this.stop = () => { binding.release(); input.dispose(); stopExit(); stopHost(); created.dispose(); };
  }

  /** The reconnect read found something other than this same process running. */
  reconciled(patch: Partial<Pick<ShellState, "notice" | "changed" | "current">>) {
    this.set(patch);
  }

  protected teardown() {
    this.inputId = null;
    this.stop();
  }
}

export function PersistentTerminal({ active, sessionId, paneId, layoutPanelId, onPaneChange }: {
  active: boolean; sessionId: string; paneId?: string; layoutPanelId?: string; onPaneChange?: (paneId: string) => void;
}) {
  const connected = usePerchStore((state) => state.connected);
  const hostId = usePerchStore((state) => state.sessions.find((session) => session.id === sessionId)?.hostId ?? "local");
  const hostUp = usePerchStore((state) => hostId === "local" || state.hostStates[hostId]?.state === "connected");
  // The process a reattach names in its pane, so it attaches to exactly that one and never starts another; any
  // other pane opens without it.
  const [attach, setAttach] = useState<{ paneId?: string; incarnation?: string; nonce: number }>({ nonce: 0 });
  // A close whose reply was lost: unknown until the shell's state is read; then maybe offered again, never resent.
  const [closeUnknown, setCloseUnknown] = useState(false);
  const [closeAgain, setCloseAgain] = useState(false);
  // Under a borrowing surface (an overlay, a peek) the kept terminal moves here and back, never a second copy.
  const borrow = useContext(BorrowTerminals);
  const container = useRef<HTMLDivElement>(null);
  const explicitlyClosed = useRef(false);
  const [view, setView] = useState<ShellView | null>(null);
  const [selected, setSelected] = useState<string | null>(paneId ?? null);
  const [terminals, setTerminals] = useState<WorkspaceTerminal[]>([]);
  const [listError, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [fileDrop, setFileDrop] = useState<FileDropNotice>(null);
  const shell = useSyncExternalStore(view?.subscribe ?? noSubscription, view?.getState ?? openingState);
  const current = closed ? null : shell.current;
  const error = listError ?? shell.error;
  const search = useTerminalSearch(view?.created.term ?? null);

  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    listWorkspaceTerminals(sessionId, hostId).then((rows) => {
      if (disposed) return;
      setTerminals(rows);
      setSelected((previous) => previous ?? (explicitlyClosed.current ? null : rows[0]?.paneId ?? "primary-shell"));
    }).catch((reason: Error) => { if (!disposed) setError(reason.message); });
    return () => { disposed = true; };
  }, [sessionId, connected, hostId]);

  useEffect(() => {
    if (!connected || !selected || !container.current) return;
    setClosed(false);
    const surface = container.current;
    const shown = showTerminal(shellTerminalKey(sessionId, selected), sessionId, surface, () => new ShellView(sessionId, selected, surface, hostId, attach.paneId === selected ? attach.incarnation : undefined), { borrow });
    setView(shown.view);
    const stopPaste = attachClipboardImagePaste(surface, () => shown.view.inputId);
    setFileDrop(null);
    const stopDrop = attachAgentFileDrop(
      surface, sessionId, () => shown.view.inputId,
      (text) => { shown.view.created.term.paste(text); shown.view.created.term.focus(); }, setFileDrop,
    );
    return () => { stopDrop(); stopPaste(); shown.hide(); };
  }, [connected, sessionId, selected, borrow, hostId, attach]);

  useEffect(() => {
    if (current) setTerminals((rows) => [...rows.filter((item) => item.id !== current.id), current]);
  }, [current]);

  useEffect(() => { if (active) view?.created.fit(); }, [active, current, view]);

  function shellGone(id: string) {
    explicitlyClosed.current = true;
    if (selected) forgetTerminal(shellTerminalKey(sessionId, selected));
    setSelected(null);
    setTerminals((rows) => rows.filter((row) => row.id !== id));
    setClosed(true);
  }

  async function closeShell() {
    if (!current || closing) return;
    setClosing(true);
    setCloseAgain(false);
    setError(null);
    try {
      // Naming the process shown means a different one now in the pane is never stopped by this close.
      await closeWorkspaceTerminal(sessionId, current.id, { hostId, expectedIncarnation: current.runtimeIncarnation });
      shellGone(current.id);
    } catch (reason) {
      if (terminalErrorCode(reason) === "remote_outcome_unknown") setCloseUnknown(true);
      else setError((reason as Error).message);
    }
    finally { setClosing(false); }
  }

  /** Attach to the process `incarnation` names, and only that one: a new view whose replay repaints the screen. */
  function reattach(incarnation: string) {
    if (selected) forgetTerminal(shellTerminalKey(sessionId, selected));
    setAttach((previous) => ({ paneId: selected ?? undefined, incarnation, nonce: previous.nonce + 1 }));
  }

  // Back from a remote host's absence, or after a close whose reply was lost: read the pane's shell (the remote decides)
  // and attach only to the same process. A different, ended or unknown one stays read-only and says so; a lost close is
  // offered again only when the same process still runs, and is void for a different one. Nothing is resent.
  const stale = shell.stale;
  useEffect(() => {
    if (!view || !hostUp || hostId === "local" || !(stale || closeUnknown)) return;
    let cancelled = false;
    const shown = view.getState().current;
    listWorkspaceTerminals(sessionId, hostId).then((rows) => {
      if (cancelled) return;
      const row = rows.find((candidate) => candidate.paneId === selected);
      const same = !!shown?.runtimeIncarnation && row?.runtimeIncarnation === shown.runtimeIncarnation;
      setTerminals(rows);
      if (!row || (closeUnknown && row.state === "exited")) { setCloseUnknown(false); shellGone(row?.id ?? shown?.id ?? ""); return; }
      if (row.state !== "running") { view.reconciled({ current: row, notice: null, changed: null }); return; }
      if (same && closeUnknown) { setCloseUnknown(false); setCloseAgain(true); }
      else setCloseUnknown(false);
      if (!stale) return;
      if (same) reattach(row.runtimeIncarnation!);
      else if (row.runtimeIncarnation) view.reconciled({ changed: row.runtimeIncarnation, notice: "A different process now runs in this pane. Attach to see it." });
      else view.reconciled({ changed: null, notice: "This shell's state is unknown. It is read again when the host reconnects." });
    }).catch((reason: Error) => {
      if (!cancelled) view.reconciled({ changed: null, notice: `This shell's state is unknown (${reason.message}). It is read again when the host reconnects.` });
    });
    return () => { cancelled = true; };
    // shellGone and reattach read only stable ids; the host's return and a lost close are the triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, stale, closeUnknown, hostUp, hostId, sessionId, selected]);

  // A shell whose process ended is done: its panel (or, undocked, its shell) closes, as any terminal emulator
  // closes a tab on `exit`. A lost shell is not an exit and keeps its notice.
  const exited = current?.state === "exited";
  useEffect(() => {
    if (!exited) return;
    if (layoutPanelId) getDockviewController()?.closePanel(layoutPanelId);
    else void closeShell();
    // closeShell reads the current shell; the exit is the only trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exited]);

  const status = !connected ? "Reconnecting to shell…" : closeUnknown ? "Closing was not confirmed. Checking this shell's state…"
    : closeAgain ? "Close was not confirmed; the shell still runs."
    : stale && !error ? shell.notice ?? (hostUp ? "Checking this shell's state…" : "The host is disconnected. This shell is read-only; its state is unknown.")
    : error ?? (closed || exited ? "Shell closed." : current?.state === "lost"
    ? "This shell process is no longer available. Open a new shell to continue."
    : !current ? "Opening shell…" : null);

  return <div className="terminal terminal--persistent" data-session-id={sessionId} data-terminal-id={current?.id} data-pane-id={selected ?? undefined}>
    <StockRoute name="terminal-toolbar" stock={TerminalToolbar} props={{
      shells: terminals.map((row, index) => ({ value: row.paneId, label: `Shell ${index + 1}${row.state === "lost" ? " · unavailable" : ""}` })),
      selected: selected ?? "",
      connected,
      closing,
      running: current?.state === "running",
      canClose: !!current,
      onSelect: (value: string) => { explicitlyClosed.current = false; setSelected(value); onPaneChange?.(value); },
      onNew: () => {
        explicitlyClosed.current = false;
        if (layoutPanelId) getDockviewController()?.addTerminalTabInGroup(layoutPanelId);
        else setSelected(newId());
      },
      onClose: () => void closeShell(),
    } satisfies TerminalToolbarProps} />
    <div className="terminal__surface" ref={container} />
    <TerminalSearchBar controller={search} />
    {fileDrop && <div className="terminal__notice" role={fileDrop.error ? "alert" : "status"}>{fileDrop.message}</div>}
    {status && <div className="terminal__notice" role={error ? "alert" : "status"}>
      {status}
      {closeAgain && <button type="button" data-testid="terminal-close-again" disabled={closing || !hostUp} onClick={() => void closeShell()}>Close again</button>}
      {shell.changed && !closeAgain && <button type="button" data-testid="terminal-attach" disabled={!hostUp} onClick={() => reattach(shell.changed!)}>Attach</button>}
    </div>}
  </div>;
}

const noSubscription = () => () => {};
const openingState = () => OPENING;
