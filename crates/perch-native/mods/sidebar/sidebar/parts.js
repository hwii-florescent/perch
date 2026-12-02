// parts.tsx of Perch's stock screen "stock:sidebar", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Pieces the sidebar's views share: the row menu, the phone's hold-for-menu, state words and section headings,
//! hidden worktrees and worktree progress rows. Part of the stock screen `stock:sidebar`.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { agentStateColor, buttonClass, cn, MenuCheckItem, menuItemClass, menuPanel, runCommand } from "@perch/sdk";
export function basename(path) {
    const parts = path.replace(/\/+$/, "").split("/");
    return parts[parts.length - 1] || path;
}
export function copyText(text) {
    void navigator.clipboard?.writeText(text).catch(() => { });
}
/** A per-viewer choice kept on this device. */
export function readFlag(key, on) {
    try {
        return localStorage.getItem(key) === on;
    }
    catch {
        return false;
    }
}
export function saveFlag(key, value) {
    try {
        localStorage.setItem(key, value);
    }
    catch { /* per-viewer convenience */ }
}
// A few tokens stay as hooks: e2e and the harness select on `workspace-project`, `workspace-entry`,
// `workspace-entry__button(--active)`, `workspace-project__workspaces`, `workspace-entry__sessions` and
// `workspace-overview__add-form`.
export const FOCUS = "focus-visible:[outline:1px_solid_var(--overlay-1)] focus-visible:[outline-offset:-1px]";
export const ROW_BTN = "flex w-full min-w-0 items-center text-left [border:0] [font-family:inherit]";
/** A row is 28 px on the desktop (32 on a phone) with 8 px sides and gaps and a 6 px radius, as the action rows above it. */
export const ROW_SHAPE = "min-h-8 rounded-[6px] min-[701px]:min-h-7";
export const SESSION = `${ROW_BTN} ${ROW_SHAPE} flex-1 cursor-pointer gap-2 bg-transparent px-2 py-1 min-[701px]:py-0 text-[13px] min-[701px]:text-[12px] ${FOCUS}`;
export const SESSION_TITLE = "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap";
export const RENAME = "mx-[0.3rem] my-1 w-[calc(100%_-_0.6rem)] rounded-ui bg-surface-0 px-[0.3rem] focus:[outline:1px_solid_var(--accent)] py-[0.2rem] text-[0.76rem] text-fg [font-family:inherit] [font-weight:inherit] [line-height:inherit]";
export const DOT = "shrink-0 text-[0.58rem] text-subtext-0";
export const ENTRY_BTN = `workspace-entry__button ${ROW_BTN} ${ROW_SHAPE} cursor-pointer gap-2 py-[3px] min-[701px]:py-0 pr-3 pl-2 text-fg ${FOCUS}`;
export const STRONG = "overflow-hidden text-[14px] font-semibold text-ellipsis whitespace-nowrap text-fg min-[701px]:text-[12.5px] min-[701px]:font-medium";
export const WORKSPACE_TITLE = "min-w-0 flex-1 overflow-hidden text-[13px] font-medium text-ellipsis whitespace-nowrap min-[701px]:text-[12px]";
export const WORKSPACE_TREE = "workspace-tree flex flex-col gap-[2px]";
export const SPAN = "overflow-hidden text-[12px] text-ellipsis whitespace-nowrap text-subtext-0";
/** A title at rest is faint (muted text) and full text colour on its row's hover; the hover is the engine's, so it
 * sits on the element that holds the text. */
export const FAINT_TITLE = "text-subtext-0";
/** A row's branch, trailing its name: the name flexes up to it, so it keeps its width (up to 40% of the row) and the
 * dirty mark after it sits in the same place in a project row and a checkout's row. */
