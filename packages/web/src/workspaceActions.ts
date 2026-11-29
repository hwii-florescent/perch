/**
 * workspaceActions.ts: the operations a menu, a shortcut and the Navigator (Cmd-P / Cmd-K) share for a workspace
 * resource. Each takes a target that was frozen when the surface opened, so a focus change while a menu or the
 * Navigator is up never redirects it; the core re-validates every one (`fs.read` for a path, `workspace.run.v2`
 * for a command: it holds what the question shows and runs only that, once). A new entry point calls these, not its own copy.
 */
import { useFileTabs } from "./fileTabs";
import { askAndRun, saveProjectCommands } from "./runs";
import { usePerchStore } from "./store";

/** A target is copied and frozen when its surface opens. */
export const freezeTarget = <T extends object>(target: T): Readonly<T> => Object.freeze({ ...target });

/** Opens a file as a kept tab; `scope` reads it through a terminal's or chosen directory (`terminalScope.ts`). */
export const openFileAction = (target: Readonly<{ workspaceId: string; path: string; scope?: string }>): void => {
  useFileTabs.getState().open(target.workspaceId, target.path, undefined, target.scope);
};

/** Asks the person (`RunConfirm`: host, folder, command, as the core will run them), then runs `command` in a NEW owned
 * terminal of the workspace and shows it. False when they cancel: nothing ran. */
export async function runAction(target: Readonly<{ workspaceId: string; command: string }>): Promise<boolean> {
  const id = await askAndRun(target.workspaceId, { command: target.command });
  if (!id) return false;
  const store = usePerchStore.getState();
  store.startCli(id, "terminal");
  useFileTabs.getState().showSession();
  store.switchSession(id);
  return true;
}

export const saveCommandsAction = (target: Readonly<{ projectId: string; commands: string[] }>): Promise<void> =>
  saveProjectCommands(target.projectId, target.commands);
