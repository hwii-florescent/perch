import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { menuItem } from "./menu";

export interface MenuCheckItemProps {
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
  testId?: string;
  className?: string;
}

/** A menu row that is on or off: its label on the left and, when on, a check at the right end, as the Select's
 * chosen option shows it. Every menu with checkable rows draws them with this, so they line up the same way. */
export function MenuCheckItem({ checked, onSelect, children, testId, className }: MenuCheckItemProps) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={checked} data-testid={testId} className={cn(menuItem(), "flex items-center justify-between gap-3", className)} onClick={onSelect}>
      <span className="min-w-0 truncate">{children}</span>
      {checked && <span aria-hidden="true" className="shrink-0 text-accent">✓</span>}
    </button>
  );
}
