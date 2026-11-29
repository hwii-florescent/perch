/**
 * RunConfirm.tsx: mounted once in App, the question `confirmRun` (runs.ts) asks before a program a mod, a key or
 * `perch mod do` asked for starts: the host, folder and command, as the Navigator's Run asks. Cancel runs nothing.
 */
import { useRunAsk } from "../runs";
import { usePerchStore } from "../store";
import { ConfirmDialog } from "./ConfirmDialog";

export function RunConfirm() {
  const pending = useRunAsk((s) => s.pending);
  const workspace = usePerchStore((s) => s.workspaces.find((w) => w.id === pending?.workspaceId));
  const host = usePerchStore((s) => (!workspace || workspace.hostId === "local" ? "This computer" : s.hosts.find((h) => h.id === workspace.hostId)?.name ?? workspace.hostId));
  if (!pending) return null;
  return <ConfirmDialog
    message={`Run in a new terminal?\n\nHost: ${host}\nFolder: ${workspace?.path ?? pending.workspaceId}\n\n${pending.command}`}
    confirmLabel="Run"
    onConfirm={() => pending.answer(true)}
    onCancel={() => pending.answer(false)}
  />;
}
