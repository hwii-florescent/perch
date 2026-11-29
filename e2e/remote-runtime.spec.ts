/** Remote-owned runtimes through the hub, without agent turns: the remote's Terminal provider (a plain shell in its
 * perchd) and its shell panes. Two cores on this machine prove the relay and the web's reconnect rules; that is a
 * transport regression, not a real remote host (D3 stays unproven). */
import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { localStorageState, withLocalToken } from "./localAuth";

const HUB = "ws://127.0.0.1:7794/ws";
const REMOTE = "ws://127.0.0.1:7795/ws";
const HUB_PAGE = "http://127.0.0.1:7794";
const HOST = "runtime-remote";
const SCRATCH = "/tmp/perch-e2e-remote-workspace";
const fixture = path.join(fs.realpathSync(os.tmpdir()), `perch-remote-runtime-${crypto.randomUUID()}`);
type Message = Record<string, any>;

/** One WebSocket kept open: views and leases belong to a connection. */
class Peer {
  readonly messages: Message[] = [];
  private listeners = new Set<() => void>();
  private constructor(private ws: WebSocket) {
    ws.onmessage = (event) => {
      this.messages.push(JSON.parse(String(event.data)));
      for (const listener of [...this.listeners]) listener();
    };
  }
  static open(url = HUB): Promise<Peer> {
    const ws = new WebSocket(withLocalToken(url));
    return new Promise((resolve, reject) => {
      ws.onopen = () => resolve(new Peer(ws));
      ws.onerror = () => reject(new Error("WebSocket failed"));
    });
  }
  send(message: Message) { this.ws.send(JSON.stringify(message)); }
  /** The first message received from index `from` on that `matches`. */
  wait(matches: (message: Message) => boolean, from = 0, timeout = 15000): Promise<Message> {
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); this.listeners.delete(check); };
      const check = () => {
        const hit = this.messages.slice(from).find(matches);
        if (hit) { done(); resolve(hit); }
      };
      const timer = setTimeout(() => { done(); reject(new Error("Timed out waiting for a reply")); }, timeout);
      this.listeners.add(check);
      check();
    });
  }
  ask(type: string, rest: Message = {}, timeout?: number): Promise<Message> {
    const requestId = rest.requestId ?? crypto.randomUUID();
    const from = this.messages.length;
    this.send({ type, requestId, ...rest });
    return this.wait((message) => message.requestId === requestId, from, timeout);
  }
  close() { this.ws.close(); }
}

async function configure(enabled: boolean) {
  const peer = await Peer.open();
  try {
    peer.send({ type: "hosts.upsert", host: { id: HOST, name: HOST, sshHost: "", remotePort: 7795, enabled, directUrl: withLocalToken(REMOTE) } });
    await peer.wait((reply) => reply.type === "host.info" && reply.hostId === HOST && reply.state === (enabled ? "connected" : "disabled"), 0, 30000);
  } finally { peer.close(); }
}

/** perchd's process records in a core's daemon folder that mention `text` (this run's fixture folder: their cwd). */
function daemonRecords(port: number, text: string): string[] {
  const dir = `${SCRATCH}/${port}/daemon/history`;
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".json") && fs.readFileSync(path.join(dir, name), "utf8").includes(text));
}

async function command(view: Locator, text: string) {
  const input = view.locator(".xterm-helper-textarea");
  await input.pressSequentially(text, { delay: 5 });
  await input.press("Enter");
}

