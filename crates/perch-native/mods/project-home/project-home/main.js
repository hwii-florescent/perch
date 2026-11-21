// main.tsx of Perch's stock screen "stock:project-home", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
//! Project home, the stock screen `stock:project-home`: a Project's threads (the sub-sessions of its leads) grouped by
//! state, with the Project's Instructions and memory one click away. Opened as a tab from the sidebar's project menu
//! (`project.home`), or by the person's package chosen for it (`perch mod use stock:project-home <id>`), with the
//! same props.
//!
//! The core owns the groups (Needs you, Working, Ready for review, Landing, Idle, State unknown, Resolved) and the
//! words in them; a thread's state, its question and its report are separate records, never one status word. A
//! pull request is what the person's `gh` login reports, shown as GitHub's claim. This screen only draws what it is
//! given.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:project-home` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files beside
//! it (docs/MOD-SDK.md).
import { buttonClass as button, cn } from "@perch/sdk";
const STATE = {
    working: "Working", idle: "Idle", done: "Finished its turn", blocked: "Waiting on you", exited: "Exited", unknown: "State unknown",
};
/** One thread's state in words from Perch's records: a pending question first, then the dispatch, then the lifecycle. */
export function stateWord({ row }) {
    if (row.needsYou)
        return "Waiting on you";
    if (row.dispatch === "stopped")
        return "Stopped";
    if (row.dispatch === "exited")
        return "Exited";
    if (row.dispatch === "start_unknown" || row.dispatch === "stop_unknown")
        return "State unknown";
    return STATE[row.lifecycle] ?? "State unknown";
}
function Thread({ thread, onOpen }) {
    const { row } = thread;
    const name = row.task || row.title || row.provider;
    const note = row.needsYou ? `Waiting for you · ${row.needsYou.preview}` : row.report ? `${row.report.source === "report" ? `Its report${row.report.outcome ? `, ${row.report.outcome}` : ""}` : "Its last words"}: ${row.report.text}` : "";
    return _jsxs("li", {
        className: "flex min-w-0 flex-col gap-0.5 rounded-ui px-2 py-1 hover:bg-surface-1",
        "data-testid": "project-home-thread",
        "data-session": row.sessionId,
        children: [
            _jsxs("div", {
                className: "flex min-w-0 items-center gap-2",
                children: [
                    _jsx("span", {
                        className: "min-w-0 truncate text-fg",
                        children: name
                    }),
                    row.pr && _jsxs("a", {
                        href: row.pr.url,
                        target: "_blank",
                        rel: "noreferrer noopener",
                        className: "shrink-0 text-subtext-0 underline",
                        "data-testid": "project-home-pr",
                        "data-pr-state": row.pr.state,
                        children: [
                            "PR #",
                            row.pr.number,
                            " \u00B7 ",
                            row.pr.state
                        ]
                    }),
                    row.branch && _jsx("span", {
                        className: "hidden shrink-0 text-subtext-0 min-[900px]:inline",
                        "data-testid": "project-home-branch",
                        children: row.branch
                    }),
                    _jsx("span", {
                        className: cn("ml-auto shrink-0", row.needsYou ? "text-yellow" : "text-subtext-0"),
                        "data-testid": "project-home-state",
                        children: stateWord(thread)
                    }),
                    _jsx("button", {
                        type: "button",
                        "aria-label": `Open ${name}`,
                        className: button({ size: "sm" }),
                        "data-testid": "project-home-open",
                        onClick: () => onOpen(row.sessionId),
                        children: "Open"
                    })
                ]
            }),
            note && _jsx("p", {
                className: "m-0 truncate text-[0.8rem] text-subtext-0",
                "data-testid": "project-home-note",
                children: note
            })
        ]
    });
}
export default function ProjectHome({ name, groups, error, onOpen, onInstructions, onMemory }) {
    const count = groups.reduce((sum, group) => sum + group.threads.length, 0);
    return _jsxs("div", {
        className: "flex h-full w-full min-h-0 flex-col gap-3 overflow-auto p-4 text-[0.9rem]",
        "data-testid": "project-home",
        children: [
            _jsxs("header", {
                className: "flex flex-wrap items-center gap-2",
                children: [
                    _jsx("h2", {
                        className: "m-0 mr-auto text-[1rem] font-semibold text-fg",
                        children: name
                    }),
                    _jsx("button", {
                        type: "button",
                        className: button({ size: "sm" }),
                        "data-testid": "project-home-instructions",
                        onClick: onInstructions,
                        children: "Instructions\u2026"
                    }),
                    _jsx("button", {
                        type: "button",
                        className: button({ size: "sm" }),
                        "data-testid": "project-home-memory",
                        onClick: onMemory,
                        children: "Memory\u2026"
                    })
                ]
            }),
            error && _jsx("p", {
                className: "m-0 text-yellow",
                role: "status",
                "data-testid": "project-home-error",
                children: error
            }),
            !error && count === 0 && _jsx("p", {
                className: "m-0 text-subtext-0",
                "data-testid": "project-home-empty",
                children: "No threads yet. When a lead starts sub-sessions, they appear here grouped by what needs you."
            }),
            groups.map((group) => _jsxs("section", {
                "aria-label": group.label,
                "data-testid": "project-home-group",
                "data-group": group.key,
                children: [
                    _jsxs("h3", {
                        className: "m-0 mb-1 text-[0.8rem] font-semibold uppercase tracking-wide text-subtext-0",
                        children: [
                            group.label,
                            " ",
                            _jsxs("span", {
                                className: "font-normal",
                                children: [
                                    "(",
                                    group.threads.length,
                                    ")"
                                ]
                            })
                        ]
                    }),
                    _jsx("ul", {
                        className: "m-0 flex list-none flex-col p-0",
                        children: group.threads.map((thread) => _jsx(Thread, {
                            thread: thread,
                            onOpen: onOpen
                        }, thread.row.sessionId))
                    })
                ]
            }, group.key))
        ]
    });
}
