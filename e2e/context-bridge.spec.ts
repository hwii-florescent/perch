/** Isolated, headless Context Bridge workflow. One real Haiku turn per engine. */
import { test, expect } from "@playwright/test";
import { choose } from "./select";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { fixtureRuntimeEnv, cleanupFixtureRuntime } from "./fixtureRuntime";
import { addProject, startFromPanel } from "./projects";
import { firstWorkspaceId, openWorkspaceTool } from "./workspaceTools";
import { MOD, expectDoc } from "./editor";
import { CHEAP_CLAUDE_MODEL, CHEAP_CODEX_MODEL, cheapModelEnv } from "./cheapModel";

test("editor, file, diff and terminal captures reach the same ready agent only on explicit send", async ({ page, context }, testInfo) => {
  const root = path.resolve(__dirname, "..");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "perch-context-"));
  const fixture = path.join(scratch, "workspace"); fs.mkdirSync(fixture);
  const git = (args: string[]) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: fixture, stdio: "pipe", env: { ...process.env, GIT_AUTHOR_NAME: "Perch fixture", GIT_AUTHOR_EMAIL: "fixture@perch.test", GIT_COMMITTER_NAME: "Perch fixture", GIT_COMMITTER_EMAIL: "fixture@perch.test" } });
  fs.writeFileSync(path.join(fixture, "notes.txt"), "original line\n");
  fs.writeFileSync(path.join(fixture, "disk.txt"), "disk context\n");
  git(["init", "-q", "-b", "main"]); git(["add", "."]); git(["commit", "-q", "-m", "fixture"]);
  fs.writeFileSync(path.join(fixture, "notes.txt"), "changed on disk\n");
  fs.writeFileSync(path.join(scratch, "hosts.json"), '{"hosts":[]}');
  fs.writeFileSync(path.join(scratch, "providers.json"), '{"version":1,"providers":[]}');
  fs.writeFileSync(path.join(scratch, "settings.json"), JSON.stringify({ chatMode: "cli", permissionsSetupDismissed: true }));
  const port = await new Promise<number>((resolve) => { const server = net.createServer(); server.listen(0, "127.0.0.1", () => { const port = (server.address() as net.AddressInfo).port; server.close(() => resolve(port)); }); });
  const url = `http://127.0.0.1:${port}`;
  const log = fs.openSync(path.join(scratch, "core.log"), "a");
  let core: ChildProcess | undefined;
  const sent: any[] = [], received: any[] = [], errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => sent.push(JSON.parse(String(payload))));
    socket.on("framereceived", ({ payload }) => received.push(JSON.parse(String(payload))));
  });
  await context.addInitScript(() => {
    if (location.protocol !== "http:" || window !== window.top) return;
    localStorage.setItem("perch.onboarding.seen", "1");
    // Test-only access to the existing app connection, so replay/scope tests
    // exercise exactly the same connection and authority as the visible UI.
    const Native = window.WebSocket;
    const sockets: WebSocket[] = [];
    (window as unknown as { contextSockets: WebSocket[] }).contextSockets = sockets;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        sockets.push(this);
      }
    };
  });
  async function rpc(message: Record<string, unknown>) {
    return page.evaluate((message) => new Promise<any>((resolve, reject) => {
      const socket = (window as unknown as { contextSockets: WebSocket[] }).contextSockets.find((candidate) => candidate.readyState === WebSocket.OPEN)!;
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => { socket.removeEventListener("message", listener); reject(new Error("RPC timed out")); }, 15_000);
      function listener(event: MessageEvent) {
        const reply = JSON.parse(String(event.data));
        if (reply.requestId !== requestId) return;
        clearTimeout(timer); socket.removeEventListener("message", listener); resolve(reply);
      }
      socket.addEventListener("message", listener);
      socket.send(JSON.stringify({ ...message, requestId }));
    }), message);
  }
  const dialog = page.getByTestId("context-bridge");
  const prepared = dialog.getByLabel("Prepared context", { exact: true });
  try {
    core = spawn(path.join(root, "target/debug/perch-core"), ["--port", String(port), "--db-path", path.join(scratch, "history.sqlite"), "--hosts-path", path.join(scratch, "hosts.json"), "--providers-path", path.join(scratch, "providers.json")], { cwd: root, env: { ...process.env, ...fixtureRuntimeEnv(scratch), PERCH_NO_LOGIN_PATH: "1", ANTHROPIC_MODEL: CHEAP_CLAUDE_MODEL, RUST_LOG: "info" }, stdio: ["ignore", log, log] });
    await expect.poll(async () => { if (core?.exitCode !== null) throw new Error("Core exited"); try { return (await fetch(url)).ok; } catch { return false; } }, { timeout: 20_000 }).toBe(true);
    await page.goto(url, { waitUntil: "networkidle" });
    await addProject(page, fixture);
    const project = page.locator(".workspace-project").filter({ hasText: "workspace" });
    const workspaceId = await firstWorkspaceId(project);
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click();
    const editor = page.getByTestId("workspace-file-editor");
    await expectDoc(editor, "changed on disk\n");
    await editor.click(); await editor.press(`${MOD}+a`); await editor.pressSequentially("unsaved bridge selection");
    await editor.press(`${MOD}+a`);
    await editor.click({ button: "right" });
    await page.getByTestId("editor-menu-ask-agent").click();
    await expect(prepared).toHaveValue(/UNSAVED draft.*[\s\S]*unsaved bridge selection/);
    await expect(prepared).toHaveValue(/notes.txt:1-1/);
    expect(fs.readFileSync(path.join(fixture, "notes.txt"), "utf8")).toBe("changed on disk\n");
    await expect(dialog.getByRole("button", { name: "Send to agent", exact: true })).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath("context-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    const targets = await dialog.locator("button, select, textarea").evaluateAll((controls) => controls.map((control) => ({ label: control.getAttribute("aria-label") ?? control.textContent, height: control.getBoundingClientRect().height })));
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.filter((target) => target.height < 44)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("context-mobile.png") });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.setViewportSize({ width: 1400, height: 900 });
    expect(sent.filter((message) => message.type === "context.send")).toHaveLength(0);

    // Explorer reuses the unsaved draft rather than silently reading disk.
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click({ button: "right" });
    await page.getByTestId("file-menu-ask-agent").click();
    await expect(prepared).toHaveValue(/UNSAVED draft.*[\s\S]*unsaved bridge selection/);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    await openWorkspaceTool(page, workspaceId, "gitReview");
    const review = page.getByTestId("workspace-git-review");
    await expect(review.getByTestId("git-diff")).toContainText("changed on disk");
    await choose(review.getByTestId("git-diff-file-select"), "notes.txt");
    await review.getByRole("button", { name: "Ask agent about diff…", exact: true }).click();
    await expect(prepared).toHaveValue(/Captured Git diff: notes.txt[\s\S]*changed on disk/);
    await expect(prepared).not.toHaveValue(/unsaved bridge selection/);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    const line = page.locator('[data-testid="git-diff-line"][data-side="new"]').filter({ hasText: "changed on disk" }).first();
    await line.click();
    await page.getByRole("button", { name: "Ask agent about lines…", exact: true }).click();
    await expect(prepared).toHaveValue(/Selected new lines 1–1/);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    // The disk packet is read through the workspace service and checked again
    // on send, before any target control or native input is touched.
    const diskPreview = await rpc({ type: "context.preview", workspaceId, source: { kind: "file", path: "disk.txt" }, instruction: "" });
    fs.writeFileSync(path.join(fixture, "disk.txt"), "new disk context\n");
    const stale = await rpc({ type: "context.send", workspaceId, source: { kind: "file", path: "disk.txt" }, instruction: "", digest: diskPreview.packet.digest, targetSessionId: "not-an-agent", operationId: crypto.randomUUID() });
    expect(stale.message).toContain("changed since preview");
    const escaped = await rpc({ type: "context.preview", workspaceId, source: { kind: "file", path: "../hosts.json" }, instruction: "" });
    expect(escaped.type).toBe("error");
    const crossed = await rpc({ type: "context.preview", workspaceId, source: { kind: "terminal", sessionId: "missing", text: "failure" }, instruction: "" });
    expect(crossed.type).toBe("error");

    // Explicitly start one cheap Claude CLI, then check its banner before the
    // first and only model prompt. The bridge itself never creates a session.
    await page.getByTestId("workspace-tools-toggle").click();
    await page.getByTestId("tab-new").click();
    await page.getByTestId("new-session-provider-claude").click();
    const terminal = page.getByTestId("persistent-agent-terminal");
    await expect(terminal).toHaveAttribute("data-controlling", "true");
    await expect(terminal.locator(".xterm-rows")).toContainText(/bypass permissions on|Yes, I trust this folder/, { timeout: 30_000 });
    await page.waitForTimeout(300);
    const startup = await terminal.locator(".xterm-rows").innerText();
    if (startup.includes("Yes, I trust this folder")) {
      if (startup.includes("❯ No, exit")) await terminal.locator(".xterm-helper-textarea").press("ArrowDown");
      await expect(terminal.locator(".xterm-rows")).toContainText("❯ Yes, I trust this folder");
      await terminal.locator(".xterm-helper-textarea").press("Enter");
    }
    await expect(terminal.locator(".xterm-rows")).toContainText("bypass permissions on", { timeout: 30_000 });
    await expect(terminal.locator(".xterm-rows")).toContainText(/Haiku 4.5/i);
    const opened = received.findLast((message) => message.type === "agent.terminal.opened");
    const targetSessionId = opened.status.key.sessionId;
    expect(opened.status.key.workspaceId).toBe(workspaceId);
    await page.getByTestId(`tab-${targetSessionId}`).click();
    await expect(terminal).toBeVisible();

    // A rendered selection is captured without parsing raw ANSI or taking
    // input control. Real pointer selection exercises xterm's selection model.
    const screen = (await terminal.locator(".xterm-screen").boundingBox())!;
    await page.mouse.move(screen.x + 5, screen.y + 5);
    await page.mouse.down();
    await page.mouse.move(screen.x + Math.min(500, screen.width - 10), screen.y + 80, { steps: 12 });
    await page.mouse.up();
    await page.mouse.click(screen.x + 50, screen.y + 40, { button: "right" });
    await page.getByRole("button", { name: "Ask agent about selection…", exact: true }).click();
    await expect(prepared).toHaveValue(/Captured terminal selection/);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    // A failed send must preserve a typed CLI draft and release any input
    // lease it borrowed. Shared typing and the resize lease remain untouched.
    const probeSource = { kind: "editor", path: "notes.txt", text: "context probe", startLine: 1, endLine: 1, dirty: true };
    const probe = await rpc({ type: "context.preview", workspaceId, source: probeSource, instruction: "" });
    const lifecycle = { sessionId: targetSessionId, workspaceId, agentId: "claude" };
    const before = await rpc({ type: "agent.lifecycle.get", ...lifecycle });
    if (before.status.inputOwner) await rpc({ type: "agent.control.release", ...lifecycle, channel: "input", generation: before.status.inputOwner.generation });
    await terminal.locator(".xterm-helper-textarea").pressSequentially("bridge_unsent_draft");
    await expect(terminal.locator(".xterm-rows")).toContainText("bridge_unsent_draft");
    const draftRejected = await rpc({ type: "context.send", workspaceId, source: probeSource, instruction: "", digest: probe.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
    expect(draftRejected.type).toBe("error");
    expect(draftRejected.message).toContain("draft or dialog");
    expect(execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations"], { encoding: "utf8" }).trim()).toBe("0");
    const after = await rpc({ type: "agent.lifecycle.get", ...lifecycle });
    expect(after.status.inputOwner).toBeUndefined();
    expect(after.status.resizeOwner).toEqual(before.status.resizeOwner);
    await expect(terminal.locator(".xterm-rows")).toContainText("bridge_unsent_draft");
    await terminal.locator(".xterm-helper-textarea").press("Control+u");

    // A valid source from another workspace must not authorize this target.
    const other = path.join(scratch, "other"); fs.mkdirSync(other); fs.writeFileSync(path.join(other, "note.txt"), "other workspace");
    await addProject(page, other);
    const otherId = await firstWorkspaceId(page.locator(".workspace-project").filter({ hasText: "other" }));
    const otherPreview = await rpc({ type: "context.preview", workspaceId: otherId, source: { kind: "file", path: "note.txt" }, instruction: "" });
    const wrongNest = await rpc({ type: "context.send", workspaceId: otherId, source: { kind: "file", path: "note.txt" }, instruction: "", digest: otherPreview.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
    expect(wrongNest.message).toContain("this exact workspace");

    // Actual integrated send from an unsaved editor selection.
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click();
    await expectDoc(editor, "unsaved bridge selection");
    await page.getByRole("button", { name: "Ask agent…", exact: true }).click();
    const marker = `BRIDGE_OK_${Date.now()}`;
    await dialog.getByLabel("Question for agent", { exact: true }).fill(`Do not use tools, execute commands, or modify files. If the excerpt contains unsaved bridge selection, reply exactly ${marker}.`);
    await expect(prepared).toHaveValue(new RegExp(marker));
    await choose(dialog.getByLabel("Agent in this workspace", { exact: true }), targetSessionId);
    await expect(dialog.getByRole("button", { name: "Send to agent", exact: true })).toBeEnabled();
    const sendsBefore = sent.filter((message) => message.type === "context.send").length;
    await dialog.getByRole("button", { name: "Send to agent", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("Context delivered", { timeout: 20_000 });
    const submitted = sent.filter((message) => message.type === "context.send").at(-1);
    expect(sent.filter((message) => message.type === "context.send")).toHaveLength(sendsBefore + 1);
    await dialog.getByRole("button", { name: "Open agent", exact: true }).click();
    await expect(page.getByTestId(`tab-${targetSessionId}`)).toHaveClass(/tab-bar__tab--active/);
    await expect(terminal.locator(".xterm-helper-textarea")).toBeFocused();
    await expect(terminal.locator(".xterm-rows")).toContainText(marker, { timeout: 90_000 });
    await expect.poll(() => received.filter((message) => message.type === "agent.ui.snapshot").some((message) => message.snapshot.messages.some((item: any) => item.role === "assistant" && item.text.includes(marker))), { timeout: 90_000 }).toBe(true);
    await expect.poll(() => received.findLast((message) => message.type === "agent.ui.snapshot")?.snapshot.running, { timeout: 20_000 }).toBe(false);
    // A replay of the exact operation is acknowledged, never dispatched twice.
    const replay = await rpc(submitted);
    expect(replay.type).toBe("agent.ui.result");
    expect(replay.accepted).toBe(true);
    expect(execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations WHERE state = 'delivered'"], { encoding: "utf8" }).trim()).toBe("1");
    const snapshots = received.filter((message) => message.type === "agent.ui.snapshot");
    expect(snapshots.at(-1).snapshot.messages.filter((item: any) => item.role === "user" && item.text.includes(marker))).toHaveLength(1);
    expect(fs.readFileSync(path.join(fixture, "notes.txt"), "utf8")).toBe("changed on disk\n");
    // Claude exits into its existing login shell. Never dispatch a packet
    // to that shell just because the saved launcher still says "claude".
    await terminal.locator(".xterm-helper-textarea").pressSequentially("/exit");
    await terminal.locator(".xterm-helper-textarea").press("Enter");
    await expect.poll(async () => {
      const result = await rpc({ type: "context.preview", workspaceId, source: probeSource, instruction: "" });
      return result.agents.find((agent: any) => agent.sessionId === targetSessionId)?.canSend;
    }).toBe(false);
    const shellRejected = await rpc({ type: "context.send", workspaceId, source: probeSource, instruction: "", digest: probe.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
    expect(shellRejected.type).toBe("error");
    expect(fs.readFileSync(path.join(fixture, "notes.txt"), "utf8")).toBe("changed on disk\n");

    // The CLI is gone, but its login shell still owns the tab.
    const tab = page.getByTestId(`tab-${targetSessionId}`);
    await expect(tab).toBeVisible();
    await expect(page.locator(".terminal__exited")).toHaveCount(0);
    await page.evaluate((id) => {
      const socket = (window as unknown as { contextSockets: WebSocket[] }).contextSockets.find((candidate) => candidate.readyState === WebSocket.OPEN)!;
      socket.send(JSON.stringify({ type: "session.delete", sessionId: id }));
    }, targetSessionId);
    await expect(tab).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    if (core && core.exitCode === null && core.signalCode === null) { const child = core; await new Promise<void>((resolve) => { child.once("exit", () => resolve()); child.kill("SIGKILL"); }); }
    await cleanupFixtureRuntime(root, scratch);
    await page.screenshot({ path: testInfo.outputPath("final-state.png") }).catch(() => {});
    await testInfo.attach("visible-state", { body: await page.locator("body").innerText().catch(() => "unavailable"), contentType: "text/plain" });
    fs.closeSync(log);
    await testInfo.attach("core.log", { body: fs.readFileSync(path.join(scratch, "core.log")), contentType: "text/plain" });
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test("the Ask agent dialog runs from its stock package; a clone in its place prepares the same context and delivers only on its Send, and an edit changes only the clone", async ({ page, context }, testInfo) => {
  const root = path.resolve(__dirname, "..");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "perch-context-clone-"));
  const fixture = path.join(scratch, "workspace"); fs.mkdirSync(fixture);
  fs.writeFileSync(path.join(fixture, "notes.txt"), "clone bridge line\n");
  fs.writeFileSync(path.join(scratch, "hosts.json"), '{"hosts":[]}');
  fs.writeFileSync(path.join(scratch, "providers.json"), '{"version":1,"providers":[]}');
  fs.writeFileSync(path.join(scratch, "settings.json"), JSON.stringify({ chatMode: "cli", permissionsSetupDismissed: true }));
  const port = await new Promise<number>((resolve) => { const server = net.createServer(); server.listen(0, "127.0.0.1", () => { const port = (server.address() as net.AddressInfo).port; server.close(() => resolve(port)); }); });
  const url = `http://127.0.0.1:${port}`;
  const log = fs.openSync(path.join(scratch, "core.log"), "a");
  let core: ChildProcess | undefined;
  const sent: any[] = [], errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (socket) => socket.on("framesent", ({ payload }) => sent.push(JSON.parse(String(payload)))));
  await context.addInitScript(() => { if (location.protocol === "http:") localStorage.setItem("perch.onboarding.seen", "1"); });
  /** `mods.set` on a short-lived socket of the page's origin; the reply's error, or null. */
  const modsSet = (body: Record<string, unknown>) => page.evaluate((body) => new Promise<string | null>((resolve, reject) => {
    const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws`);
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => { ws.close(); reject(new Error("mods.set timed out")); }, 10_000);
    ws.onopen = () => ws.send(JSON.stringify({ type: "mods.set", requestId, ...body }));
    ws.onmessage = (event) => {
      const answer = JSON.parse(event.data);
      if (answer.type !== "mods.state" || answer.requestId !== requestId) return;
      clearTimeout(timer); ws.close(); resolve(answer.error ?? null);
    };
  }), body);
  const dialog = page.getByTestId("context-bridge");
  const prepared = dialog.getByLabel("Prepared context", { exact: true });
  const copy = page.locator('[data-testid="mod-view-e2e-my-bridge"]');
  const sends = () => sent.filter((message) => message.type === "context.send").length;
  /** Opens the dialog on the editor's whole selection. */
  const ask = async () => {
    const editor = page.getByTestId("workspace-file-editor");
    await editor.click(); await editor.press(`${MOD}+a`);
    await editor.click({ button: "right" });
    await page.getByTestId("editor-menu-ask-agent").click();
    await expect(prepared).toHaveValue(/clone bridge line/, { timeout: 15000 });
    await expect(prepared).toHaveValue(/notes.txt:1-1/);
  };
  try {
    // Stock settings for the core: its mods and layouts sit beside its database.
    core = spawn(path.join(root, "target/debug/perch-core"), ["--port", String(port), "--db-path", path.join(scratch, "history.sqlite"), "--hosts-path", path.join(scratch, "hosts.json"), "--providers-path", path.join(scratch, "providers.json")], { cwd: root, env: { ...process.env, ...fixtureRuntimeEnv(scratch), PERCH_NO_LOGIN_PATH: "1", ANTHROPIC_MODEL: CHEAP_CLAUDE_MODEL, RUST_LOG: "info" }, stdio: ["ignore", log, log] });
    await expect.poll(async () => { if (core?.exitCode !== null) throw new Error("Core exited"); try { return (await fetch(url)).ok; } catch { return false; } }, { timeout: 20_000 }).toBe(true);
    await page.goto(url, { waitUntil: "networkidle" });
    await addProject(page, fixture);
    const workspaceId = await firstWorkspaceId(page.locator(".workspace-project").filter({ hasText: "workspace" }));
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click();
    await expectDoc(page.getByTestId("workspace-file-editor"), "clone bridge line\n");

    // Stock: the dialog prepares the selection and sends nothing on Cancel.
    await ask();
    await expect(copy).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    // The untouched clone, chosen in its place: the same prepared context, still nothing sent without an agent or Send.
    expect(await modsSet({ id: "stock:context-bridge", op: "clone", as: "e2e-my-bridge" })).toBeNull();
    const shipped = fs.readFileSync(path.join(scratch, "mods", "e2e-my-bridge", "main.js"), "utf8");
    await expect.poll(() => modsSet({ id: "stock:context-bridge", op: "use", target: "e2e-my-bridge" }), { timeout: 15000 }).toBeNull();
    await ask();
    await expect(copy).toHaveCount(1);
    await expect(dialog.getByRole("button", { name: "Send to agent", exact: true })).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(sends()).toBe(0);

    // An edit to the clone shows the next time it opens; Perch's own source is untouched.
    const main = path.join(scratch, "mods", "e2e-my-bridge", "main.js");
    expect(shipped).toContain('"Ask agent about this"');
    fs.writeFileSync(main, shipped.replace('"Ask agent about this"', '"My ask agent"'));
    await expect(async () => {
      if (!(await dialog.count())) await ask();
      await expect(dialog.getByText("My ask agent", { exact: true })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15000 });
    expect(await (await page.request.get(`${url}/stock-ui/context-bridge/main.js`)).text()).toBe(shipped);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    // One cheap Claude CLI, started by the person and checked by its banner before the only prompt.
    await page.getByTestId("tab-new").click();
    await page.getByTestId("new-session-provider-claude").click();
    const terminal = page.getByTestId("persistent-agent-terminal");
    await expect(terminal).toHaveAttribute("data-controlling", "true", { timeout: 15000 });
    await expect(terminal.locator(".xterm-rows")).toContainText(/bypass permissions on|Yes, I trust this folder/, { timeout: 30_000 });
    await page.waitForTimeout(300);
    if ((await terminal.locator(".xterm-rows").innerText()).includes("Yes, I trust this folder")) {
      if ((await terminal.locator(".xterm-rows").innerText()).includes("❯ No, exit")) await terminal.locator(".xterm-helper-textarea").press("ArrowDown");
      await expect(terminal.locator(".xterm-rows")).toContainText("❯ Yes, I trust this folder");
      await terminal.locator(".xterm-helper-textarea").press("Enter");
    }
    await expect(terminal.locator(".xterm-rows")).toContainText("bypass permissions on", { timeout: 30_000 });
    await expect(terminal.locator(".xterm-rows")).toContainText(/Haiku 4.5/i);
    const targetSessionId = await terminal.getAttribute("data-session-id");
    expect(targetSessionId).toBeTruthy();

    // The clone's Send is the only send: one context.send, delivered once to the chosen agent.
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click();
    await ask();
    await expect(copy).toHaveCount(1);
    const marker = `CLONE_BRIDGE_OK_${Date.now()}`;
    await dialog.getByLabel("Question for agent", { exact: true }).fill(`Do not use tools, execute commands, or modify files. If the excerpt contains clone bridge line, reply exactly ${marker}.`);
    await choose(dialog.getByLabel("Agent in this workspace", { exact: true }), targetSessionId!);
    await expect(dialog.getByRole("button", { name: "Send to agent", exact: true })).toBeEnabled();
    expect(sends()).toBe(0);
    await dialog.getByRole("button", { name: "Send to agent", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("Context delivered", { timeout: 20_000 });
    expect(sends()).toBe(1);
    await dialog.getByRole("button", { name: "Open agent", exact: true }).click();
    await expect(terminal.locator(".xterm-rows")).toContainText(marker, { timeout: 90_000 });
    expect(execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations WHERE state = 'delivered'"], { encoding: "utf8" }).trim()).toBe("1");

    // Back to stock: Perch's own dialog, without the clone's edit.
    expect(await modsSet({ id: "stock:context-bridge", op: "use", target: "" })).toBeNull();
    await openWorkspaceTool(page, workspaceId, "files");
    await page.getByTestId("workspace-file-entry-notes.txt").click();
    await ask();
    await expect(copy).toHaveCount(0);
    await expect(dialog.getByText("My ask agent", { exact: true })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(sends()).toBe(1);
    expect(fs.readFileSync(path.join(fixture, "notes.txt"), "utf8")).toBe("clone bridge line\n");
    const tab = page.getByTestId(`tab-${targetSessionId}`);
    await tab.hover();
    await page.getByTestId(`tab-close-${targetSessionId}`).click();
    await page.getByTestId("confirm-accept").click();
    await expect(tab).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    if (core && core.exitCode === null && core.signalCode === null) { const child = core; await new Promise<void>((resolve) => { child.once("exit", () => resolve()); child.kill("SIGKILL"); }); }
    await cleanupFixtureRuntime(root, scratch);
    fs.closeSync(log);
    await testInfo.attach("core.log", { body: fs.readFileSync(path.join(scratch, "core.log")), contentType: "text/plain" });
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

/** A 1×1 PNG, as WebKit's picture of an element would be (base64). */
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * One isolated core and page for a bridge check: scratch settings, DB, hosts and perchd; `env` is added to the core's
 * environment (a provider's cheap-model pin). `run` gets the page's own connection as `rpc`, what it received, and the
 * workspace. Everything it started is stopped and removed after.
 */
async function withCore(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext, testInfo: import("@playwright/test").TestInfo, env: NodeJS.ProcessEnv, run: (bridge: { rpc: (message: Record<string, unknown>) => Promise<any>; received: any[]; workspaceId: string; fixture: string; scratch: string }) => Promise<void>, launchPath = process.env.PATH) {
  const root = path.resolve(__dirname, "..");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "perch-context-"));
  const fixture = path.join(scratch, "workspace"); fs.mkdirSync(fixture);
  fs.writeFileSync(path.join(fixture, "README.md"), "fixture\n");
  fs.writeFileSync(path.join(scratch, "hosts.json"), '{"hosts":[]}');
  fs.writeFileSync(path.join(scratch, "providers.json"), '{"version":1,"providers":[]}');
  fs.writeFileSync(path.join(scratch, "settings.json"), JSON.stringify({ chatMode: "cli", permissionsSetupDismissed: true }));
  const port = await new Promise<number>((resolve) => { const server = net.createServer(); server.listen(0, "127.0.0.1", () => { const port = (server.address() as net.AddressInfo).port; server.close(() => resolve(port)); }); });
  const url = `http://127.0.0.1:${port}`;
  const log = fs.openSync(path.join(scratch, "core.log"), "a");
  let core: ChildProcess | undefined;
  const received: any[] = [], errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => received.push(JSON.parse(String(payload)))));
  await context.addInitScript((directory) => {
    if (location.protocol !== "http:" || window !== window.top) return;
    localStorage.setItem("perch.onboarding.seen", "1");
    localStorage.setItem("perch.dirBrowser.lastPath.local", directory);
    const Native = window.WebSocket;
    const sockets: WebSocket[] = [];
    (window as unknown as { contextSockets: WebSocket[] }).contextSockets = sockets;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); sockets.push(this); }
    };
  }, fixture);
  const rpc = (message: Record<string, unknown>) => page.evaluate((message) => new Promise<any>((resolve, reject) => {
    const socket = (window as unknown as { contextSockets: WebSocket[] }).contextSockets.find((candidate) => candidate.readyState === WebSocket.OPEN)!;
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => { socket.removeEventListener("message", listener); reject(new Error("RPC timed out")); }, 15_000);
    function listener(event: MessageEvent) {
      const reply = JSON.parse(String(event.data));
      if (reply.requestId !== requestId) return;
      clearTimeout(timer); socket.removeEventListener("message", listener); resolve(reply);
    }
    socket.addEventListener("message", listener);
    socket.send(JSON.stringify({ ...message, requestId }));
  }), message);
  let failed: unknown;
  try {
    core = spawn(path.join(root, "target/debug/perch-core"), ["--port", String(port), "--db-path", path.join(scratch, "history.sqlite"), "--hosts-path", path.join(scratch, "hosts.json"), "--providers-path", path.join(scratch, "providers.json")], { cwd: root, env: { ...process.env, ...fixtureRuntimeEnv(scratch), PERCH_NO_LOGIN_PATH: "1", RUST_LOG: "info", ...env, PATH: launchPath }, stdio: ["ignore", log, log] });
    await expect.poll(async () => { if (core?.exitCode !== null) throw new Error("Core exited"); try { return (await fetch(url)).ok; } catch { return false; } }, { timeout: 20_000 }).toBe(true);
    await page.goto(url, { waitUntil: "networkidle" });
    await addProject(page, fixture);
    const workspaceId = await firstWorkspaceId(page.locator(".workspace-project").filter({ hasText: "workspace" }));
    await run({ rpc, received, workspaceId, fixture, scratch });
    expect(errors).toEqual([]);
  } catch (error) {
    failed = error;
    throw error;
  } finally {
    // End the agents this test started, so the daemon's teardown finds no live runtime.
    for (const id of new Set(received.filter((message) => message.type === "agent.terminal.opened").map((message) => message.status.key.sessionId))) {
      await page.evaluate((id) => (window as unknown as { contextSockets: WebSocket[] }).contextSockets.find((socket) => socket.readyState === WebSocket.OPEN)?.send(JSON.stringify({ type: "session.delete", sessionId: id })), id).catch(() => {});
    }
    await page.waitForTimeout(2_000);
    if (core && core.exitCode === null && core.signalCode === null) { const child = core; await new Promise<void>((resolve) => { child.once("exit", () => resolve()); child.kill("SIGKILL"); }); }
    // A teardown failure must not hide the test's own.
    await cleanupFixtureRuntime(root, scratch).catch((error) => { if (!failed) throw error; console.error(error); });
    await page.screenshot({ path: testInfo.outputPath("final-state.png") }).catch(() => {});
    fs.closeSync(log);
    await testInfo.attach("core.log", { body: fs.readFileSync(path.join(scratch, "core.log")), contentType: "text/plain" });
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

/** The session id of the agent terminal the UI opened last. */
function openedSession(received: any[]): string {
  return received.findLast((message) => message.type === "agent.terminal.opened").status.key.sessionId;
}

test("browser notes reach a ready Claude only on Send, with the person's words apart from the page's", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one real Haiku turn: the notes are the core's, not the engine's");
  await withCore(page, context, testInfo, { ANTHROPIC_MODEL: CHEAP_CLAUDE_MODEL }, async ({ rpc, received, workspaceId, scratch }) => {
    // Notes as the desktop window saves a pick: the element the page script gave and its picture.
    const pageUrl = "http://127.0.0.1:5173/settings?token=abc";
    const pageKey = `${workspaceId}\n\u0000browser\n${pageUrl}`;
    const element = (name: string) => ({ tag: "button", role: "button", name, selector: `main > button.${name.toLowerCase()}`, text: name, html: `<button class="${name.toLowerCase()}" onclick="steal()">${name}</button>`, styles: { color: "rgb(0, 0, 0)" }, attributes: { class: name.toLowerCase(), onclick: "steal()" }, box: [10, 20, 120, 30], secret: false });
    const saved: string[] = [];
    for (const name of ["Save", "Cancel"]) {
      const reply = await rpc({ type: "browser.notes.save", workspaceId, pageKey, url: pageUrl, title: "Settings", element: element(name), picture: PIXEL });
      expect(reply.type, JSON.stringify(reply)).toBe("browser.notes.result");
      saved.push(reply.saved);
    }
    const pageId = (await rpc({ type: "browser.notes.list", workspaceId, pageKey })).pageId;
    const drawn = await rpc({ type: "browser.notes.save", workspaceId, pageKey, id: saved[0], comment: "Make the Save button green", intent: "fix", strokes: [{ tool: "box", points: [[0.1, 0.1], [0.9, 0.9]] }] });
    expect(drawn.notes.find((note: any) => note.id === saved[0]).hasDrawing).toBe(true);

    // Start one cheap Claude CLI and check its banner before the only prompt.
    await startFromPanel(page, { agent: "claude", where: "workspace" });
    const terminal = page.getByTestId("persistent-agent-terminal");
    await expect(terminal.locator(".xterm-rows")).toContainText(/bypass permissions on|Yes, I trust this folder/, { timeout: 30_000 });
    if ((await terminal.locator(".xterm-rows").innerText()).includes("Yes, I trust this folder")) {
      await expect(terminal.locator(".xterm-rows")).toContainText("❯ Yes, I trust this folder");
      await terminal.locator(".xterm-helper-textarea").press("Enter");
    }
    await expect(terminal.locator(".xterm-rows")).toContainText("bypass permissions on", { timeout: 30_000 });
    await expect(terminal.locator(".xterm-rows")).toContainText(/Haiku 4.5/i);
    const targetSessionId = openedSession(received);

    // Preview: the person's words under "Your notes", the page's inside the untrusted block, no token, no handler.
    const marker = `NOTES_OK_${Date.now()}`;
    const source = { kind: "browser", pageId, noteIds: saved };
    const instruction = `Do not use tools, execute commands, or modify files. If my notes ask to make the Save button green, reply exactly ${marker}.`;
    const preview = await rpc({ type: "context.preview", workspaceId, source, instruction });
    const markdown: string = preview.packet.markdown;
    expect(markdown).toContain("Your notes:\n1. [fix] Make the Save button green");
    expect(markdown).not.toContain("token=abc");
    expect(markdown).not.toContain("steal()");
    expect(markdown).toMatch(/-drawing\.png/);
    await expect.poll(async () => (await rpc({ type: "context.preview", workspaceId, source, instruction })).agents.find((agent: any) => agent.sessionId === targetSessionId)?.canSend, { timeout: 20_000 }).toBe(true);
    expect((await rpc({ type: "browser.notes.list", workspaceId, pageKey })).notes.every((note: any) => !note.sent), "a preview sends nothing").toBe(true);

    // Send: once; Claude reads the notes and answers.
    const delivered = await rpc({ type: "context.send", workspaceId, source, instruction, digest: preview.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
    expect(delivered.type, JSON.stringify(delivered)).toBe("agent.ui.result");
    await expect(terminal.locator(".xterm-rows")).toContainText(marker, { timeout: 90_000 });
    await expect.poll(() => received.filter((message) => message.type === "agent.ui.snapshot").some((message) => message.snapshot.messages.some((item: any) => item.role === "assistant" && item.text.includes(marker))), { timeout: 90_000 }).toBe(true);
    expect((await rpc({ type: "browser.notes.list", workspaceId, pageKey })).notes.every((note: any) => note.sent)).toBe(true);
    expect(execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations WHERE state = 'delivered'"], { encoding: "utf8" }).trim()).toBe("1");
  });
});

// Direct send to Codex, Pi and OMP (DECISIONS 2026-11-30, D3): a half-typed draft survives a refused send, and an empty
// prompt takes the context. One luna turn each; the model is checked on screen before it.
for (const provider of ["codex", "pi", "omp"] as const) {
  test(`${provider} keeps a half-typed draft when a send is refused, and takes the context once its prompt is empty`, async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "the CLI's draft is the engine's concern only through the terminal");
    // Pi and OMP read the same config-home variable in different formats: Pi gets its overlay through a launcher shim.
    const shim = fs.mkdtempSync(path.join(os.tmpdir(), "perch-context-bin-"));
    let launchPath = process.env.PATH;
    let env: NodeJS.ProcessEnv = {};
    // The person's own OMP settings stay as they were (the fixture works in a copy).
    const ompConfig = path.join(os.homedir(), ".omp", "agent", "config.yml");
    const ompBefore = provider === "omp" ? fs.readFileSync(ompConfig, "utf8") : "";
    if (provider === "pi") {
      const quote = (value: string) => "'" + value.replace(/'/g, "'\"'\"'") + "'";
      const piHome = cheapModelEnv("pi", shim).PI_CODING_AGENT_DIR!;
      // The installed Pi, not a Perch command shim (`<…>.shell/bin`) of a Perch this test may itself run under: that
      // shim looks Pi up on PATH again and would find this one.
      const searched = (process.env.PATH ?? "").split(":").filter((dir) => !dir.endsWith(".shell/bin")).join(":");
      const realPi = execFileSync("sh", ["-c", "command -v pi"], { encoding: "utf8", env: { ...process.env, PATH: searched } }).trim();
      fs.writeFileSync(path.join(shim, "pi"), `#!/bin/sh\nexport PI_CODING_AGENT_DIR=${quote(piHome)}\nexec ${quote(realPi)} "$@"\n`, { mode: 0o700 });
      launchPath = `${shim}:${process.env.PATH}`;
    } else {
      env = cheapModelEnv(provider, shim);
    }
    try {
      await withCore(page, context, testInfo, env, async ({ rpc, received, workspaceId, scratch }) => {
        await startFromPanel(page, { agent: provider, where: "workspace" });
        const terminal = page.getByTestId("persistent-agent-terminal");
        const rows = terminal.locator(".xterm-rows");
        await expect(terminal).toHaveAttribute("data-controlling", "true", { timeout: 30_000 });
        if (provider === "omp") {
          // First run in the fixture's copy of its home: skip the setup (kept in that copy's settings). OMP may draw its
          // prompt, model banner included, before it opens the setup, so the banner does not mean there is none.
          await expect(rows).toContainText("Setup step", { timeout: 30_000 }).then(() => terminal.locator(".xterm-helper-textarea").press("Escape"), () => {});
        }
        if (provider === "codex") {
          await expect(rows).toContainText(/Do you trust the contents|To get started|OpenAI Codex/i, { timeout: 30_000 });
          if ((await rows.innerText()).includes("Do you trust the contents")) await terminal.locator(".xterm-helper-textarea").press("Enter");
          // The fixture's home is a copy: the person's hooks are not trusted there, and none runs.
          await expect(rows).toContainText(/Hooks need review|gpt-5\.6-luna/i, { timeout: 30_000 });
          if ((await rows.innerText()).includes("Hooks need review")) {
            await terminal.locator(".xterm-helper-textarea").press("ArrowDown");
            await terminal.locator(".xterm-helper-textarea").press("ArrowDown");
            await expect(rows).toContainText(/›\s*3\. Continue without trusting/);
            await terminal.locator(".xterm-helper-textarea").press("Enter");
          }
        }
        // Fail before any paid turn if the cheap-model pin did not take.
        // Codex and Pi write `GPT-5.6-Luna`, OMP `GPT-5.6 Luna`.
        await expect(rows).toContainText(new RegExp(CHEAP_CODEX_MODEL.replace(/\./g, "\\.").replace("-luna", "[- ]luna"), "i"), { timeout: 45_000 });
        const targetSessionId = openedSession(received);
        const source = { kind: "editor", path: "README.md", text: "context probe", startLine: 1, endLine: 1, dirty: true };
        const marker = `BRIDGE_${provider.toUpperCase()}_${Date.now()}`;
        const instruction = `Do not use tools, execute commands, or modify files. Reply exactly ${marker}.`;
        const preview = await rpc({ type: "context.preview", workspaceId, source, instruction });
        const canSend = async () => (await rpc({ type: "context.preview", workspaceId, source, instruction })).agents.find((agent: any) => agent.sessionId === targetSessionId)?.canSend;
        await expect.poll(canSend, { timeout: 45_000 }).toBe(true);

        // A half-typed draft: the send is refused, nothing is recorded, and the draft is still there. The whole line
        // counts, so the cursor moved back into it (the middle, then the start) changes nothing.
        const input = terminal.locator(".xterm-helper-textarea");
        await input.pressSequentially("bridge_unsent_draft");
        await expect(rows).toContainText("bridge_unsent_draft");
        for (const move of [async () => { for (let i = 0; i < 6; i++) await input.press("ArrowLeft"); }, () => input.press("Home")]) {
          await move();
          await expect.poll(canSend, { timeout: 10_000 }).toBe(false);
          // Past the quiet window (input in the last two seconds also refuses): this refusal is the draft's.
          await page.waitForTimeout(2_500);
          const refused = await rpc({ type: "context.send", workspaceId, source, instruction, digest: preview.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
          expect(refused.type).toBe("error");
          expect(refused.message).toContain("draft or dialog");
          expect(execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations"], { encoding: "utf8" }).trim()).toBe("0");
          await page.waitForTimeout(500);
          await expect(rows).toContainText("bridge_unsent_draft");
        }
        await input.press("End");

        // The person clears it: the context goes in as the CLI's own turn. (Its answer is the model's, and needs quota;
        // what Perch owns ends at the submitted turn.)
        for (let i = 0; i < "bridge_unsent_draft".length; i++) await terminal.locator(".xterm-helper-textarea").press("Backspace");
        await expect(rows).not.toContainText("bridge_unsent_draft");
        await expect.poll(canSend, { timeout: 20_000 }).toBe(true);
        await page.waitForTimeout(2_500);
        const delivered = await rpc({ type: "context.send", workspaceId, source, instruction, digest: preview.packet.digest, targetSessionId, operationId: crypto.randomUUID() });
        expect(delivered.type, JSON.stringify(delivered)).toBe("agent.ui.result");
        await expect.poll(() => execFileSync("sqlite3", [path.join(scratch, "history.sqlite"), "SELECT count(*) FROM prompt_operations WHERE state = 'delivered'"], { encoding: "utf8" }).trim(), { timeout: 30_000 }).toBe("1");
        await expect(rows).toContainText(marker, { timeout: 30_000 });
        await expect(rows).not.toContainText("bridge_unsent_draft");
      }, launchPath);
      if (provider === "omp") expect(fs.readFileSync(ompConfig, "utf8")).toBe(ompBefore);
    } finally {
      fs.rmSync(shim, { recursive: true, force: true });
    }
  });
}