test.describe("Remote-owned runtimes", () => {
  test.describe.configure({ mode: "serial" });
  let context: BrowserContext;
  let page: Page;
  const sent: Message[] = [];
  const received: Message[] = [];
  let sessionId: string;
  let terminalId: string;
  let workspaceId: string;
  let projectId: string;
  let pid: string;
  let incarnation: string;
  const view = () => page.getByTestId("persistent-agent-terminal");

  test.beforeAll(async ({ browser }) => {
    fs.mkdirSync(fixture);
    fs.writeFileSync(path.join(fixture, "README.md"), "remote runtime fixture\n");
    await configure(true);
    const peer = await Peer.open();
    try {
      const reply = await peer.ask("project.create", { hostId: HOST, path: fixture, name: "Remote runtime fixture" }, 30000);
      expect(reply.type).toBe("workspace.snapshot");
      const workspace = reply.workspaces.find((row: Message) => row.path === fixture);
      workspaceId = workspace.id;
      projectId = workspace.projectId;
    } finally { peer.close(); }
    context = await browser.newContext({ storageState: localStorageState([{ origin: HUB_PAGE, localStorage: [{ name: "perch.onboarding.seen", value: "1" }] }]) });
    page = await context.newPage();
    page.on("websocket", (socket) => {
      socket.on("framesent", ({ payload }) => sent.push(JSON.parse(String(payload))));
      socket.on("framereceived", ({ payload }) => received.push(JSON.parse(String(payload))));
    });
  });

  test.afterAll(async () => {
    await context?.close();
    // Removing the project on the host deletes its sessions and ends what they run there; nothing ran on the hub.
    const peer = await Peer.open().catch(() => null);
    if (peer && projectId) await peer.ask("project.remove", { projectId }, 15000).catch(() => null);
    peer?.send({ type: "hosts.delete", id: HOST });
    await new Promise((resolve) => setTimeout(resolve, 200));
    peer?.close();
    fs.rmSync(fixture, { recursive: true, force: true });
  });

  test("RR1. A remote terminal runs on its host only; the hub never starts it", async () => {
    await page.goto(HUB_PAGE);
    await page.getByTestId("host-switcher").click();
    await page.getByTestId(`host-option-${HOST}`).click();
    const before = await page.evaluate(() => localStorage.getItem("perch.sessionId"));
    await page.evaluate(([host, cwd]) => (window as unknown as { usePerchStore: { getState(): { createSessionOnHost(h: string, c: string, a: string): void } } })
      .usePerchStore.getState().createSessionOnHost(host, cwd, "terminal"), [HOST, fixture]);
    await expect.poll(async () => {
      const now = await page.evaluate(() => localStorage.getItem("perch.sessionId"));
      return now && now !== before ? now : null;
    }, { timeout: 15000 }).not.toBeNull();
    sessionId = (await page.evaluate(() => localStorage.getItem("perch.sessionId")))!;
    await expect(view()).toHaveAttribute("data-terminal-id", /^remote:/, { timeout: 30000 });
    await expect(view()).toHaveAttribute("data-writable", "true");
    terminalId = (await view().getAttribute("data-terminal-id"))!;
    expect(JSON.parse(terminalId.slice("remote:".length))[0]).toBe(HOST);
    await command(view(), "printf 'PID_%s_END\\n' $$");
    await expect(view().locator(".xterm-rows")).toContainText(/PID_\d+_END/);
    pid = (await view().locator(".xterm-rows").innerText()).match(/PID_(\d+)_END/)![1];

    // The remote's perchd keeps it; the hub's daemon has no record of it.
    expect(daemonRecords(7795, fixture).length).toBeGreaterThan(0);
    expect(daemonRecords(7794, fixture)).toEqual([]);
    const peer = await Peer.open();
    try {
      const status = (await peer.ask("agent.lifecycle.get", { sessionId, agentId: "terminal" })).status;
      expect(status.runtimeState).toBe("alive");
      expect(status.runtimeIncarnation).toBeTruthy();
      incarnation = status.runtimeIncarnation;
    } finally { peer.close(); }
  });

  test("RR2. Keys typed while the host is away are never delivered; the same process comes back attach-only", async () => {
    const records = daemonRecords(7795, fixture);
    await configure(false);
    await expect(view()).toContainText("The host is disconnected", { timeout: 15000 });
    await expect(view()).not.toHaveAttribute("data-writable", "true");
    const mark = sent.length;
    await view().locator(".xterm-helper-textarea").pressSequentially("LOSTKEYS", { delay: 5 });
    const peer = await Peer.open();
    try {
      peer.send({ type: "terminal.input", terminalId, data: "HUBKEYS", shared: true });
      expect((await peer.wait((reply) => reply.type === "error")).code).toBe("input_not_delivered");
    } finally { peer.close(); }
    expect(sent.slice(mark).filter((message) => message.type === "terminal.input")).toEqual([]);

    await configure(true);
    await expect(view()).toHaveAttribute("data-writable", "true", { timeout: 30000 });
    // Back: a read first, then an open that can only attach to the process it names. Nothing is stopped or launched.
    const runtime = sent.slice(mark).filter((message) => ["agent.lifecycle.get", "agent.terminal.open", "terminal.kill"].includes(message.type));
    expect(runtime.map((message) => message.type)).toEqual(["agent.lifecycle.get", "agent.terminal.open"]);
    expect(runtime[1]).toMatchObject({ hostId: HOST, expectedIncarnation: incarnation });
    await command(view(), "printf 'AGAIN_%s_END\\n' $$");
    await expect(view().locator(".xterm-rows")).toContainText(`AGAIN_${pid}_END`);
    await expect(view().locator(".xterm-rows")).not.toContainText("LOSTKEYS");
    await expect(view().locator(".xterm-rows")).not.toContainText("HUBKEYS");
    expect(daemonRecords(7795, fixture)).toEqual(records);
  });

  test("RR3. A process that replaced another is never stopped or attached by the old one's name", async () => {
    const peer = await Peer.open();
    try {
      const paneId = `rr3-${Date.now()}`;
      const open = (expectedIncarnation?: string) => {
        const viewId = crypto.randomUUID();
        return peer.ask("terminal.open", { requestId: viewId, viewId, sessionId, hostId: HOST, paneId, cols: 80, rows: 24, ...(expectedIncarnation ? { expectedIncarnation } : {}) });
      };
      const first = await open();
      expect(first.type).toBe("terminal.opened");
      expect(first.terminal.hostId).toBe(HOST);
      const old = first.terminal.runtimeIncarnation;
      expect(old).toBeTruthy();
      const from = peer.messages.length;
      peer.send({ type: "terminal.input", terminalId: first.terminal.id, data: "exit\r" });
      await peer.wait((message) => message.type === "terminal.exit" && message.terminalId === first.terminal.id, from);
      // An attach-only open of the ended process never starts a new one.
      expect((await open(old)).code).toBe("runtime_exited");
      // The ended pane is shown as ended, not restarted; closing it lets the pane hold a new process.
      const ended = await open();
      expect(ended.terminal).toMatchObject({ state: "exited" });
      expect((await peer.ask("terminal.close", { sessionId, hostId: HOST, terminalId: ended.terminal.id, expectedIncarnation: old })).type).toBe("terminal.closed");
      const second = await open();
      expect(second.type).toBe("terminal.opened");
      const now = second.terminal.runtimeIncarnation;
      expect(now).toBeTruthy();
      expect(now).not.toBe(old);
      const stale = await peer.ask("terminal.close", { sessionId, hostId: HOST, terminalId: second.terminal.id, expectedIncarnation: old });
      expect(stale.code).toBe("runtime_incarnation_changed");
      expect((await open(old)).code).toBe("runtime_incarnation_changed");
      const rows = (await peer.ask("terminal.list", { sessionId, hostId: HOST })).terminals;
      expect(rows.find((row: Message) => row.paneId === paneId)).toMatchObject({ state: "running", runtimeIncarnation: now, hostId: HOST });
      expect((await peer.ask("terminal.close", { sessionId, hostId: HOST, terminalId: second.terminal.id, expectedIncarnation: now })).type).toBe("terminal.closed");
    } finally { peer.close(); }
  });

  test("RR4. A close while the host is away, or in flight when it goes, never reports success", async () => {
    const paneId = `rr4-${Date.now()}`;
    const openPane = async (peer: Peer, expectedIncarnation?: string) => {
      const viewId = crypto.randomUUID();
      const reply = await peer.ask("terminal.open", { requestId: viewId, viewId, sessionId, hostId: HOST, paneId, cols: 80, rows: 24, ...(expectedIncarnation ? { expectedIncarnation } : {}) });
      expect(reply.type).toBe("terminal.opened");
      return reply.terminal;
    };
    const first = await Peer.open();
    const second = await Peer.open();
    const remotePid = execFileSync("lsof", ["-nP", "-iTCP:7795", "-sTCP:LISTEN", "-t"]).toString().trim().split("\n")[0];
    try {
      const shell = await openPane(first);
      await configure(false);
      const offline = await first.ask("terminal.close", { sessionId, hostId: HOST, terminalId: shell.id, expectedIncarnation: shell.runtimeIncarnation });
      expect(offline.code).toBe("remote_unavailable");
      first.send({ type: "session.delete", sessionId });
      expect((await first.wait((reply) => reply.code === "host_unavailable")).type).toBe("error");
      // The tab and its view stay: nothing claimed the session ended.
      await expect(page.getByTestId(`tab-${sessionId}`)).toBeVisible();
      await expect(view()).toBeVisible();
      await configure(true);
      await expect(view()).toHaveAttribute("data-writable", "true", { timeout: 30000 });

      // In flight: the remote is paused, so the close is sent but cannot be answered before the host goes.
      const again = await openPane(second, shell.runtimeIncarnation);
      const requestId = crypto.randomUUID();
      process.kill(Number(remotePid), "SIGSTOP");
      let outcome: Message;
      try {
        const reply = second.ask("terminal.close", { requestId, sessionId, hostId: HOST, terminalId: again.id, expectedIncarnation: again.runtimeIncarnation }, 30000);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await configure(false);
        outcome = await reply;
      } finally { process.kill(Number(remotePid), "SIGCONT"); }
      expect(outcome.code).toBe("remote_outcome_unknown");
      await configure(true);
      // Its truth is read, never resent: one answer for that request, and the pane is either gone or the same process.
      const rows = (await second.ask("terminal.list", { sessionId, hostId: HOST })).terminals;
      const row = rows.find((candidate: Message) => candidate.paneId === paneId);
      if (row?.state === "running") expect(row.runtimeIncarnation).toBe(shell.runtimeIncarnation);
      else if (row) expect(["exited", "lost"], JSON.stringify(row)).toContain(row.state);
      expect(second.messages.filter((message) => message.requestId === requestId)).toHaveLength(1);
      if (row?.state === "running") {
        const peer = await Peer.open();
        try {
          const live = await openPane(peer, shell.runtimeIncarnation);
          expect((await peer.ask("terminal.close", { sessionId, hostId: HOST, terminalId: live.id, expectedIncarnation: live.runtimeIncarnation })).type).toBe("terminal.closed");
        } finally { peer.close(); }
      }
    } finally {
      process.kill(Number(remotePid), "SIGCONT");
      first.close();
      second.close();
    }
  });

  test("RR5. Behind one hub, another browser's lease cannot be used, and no view means no typing", async () => {
    await expect(view()).toHaveAttribute("data-writable", "true", { timeout: 30000 });
    const generation = received.filter((message) => message.type === "agent.control" && message.channel === "input" && message.lease).at(-1)?.lease.generation;
    expect(generation).toBeDefined();
    const intruder = await Peer.open();
    try {
      intruder.send({ type: "terminal.input", terminalId, data: "INTRUDER_A", shared: true });
      expect((await intruder.wait((reply) => reply.type === "error")).code).toBe("terminal_view_required");
      const viewId = crypto.randomUUID();
      const opened = await intruder.ask("agent.terminal.open", { requestId: viewId, viewId, sessionId, providerId: "terminal", hostId: HOST, cols: 80, rows: 24 });
      expect(opened.type).toBe("agent.terminal.opened");
      expect(opened.terminalId).toBe(terminalId);
      const from = intruder.messages.length;
      intruder.send({ type: "terminal.input", terminalId, data: "INTRUDER_B", generation });
      expect((await intruder.wait((reply) => reply.type === "error", from)).code).toBe("agent_control_required");
      const stop = await intruder.ask("terminal.kill", { terminalId });
      expect(stop.code).toBe("agent_control_required");
    } finally { intruder.close(); }
    await command(view(), "printf 'STILL_%s_END\\n' $$");
    await expect(view().locator(".xterm-rows")).toContainText(`STILL_${pid}_END`);
    await expect(view().locator(".xterm-rows")).not.toContainText("INTRUDER");
  });

  test("RR6. Run on a remote workspace starts once there and opens its terminal; the same request never runs twice", async () => {
    await page.keyboard.press(process.platform === "darwin" ? "Meta+p" : "Control+Shift+p");
    await page.getByTestId("navigator-input").fill("> echo run-ok");
    await page.getByTestId("navigator-input").press("Enter");
    const dialog = page.getByRole("alertdialog").filter({ hasText: "Run in a new terminal?" });
    await expect(dialog).toContainText(HOST);
    await dialog.getByRole("button", { name: "Run", exact: true }).click();
    await expect.poll(() => sent.some((message) => message.type === "workspace.run"), { timeout: 15000 }).toBe(true);
    const request = sent.find((message) => message.type === "workspace.run")!;
    expect(request).toMatchObject({ workspaceId, command: "echo run-ok" });
    expect(sent.find((message) => message.type === "workspace.run.ask")).toMatchObject({ requestId: request.requestId, workspaceId, command: "echo run-ok" });
    const runSession = `run-${request.requestId}`;
    await expect.poll(() => page.evaluate(() => (window as unknown as { usePerchStore: { getState(): { sessionId: string | null } } }).usePerchStore.getState().sessionId), { timeout: 15000 }).toBe(runSession);
    await expect(view().locator(".xterm-rows")).toContainText("run-ok", { timeout: 30000 });
    expect(daemonRecords(7794, fixture)).toEqual([]);
    const peer = await Peer.open();
    try {
      const resent = await peer.ask("workspace.run", { requestId: request.requestId, workspaceId, command: "echo run-ok" });
      expect(resent.type).toBe("error");
      // Only the browser that asked can answer its question, and only once.
      expect(resent.message).toContain("nothing ran");
      // Resuming a session its host owns (a tab switch, a reload) views it there; the hub never mints one in its place.
      peer.send({ type: "session.resume", sessionId: runSession });
      expect((await peer.wait((reply) => reply.type === "session.created")).sessionId).toBe(runSession);
    } finally { peer.close(); }
  });
});

