// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { WorkspaceTerminal } from "@perch/shared";

const shells = vi.hoisted(() => ({
  rows: [] as WorkspaceTerminal[],
  opens: [] as { expectedIncarnation?: string }[],
  closes: 0,
}));
vi.mock("../workspaceTerminals", () => ({
  terminalErrorCode: (error: { code?: string }) => error?.code,
  listWorkspaceTerminals: vi.fn(async () => shells.rows),
  openWorkspaceTerminal: vi.fn((_session: string, paneId: string, _cols: number, _rows: number,
    onReady: (row: WorkspaceTerminal, replay: string) => void, _onData: unknown, target: { expectedIncarnation?: string }) => {
    shells.opens.push(target);
    const row = shells.rows.find((candidate) => candidate.paneId === paneId) ?? ({ ...shells.rows[0], paneId, id: paneId } as WorkspaceTerminal);
    queueMicrotask(() => onReady(row, ""));
    return { ready: Promise.resolve(), release: () => {} };
  }),
  closeWorkspaceTerminal: vi.fn(async () => {
    shells.closes += 1;
    throw Object.assign(new Error("Outcome unknown"), { code: "remote_outcome_unknown" });
  }),
}));
vi.mock("../xtermSetup", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createPerchTerminal: () => ({
    term: { cols: 80, rows: 24, options: {}, parser: { registerOscHandler: () => ({ dispose() {} }) },
      write: (_data: string, done?: () => void) => done?.(), onData: () => ({ dispose() {} }), focus() {}, paste() {} },
    fit() {}, dispose() {},
  }),
}));
vi.mock("../terminalSearch", () => ({ useTerminalSearch: () => null }));
vi.mock("../components/TerminalSearchBar", () => ({ TerminalSearchBar: () => null }));

import { usePerchStore } from "../store";
import { PersistentTerminal } from "./PersistentTerminal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

const row = (runtimeIncarnation: string): WorkspaceTerminal => ({
  id: `remote:["box","t-${runtimeIncarnation}"]`, sessionId: "far", workspaceId: "w", paneId: "p", cwd: "/", cols: 80, rows: 24,
  backend: "daemon", state: "running", runtimeIncarnation, hostId: "box",
} as WorkspaceTerminal);
const host = (state: string) => act(async () => usePerchStore.setState({ hostStates: { box: { state } } as never }));
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

/** A close whose reply was lost is settled by reading the pane, never by closing again; a different process found there
 * is attached only on a person's click. */
it("settles a lost close by a read and attaches a replacing process only on a click", async () => {
  shells.rows = [row("inc-1")];
  usePerchStore.setState({ connected: true, sessions: [{ id: "far", hostId: "box" }] as never, hostStates: { box: { state: "connected" } } as never });
  const into = document.body.appendChild(document.createElement("div"));
  const root = createRoot(into);
  await act(async () => root.render(<PersistentTerminal active sessionId="far" paneId="p" />));
  await settle();
  expect(shells.opens).toEqual([{ hostId: "box", expectedIncarnation: undefined }]);

  // The host goes away with the close unanswered; when it is back, the pane holds another process.
  await host("disabled");
  await act(async () => (into.querySelector('[data-testid="terminal-close-shell"]') as HTMLElement).click());
  await settle();
  expect(shells.closes).toBe(1);
  expect(into.textContent).toContain("Closing was not confirmed");
  shells.rows = [row("inc-2")];
  await host("connected");
  await settle();
  expect(shells.closes).toBe(1);
  expect(into.textContent).toContain("A different process now runs in this pane");
  expect(into.querySelector('[data-testid="terminal-close-again"]')).toBeNull();
  expect(shells.opens).toHaveLength(1);

  await act(async () => (into.querySelector('[data-testid="terminal-attach"]') as HTMLElement).click());
  await settle();
  expect(shells.opens.at(-1)).toEqual({ hostId: "box", expectedIncarnation: "inc-2" });
  expect(shells.closes).toBe(1);

  // The reattach named that pane's process only: a new shell opens without it, so the remote may start one.
  await act(async () => (into.querySelector('[data-testid="terminal-new-shell"]') as HTMLElement).click());
  await settle();
  expect(shells.opens.at(-1)).toEqual({ hostId: "box", expectedIncarnation: undefined });
  await act(async () => root.unmount());
});