export const TRAILING_BRANCH = `${SPAN} max-w-[40%] shrink-0`;
export const BODY = "grid min-w-0 flex-1 gap-[0.1rem]";
export const JOB_ACTION = buttonClass({ size: "xs" });
export const RESTORE = buttonClass({ size: "xs", tone: "warn", className: "mt-0 mr-[0.3rem] mb-[0.3rem] ml-[0.5rem]" });
/** Stops iOS from selecting text / showing its callout while a row is held. */
export const HOLDABLE = "select-none [-webkit-touch-callout:none]";
/** Right-click / ⋯ menu for a project or workspace row (Orca's sidebar context menu, trimmed to what perch does). */
export function RowMenu({ x, y, label, items, onClose }) {
    const ref = useRef(null);
    useEffect(() => {
        // A new press outside closes it. `pointerdown`, not `mousedown`: lifting the finger that held a row open fires
        // a compatibility `mousedown` on the row, which would close the menu the hold just opened.
        const click = (event) => { if (!ref.current?.contains(event.target))
            onClose(); };
        const key = (event) => { if (event.key === "Escape")
            onClose(); };
        document.addEventListener("pointerdown", click, true);
        document.addEventListener("keydown", key);
        return () => {
            document.removeEventListener("pointerdown", click, true);
            document.removeEventListener("keydown", key);
        };
    }, [onClose]);
    const height = items.length * (window.innerWidth <= 700 ? 44 : 30);
    return createPortal(_jsx("div", {
        className: menuPanel,
        role: "menu",
        "aria-label": label,
        "data-testid": "row-menu",
        ref: ref,
        style: { position: "fixed", zIndex: 9999, minWidth: 180, left: Math.min(x, window.innerWidth - 188), top: Math.max(8, Math.min(y, window.innerHeight - height - 8)) },
        children: items.map((item, index) => item === "divider" ? (_jsx("div", { className: "my-1 h-px bg-overlay-0" }, index)) : item.checked !== undefined ? (_jsx(MenuCheckItem, {
            checked: item.checked,
            testId: item.testId,
            className: "max-[700px]:min-h-11",
            onSelect: () => { onClose(); item.onSelect(); },
            children: item.label
        }, item.testId)) : (_jsx("button", {
            type: "button",
            role: "menuitem",
            className: cn(menuItemClass({ danger: !!item.danger }), "max-[700px]:min-h-11", item.refused && "cursor-default opacity-40"),
            "data-testid": item.testId,
            "aria-disabled": item.refused ? true : undefined,
            title: item.refused,
            onClick: () => { if (!item.refused) {
                onClose();
                item.onSelect();
            } },
            children: item.label
        }, item.testId)))
    }), document.body);
}
/** The phone's right-click: hold a row for half a second. Spread the result on the row. Touch/pen only, a mouse
 * keeps its real contextmenu. Scrolling cancels it (pointercancel), as does moving more than a few pixels.
 *
 * The click that ends the hold is swallowed wherever it lands: on the row it would navigate, and the menu the hold
 * opened sits under the finger, so on a menu item it would choose that item (a browser that sends a click after a
 * long press does). Only that click: the next new press clears the guard, so a browser that sends none never loses
 * the person's next tap. */
let heldTimer;
function swallowReleaseClick() {
    const swallow = (event) => { event.stopPropagation(); event.preventDefault(); done(); };
    const done = () => {
        window.removeEventListener("click", swallow, true);
        window.removeEventListener("pointerdown", done, true);
    };
    window.addEventListener("click", swallow, true);
    window.addEventListener("pointerdown", done, true);
}
export function longPress(open) {
    const cancel = () => window.clearTimeout(heldTimer);
    let from = { x: 0, y: 0 };
    return {
        onPointerDown: (event) => {
            if (event.pointerType === "mouse")
                return;
            cancel();
            from = { x: event.clientX, y: event.clientY };
            heldTimer = window.setTimeout(() => { swallowReleaseClick(); open(from.x, from.y); }, 450);
        },
        onPointerMove: (event) => {
            if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10)
                cancel();
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
    };
}
/** The words for a section, so colour is never the only signal. */
export const SECTION_WORDS = { needs: "Needs you", done: "Done", working: "Working", idle: "Idle" };
/** The ring colours the rest of the app uses for a state, so a section reads the same as a dot elsewhere. */
const SECTION_STATE = { needs: "blocked", done: "done", working: "working", idle: "idle" };
export const sectionColor = (section) => agentStateColor(SECTION_STATE[section]);
/** A section's heading in By status: the state's colour as a dot (hollow for Idle, as its ring is) before the
 * label, which stays in full text colour so contrast never depends on the hue. */
export function SectionHeading({ section, title, count, note, countLabel, testId }) {
    const color = section ? sectionColor(section) : undefined;
    return (_jsxs("div", {
        className: "mt-3 mb-0.5 flex items-center gap-2 px-3 py-[3px] text-[13px] font-semibold text-fg min-[701px]:text-[12px]",
        "data-testid": testId,
        children: [
            _jsx("span", {
                className: cn("size-2 shrink-0 rounded-full", (!color || section === "idle") && "border-[1.5px] border-overlay-1 bg-transparent"),
                style: color ? (section === "idle" ? { borderColor: color } : { backgroundColor: color }) : undefined,
                "aria-hidden": "true"
            }),
            _jsx("span", { children: title }),
            _jsx("span", {
                className: "font-medium text-subtext-0 tabular-nums",
                "aria-label": countLabel,
                children: count
            }),
            note && _jsx("span", {
                className: "min-w-0 truncate text-[0.62rem] font-normal text-subtext-0",
                children: note
            })
        ]
    }));
}
/** The state at the end of a chat row, in words (`dot`: as a dot, for a sub-session). Idle says nothing; the harness
 * mark stays plain. `count` is for a folded project. */
