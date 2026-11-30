// main.tsx of Perch's stock screen "stock:storage", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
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
import { buttonClass as button, ConfirmDialog, Dialog } from "@perch/sdk";
const CATEGORIES = [
    { id: "build", title: "Build output" },
    { id: "apps", title: "App copies" },
    { id: "xcode", title: "Xcode and simulators" },
    { id: "caches", title: "Package caches" },
    { id: "perch", title: "Perch" },
];
/** Rows a category draws before "Show more": a long list stays quick to draw. */
const PAGE = 50;
/** `bytes` as Finder writes it, in powers of 1000: `812 KB`, `3.4 GB`. */
export function size(bytes) {
    const units = ["bytes", "KB", "MB", "GB", "TB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
        value /= 1000;
        unit += 1;
    }
    return unit === 0 ? `${value} bytes` : `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
/** How long ago a scan was: `now`, `5m ago`, `3h ago`, `2d ago`. */
function since(at, now) {
    const minutes = Math.floor(Math.max(0, now - at) / 60_000);
    if (minutes < 1)
        return "now";
    if (minutes < 60)
        return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
/** How long ago an item last changed: `today`, `3d ago`, `5mo ago`; empty when unknown. */
function ago(at, now) {
    if (!at)
        return "";
    const days = Math.floor(Math.max(0, now - at) / 86_400_000);
    if (days < 1)
        return "today";
    if (days < 60)
        return `${days}d ago`;
    return days < 730 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}
/** A home path as `~/…`. */
const short = (path) => path.replace(/^\/Users\/[^/]+(?=\/|$)/, "~");
const sum = (items) => items.reduce((total, item) => total + item.bytes, 0);
export default function Storage({ state, available, onClose, scan, cancel, clean, openPermissions }) {
    const [ticked, setTicked] = useState(() => new Set());
    const [open, setOpen] = useState(() => new Set());
    const [shown, setShown] = useState({});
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
    const groups = useMemo(() => CATEGORIES.map((category) => {
        const rows = items.filter((item) => item.category === category.id);
        return { ...category, rows, bytes: sum(rows) };
    }).filter((group) => group.rows.length > 0), [items]);
    const chosen = items.filter((item) => ticked.has(item.id));
    const failed = (state?.results ?? []).filter((result) => !result.ok);
    const now = Date.now();
    const flip = (set, id) => { const next = new Set(set); if (next.has(id))
        next.delete(id);
    else
        next.add(id); return next; };
    const tickAll = (rows, on) => setTicked((before) => {
        const next = new Set(before);
        for (const row of rows)
            if (!row.lock) {
                if (on)
                    next.add(row.id);
                else
                    next.delete(row.id);
            }
        return next;
    });
    const progress = state?.progress;
    return (_jsxs(_Fragment, { children: [_jsxs(Dialog, {
                title: "Storage",
                onClose: onClose,
                testId: "storage-dialog",
                children: [
                    _jsx("p", {
                        className: "m-0 text-[0.75rem] text-subtext-0",
                        children: "Build output, caches and other leftovers of coding tools that can be rebuilt or downloaded again. Nothing is deleted until you choose it here."
                    }),
                    _jsxs("div", {
                        className: "flex items-center gap-2",
                        "data-testid": "storage-summary",
                        children: [
                            _jsx("span", {
                                className: "min-w-0 flex-1 text-[0.75rem] text-fg",
                                children: state?.scanning
                                    ? `Scanning${progress ? ` ${short(progress.root)}` : ""}…`
                                    : state?.scannedAt
                                        ? `${size(sum(items))} found · scanned ${since(state.scannedAt, now)}`
                                        : available ? "Not scanned yet." : "This computer's Perch cannot scan storage."
                            }),
                            state?.scanning ? (_jsx("button", {
                                type: "button",
                                className: button({ size: "sm" }),
                                onClick: cancel,
                                "data-testid": "storage-cancel",
                                children: "Stop"
                            })) : (_jsx("button", {
                                type: "button",
                                className: button({ size: "sm", variant: state?.scannedAt ? undefined : "primary" }),
                                disabled: !available || busy,
                                onClick: scan,
                                "data-testid": "storage-scan",
                                children: state?.scannedAt ? "Rescan" : "Scan"
                            }))
                        ]
                    }),
                    state?.error && _jsx("span", {
                        className: "text-[0.7rem] text-red",
                        role: "alert",
                        "data-testid": "storage-error",
                        children: state.error
                    }),
                    groups.length > 0 && (_jsx("div", {
                        className: "grid max-h-[50vh] gap-[0.3rem] overflow-y-auto",
                        "data-testid": "storage-list",
                        children: groups.map((group) => {
                            const expanded = open.has(group.id);
                            const free = group.rows.filter((row) => !row.lock);
                            const all = free.length > 0 && free.every((row) => ticked.has(row.id));
                            const limit = shown[group.id] ?? PAGE;
                            return (_jsxs("section", {
                                className: "grid gap-[0.2rem]",
                                "data-testid": `storage-group-${group.id}`,
                                children: [
                                    _jsxs("div", {
                                        className: "flex items-center gap-2 rounded-ui bg-surface-0 px-[0.5rem] py-[0.35rem]",
                                        children: [
                                            _jsx("input", {
                                                type: "checkbox",
                                                "aria-label": `Select all of ${group.title}`,
                                                checked: all,
                                                disabled: busy || free.length === 0,
                                                onChange: () => tickAll(group.rows, !all),
                                                "data-testid": `storage-group-tick-${group.id}`
                                            }),
                                            _jsxs("button", {
                                                type: "button",
                                                className: "flex min-w-0 flex-1 items-center gap-2 p-0 text-left text-[0.8rem] text-fg [background:none] [border:none] [font:inherit]",
                                                "aria-expanded": expanded,
                                                onClick: () => setOpen((before) => flip(before, group.id)),
                                                "data-testid": `storage-group-toggle-${group.id}`,
                                                children: [
                                                    _jsx("span", {
                                                        className: "w-[0.7rem] shrink-0 text-[0.6rem] text-subtext-0",
                                                        "aria-hidden": "true",
                                                        children: expanded ? "▾" : "▸"
                                                    }),
                                                    _jsx("span", {
                                                        className: "min-w-0 flex-1 truncate",
                                                        children: group.title
                                                    }),
                                                    _jsx("span", {
                                                        className: "text-[0.7rem] text-subtext-0",
                                                        children: group.rows.length
                                                    }),
                                                    _jsx("span", {
                                                        className: "font-mono text-[0.75rem]",
                                                        children: size(group.bytes)
                                                    })
                                                ]
                                            })
                                        ]
                                    }),
                                    expanded && (_jsxs("ul", {
                                        className: "m-0 grid list-none gap-[0.15rem] p-0 pl-[1.2rem]",
                                        children: [
                                            group.rows.slice(0, limit).map((item) => {
                                                const error = failed.find((result) => result.id === item.id)?.error;
                                                return (_jsxs("li", {
                                                    className: "flex items-start gap-2 px-[0.3rem] py-[0.2rem]",
                                                    "data-testid": `storage-row-${item.id}`,
                                                    children: [
                                                        item.lock ? (_jsx("span", {
                                                            className: "w-[13px] shrink-0",
                                                            "aria-hidden": "true"
                                                        })) : (_jsx("input", {
                                                            type: "checkbox",
                                                            className: "mt-[0.15rem]",
                                                            "aria-label": `Delete ${item.label}`,
                                                            checked: ticked.has(item.id),
                                                            disabled: busy,
                                                            onChange: () => setTicked((before) => flip(before, item.id)),
                                                            "data-testid": `storage-tick-${item.id}`
                                                        })),
                                                        _jsxs("span", {
                                                            className: "grid min-w-0 flex-1 gap-[0.05rem]",
                                                            children: [
                                                                _jsxs("span", {
                                                                    className: "flex items-baseline gap-2",
                                                                    children: [
                                                                        _jsx("span", {
                                                                            className: "min-w-0 flex-1 truncate text-[0.78rem] text-fg",
                                                                            children: item.label
                                                                        }),
                                                                        _jsx("span", {
                                                                            className: "font-mono text-[0.72rem] text-fg",
                                                                            children: size(item.bytes)
                                                                        })
                                                                    ]
                                                                }),
                                                                _jsxs("span", {
                                                                    className: "flex gap-2 text-[0.68rem] text-overlay-1",
                                                                    children: [
                                                                        _jsx("span", {
                                                                            className: "min-w-0 flex-1 truncate font-mono",
                                                                            title: item.path,
                                                                            children: short(item.path)
                                                                        }),
                                                                        _jsx("span", { children: ago(item.modifiedMs, now) })
                                                                    ]
                                                                }),
                                                                item.lock && _jsx("span", {
                                                                    className: "text-[0.68rem] text-subtext-0",
                                                                    "data-testid": `storage-lock-${item.id}`,
                                                                    children: item.lock
                                                                }),
                                                                item.warning && _jsx("span", {
                                                                    className: "text-[0.68rem] text-yellow",
                                                                    "data-testid": `storage-warning-${item.id}`,
                                                                    children: item.warning
                                                                }),
                                                                error && _jsx("span", {
                                                                    className: "text-[0.68rem] text-red",
                                                                    role: "alert",
                                                                    children: error
                                                                })
                                                            ]
                                                        })
                                                    ]
                                                }, item.id));
                                            }),
                                            group.rows.length > limit && (_jsx("li", { children: _jsxs("button", {
                                                    type: "button",
                                                    className: button({ size: "sm" }),
                                                    onClick: () => setShown({ ...shown, [group.id]: limit + PAGE }),
                                                    "data-testid": `storage-more-${group.id}`,
                                                    children: [
                                                        "Show ",
                                                        Math.min(PAGE, group.rows.length - limit),
                                                        " more"
                                                    ]
                                                }) }))
                                        ]
                                    }))
                                ]
                            }, group.id));
                        })
                    })),
                    state?.scannedAt && !state.scanning && groups.length === 0 && _jsx("span", {
                        className: "text-[0.75rem] text-subtext-0",
                        "data-testid": "storage-empty",
                        children: "Nothing to clean up."
                    }),
                    (state?.freedBytes ?? 0) > 0 && _jsxs("span", {
                        className: "text-[0.75rem] text-green",
                        "data-testid": "storage-freed",
                        children: [
                            size(state.freedBytes),
                            " freed"
                        ]
                    }),
                    failed.filter((result) => !items.some((item) => item.id === result.id)).map((result) => (_jsx("span", {
                        className: "text-[0.7rem] text-red",
                        role: "alert",
                        children: result.error ?? "Not deleted"
                    }, result.id))),
                    (state?.notScanned.length ?? 0) > 0 && (_jsxs("div", {
                        className: "grid gap-[0.15rem] text-[0.7rem] text-subtext-0",
                        "data-testid": "storage-not-scanned",
                        children: [
                            state.notScanned.map((note) => _jsxs("span", { children: ["Not scanned: ", short(note.path), " (", note.reason, ")"] }, note.path)),
                            openPermissions && state.notScanned.some((note) => /Full Disk Access/.test(note.reason)) && (_jsx("span", { children: _jsx("button", {
                                    type: "button",
                                    className: button({ size: "sm" }),
                                    onClick: openPermissions,
                                    "data-testid": "storage-permissions",
                                    children: "Full Disk Access\u2026"
                                }) }))
                        ]
                    })),
                    _jsxs("div", {
                        className: "flex items-center justify-end gap-2",
                        children: [
                            _jsx("button", {
                                type: "button",
                                className: button({ size: "sm" }),
                                onClick: onClose,
                                children: "Close"
                            }),
                            _jsx("button", {
                                type: "button",
                                className: button({ size: "sm", variant: "primary" }),
                                disabled: chosen.length === 0 || busy,
                                onClick: () => setAsking(true),
                                "data-testid": "storage-delete",
                                children: chosen.length === 0 ? "Delete" : `Delete ${chosen.length} ${chosen.length === 1 ? "item" : "items"} (${size(sum(chosen))})`
                            })
                        ]
                    })
                ]
            }), asking && (_jsx(ConfirmDialog, {
                message: `Delete ${chosen.length} ${chosen.length === 1 ? "item" : "items"} (${size(sum(chosen))})? They are deleted outright, not moved to the Trash, and cannot be restored. Their tools build or download them again when needed.`,
                onConfirm: () => { setAsking(false); clean(chosen.map((item) => item.id)); },
                onCancel: () => setAsking(false),
                children: _jsx("ul", {
                    className: "m-0 mt-2 grid max-h-[30vh] list-none gap-[0.1rem] overflow-y-auto p-0 text-[0.68rem] text-subtext-0",
                    "data-testid": "storage-confirm-paths",
                    children: chosen.map((item) => (_jsxs("li", {
                        title: item.path,
                        children: [
                            _jsxs("span", {
                                className: "block truncate font-mono",
                                children: [
                                    short(item.path),
                                    item.parts > 1 ? ` (${item.parts})` : ""
                                ]
                            }),
                            item.warning && _jsx("span", {
                                className: "block text-yellow",
                                "data-testid": `storage-confirm-warning-${item.id}`,
                                children: item.warning
                            })
                        ]
                    }, item.id)))
                })
            }))] }));
}
