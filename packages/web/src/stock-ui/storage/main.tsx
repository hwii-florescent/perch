//! Storage, the stock screen `stock:storage`: the coding leftovers on this computer that can be rebuilt (build output,
//! apps' leftover copies, Xcode data and simulators, package caches, Perch's own leftovers), with their sizes, and a
//! delete of the ones the person ticks. Opened from the app menu (Storage…) and from Settings > General; or the
//! person's package chosen for it (`perch mod use stock:storage <id>`), with the same props.
//!
//! The core owns every fact (`crates/perch-core/src/storage.rs`): what counts, the sizes, what is in use, and a check
//! of each item again just before it is deleted. This screen only shows the latest scan (`state`), starts or stops a
//! scan and asks for a clean of ticked ids. A locked item has no tick box; a warned one (running Perch sessions in its
//! project) keeps its box and shows the warning. Every delete asks first, listing the paths and repeating each warning,
//! through `ConfirmDialog`, and the shell is `Dialog`, both from `@perch/sdk`.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:storage` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files beside it
//! (docs/MOD-SDK.md).
import { useEffect, useMemo, useState } from "react";
import { buttonClass as button, ConfirmDialog, Dialog, type StorageItem, type StorageScreenProps } from "@perch/sdk";

const CATEGORIES: { id: StorageItem["category"]; title: string }[] = [
  { id: "build", title: "Build output" },
  { id: "apps", title: "App copies" },
  { id: "xcode", title: "Xcode and simulators" },
  { id: "caches", title: "Package caches" },
  { id: "perch", title: "Perch" },
];
/** Rows a category draws before "Show more": a long list stays quick to draw. */
const PAGE = 50;

