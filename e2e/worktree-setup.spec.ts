/**
 * worktree-setup.spec.ts: a Project's worktree setup command, end to end on an isolated core.
 *
 * The command is the person's, saved in Perch's project settings from the worktree menu's "Setup command…" view; a
 * create whose form has it ticked runs it once in the new checkout, in a Run terminal of its own that stays a live shell
 * there afterwards, and a create with it unticked runs nothing. The fixture repository and its checkouts live under the OS temp dir and the fixture home; the
 * command only appends a line to a file in the checkout. No agent turns.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";
import { execSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fixtureHome } from "./fixtureHome";

const BASE_URL = process.env.PERCH_E2E_BASE ?? "http://127.0.0.1:7799";
const FIXTURE_NAME = "perch-e2e-worktree-setup-fixture";
let FIXTURE = path.join(os.tmpdir(), FIXTURE_NAME);
const WORKTREES_ROOT = path.join(fixtureHome(), ".perch", "worktrees", FIXTURE_NAME);
const COMMAND = "echo ran >> setup-ran";

function sh(cmd: string, cwd: string): void {
  // stdin closed and bounded: a global git hook that reads stdin would otherwise hang the worker.
  execSync(cmd, { cwd, stdio: "pipe", input: "", timeout: 15000, env: { ...process.env, GIT_AUTHOR_NAME: "perch e2e", GIT_AUTHOR_EMAIL: "e2e@perch.test", GIT_COMMITTER_NAME: "perch e2e", GIT_COMMITTER_EMAIL: "e2e@perch.test" } });
}
const rmrf = (p: string) => fs.rmSync(p, { recursive: true, force: true });
const ran = (checkout: string) => { try { return fs.readFileSync(path.join(checkout, "setup-ran"), "utf8"); } catch { return null; } };

async function openWorktreeMenu(page: Page): Promise<Locator> {
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  const rail = page.getByTestId("workspace-overview");
  await expect(rail).toBeVisible({ timeout: 15000 });
  const card = rail.locator('[data-testid^="workspace-project-"]').filter({ hasText: FIXTURE_NAME });
  if ((await card.count()) === 0) {
    await page.getByTestId("workspace-add-project").click();
    const form = page.getByTestId("workspace-add-form");
    await form.getByTestId("dir-browser-mode-toggle").click();
    await form.getByTestId("project-path-input").fill(FIXTURE);
    await form.getByTestId("dir-browser-use").click();
    await expect(card).toHaveCount(1, { timeout: 20000 });
  }
  const popover = page.getByTestId(`worktree-popover-local-${FIXTURE}`);
  if (!(await popover.isVisible())) await page.getByTestId(`worktree-menu-local-${FIXTURE}`).first().click();
  await expect(popover).toBeVisible({ timeout: 5000 });
  return popover;
}

/** The "+" opens on the create form: fill the branch, tick or untick setup, and create (in the background here). */
async function create(popover: Locator, branch: string, runSetup: boolean): Promise<string> {
  if (await popover.getByTestId("worktree-new").isVisible()) await popover.getByTestId("worktree-new").click();
  await popover.getByTestId("worktree-branch-input").fill(branch);
  const checkout = path.join(WORKTREES_ROOT, branch);
  const box = popover.getByTestId("worktree-run-setup");
  await expect(box).toBeChecked();
  await expect(popover.getByTestId("worktree-setup-command")).toHaveText(COMMAND);
  await expect(popover.getByTestId("worktree-setup-folder")).toHaveText(`on this computer, in ${checkout}`);
  if (!runSetup) await box.uncheck();
  await popover.getByTestId("worktree-create-submit").click();
  await expect.poll(() => fs.existsSync(path.join(checkout, "README.md")), { timeout: 30000 }).toBe(true);
  return checkout;
}

test.describe("Worktree setup command", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(() => {
    rmrf(FIXTURE);
    rmrf(WORKTREES_ROOT);
    fs.mkdirSync(FIXTURE, { recursive: true });
    sh("git -c init.defaultBranch=main init -q", FIXTURE);
    fs.writeFileSync(path.join(FIXTURE, "README.md"), "setup fixture\n");
    sh("git add README.md", FIXTURE);
    sh('git commit -q -m "initial"', FIXTURE);
    FIXTURE = fs.realpathSync(FIXTURE);
  });
  test.afterAll(() => {
    try { sh("git worktree prune", FIXTURE); } catch { /* already gone */ }
    rmrf(WORKTREES_ROOT);
    rmrf(FIXTURE);
  });

  test("a ticked create runs the saved command once in its own Run terminal; an unticked one runs nothing", async ({ page }) => {
    let popover = await openWorktreeMenu(page);
    // No command saved: the form has nothing to tick.
    if (await popover.getByTestId("worktree-new").isVisible()) await popover.getByTestId("worktree-new").click();
    await expect(popover.getByTestId("worktree-branch-input")).toBeVisible();
    await expect(popover.getByTestId("worktree-run-setup")).toHaveCount(0);
    await popover.getByTestId("worktree-create-cancel").click();

    // Saved from the menu, off for agents' checkouts by default.
    await popover.getByTestId("worktree-setup-edit").click();
    await expect(popover.getByTestId("worktree-setup-agents")).not.toBeChecked();
    await popover.getByTestId("worktree-setup-input").fill(COMMAND);
    await popover.getByTestId("worktree-setup-save").click();
    await expect(popover.getByTestId("worktree-setup-form")).toHaveCount(0);

    // Ticked: the command runs once in the new checkout, and the sidebar names its terminal until dismissed.
    const on = await create(popover, "setup-on", true);
    await expect.poll(() => ran(on), { timeout: 30000 }).toBe("ran\n");
    const phase = page.getByTestId("worktree-job-phase-setup-on");
    await expect(phase).toHaveText("Created; setup started");
    await page.getByTestId("worktree-job-open-setup-on").click();
    await expect(page.locator(".status-item--cwd")).toHaveAttribute("title", on, { timeout: 15000 });
    await expect(page.getByText(`Run: ${COMMAND}`).first()).toBeVisible();
    // Not Exited: as in every Run tab, once the command ends the terminal is a login shell in the checkout.
    const terminal = page.getByTestId("persistent-agent-terminal").filter({ visible: true }).first();
    await terminal.click();
    await terminal.locator(".xterm-helper-textarea").pressSequentially("pwd -P > where-ran");
    await terminal.locator(".xterm-helper-textarea").press("Enter");
    const where = () => { try { return fs.readFileSync(path.join(on, "where-ran"), "utf8"); } catch { return null; } };
    await expect.poll(where, { timeout: 15000 }).toBe(`${fs.realpathSync(on)}\n`);
    await page.getByTestId("worktree-job-dismiss-setup-on").click();
    await expect(page.getByTestId("worktree-job-setup-on")).toHaveCount(0);

    // Unticked: the checkout is made and nothing runs in it.
    popover = await openWorktreeMenu(page);
    const off = await create(popover, "setup-off", false);
    await expect(page.getByTestId("worktree-job-setup-off")).toHaveCount(0, { timeout: 30000 });
    await page.waitForTimeout(3000);
    expect(ran(off)).toBeNull();
    // And the ticked one still ran only once.
    expect(ran(on)).toBe("ran\n");
    await page.screenshot({ path: "artifacts/worktree-setup.png" });
  });
});
