import { defineConfig, devices } from "@playwright/test";
import { localStorageState } from "./localAuth";
export default defineConfig({
  testDir: ".", testMatch: ["native-composer.spec.ts", "native-terminal.spec.ts", "native-slash-send.spec.ts", "instructions.spec.ts", "native-options.spec.ts", "sub-sessions.spec.ts", "agent-runs.spec.ts", "agent-mail.spec.ts", "agent-mods.spec.ts", "reporter.spec.ts", "suggestions.spec.ts", "memory-live.spec.ts", "stock-ui-chat.spec.ts", "chat-visuals.spec.ts"], outputDir: "artifacts-native-composer",
  timeout: 420_000, workers: 1,
  use: { headless: true, actionTimeout: 15_000, viewport: { width: 1400, height: 900 }, storageState: localStorageState() },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // The phone and the Mac app are WebKit: PERCH_E2E_WEBKIT=1 npx playwright test -c native-composer.config.ts --project=webkit <spec>
    ...(process.env.PERCH_E2E_WEBKIT ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }] : []),
  ],
});
