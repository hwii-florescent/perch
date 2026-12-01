import { create } from "zustand";
import { fileTabKey, useFileTabs } from "./fileTabs";
import { isPhoneDevice } from "./responsive";
import { useSplitSets } from "./splitSets";

/** A page an agent showed in the chat (`perch show`, kind `html`), as a tab or the phone's sheet shows it. */
export interface OpenVisual {
  id: string;
  title: string;
}

/** The page tabs (`fileTabKey`) opened in this window since it loaded: a tab kept from an earlier visit is not among them,
 * and shows its card until the person presses Open (`VisualTab`). */
export const useOpenedVisuals = create<{ keys: string[] }>(() => ({ keys: [] }));
export const markVisualOpened = (key: string) => useOpenedVisuals.setState((state) => (state.keys.includes(key) ? state : { keys: [...state.keys, key] }));

/** The page the phone shows over the whole screen, if any (`VisualSheet`). */
export const useVisualSheet = create<{ visual: OpenVisual | null }>(() => ({ visual: null }));

/**
 * Open (`visual.open`): on a phone the page fills the screen in a sheet; elsewhere it is a tab of the session's
 * workspace, shown beside the chat (`sessionId`) in a split. The tab is this window's only (`shareable` keeps it out of
 * the core's shared strip), like a mod's tab.
 */
export function openVisual(target: { workspaceId: string; id: string; title?: string; sessionId?: string }): void {
  const visual = { id: target.id, title: target.title?.trim() || "Page" };
  if (isPhoneDevice()) return void useVisualSheet.setState({ visual });
  const key = fileTabKey({ workspaceId: target.workspaceId, path: visual.id, kind: "visual" });
  markVisualOpened(key);
  useFileTabs.getState().open(target.workspaceId, visual.id, "visual");
  useFileTabs.setState((state) => ({ tabs: state.tabs.map((tab) => (fileTabKey(tab) === key ? { ...tab, title: visual.title } : tab)) }));
  if (target.sessionId) useSplitSets.getState().split(target.sessionId, key);
}
