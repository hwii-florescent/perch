//! The sidebar's body, part of the stock screen `stock:sidebar`: the host chip (only once there is more than this
//! machine), one row of New session and a magnifier button for Search sessions (the Navigator), then the active host's projects (`WorkspaceOverview`) or, for a host without projects,
//! its sessions by folder (`FolderList`). The phone's switcher shows this same body (`compact`: no drag, no key
//! hint; `onNavigate` once something is chosen, so the panel can close).
import { useState } from "react";
import { cn, keyLabel, runCommand, tip, useHosts } from "@perch/sdk";
import { FolderList } from "./folders";
import { HostChip, HostSwitcherPopover } from "./hosts";
import { PlusIcon, SearchIcon } from "./icons";
import { FOCUS } from "./parts";
import { WorkspaceOverview } from "./overview";

/** A top action row (New session): faint until hovered, no fill at rest; its key shows only on hover or focus. Its height is
 * `rowHeight`'s. */
const ACTION_ROW = cn("group/act flex shrink-0 cursor-pointer items-center gap-2 rounded-[6px] bg-transparent px-2 text-left text-[0.82rem] font-semibold text-subtext-0 [border:0] [font-family:inherit] hover:bg-surface-1 hover:text-fg disabled:cursor-default disabled:opacity-50 min-[701px]:text-[12.5px] min-[701px]:font-medium", FOCUS);
// New session never wraps: in the narrowest sidebar (180 px, StockWindow's SIDEBAR_MIN) its hidden keycap is cut before its label
// wraps and makes the row taller than Search's square.
/** 44 px for a finger, 28 px on the desktop. The phone's switcher (`compact`) stays 44 px at any width: a short touch screen
 * is wider than 700 px and is still a phone. */
const rowHeight = (compact: boolean) => (compact ? "min-h-11" : "min-h-11 min-[701px]:min-h-7");
const KEYCAP = "ml-auto shrink-0 text-[11px] font-normal text-subtext-0 opacity-0 group-hover/act:opacity-100 group-focus-within/act:opacity-100";

export function SidebarContent({ compact = false, onNavigate, onManageHosts }: {
  compact?: boolean;
  onNavigate?: () => void;
  /** After Manage hosts… opened Settings (the phone closes its panel). */
  onManageHosts?: () => void;
}) {
  const hosts = useHosts();
  const [hostAnchor, setHostAnchor] = useState<DOMRect | null>(null);
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* A local-only install has nothing to switch between. */}
        {(hosts.list.length > 1 || hosts.activeId !== "local") && (
          <button
            type="button"
            className="flex w-full shrink-0 cursor-pointer items-start gap-[0.3rem] bg-transparent text-left text-fg [font-family:inherit] [transition:background_0.12s_ease] hover:bg-surface-1"
            data-testid="host-switcher"
            title="Switch host"
            aria-haspopup="true"
            aria-expanded={hostAnchor != null}
            onClick={(e) => setHostAnchor(e.currentTarget.getBoundingClientRect())}
          >
            <HostChip hosts={hosts} />
            <span className="shrink-0 pt-[0.6rem] pr-2 text-[0.7rem] text-subtext-0" aria-hidden="true">▾</span>
          </button>
        )}

        {/* One row: New session, and at its end the Navigator, which finds any session or project. The icon button is as tall as the row (44 px square on the phone, 28 px on the desktop). */}
        <div className="flex shrink-0 items-stretch px-[3px]">
          <button
            type="button"
            className={cn(ACTION_ROW, rowHeight(compact), "min-w-0 flex-1 overflow-hidden whitespace-nowrap")}
            data-testid={`new-session-${hosts.activeId}`}
            disabled={!hosts.canCreate}
            onClick={() => { runCommand("sessions.new"); onNavigate?.(); }}
          >
            <PlusIcon className="shrink-0 text-subtext-0" />
            New session
            {!compact && <span className={KEYCAP}>{keyLabel("cmd+shift+t")}</span>}
          </button>
          <button
            type="button"
            className={cn(ACTION_ROW, rowHeight(compact), compact ? "w-11" : "w-11 min-[701px]:w-7", "justify-center px-0")}
            data-testid="sidebar-search-sessions"
            title={tip("Search sessions", "global.navigator")}
            aria-label="Search sessions"
            onClick={() => { runCommand("app.palette"); onNavigate?.(); }}
          >
            <SearchIcon className="shrink-0 text-subtext-0" />
          </button>
        </div>

        {hosts.workspaces ? <WorkspaceOverview compact={compact} onNavigate={onNavigate} /> : <FolderList />}
      </div>

      {hostAnchor && (
        <HostSwitcherPopover
          hosts={hosts}
          anchorRect={hostAnchor}
          onClose={() => setHostAnchor(null)}
          onManage={() => { runCommand("app.settings"); onManageHosts?.(); }}
        />
      )}
    </>
  );
}
