// @vitest-environment jsdom
import { expect, it } from "vitest";
import { usePerchStore } from "./store";

// Importing the store connects its socket. A test environment has no core, so nothing may answer it: a refused
// connection used to set `connected` back to false a few milliseconds after a test set it (see vitest.setup.ts).
it("keeps a connected flag a test set while the store's own socket has nothing to answer", async () => {
  usePerchStore.setState({ connected: true });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(usePerchStore.getState().connected).toBe(true);
});
