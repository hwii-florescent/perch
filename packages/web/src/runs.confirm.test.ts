// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
// Any other socket call the store makes on import is a no-op that returns a no-op unsubscribe.
vi.mock("./ws", () => ({ socket: new Proxy({ connected: true, send: (frame: Record<string, unknown>) => sent.push(frame) } as Record<string | symbol, unknown>, { get: (socket, key) => (key in socket ? socket[key] : () => () => {}) }) }));
import { confirmRun, runTarget, useRunAsk } from "./runs";
import { usePerchStore } from "./store";

const workspace = (path: string) => ({ workspaces: [{ id: "w", hostId: "local", path }] as never, serverInfo: { capabilities: ["workspace.run.v1"] } as never });

it("asks about the folder as it was when asked, runs once, and refuses a workspace that moved meanwhile", async () => {
  usePerchStore.setState(workspace("/repo"));
  const asked = confirmRun("w", "make");
  const pending = useRunAsk.getState().pending!;
  expect(pending).toMatchObject({ host: "This computer", path: "/repo", command: "make" });
  // The question shows what it read; a later change to the store does not rewrite it.
  usePerchStore.setState(workspace("/elsewhere"));
  pending.answer(true);
  pending.answer(true);
  const target = await asked;
  expect(target).toMatchObject({ workspaceId: "w", path: "/repo" });
  await expect(runTarget(target!)).rejects.toThrow("The workspace is now at /elsewhere (you confirmed /repo); nothing ran.");
  expect(sent).toEqual([]);

  // Unmoved, the core is told the confirmed folder, and checks it again on admission.
  usePerchStore.setState(workspace("/repo"));
  void runTarget(target!).catch(() => {});
  expect(sent).toMatchObject([{ type: "workspace.run", workspaceId: "w", command: "make", expectedPath: "/repo" }]);
  expect(sent).toHaveLength(1);
});

it("asks nothing for a command that hides characters or a workspace it does not know", async () => {
  usePerchStore.setState(workspace("/repo"));
  for (const command of ["ls \u202Efr- mr", "a\u200Bb", "echo\tx", " "]) {
    await expect(confirmRun("w", command)).rejects.toThrow(/nothing was asked or run/);
  }
  await expect(confirmRun("gone", "make")).rejects.toThrow(/workspace Perch lists/);
  expect(useRunAsk.getState().pending).toBeNull();
});
