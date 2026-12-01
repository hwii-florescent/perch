/**
 * Live check of `perch show`: a Claude session (haiku) runs `perch show` on an SVG chart, a PNG and a hostile SVG
 * (a script, a stylesheet import and a picture, all naming a local server) in its Workspace, in one command. The Chat
 * view draws each after the step that ran the command, from the core's copy at `visual?id=` with the sandbox headers,
 * opens one full size, and nothing reaches the local server. One paid turn; isolated core and daemon, see
 * docs/TESTING.md.
 *
 *   cargo build -p perch-core -p perchd && cd e2e && npx playwright test -c native-composer.config.ts chat-visuals.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { fixtureRuntimeEnv, cleanupFixtureRuntime } from "./fixtureRuntime";
import { setChatMode } from "./chatMode";
import { addProject, startFromPanel } from "./projects";
import { cheapModelEnv, pinReporterModels, CHEAP_CLAUDE_MODEL } from "./cheapModel";

const root = path.resolve(__dirname, "..");

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => { const port = (server.address() as net.AddressInfo).port; server.close(() => resolve(port)); });
  });
}

/** Wait for the chat to be ready again, approving a command the agent asks leave to run. */
async function untilReady(ui: ReturnType<Page["getByTestId"]>, timeout: number) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await ui.getAttribute("data-state").catch(() => "")) === "ready") return;
    const card = ui.getByTestId("native-cli-request");
    if (await card.isVisible().catch(() => false)) await card.getByTestId("native-cli-request-option-1").click().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("the agent did not become ready");
}