export function StateBadge({ section, count = 1, testId, dot, className }) {
    if (section === "idle")
        return null;
    // A sub-session's state is a dot in the pill's colour (the word is its tooltip and label), so its name keeps the
    // width. Needs you stays a mark of its own: a larger dot with a "!".
    if (dot) {
        const words = SECTION_WORDS[section];
        const needs = section === "needs";
        return (_jsx("span", {
            className: cn("grid shrink-0 place-items-center rounded-full", needs ? "size-3 text-[9px] leading-none font-bold text-panel-bg" : "size-2", className),
            style: { backgroundColor: sectionColor(section) },
            role: "img",
            "aria-label": words,
            title: words,
            "data-state": section,
            "data-testid": testId,
            children: needs ? "!" : null
        }));
    }
    const n = count > 1 ? _jsx("span", {
        className: "ml-1 tabular-nums",
        children: count
    }) : null;
    return (_jsxs("span", {
        className: cn("shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4 font-medium text-fg", className),
        style: { backgroundColor: `color-mix(in srgb, ${sectionColor(section)} 22%, transparent)` },
        "data-state": section,
        "data-testid": testId,
        children: [
            SECTION_WORDS[section],
            n
        ]
    }));
}
/** A folded project's most urgent state, and how many chats are in it. */
export function Rollup({ count, section, testId, className }) {
    if (!count)
        return null;
    return (_jsx("span", {
        className: cn("inline-flex shrink-0 items-center", className),
        "data-testid": testId,
        "data-section": section,
        title: `${count} ${SECTION_WORDS[section].toLowerCase()}`,
        children: _jsx(StateBadge, {
            section: section,
            count: count
        })
    }));
}
/** Orca's hidden-worktrees card: worktrees perch discovered but did not create (or that were hidden) stay out of
 * the tree until shown here. */
export function HiddenWorktrees({ workspaces, projectId }) {
    const [open, setOpen] = useState(false);
    const count = workspaces.length;
    return (_jsxs("div", { children: [_jsxs("button", {
                type: "button",
                className: "w-full cursor-pointer pt-1 pr-[0.45rem] pb-1 pl-[1.075rem] text-left text-[0.62rem] text-overlay-1 [background:none] [border:0] [font-family:inherit] hover:text-accent focus-visible:text-accent",
                "aria-expanded": open,
                "data-testid": `workspace-hidden-${projectId}`,
                onClick: () => setOpen(!open),
                children: [
                    count,
                    " hidden worktree",
                    count === 1 ? "" : "s"
                ]
            }), open && workspaces.map((workspace) => (_jsxs("div", {
                className: "flex items-center gap-[0.35rem] py-[3px] pr-3 pl-[1.075rem]",
                title: workspace.path,
                children: [
                    _jsxs("span", {
                        className: BODY,
                        children: [
                            _jsx("strong", {
                                className: STRONG,
                                children: workspace.branch || basename(workspace.path)
                            }),
                            _jsx("span", {
                                className: SPAN,
                                children: workspace.path
                            })
                        ]
                    }),
                    _jsx("button", {
                        type: "button",
                        className: JOB_ACTION,
                        "data-testid": `workspace-show-${workspace.id}`,
                        onClick: () => runCommand("workspace.hide", { id: workspace.id, hidden: false }),
                        children: "Show"
                    })
                ]
            }, workspace.id)))] }));
}
/** Background worktree creates for one project: Orca's sidebar progress row, with Cancel while running and
 * Retry / Dismiss once a create failed. A create that ran the project's setup command stays `done` until dismissed,
 * naming its setup terminal (Open) or why setup did not run. */
