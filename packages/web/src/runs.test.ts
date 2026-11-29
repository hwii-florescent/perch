// @vitest-environment jsdom
import type { ServerMessage } from "@perch/shared";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const sent: Record<string, unknown>[] = [];
const handlers = new Set<(m: ServerMessage) => void>();
const connections = new Set<(on: boolean) => void>();
const fake = {
  connected: true,
  send: (m: Record<string, unknown>) => sent.push(m),
  onMessage: (fn: (m: ServerMessage) => void) => { handlers.add(fn); return () => handlers.delete(fn); },
  onConnectionChange: (fn: (on: boolean) => void) => { connections.add(fn); return () => connections.delete(fn); },
};
vi.mock("./ws", () => ({ socket: fake }));
vi.mock("./store", () => ({ usePerchStore: { getState: () => ({
  workspaces: [{ id: "w", hostId: "local" }, { id: "remote", hostId: "other" }, { id: "far", hostId: "box" }],
  serverInfo: { capabilities: ["workspace.run.v2", "workspace.run.cancel.v1"] }, workspaceCapabilitiesByHost: { box: ["workspace.run.v2"], other: ["workspace.run.v1"] },
  hosts: [{ id: "box", name: "devbox" }],
}) } }));
const { runConfirmed, askRun, confirmRun, useRunAsk } = await import("./runs");
/** A question the core answered for `hostId`; the confirmation reuses its request id. */
let n = 0;
const asked = (hostId: string) => ({ requestId: `q${++n}`, hostId, host: hostId, folder: "/repo", command: "printf hello" });
const runInWorkspace = (workspaceId: string, command: string) => runConfirmed({ ...asked(workspaceId === "far" ? "box" : workspaceId === "remote" ? "other" : "local"), command }, workspaceId);
beforeEach(() => { vi.useFakeTimers(); sent.length = 0; handlers.clear(); connections.clear(); fake.connected = true; });
afterEach(() => vi.useRealTimers());
it("correlates its response and removes listeners", async () => {
  const result = runInWorkspace("w", "printf hello");
  expect(sent[0]).toMatchObject({ type: "workspace.run", requestId: expect.stringMatching(/^q/), workspaceId: "w", command: "printf hello" });
  for (const fn of handlers) fn({ type: "workspace.run.started", requestId: sent[0].requestId, sessionId: "s" } as ServerMessage);
  expect(await result).toBe("s"); expect(handlers.size + connections.size).toBe(0);
});
it("settles a remote Run whose reply was lost by the host's session list, never by running again", async () => {
  const deliver = (message: Record<string, unknown>) => { for (const fn of [...handlers]) fn(message as unknown as ServerMessage); };
  const lose = () => {
    const result = runInWorkspace("far", "echo run-ok");
    const request = sent.at(-1)!;
    expect(request).toMatchObject({ type: "workspace.run", workspaceId: "far" });
    deliver({ type: "error", requestId: request.requestId, code: "remote_outcome_unknown", message: "The host disconnected" });
    return { result, sessionId: `run-${request.requestId}` };
  };
  const ran = lose();
  // A list before the host has come back proves nothing.
  deliver({ type: "session.list", sessions: [] });
  deliver({ type: "host.info", hostId: "box", state: "disconnected" });
  deliver({ type: "host.info", hostId: "box", state: "connected" });
  deliver({ type: "session.list", sessions: [{ id: ran.sessionId }], refreshedHostId: "box" });
  expect(await ran.result).toBe(ran.sessionId);

  const lost = lose();
  let settled = false;
  const absent = expect(lost.result.finally(() => { settled = true; })).rejects.toThrow("nothing ran");
  deliver({ type: "host.info", hostId: "box", state: "disconnected" });
  deliver({ type: "host.info", hostId: "box", state: "connected" });
  // Lists that are not the host's own fresh one hold its rows from before the drop.
  deliver({ type: "session.list", sessions: [], refreshedHostId: "other" });
  deliver({ type: "session.list", sessions: [] });
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).toBe(false);
  deliver({ type: "session.list", sessions: [], refreshedHostId: "box" });
  await absent;

  const unanswered = expect(lose().result).rejects.toThrow("unknown");
  await vi.advanceTimersByTimeAsync(120_001);
  await unanswered;
  expect(sent.filter((message) => message.type === "workspace.run")).toHaveLength(3);
  expect(handlers.size + connections.size).toBe(0);
});