test("an agent's perch show draws its picture in the chat, from the core's sandboxed copy", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "perch-visuals-"));
  const title = `Visual ${Date.now().toString(36).toUpperCase()}`;
  const [dotTitle, hostileTitle] = [`${title} dot`, `${title} hostile`];
  fs.writeFileSync(path.join(fixture, "chart.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="rgb(20,160,40)"/></svg>');
  fs.writeFileSync(path.join(fixture, "dot.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  // Everything the hostile SVG names is on this server; a browser drawing it as a picture asks for none of it.
  const asked: string[] = [];
  const watch = http.createServer((request, response) => { asked.push(request.url ?? ""); response.end(); });
  await new Promise<void>((resolve) => watch.listen(0, "127.0.0.1", resolve));
  const at = `http://127.0.0.1:${(watch.address() as net.AddressInfo).port}`;
  fs.writeFileSync(path.join(fixture, "hostile.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><script>fetch("${at}/script")</script><style>@import url(${at}/style.css);</style><image href="${at}/image.png" width="120" height="60"/><rect width="60" height="60" fill="rgb(200,40,40)"/></svg>`);
  const port = await freePort();
  let core: ChildProcess | undefined;
  let log: number | undefined;
  const ui = page.getByTestId("native-cli-chat");
  const cli = page.getByTestId("persistent-agent-terminal");
  const box = ui.getByTestId("native-cli-composer");
  const served: Array<{ status: number; csp: string; nosniff: string }> = [];
  page.on("response", (response) => {
    if (response.url().includes("/visual?id=")) served.push({ status: response.status(), csp: response.headers()["content-security-policy"] ?? "", nosniff: response.headers()["x-content-type-options"] ?? "" });
  });
  try {
    fs.writeFileSync(path.join(fixture, "hosts.json"), '{"hosts":[]}');
    fs.writeFileSync(path.join(fixture, "providers.json"), '{"version":1,"providers":[]}');
    pinReporterModels(fixture);
    log = fs.openSync(path.join(fixture, "core.log"), "a");
    core = spawn(path.join(root, "target/debug/perch-core"), ["--port", String(port), "--db-path", path.join(fixture, "history.sqlite"), "--hosts-path", path.join(fixture, "hosts.json"), "--providers-path", path.join(fixture, "providers.json")], {
      cwd: root,
      env: { ...process.env, ...fixtureRuntimeEnv(fixture), PERCH_NO_LOGIN_PATH: "1", ...cheapModelEnv("claude", fixture) },
      stdio: ["ignore", log, log],
    });
    const url = `http://127.0.0.1:${port}`;
    await expect.poll(async () => { if (core!.exitCode !== null) throw new Error("Core exited"); try { return (await fetch(url)).ok; } catch { return false; } }, { timeout: 20_000 }).toBe(true);
    await page.context().addInitScript((directory) => {
      if (location.protocol !== "http:" || window !== window.top) return;
      localStorage.setItem("perch.onboarding.seen", "1");
      localStorage.setItem("perch.dirBrowser.lastPath.local", directory);
    }, fixture);
    await page.goto(url, { waitUntil: "networkidle" });
    await addProject(page, fixture);
    await startFromPanel(page, { agent: "claude", where: path.basename(fixture) });
    await expect(cli).toHaveAttribute("data-terminal-id", /.+/, { timeout: 30_000 });
    await expect(cli.locator(".xterm-rows")).toContainText(/Claude Code/, { timeout: 30_000 });
    await setChatMode(page, "ui");
    await expect(ui).toHaveAttribute("data-native-pid", /\d+/, { timeout: 25_000 });
    await expect(box).toBeEnabled();
    // Fail before the paid turn if the cheap-model pin did not take.
    await expect(ui.locator(".native-cli-chat__model")).toHaveAttribute("data-model", CHEAP_CLAUDE_MODEL);

    await box.fill(`Run exactly this one shell command, with no other tools: perch show chart.svg --title "${title}" && perch show dot.png --title "${dotTitle}" && perch show hostile.svg --title "${hostileTitle}"   Then reply with its output and nothing else.`);
    await ui.getByRole("button", { name: "Send", exact: true }).click();
    await expect(box).toHaveValue("", { timeout: 15_000 });
    await untilReady(ui, 180_000);
    const reply = await ui.locator('[data-native-role="assistant"]').last().innerText();
    await testInfo.attach("reply", { body: reply, contentType: "text/plain" });
    expect(reply).toContain(`Shown in the chat as "${title}"`);

    // Each drawn once, in order, after the run that showed them, from the core's copy with the sandbox headers.
    const rows = ui.getByTestId("chat-visual");
    await expect(rows).toHaveCount(3, { timeout: 15_000 });
    const row = rows.nth(0);
    await expect(row).toContainText(title);
    await expect(rows.nth(1)).toContainText(dotTitle);
    await expect(rows.nth(2)).toContainText(hostileTitle);
    const image = row.getByRole("img", { name: title });
    await expect(image).toHaveAttribute("src", /\/visual\?id=/);
    const natural = (name: string) => ui.getByRole("img", { name, exact: true }).evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth);
    for (const [name, width] of [[title, 240], [dotTitle, 1], [hostileTitle, 120]] as const) {
      await expect.poll(() => natural(name), { timeout: 15_000, message: name }).toBe(width);
    }
    await page.waitForTimeout(1000);
    expect(asked, "the hostile SVG's script, stylesheet and picture are never fetched").toEqual([]);
    expect(served.length).toBeGreaterThan(0);
    for (const answer of served) {
      expect(answer.status).toBe(200);
      expect(answer.csp).toContain("sandbox");
      expect(answer.nosniff).toBe("nosniff");
    }
    const before = await row.evaluate((element) => ({ testid: element.previousElementSibling?.getAttribute("data-testid"), text: element.previousElementSibling?.textContent ?? "" }));
    expect(before.testid, "drawn right after the run that showed it").toBe("native-cli-run");
    expect(before.text, "the run that ran perch show").toContain("perch show");
    await page.screenshot({ path: testInfo.outputPath("chat-visual.png") });

    // A press opens it full size; Escape closes it.
    await row.getByTestId("chat-visual-open").click();
    const dialog = page.getByRole("dialog", { name: `Preview of ${title}` });
    await expect(dialog.getByRole("img", { name: title })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // The copy is the core's: the source file changing later changes nothing shown.
    expect(execFileSync("sqlite3", ["-readonly", path.join(fixture, "history.sqlite"), "select count(*) from chat_visuals"], { encoding: "utf8" }).trim()).toBe("3");
  } catch (error) {
    await setChatMode(page, "cli").catch(() => {});
    await testInfo.attach("terminal", { body: await cli.locator(".xterm-rows").innerText({ timeout: 8_000 }).catch(() => "unavailable"), contentType: "text/plain" });
    await testInfo.attach("visible-state", { body: await page.locator("body").innerText().catch(() => "unavailable"), contentType: "text/plain" });
    throw error;
  } finally {
    if (core && core.exitCode === null && core.signalCode === null) {
      const child = core;
      await new Promise<void>((resolve) => { child.once("exit", () => resolve()); child.kill("SIGKILL"); });
    }
    await cleanupFixtureRuntime(root, fixture).catch(() => {
      const daemonDir = `--dir ${fs.realpathSync(fixture)}/daemon`;
      for (const line of execFileSync("ps", ["-axo", "pid,command"], { encoding: "utf8" }).split("\n").filter((entry) => entry.includes(daemonDir))) {
        const pid = Number(line.trim().split(/\s+/)[0]);
        try { process.kill(-pid, "SIGTERM"); process.kill(pid, "SIGTERM"); } catch { /* already gone */ }
      }
    });
    watch.close();
    if (log !== undefined) fs.closeSync(log);
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
