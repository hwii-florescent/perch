import { test, expect, type Page } from "@playwright/test";
import { startChat } from "./projects";
async function freshPage(page: Page): Promise<void> {
  await page.goto("http://127.0.0.1:7799", { waitUntil: "networkidle" });
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("perch.sessionId")).forEach((k) => localStorage.removeItem(k)));
  await page.reload({ waitUntil: "networkidle" });
}
test("desktop with a phone", async ({ page, browser }, testInfo) => {
  page.on("pageerror", (e) => console.log("DESKTOP pageerror", e.message.slice(0, 80)));
  await freshPage(page);
  await expect(page.locator(".sidebar")).toBeVisible({ timeout: 15000 });
  const first = await startChat(page);
  await startChat(page);
  const ctx = await browser.newContext({ ...testInfo.project.use, viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const phone = await ctx.newPage();
  await freshPage(phone);
  await expect(phone.getByTestId("mobile-header")).toBeVisible({ timeout: 15000 });
  console.log("STEP phone up");
  await phone.getByTestId("mobile-switch").click();
  await phone.getByTestId("mobile-switcher").getByTestId(`workspace-session-${first}`).click();
  console.log("STEP phone switched");
  await page.waitForTimeout(1500);
  console.log("STEP third");
  await startChat(page);
  await ctx.close();
});