/** `bytes` as Finder writes it, in powers of 1000: `812 KB`, `3.4 GB`. */
export function size(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1000; unit += 1; }
  return unit === 0 ? `${value} bytes` : `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** How long ago a scan was: `now`, `5m ago`, `3h ago`, `2d ago`. */
function since(at: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

/** How long ago an item last changed: `today`, `3d ago`, `5mo ago`; empty when unknown. */
function ago(at: number, now: number): string {
  if (!at) return "";
  const days = Math.floor(Math.max(0, now - at) / 86_400_000);
  if (days < 1) return "today";
  if (days < 60) return `${days}d ago`;
  return days < 730 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}

/** A home path as `~/…`. */
const short = (path: string) => path.replace(/^\/Users\/[^/]+(?=\/|$)/, "~");

const sum = (items: StorageItem[]) => items.reduce((total, item) => total + item.bytes, 0);

export default function Storage({ state, available, onClose, scan, cancel, clean, openPermissions }: StorageScreenProps) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState<Record<string, number>>({});
  const [asking, setAsking] = useState(false);
  const items = state?.items ?? [];
  const busy = !!state?.scanning || !!state?.cleaning;

  // A ticked item that is gone or now locked is let go.
  useEffect(() => {
    setTicked((before) => {
      const free = new Set(items.filter((item) => !item.lock).map((item) => item.id));
      const after = new Set([...before].filter((id) => free.has(id)));
      return after.size === before.size ? before : after;
    });
  }, [items]);

  const groups = useMemo(
    () => CATEGORIES.map((category) => {
      const rows = items.filter((item) => item.category === category.id);
      return { ...category, rows, bytes: sum(rows) };
    }).filter((group) => group.rows.length > 0),
    [items],
  );
  const chosen = items.filter((item) => ticked.has(item.id));
  const failed = (state?.results ?? []).filter((result) => !result.ok);
  const now = Date.now();

  const flip = (set: Set<string>, id: string) => { const next = new Set(set); if (next.has(id)) next.delete(id); else next.add(id); return next; };
  const tickAll = (rows: StorageItem[], on: boolean) => setTicked((before) => {
    const next = new Set(before);
    for (const row of rows) if (!row.lock) { if (on) next.add(row.id); else next.delete(row.id); }
    return next;
  });

  const progress = state?.progress;
  return (
    <>
      <Dialog title="Storage" onClose={onClose} testId="storage-dialog">
        <p className="m-0 text-[0.75rem] text-subtext-0">
          Build output, caches and other leftovers of coding tools that can be rebuilt or downloaded again. Nothing is deleted until you choose it here.
        </p>
        <div className="flex items-center gap-2" data-testid="storage-summary">
          <span className="min-w-0 flex-1 text-[0.75rem] text-fg">
            {state?.scanning
              ? `Scanning${progress ? ` ${short(progress.root)}` : ""}…`
              : state?.scannedAt
                ? `${size(sum(items))} found · scanned ${since(state.scannedAt, now)}`
                : available ? "Not scanned yet." : "This computer's Perch cannot scan storage."}
          </span>
          {state?.scanning ? (
            <button type="button" className={button({ size: "sm" })} onClick={cancel} data-testid="storage-cancel">Stop</button>
          ) : (
            <button type="button" className={button({ size: "sm", variant: state?.scannedAt ? undefined : "primary" })} disabled={!available || busy} onClick={scan} data-testid="storage-scan">
              {state?.scannedAt ? "Rescan" : "Scan"}
            </button>
          )}
        </div>
        {state?.error && <span className="text-[0.7rem] text-red" role="alert" data-testid="storage-error">{state.error}</span>}
        {groups.length > 0 && (
          <div className="grid max-h-[50vh] gap-[0.3rem] overflow-y-auto" data-testid="storage-list">
            {groups.map((group) => {
              const expanded = open.has(group.id);
              const free = group.rows.filter((row) => !row.lock);
              const all = free.length > 0 && free.every((row) => ticked.has(row.id));
              const limit = shown[group.id] ?? PAGE;
              return (
                <section key={group.id} className="grid gap-[0.2rem]" data-testid={`storage-group-${group.id}`}>
                  <div className="flex items-center gap-2 rounded-ui bg-surface-0 px-[0.5rem] py-[0.35rem]">
                    <input type="checkbox" aria-label={`Select all of ${group.title}`} checked={all} disabled={busy || free.length === 0} onChange={() => tickAll(group.rows, !all)} data-testid={`storage-group-tick-${group.id}`} />
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-2 p-0 text-left text-[0.8rem] text-fg [background:none] [border:none] [font:inherit]" aria-expanded={expanded} onClick={() => setOpen((before) => flip(before, group.id))} data-testid={`storage-group-toggle-${group.id}`}>
                      <span className="w-[0.7rem] shrink-0 text-[0.6rem] text-subtext-0" aria-hidden="true">{expanded ? "▾" : "▸"}</span>
                      <span className="min-w-0 flex-1 truncate">{group.title}</span>
                      <span className="text-[0.7rem] text-subtext-0">{group.rows.length}</span>
                      <span className="font-mono text-[0.75rem]">{size(group.bytes)}</span>
                    </button>
                  </div>
                  {expanded && (
                    <ul className="m-0 grid list-none gap-[0.15rem] p-0 pl-[1.2rem]">
                      {group.rows.slice(0, limit).map((item) => {
                        const error = failed.find((result) => result.id === item.id)?.error;
                        return (
                          <li key={item.id} className="flex items-start gap-2 px-[0.3rem] py-[0.2rem]" data-testid={`storage-row-${item.id}`}>
                            {item.lock ? (
                              <span className="w-[13px] shrink-0" aria-hidden="true" />
                            ) : (
                              <input type="checkbox" className="mt-[0.15rem]" aria-label={`Delete ${item.label}`} checked={ticked.has(item.id)} disabled={busy} onChange={() => setTicked((before) => flip(before, item.id))} data-testid={`storage-tick-${item.id}`} />
                            )}
                            <span className="grid min-w-0 flex-1 gap-[0.05rem]">
                              <span className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate text-[0.78rem] text-fg">{item.label}</span>
                                <span className="font-mono text-[0.72rem] text-fg">{size(item.bytes)}</span>
                              </span>
                              <span className="flex gap-2 text-[0.68rem] text-overlay-1">
                                <span className="min-w-0 flex-1 truncate font-mono" title={item.path}>{short(item.path)}</span>
                                <span>{ago(item.modifiedMs, now)}</span>
                              </span>
                              {item.lock && <span className="text-[0.68rem] text-subtext-0" data-testid={`storage-lock-${item.id}`}>{item.lock}</span>}
                              {item.warning && <span className="text-[0.68rem] text-yellow" data-testid={`storage-warning-${item.id}`}>{item.warning}</span>}
                              {error && <span className="text-[0.68rem] text-red" role="alert">{error}</span>}
                            </span>
                          </li>
                        );
                      })}
                      {group.rows.length > limit && (
                        <li>
                          <button type="button" className={button({ size: "sm" })} onClick={() => setShown({ ...shown, [group.id]: limit + PAGE })} data-testid={`storage-more-${group.id}`}>
                            Show {Math.min(PAGE, group.rows.length - limit)} more
                          </button>
                        </li>
                      )}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {state?.scannedAt && !state.scanning && groups.length === 0 && <span className="text-[0.75rem] text-subtext-0" data-testid="storage-empty">Nothing to clean up.</span>}
        {(state?.freedBytes ?? 0) > 0 && <span className="text-[0.75rem] text-green" data-testid="storage-freed">{size(state!.freedBytes)} freed</span>}
        {failed.filter((result) => !items.some((item) => item.id === result.id)).map((result) => (
          <span key={result.id} className="text-[0.7rem] text-red" role="alert">{result.error ?? "Not deleted"}</span>
        ))}
        {(state?.notScanned.length ?? 0) > 0 && (
          <div className="grid gap-[0.15rem] text-[0.7rem] text-subtext-0" data-testid="storage-not-scanned">
            {state!.notScanned.map((note) => <span key={note.path}>Not scanned: {short(note.path)} ({note.reason})</span>)}
            {openPermissions && state!.notScanned.some((note) => /Full Disk Access/.test(note.reason)) && (
              <span>
                <button type="button" className={button({ size: "sm" })} onClick={openPermissions} data-testid="storage-permissions">Full Disk Access…</button>
              </span>
            )}
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button type="button" className={button({ size: "sm" })} onClick={onClose}>Close</button>
          <button type="button" className={button({ size: "sm", variant: "primary" })} disabled={chosen.length === 0 || busy} onClick={() => setAsking(true)} data-testid="storage-delete">
            {chosen.length === 0 ? "Delete" : `Delete ${chosen.length} ${chosen.length === 1 ? "item" : "items"} (${size(sum(chosen))})`}
          </button>
        </div>
      </Dialog>
      {asking && (
        <ConfirmDialog
          message={`Delete ${chosen.length} ${chosen.length === 1 ? "item" : "items"} (${size(sum(chosen))})? They are deleted outright, not moved to the Trash, and cannot be restored. Their tools build or download them again when needed.`}
          onConfirm={() => { setAsking(false); clean(chosen.map((item) => item.id)); }}
          onCancel={() => setAsking(false)}
        >
          <ul className="m-0 mt-2 grid max-h-[30vh] list-none gap-[0.1rem] overflow-y-auto p-0 text-[0.68rem] text-subtext-0" data-testid="storage-confirm-paths">
            {chosen.map((item) => (
              <li key={item.id} title={item.path}>
                <span className="block truncate font-mono">{short(item.path)}{item.parts > 1 ? ` (${item.parts})` : ""}</span>
                {item.warning && <span className="block text-yellow" data-testid={`storage-confirm-warning-${item.id}`}>{item.warning}</span>}
              </li>
            ))}
          </ul>
        </ConfirmDialog>
      )}
    </>
  );
}
