import type { FsLink } from "@perch/shared";
import { usePerchStore } from "../../store";
import { openFileAction } from "../../workspaceActions";
import { workspaceRecord } from "../../terminalScope";
import { joinPath } from "../../fileOps";
import { tauriInvoke } from "../../links";
/** Open a link the core resolved to a file of workspace `workspaceId`, which a program on `origin` printed (a chat's
 * session, a Markdown file's workspace host): a click opens it in Perch's file tab, which shows any kind and runs
 * nothing; Cmd/Ctrl+click shows it in Finder (launching nothing), only in the desktop app and only when both the
 * workspace and the link's origin are this computer. Never the file's default app. Resolves the error to show, if any. */
export async function openFileLink(event: Pick<MouseEvent, "metaKey" | "ctrlKey">, workspaceId: string, origin: string | undefined, link: FsLink): Promise<string | null> {
  if (!event.metaKey && !event.ctrlKey) {
    openFileAction({ workspaceId, path: link.path });
    return null;
  }
  const workspace = workspaceRecord(usePerchStore.getState(), workspaceId);
  if (!tauriInvoke || workspace?.hostId !== "local" || origin !== "local") return "Show in Finder is only available for local files in the desktop app.";
  try {
    await tauriInvoke("reveal_in_finder", { path: joinPath(workspace.path.replace(/\/+$/, ""), link.path) });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
