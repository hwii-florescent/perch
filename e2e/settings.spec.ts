/**
 * settings.spec.ts — Stage D e2e tests for the Settings modal + SSH hosts CRUD.
 *
 * D1 "gear opens settings modal":
 *   Click [data-testid="settings-gear"], assert [data-testid="settings-modal"]
 *   visible; close via backdrop click (Escape also tested), assert hidden.
 *
 * D2 "SSH host CRUD round-trip":
 *   Open modal, add host (name "test-pod", ssh "test.devpod-us-or", port 7788),
 *   assert row appears; toggle enabled off; reopen modal, assert persisted;
 *   delete, assert gone.
 *   Cleans up only test-* entries from ~/.perch/hosts.json at start so reruns
 *   are deterministic while preserving real host entries.
 *
 * D3 "settings persist across reload":
 *   In Settings > Agents, turn an installed non-default agent off, reload,
 *   reopen, assert it is still off; then turn it back on.
 */

import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { choose } from "./select";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BASE_URL = "http://127.0.0.1:7799";
// The e2e core's own hosts file (playwright.config.ts), never the user's ~/.perch/hosts.json.
const HOSTS_FILE = process.env.PERCH_HOSTS ?? "/tmp/perch-e2e-hub-hosts.json";

// ---------------------------------------------------------------------------
// Filesystem helpers — conservative: only touch test-* entries
// ---------------------------------------------------------------------------

/** Remove hosts whose name starts with "test-" from ~/.perch/hosts.json.
 * Creates the file with an empty array if it doesn't exist. */
function cleanTestHosts(): void {
  try {
    if (!fs.existsSync(HOSTS_FILE)) {
      fs.mkdirSync(path.dirname(HOSTS_FILE), { recursive: true });
      fs.writeFileSync(HOSTS_FILE, JSON.stringify({ hosts: [] }, null, 2));
      return;
    }
    const raw = fs.readFileSync(HOSTS_FILE, "utf8");
    const data = JSON.parse(raw) as { hosts: Array<{ name?: string }> };
    data.hosts = (data.hosts ?? []).filter(
      (h) => !String(h.name ?? "").startsWith("test-"),
    );
    fs.writeFileSync(HOSTS_FILE, JSON.stringify(data, null, 2));
  } catch {
    // If the file is malformed just reset it to empty
    fs.mkdirSync(path.dirname(HOSTS_FILE), { recursive: true });
    fs.writeFileSync(HOSTS_FILE, JSON.stringify({ hosts: [] }, null, 2));
  }
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

/** Navigate to the app with a fresh session (localStorage cleared). */
async function freshSession(page: Page): Promise<void> {
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("perch.sessionId")).forEach((k) => localStorage.removeItem(k)));
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator(".sidebar")).toBeVisible({ timeout: 15000 });
}

/** Open the settings modal via the gear button and wait for it to appear. */
async function openSettings(page: Page): Promise<void> {
  // The phone layout (700px and below) keeps Settings in the workspace switcher, not in a header.
  const gear = page.locator('[data-testid="settings-gear"]');
  if (!(await gear.isVisible())) await page.getByTestId("mobile-switch").click();
  await gear.click();
  await expect(page.locator('[data-testid="settings-modal"]')).toBeVisible({ timeout: 8000 });
}

/** Close the settings modal by pressing Escape. */
async function closeSettingsEsc(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-testid="settings-modal"]')).not.toBeVisible({ timeout: 5000 });
}

// ---------------------------------------------------------------------------
// Serial block
// ---------------------------------------------------------------------------

test("numeric settings stay inside their rows at desktop and phone widths", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await freshSession(page);

  for (const width of [1512, 900, 701, 700, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await openSettings(page);
    for (const section of ["sub-sessions", "terminal", "hosts"]) {
      await page.getByTestId(`settings-nav-${section}`).click();
      if (section === "hosts") {
        // The port belongs to a host that runs its own Perch, under More options.
        await page.getByTestId("host-more-options").click();
        await choose(page.getByTestId("host-mode-input"), "perch");
      }
      const inputs = page.getByTestId("settings-modal").locator('input[type="number"]');
      await expect(inputs.first()).toBeVisible();
      const bounds = await inputs.evaluateAll((fields) => fields.map((field) => {
        const input = field.getBoundingClientRect();
        // SettingRow has a shrink-wrapped control container; the host form is a wrapping flex row.
        const container = field.parentElement!.getBoundingClientRect();
        return { testId: field.getAttribute("data-testid") ?? "host port", left: input.left, right: input.right, containerLeft: container.left, containerRight: container.right };
      }));
      for (const bound of bounds) {
        expect(bound.left, `${width}px ${section}: ${bound.testId} left edge`).toBeGreaterThanOrEqual(bound.containerLeft - 1);
        expect(bound.right, `${width}px ${section}: ${bound.testId} right edge`).toBeLessThanOrEqual(bound.containerRight + 1);
      }
      if (section === "sub-sessions" && (width === 1512 || width === 390)) {
        await page.getByTestId("settings-maxLiveSubSessions").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `artifacts/settings-numeric-${width}.png` });
      }
      if (width <= 700) await page.getByTestId("settings-back").click();
    }
    await closeSettingsEsc(page);
  }
  expect(errors).toEqual([]);
});

