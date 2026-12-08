// main.tsx of Perch's stock screen "stock:tabs", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! Tabs, the stock screen `stock:tabs`: the strip of the shown workspace (a project checkout or one of
//! its git worktrees; with no workspace records, the project). Sessions come first, then open files,
//! reviews, browser pages and mod tabs, in `useWorkspaceTabs()` order, which the tab keys and the
//! sidebar read too, so they never disagree.
//!
//! Click shows a tab (`tab.select`); double-click renames a session inline (Enter keeps, Escape
//! drops) or keeps a previewed file (`tab.pin`); right-click opens the tab menu (`tab.menu`: split,
//! zoom, rename, close). Dragging (`beginTabDrag`) reorders within the strip or splits the canvas
//! when dropped on a pane's side; the order is kept per workspace on this device. × closes the tab
//! it sits on (`tab.close {id}`: a session through the same guard as everywhere else, so its owner
//! decides whether the process stops). "+" (and Cmd+T) opens the agent launcher for this workspace,
//! with a new browser page and a new file after the agents. Only the focused pane's tab is filled;
//! the active tab scrolls into view, also when the strip narrows. A legacy mod can redraw a session's
//! tab through the `tab` slot.
//!
//! Like a browser's tab strip: tabs share its width and shrink evenly; a name too long for its tab is cut short. A narrow
//! tab drops its quiet × before its name (as a browser drops an inactive tab's ×), and only below about 4rem, too narrow
//! for a name's first letters, does it show its icon alone. The focused tab keeps its × and never shrinks past room for
//! its name's first letters beside it; the others show their × on hover. The tooltip
//! has the whole name and, for a session, its folder, host and agent state. Only when tabs at their least width
//! (3.5rem) still do not fit does the strip scroll, with a fade and a chevron at each edge it hides tabs past. All of it
//! is layout: the strip never measures itself, so natively no script runs on a resize or a scroll (the name wraps
//! onto a line the tab clips; the fades are the engine's `data-edge-fades`).
//!
//! A lead and its sub-sessions are a stack, in the sidebar's order: folded, one tab (the lead, or the member on
//! screen) with a count of the others; open, its members side by side. The stack's only mark is a hairline bracket
//! under its members (muted, the accent while one has the keyboard): no fill of its own, the strip's separators.
//! The count folds and opens it, and folding is the sidebar's own (`perch.sidebar.foldedSessions`, per device), so
//! either place folds both. A folded stack drags as its lead, which moves the whole stack; a drop never lands inside
//! a stack (Perch puts a session or a file beside the whole stack), and a sub-session stays in its lead's stack.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the
//! app runs and `perch mod clone stock:tabs` copies. It may import only `react`, `react-dom`,
//! `@perch/sdk` and files beside it (docs/MOD-SDK.md). The strip's markers (`data-testid="tab-bar"`,
//! `data-tab-entry`, `.tab-bar__tab--active`) are what the tab drag and focus code look for.
import { useCallback, useEffect, useRef, useState } from "react";
import { AgentIcon, beginTabDrag, cn, formatPath, NewFilePrompt, NewSessionMenu, PageIcon, runCommand, segmentClass, Slot, startSession, TabDragLayer, TabMenu, tabStateClass, tip, openBrowserTab, openFileTab, useHosts, useNewTabRequest, useWorkspaceTabs, } from "@perch/sdk";
import { BrowserIcon, FileIcon, ReviewIcon, TabCloseIcon } from "./icons.js";
// Operational text uses subtext-0: on surface-0 and panel-bg it contrasts at least as much as
// overlay-1 in every theme (themes.test.ts). The palettes set the absolute level.
// The strip scrolls (overflow-x-auto), which clips outlines, so focus rings sit inside (-2px).
const FOCUS = "focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]";
// A tab's face wraps: its icon, then its name with a quiet × (REST). When REST no longer fits beside the icon it wraps
// onto a second line, which the tab clips, so the tab shows its icon alone (no script measures anything).
const TAB = `min-w-0 flex-1 flex-wrap overflow-hidden gap-x-2 text-left px-2 text-[0.8rem] leading-[1.2] whitespace-nowrap ${FOCUS}`;
// Tabs share the strip and shrink evenly, from 16rem down to 3.5rem (an icon, room for a × on hover and a middle that
// is neither, where a press picks or drags the tab); past that the
// strip scrolls. Small gutters inset each tab from its neighbors and the strip edge, like a browser tab bar.
const TAB_SLOT = "group/tab relative flex min-w-[3.5rem] max-w-[16rem] flex-1 basis-0 items-stretch";
// The focused tab stops shrinking where its name's first letters and its × still fit beside its icon:
// padding 1rem + icon 0.875rem + gap 0.5rem + REST's least while focused (3rem).
const FOCUSED_SLOT = "min-w-[5.375rem]";
// The name (NAME) and the × of its line (PEEK). REST wraps away, leaving the icon alone, once it is narrower than its
// least: room for a name's first letters (NAME's 1.75rem), plus the ×'s room where that × is always drawn (the focused
// tab) and a stack's count. Another tab's quiet × gives way first: REST wraps, so the × moves onto a line the tab clips
// once NAME's 1.75rem and the × no longer fit side by side, and the name takes its room.
const REST = "flex h-full flex-1 basis-0 items-center gap-1";
const REST_LEAST = { plain: "min-w-[1.75rem] flex-wrap", focused: "min-w-[3rem]", count: "min-w-[4.75rem]" };
const NAME = "flex h-full min-w-0 grow basis-[1.75rem] items-center gap-1";
// The × drawn in the name's line: shown while the name is, hidden under the real × (CLOSE) when that shows.
const PEEK = "-mr-1 flex h-full w-[1.25rem] shrink-0 items-center justify-center text-subtext-0";
// A hairline in the gap between two unfocused tabs (no fill to tell them apart).
const SEPARATOR = "pointer-events-none absolute top-1/2 -left-[2px] h-4 w-px -translate-y-1/2 bg-overlay-0";
// "square" is the shell's soft corner (--radius-pane), not a literal square.
const TAB_SHAPE = (shape) => shape === "round" ? "rounded-full" : "rounded-ui";
const CLOSE = `absolute top-1/2 right-[0.25rem] grid h-[1.25rem] w-[1.25rem] cursor-pointer place-items-center rounded-ui bg-transparent p-0 text-[0.9rem] leading-none text-subtext-0 [border:0] [font-family:inherit] [transform:translateY(-50%)] hover:text-fg ${FOCUS}`;
// The focused tab is filled, so its x hovers on panel-bg: fg is drawn against it in every theme
// (overlay-0 is fg-coloured in the terminal theme and hid the x).
// The focused tab's × always shows; another tab's shows on hover, over the × its name line draws (PEEK), so an
// icon-only tab shows its × on hover alone.
const closeButton = (state) => cn(CLOSE, state === "focused" ? "text-fg hover:bg-panel-bg" : "opacity-0 hover:bg-surface-1 focus-visible:opacity-100 group-hover/tab:opacity-100");
// The stack's fold control: quiet text like the x, no fill at rest.
const COUNT = "absolute top-1/2 right-[1.6rem] grid h-[1.25rem] min-w-[1.25rem] cursor-pointer place-items-center rounded-ui bg-transparent px-1 text-[0.7rem] tabular-nums leading-none text-subtext-0 [border:0] [font-family:inherit] [transform:translateY(-50%)] hover:text-fg";
// A stack's mark: one hairline under its members, turning up at both ends. Between members it spans the strip's gap.
const BRACKET = "pointer-events-none absolute -bottom-[4px] h-[5px] border-0 border-b border-solid";
// Icons sit centred on the label's line, whatever box an icon's own SVG draws in.
const ICON = "flex h-full shrink-0 items-center opacity-80";
const STATE_WORD = { blocked: "Waiting for you", working: "Working", done: "Done", idle: "Idle" };
/** A session tab's tooltip: its whole name, then its folder, host and agent state, one a line. */
const sessionTip = (tab, host) => [tab.title || "New session", tab.path && formatPath(tab.path), host, tab.activity && STATE_WORD[tab.activity]].filter(Boolean).join("\n");
/** A tab's icon, then its name with the line's quiet × (`room`: space for a stack's count). While the person holds the
 * tab keys' modifiers, the key that jumps to the tab (`shortcut`) stands where the icon was, so nothing moves. */