test.describe("Remote worktree jobs", () => {
  test.describe.configure({ mode: "serial" });
  const repo = path.join(fs.realpathSync(os.tmpdir()), `perch-remote-jobs-${crypto.randomUUID()}`);
  const NAME = `RR7 jobs ${repo.slice(-8)}`;
  let projectId: string;
  let workspaceId: string;
  const checkouts: string[] = [];

  test.beforeAll(async () => {
    fs.mkdirSync(repo);
    fs.writeFileSync(path.join(repo, "README.md"), "jobs fixture\n");
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, input: "" });
    git("init", "-q", "-b", "main");
    git("-c", "user.name=perch", "-c", "user.email=perch@example.invalid", "commit", "-q", "--allow-empty", "-m", "init");
    git("add", "README.md");
    git("-c", "user.name=perch", "-c", "user.email=perch@example.invalid", "commit", "-q", "-m", "readme");
    await configure(true);
    const peer = await Peer.open();
    try {
      const reply = await peer.ask("project.create", { hostId: HOST, path: repo, name: NAME }, 30000);
      expect(reply.type).toBe("workspace.snapshot");
      const workspace = reply.workspaces.find((row: Message) => row.path === repo);
      workspaceId = workspace.id;
      projectId = workspace.projectId;
    } finally { peer.close(); }
  });

  test.afterAll(async () => {
    const peer = await Peer.open().catch(() => null);
    if (peer && projectId) await peer.ask("project.remove", { projectId }, 15000).catch(() => null);
    peer?.send({ type: "hosts.delete", id: HOST });
    await new Promise((resolve) => setTimeout(resolve, 200));
    peer?.close();
    for (const dir of [repo, ...checkouts]) fs.rmSync(dir, { recursive: true, force: true });
  });

  test("RR7. A job runs on the remote under its project, completes there, and a cancel removes its checkout there", async ({ browser }) => {
    const context = await browser.newContext({ storageState: localStorageState([{ origin: HUB_PAGE, localStorage: [{ name: "perch.onboarding.seen", value: "1" }] }]) });
    const page = await context.newPage();
    const peer = await Peer.open();
    const hook = path.join(repo, ".git", "hooks", "post-checkout");
    try {
      await page.goto(HUB_PAGE);
      await page.getByTestId("host-switcher").click();
      await page.getByTestId(`host-option-${HOST}`).click();
      const start = async (branch: string) => {
        const reply = await peer.ask("worktree.job.start", { repoPath: repo, branch, newBranch: true, parentWorkspaceId: workspaceId, hostId: HOST }, 30000);
        expect(reply.type).toBe("worktree.job.started");
        expect(reply.job).toMatchObject({ hostId: HOST, branch });
        expect(reply.job.jobId).toMatch(/^remote:/);
        checkouts.push(reply.job.path);
        return reply.job;
      };

      // A slow checkout: its row shows under the remote project while it runs; Cancel there removes it on the remote.
      fs.writeFileSync(hook, "#!/bin/sh\nsleep 8\n", { mode: 0o755 });
      const slow = await start("rr7-slow");
      const row = page.getByTestId("worktree-job-rr7-slow");
      await expect(row).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[data-testid^="workspace-project-"]').filter({ hasText: NAME }).getByTestId("worktree-job-rr7-slow")).toBeVisible();
      await page.getByTestId("worktree-job-cancel-rr7-slow").click();
      await expect(row).toHaveCount(0, { timeout: 20000 });
      await expect.poll(() => fs.existsSync(slow.path), { timeout: 15000 }).toBe(false);
      expect(execFileSync("git", ["branch"], { cwd: repo, input: "" }).toString()).not.toContain("rr7-slow");
      fs.rmSync(hook, { force: true });

      // A quick one completes on the remote and leaves its list.
      const from = peer.messages.length;
      const done = await start("rr7-done");
      await peer.wait((message) => message.type === "worktree.jobs" && message.hostId === HOST
        && !message.jobs.some((job: Message) => job.branch === "rr7-done"), from, 30000);
      expect(fs.readFileSync(path.join(done.path, "README.md"), "utf8")).toBe("jobs fixture\n");
      await expect(page.getByTestId("worktree-job-rr7-done")).toHaveCount(0);
    } finally {
      fs.rmSync(hook, { force: true });
      peer.close();
      await context.close();
    }
  });
});
