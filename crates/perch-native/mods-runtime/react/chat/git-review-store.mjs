//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
import { usePerchStore } from "./store.mjs";

export function gitCapabilityForWorkspace(workspaceId, perch = usePerchStore.getState()) {
  const hostId = perch.sessions.find((session) => session.workspaceId === workspaceId)?.hostId ?? "local";
  const capabilities = hostId === "local" ? perch.serverInfo?.capabilities : perch.workspaceCapabilitiesByHost[hostId];
  return perch.connected && capabilities?.includes("git.status") === true;
}