function TabFace({ icon, state, room, shortcut, children }) {
    return (_jsxs(_Fragment, { children: [shortcut
                ? _jsx("kbd", {
                    className: cn(ICON, "min-w-[14px] justify-center text-[11px] leading-none font-semibold text-accent tabular-nums [font-family:inherit]"),
                    "data-testid": "tab-shortcut",
                    "aria-label": `Jump to tab: ${shortcut}`,
                    children: shortcut
                })
                : _jsx("span", {
                    className: ICON,
                    "aria-hidden": "true",
                    children: icon
                }), _jsxs("span", {
                className: cn(REST, room ? REST_LEAST.count : state === "focused" ? REST_LEAST.focused : REST_LEAST.plain),
                children: [
                    _jsx("span", {
                        className: NAME,
                        children: children
                    }),
                    room && _jsx("span", {
                        className: "w-[1.5rem] shrink-0",
                        "aria-hidden": "true"
                    }),
                    _jsx("span", {
                        className: cn(PEEK, state === "focused" ? "opacity-0" : "group-hover/tab:opacity-0"),
                        "aria-hidden": "true",
                        "data-testid": "tab-peek",
                        children: _jsx(TabCloseIcon, {})
                    })
                ]
            })] }));
}
const openMenu = (id, x, y) => runCommand("tab.menu", { id, x, y });
/** The sidebar's folded leads (its `foldedSessions`), shared with it: either place folds a stack in both. */
const FOLDED_KEY = "perch.sidebar.foldedSessions";
/** Sent on `window` when a sidebar setting changes, so the other screens read them again. */
const SETTINGS_EVENT = "perch:sidebar-settings";
function readFolded() {
    try {
        return JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
    }
    catch {
        return [];
    }
}
export function stacked(tabs) {
    const ids = new Set(tabs.map((tab) => tab.id));
    const leadOf = (tab) => (tab.kind === "session" && tab.parentId && tab.parentId !== tab.id && ids.has(tab.parentId) ? tab.parentId : undefined);
    const items = [];
    for (let at = 0; at < tabs.length; at++) {
        const tab = tabs[at];
        const members = [];
        while (tabs[at + 1] && leadOf(tabs[at + 1]) === tab.id)
            members.push(tabs[++at]);
        items.push(members.length ? { lead: tab, members } : { tab });
    }
    return items;
}
/** The bracket under a stack member: its ends turn up on the stack's first and last tab (both when folded). */
function stackMark(stack) {
    const start = !stack.open || stack.first;
    const end = !stack.open || stack.last;
    return cn(BRACKET, stack.active ? "border-accent" : "border-overlay-1", start ? "left-[3px] border-l rounded-bl-[3px]" : "-left-[3px]", end ? "right-[3px] border-r rounded-br-[3px]" : "right-0");
}
export default function TabBar() {
    const { tabs, activeId, hostId, cwd, workspace: ws, tabShape, draggingId } = useWorkspaceTabs();
    const hostName = useHosts().list.find((host) => host.id === hostId)?.name;
    const [popoverAnchor, setPopoverAnchor] = useState(null);
    // The "+" menu's New file: the explorer's name prompt, creating in the workspace root.
    const [newFile, setNewFile] = useState(false);
    const [renamingId, setRenamingId] = useState(null);
    const [renameValue, setRenameValue] = useState("");
    const renameInputRef = useRef(null);
    const stripRef = useRef(null);
    const [folded, setFolded] = useState(readFolded);
    useEffect(() => {
        const reread = () => setFolded(readFolded());
        window.addEventListener(SETTINGS_EVENT, reread);
        return () => window.removeEventListener(SETTINGS_EVENT, reread);
    }, []);
    function toggleStack(lead) {
        const next = folded.includes(lead) ? folded.filter((id) => id !== lead) : [...folded, lead];
        try {
            localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
        }
        catch { /* per-device convenience */ }
        setFolded(next);
        window.dispatchEvent(new Event(SETTINGS_EVENT));
    }
    useEffect(() => {
        if (renamingId)
            renameInputRef.current?.select();
    }, [renamingId]);
    // Cmd+T: open the harness picker as the "+" button would.
    useNewTabRequest(useCallback(() => {
        const button = stripRef.current?.querySelector('[data-testid="tab-new"]');
        if (button)
            setPopoverAnchor(button.getBoundingClientRect());
    }, []));
    // The strip scrolls when tabs overflow: keep the active one in view, also when the strip narrows.
    useEffect(() => {
        const strip = stripRef.current;
        if (!strip)
            return;
        const reveal = () => strip.querySelector(".tab-bar__tab--active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
        reveal();
        const observer = new ResizeObserver(reveal);
        observer.observe(strip);
        return () => observer.disconnect();
    }, [activeId, tabs.length]);
    function commitRename() {
        if (renamingId) {
            const trimmed = renameValue.trim();
            if (trimmed)
                runCommand("tab.rename", { id: renamingId, name: trimmed });
        }
        setRenamingId(null);
    }
    function handleNewClick(e) {
        // The launcher always lets the user choose the CLI before starting it.
        setPopoverAnchor(e.currentTarget.getBoundingClientRect());
    }
    /** A session's tab. `entry` is the id it stands for in the strip (a folded stack's lead, which a drag moves). */
    function sessionTab(tab, separated, entry = tab.id, stack) {
        const { state } = tab;
        return (_jsxs("span", {
            className: cn(TAB_SLOT, state === "focused" && FOCUSED_SLOT, stack && "tab-bar__stack-member", stack && (!stack.open || stack.first) && "min-w-[4.75rem]", renamingId === tab.id && "min-w-[9rem]"),
            "data-tab-entry": entry,
            "data-stack": stack?.lead,
            children: [
                separated && _jsx("span", {
                    className: SEPARATOR,
                    "aria-hidden": "true",
                    "data-testid": "tab-separator"
                }),
                stack && _jsx("span", {
                    className: stackMark(stack),
                    "aria-hidden": "true",
                    "data-testid": "tab-stack-mark",
                    "data-active": stack.active || undefined
                }),
                _jsx(Slot, {
                    name: "tab",
                    className: "flex min-w-0",
                    data: { id: tab.id, title: tab.title, label: tab.label, state, provider: tab.provider, blocked: tab.blocked, unseen: tab.unseen },
                    actions: {
                        open: () => runCommand("tab.select", { id: tab.id }),
                        rename: () => { setRenamingId(tab.id); setRenameValue(tab.title || ""); },
                        menu: (x, y) => openMenu(tab.id, Number(x), Number(y)),
                    },
                    children: _jsx(TabBody, {
                        renaming: renamingId === tab.id,
                        className: cn("tab-bar__tab", segmentClass(), TAB, TAB_SHAPE(tabShape), tabStateClass[state], state === "focused" && "tab-bar__tab--active", tab.id === draggingId && "opacity-40"),
                        "data-pane-state": state,
                        "data-testid": `tab-${tab.id}`,
                        title: sessionTip(tab, hostName),
                        onPointerDown: (e) => beginTabDrag(e, entry, tab.label),
                        onClick: () => runCommand("tab.select", { id: tab.id }),
                        onContextMenu: (e) => {
                            e.preventDefault();
                            openMenu(tab.id, e.clientX, e.clientY);
                        },
                        onDoubleClick: () => {
                            setRenamingId(tab.id);
                            setRenameValue(tab.title || "");
                        },
                        children: _jsx(TabFace, {
                            icon: _jsx(AgentIcon, {
                                provider: tab.provider,
                                size: 14
                            }),
                            state: state,
                            room: !!stack && (!stack.open || stack.first),
                            shortcut: tab.shortcut,
                            children: renamingId === tab.id ? (_jsx("input", {
                                ref: renameInputRef,
                                type: "text",
                                className: "min-w-0 flex-1 bg-transparent p-0 text-inherit [font:inherit] outline-none",
                                "data-testid": "rename-input",
                                "aria-label": "Session name",
                                value: renameValue,
                                onChange: (e) => setRenameValue(e.target.value),
                                onBlur: commitRename,
                                onPointerDown: (e) => e.stopPropagation(),
                                onClick: (e) => e.stopPropagation(),
                                onKeyDown: (e) => {
                                    e.stopPropagation();
                                    if (e.key === "Enter")
                                        commitRename();
                                    if (e.key === "Escape")
                                        setRenamingId(null);
                                }
                            })) : (_jsx("span", {
                                className: "min-w-0 flex-1 truncate",
                                children: tab.label
                            }))
                        })
                    })
                }),
                stack && (!stack.open || stack.first) && (_jsx("button", {
                    type: "button",
                    className: cn(COUNT, state === "focused" ? "text-fg hover:bg-panel-bg" : "hover:bg-surface-1", FOCUS),
                    "data-testid": `tab-stack-count-${stack.lead}`,
                    title: stack.open ? "Fold the sub-sessions" : "Show the sub-sessions",
                    "aria-label": stack.open ? "Fold the sub-sessions" : `Show ${stack.others} sub-sessions`,
                    "aria-expanded": stack.open,
                    onClick: () => toggleStack(stack.lead),
                    children: stack.open ? "−" : `+${stack.others}`
                })),
                _jsx("button", {
                    type: "button",
                    className: closeButton(state),
                    "data-testid": `tab-close-${tab.id}`,
                    title: tip("Close session", "tabs.close"),
                    "aria-label": `Close ${tab.label}`,
                    onClick: () => runCommand("tab.close", { id: tab.id }),
                    children: _jsx(TabCloseIcon, {})
                })
            ]
        }, tab.id));
    }
    return (_jsxs("div", {
        ref: stripRef,
        className: "tab-bar flex min-w-0 flex-1 items-stretch gap-[3px] self-stretch overflow-x-auto bg-[var(--card-bg)] px-2 py-[6px] max-[700px]:hidden",
        "data-testid": "tab-bar",
        "data-tauri-drag-region": true,
        "data-edge-fades": true,
        children: [
            stacked(tabs).map((item, i, items) => {
                const prev = items[i - 1];
                const lastOf = (it) => ("tab" in it ? it.tab : it.members[it.members.length - 1]);
                const separated = (tab, before) => !!before && tab.state !== "focused" && before.state !== "focused";
                if ("tab" in item) {
                    const { tab } = item;
                    return tab.kind === "session" ? sessionTab(tab, separated(tab, prev && lastOf(prev))) : (_jsx(ResourceTab, {
                        tab: tab,
                        tabShape: tabShape,
                        dragging: tab.id === draggingId,
                        separated: separated(tab, prev && lastOf(prev))
                    }, tab.id));
                }
                const { lead, members } = item;
                const all = [lead, ...members];
                if (folded.includes(lead.id)) {
                    // Folded: the member on screen, else the lead, stands for the stack and drags as it.
                    const shown = members.find((member) => member.state !== "hidden" && lead.state === "hidden") ?? lead;
                    return sessionTab(shown, separated(shown, prev && lastOf(prev)), lead.id, { lead: lead.id, others: members.length, open: false, active: all.some((t) => t.state === "focused") });
                }
                // Open: the members side by side, separated as any tabs. They stay the strip's own children (no wrapper),
                // so a drag measures and slides each tab as any other.
                return all.map((tab, at) => sessionTab(tab, separated(tab, at > 0 ? all[at - 1] : prev && lastOf(prev)), tab.id, {
                    lead: lead.id, others: members.length, open: true, first: at === 0, last: at === all.length - 1, active: all.some((t) => t.state === "focused"),
                }));
            }),
            _jsx("button", {
                type: "button",
                className: cn(segmentClass(), `w-7 shrink-0 justify-center text-[0.8rem] leading-none ${FOCUS}`, TAB_SHAPE(tabShape)),
                "data-testid": "tab-new",
                title: tip("New session in this workspace", "tabs.new"),
                "aria-label": "New session in this workspace",
                onClick: handleNewClick,
                children: _jsx("svg", {
                    width: "12",
                    height: "12",
                    viewBox: "0 0 12 12",
                    fill: "none",
                    stroke: "currentColor",
                    strokeWidth: "1.3",
                    strokeLinecap: "round",
                    "aria-hidden": "true",
                    children: _jsx("path", { d: "M6 2v8M2 6h8" })
                })
            }),
            _jsx(TabMenu, {}),
            _jsx(TabDragLayer, {}),
            popoverAnchor && (_jsx(NewSessionMenu, {
                hostId: hostId,
                cwd: cwd ?? "~",
                anchorRect: popoverAnchor,
                onClose: () => setPopoverAnchor(null),
                onSelect: (selectedCwd, provider) => startSession(hostId, selectedCwd, provider),
                extras: ws ? [
                    { id: "browser", label: "New browser", icon: _jsx(BrowserIcon, {}), onSelect: () => openBrowserTab(ws.id) },
                    { id: "file", label: "New file", icon: _jsx(FileIcon, {}), onSelect: () => setNewFile(true) },
                ] : undefined
            })),
            newFile && ws && (_jsx(NewFilePrompt, {
                workspaceId: ws.id,
                workspacePath: ws.path,
                onClose: () => setNewFile(false),
                onOpenFile: (path) => openFileTab(ws.id, path)
            }))
        ]
    }));
}
/** A file's, review's, browser page's or mod's tab: its name, a ● while a file has unsaved changes, and ×. */
/** A session tab's body: a button, or while it is renamed the same box holding the name field
 * (a field inside a button would lose its keys and clicks to the button). */
function TabBody({ renaming, children, onPointerDown, onClick, onDoubleClick, ...rest }) {
    if (!renaming)
        return _jsx("button", {
            type: "button",
            ...rest,
            onPointerDown: onPointerDown,
            onClick: onClick,
            onDoubleClick: onDoubleClick,
            children: children
        });
    const { type: _type, ...box } = rest;
    return _jsx("div", {
        ...box,
        children: children
    });
}
function ResourceTab({ tab, tabShape, dragging, separated }) {
    const { id, state, kind } = tab;
    const review = kind === "review";
    const browser = kind === "browser";
    const testId = review ? `review-tab-${tab.workspaceId}` : browser ? "browser-tab" : kind === "mod" ? `mod-tab-${tab.mod}` : kind === "visual" ? `visual-tab-${tab.path}` : `file-tab-${tab.path}`;
    return (_jsxs("span", {
        className: cn(TAB_SLOT, state === "focused" && FOCUSED_SLOT),
        "data-tab-entry": id,
        children: [
            separated && _jsx("span", {
                className: SEPARATOR,
                "aria-hidden": "true",
                "data-testid": "tab-separator"
            }),
            _jsx("button", {
                type: "button",
                className: cn("tab-bar__tab", segmentClass(), TAB, TAB_SHAPE(tabShape), tabStateClass[state], state === "focused" && "tab-bar__tab--active", dragging && "opacity-40"),
                "data-pane-state": state,
                "data-testid": testId,
                title: review ? "Changes" : browser ? tab.url || (tab.blank ? "New browser" : tab.path) : kind === "visual" ? tab.label : tab.path,
                onPointerDown: (e) => beginTabDrag(e, id, tab.label),
                onClick: () => runCommand("tab.select", { id }),
                onDoubleClick: () => runCommand("tab.pin", { id }),
                onContextMenu: (e) => {
                    e.preventDefault();
                    openMenu(id, e.clientX, e.clientY);
                },
                children: _jsxs(TabFace, {
                    icon: browser ? _jsx(PageIcon, {
                        icon: tab.icon,
                        fallback: _jsx(BrowserIcon, {})
                    }) : review ? _jsx(ReviewIcon, {}) : _jsx(FileIcon, {}),
                    state: state,
                    shortcut: tab.shortcut,
                    children: [
                        _jsx("span", {
                            className: cn("min-w-0 flex-1 truncate", tab.preview && "italic"),
                            children: tab.label
                        }),
                        browser && tab.provider && (_jsx("span", {
                            className: "shrink-0",
                            title: "Opened by an agent",
                            "aria-label": "opened by an agent",
                            "data-testid": "browser-tab-agent",
                            children: _jsx(AgentIcon, {
                                provider: tab.provider,
                                size: 12
                            })
                        })),
                        tab.dirty && _jsx("span", {
                            className: "shrink-0 text-subtext-0",
                            "aria-label": "unsaved changes",
                            children: "\u25CF"
                        })
                    ]
                })
            }),
            _jsx("button", {
                type: "button",
                className: closeButton(state),
                "data-testid": review ? `review-tab-close-${tab.workspaceId}` : browser ? "browser-tab-close" : kind === "visual" ? `visual-tab-close-${tab.path}` : `file-tab-close-${tab.path}`,
                "aria-label": `Close ${tab.label}`,
                onClick: () => runCommand("tab.close", { id }),
                children: _jsx(TabCloseIcon, {})
            })
        ]
    }));
}