export function WorktreeJobRows({ jobs }) {
    return (_jsx(_Fragment, { children: jobs.map((job) => {
            const failed = job.status === "failed";
            const done = job.status === "done";
            const setupStarted = job.setup?.state === "started";
            const note = failed ? job.error : done && job.setup && !setupStarted ? job.setup.reason : undefined;
            return (_jsxs("div", {
                className: "workspace-entry relative",
                "data-testid": `worktree-job-${job.branch}`,
                role: "status",
                children: [
                    _jsxs("div", {
                        className: cn(ENTRY_BTN, "cursor-default bg-transparent"),
                        title: job.path,
                        children: [
                            _jsx("span", {
                                className: cn(DOT, failed && "text-red"),
                                "aria-hidden": "true",
                                children: failed ? "✕" : done ? "✓" : "◌"
                            }),
                            _jsxs("span", {
                                className: BODY,
                                children: [
                                    _jsx("strong", {
                                        className: STRONG,
                                        children: job.branch
                                    }),
                                    _jsx("span", {
                                        className: cn(SPAN, failed && "text-red", done && !setupStarted && "text-yellow"),
                                        "data-testid": `worktree-job-phase-${job.branch}`,
                                        children: failed ? "Create failed" : done ? (setupStarted ? "Created; setup started" : job.setup?.state === "unknown" ? "Created; setup may not have started" : "Created; setup did not run") : `${job.phase}…`
                                    })
                                ]
                            }),
                            job.status === "running" && (_jsx("button", {
                                type: "button",
                                className: JOB_ACTION,
                                "data-testid": `worktree-job-cancel-${job.branch}`,
                                onClick: () => runCommand("worktree.cancel", { id: job.id }),
                                children: "Cancel"
                            })),
                            done && job.setup?.sessionId && (_jsx("button", {
                                type: "button",
                                className: JOB_ACTION,
                                "data-testid": `worktree-job-open-${job.branch}`,
                                onClick: () => runCommand("session.open", { id: job.setup.sessionId }),
                                children: "Open"
                            })),
                            done && (_jsx("button", {
                                type: "button",
                                className: JOB_ACTION,
                                "data-testid": `worktree-job-dismiss-${job.branch}`,
                                onClick: () => runCommand("worktree.dismiss", { id: job.id }),
                                children: "Dismiss"
                            })),
                            failed && (_jsxs(_Fragment, { children: [_jsx("button", {
                                        type: "button",
                                        className: JOB_ACTION,
                                        "data-testid": `worktree-job-retry-${job.branch}`,
                                        onClick: () => runCommand("worktree.retry", { id: job.id }),
                                        children: "Retry"
                                    }), _jsx("button", {
                                        type: "button",
                                        className: JOB_ACTION,
                                        "data-testid": `worktree-job-dismiss-${job.branch}`,
                                        onClick: () => runCommand("worktree.dismiss", { id: job.id }),
                                        children: "Dismiss"
                                    })] }))
                        ]
                    }),
                    note && (_jsx("div", {
                        className: cn("mt-0 mr-[0.3rem] mb-[0.3rem] ml-[1.45rem] overflow-hidden text-[0.6rem] [display:-webkit-box] [overflow-wrap:anywhere] [-webkit-box-orient:vertical] [-webkit-line-clamp:3]", failed ? "text-red" : "text-yellow"),
                        "data-testid": `worktree-job-error-${job.branch}`,
                        title: note,
                        children: note
                    }))
                ]
            }, job.id));
        }) }));
}
/** A bot's own session, not one of its jobs: the bot keeps it, so no bulk close takes it. */
export const isBot = (session) => !!session.bot && !session.parentId;
export const NO_SELECTION = { ids: [], anchor: null };
/** `state` without the rows no longer listed (`order`); the same object when nothing left. */
export function keepListed(state, order) {
    const ids = state.ids.filter((id) => order.includes(id));
    const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : null;
    return ids.length === state.ids.length && anchor === state.anchor ? state : { ids, anchor };
}
/** The selection after a click on row `id` with `keys` held, among the rows as listed (`order`): ⌘ or Ctrl toggles the
 * row, ⇧ takes the run from the anchor to it (either way; without an anchor it toggles as ⌘), a plain click clears. */
export function selectRows(state, id, keys, order) {
    const listed = keepListed(state, order);
    if (keys.shift && listed.anchor && order.includes(id)) {
        const [a, b] = [order.indexOf(listed.anchor), order.indexOf(id)];
        return { ids: order.slice(Math.min(a, b), Math.max(a, b) + 1), anchor: listed.anchor };
    }
    if (keys.meta || keys.ctrl || keys.shift) {
        return { ids: listed.ids.includes(id) ? listed.ids.filter((other) => other !== id) : [...listed.ids, id], anchor: id };
    }
    return NO_SELECTION;
}
