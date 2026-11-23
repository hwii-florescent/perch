//! Navigator, the stock screen `stock:navigator`: the command palette (Cmd+P, or Ctrl+K outside a terminal, or the
//! leader chord). One search over the workspace's files, every session, the agents to start and `>` shell commands;
//! state chips filter the sessions. Perch opens it; or the person's package chosen for it
//! (`perch mod use stock:navigator <id>`) with the same props.
//!
//! The data and the actions are Perch's: sessions, the workspace's file search (`useWorkspaceFiles`: ranked results,
//! and with `supportsRecent` an empty query lists the recent files), the host's agents, and what a row does (`actions`: switch, open a file, a new terminal, start an agent,
//! run a command after its confirmation). Matching, order, keys (arrows and the `navigator.*` bindings, Enter, Escape;
//! never while an input method is composing) and the look are this screen's. A `>` command asks first with
//! `ConfirmDialog` from `@perch/sdk`, so a copy chosen for `stock:confirm` asks it.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:navigator` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files beside
//! it (docs/MOD-SDK.md).
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn, ConfirmDialog, formatPath, SessionDot, useHome, useWorkspaceFiles, shortcutFor, type AgentState, type NavigatorScreenProps, type NavigatorSession } from "@perch/sdk";

const ROW = "flex w-full cursor-pointer items-center gap-2 px-4 py-[0.45rem] text-left [font-family:inherit] text-[0.85rem] text-fg";
const row = (selected: boolean) => cn(ROW, selected ? "bg-surface-1" : "[background:none]");
// The name wins the row's width (up to 50% of it); the folder, already shortened by `formatPath`, takes what is left.
const ROW_TITLE = "min-w-12 max-w-[50%] shrink-0 overflow-hidden text-ellipsis whitespace-nowrap";
const ROW_CWD = "ml-auto min-w-0 shrink overflow-hidden text-ellipsis whitespace-nowrap text-[0.72rem] text-subtext-0";

type FilterChip = "all" | Exclude<AgentState, "unknown">;