it("never queues or retries on a drop, timeout or unsupported remote", async () => {
  const result = runInWorkspace("w", "echo hello");
  const rejected = expect(result).rejects.toThrow("unknown");
  for (const fn of connections) fn(false);
  await rejected;
  expect(sent).toHaveLength(1);
  const timeout = expect(runInWorkspace("w", "echo again")).rejects.toThrow("unknown");
  await vi.advanceTimersByTimeAsync(20_001); await timeout;
  expect(sent).toHaveLength(2); expect(handlers.size + connections.size).toBe(0);
  await expect(runInWorkspace("remote", "echo nope")).rejects.toThrow("supports it");
  fake.connected = false;
  await expect(runInWorkspace("w", "echo nope")).rejects.toThrow("connected");
  expect(sent).toHaveLength(2);
});

it("asks the core and shows what it answered; a core that cannot hold the question is never asked", async () => {
  const deliver = (message: Record<string, unknown>) => { for (const fn of [...handlers]) fn(message as unknown as ServerMessage); };
  const question = askRun({ workspaceId: "far" }, { argv: ["claude", "hi"] });
  expect(sent[0]).toMatchObject({ type: "workspace.run.ask", workspaceId: "far", argv: ["claude", "hi"] });
  deliver({ type: "workspace.run.asked", requestId: "other", hostId: "box", folder: "/x", command: "rm -rf ~" });
  deliver({ type: "workspace.run.asked", requestId: sent[0].requestId, hostId: "box", workspaceId: "far", folder: "/srv/repo", argv: ["claude", "hi"] });
  await expect(question).resolves.toMatchObject({ requestId: sent[0].requestId, hostId: "box", host: "devbox", folder: "/srv/repo", argv: ["claude", "hi"] });
  const folder = askRun({ hostId: "local", folder: "~/p" }, { command: "make" });
  expect(sent[1]).toMatchObject({ type: "workspace.run.ask", folder: "~/p", command: "make" });
  expect(sent[1]).not.toHaveProperty("hostId");
  deliver({ type: "error", requestId: sent[1].requestId, message: "The workspace folder is unavailable. Nothing was asked or run." });
  await expect(folder).rejects.toThrow("Nothing was asked");
  // "other" advertises no workspace.run.v2: a .v1 core runs any workspace.run, so it is not asked at all.
  await expect(askRun({ workspaceId: "remote" }, { command: "make" })).rejects.toThrow("nothing was asked");
  expect(sent).toHaveLength(2);
  expect(handlers.size + connections.size).toBe(0);
});

it("cancels a question the core has not answered in time, so a late one holds nothing, and only where the core can", async () => {
  const local = askRun({ workspaceId: "w" }, { command: "make" });
  const older = askRun({ workspaceId: "far" }, { command: "make" });
  const [ask, olderAsk] = [...sent];
  const settled = Promise.allSettled([local, older]);
  vi.advanceTimersByTime(20_000);
  expect((await settled).map((result) => result.status)).toEqual(["rejected", "rejected"]);
  expect(sent.slice(2)).toEqual([{ type: "workspace.run.cancel", requestId: ask.requestId }]);
  expect(olderAsk).toMatchObject({ type: "workspace.run.ask", workspaceId: "far" });
  expect(handlers.size + connections.size).toBe(0);
});

it("drops the core's approval when the person cancels, and only where the core can", async () => {
  const answer = (run: boolean) => useRunAsk.getState().queue[0].answer(run);
  const local = asked("local");
  const cancelled = confirmRun(local);
  answer(false);
  expect(await cancelled).toBe(false);
  expect(sent).toEqual([{ type: "workspace.run.cancel", requestId: local.requestId }]);
  // A confirmation is the core's to take; an older host has no cancel to send.
  const confirmed = confirmRun(asked("local"));
  answer(true);
  expect(await confirmed).toBe(true);
  const older = confirmRun(asked("box"));
  answer(false);
  await older;
  expect(sent).toHaveLength(1);
});