test.describe("Stage D: settings modal + SSH hosts CRUD", () => {
  test.describe.configure({ mode: "serial" });

  // ---------------------------------------------------------------------------
  // D1 — Gear opens settings modal; Escape closes it; backdrop closes it
  // ---------------------------------------------------------------------------
  test("D1. gear opens settings modal", async ({ page }) => {
    await freshSession(page);

    // Gear button visible
    const gear = page.locator('[data-testid="settings-gear"]');
    await expect(gear).toBeVisible({ timeout: 5000 });

    // Click gear → modal appears
    await gear.click();
    const modal = page.locator('[data-testid="settings-modal"]');
    await expect(modal).toBeVisible({ timeout: 8000 });

    await page.screenshot({ path: "artifacts/D1-settings-modal-open.png" });

    // Close via Escape
    await page.keyboard.press("Escape");
    await expect(modal).not.toBeVisible({ timeout: 5000 });

    // Reopen and close via backdrop click
    await gear.click();
    await expect(modal).toBeVisible({ timeout: 8000 });

    // Close with the back button
    await page.locator('[data-testid="settings-close"]').click();
    await expect(modal).not.toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: "artifacts/D1-settings-modal-closed.png" });
  });

  // ---------------------------------------------------------------------------
  // D2 — SSH host CRUD round-trip
  // ---------------------------------------------------------------------------
  test("D2. SSH host CRUD round-trip", async ({ page }) => {
    // Remove any stale test-* host entries so reruns are deterministic.
    cleanTestHosts();

    await freshSession(page);
    await openSettings(page);
    await page.locator('[data-testid="settings-nav-hosts"]').click();

    const modal = page.locator('[data-testid="settings-modal"]');

    // Fill the add-host form
    await modal.locator('[data-testid="host-name-input"]').fill("test-pod");
    await modal.locator('[data-testid="host-ssh-input"]').fill("test.devpod-us-or");
    // Port field has a default of 7788 — leave it as-is
    await modal.locator('[data-testid="host-add"]').click();

    // Row appears with the host name
    await expect(modal.locator('text="test-pod"')).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: "artifacts/D2-host-added.png" });

    // Toggle enabled off — the switch of the row for "test-pod"
    const enabledCheckbox = modal.locator('[data-testid="host-enabled-test-pod"]');
    await expect(enabledCheckbox).toBeChecked({ timeout: 3000 });
    await enabledCheckbox.click();
    await expect(enabledCheckbox).not.toBeChecked({ timeout: 3000 });

    // Edit: Forward my SSH agent is off for a new host; turn it on and save.
    await modal.locator('[data-testid="host-edit-test-pod"]').click();
    const forward = modal.locator('[data-testid="host-edit-forwardAgent"]');
    await expect(forward).not.toBeChecked();
    await forward.click();
    await modal.locator('[data-testid="host-save-test-pod"]').click();
    await expect(modal.locator('[data-testid="host-editor-test-pod"]')).toHaveCount(0);

    await page.screenshot({ path: "artifacts/D2-host-disabled.png" });

    // Close and reopen — persisted state should survive
    await closeSettingsEsc(page);
    await openSettings(page);
    await page.locator('[data-testid="settings-nav-hosts"]').click();

    await expect(modal.locator('[data-testid="host-enabled-test-pod"]')).not.toBeChecked({ timeout: 5000 });
    await modal.locator('[data-testid="host-edit-test-pod"]').click();
    await expect(modal.locator('[data-testid="host-edit-forwardAgent"]')).toBeChecked({ timeout: 5000 });

    await page.screenshot({ path: "artifacts/D2-host-persisted.png" });

    // Delete the host, after the question
    await modal.locator('[data-testid="host-delete-test-pod"]').click();
    await page.locator('[data-testid="confirm-accept"]').click();

    // Row should disappear
    await expect(modal.locator('text="test-pod"')).not.toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: "artifacts/D2-host-deleted.png" });
  });

  // ---------------------------------------------------------------------------
  // D3 — An agent's availability persists across reload
  // ---------------------------------------------------------------------------
  test("D3. settings persist across reload", async ({ page }) => {
    await freshSession(page);
    await openSettings(page);
    await page.locator('[data-testid="settings-nav-agents"]').click();

    const modal = page.locator('[data-testid="settings-modal"]');

    // An installed, enabled agent that is not the default (only those offer Set default), so turning it off and on
    // again leaves the default alone.
    const candidate = modal
      .locator('section[aria-label="Installed agents"] [data-testid^="agent-catalog-"]')
      .filter({ has: page.locator('button', { hasText: "Set default" }) })
      .first();
    await expect(candidate).toBeVisible({ timeout: 10000 });
    const testId = await candidate.getAttribute("data-testid");
    const row = () => modal.locator(`[data-testid="${testId}"]`);
    const toggle = (label: "Enabled" | "Disabled") => row().locator("button", { hasText: label });

    await toggle("Disabled").click();
    await expect(toggle("Disabled")).toHaveAttribute("aria-pressed", "true", { timeout: 5000 });

    await page.screenshot({ path: "artifacts/D3-agent-disabled.png" });

    // Close Settings and reload the page
    await closeSettingsEsc(page);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator(".sidebar")).toBeVisible({ timeout: 15000 });

    // Reopen Settings: the agent is still disabled
    await openSettings(page);
    await page.locator('[data-testid="settings-nav-agents"]').click();
    await expect(toggle("Disabled")).toHaveAttribute("aria-pressed", "true", { timeout: 8000 });

    await page.screenshot({ path: "artifacts/D3-agent-persisted.png" });

    // Turn it back on (installed, so no install prompt) and verify
    await toggle("Enabled").click();
    await expect(toggle("Enabled")).toHaveAttribute("aria-pressed", "true", { timeout: 5000 });

    await page.screenshot({ path: "artifacts/D3-agent-restored.png" });

    await closeSettingsEsc(page);
  });
});
