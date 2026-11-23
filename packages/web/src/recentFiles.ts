/**
 * recentFiles.ts: the files this viewer opened, newest first, per workspace. Paths only, in the viewer's own
 * localStorage key (like the open tabs), never sent anywhere but to the core that ranks Quick Open with them
 * (`fs.search` `recent`), which checks each one still exists.
 */
import { readViewerStored, viewerKey } from "./viewer";

const KEY = "perch.recentFiles";
const MAX = 50;

function read(): Record<string, string[]> {
  try {
    const stored: unknown = JSON.parse(readViewerStored(KEY) ?? "{}");
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, string[]> : {};
  } catch {
    return {};
  }
}

export function recentFiles(workspaceId: string): string[] {
  const list = read()[workspaceId];
  return Array.isArray(list) ? list.filter((path) => typeof path === "string") : [];
}

export function recordRecentFile(workspaceId: string, path: string): void {
  if (!path) return;
  try {
    const all = read();
    all[workspaceId] = [path, ...recentFiles(workspaceId).filter((known) => known !== path)].slice(0, MAX);
    localStorage.setItem(viewerKey(KEY), JSON.stringify(all));
  } catch {
    // Storage full or unavailable: Quick Open just ranks without recents.
  }
}