const FILTER_CHIPS: { id: FilterChip; label: string }[] = [
  { id: "all", label: "All" },
  { id: "working", label: "Working" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done" },
  { id: "idle", label: "Idle" },
];

function projectLabel(s: NavigatorSession, localHome?: string): string {
  const remote = s.hostId && s.hostId !== "local";
  return `${remote ? `${s.hostId}:` : ""}${formatPath(s.cwd, 40, remote ? undefined : localHome)}`;
}

export default function Navigator({ open, onClose, sessions, currentSessionId: sessionId, connected, workspace, supportsSearch, supportsRecent, supportsRun, supportsSavedCommands, savedCommands = [], agents, agentCwd: cwd, terminalCwd, actions }: NavigatorScreenProps) {
  const home = useHome();
  // The workspace's file search is the SDK's (`useWorkspaceFiles`), on the web and on the native window alike.
  const { search: searchResult, actions: files } = useWorkspaceFiles(workspace?.id ?? "");
  const localHome = useHome("local");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterChip>("all");
  const [selected, setSelected] = useState(0);
  const [runTarget, setRunTarget] = useState<{ workspaceId: string; cwd: string; host?: string; command: string } | null>(null);
  const [running, setRunning] = useState(false);
  const runPending = useRef(false);
  const [runError, setRunError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const runMode = query.trimStart().startsWith(">");
  const fileQuery = runMode ? "" : query.trim();
  // An empty query lists the files this viewer opened last (the core drops the ones that are gone).
  const searchActive = open && connected && supportsSearch && !!workspace && filter === "all" && !runMode && (!!fileQuery || !!supportsRecent);
  useEffect(() => {
    if (!searchActive || !workspace) return;
    const timer = setTimeout(() => files.searchFiles(fileQuery), fileQuery ? 180 : 0);
    return () => clearTimeout(timer);
  }, [searchActive, workspace?.id, fileQuery]);
  const matchingSearch = searchActive && searchResult?.query === fileQuery ? searchResult : undefined;
  const commands = useMemo(() => {
    if (runMode) {
      if (!connected || !supportsRun || !workspace) return [];
      const command = query.trimStart().slice(1).trim();
      const confirm = (text: string) => () => { setRunError(null); setRunTarget({ workspaceId: workspace.id, cwd: workspace.path, host: workspace.host, command: text }); };
      const saved = savedCommands.includes(command);
      const save = (next: string[]) => () => { setRunError(null); void Promise.resolve(actions.saveCommands?.(next)).catch((error: unknown) => setRunError(error instanceof Error ? error.message : String(error))); };
      return [
        ...(command ? [{ id: "run", label: `Run ${command}`, detail: formatPath(workspace.path, 40, home), run: confirm(command), keepOpen: true }] : []),
        ...savedCommands.filter((text) => text !== command && text.toLowerCase().includes(command.toLowerCase()))
          .map((text) => ({ id: `saved:${text}`, label: `Run ${text}`, detail: "Saved command", run: confirm(text), keepOpen: true })),
        ...(command && supportsSavedCommands && actions.saveCommands ? [saved
          ? { id: "unsave", label: `Forget saved command ${command}`, detail: "This project", run: save(savedCommands.filter((text) => text !== command)), keepOpen: true }
          : { id: "save", label: `Save command ${command}`, detail: "This project", run: save([...savedCommands, command]), keepOpen: true }] : []),
      ];
    }
    if (filter !== "all") return [];
    const files = matchingSearch?.state === "ready" && workspace ? matchingSearch.entries.slice(0, 50).map((file) => ({
      id: `file:${file.path}`, label: file.name, detail: file.path,
      run: () => actions.openFile(file.path), keepOpen: false,
    })) : [];
    const choices = [
      ...(connected && terminalCwd ? [{ id: "terminal", label: "New Terminal", detail: formatPath(terminalCwd, 40, home), run: actions.newTerminal, keepOpen: false }] : []),
      ...(connected && cwd ? agents.map((agent) => ({ id: agent.id, label: agent.label, detail: formatPath(cwd, 40, home), run: () => actions.startAgent(agent.id), keepOpen: false })) : []),
      { id: "agents", label: "Manage agents", detail: "Installed and available to install", run: actions.manageAgents, keepOpen: false },
    ];
    const search = query.trim().toLowerCase();
    return [...files, ...choices.filter((choice) => !search || choice.label.toLowerCase().includes(search))];
  }, [agents, actions, connected, terminalCwd, cwd, filter, query, matchingSearch, workspace, runMode, supportsRun, supportsSavedCommands, savedCommands]);

  // Reset transient state every time the Navigator opens.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setFilter("all");
    setSelected(0);
    setRunError(null);
    setRunTarget(null);
    // Focus the search input once it's mounted.
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // `>` lists the Run terminals, running or exited, instead of the sessions.
    return sessions
      .filter((s) => (runMode ? !!s.run : filter === "all" || s.state === filter))
      .filter((s) => runMode || !q || s.title.toLowerCase().includes(q) || s.cwd.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [sessions, filter, query, runMode]);

  // Clamp selection whenever the filtered row set shrinks/grows.
  useEffect(() => {
    setSelected((prev) => {
      if (rows.length + commands.length === 0) return 0;
      return Math.min(prev, rows.length + commands.length - 1);
    });
  }, [rows.length, commands.length]);

  // Keep the selected row scrolled into view.
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    row?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  useEffect(() => {
    if (!open || runTarget) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      // Arrows are native interaction. Optional home-row commands resolve Settings;
      // bare letters remain typeable in the always-focused search input.
      const commandShortcut = shortcutFor(e, "navigator");
      const down = e.key === "ArrowDown" || commandShortcut?.id === "navigator.next" || commandShortcut?.id === "navigator.nextAlt";
      const up = e.key === "ArrowUp" || commandShortcut?.id === "navigator.previous" || commandShortcut?.id === "navigator.previousAlt";
      if (down) {
        e.preventDefault();
        setSelected((prev) => (rows.length + commands.length === 0 ? 0 : (prev + 1) % (rows.length + commands.length)));
        return;
      }
      if (up) {
        e.preventDefault();
        setSelected((prev) => (rows.length + commands.length === 0 ? 0 : (prev - 1 + rows.length + commands.length) % (rows.length + commands.length)));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const command = commands[selected];
        if (command) { if (!command.keepOpen) onClose(); command.run(); return; }
        const target = rows[selected - commands.length];
        if (target) {
          actions.switchTo(target.id);
          onClose();
        }
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, rows, commands, selected, actions, onClose, runTarget]);

  if (!open) return null;
  if (runTarget) return <ConfirmDialog
    message={`Run in a new terminal?\n\nHost: ${runTarget.host ?? "This computer"}\nFolder: ${runTarget.cwd}\n\n${runTarget.command}`}
    confirmLabel="Run" busy={running}
    onCancel={() => { setRunTarget(null); requestAnimationFrame(() => inputRef.current?.focus()); }}
    onConfirm={() => {
      if (runPending.current) return;
      runPending.current = true; setRunning(true);
      void Promise.resolve(actions.run(runTarget.workspaceId, runTarget.command)).then(() => onClose(), (error: unknown) => { setRunError(error instanceof Error ? error.message : String(error)); }).finally(() => {
        runPending.current = false; setRunning(false); setRunTarget(null);
      });
    }}
  />;

  const modal = (
    <div className="fixed inset-0 z-[2000] flex items-start justify-center bg-[rgba(0,0,0,0.55)] pt-[12vh]" onClick={onClose}>
      <div
        className="flex w-[min(560px,calc(100vw_-_2rem))] max-h-[min(480px,calc(100dvh_-_16vh_-_2rem))] flex-col overflow-hidden rounded-ui bg-panel-bg shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
        role="dialog"
        aria-modal="true"
        aria-label="Navigator"
        data-testid="navigator"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="text"
          className="shrink-0 bg-surface-1 px-4 py-3 [font-family:inherit] text-[0.95rem] text-fg [outline:none]"
          data-testid="navigator-input"
          aria-label="Search files, sessions and commands"
          placeholder="Search files, sessions, agents… or > command"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="flex shrink-0 gap-[0.3rem] px-4 py-2">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={cn(
                "cursor-pointer rounded-ui bg-surface-1 px-[0.55rem] py-[0.15rem] [font-family:inherit] text-[0.72rem] text-subtext-0 [transition:color_0.12s_ease,background_0.12s_ease]",
                filter === chip.id && "bg-surface-0 text-accent",
              )}
              data-testid={`navigator-filter-${chip.id}`}
              onClick={() => setFilter(chip.id)}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto py-[0.3rem]" ref={listRef}>
          {runError && <p className="m-0 px-4 py-2 text-[0.78rem] text-red" role="alert">{runError}</p>}
          {runMode && <p className="m-0 px-4 py-2 text-[0.78rem] text-subtext-0" role="status">{!connected ? "Reconnect to run commands." : !workspace ? "Select a workspace first." : !supportsRun ? "Run needs an updated core on this workspace's host." : "Enter a shell command after >, or pick a saved one. You’ll confirm the host, folder and command before it starts in a new terminal."}</p>}
          {commands.map((command, index) => <button key={command.id} type="button"
            className={row(index === selected)}
            data-testid={`navigator-command-${command.id}`} data-selected={index === selected}
            onMouseEnter={() => setSelected(index)} onClick={() => { if (!command.keepOpen) onClose(); command.run(); }}>
            <span className={ROW_TITLE}>{command.label}</span><span className={ROW_CWD}>{command.detail}</span>
          </button>)}
          {searchActive && (!matchingSearch || matchingSearch.state === "loading") && <p className="m-0 px-4 py-2 text-[0.78rem] text-subtext-0" role="status">Searching files…</p>}
          {matchingSearch?.state === "error" && <p className="m-0 px-4 py-2 text-[0.78rem] text-red" role="alert">{matchingSearch.error}</p>}
          {rows.length + commands.length === 0 && (!searchActive || matchingSearch?.state === "ready") && <div className="p-4 text-center text-[0.82rem] text-subtext-0">No matches</div>}
          {rows.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={row(i + commands.length === selected)}
              data-testid={`navigator-row-${s.id}`}
              data-selected={i + commands.length === selected}
              onMouseEnter={() => setSelected(i + commands.length)}
              onClick={() => {
                actions.switchTo(s.id);
                onClose();
              }}
            >
              <SessionDot id={s.id} />
              <span className={cn(ROW_TITLE, s.id === sessionId && "font-semibold")}>{s.title || "(untitled)"}</span>
              {s.run && <span className="shrink-0 text-[0.72rem] text-subtext-0" data-testid={`navigator-run-state-${s.id}`}>{s.run === "exited" ? "Exited" : s.run === "running" ? "Running" : "Unknown"}</span>}
              <span className={ROW_CWD} title={projectLabel(s, localHome) === s.cwd ? undefined : s.cwd}>{projectLabel(s, localHome)}</span>
            </button>
          ))}
        </div>
        {searchActive && <p className="m-0 shrink-0 px-4 py-2 text-[0.72rem] [overflow-wrap:anywhere] text-subtext-0" role="status">
          {fileQuery ? "Files in" : "Recent files in"} {workspace?.path}. Skips VCS, dependency and build folders and what .gitignore ignores.
          {(matchingSearch?.truncated || (matchingSearch?.entries.length ?? 0) > 50) && " Results limited; narrow your search."}
        </p>}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
